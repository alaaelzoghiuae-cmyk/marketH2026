-- =============================================================================
-- ELZOGHBI MARKET — SQL 45: Growth Features — Price Drop Alerts & Client Addresses (2026-12-08)
-- =============================================================================
-- الشرح:
--   1) جدول `product_price_drop_alerts` (فكرة #3: تنبيه نزول السعر على منتجات المتجر)
--      مع دالة `submit_product_price_drop_alert` محمية بـ Rate Limit وسياسة RLS للأدمن فقط.
--   2) جدول `client_addresses` (فكرة #16: دفتر عناوين العميل)
--      مع دوال `client_get_addresses` و `client_save_address` و `client_delete_address`
--      المحمية بالتحقق الإلزامي `_verify_client_credentials` أو `is_admin()`.
--
-- =============================================================================
-- [1] استعلام تحقق قبل التنفيذ (Pre-Execution Verification)
-- =============================================================================
-- SELECT table_name FROM information_schema.tables
-- WHERE table_schema = 'public'
--   AND table_name IN ('spare_parts', 'clients', 'product_price_drop_alerts', 'client_addresses');

BEGIN;

-- -----------------------------------------------------------------------------
-- 1) Product Price Drop Alerts (Idea #3)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_price_drop_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  part_id text NOT NULL,
  part_name text NOT NULL,
  phone text NOT NULL,
  client_name text DEFAULT '',
  current_price numeric NOT NULL DEFAULT 0,
  target_price numeric,
  notified boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_price_drop_alerts_part
  ON public.product_price_drop_alerts (part_id, notified);

ALTER TABLE public.product_price_drop_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.product_price_drop_alerts FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE, DELETE ON TABLE public.product_price_drop_alerts TO authenticated;

DROP POLICY IF EXISTS "price_drop_alerts_admin_only" ON public.product_price_drop_alerts;
CREATE POLICY "price_drop_alerts_admin_only"
  ON public.product_price_drop_alerts
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.submit_product_price_drop_alert(
  p_part_id text,
  p_phone text,
  p_target_price numeric DEFAULT NULL,
  p_name text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_part record;
  v_id uuid;
BEGIN
  IF length(v_clean_phone) < 10 OR btrim(coalesce(p_part_id, '')) = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;

  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = '_check_rpc_rate_limit') THEN
    IF NOT public._check_rpc_rate_limit('price_drop:' || v_clean_phone, 8, 900) THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'rate_limited');
    END IF;
  END IF;

  SELECT id, name, base_price INTO v_part
  FROM public.spare_parts
  WHERE id = p_part_id
  LIMIT 1;

  IF v_part IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'part_not_found');
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.product_price_drop_alerts
    WHERE part_id = v_part.id AND phone = v_clean_phone AND notified = false
  ) THEN
    RETURN jsonb_build_object('ok', true, 'already_registered', true);
  END IF;

  INSERT INTO public.product_price_drop_alerts (
    part_id, part_name, phone, client_name, current_price, target_price
  )
  VALUES (
    v_part.id,
    v_part.name,
    v_clean_phone,
    left(btrim(coalesce(p_name, '')), 80),
    coalesce(v_part.base_price, 0),
    CASE WHEN p_target_price IS NOT NULL AND p_target_price > 0 THEN p_target_price ELSE NULL END
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', true, 'id', v_id, 'already_registered', false);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_product_price_drop_alert(text, text, numeric, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_product_price_drop_alert(text, text, numeric, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2) Client Address Book (Idea #16 — credential-verified per client)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id text NOT NULL,
  label text NOT NULL DEFAULT 'العنوان الرئيسي',
  governorate text DEFAULT '',
  address_text text NOT NULL,
  phone text DEFAULT '',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_addresses_client
  ON public.client_addresses (client_id, is_default DESC, created_at DESC);

ALTER TABLE public.client_addresses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.client_addresses FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.client_addresses TO authenticated;

DROP POLICY IF EXISTS "client_addresses_admin_only" ON public.client_addresses;
CREATE POLICY "client_addresses_admin_only"
  ON public.client_addresses
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.client_get_addresses(
  p_client_id text,
  p_client_phone text DEFAULT NULL,
  p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_rows jsonb;
BEGIN
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_client_id, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized', 'addresses', '[]'::jsonb);
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'label', label, 'governorate', governorate,
    'addressText', address_text, 'phone', phone, 'isDefault', is_default
  ) ORDER BY is_default DESC, created_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM public.client_addresses
  WHERE client_id = p_client_id;
  RETURN jsonb_build_object('ok', true, 'addresses', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.client_save_address(
  p_client_id text,
  p_label text,
  p_governorate text,
  p_address_text text,
  p_phone text DEFAULT '',
  p_is_default boolean DEFAULT false,
  p_client_phone text DEFAULT NULL,
  p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_client_id, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  IF length(btrim(coalesce(p_address_text, ''))) < 5 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_address');
  END IF;
  IF coalesce(p_is_default, false) THEN
    UPDATE public.client_addresses SET is_default = false WHERE client_id = p_client_id;
  END IF;
  INSERT INTO public.client_addresses (client_id, label, governorate, address_text, phone, is_default)
  VALUES (
    p_client_id,
    left(coalesce(nullif(btrim(p_label), ''), 'عنوان محفوظ'), 60),
    left(btrim(coalesce(p_governorate, '')), 60),
    left(btrim(p_address_text), 300),
    left(btrim(coalesce(p_phone, '')), 30),
    coalesce(p_is_default, false)
  )
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.client_delete_address(
  p_client_id text,
  p_address_id uuid,
  p_client_phone text DEFAULT NULL,
  p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_client_id, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  DELETE FROM public.client_addresses WHERE id = p_address_id AND client_id = p_client_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.client_get_addresses(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_get_addresses(text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.client_save_address(text, text, text, text, text, boolean, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_save_address(text, text, text, text, text, boolean, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.client_delete_address(text, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_delete_address(text, uuid, text, text) TO anon, authenticated;

COMMIT;

-- =============================================================================
-- [2] استعلامات تحقق بعد التنفيذ (Post-Execution Verification)
-- =============================================================================
-- SELECT count(*) FROM public.product_price_drop_alerts;
-- SELECT count(*) FROM public.client_addresses;
-- SELECT public.client_get_addresses('fake_id'); -- المتوقع: {"ok": false, "error": "unauthorized", ...}
--
-- =============================================================================
-- [3] التراجع (Rollback)
-- =============================================================================
-- DROP FUNCTION IF EXISTS public.submit_product_price_drop_alert(text, text, numeric, text);
-- DROP FUNCTION IF EXISTS public.client_get_addresses(text, text, text);
-- DROP FUNCTION IF EXISTS public.client_save_address(text, text, text, text, text, boolean, text, text);
-- DROP FUNCTION IF EXISTS public.client_delete_address(text, uuid, text, text);
-- DROP TABLE IF EXISTS public.product_price_drop_alerts;
-- DROP TABLE IF EXISTS public.client_addresses;

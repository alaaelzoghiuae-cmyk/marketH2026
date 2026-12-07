-- =============================================================================
-- ELZOGHBI MARKET — SQL 44: Server-First Integrity, Restock/Warranty & Audit (2026-12-08)
-- =============================================================================
-- الشرح:
--   1) `submit_restock_notify`: دالة سيرفر آمنة (SECURITY DEFINER) لتسجيل تنبيه
--      "نبّهني عند التوفر" من العميل مباشرة في قاعدة البيانات (كانت تفشل سابقاً
--      لأن `site_settings` و `spare_parts` مقفولان على الأدمن فقط بـ RLS).
--   2) `submit_warranty_replacement`: دالة سيرفر آمنة لإنشاء طلب استبدال بالضمان
--      في `returns_list` بعد التحقق من وجود الفاتورة في `orders`.
--   3) `track_customer_order`: دالة تتبع طلب عام آمنة تشترط رقم الطلب + رقم الموبايل
--      المطابقين معاً، مع Rate Limit (10 محاولات / 15 دقيقة) ومنع كشف أي بيانات حساسة.
--   4) `get_admin_audit_events`: قراءة سجل التدقيق الحقيقي `admin_audit_events` للأدمن فقط.
--
-- =============================================================================
-- [1] استعلام تحقق قبل التنفيذ (Pre-Execution Verification)
-- =============================================================================
-- SELECT table_name FROM information_schema.tables
-- WHERE table_schema = 'public'
--   AND table_name IN ('site_settings', 'spare_parts', 'orders', 'clients', 'returns_list', 'admin_audit_events')
-- ORDER BY table_name;

BEGIN;

-- -----------------------------------------------------------------------------
-- 1) Customer Restock Waitlist RPC (fixes RLS silent failure for guests/clients)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_restock_notify(
  p_part_id text,
  p_phone text,
  p_name text DEFAULT 'عميل مميز'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_clean_name text := left(coalesce(nullif(btrim(p_name), ''), 'عميل مميز'), 80);
  v_part record;
  v_settings jsonb;
  v_list jsonb;
  v_exists boolean;
  v_entry jsonb;
  v_new_list jsonb;
  v_part_count int;
BEGIN
  IF length(v_clean_phone) < 10 OR btrim(coalesce(p_part_id, '')) = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;

  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = '_check_rpc_rate_limit') THEN
    IF NOT public._check_rpc_rate_limit('restock:' || v_clean_phone, 8, 900) THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'rate_limited');
    END IF;
  END IF;

  SELECT id, name, sku INTO v_part
  FROM public.spare_parts
  WHERE id = p_part_id
  LIMIT 1;

  IF v_part IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'part_not_found');
  END IF;

  SELECT coalesce(settings, '{}'::jsonb) INTO v_settings
  FROM public.site_settings
  WHERE id = 'main'
  FOR UPDATE;

  v_list := coalesce(v_settings->'restockWaitlist', '[]'::jsonb);

  SELECT EXISTS (
    SELECT 1
    FROM jsonb_array_elements(v_list) elem
    WHERE elem->>'partId' = v_part.id
      AND regexp_replace(coalesce(elem->>'phone', ''), '[^0-9]', '', 'g') = v_clean_phone
  ) INTO v_exists;

  IF v_exists THEN
    RETURN jsonb_build_object('ok', true, 'already_registered', true, 'part_id', v_part.id);
  END IF;

  v_entry := jsonb_build_object(
    'id', 'wait_' || (extract(epoch FROM now()) * 1000)::bigint::text,
    'partId', v_part.id,
    'partName', v_part.name,
    'partSku', coalesce(v_part.sku, ''),
    'clientName', v_clean_name,
    'phone', v_clean_phone,
    'createdAt', to_char(now(), 'YYYY-MM-DD HH24:MI'),
    'notified', false
  );

  v_new_list := jsonb_build_array(v_entry) || v_list;

  SELECT count(*) INTO v_part_count
  FROM jsonb_array_elements(v_new_list) elem
  WHERE elem->>'partId' = v_part.id;

  UPDATE public.site_settings
  SET settings = jsonb_set(coalesce(settings, '{}'::jsonb), '{restockWaitlist}', v_new_list, true),
      updated_at = now()
  WHERE id = 'main';

  UPDATE public.spare_parts
  SET waitlist_count = v_part_count
  WHERE id = v_part.id;

  RETURN jsonb_build_object(
    'ok', true,
    'already_registered', false,
    'entry', v_entry,
    'waitlist_count', v_part_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_restock_notify(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_restock_notify(text, text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2) Customer / Guest Warranty Replacement RPC (verified against real order)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_warranty_replacement(
  p_order_id text,
  p_part_id text,
  p_part_name text,
  p_phone text DEFAULT '',
  p_reason text DEFAULT 'طلب استبدال ضمن فترة الضمان السارية'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_ord record;
  v_client_phone text;
  v_ret_id text := 'RET-WAR-' || right((extract(epoch FROM now()) * 1000)::bigint::text, 6) || '-' || upper(substr(md5(random()::text), 1, 4));
  v_unit_price numeric := 0;
BEGIN
  IF btrim(coalesce(p_order_id, '')) = '' OR btrim(coalesce(p_part_id, '')) = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;

  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = '_check_rpc_rate_limit') THEN
    IF NOT public._check_rpc_rate_limit('warranty:' || coalesce(nullif(v_clean_phone, ''), p_order_id), 5, 900) THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'rate_limited');
    END IF;
  END IF;

  SELECT o.*, c.phone AS cli_phone INTO v_ord
  FROM public.orders o
  LEFT JOIN public.clients c ON c.id = o.client_id
  WHERE lower(o.id) = lower(btrim(p_order_id))
  LIMIT 1;

  IF v_ord IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'order_not_found');
  END IF;

  -- Mandatory phone match (review fix 2026-12-08): knowing an invoice
  -- number alone must never be enough. The check must not skip when
  -- either side is empty; order phone comes from orders.client_phone
  -- first, then the client record, then the phone embedded in notes.
  v_client_phone := regexp_replace(
    coalesce(nullif(btrim(coalesce(v_ord.client_phone, '')), ''), v_ord.cli_phone, ''),
    '[^0-9]', '', 'g');
  IF length(v_clean_phone) < 10
     OR (v_client_phone <> v_clean_phone
         AND coalesce(v_ord.notes, '') NOT LIKE '%' || v_clean_phone || '%') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'phone_mismatch');
  END IF;

  -- The part must actually be an item on this order; refund = its real
  -- unit price from the order, never a client-supplied amount.
  SELECT coalesce((elem->>'unitPriceBase')::numeric, 0) INTO v_unit_price
  FROM jsonb_array_elements(coalesce(v_ord.items, '[]'::jsonb)) elem
  WHERE elem->>'partId' = p_part_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'part_not_in_order');
  END IF;

  -- One open replacement request per order+part.
  IF EXISTS (
    SELECT 1 FROM public.returns_list r
    WHERE r.order_id = v_ord.id
      AND r.part_id = p_part_id
      AND coalesce(r.closed, false) = false
      AND coalesce(r.status, '') NOT IN ('مرفوض', 'ملغي')
  ) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_requested');
  END IF;

  INSERT INTO public.returns_list (
    id, order_id, client_id, client_name, part_id, part_name,
    qty, refund_amount_base, reason, status, admin_response,
    resolution_type, warranty_confirmed, replies, closed, created_at
  )
  VALUES (
    v_ret_id,
    v_ord.id,
    coalesce(v_ord.client_id, 'guest'),
    coalesce(v_ord.client_name, 'عميل ضمان بالرقم'),
    p_part_id,
    left(coalesce(nullif(btrim(p_part_name), ''), p_part_id), 160),
    1,
    coalesce(v_unit_price, 0),
    '[ضمان بالرقم] ' || left(coalesce(nullif(btrim(p_reason), ''), 'طلب استبدال ضمن فترة الضمان'), 400),
    'قيد المراجعة',
    '',
    '',
    false, -- warranty coverage is verified by admin on review, never auto-confirmed
    '[]'::jsonb,
    false,
    to_char(now(), 'YYYY-MM-DD HH24:MI')
  );

  RETURN jsonb_build_object(
    'ok', true,
    'return_id', v_ret_id,
    'order_id', v_ord.id,
    'refund_amount_base', coalesce(v_unit_price, 0),
    'status', 'قيد المراجعة'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_warranty_replacement(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_warranty_replacement(text, text, text, text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3) Public Order Tracking RPC (Idea #10 — requires BOTH order_id + phone)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.track_customer_order(
  p_order_id text,
  p_phone text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_ord record;
  v_db_phone text;
BEGIN
  IF length(btrim(coalesce(p_order_id, ''))) < 3 OR length(v_clean_phone) < 10 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;

  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = '_check_rpc_rate_limit') THEN
    IF NOT public._check_rpc_rate_limit('track_order:' || v_clean_phone, 10, 900) THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'rate_limited');
    END IF;
  END IF;

  SELECT o.id, o.status, o.created_at, o.total, o.delivery_fee_base, o.payment_method,
         o.items, o.notes, o.client_phone, c.phone AS cli_phone
  INTO v_ord
  FROM public.orders o
  LEFT JOIN public.clients c ON c.id = o.client_id
  WHERE lower(o.id) = lower(btrim(p_order_id))
  LIMIT 1;

  IF v_ord IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;

  v_db_phone := regexp_replace(
    coalesce(nullif(btrim(coalesce(v_ord.client_phone, '')), ''), v_ord.cli_phone, ''),
    '[^0-9]', '', 'g');
  IF v_db_phone <> v_clean_phone AND coalesce(v_ord.notes, '') NOT LIKE '%' || v_clean_phone || '%' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'order', jsonb_build_object(
      'id', v_ord.id,
      'status', v_ord.status,
      'created_at', v_ord.created_at,
      'total', v_ord.total,
      'delivery_fee', coalesce(v_ord.delivery_fee_base, 0),
      'payment_method', coalesce(v_ord.payment_method, ''),
      'items_count', jsonb_array_length(coalesce(v_ord.items, '[]'::jsonb))
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.track_customer_order(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.track_customer_order(text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4) Admin Audit Events Reader RPC (admin JWT only)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_admin_audit_events(p_limit int DEFAULT 100)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_rows jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN '[]'::jsonb;
  END IF;

  SELECT coalesce(jsonb_agg(row_obj ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM (
    SELECT created_at,
           jsonb_build_object(
             'id', id,
             'actor', actor,
             'action', action,
             'entity_type', entity_type,
             'entity_id', entity_id,
             'severity', severity,
             'details', details,
             'created_at', created_at
           ) AS row_obj
    FROM public.admin_audit_events
    ORDER BY created_at DESC
    LIMIT LEAST(GREATEST(coalesce(p_limit, 100), 1), 300)
  ) s;

  RETURN coalesce(v_rows, '[]'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_audit_events(int) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_admin_audit_events(int) TO authenticated;

COMMIT;

-- =============================================================================
-- [2] استعلامات تحقق بعد التنفيذ (Post-Execution Verification)
-- =============================================================================
-- SELECT proname, pg_get_function_identity_arguments(oid)
-- FROM pg_proc
-- WHERE pronamespace = 'public'::regnamespace
--   AND proname IN ('submit_restock_notify', 'submit_warranty_replacement', 'track_customer_order', 'get_admin_audit_events');
--
-- =============================================================================
-- [3] التراجع (Rollback)
-- =============================================================================
-- DROP FUNCTION IF EXISTS public.submit_restock_notify(text, text, text);
-- DROP FUNCTION IF EXISTS public.submit_warranty_replacement(text, text, text, text, text);
-- DROP FUNCTION IF EXISTS public.track_customer_order(text, text);
-- DROP FUNCTION IF EXISTS public.get_admin_audit_events(int);

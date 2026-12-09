-- =============================================================================
-- ELZOGHBI MARKET — SQL 47: 20 New Features Tables, RPCs & Egress Indexes
-- Date: 2026-12-09
-- =============================================================================
-- الجداول والدوال المضافة لدعم الميزات العشرين الجديدة (حفظ حقيقي على السيرفر + RLS صارم):
--   1) `client_devices`: سجل أجهزتي المحفوظة للعميل (مع دوال موثّقة بـ _verify_client_credentials).
--   2) `client_wishlists`: قائمة المفضلة السحابية للعميل.
--   3) `shared_carts`: روابط مشاركة السلة وعروض السعر (قراءة بالكود فقط + Rate Limit للإنشاء).
--   4) `product_reviews`: تقييمات ومراجعات منتجات المتجر (عرض المعتمد فقط للزائر + إدارة كاملة للأدمن).
--   5) `product_questions`: أسئلة وأجوبة المنتجات (سؤال العميل + رد الأدمن).
--   6) `order_internal_notes`: ملاحظات داخلية ومهام تجهيز على الطلبات (للأدمن فقط).
--   7) `admin_message_templates`: قوالب ردود واتساب الجاهزة للأدمن (للأدمن فقط).
--   8) `product_bundles`: باكدجات وعروض التوفير المربوطة بمنتجات المتجر الحقيقية.
--   9) فهارس مركّبة إضافية لتقليل تكلفة الاستعلامات وتحسين الأداء.
--
-- =============================================================================
-- [1] استعلام تحقق قبل التنفيذ (Pre-Execution Verification)
-- =============================================================================
-- SELECT proname FROM pg_proc
-- WHERE pronamespace = 'public'::regnamespace
--   AND proname IN ('is_admin', '_verify_client_credentials', '_check_rpc_rate_limit');

BEGIN;

-- -----------------------------------------------------------------------------
-- 1) Client Saved Devices Garage (Feature #2)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id text NOT NULL,
  brand text NOT NULL,
  model text NOT NULL,
  nickname text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_devices_client
  ON public.client_devices (client_id, created_at DESC);

ALTER TABLE public.client_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.client_devices FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.client_devices TO authenticated;

DROP POLICY IF EXISTS "client_devices_admin_only" ON public.client_devices;
CREATE POLICY "client_devices_admin_only"
  ON public.client_devices FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.client_get_devices(
  p_client_id text,
  p_client_phone text DEFAULT NULL,
  p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_rows jsonb;
BEGIN
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_client_id, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized', 'devices', '[]'::jsonb);
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'brand', brand, 'model', model, 'nickname', nickname, 'notes', notes, 'createdAt', created_at
  ) ORDER BY created_at DESC), '[]'::jsonb)
  INTO v_rows
  FROM public.client_devices WHERE client_id = p_client_id;
  RETURN jsonb_build_object('ok', true, 'devices', v_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.client_save_device(
  p_client_id text,
  p_brand text,
  p_model text,
  p_nickname text DEFAULT '',
  p_notes text DEFAULT '',
  p_client_phone text DEFAULT NULL,
  p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_client_id, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  IF btrim(coalesce(p_brand, '')) = '' OR btrim(coalesce(p_model, '')) = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_device');
  END IF;
  INSERT INTO public.client_devices (client_id, brand, model, nickname, notes)
  VALUES (
    p_client_id,
    left(btrim(p_brand), 60),
    left(btrim(p_model), 90),
    left(btrim(coalesce(p_nickname, '')), 60),
    left(btrim(coalesce(p_notes, '')), 200)
  )
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.client_delete_device(
  p_client_id text,
  p_device_id uuid,
  p_client_phone text DEFAULT NULL,
  p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_client_id, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  DELETE FROM public.client_devices WHERE id = p_device_id AND client_id = p_client_id;
  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.client_get_devices(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_get_devices(text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.client_save_device(text, text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_save_device(text, text, text, text, text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.client_delete_device(text, uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_delete_device(text, uuid, text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2) Cloud Synced Wishlist (Feature #6)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_wishlists (
  client_id text PRIMARY KEY,
  part_ids text[] NOT NULL DEFAULT '{}'::text[],
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.client_wishlists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.client_wishlists FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.client_wishlists TO authenticated;

DROP POLICY IF EXISTS "client_wishlists_admin_only" ON public.client_wishlists;
CREATE POLICY "client_wishlists_admin_only"
  ON public.client_wishlists FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.client_get_wishlist(
  p_client_id text,
  p_client_phone text DEFAULT NULL,
  p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_ids text[];
BEGIN
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_client_id, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized', 'part_ids', '[]'::jsonb);
  END IF;
  SELECT part_ids INTO v_ids FROM public.client_wishlists WHERE client_id = p_client_id;
  RETURN jsonb_build_object('ok', true, 'part_ids', to_jsonb(coalesce(v_ids, '{}'::text[])));
END;
$$;

CREATE OR REPLACE FUNCTION public.client_sync_wishlist(
  p_client_id text,
  p_part_ids text[],
  p_client_phone text DEFAULT NULL,
  p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_clean text[];
BEGIN
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_client_id, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;
  SELECT coalesce(array_agg(sub.v), '{}'::text[])
  INTO v_clean
  FROM (
    SELECT DISTINCT left(btrim(x), 80) AS v
    FROM unnest(coalesce(p_part_ids, '{}'::text[])) AS x
    WHERE btrim(coalesce(x, '')) <> ''
    LIMIT 150
  ) AS sub;

  INSERT INTO public.client_wishlists (client_id, part_ids, updated_at)
  VALUES (p_client_id, coalesce(v_clean, '{}'::text[]), now())
  ON CONFLICT (client_id) DO UPDATE
    SET part_ids = EXCLUDED.part_ids, updated_at = now();
  RETURN jsonb_build_object('ok', true, 'count', coalesce(array_length(v_clean, 1), 0));
END;
$$;

REVOKE ALL ON FUNCTION public.client_get_wishlist(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_get_wishlist(text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.client_sync_wishlist(text, text[], text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_sync_wishlist(text, text[], text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3) Shareable Cart & Quote Links (Feature #7)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.shared_carts (
  code text PRIMARY KEY,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  note text NOT NULL DEFAULT '',
  created_by_label text NOT NULL DEFAULT '',
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_shared_carts_expires
  ON public.shared_carts (expires_at);

ALTER TABLE public.shared_carts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.shared_carts FROM PUBLIC, anon, authenticated;
GRANT SELECT, DELETE ON TABLE public.shared_carts TO authenticated;

DROP POLICY IF EXISTS "shared_carts_admin_only" ON public.shared_carts;
CREATE POLICY "shared_carts_admin_only"
  ON public.shared_carts FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.create_shared_cart(
  p_items jsonb,
  p_note text DEFAULT '',
  p_label text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_code text;
BEGIN
  IF jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' OR jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'empty_cart');
  END IF;
  IF jsonb_array_length(p_items) > 40 OR octet_length(p_items::text) > 16384 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'too_many_items');
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = '_check_rpc_rate_limit') THEN
    IF NOT public._check_rpc_rate_limit('shared_cart:global', 300, 300) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'rate_limited');
    END IF;
  END IF;

  v_code := 'ELZ-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 16));
  INSERT INTO public.shared_carts (code, items, note, created_by_label)
  VALUES (v_code, p_items, left(btrim(coalesce(p_note, '')), 250), left(btrim(coalesce(p_label, '')), 80));
  RETURN jsonb_build_object('ok', true, 'code', v_code);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_shared_cart(p_code text)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE v_row record;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = '_check_rpc_rate_limit') THEN
    IF NOT public._check_rpc_rate_limit('shared_cart:read:global', 600, 300) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'rate_limited');
    END IF;
  END IF;
  SELECT code, items, note, created_by_label, created_at, expires_at
  INTO v_row
  FROM public.shared_carts
  WHERE upper(code) = upper(btrim(coalesce(p_code, '')))
    AND expires_at > now()
  LIMIT 1;
  IF v_row IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found');
  END IF;
  RETURN jsonb_build_object(
    'ok', true, 'code', v_row.code, 'items', v_row.items,
    'note', v_row.note, 'label', v_row.created_by_label, 'createdAt', v_row.created_at
  );
END;
$$;

REVOKE ALL ON FUNCTION public.create_shared_cart(jsonb, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_shared_cart(jsonb, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.get_shared_cart(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_shared_cart(text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4) Verified Product Reviews (Feature #9)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  part_id text NOT NULL,
  part_name text NOT NULL DEFAULT '',
  reviewer_name text NOT NULL,
  reviewer_phone text NOT NULL DEFAULT '',
  rating smallint NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment text NOT NULL DEFAULT '',
  verified_purchase boolean NOT NULL DEFAULT false,
  approved boolean NOT NULL DEFAULT false,
  admin_reply text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_reviews_part_approved
  ON public.product_reviews (part_id, approved, created_at DESC);

ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.product_reviews FROM PUBLIC, anon, authenticated;
-- Security (PII protection): anon can NEVER read reviewer_phone; only safe public columns are granted.
GRANT SELECT (id, part_id, part_name, reviewer_name, rating, comment, verified_purchase, approved, admin_reply, created_at)
  ON public.product_reviews TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.product_reviews TO authenticated;

DROP POLICY IF EXISTS "product_reviews_public_approved" ON public.product_reviews;
CREATE POLICY "product_reviews_public_approved"
  ON public.product_reviews FOR SELECT TO anon, authenticated
  USING (approved = true OR public.is_admin());

DROP POLICY IF EXISTS "product_reviews_admin_all" ON public.product_reviews;
CREATE POLICY "product_reviews_admin_all"
  ON public.product_reviews FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.submit_product_review(
  p_part_id text,
  p_reviewer_name text,
  p_rating smallint,
  p_comment text,
  p_phone text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_clean_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_part record;
  v_id uuid;
BEGIN
  IF btrim(coalesce(p_part_id, '')) = '' OR length(btrim(coalesce(p_reviewer_name, ''))) < 2 OR p_rating < 1 OR p_rating > 5 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_input');
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = '_check_rpc_rate_limit') THEN
    IF NOT public._check_rpc_rate_limit('review:' || coalesce(nullif(v_clean_phone, ''), left(btrim(p_reviewer_name), 30)), 5, 900) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'rate_limited');
    END IF;
  END IF;
  SELECT id, name INTO v_part FROM public.spare_parts WHERE id = p_part_id LIMIT 1;
  IF v_part IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'part_not_found');
  END IF;

  INSERT INTO public.product_reviews (part_id, part_name, reviewer_name, reviewer_phone, rating, comment, approved)
  VALUES (
    v_part.id, v_part.name, left(btrim(p_reviewer_name), 60),
    left(v_clean_phone, 20), p_rating, left(btrim(coalesce(p_comment, '')), 600), false
  )
  RETURNING id INTO v_id;

  RETURN jsonb_build_object('ok', true, 'id', v_id, 'pending_approval', true);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_product_review(text, text, smallint, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_product_review(text, text, smallint, text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5) Product Q&A (Feature #10)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  part_id text NOT NULL,
  part_name text NOT NULL DEFAULT '',
  asker_name text NOT NULL,
  question text NOT NULL,
  answer text NOT NULL DEFAULT '',
  published boolean NOT NULL DEFAULT false,
  answered_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_questions_part_pub
  ON public.product_questions (part_id, published, created_at DESC);

ALTER TABLE public.product_questions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.product_questions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.product_questions TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.product_questions TO authenticated;

DROP POLICY IF EXISTS "product_questions_public_read" ON public.product_questions;
CREATE POLICY "product_questions_public_read"
  ON public.product_questions FOR SELECT TO anon, authenticated
  USING (published = true OR public.is_admin());

DROP POLICY IF EXISTS "product_questions_admin_all" ON public.product_questions;
CREATE POLICY "product_questions_admin_all"
  ON public.product_questions FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.submit_product_question(
  p_part_id text,
  p_asker_name text,
  p_question text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $$
DECLARE
  v_part record;
  v_id uuid;
BEGIN
  IF btrim(coalesce(p_part_id, '')) = '' OR length(btrim(coalesce(p_question, ''))) < 4 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_input');
  END IF;
  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = '_check_rpc_rate_limit') THEN
    IF NOT public._check_rpc_rate_limit('qa:' || left(btrim(coalesce(p_asker_name, 'guest')), 30), 6, 900) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'rate_limited');
    END IF;
  END IF;
  SELECT id, name INTO v_part FROM public.spare_parts WHERE id = p_part_id LIMIT 1;
  IF v_part IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'part_not_found');
  END IF;
  INSERT INTO public.product_questions (part_id, part_name, asker_name, question, published)
  VALUES (v_part.id, v_part.name, left(coalesce(nullif(btrim(p_asker_name), ''), 'عميل'), 60), left(btrim(p_question), 500), false)
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'id', v_id);
END;
$$;

REVOKE ALL ON FUNCTION public.submit_product_question(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_product_question(text, text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6) Admin Order Internal Notes (Feature #15)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.order_internal_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id text NOT NULL,
  author text NOT NULL DEFAULT 'admin',
  note text NOT NULL,
  pinned boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_order_internal_notes_order
  ON public.order_internal_notes (order_id, created_at DESC);

ALTER TABLE public.order_internal_notes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.order_internal_notes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.order_internal_notes TO authenticated;

DROP POLICY IF EXISTS "order_internal_notes_admin_only" ON public.order_internal_notes;
CREATE POLICY "order_internal_notes_admin_only"
  ON public.order_internal_notes FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- -----------------------------------------------------------------------------
-- 7) Admin WhatsApp Reply Templates (Feature #16)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_message_templates (
  id text PRIMARY KEY,
  title text NOT NULL,
  category text NOT NULL DEFAULT 'orders',
  body text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_message_templates ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.admin_message_templates FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_message_templates TO authenticated;

DROP POLICY IF EXISTS "admin_msg_templates_admin_only" ON public.admin_message_templates;
CREATE POLICY "admin_msg_templates_admin_only"
  ON public.admin_message_templates FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

INSERT INTO public.admin_message_templates (id, title, category, body, sort_order)
VALUES
  ('tpl_order_confirm', 'تأكيد استلام الطلب', 'orders', 'أهلاً {client_name}، تم استلام طلبك رقم {order_id} بقيمة {total} من ELZOGHBI MARKET وجاري التجهيز الآن.', 1),
  ('tpl_order_shipped', 'إشعار خروج الطلب للشحن', 'orders', 'أهلاً {client_name}، طلبك رقم {order_id} خرج مع المندوب الآن. يرجى التأكد من إتاحة الموبايل للاستلام والمعاينة.', 2),
  ('tpl_restock_ready', 'توفر منتج من قائمة الانتظار', 'stock', 'أهلاً {client_name}، المنتج الذي طلبت التنبيه عليه أصبح متوفراً الآن في ELZOGHBI MARKET. تواصل معنا للحجز.', 3),
  ('tpl_warranty_update', 'تحديث حالة الضمان', 'warranty', 'أهلاً {client_name}، تم تحديث حالة طلب الضمان الخاص بك في ELZOGHBI MARKET. يسعدنا تواصلك لاستكمال الإجراء.', 4)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 8) Server-Backed Product Bundles (Feature #19)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_bundles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  subtitle text NOT NULL DEFAULT '',
  part_ids text[] NOT NULL DEFAULT '{}'::text[],
  discount_pct numeric NOT NULL DEFAULT 0 CHECK (discount_pct >= 0 AND discount_pct <= 70),
  active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_bundles_active
  ON public.product_bundles (active, sort_order ASC);

ALTER TABLE public.product_bundles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.product_bundles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.product_bundles TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.product_bundles TO authenticated;

DROP POLICY IF EXISTS "product_bundles_public_read" ON public.product_bundles;
CREATE POLICY "product_bundles_public_read"
  ON public.product_bundles FOR SELECT TO anon, authenticated
  USING (active = true OR public.is_admin());

DROP POLICY IF EXISTS "product_bundles_admin_write" ON public.product_bundles;
CREATE POLICY "product_bundles_admin_write"
  ON public.product_bundles FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- -----------------------------------------------------------------------------
-- 9) Performance & Egress Composite Indexes on Existing Core Tables
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_spare_parts_stock_soldout
  ON public.spare_parts (sold_out, stock);

CREATE INDEX IF NOT EXISTS idx_orders_created_status
  ON public.orders (created_at DESC, status);

COMMIT;

-- =============================================================================
-- [2] استعلامات تحقق بعد التنفيذ (Post-Execution Verification)
-- =============================================================================
-- SELECT table_name FROM information_schema.tables
-- WHERE table_schema = 'public'
--   AND table_name IN (
--     'client_devices', 'client_wishlists', 'shared_carts',
--     'product_reviews', 'product_questions', 'order_internal_notes',
--     'admin_message_templates', 'product_bundles'
--   );
--
-- =============================================================================
-- [3] التراجع (Rollback)
-- =============================================================================
-- DROP FUNCTION IF EXISTS public.client_get_devices(text, text, text);
-- DROP FUNCTION IF EXISTS public.client_save_device(text, text, text, text, text, text, text);
-- DROP FUNCTION IF EXISTS public.client_delete_device(text, uuid, text, text);
-- DROP FUNCTION IF EXISTS public.client_get_wishlist(text, text, text);
-- DROP FUNCTION IF EXISTS public.client_sync_wishlist(text, text[], text, text);
-- DROP FUNCTION IF EXISTS public.create_shared_cart(jsonb, text, text);
-- DROP FUNCTION IF EXISTS public.get_shared_cart(text);
-- DROP FUNCTION IF EXISTS public.submit_product_review(text, text, smallint, text, text);
-- DROP FUNCTION IF EXISTS public.submit_product_question(text, text, text);
-- DROP TABLE IF EXISTS public.client_devices, public.client_wishlists, public.shared_carts,
--   public.product_reviews, public.product_questions, public.order_internal_notes,
--   public.admin_message_templates, public.product_bundles;

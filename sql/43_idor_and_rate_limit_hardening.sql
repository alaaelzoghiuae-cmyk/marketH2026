-- =============================================================================
-- ELZOGHBI MARKET — SQL 43: IDOR Closure & Database Rate Limiting (2026-12-08)
-- =============================================================================
-- الشرح:
--   1) إنشاء جدول داخلي `_rpc_rate_limits` ودالة `_check_rpc_rate_limit` لحماية
--      الدوال الحساسة من التخمين والهجمات الآلية (Rate Limiting على مستوى قاعدة البيانات).
--   2) إغلاق ثغرة IDOR / تسريب الأسماء في `client_request_password_reset`:
--      - إزالة إرجاع `client_name` نهائياً وإزالة التمييز بين `not_found` و`queued_for_admin`.
--      - تقييد المحاولات (3 محاولات / 15 دقيقة لكل رقم).
--   3) إغلاق ثغرة IDOR في `mark_notifications_state` و `get_notification_states`:
--      - منع الزوار المجهولين من قراءة أو مسح أو تعديل إشعارات أي عميل آخر.
--      - التحقق الإلزامي عبر `is_admin()` للأدمن، وعبر `_verify_client_credentials` للعميل.
--      - إسقاط التوقيعات القديمة غير المحمية.
--   4) إغلاق ثغرة IDOR في دوال الموبايلات المفقودة (`lost_phone_*`):
--      - إبقاء خدمة الموبايلات المفقودة INTERNAL وراء فلاجاتها (قاعدة 8).
--      - التحقق الإلزامي من هوية `p_owner_client_id` / `p_claimant_client_id` / `p_from_client_id`
--        عبر `is_admin() OR _verify_client_credentials(...)`.
--   5) إضافة Rate Limiting إلى `validate_promo_code` مع الحفاظ على نفس العقد البرمجي.
--
-- =============================================================================
-- [1] استعلام تحقق قبل التنفيذ (Pre-Execution Verification — شغّله أولاً للمراجعة)
-- =============================================================================
-- SELECT proname, pg_get_function_identity_arguments(oid) AS args
-- FROM pg_proc
-- WHERE pronamespace = 'public'::regnamespace
--   AND proname IN (
--     'client_request_password_reset',
--     'mark_notifications_state',
--     'get_notification_states',
--     'lost_phone_my_reports',
--     'lost_phone_my_claims',
--     'lost_phone_my_shop',
--     'lost_phone_submit_report',
--     'lost_phone_submit_claim',
--     'lost_phone_contact_request',
--     'lost_phone_apply_shop',
--     'validate_promo_code',
--     '_verify_client_credentials'
--   )
-- ORDER BY proname;

BEGIN;

-- -----------------------------------------------------------------------------
-- 1) Internal DB Rate Limit Table & Helper (RLS enabled, no direct client access)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public._rpc_rate_limits (
  id bigserial PRIMARY KEY,
  bucket text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_rpc_rate_limits_bucket_created
  ON public._rpc_rate_limits (bucket, created_at DESC);

ALTER TABLE public._rpc_rate_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public._rpc_rate_limits FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public._check_rpc_rate_limit(
  p_bucket text,
  p_max_hits int,
  p_window_seconds int
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_hits int;
  v_clean_bucket text := left(coalesce(nullif(btrim(p_bucket), ''), 'global'), 160);
BEGIN
  -- Prune expired entries for this bucket
  DELETE FROM public._rpc_rate_limits
  WHERE bucket = v_clean_bucket
    AND created_at < now() - make_interval(secs => GREATEST(1, p_window_seconds));

  SELECT count(*) INTO v_hits
  FROM public._rpc_rate_limits
  WHERE bucket = v_clean_bucket
    AND created_at >= now() - make_interval(secs => GREATEST(1, p_window_seconds));

  IF v_hits >= GREATEST(1, p_max_hits) THEN
    RETURN false;
  END IF;

  INSERT INTO public._rpc_rate_limits (bucket) VALUES (v_clean_bucket);
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public._check_rpc_rate_limit(text, int, int) FROM PUBLIC, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 2) IDOR Fix #1: client_request_password_reset (No name leak, no enumeration, rate limited)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.client_request_password_reset(
  p_phone text,
  p_identity text DEFAULT '',
  p_otp text DEFAULT '',
  p_new_password text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cli record;
  v_clean_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_req_id text := 'rst_' || (extract(epoch FROM now()) * 1000)::bigint::text;
BEGIN
  IF length(v_clean_phone) < 10 OR length(coalesce(p_new_password, '')) < 6 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid');
  END IF;

  -- Rate limit: max 3 password reset attempts per phone per 15 minutes
  IF NOT public._check_rpc_rate_limit('pw_reset:' || v_clean_phone, 3, 900) THEN
    RETURN jsonb_build_object(
      'ok', false,
      'reason', 'rate_limited',
      'message', 'تم تجاوز عدد المحاولات المسموح — حاول مرة أخرى بعد 15 دقيقة.'
    );
  END IF;

  SELECT * INTO v_cli
  FROM public.clients
  WHERE regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') = v_clean_phone
  LIMIT 1;

  -- Anti-enumeration: never leak whether phone exists or client's name!
  IF v_cli IS NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'mode', 'queued_for_admin',
      'message', 'إذا كان الرقم مسجلاً لدينا، تم إرسال طلب استعادة كلمة المرور للإدارة للمراجعة.'
    );
  END IF;

  -- Valid admin-issued OTP allows instant password reset (still no name disclosure)
  IF length(btrim(coalesce(p_otp, ''))) >= 4
     AND coalesce(to_jsonb(v_cli)->>'reset_otp', to_jsonb(v_cli)->>'resetOtp', '') <> ''
     AND btrim(p_otp) = coalesce(to_jsonb(v_cli)->>'reset_otp', to_jsonb(v_cli)->>'resetOtp', '') THEN
    UPDATE public.clients SET password = p_new_password WHERE id = v_cli.id;
    RETURN jsonb_build_object(
      'ok', true,
      'mode', 'instant_otp',
      'message', 'تم التحقق من الكود وتحديث كلمة المرور بنجاح. يمكنك تسجيل الدخول الآن.'
    );
  END IF;

  -- Queue for admin approval (preserves admin full control over client passwords per Rule 4)
  PERFORM public._jsonb_insert('account_requests', jsonb_build_object(
    'id', v_req_id,
    'account_category', 'password_reset',
    'shop_name', coalesce(v_cli.name, 'عميل'),
    'owner_name', left(coalesce(nullif(btrim(p_identity), ''), v_cli.owner, v_cli.name, ''), 120),
    'phone', v_cli.phone,
    'requested_password', p_new_password,
    'shop_type', 'طلب استعادة كلمة مرور',
    'notes', 'طلب استعادة كلمة مرور لحساب قائم (' || v_cli.id || ')',
    'created_at', to_char(now(), 'YYYY-MM-DD HH24:MI'),
    'status', 'pending'
  ));

  RETURN jsonb_build_object(
    'ok', true,
    'mode', 'queued_for_admin',
    'message', 'إذا كان الرقم مسجلاً لدينا، تم إرسال طلب استعادة كلمة المرور للإدارة للمراجعة.'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.client_request_password_reset(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_request_password_reset(text, text, text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3) IDOR Fix #2: Notification State RPCs (Strict admin JWT OR verified client credentials)
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.mark_notifications_state(text[], text, text, text);
DROP FUNCTION IF EXISTS public.get_notification_states(text, text);

CREATE OR REPLACE FUNCTION public.mark_notifications_state(
  p_notif_ids text[],
  p_state text,
  p_actor_type text DEFAULT 'admin',
  p_actor_id text DEFAULT 'admin',
  p_client_phone text DEFAULT NULL,
  p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_nid text;
  v_count int := 0;
  v_clean_actor text := coalesce(nullif(btrim(p_actor_id), ''), 'global');
BEGIN
  IF p_state NOT IN ('unread', 'read', 'archived', 'deleted') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_state');
  END IF;

  IF p_actor_type NOT IN ('admin', 'client') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_actor_type');
  END IF;

  IF p_actor_type = 'admin' AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden_admin_only');
  END IF;

  IF p_actor_type = 'client'
     AND NOT public.is_admin()
     AND NOT public._verify_client_credentials(v_clean_actor, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized_client');
  END IF;

  IF p_notif_ids IS NULL OR array_length(p_notif_ids, 1) IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'updated', 0);
  END IF;

  FOREACH v_nid IN ARRAY p_notif_ids LOOP
    IF v_nid IS NOT NULL AND length(btrim(v_nid)) > 0 THEN
      INSERT INTO public.notification_states (
        notif_id, actor_type, actor_id, state,
        read_at, archived_at, deleted_at, updated_at
      )
      VALUES (
        btrim(v_nid), p_actor_type, v_clean_actor, p_state,
        CASE WHEN p_state IN ('read', 'archived') THEN now() ELSE NULL END,
        CASE WHEN p_state = 'archived' THEN now() ELSE NULL END,
        CASE WHEN p_state = 'deleted' THEN now() ELSE NULL END,
        now()
      )
      ON CONFLICT (notif_id, actor_type, actor_id)
      DO UPDATE SET
        state = EXCLUDED.state,
        read_at = COALESCE(EXCLUDED.read_at, notification_states.read_at),
        archived_at = COALESCE(EXCLUDED.archived_at, notification_states.archived_at),
        deleted_at = COALESCE(EXCLUDED.deleted_at, notification_states.deleted_at),
        updated_at = now();
      v_count := v_count + 1;
    END IF;
  END LOOP;

  IF p_actor_type = 'admin' AND EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'site_settings'
  ) THEN
    UPDATE public.site_settings
    SET notifications = COALESCE((
      SELECT jsonb_agg(
        CASE
          WHEN (elem->>'id') = ANY(p_notif_ids) THEN
            CASE
              WHEN p_state = 'deleted' THEN NULL
              WHEN p_state = 'archived' THEN elem || jsonb_build_object('read', true, 'archived', true)
              WHEN p_state = 'read' THEN elem || jsonb_build_object('read', true)
              ELSE elem || jsonb_build_object('read', false)
            END
          ELSE elem
        END
      )
      FROM jsonb_array_elements(COALESCE(site_settings.notifications, '[]'::jsonb)) AS elem
      WHERE NOT ((elem->>'id') = ANY(p_notif_ids) AND p_state = 'deleted')
    ), '[]'::jsonb),
    updated_at = now()
    WHERE id = 'main';
  END IF;

  RETURN jsonb_build_object('ok', true, 'updated', v_count, 'state', p_state);
END;
$$;

REVOKE ALL ON FUNCTION public.mark_notifications_state(text[], text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_notifications_state(text[], text, text, text, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_notification_states(
  p_actor_type text DEFAULT 'admin',
  p_actor_id text DEFAULT 'admin',
  p_client_phone text DEFAULT NULL,
  p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result jsonb;
  v_clean_actor text := coalesce(nullif(btrim(p_actor_id), ''), 'global');
BEGIN
  IF p_actor_type = 'admin' AND NOT public.is_admin() THEN
    RETURN '{}'::jsonb;
  END IF;

  IF p_actor_type = 'client'
     AND NOT public.is_admin()
     AND NOT public._verify_client_credentials(v_clean_actor, p_client_phone, p_client_password) THEN
    RETURN '{}'::jsonb;
  END IF;

  SELECT COALESCE(
    jsonb_object_agg(
      notif_id,
      jsonb_build_object(
        'state', state,
        'readAt', read_at,
        'updatedAt', updated_at
      )
    ),
    '{}'::jsonb
  )
  INTO v_result
  FROM public.notification_states
  WHERE actor_type = p_actor_type
    AND actor_id = v_clean_actor;

  RETURN COALESCE(v_result, '{}'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_notification_states(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_notification_states(text, text, text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4) IDOR Fix #3: Lost Phones RPCs (Verify owner/claimant credentials; keep INTERNAL)
-- -----------------------------------------------------------------------------
DROP FUNCTION IF EXISTS public.lost_phone_my_reports(text);
DROP FUNCTION IF EXISTS public.lost_phone_my_claims(text);
DROP FUNCTION IF EXISTS public.lost_phone_my_shop(text);
DROP FUNCTION IF EXISTS public.lost_phone_submit_report(text, text, text, text, text, text, text, text, text, text, date, text, text);
DROP FUNCTION IF EXISTS public.lost_phone_submit_claim(text, text, text);
DROP FUNCTION IF EXISTS public.lost_phone_contact_request(text, text, text);
DROP FUNCTION IF EXISTS public.lost_phone_apply_shop(text, text, text, text);

CREATE OR REPLACE FUNCTION public.lost_phone_my_reports(
  p_owner_client_id text,
  p_client_phone text DEFAULT NULL,
  p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE out_rows jsonb;
BEGIN
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_owner_client_id, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized', 'reports', '[]'::jsonb);
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'report_code', report_code, 'brand', brand, 'model', model, 'variant', variant, 'color', color,
    'incident_type', incident_type, 'incident_date', incident_date, 'area_general', area_general,
    'status', status, 'verification_status', verification_status, 'is_public', is_public, 'created_at', created_at
  ) ORDER BY created_at DESC), '[]'::jsonb) INTO out_rows
  FROM public.lost_phone_reports WHERE owner_client_id = p_owner_client_id;
  RETURN jsonb_build_object('ok', true, 'reports', out_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.lost_phone_my_claims(
  p_claimant_client_id text,
  p_client_phone text DEFAULT NULL,
  p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE out_rows jsonb;
BEGIN
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_claimant_client_id, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized', 'claims', '[]'::jsonb);
  END IF;
  SELECT coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'report_id', c.report_id, 'status', c.status, 'created_at', c.created_at,
    'report_code', r.report_code, 'brand', r.brand, 'model', r.model
  ) ORDER BY c.created_at DESC), '[]'::jsonb) INTO out_rows
  FROM public.lost_phone_claims c JOIN public.lost_phone_reports r ON r.id = c.report_id
  WHERE c.claimant_client_id = p_claimant_client_id;
  RETURN jsonb_build_object('ok', true, 'claims', out_rows);
END;
$$;

CREATE OR REPLACE FUNCTION public.lost_phone_my_shop(
  p_owner_client_id text,
  p_client_phone text DEFAULT NULL,
  p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE out_row jsonb;
BEGIN
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_owner_client_id, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized', 'shop', NULL);
  END IF;
  SELECT to_jsonb(x) INTO out_row FROM (
    SELECT id, shop_name, area_general, status, checks_used, checks_limit, created_at
    FROM public.lost_phone_shops WHERE owner_client_id = p_owner_client_id
    ORDER BY created_at DESC LIMIT 1
  ) x;
  RETURN jsonb_build_object('ok', true, 'shop', out_row);
END;
$$;

CREATE OR REPLACE FUNCTION public.lost_phone_submit_report(
  p_owner_client_id text, p_brand text, p_model text, p_variant text, p_color text,
  p_description text, p_marks text, p_imei text, p_serial text,
  p_incident_type text, p_incident_date date, p_area text, p_evidence_note text,
  p_client_phone text DEFAULT NULL, p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_hmac text; v_code text; v_id uuid;
BEGIN
  IF NOT public.krombo_flag_allows('lost_phones_report_submission', p_owner_client_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unavailable', 'message', 'خدمة تسجيل البلاغات غير متاحة حالياً');
  END IF;
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_owner_client_id, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized', 'message', 'سجّل الدخول بحسابك المؤكد أولاً');
  END IF;
  IF NOT public.krombo_imei_valid(p_imei) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_imei', 'message', 'رقم IMEI غير صحيح — تأكد من الرقم (15 رقماً)');
  END IF;
  v_hmac := public.krombo_hmac(p_imei);
  IF EXISTS (SELECT 1 FROM public.lost_phone_reports WHERE imei_hmac = v_hmac AND status NOT IN ('closed', 'rejected')) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'duplicate', 'message', 'يوجد بلاغ مفتوح مرتبط بهذا الجهاز بالفعل');
  END IF;
  v_code := 'LP-' || upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6));
  INSERT INTO public.lost_phone_reports (report_code, owner_client_id, brand, model, variant, color, description, distinctive_marks, imei_hmac, serial_hmac, incident_type, incident_date, area_general, evidence_note)
  VALUES (v_code, p_owner_client_id, trim(p_brand), trim(p_model), nullif(trim(coalesce(p_variant, '')), ''), nullif(trim(coalesce(p_color, '')), ''),
          nullif(trim(coalesce(p_description, '')), ''), nullif(trim(coalesce(p_marks, '')), ''), v_hmac,
          CASE WHEN coalesce(trim(p_serial), '') = '' THEN NULL ELSE public.krombo_hmac(p_serial) END,
          CASE WHEN p_incident_type = 'stolen' THEN 'stolen' ELSE 'lost' END, p_incident_date,
          nullif(trim(coalesce(p_area, '')), ''), nullif(trim(coalesce(p_evidence_note, '')), ''))
  RETURNING id INTO v_id;
  INSERT INTO public.lost_phone_audit (actor, action, entity, entity_id, detail)
  VALUES (p_owner_client_id, 'report_submitted', 'report', v_id::text, v_code);
  RETURN jsonb_build_object('ok', true, 'report_code', v_code, 'status', 'pending_review');
END;
$$;

CREATE OR REPLACE FUNCTION public.lost_phone_submit_claim(
  p_report_code text, p_claimant_client_id text, p_evidence_note text,
  p_client_phone text DEFAULT NULL, p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_id uuid; v_report_id uuid;
BEGIN
  IF NOT public.krombo_flag_allows('lost_phones_claims', p_claimant_client_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unavailable', 'message', 'طلبات الاستعادة غير متاحة حالياً');
  END IF;
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_claimant_client_id, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized', 'message', 'سجّل الدخول بحسابك المؤكد أولاً');
  END IF;
  SELECT id INTO v_report_id FROM public.lost_phone_reports WHERE report_code = p_report_code AND status IN ('pending_review', 'active');
  IF v_report_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'البلاغ غير موجود أو مغلق');
  END IF;
  IF EXISTS (SELECT 1 FROM public.lost_phone_claims WHERE report_id = v_report_id AND claimant_client_id = p_claimant_client_id AND status NOT IN ('rejected', 'cancelled', 'closed')) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'duplicate', 'message', 'لديك طلب مفتوح على هذا البلاغ بالفعل');
  END IF;
  INSERT INTO public.lost_phone_claims (report_id, claimant_client_id, evidence_note)
  VALUES (v_report_id, p_claimant_client_id, nullif(trim(coalesce(p_evidence_note, '')), '')) RETURNING id INTO v_id;
  INSERT INTO public.lost_phone_audit (actor, action, entity, entity_id, detail)
  VALUES (p_claimant_client_id, 'claim_submitted', 'claim', v_id::text, v_report_id::text);
  RETURN jsonb_build_object('ok', true, 'claim_id', v_id, 'status', 'submitted');
END;
$$;

CREATE OR REPLACE FUNCTION public.lost_phone_contact_request(
  p_report_code text, p_from_client_id text, p_message text,
  p_client_phone text DEFAULT NULL, p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_id uuid; v_report_id uuid;
BEGIN
  IF NOT public.krombo_flag_allows('lost_phones_secure_contact', p_from_client_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unavailable', 'message', 'التواصل الآمن غير متاح حالياً');
  END IF;
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_from_client_id, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized', 'message', 'سجّل الدخول بحسابك المؤكد أولاً');
  END IF;
  SELECT id INTO v_report_id FROM public.lost_phone_reports WHERE report_code = p_report_code AND status = 'active' AND contact_opt_in = true;
  IF v_report_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'not_available', 'message', 'صاحب البلاغ لا يستقبل طلبات تواصل حالياً');
  END IF;
  IF length(trim(coalesce(p_message, ''))) < 5 THEN
    RETURN jsonb_build_object('ok', false, 'error', 'short_message', 'message', 'اكتب رسالة واضحة (5 أحرف على الأقل)');
  END IF;
  INSERT INTO public.lost_phone_contact_requests (report_id, from_client_id, message)
  VALUES (v_report_id, p_from_client_id, trim(p_message)) RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'request_id', v_id, 'status', 'pending');
END;
$$;

CREATE OR REPLACE FUNCTION public.lost_phone_apply_shop(
  p_owner_client_id text, p_shop_name text, p_area text, p_license_note text,
  p_client_phone text DEFAULT NULL, p_client_password text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT public.krombo_flag_allows('lost_phones_shop_mode', p_owner_client_id) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unavailable', 'message', 'وضع المحلات غير متاح حالياً');
  END IF;
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_owner_client_id, p_client_phone, p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized', 'message', 'سجّل الدخول بحسابك المؤكد أولاً');
  END IF;
  INSERT INTO public.lost_phone_shops (owner_client_id, shop_name, area_general, license_note)
  VALUES (p_owner_client_id, trim(p_shop_name), nullif(trim(coalesce(p_area, '')), ''), nullif(trim(coalesce(p_license_note, '')), ''))
  RETURNING id INTO v_id;
  RETURN jsonb_build_object('ok', true, 'shop_id', v_id, 'status', 'pending');
END;
$$;

REVOKE ALL ON FUNCTION public.lost_phone_my_reports(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lost_phone_my_reports(text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.lost_phone_my_claims(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lost_phone_my_claims(text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.lost_phone_my_shop(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lost_phone_my_shop(text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.lost_phone_submit_report(text, text, text, text, text, text, text, text, text, text, date, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lost_phone_submit_report(text, text, text, text, text, text, text, text, text, text, date, text, text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.lost_phone_submit_claim(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lost_phone_submit_claim(text, text, text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.lost_phone_contact_request(text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lost_phone_contact_request(text, text, text, text, text) TO anon, authenticated;
REVOKE ALL ON FUNCTION public.lost_phone_apply_shop(text, text, text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lost_phone_apply_shop(text, text, text, text, text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5) Rate-limit validate_promo_code (same signature & contract)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.validate_promo_code(
  p_code text,
  p_subtotal numeric DEFAULT 0
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_p public.promo_codes%ROWTYPE;
  v_norm text := upper(btrim(coalesce(p_code, '')));
BEGIN
  IF length(v_norm) < 2 THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'NOT_FOUND');
  END IF;

  -- Campaign-safe limits (review fix 2026-12-08): a per-code bucket keyed by
  -- the guessed code cannot stop code-guessing, but a tight one CAN lock a
  -- live campaign code for real customers. So: generous per-code ceiling
  -- (300/5min = 1/sec sustained on one code) + a global ceiling across all
  -- codes that caps guessing floods.
  IF NOT public._check_rpc_rate_limit('promo:code:' || v_norm, 300, 300) THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'RATE_LIMITED');
  END IF;
  IF NOT public._check_rpc_rate_limit('promo:all', 2000, 300) THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'RATE_LIMITED');
  END IF;

  SELECT * INTO v_p
  FROM public.promo_codes
  WHERE upper(code) = v_norm
    AND coalesce(active, true) = true;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'NOT_FOUND');
  END IF;
  IF v_p.expiry_date IS NOT NULL AND v_p.expiry_date::text < to_char(now(), 'YYYY-MM-DD') THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'EXPIRED');
  END IF;
  IF coalesce(v_p.usage_limit, 0) > 0 AND coalesce(v_p.used_count, 0) >= v_p.usage_limit THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'MAX_USES');
  END IF;
  IF coalesce(p_subtotal, 0) < coalesce(v_p.min_order_amount, 0) THEN
    RETURN jsonb_build_object('valid', false, 'reason', 'MIN_ORDER', 'min_order_amount', v_p.min_order_amount);
  END IF;

  RETURN jsonb_build_object(
    'valid', true,
    'code', v_p.code,
    'type', v_p.type,
    'value', v_p.value,
    'max_discount_cap', v_p.max_discount_cap,
    'min_order_amount', v_p.min_order_amount,
    'description', v_p.description
  );
END;
$$;

REVOKE ALL ON FUNCTION public.validate_promo_code(text, numeric) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_promo_code(text, numeric) TO anon, authenticated;

COMMIT;

-- =============================================================================
-- [2] استعلامات تحقق بعد التنفيذ (Post-Execution Verification)
-- =============================================================================
-- 1) التأكد أن client_request_password_reset لا يرجع client_name أبداً:
--    SELECT public.client_request_password_reset('01099999999', 'test', '', 'NewPass123');
--    -- المتوقع: {"ok": true, "mode": "queued_for_admin", "message": "..."} بدون client_name
-- 2) التأكد أن anon لا يستطيع قراءة/تعديل إشعارات عميل بدون كلمة مرور:
--    SELECT public.get_notification_states('client', 'any_client_id');
--    -- المتوقع: {}
--    SELECT public.mark_notifications_state(ARRAY['n1'], 'deleted', 'client', 'any_client_id');
--    -- المتوقع: {"ok": false, "error": "unauthorized_client"}
-- 3) التأكد أن lost_phone_my_reports يرفض الطلب غير الموثق:
--    SELECT public.lost_phone_my_reports('any_client_id');
--    -- المتوقع: {"ok": false, "error": "unauthorized", "reports": []}
--
-- =============================================================================
-- [3] التراجع (Rollback — عند الحاجة فقط)
-- =============================================================================
-- للتراجع، أعد تشغيل الدوال الأصلية من:
--   - sql/24_security_persistence_egress_audit_2026.sql (لـ client_request_password_reset)
--   - sql/27_persistence_notifications_security_egress_2026.sql (لـ mark/get_notification_states)
--   - sql/19_krombo_platform_lost_phones.sql (لـ lost_phone_*)
--   - sql/37_gemini_audit_hardening_2026-12-04.sql (لـ validate_promo_code)
-- ثم: DROP FUNCTION IF EXISTS public._check_rpc_rate_limit(text, int, int);
--     DROP TABLE IF EXISTS public._rpc_rate_limits;

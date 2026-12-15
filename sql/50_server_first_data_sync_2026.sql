-- =============================================================================
-- ELZOGHBI MARKET — SQL 50: Server-First Data Sync, Concurrency & Session Auth
-- File: sql/50_server_first_data_sync_2026.sql
-- Safe & 100% Idempotent (CREATE IF NOT EXISTS / CREATE OR REPLACE / guarded DO)
-- Numbers 01-49 are untouched. Run manually in Supabase SQL Editor.
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1) MONOTONIC TABLE SYNC VERSIONS + STATEMENT-LEVEL TRIGGERS
--    Fixes in-place edits never busting customer/admin caches.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.table_sync_versions (
  table_name text PRIMARY KEY,
  version bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.table_sync_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.table_sync_versions FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.table_sync_versions TO anon, authenticated;

DROP POLICY IF EXISTS "table_sync_versions_public_read" ON public.table_sync_versions;
CREATE POLICY "table_sync_versions_public_read"
  ON public.table_sync_versions
  FOR SELECT
  TO anon, authenticated
  USING (true);

CREATE OR REPLACE FUNCTION public._bump_table_sync_version()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  INSERT INTO public.table_sync_versions (table_name, version, updated_at)
  VALUES (TG_TABLE_NAME, 1, now())
  ON CONFLICT (table_name) DO UPDATE
    SET version = public.table_sync_versions.version + 1,
        updated_at = now();
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public._bump_table_sync_version() FROM PUBLIC, anon, authenticated;

DO $$
DECLARE
  v_tbl text;
  v_tables text[] := ARRAY[
    'spare_parts', 'brands', 'mobile_models', 'pricing_groups',
    'store_ads', 'showcase_bars', 'promo_codes', 'site_settings',
    'guide_phones', 'feature_flags', 'deleted_catalog_ids',
    'theme_tokens', 'content_blocks', 'page_sections',
    'navigation_items', 'banners_announcements', 'seo_settings',
    'compatibility_part_types', 'compatibility_entries',
    'product_bundles', 'krombo_feature_flags',
    'store_review_entities', 'store_review_entries', 'store_review_questions',
    'auto_templates',
    'product_reviews', 'product_questions'
  ];
BEGIN
  FOREACH v_tbl IN ARRAY v_tables LOOP
    IF to_regclass('public.' || v_tbl) IS NULL THEN
      CONTINUE;
    END IF;

    INSERT INTO public.table_sync_versions (table_name, version, updated_at)
    VALUES (v_tbl, 1, now())
    ON CONFLICT (table_name) DO NOTHING;

    EXECUTE format('DROP TRIGGER IF EXISTS trg_bump_sync_version ON public.%I', v_tbl);
    EXECUTE format(
      'CREATE TRIGGER trg_bump_sync_version AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public._bump_table_sync_version()',
      v_tbl
    );
  END LOOP;
END $$;

-- Ultra-fast single-query get_cache_versions() reading monotonic statement versions
CREATE OR REPLACE FUNCTION public.get_cache_versions()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT COALESCE(
    jsonb_object_agg(table_name, version::text),
    '{}'::jsonb
  )
  FROM public.table_sync_versions;
$$;

REVOKE ALL ON FUNCTION public.get_cache_versions() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_cache_versions() TO anon, authenticated;

-- Publish tiny table_sync_versions table to Supabase Realtime (idempotent)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'table_sync_versions'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.table_sync_versions;
    END IF;
  END IF;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- -----------------------------------------------------------------------------
-- 2) HARDEN site_settings_public VIEW (ALSO STRIP googlePlacesApiKey)
-- -----------------------------------------------------------------------------
DROP VIEW IF EXISTS public.site_settings_public;

CREATE VIEW public.site_settings_public AS
  SELECT
    id,
    ((COALESCE(settings, '{}'::jsonb)
      - 'mobilePushConfig'
      - 'restockWaitlist'
      - 'adminRolesConfig'
      - 'adminPassword'
      - 'ownerPassword'
      - 'telegramBotToken')
      #- '{karambo,reviewsCfg,googlePlacesApiKey}'
    ) AS settings,
    currencies,
    updated_at
  FROM public.site_settings;

GRANT SELECT ON public.site_settings_public TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3) ATOMIC SERVER-FIRST site_settings PATCH RPC (WITH CONFLICT DETECTION)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_patch_site_settings(
  p_patch jsonb DEFAULT '{}'::jsonb,
  p_expected_version bigint DEFAULT NULL,
  p_currencies jsonb DEFAULT NULL,
  p_notifications jsonb DEFAULT NULL,
  p_username text DEFAULT '',
  p_password text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_authorized boolean := false;
  v_row public.site_settings%ROWTYPE;
  v_cur_ver bigint := 0;
  v_next_ver bigint := 1;
  v_clean_patch jsonb;
  v_next_settings jsonb;
  v_next_currencies jsonb;
  v_next_notifs jsonb;
BEGIN
  IF public.is_admin() THEN
    v_authorized := true;
  ELSIF btrim(coalesce(p_username, '')) <> ''
        AND EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = '_admin_owner_ok')
        AND public._admin_owner_ok(p_username, p_password) THEN
    v_authorized := true;
  END IF;

  IF NOT v_authorized THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized_admin');
  END IF;

  IF p_patch IS NOT NULL AND jsonb_typeof(p_patch) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_patch');
  END IF;

  INSERT INTO public.site_settings (id, settings, currencies, notifications, updated_at)
  VALUES ('main', '{}'::jsonb, '{}'::jsonb, '[]'::jsonb, now())
  ON CONFLICT (id) DO NOTHING;

  SELECT * INTO v_row
  FROM public.site_settings
  WHERE id = 'main'
  FOR UPDATE;

  v_cur_ver := COALESCE((v_row.settings->>'_syncVersion')::bigint, 0);

  IF p_expected_version IS NOT NULL AND v_cur_ver > p_expected_version THEN
    RETURN jsonb_build_object(
      'ok', false,
      'error', 'version_conflict',
      'server_version', v_cur_ver,
      'settings', v_row.settings,
      'currencies', v_row.currencies,
      'updated_at', v_row.updated_at
    );
  END IF;

  -- Strip any client-supplied telegramBotToken before saving
  v_clean_patch := COALESCE(p_patch, '{}'::jsonb) - 'telegramBotToken';
  IF v_clean_patch ? 'mobilePushConfig' AND jsonb_typeof(v_clean_patch->'mobilePushConfig') = 'object' THEN
    v_clean_patch := jsonb_set(
      v_clean_patch,
      '{mobilePushConfig}',
      (v_clean_patch->'mobilePushConfig') || jsonb_build_object('telegramBotToken', ''),
      true
    );
  END IF;

  v_next_ver := v_cur_ver + 1;
  v_next_settings := (COALESCE(v_row.settings, '{}'::jsonb) || v_clean_patch)
    || jsonb_build_object(
      '_syncVersion', v_next_ver,
      '_updatedAt', (extract(epoch FROM now()) * 1000)::bigint
    );
  v_next_currencies := COALESCE(p_currencies, v_row.currencies);
  v_next_notifs := COALESCE(p_notifications, v_row.notifications);

  UPDATE public.site_settings
  SET
    settings = v_next_settings,
    currencies = v_next_currencies,
    notifications = v_next_notifs,
    updated_at = now()
  WHERE id = 'main';

  RETURN jsonb_build_object(
    'ok', true,
    'sync_version', v_next_ver,
    'settings', v_next_settings,
    'currencies', v_next_currencies,
    'updated_at', now()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_patch_site_settings(jsonb, bigint, jsonb, jsonb, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_patch_site_settings(jsonb, bigint, jsonb, jsonb, text, text) TO anon, authenticated;

-- Backwards-compatible wrapper for any caller invoking admin_save_site_settings
CREATE OR REPLACE FUNCTION public.admin_save_site_settings(
  p_username text DEFAULT '',
  p_password text DEFAULT '',
  p_settings jsonb DEFAULT '{}'::jsonb,
  p_currencies jsonb DEFAULT NULL,
  p_notifications jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT public.admin_patch_site_settings(
    p_patch => COALESCE(p_settings, '{}'::jsonb),
    p_expected_version => NULL,
    p_currencies => p_currencies,
    p_notifications => p_notifications,
    p_username => p_username,
    p_password => p_password
  );
$$;

REVOKE ALL ON FUNCTION public.admin_save_site_settings(text, text, jsonb, jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_save_site_settings(text, text, jsonb, jsonb, jsonb) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4) SERVER-ISSUED CLIENT SESSIONS (FIXES BROKEN CUSTOMER SYNC UNDER RLS)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.client_sessions (
  token_hash text PRIMARY KEY,
  client_id text NOT NULL,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '30 days'),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_client_sessions_client_exp
  ON public.client_sessions (client_id, expires_at DESC);

ALTER TABLE public.client_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.client_sessions FROM PUBLIC, anon, authenticated;

-- Upgrade _verify_client_credentials to accept EITHER a valid server session token
-- OR the client's real password (automatically fixes all 15+ existing customer RPCs!)
CREATE OR REPLACE FUNCTION public._verify_client_credentials(
  p_client_id text,
  p_phone text,
  p_password text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_stored text;
  v_db_phone text;
  v_secret text := btrim(coalesce(p_password, ''));
BEGIN
  IF btrim(coalesce(p_client_id, '')) = '' OR v_secret = '' THEN
    RETURN false;
  END IF;

  -- Path 1: Valid server-issued opaque session token
  IF EXISTS (
    SELECT 1 FROM public.client_sessions s
    JOIN public.clients c ON c.id = s.client_id
    WHERE s.token_hash = encode(sha256(convert_to(v_secret,'UTF8')),'hex')
      AND s.client_id = p_client_id
      AND s.expires_at > now()
      AND coalesce(c.status,'active') NOT IN ('suspended','blocked','disabled')
  ) THEN
    RETURN true;
  END IF;

  -- Path 2: Direct password verification (legacy & password-change flows)
  SELECT password, phone INTO v_stored, v_db_phone
  FROM public.clients
  WHERE id = p_client_id
  LIMIT 1;

  IF v_stored IS NULL THEN
    RETURN false;
  END IF;

  IF btrim(coalesce(p_phone, '')) <> ''
     AND regexp_replace(coalesce(v_db_phone, ''), '[^0-9]', '', 'g')
         <> regexp_replace(p_phone, '[^0-9]', '', 'g') THEN
    RETURN false;
  END IF;

  RETURN v_stored = p_password;
END;
$$;

REVOKE ALL ON FUNCTION public._verify_client_credentials(text, text, text) FROM PUBLIC, anon, authenticated;

-- New non-colliding login RPC returning client (password scrubbed) + 30-day session token
CREATE OR REPLACE FUNCTION public.client_login_v2(
  p_identifier text,
  p_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_raw text := lower(btrim(coalesce(p_identifier, '')));
  v_digits text := regexp_replace(v_raw, '[^0-9]', '', 'g');
  v_cli public.clients%ROWTYPE;
  v_token text;
  v_safe_cli jsonb;
BEGIN
  IF v_raw = '' OR coalesce(p_password, '') = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_input');
  END IF;

  IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = '_check_rpc_rate_limit') THEN
    IF NOT public._check_rpc_rate_limit('client_login:' || coalesce(nullif(v_digits, ''), v_raw), 15, 900) THEN
      RETURN jsonb_build_object('ok', false, 'reason', 'rate_limited');
    END IF;
  END IF;

  SELECT * INTO v_cli
  FROM public.clients
  WHERE (length(v_digits) >= 7 AND regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') = v_digits)
     OR (position('@' IN v_raw) > 0 AND lower(btrim(coalesce(email, ''))) = v_raw)
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_credentials');
  END IF;

  IF coalesce(v_cli.password, '') <> p_password THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_credentials');
  END IF;

  IF lower(coalesce(v_cli.status, 'active')) IN ('suspended', 'blocked', 'disabled') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'account_disabled');
  END IF;

  -- Prune expired tokens for this client and issue a fresh 30-day session token
  DELETE FROM public.client_sessions WHERE client_id = v_cli.id AND expires_at <= now();
  v_token := 'cs_' || encode(gen_random_bytes(24), 'hex');
  INSERT INTO public.client_sessions (token_hash, client_id, expires_at)
  VALUES (encode(sha256(convert_to(v_token,'UTF8')),'hex'), v_cli.id, now() + interval '30 days');

  v_safe_cli := to_jsonb(v_cli) - 'password' - 'reset_otp' - 'resetOtp' - 'requested_new_password';
  RETURN jsonb_build_object(
    'ok', true,
    'session_token', v_token,
    'client', v_safe_cli
  );
END;
$$;

REVOKE ALL ON FUNCTION public.client_login_v2(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_login_v2(text, text) TO anon, authenticated;

-- Re-hydrate logged-in customer profile/wallet/ledger from server using session token
CREATE OR REPLACE FUNCTION public.client_get_me(
  p_client_id text,
  p_session_token text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cli public.clients%ROWTYPE;
BEGIN
  IF NOT public._verify_client_credentials(p_client_id, '', p_session_token) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthorized');
  END IF;

  SELECT * INTO v_cli FROM public.clients WHERE id = p_client_id LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'client', to_jsonb(v_cli) - 'password' - 'reset_otp' - 'resetOtp' - 'requested_new_password'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.client_get_me(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_get_me(text, text) TO anon, authenticated;

-- Revoke client session on logout
CREATE OR REPLACE FUNCTION public.client_logout_session(p_session_token text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF btrim(coalesce(p_session_token, '')) <> '' THEN
    DELETE FROM public.client_sessions WHERE token_hash = encode(sha256(convert_to(btrim(p_session_token),'UTF8')),'hex');
  END IF;
  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.client_logout_session(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_logout_session(text) TO anon, authenticated;

-- Update register_client_account to also return a fresh session_token on individual signup
CREATE OR REPLACE FUNCTION public.register_client_account(p_client jsonb, p_request jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_phone    text := nullif(btrim(coalesce(p_client->>'phone', '')), '');
  v_name     text := nullif(btrim(coalesce(p_client->>'name', '')), '');
  v_password text := coalesce(p_client->>'password', '');
  v_id       text := coalesce(nullif(btrim(p_client->>'id'), ''), 'cli_' || (extract(epoch FROM now()) * 1000)::bigint::text);
  v_safe_cli jsonb;
  v_safe_req jsonb;
  v_token    text;
BEGIN
  IF v_phone IS NULL OR length(v_phone) < 10 OR v_name IS NULL OR length(v_name) < 3 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid');
  END IF;
  IF length(v_password) < 6 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'weak_password');
  END IF;
  IF EXISTS (SELECT 1 FROM public.clients WHERE phone = v_phone) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'phone_exists');
  END IF;

  v_safe_cli := jsonb_strip_nulls(jsonb_build_object(
    'id', v_id,
    'name', left(v_name, 120),
    'owner', left(coalesce(p_client->>'owner', v_name), 120),
    'phone', left(v_phone, 24),
    'email', left(coalesce(p_client->>'email', ''), 160),
    'birth_date', nullif(left(coalesce(p_client->>'birth_date', p_client->>'birthDate', ''), 20), ''),
    'referral_code', coalesce(nullif(p_client->'data'->>'referralCode', ''), 'REF-' || right(regexp_replace(v_phone, '[^0-9]', '', 'g'), 5)),
    'referred_by_code', left(coalesce(p_client->>'referred_by_code', p_client->>'referredByCode', ''), 32),
    'saved_family_devices', '[]'::jsonb,
    'password', v_password,
    'address', left(coalesce(p_client->>'address', ''), 300),
    'secondary_address', left(coalesce(p_client->>'secondary_address', p_client->>'secondaryAddress', ''), 300),
    'group_id', 'grp_default',
    'wallet_balance', 0,
    'credit_limit', 0,
    'ledger', '[]'::jsonb,
    'status', 'active',
    'account_type', 'individual',
    'avatar', left(coalesce(p_client->>'avatar', '👤'), 16),
    'avatar_bg', left(coalesce(p_client->>'avatar_bg', p_client->>'avatarBg', 'bg-emerald-600'), 40),
    'data', coalesce(p_client->'data', '{}'::jsonb) - 'password'
  ));

  PERFORM public._jsonb_insert('clients', v_safe_cli);

  IF p_request IS NOT NULL THEN
    v_safe_req := jsonb_strip_nulls(jsonb_build_object(
      'id', coalesce(nullif(btrim(p_request->>'id'), ''), 'req_' || (extract(epoch FROM now()) * 1000)::bigint::text),
      'account_category', 'individual',
      'shop_name', left(coalesce(p_request->>'shop_name', p_request->>'shopName', v_name), 120),
      'owner_name', left(coalesce(p_request->>'owner_name', p_request->>'ownerName', v_name), 120),
      'phone', left(v_phone, 24),
      'email', left(coalesce(p_request->>'email', ''), 160),
      'birth_date', nullif(left(coalesce(p_request->>'birth_date', p_request->>'birthDate', ''), 20), ''),
      'referred_by_code', left(coalesce(p_request->>'referred_by_code', p_request->>'referredByCode', ''), 32),
      'requested_password', v_password,
      'address', left(coalesce(p_request->>'address', ''), 300),
      'shop_type', 'عميل فردي (شخص عادي)',
      'notes', left(coalesce(p_request->>'notes', ''), 500),
      'created_at', coalesce(p_request->>'created_at', p_request->>'createdAt', to_char(now(), 'YYYY-MM-DD HH24:MI')),
      'status', 'approved',
      'data', coalesce(p_request->'data', '{}'::jsonb) - 'password' - 'requestedPassword'
    ));
    PERFORM public._jsonb_insert('account_requests', v_safe_req);
  END IF;

  v_token := 'cs_' || encode(gen_random_bytes(24), 'hex');
  INSERT INTO public.client_sessions (token_hash, client_id, expires_at)
  VALUES (encode(sha256(convert_to(v_token,'UTF8')),'hex'), v_id, now() + interval '30 days');

  RETURN jsonb_build_object('ok', true, 'client_id', v_id, 'session_token', v_token);
END;
$$;

REVOKE ALL ON FUNCTION public.register_client_account(jsonb, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.register_client_account(jsonb, jsonb) TO anon, authenticated;

-- Harden client_change_password: verifies REAL current password (not session token), rotates sessions
CREATE OR REPLACE FUNCTION public.client_change_password(
  p_client_id text,
  p_current_password text,
  p_new_password text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_stored text;
  v_new_token text;
BEGIN
  IF length(coalesce(p_new_password, '')) < 6 THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'weak_password');
  END IF;

  SELECT password INTO v_stored FROM public.clients WHERE id = p_client_id LIMIT 1;
  IF v_stored IS NULL OR v_stored <> coalesce(p_current_password, '') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'wrong_password');
  END IF;

  UPDATE public.clients SET password = p_new_password WHERE id = p_client_id;
  DELETE FROM public.client_sessions WHERE client_id = p_client_id;
  v_new_token := 'cs_' || encode(gen_random_bytes(24), 'hex');
  INSERT INTO public.client_sessions (token_hash, client_id, expires_at)
  VALUES (encode(sha256(convert_to(v_new_token,'UTF8')),'hex'), p_client_id, now() + interval '30 days');

  RETURN jsonb_build_object('ok', true, 'session_token', v_new_token);
END;
$$;

REVOKE ALL ON FUNCTION public.client_change_password(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_change_password(text, text, text) TO anon, authenticated;

-- Upgrade client_append_complaint_reply to use _verify_client_credentials (supports session token)
CREATE OR REPLACE FUNCTION public.client_append_complaint_reply(
  p_ticket_id text,
  p_client_id text,
  p_client_password text,
  p_reply jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_comp public.complaints%ROWTYPE;
  v_new_replies jsonb;
BEGIN
  IF trim(coalesce(p_ticket_id, '')) = '' OR trim(coalesce(p_client_id, '')) = '' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'invalid_args');
  END IF;

  IF NOT public.is_admin() AND NOT public._verify_client_credentials(trim(p_client_id), '', p_client_password) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthorized');
  END IF;

  SELECT * INTO v_comp
  FROM public.complaints
  WHERE id = trim(p_ticket_id) AND client_id = trim(p_client_id)
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'complaint_not_found');
  END IF;

  v_new_replies := coalesce(v_comp.replies, '[]'::jsonb) || jsonb_build_array(p_reply);

  UPDATE public.complaints
  SET replies = v_new_replies,
      status = 'مفتوح',
      data = jsonb_set(jsonb_set(coalesce(data, '{}'::jsonb), '{replies}', v_new_replies), '{status}', '"مفتوح"')
  WHERE id = v_comp.id;

  RETURN jsonb_build_object('ok', true);
END;
$$;

REVOKE ALL ON FUNCTION public.client_append_complaint_reply(text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_append_complaint_reply(text, text, text, jsonb) TO anon, authenticated;

-- Fetch logged-in customer's own returns, complaints & sourcing requests across devices
CREATE OR REPLACE FUNCTION public.fetch_my_client_activity(
  p_client_id text,
  p_session_token text
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT public._verify_client_credentials(p_client_id, '', p_session_token) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthorized');
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'orders', COALESCE((
      SELECT jsonb_agg(to_jsonb(o) ORDER BY o.created_at DESC)
      FROM (
        SELECT id, client_id, client_name, created_at, status,
               payment_method, delivery_fee_base, discount_base, wallet_used_base,
               total, address, notes, admin_edited, admin_edit_note, items, data
        FROM public.orders WHERE client_id = p_client_id
        ORDER BY created_at DESC LIMIT 100
      ) o
    ), '[]'::jsonb),
    'returns', COALESCE((
      SELECT jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC)
      FROM (
        SELECT * FROM public.returns_list WHERE client_id = p_client_id
        ORDER BY created_at DESC LIMIT 60
      ) r
    ), '[]'::jsonb),
    'complaints', COALESCE((
      SELECT jsonb_agg(to_jsonb(c) ORDER BY c.created_at DESC)
      FROM (
        SELECT * FROM public.complaints WHERE client_id = p_client_id
        ORDER BY created_at DESC LIMIT 60
      ) c
    ), '[]'::jsonb),
    'sourcing', COALESCE((
      SELECT jsonb_agg(to_jsonb(s) ORDER BY s.created_at DESC)
      FROM (
        SELECT * FROM public.sourcing_requests WHERE client_id = p_client_id
        ORDER BY created_at DESC LIMIT 50
      ) s
    ), '[]'::jsonb)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.fetch_my_client_activity(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fetch_my_client_activity(text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 5) CUSTOMER SELF-SERVICE WRITE RPCs UNDER STRICT RLS
-- -----------------------------------------------------------------------------

-- 5A. Customer order cancellation (pre-delivery only; atomic stock restore + wallet refund)
CREATE OR REPLACE FUNCTION public.client_cancel_order(
  p_order_id text,
  p_client_id text,
  p_session_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ord public.orders%ROWTYPE;
  v_item jsonb;
  v_part_id text;
  v_qty int;
  v_refund numeric := 0;
  v_cli public.clients%ROWTYPE;
  v_new_bal numeric;
  v_entry jsonb;
BEGIN
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_client_id, '', p_session_token) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthorized');
  END IF;

  SELECT * INTO v_ord
  FROM public.orders
  WHERE id = p_order_id AND client_id = p_client_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;

  IF v_ord.status NOT IN ('تم الاستلام', 'جاري التجهيز', 'جاهز للتسليم') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'cannot_cancel_in_status', 'status', v_ord.status);
  END IF;

  UPDATE public.orders
  SET status = 'ملغي',
      data = coalesce(data, '{}'::jsonb) || jsonb_build_object('status', 'ملغي', 'statusUpdatedAt', (extract(epoch FROM now()) * 1000)::bigint)
  WHERE id = v_ord.id;

  -- Restore stock atomically
  FOR v_item IN SELECT * FROM jsonb_array_elements(coalesce(v_ord.items, '[]'::jsonb)) LOOP
    v_part_id := coalesce(v_item->>'partId', v_item->>'id', '');
    v_qty := greatest(1, coalesce((v_item->>'qty')::int, 1));
    IF v_part_id <> '' THEN
      UPDATE public.spare_parts
      SET stock = coalesce(stock, 0) + v_qty
      WHERE id = v_part_id;
    END IF;
  END LOOP;

  -- Refund wallet_used_base (or deferred invoice debt)
  IF coalesce(v_ord.payment_method, '') LIKE '%آجل%' THEN
    v_refund := coalesce(v_ord.total, 0);
  ELSE
    v_refund := greatest(0, coalesce(v_ord.wallet_used_base, 0));
  END IF;

  IF v_refund > 0 THEN
    SELECT * INTO v_cli FROM public.clients WHERE id = p_client_id FOR UPDATE;
    IF FOUND THEN
      v_new_bal := coalesce(v_cli.wallet_balance, 0) + v_refund;
      v_entry := jsonb_build_object(
        'id', 'ldg_cancel_' || (extract(epoch FROM now()) * 1000)::bigint::text,
        'date', to_char(now(), 'YYYY-MM-DD HH24:MI'),
        'type', 'cancel_refund',
        'ref', v_ord.id,
        'desc', 'رد المبلغ / إلغاء قيد الفاتورة الملغاة (' || v_ord.id || ')',
        'amount', v_refund,
        'balanceAfter', v_new_bal
      );
      UPDATE public.clients
      SET wallet_balance = v_new_bal,
          ledger = jsonb_build_array(v_entry) || coalesce(ledger, '[]'::jsonb)
      WHERE id = v_cli.id;
    END IF;
  END IF;

  RETURN jsonb_build_object('ok', true, 'order_id', v_ord.id, 'status', 'ملغي', 'refunded', v_refund);
END;
$$;

REVOKE ALL ON FUNCTION public.client_cancel_order(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_cancel_order(text, text, text) TO anon, authenticated;

-- 5B. Customer verified return submission (order + item ownership verified server-side)
CREATE OR REPLACE FUNCTION public.client_submit_return(
  p_order_id text,
  p_client_id text,
  p_session_token text,
  p_part_id text,
  p_part_name text,
  p_reason text,
  p_photos jsonb DEFAULT '[]'::jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_ord public.orders%ROWTYPE;
  v_unit_price numeric := 0;
  v_ret_id text := 'RET-' || right((extract(epoch FROM now()) * 1000)::bigint::text, 6) || '-' || upper(substr(md5(random()::text), 1, 4));
  v_row jsonb;
BEGIN
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_client_id, '', p_session_token) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthorized');
  END IF;

  SELECT * INTO v_ord
  FROM public.orders
  WHERE id = p_order_id AND client_id = p_client_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'order_not_found');
  END IF;

  SELECT coalesce((elem->>'unitPriceBase')::numeric, 0) INTO v_unit_price
  FROM jsonb_array_elements(coalesce(v_ord.items, '[]'::jsonb)) elem
  WHERE coalesce(elem->>'partId', elem->>'id', '') = p_part_id
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'part_not_in_order');
  END IF;

  INSERT INTO public.returns_list (
    id, order_id, client_id, client_name, part_id, part_name,
    qty, refund_amount_base, reason, status, photos,
    admin_response, resolution_type, warranty_confirmed, replies, closed, created_at
  )
  VALUES (
    v_ret_id, v_ord.id, v_ord.client_id, v_ord.client_name, p_part_id,
    left(coalesce(nullif(btrim(p_part_name), ''), p_part_id), 160),
    1, v_unit_price, left(coalesce(nullif(btrim(p_reason), ''), 'طلب استرجاع'), 500),
    'قيد المراجعة',
    CASE WHEN jsonb_typeof(coalesce(p_photos, '[]'::jsonb)) = 'array' THEN p_photos ELSE '[]'::jsonb END,
    '', '', false, '[]'::jsonb, false, to_char(now(), 'YYYY-MM-DD HH24:MI')
  )
  RETURNING to_jsonb(returns_list.*) INTO v_row;

  RETURN jsonb_build_object('ok', true, 'return_id', v_ret_id, 'row', v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.client_submit_return(text, text, text, text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_submit_return(text, text, text, text, text, text, jsonb) TO anon, authenticated;

-- 5C. Customer sourcing chat message & cancellation (persists under RLS)
CREATE OR REPLACE FUNCTION public.client_send_sourcing_message(
  p_request_id text,
  p_client_id text,
  p_session_token text,
  p_message jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_req public.sourcing_requests%ROWTYPE;
  v_msgs jsonb;
  v_has_imgs boolean;
BEGIN
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_client_id, '', p_session_token) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthorized');
  END IF;

  SELECT * INTO v_req
  FROM public.sourcing_requests
  WHERE id = p_request_id AND client_id = p_client_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;

  IF coalesce(v_req.closed, false) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'closed');
  END IF;

  v_has_imgs := jsonb_typeof(p_message->'images') = 'array' AND jsonb_array_length(p_message->'images') > 0;
  v_msgs := coalesce(v_req.messages, '[]'::jsonb) || jsonb_build_array(p_message);

  UPDATE public.sourcing_requests
  SET messages = v_msgs,
      updated_at = to_char(now(), 'YYYY-MM-DD HH24:MI'),
      images_allowed = CASE WHEN v_has_imgs THEN false ELSE images_allowed END,
      unread_admin = true
  WHERE id = v_req.id;

  RETURN jsonb_build_object('ok', true, 'messages', v_msgs);
END;
$$;

REVOKE ALL ON FUNCTION public.client_send_sourcing_message(text, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_send_sourcing_message(text, text, text, jsonb) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.client_cancel_sourcing(
  p_request_id text,
  p_client_id text,
  p_session_token text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_req public.sourcing_requests%ROWTYPE;
  v_next_dep text;
BEGIN
  IF NOT public.is_admin() AND NOT public._verify_client_credentials(p_client_id, '', p_session_token) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'unauthorized');
  END IF;

  SELECT * INTO v_req
  FROM public.sourcing_requests
  WHERE id = p_request_id AND client_id = p_client_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;

  IF coalesce(v_req.closed, false) OR v_req.status NOT IN ('جديد', 'قيد المراجعة', 'تم تحديد السعر', 'تم استلام العربون', 'جاري التجهيز') THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'cannot_cancel');
  END IF;

  v_next_dep := CASE
    WHEN v_req.deposit_status = 'received' THEN 'refund_due'
    WHEN v_req.deposit_status = 'requested' THEN 'none'
    ELSE coalesce(v_req.deposit_status, 'none')
  END;

  UPDATE public.sourcing_requests
  SET status = 'ملغي',
      closed = true,
      deposit_status = v_next_dep,
      unread_admin = true,
      updated_at = to_char(now(), 'YYYY-MM-DD HH24:MI')
  WHERE id = v_req.id;

  RETURN jsonb_build_object('ok', true, 'status', 'ملغي', 'deposit_status', v_next_dep);
END;
$$;

REVOKE ALL ON FUNCTION public.client_cancel_sourcing(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.client_cancel_sourcing(text, text, text) TO anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6) AUTHORITATIVE ADMIN WORKFLOW RPCs & RLS COMPLETENESS
-- -----------------------------------------------------------------------------

-- 6A. Atomic approve account request -> create client + mark approved + audit
CREATE OR REPLACE FUNCTION public.admin_approve_account_request(
  p_request_id text,
  p_group_id text DEFAULT 'grp_default',
  p_credit_limit numeric DEFAULT 15000,
  p_password text DEFAULT NULL,
  p_avatar text DEFAULT NULL,
  p_avatar_bg text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_req public.account_requests%ROWTYPE;
  v_phone text;
  v_new_id text;
  v_pass text;
  v_name text;
  v_owner text;
  v_cli_json jsonb;
  v_inserted jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'forbidden');
  END IF;

  SELECT * INTO v_req FROM public.account_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'not_found');
  END IF;
  IF v_req.status = 'approved' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'already_approved');
  END IF;

  v_phone := regexp_replace(btrim(coalesce(v_req.phone, '')), '\s+', '', 'g');
  IF v_phone <> '' AND EXISTS (SELECT 1 FROM public.clients WHERE phone = v_phone) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'phone_exists');
  END IF;

  v_new_id := 'cli_' || (extract(epoch FROM clock_timestamp()) * 1000)::bigint::text;
  v_name := coalesce(nullif(btrim(v_req.shop_name), ''), nullif(btrim(v_req.name), ''), 'عميل جديد');
  v_owner := coalesce(nullif(btrim(v_req.owner_name), ''), nullif(btrim(v_req.owner), ''), v_name);
  v_pass := coalesce(nullif(btrim(coalesce(p_password, '')), ''), nullif(btrim(coalesce(v_req.requested_password, '')), ''), nullif(btrim(coalesce(v_req.password, '')), ''));

  v_cli_json := jsonb_strip_nulls(jsonb_build_object(
    'id', v_new_id,
    'name', v_name,
    'owner', v_owner,
    'phone', v_phone,
    'email', coalesce(v_req.email, ''),
    'password', v_pass,
    'address', coalesce(v_req.address, ''),
    'secondary_address', '',
    'group_id', coalesce(nullif(btrim(p_group_id), ''), 'grp_default'),
    'credit_limit', greatest(0, coalesce(p_credit_limit, 15000)),
    'wallet_balance', 0,
    'status', 'active',
    'type', CASE WHEN v_req.account_category = 'individual' THEN 'individual' ELSE 'shop' END,
    'account_type', CASE WHEN v_req.account_category = 'individual' THEN 'individual' ELSE 'shop' END,
    'avatar', coalesce(nullif(btrim(coalesce(p_avatar, '')), ''), left(v_name, 2)),
    'avatar_bg', coalesce(nullif(btrim(coalesce(p_avatar_bg, '')), ''), 'from-emerald-600 to-slate-700'),
    'avatar_image', '',
    'created_at', to_char(now(), 'YYYY-MM-DD HH24:MI'),
    'ledger', jsonb_build_array(jsonb_build_object(
      'id', 'ldg_' || (extract(epoch FROM clock_timestamp()) * 1000)::bigint::text,
      'date', to_char(now(), 'YYYY-MM-DD HH24:MI'),
      'type', 'opening',
      'ref', 'OPEN-ACC',
      'desc', 'اعتماد وفتح الحساب التجاري بواسطة الإدارة',
      'amount', 0,
      'balanceAfter', 0
    )),
    'data', jsonb_build_object(
      'id', v_new_id,
      'name', v_name,
      'owner', v_owner,
      'phone', v_phone,
      'groupId', coalesce(nullif(btrim(p_group_id), ''), 'grp_default'),
      'accountType', CASE WHEN v_req.account_category = 'individual' THEN 'individual' ELSE 'shop' END,
      'status', 'active'
    )
  ));

  PERFORM public._jsonb_insert('clients', v_cli_json);

  UPDATE public.account_requests
  SET status = 'approved',
      assigned_group_id = coalesce(nullif(btrim(p_group_id), ''), 'grp_default'),
      credit_limit = greatest(0, coalesce(p_credit_limit, 15000)),
      reviewed_at = now(),
      updated_at = now()
  WHERE id = v_req.id;

  SELECT to_jsonb(c.*) - 'password' INTO v_inserted FROM public.clients c WHERE c.id = v_new_id;

  RETURN jsonb_build_object('ok', true, 'client', v_inserted);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_approve_account_request(text, text, numeric, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_approve_account_request(text, text, numeric, text, text, text) TO authenticated;

-- 6B. Atomic admin client creation/upsert
CREATE OR REPLACE FUNCTION public.admin_upsert_client(p_client jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_id text := coalesce(nullif(btrim(p_client->>'id'), ''), 'cli_' || (extract(epoch FROM clock_timestamp()) * 1000)::bigint::text);
  v_phone text := regexp_replace(btrim(coalesce(p_client->>'phone', '')), '\s+', '', 'g');
  v_exists boolean;
  v_row jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'forbidden');
  END IF;

  IF v_phone <> '' AND EXISTS (SELECT 1 FROM public.clients WHERE phone = v_phone AND id <> v_id) THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'phone_exists');
  END IF;

  SELECT EXISTS (SELECT 1 FROM public.clients WHERE id = v_id) INTO v_exists;

  IF NOT v_exists THEN
    PERFORM public._jsonb_insert('clients', jsonb_strip_nulls(jsonb_build_object(
      'id', v_id,
      'name', coalesce(p_client->>'name', 'عميل'),
      'owner', coalesce(p_client->>'owner', p_client->>'name', 'عميل'),
      'phone', v_phone,
      'email', coalesce(p_client->>'email', ''),
      'password', nullif(p_client->>'password', ''),
      'address', coalesce(p_client->>'address', ''),
      'secondary_address', coalesce(p_client->>'secondaryAddress', p_client->>'secondary_address', ''),
      'group_id', coalesce(p_client->>'groupId', p_client->>'group_id', 'grp_default'),
      'credit_limit', coalesce((p_client->>'creditLimit')::numeric, (p_client->>'credit_limit')::numeric, 0),
      'wallet_balance', coalesce((p_client->>'walletBalance')::numeric, (p_client->>'wallet_balance')::numeric, 0),
      'ledger', coalesce(p_client->'ledger', '[]'::jsonb),
      'status', coalesce(p_client->>'status', 'active'),
      'type', coalesce(p_client->>'accountType', p_client->>'type', 'shop'),
      'account_type', coalesce(p_client->>'accountType', p_client->>'account_type', 'shop'),
      'avatar', coalesce(p_client->>'avatar', left(coalesce(p_client->>'name', 'EL'), 2)),
      'avatar_bg', coalesce(p_client->>'avatarBg', p_client->>'avatar_bg', 'from-blue-600 to-slate-700'),
      'avatar_image', coalesce(p_client->>'avatarImage', p_client->>'avatar_image', ''),
      'created_at', coalesce(p_client->>'createdAt', to_char(now(), 'YYYY-MM-DD HH24:MI')),
      'data', (p_client - 'password' - 'ledger' - 'avatarImage')
    )));
  ELSE
    UPDATE public.clients
    SET
      name = coalesce(nullif(p_client->>'name', ''), name),
      owner = coalesce(nullif(p_client->>'owner', ''), owner),
      phone = coalesce(nullif(v_phone, ''), phone),
      email = coalesce(p_client->>'email', email),
      password = CASE WHEN btrim(coalesce(p_client->>'password', '')) <> '' THEN p_client->>'password' ELSE password END,
      address = coalesce(p_client->>'address', address),
      secondary_address = coalesce(p_client->>'secondaryAddress', p_client->>'secondary_address', secondary_address),
      group_id = coalesce(p_client->>'groupId', p_client->>'group_id', group_id),
      credit_limit = coalesce((p_client->>'creditLimit')::numeric, (p_client->>'credit_limit')::numeric, credit_limit),
      wallet_balance = coalesce((p_client->>'walletBalance')::numeric, (p_client->>'wallet_balance')::numeric, wallet_balance),
      ledger = coalesce(p_client->'ledger', ledger),
      avatar = coalesce(p_client->>'avatar', avatar),
      avatar_bg = coalesce(p_client->>'avatarBg', p_client->>'avatar_bg', avatar_bg),
      avatar_image = coalesce(p_client->>'avatarImage', p_client->>'avatar_image', avatar_image),
      data = coalesce(data, '{}'::jsonb) || (p_client - 'password' - 'ledger' - 'avatarImage')
    WHERE id = v_id;
  END IF;

  SELECT to_jsonb(c.*) - 'password' INTO v_row FROM public.clients c WHERE c.id = v_id;
  RETURN jsonb_build_object('ok', true, 'client', v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_upsert_client(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_upsert_client(jsonb) TO authenticated;

-- 6C. Fix admin_update_lost_phone_shop_status (allow 'verified' + optional checks_limit)
DROP FUNCTION IF EXISTS public.admin_update_lost_phone_shop_status(uuid, text, text);

CREATE OR REPLACE FUNCTION public.admin_update_lost_phone_shop_status(
  p_shop_id uuid,
  p_status text DEFAULT NULL,
  p_notes text DEFAULT NULL,
  p_checks_limit int DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden_admin_only');
  END IF;

  IF p_status IS NOT NULL AND p_status NOT IN ('pending', 'verified', 'approved', 'rejected', 'suspended') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_status');
  END IF;

  UPDATE public.lost_phone_shops
  SET
    status = coalesce(p_status, status),
    notes = coalesce(p_notes, notes),
    checks_limit = CASE WHEN p_checks_limit IS NOT NULL AND p_checks_limit >= 0 THEN p_checks_limit ELSE checks_limit END,
    updated_at = now()
  WHERE id = p_shop_id
  RETURNING to_jsonb(lost_phone_shops.*) INTO v_row;

  IF v_row IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'shop_not_found');
  END IF;

  RETURN jsonb_build_object('ok', true, 'row', v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_lost_phone_shop_status(uuid, text, text, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_lost_phone_shop_status(uuid, text, text, int) TO authenticated;

-- 6D. Atomic Brand Cascade Delete (prevents partial-delete state divergence)
CREATE OR REPLACE FUNCTION public.admin_delete_brand_cascade(p_brand_name text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_model_ids text[];
  v_part_ids text[];
  v_del_parts int := 0;
  v_del_models int := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden_admin_only');
  END IF;
  IF btrim(coalesce(p_brand_name, '')) = '' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_brand');
  END IF;

  SELECT coalesce(array_agg(id::text), '{}'::text[]) INTO v_model_ids
  FROM public.mobile_models WHERE brand = p_brand_name;

  IF array_length(v_model_ids, 1) IS NOT NULL THEN
    SELECT coalesce(array_agg(id::text), '{}'::text[]) INTO v_part_ids
    FROM public.spare_parts WHERE model_id::text = ANY(v_model_ids);

    IF array_length(v_part_ids, 1) IS NOT NULL THEN
      DELETE FROM public.spare_parts WHERE id::text = ANY(v_part_ids);
      GET DIAGNOSTICS v_del_parts = ROW_COUNT;
      INSERT INTO public.deleted_catalog_ids (id)
      SELECT unnest(v_part_ids) ON CONFLICT (id) DO NOTHING;
    END IF;

    DELETE FROM public.mobile_models WHERE id::text = ANY(v_model_ids);
    GET DIAGNOSTICS v_del_models = ROW_COUNT;
    INSERT INTO public.deleted_catalog_ids (id)
    SELECT unnest(v_model_ids) ON CONFLICT (id) DO NOTHING;
  END IF;

  DELETE FROM public.brands WHERE name = p_brand_name;
  INSERT INTO public.deleted_catalog_ids (id) VALUES (p_brand_name) ON CONFLICT (id) DO NOTHING;

  RETURN jsonb_build_object(
    'ok', true,
    'brand', p_brand_name,
    'deleted_models', v_del_models,
    'deleted_parts', v_del_parts
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_brand_cascade(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_brand_cascade(text) TO authenticated;

-- 6E. Admin Write Policies on Store Review Tables (sql/06 + sql/08 missed these!)
--     + Site Control tables admin policies
DO $$
DECLARE
  v_t text;
BEGIN
  FOREACH v_t IN ARRAY ARRAY[
    'store_review_entities', 'store_review_entries', 'store_review_questions',
    'theme_tokens', 'page_sections', 'content_blocks',
    'navigation_items', 'banners_announcements', 'seo_settings'
  ] LOOP
    IF to_regclass('public.' || v_t) IS NULL THEN
      CONTINUE;
    END IF;
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_t || '_admin_all_v50', v_t);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', v_t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())',
      v_t || '_admin_all_v50', v_t
    );
    IF v_t LIKE 'store_review%' THEN
      EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM anon, authenticated', v_t);
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', v_t || '_public_read_v50', v_t);
      EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO anon, authenticated USING (true)', v_t || '_public_read_v50', v_t);
    END IF;
  END LOOP;
END $$;

-- Public/Customer RPCs for Korombo Store Reviews (works safely under RLS)
CREATE OR REPLACE FUNCTION public.submit_store_review_item(
  p_table text,
  p_id text,
  p_data jsonb,
  p_client_id text DEFAULT '',
  p_session_token text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_table NOT IN ('store_review_entities', 'store_review_entries', 'store_review_questions') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_table');
  END IF;
  IF btrim(coalesce(p_id, '')) = '' OR p_data IS NULL OR jsonb_typeof(p_data) <> 'object' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_payload');
  END IF;

  IF NOT public.is_admin() THEN
    IF EXISTS (SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace AND proname = '_check_rpc_rate_limit') THEN
      IF NOT public._check_rpc_rate_limit('store_rev:' || coalesce(nullif(btrim(p_client_id), ''), 'guest'), 10, 900) THEN
        RETURN jsonb_build_object('ok', false, 'error', 'rate_limited');
      END IF;
    END IF;
    -- Non-admin entity suggestions & reviews start unapproved unless explicitly open
    IF btrim(coalesce(p_client_id, '')) <> '' AND NOT public._verify_client_credentials(p_client_id, '', p_session_token) THEN
      RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
    END IF;
  END IF;

  IF public.is_admin() THEN
    EXECUTE format('INSERT INTO public.%I (id, data, updated_at) VALUES ($1, $2, now()) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()', p_table)
    USING btrim(p_id), p_data;
  ELSE
    -- Guests/clients: insert-only, moderation forced server-side
    EXECUTE format('INSERT INTO public.%I (id, data, updated_at) VALUES ($1, $2, now()) ON CONFLICT (id) DO NOTHING', p_table)
    USING btrim(p_id), (p_data || '{"approved":false,"status":"pending"}'::jsonb);
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'error', 'conflict');
    END IF;
  END IF;

  RETURN jsonb_build_object('ok', true, 'id', btrim(p_id));
END;
$$;

REVOKE ALL ON FUNCTION public.submit_store_review_item(text, text, jsonb, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_store_review_item(text, text, jsonb, text, text) TO anon, authenticated;

COMMIT;

-- =============================================================================
-- POST-EXECUTION VERIFICATION (Run after COMMIT to confirm everything applied)
-- =============================================================================
-- 1) Confirm monotonic table versions table is populated:
--    SELECT public.get_cache_versions();
-- 2) Confirm site_settings_public hides googlePlacesApiKey & mobilePushConfig:
--    SELECT (settings ? 'mobilePushConfig') AS leaks_push,
--           (settings #> '{karambo,reviewsCfg}' ? 'googlePlacesApiKey') AS leaks_gkey
--    FROM public.site_settings_public WHERE id = 'main';
--    -- Expected: false, false
-- 3) Confirm new RPCs exist:
--    SELECT proname FROM pg_proc
--    WHERE pronamespace = 'public'::regnamespace
--      AND proname IN (
--        'admin_patch_site_settings', 'admin_save_site_settings',
--        'client_login_v2', 'client_get_me', 'client_logout_session',
--        'client_cancel_order', 'client_submit_return',
--        'client_send_sourcing_message', 'client_cancel_sourcing',
--        'admin_approve_account_request', 'admin_upsert_client',
--        'admin_delete_brand_cascade', 'admin_update_lost_phone_shop_status',
--        'submit_store_review_item'
--      )
--    ORDER BY proname;
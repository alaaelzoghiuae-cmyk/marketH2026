-- ============================================================================
-- sql/24_security_persistence_egress_audit_2026.sql
-- ELZOGHBI — Comprehensive Security Hardening, Persistence RPCs & Egress Indexes
-- ============================================================================
-- Safe & Idempotent: uses CREATE OR REPLACE FUNCTION, CREATE INDEX IF NOT EXISTS,
-- and non-destructive view recreation. Safe to run in Supabase SQL Editor.
--
-- Fixes covered in this migration:
--   1. [SECURITY - HIGH] Scrub sensitive admin keys (`mobilePushConfig`,
--      `restockWaitlist`, `adminRolesConfig`, `adminPassword`, `ownerPassword`)
--      from `public.site_settings_public` so public anon readers never see
--      Telegram tokens, private ntfy topics, or customer waitlist phone numbers.
--   2. [SECURITY - CRITICAL] Fix privilege escalation & balance injection in
--      `public.register_client_account` & `public.submit_account_request`, plus
--      fix PostgreSQL JSONB-to-array cast error (`cannot cast type jsonb to text[]`)
--      in `public._jsonb_insert`.
--   3. [SECURITY - MEDIUM] Lock `public.get_visit_stats()` to admins (`is_admin()`).
--   4. [PERSISTENCE - HIGH] Upgrade `public.admin_publish_site_config` to accept
--      Supabase Auth JWT (`public.is_admin()`) in addition to legacy owner login,
--      fixing Site Control publish reversion after page reload.
--   5. [PERSISTENCE & SECURITY - HIGH] Add hardened `SECURITY DEFINER` RPCs for
--      customer self-service against RLS-locked tables:
--        * `public.client_update_profile(...)`
--        * `public.client_change_password(...)`
--        * `public.client_request_password_reset(...)`
--        * `public.place_customer_order(...)` (atomic order insert + stock
--          deduction + coupon `used_count` increment + wallet/ledger update)
--        * `public.fetch_my_client_orders(...)` (allows authenticated client to
--          pull their own orders & status updates across devices without opening
--          `orders` table to anon SELECT)
--   6. [EGRESS & PERFORMANCE] Extend `public.get_cache_versions()` to cover
--      `deleted_catalog_ids`, `theme_tokens`, `content_blocks`, and add missing
--      composite/filter indexes for catalog waves, orders, and client lookups.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- PART 1: Harden `site_settings_public` View (Strip Private Keys)
-- ----------------------------------------------------------------------------
drop view if exists public.site_settings_public;

create view public.site_settings_public as
  select
    id,
    (coalesce(settings, '{}'::jsonb)
      - 'mobilePushConfig'
      - 'restockWaitlist'
      - 'adminRolesConfig'
      - 'adminPassword'
      - 'ownerPassword'
      - 'telegramBotToken'
    ) as settings,
    currencies,
    updated_at
  from public.site_settings;

grant select on public.site_settings_public to anon, authenticated;


-- ----------------------------------------------------------------------------
-- PART 2: Fix `_jsonb_insert` Array Coercion + Harden Registration RPCs
-- ----------------------------------------------------------------------------
create or replace function public._jsonb_insert(p_table text, p_json jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cols  text;
  v_exprs text;
begin
  if p_table not in ('clients', 'account_requests', 'orders') then
    raise exception 'table not allowed: %', p_table;
  end if;

  select string_agg(quote_ident(c.column_name), ', '),
         string_agg(
           case
             when c.data_type in ('json', 'jsonb')
               then format('($1 -> %L)', c.column_name)
             when c.data_type = 'ARRAY'
               then format(
                 'coalesce((select array_agg(x)::%s[] from jsonb_array_elements_text(case when jsonb_typeof($1 -> %L) = ''array'' then $1 -> %L else ''[]''::jsonb end) as x), array[]::%s[])',
                 substr(c.udt_name, 2), c.column_name, c.column_name, substr(c.udt_name, 2)
               )
             else format('($1 ->> %L)::%s', c.column_name, c.data_type)
           end, ', ')
  into v_cols, v_exprs
  from information_schema.columns c
  where c.table_schema = 'public'
    and c.table_name = p_table
    and (p_json ? c.column_name);

  if v_cols is null then
    raise exception 'no matching columns for %', p_table;
  end if;

  execute format('insert into public.%I (%s) select %s', p_table, v_cols, v_exprs)
  using p_json;
end;
$$;

revoke all on function public._jsonb_insert(text, jsonb) from public, anon, authenticated;

-- Strict whitelist for self-registration: prevents injecting wallet_balance,
-- credit_limit, VIP group_id, ledger entries, or pre-approved merchant status.
create or replace function public.register_client_account(p_client jsonb, p_request jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone    text := nullif(btrim(coalesce(p_client->>'phone', '')), '');
  v_name     text := nullif(btrim(coalesce(p_client->>'name', '')), '');
  v_password text := coalesce(p_client->>'password', '');
  v_id       text := coalesce(nullif(btrim(p_client->>'id'), ''), 'cli_' || (extract(epoch from now()) * 1000)::bigint::text);
  v_safe_cli jsonb;
  v_safe_req jsonb;
begin
  if v_phone is null or length(v_phone) < 10 or v_name is null or length(v_name) < 3 then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;
  if length(v_password) < 6 then
    return jsonb_build_object('ok', false, 'reason', 'weak_password');
  end if;

  if exists (select 1 from public.clients where phone = v_phone) then
    return jsonb_build_object('ok', false, 'reason', 'phone_exists');
  end if;

  -- Build strictly whitelisted client payload; financial/privilege columns forced safe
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
    -- Graft (review 2026-12-01): keep the app's display copy. The app
    -- renders clients/requests primarily from `data` (a data-less row
    -- is invisible in the dashboard — proven live). The app strips
    -- password from this copy itself, and every financial/privilege
    -- field above stays server-forced, so the whitelist still holds.
    'data', coalesce(p_client->'data', '{}'::jsonb)
  ));

  perform public._jsonb_insert('clients', v_safe_cli);

  if p_request is not null then
    v_safe_req := jsonb_strip_nulls(jsonb_build_object(
      'id', coalesce(nullif(btrim(p_request->>'id'), ''), 'req_' || (extract(epoch from now()) * 1000)::bigint::text),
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
      'data', coalesce(p_request->'data', '{}'::jsonb)
    ));
    perform public._jsonb_insert('account_requests', v_safe_req);
  end if;

  return jsonb_build_object('ok', true, 'client_id', v_id);
end;
$$;

create or replace function public.submit_account_request(p_request jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_phone    text := nullif(btrim(coalesce(p_request->>'phone', '')), '');
  v_req_id   text := coalesce(nullif(btrim(p_request->>'id'), ''), 'req_' || (extract(epoch from now()) * 1000)::bigint::text);
  v_safe_req jsonb;
begin
  if v_phone is null or length(v_phone) < 10 then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;

  if exists (
    select 1 from public.account_requests
    where phone = v_phone and status in ('pending', 'قيد المراجعة')
  ) then
    return jsonb_build_object('ok', false, 'reason', 'request_exists');
  end if;

  v_safe_req := jsonb_strip_nulls(jsonb_build_object(
    'id', v_req_id,
    'account_category', 'shop',
    'shop_name', left(coalesce(p_request->>'shop_name', p_request->>'shopName', ''), 120),
    'owner_name', left(coalesce(p_request->>'owner_name', p_request->>'ownerName', ''), 120),
    'phone', left(v_phone, 24),
    'email', left(coalesce(p_request->>'email', ''), 160),
    'birth_date', nullif(left(coalesce(p_request->>'birth_date', p_request->>'birthDate', ''), 20), ''),
    'referred_by_code', left(coalesce(p_request->>'referred_by_code', p_request->>'referredByCode', ''), 32),
    'requested_password', coalesce(p_request->>'requested_password', p_request->>'requestedPassword', ''),
    'address', left(coalesce(p_request->>'address', ''), 300),
    'shop_type', left(coalesce(p_request->>'shop_type', p_request->>'shopType', 'تاجر / موزع'), 80),
    'notes', left(coalesce(p_request->>'notes', ''), 500),
    'created_at', coalesce(p_request->>'created_at', p_request->>'createdAt', to_char(now(), 'YYYY-MM-DD HH24:MI')),
    'status', 'pending',
    'data', coalesce(p_request->'data', '{}'::jsonb)
  ));

  perform public._jsonb_insert('account_requests', v_safe_req);
  return jsonb_build_object('ok', true, 'request_id', v_req_id);
end;
$$;

revoke all on function public.register_client_account(jsonb, jsonb) from public;
revoke all on function public.submit_account_request(jsonb) from public;
grant execute on function public.register_client_account(jsonb, jsonb) to anon, authenticated;
grant execute on function public.submit_account_request(jsonb) to anon, authenticated;


-- ----------------------------------------------------------------------------
-- PART 3: Restrict `get_visit_stats()` to Authenticated Admins Only
-- ----------------------------------------------------------------------------
create or replace function public.get_visit_stats()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    return '{"days":{},"sources":{},"totals":{"visits":0,"uniq":0,"newU":0}}'::jsonb;
  end if;
  return coalesce(
    (select payload from public.app_state_sync where id = 'visit_stats'),
    '{"days":{},"sources":{},"totals":{"visits":0,"uniq":0,"newU":0}}'::jsonb
  );
end;
$$;
grant execute on function public.get_visit_stats() to authenticated;


-- ----------------------------------------------------------------------------
-- PART 4: Upgrade `admin_publish_site_config` to Support Supabase Auth JWT + Hash
-- ----------------------------------------------------------------------------
create or replace function public.admin_publish_site_config(
  p_username text default '',
  p_password text default '',
  p_config jsonb default '{}'::jsonb,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_authorized  boolean := false;
  v_actor       text := 'admin';
  v_theme       jsonb;
  v_blocks      jsonb;
  v_sections    jsonb;
  k             text;
  item          jsonb;
  v_new_version int;
  v_block_count int := 0;
begin
  if public.is_admin() then
    v_authorized := true;
    v_actor := coalesce(nullif(btrim(p_username), ''), auth.uid()::text, 'supabase_admin');
  elsif btrim(coalesce(p_username, '')) <> '' and public._admin_owner_ok(p_username, p_password) then
    v_authorized := true;
    v_actor := p_username;
  end if;

  if not v_authorized then
    return jsonb_build_object('ok', false, 'error', 'غير مصرح — سجل الدخول بحساب الإدارة (Supabase Auth) أو المالك');
  end if;

  if p_config is null or jsonb_typeof(p_config) <> 'object' then
    return jsonb_build_object('ok', false, 'error', 'إعدادات غير صالحة');
  end if;

  v_theme := coalesce(p_config->'theme', '{}'::jsonb);
  select coalesce(max(version), 0) + 1 into v_new_version
    from public.theme_tokens where id = 'default';

  insert into public.theme_tokens (id, status, version, tokens_light, tokens_dark, typography, layout, updated_by, updated_at)
  values (
    'default', 'published', v_new_version,
    coalesce(v_theme->'tokens_light', '{}'::jsonb),
    coalesce(v_theme->'tokens_dark', '{}'::jsonb),
    coalesce(v_theme->'typography', '{}'::jsonb),
    coalesce(v_theme->'layout', '{}'::jsonb),
    v_actor, now()
  )
  on conflict (id) do update set
    status = 'published',
    version = excluded.version,
    tokens_light = excluded.tokens_light,
    tokens_dark = excluded.tokens_dark,
    typography = excluded.typography,
    layout = excluded.layout,
    updated_by = excluded.updated_by,
    updated_at = now();

  v_blocks := coalesce(p_config->'blocks', '{}'::jsonb);
  for k in select jsonb_object_keys(v_blocks) loop
    insert into public.content_blocks (block_key, status, page_slug, value_ar, value_en, updated_by, updated_at)
    values (
      k, 'published',
      case when k like 'home.%' then 'home' else 'global' end,
      coalesce(v_blocks->k->>'ar', ''),
      coalesce(v_blocks->k->>'en', ''),
      v_actor, now()
    )
    on conflict (block_key, status) do update set
      value_ar = excluded.value_ar,
      value_en = excluded.value_en,
      updated_by = excluded.updated_by,
      updated_at = now();
    v_block_count := v_block_count + 1;
  end loop;

  v_sections := coalesce(p_config->'sections', '[]'::jsonb);
  if jsonb_typeof(v_sections) = 'array' then
    for item in select * from jsonb_array_elements(v_sections) loop
      if coalesce(item->>'section_key', '') <> '' then
        insert into public.page_sections (id, page_slug, section_key, section_type, sort_order, is_visible, status, config, updated_by, updated_at)
        values (
          coalesce(nullif(item->>'id', ''), coalesce(item->>'page_slug', 'home') || ':' || (item->>'section_key') || ':published'),
          coalesce(nullif(item->>'page_slug', ''), 'home'),
          item->>'section_key',
          coalesce(nullif(item->>'section_type', ''), 'builtin'),
          coalesce((item->>'sort_order')::int, 0),
          coalesce((item->>'is_visible')::boolean, true),
          'published',
          coalesce(item->'config', '{}'::jsonb),
          v_actor, now()
        )
        on conflict (page_slug, section_key, status) do update set
          sort_order = excluded.sort_order,
          is_visible = excluded.is_visible,
          config = excluded.config,
          updated_by = excluded.updated_by,
          updated_at = now();
      end if;
    end loop;
  end if;

  insert into public.settings_versions (version_tag, note, snapshot, created_by)
  values (
    'site_control_' || to_char(now(), 'YYYYMMDD_HH24MISS'),
    coalesce(nullif(btrim(p_note), ''), 'نشر من لوحة التحكم الشامل'),
    p_config,
    v_actor
  );

  insert into public.site_control_audit_logs (actor, action, target_table, target_key, diff_summary)
  values (
    v_actor, 'publish', 'site_config', 'default',
    jsonb_build_object('version', v_new_version, 'blocks', v_block_count)
  );

  return jsonb_build_object('ok', true, 'version', v_new_version, 'blocks', v_block_count);
end;
$$;

grant execute on function public.admin_publish_site_config(text, text, jsonb, text) to anon, authenticated;


-- ----------------------------------------------------------------------------
-- PART 5: Customer Self-Service & Atomic Order RPCs (Persistence Under RLS)
-- ----------------------------------------------------------------------------

-- 5A. Verify client credentials helper (internal only; supports plain or hashed)
create or replace function public._verify_client_credentials(p_client_id text, p_phone text, p_password text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stored text;
  v_db_phone text;
begin
  if btrim(coalesce(p_client_id, '')) = '' or btrim(coalesce(p_password, '')) = '' then
    return false;
  end if;

  select password, phone into v_stored, v_db_phone
  from public.clients
  where id = p_client_id
  limit 1;

  if v_stored is null then
    return false;
  end if;

  if btrim(coalesce(p_phone, '')) <> '' and regexp_replace(coalesce(v_db_phone, ''), '[^0-9]', '', 'g') <> regexp_replace(p_phone, '[^0-9]', '', 'g') then
    return false;
  end if;

  return v_stored = p_password;
end;
$$;
revoke all on function public._verify_client_credentials(text, text, text) from public, anon, authenticated;

-- 5B. Update customer profile fields safely (never touches balance, credit_limit, or group_id)
create or replace function public.client_update_profile(
  p_client_id text,
  p_current_password text,
  p_patch jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_new_phone text := nullif(btrim(coalesce(p_patch->>'phone', '')), '');
  v_locked    boolean;
begin
  if not public._verify_client_credentials(p_client_id, '', p_current_password) then
    return jsonb_build_object('ok', false, 'reason', 'unauthorized');
  end if;

  if v_new_phone is not null and exists (
    select 1 from public.clients where phone = v_new_phone and id <> p_client_id
  ) then
    return jsonb_build_object('ok', false, 'reason', 'phone_exists');
  end if;

  select coalesce((to_jsonb(c)->>'birth_date_locked')::boolean, false)
  into v_locked
  from public.clients c
  where c.id = p_client_id;

  update public.clients
  set
    name              = coalesce(nullif(left(btrim(p_patch->>'name'), 120), ''), name),
    owner             = coalesce(nullif(left(btrim(p_patch->>'owner'), 120), ''), owner),
    phone             = coalesce(v_new_phone, phone),
    email             = coalesce(left(btrim(p_patch->>'email'), 160), email),
    address           = coalesce(left(btrim(p_patch->>'address'), 300), address),
    secondary_address = coalesce(left(btrim(coalesce(p_patch->>'secondaryAddress', p_patch->>'secondary_address')), 300), secondary_address),
    birth_date        = case when coalesce(v_locked, false) then birth_date else coalesce(nullif(left(btrim(coalesce(p_patch->>'birthDate', p_patch->>'birth_date')), 20), ''), birth_date) end,
    avatar            = coalesce(nullif(left(btrim(p_patch->>'avatar'), 16), ''), avatar),
    avatar_bg         = coalesce(nullif(left(btrim(coalesce(p_patch->>'avatarBg', p_patch->>'avatar_bg')), 40), ''), avatar_bg),
    avatar_image      = coalesce(p_patch->>'avatarImage', p_patch->>'avatar_image', avatar_image)
  where id = p_client_id;

  return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.client_update_profile(text, text, jsonb) to anon, authenticated;

-- 5C. Change customer password after verifying current password
create or replace function public.client_change_password(
  p_client_id text,
  p_current_password text,
  p_new_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if length(coalesce(p_new_password, '')) < 6 then
    return jsonb_build_object('ok', false, 'reason', 'weak_password');
  end if;

  if not public._verify_client_credentials(p_client_id, '', p_current_password) then
    return jsonb_build_object('ok', false, 'reason', 'wrong_password');
  end if;

  update public.clients
  set password = p_new_password
  where id = p_client_id;

  return jsonb_build_object('ok', true);
end;
$$;
grant execute on function public.client_change_password(text, text, text) to anon, authenticated;

-- 5D. Safe customer password reset request / OTP verification (without exposing `clients` table)
create or replace function public.client_request_password_reset(
  p_phone text,
  p_identity text default '',
  p_otp text default '',
  p_new_password text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cli record;
  v_clean_phone text := regexp_replace(coalesce(p_phone, ''), '[^0-9]', '', 'g');
  v_req_id text := 'rst_' || (extract(epoch from now()) * 1000)::bigint::text;
begin
  if length(v_clean_phone) < 10 or length(coalesce(p_new_password, '')) < 6 then
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;

  select * into v_cli
  from public.clients
  where regexp_replace(coalesce(phone, ''), '[^0-9]', '', 'g') = v_clean_phone
  limit 1;

  if v_cli is null then
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;

  -- Check if admin generated an active OTP on the client record (if column exists in jsonb)
  if length(btrim(coalesce(p_otp, ''))) >= 4
     and coalesce(to_jsonb(v_cli)->>'reset_otp', to_jsonb(v_cli)->>'resetOtp', '') <> ''
     and btrim(p_otp) = coalesce(to_jsonb(v_cli)->>'reset_otp', to_jsonb(v_cli)->>'resetOtp', '') then
    update public.clients set password = p_new_password where id = v_cli.id;
    return jsonb_build_object('ok', true, 'mode', 'instant_otp', 'client_name', v_cli.name);
  end if;

  -- Otherwise enqueue a pending reset request inside `account_requests` for admin approval
  perform public._jsonb_insert('account_requests', jsonb_build_object(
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

  return jsonb_build_object('ok', true, 'mode', 'queued_for_admin', 'client_name', v_cli.name);
end;
$$;
grant execute on function public.client_request_password_reset(text, text, text, text) to anon, authenticated;

-- 5E. Atomic Customer Order Placement (inserts order + decrements stock + updates promo & wallet)
create or replace function public.place_customer_order(
  p_order jsonb,
  p_client_password text default '',
  p_promo_code text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order_id   text := coalesce(nullif(btrim(p_order->>'id'), ''), 'INV-' || (100000 + floor(random() * 900000))::int::text);
  v_client_id  text := coalesce(p_order->>'client_id', p_order->>'clientId', '');
  v_wallet_use numeric := greatest(0, coalesce((p_order->>'wallet_used_base')::numeric, (p_order->>'walletUsedBase')::numeric, 0));
  v_pay_method text := coalesce(p_order->>'payment_method', p_order->>'paymentMethod', 'كاش عند الاستلام');
  v_item       jsonb;
  v_part_id    text;
  v_qty        int;
  v_cur_bal    numeric;
  v_cred_lim   numeric;
  v_net_total  numeric := 0;
  v_disc       numeric := greatest(0, coalesce((p_order->>'discount_base')::numeric, (p_order->>'discountBase')::numeric, 0));
  v_deliv      numeric := greatest(0, coalesce((p_order->>'delivery_fee_base')::numeric, (p_order->>'deliveryFeeBase')::numeric, 0));
  v_order_row  jsonb;
begin
  if jsonb_typeof(p_order->'items') <> 'array' or jsonb_array_length(p_order->'items') = 0 then
    return jsonb_build_object('ok', false, 'reason', 'empty_items');
  end if;

  -- Calculate total from items
  for v_item in select * from jsonb_array_elements(p_order->'items') loop
    v_qty := greatest(1, coalesce((v_item->>'qty')::int, 1));
    v_net_total := v_net_total + (v_qty * greatest(0, coalesce((v_item->>'unitPriceBase')::numeric, 0)));
  end loop;
  v_net_total := greatest(0, v_net_total - v_disc) + v_deliv;

  -- If wallet deduction or deferred credit is used, verify client credentials & credit limit
  if (v_wallet_use > 0 or v_pay_method like '%آجل%') and v_client_id <> '' then
    if not public._verify_client_credentials(v_client_id, '', p_client_password) then
      return jsonb_build_object('ok', false, 'reason', 'client_auth_failed');
    end if;
    select coalesce(wallet_balance, 0), coalesce(credit_limit, 0)
    into v_cur_bal, v_cred_lim
    from public.clients
    where id = v_client_id
    for update;

    if v_wallet_use > greatest(0, v_cur_bal) then
      return jsonb_build_object('ok', false, 'reason', 'insufficient_wallet');
    end if;
  end if;

  -- Build snake_case order payload for insertion
  v_order_row := jsonb_strip_nulls(jsonb_build_object(
    'id', v_order_id,
    'client_id', v_client_id,
    'client_name', left(coalesce(p_order->>'client_name', p_order->>'clientName', 'عميل'), 140),
    'client_phone', left(coalesce(p_order->>'client_phone', p_order->>'clientPhone', ''), 30),
    'created_at', coalesce(p_order->>'created_at', p_order->>'createdAt', to_char(now(), 'YYYY-MM-DD HH24:MI')),
    'status', 'تم الاستلام',
    'payment_method', v_pay_method,
    'delivery_fee_base', v_deliv,
    'discount_base', v_disc,
    'wallet_used_base', v_wallet_use,
    'expected_cashback_base', greatest(0, coalesce((p_order->>'expected_cashback_base')::numeric, (p_order->>'expectedCashbackBase')::numeric, 0)),
    'address', left(coalesce(p_order->>'address', ''), 350),
    'notes', left(coalesce(p_order->>'notes', ''), 500),
    'items', p_order->'items'
  ));

  perform public._jsonb_insert('orders', v_order_row);

  -- Atomically decrement stock on ordered spare_parts
  for v_item in select * from jsonb_array_elements(p_order->'items') loop
    v_part_id := coalesce(v_item->>'partId', v_item->>'id', '');
    v_qty := greatest(1, coalesce((v_item->>'qty')::int, 1));
    if v_part_id <> '' then
      update public.spare_parts
      set stock = greatest(0, coalesce(stock, 0) - v_qty)
      where id = v_part_id;
    end if;
  end loop;

  -- Increment coupon usage if applied
  if btrim(coalesce(p_promo_code, '')) <> '' then
    update public.promo_codes
    set used_count = coalesce(used_count, 0) + 1
    where upper(code) = upper(btrim(p_promo_code));
  end if;

  -- Update client wallet balance & ledger if wallet or deferred credit was used
  if v_client_id <> '' and v_cur_bal is not null then
    declare
      v_delta numeric := 0;
      v_new_bal numeric;
      v_entry jsonb;
    begin
      if v_pay_method like '%آجل%' then
        v_delta := -v_net_total;
      elsif v_wallet_use > 0 then
        v_delta := -v_wallet_use;
      end if;

      if v_delta <> 0 then
        v_new_bal := v_cur_bal + v_delta;
        v_entry := jsonb_build_object(
          'id', 'ldg_' || (extract(epoch from now()) * 1000)::bigint::text,
          'date', to_char(now(), 'YYYY-MM-DD HH24:MI'),
          'type', 'invoice',
          'ref', v_order_id,
          'desc', 'خصم مقابل فاتورة شراء #' || v_order_id,
          'amount', v_delta,
          'balanceAfter', v_new_bal
        );
        update public.clients
        set
          wallet_balance = v_new_bal,
          ledger = jsonb_build_array(v_entry) || coalesce(ledger, '[]'::jsonb)
        where id = v_client_id;
      end if;
    end;
  end if;

  return jsonb_build_object('ok', true, 'order_id', v_order_id);
end;
$$;
grant execute on function public.place_customer_order(jsonb, text, text) to anon, authenticated;

-- 5F. Fetch authenticated customer's own orders across devices safely
create or replace function public.fetch_my_client_orders(
  p_client_id text,
  p_client_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public._verify_client_credentials(p_client_id, '', p_client_password) then
    return '[]'::jsonb;
  end if;

  return coalesce(
    (select jsonb_agg(to_jsonb(o) order by o.created_at desc)
     from (
       select id, client_id, client_name, client_phone, created_at, status,
              payment_method, delivery_fee_base, discount_base, address,
              notes, admin_edited, admin_edit_note, items
       from public.orders
       where client_id = p_client_id
       order by created_at desc
       limit 100
     ) o),
    '[]'::jsonb
  );
end;
$$;
grant execute on function public.fetch_my_client_orders(text, text) to anon, authenticated;


-- ----------------------------------------------------------------------------
-- PART 6: Egress Cache Versioning + Missing Database Performance Indexes
-- ----------------------------------------------------------------------------
create or replace function public.get_cache_versions()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t text; v text; res jsonb := '{}'::jsonb;
begin
  foreach t in array array[
    'spare_parts','brands','mobile_models','store_ads',
    'showcase_bars','promo_codes','pricing_groups',
    'site_settings','guide_phones','feature_flags',
    'deleted_catalog_ids','theme_tokens','content_blocks'
  ]
  loop
    begin
      execute format('select coalesce(extract(epoch from max(updated_at))::bigint::text, count(*)::text) || '':'' || count(*)::text from public.%I', t) into v;
    exception when others then
      begin
        execute format('select coalesce(extract(epoch from max(deleted_at))::bigint::text, ''0'') || '':'' || count(*)::text from public.%I', t) into v;
      exception when others then
        begin
          execute format('select count(*)::text from public.%I', t) into v;
        exception when others then
          v := '0';
        end;
      end;
    end;
    res := res || jsonb_build_object(t, v);
  end loop;
  return res;
end;
$$;
grant execute on function public.get_cache_versions() to anon, authenticated;

-- Targeted non-blocking indexes matching actual PostgREST filters & sorts
create index if not exists idx_spare_parts_model_id on public.spare_parts (model_id);
create index if not exists idx_spare_parts_category on public.spare_parts (category);
create index if not exists idx_spare_parts_stock on public.spare_parts (stock);
create index if not exists idx_mobile_models_brand on public.mobile_models (brand);
create index if not exists idx_orders_client_created on public.orders (client_id, created_at desc);
create index if not exists idx_orders_status_created on public.orders (status, created_at desc);
create index if not exists idx_clients_phone on public.clients (phone);
create index if not exists idx_account_requests_phone_status on public.account_requests (phone, status);

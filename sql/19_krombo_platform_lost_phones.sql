-- =====================================================================
-- 19_krombo_platform_lost_phones.sql
-- Krombo Platform (service registry state, feature flags + gradual rollout,
-- rollout audit, execution logs, source overrides) + Krombo Lost Phones
-- (reports, claims, safe contact, shops, audit) with IMEI protection:
--   * IMEI is NEVER stored in plain text — only HMAC-SHA256 with a key that
--     lives in a locked table no client role can read.
--   * IMEI checks run inside security-definer RPCs, are flag-gated and
--     rate-limited, and return only a safe enum — never owner data.
-- Idempotent: safe to run more than once. Run AFTER 14_lock_policy_reset.sql.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- 0) Secrets vault (no client access at all — RLS on, zero policies)
-- ---------------------------------------------------------------------
create table if not exists public.krombo_secrets (
  key   text primary key,
  value text not null,
  created_at timestamptz not null default now()
);
alter table public.krombo_secrets enable row level security;
revoke all on public.krombo_secrets from anon, authenticated;

insert into public.krombo_secrets (key, value)
values ('imei_hmac_key', encode(gen_random_bytes(32), 'hex'))
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 1) Feature flags + gradual rollout state (single source of truth;
--    the dashboard edits these rows, the frontend mirrors them locally,
--    and Lost Phones RPCs enforce them server-side)
-- ---------------------------------------------------------------------
create table if not exists public.krombo_feature_flags (
  flag_id     text primary key,
  service_id  text not null,
  kind        text not null default 'service',          -- service | feature
  stage       text not null default 'internal',         -- draft|development|internal|closed_beta|open_beta|gradual|public|maintenance|suspended
  rollout_pct int  not null default 0 check (rollout_pct between 0 and 100),
  enabled     boolean not null default true,
  kill_switch boolean not null default false,
  allow_list  jsonb not null default '[]'::jsonb,
  deny_list   jsonb not null default '[]'::jsonb,
  groups_list jsonb not null default '[]'::jsonb,
  starts_at   timestamptz,
  ends_at     timestamptz,
  updated_by  text,
  reason      text,
  updated_at  timestamptz not null default now()
);
alter table public.krombo_feature_flags enable row level security;

create table if not exists public.krombo_rollout_audit (
  id         bigint generated always as identity primary key,
  flag_id    text not null,
  service_id text,
  old_value  jsonb,
  new_value  jsonb,
  actor      text,
  reason     text,
  created_at timestamptz not null default now()
);
alter table public.krombo_rollout_audit enable row level security;

create table if not exists public.krombo_service_logs (
  id          bigint generated always as identity primary key,
  exec_id     text,
  service_id  text not null,
  source_id   text,
  ok          boolean not null,
  is_test     boolean not null default false,
  used_fallback boolean not null default false,
  retries     int not null default 0,
  duration_ms int not null default 0,
  error_type  text,
  detail      text,
  extracted   int,
  accepted    int,
  rejected    int,
  duplicates  int,
  created_at  timestamptz not null default now()
);
alter table public.krombo_service_logs enable row level security;

create table if not exists public.krombo_sources (
  source_id   text primary key,
  enabled     boolean not null default true,
  is_primary  boolean not null default true,
  timeout_ms  int,
  retry_count int,
  notes       text,
  updated_by  text,
  updated_at  timestamptz not null default now()
);
alter table public.krombo_sources enable row level security;

-- Public, non-sensitive flag projection (NO allow/deny lists inside).
create or replace view public.krombo_flags_public as
  select flag_id, service_id, kind, stage, rollout_pct, enabled, kill_switch, starts_at, ends_at, updated_at
  from public.krombo_feature_flags;
grant select on public.krombo_flags_public to anon, authenticated;

-- Admin policies (dashboard runs on Supabase Auth; is_admin() is profile-based).
do $$
begin
  if exists (select 1 from pg_proc where proname = 'is_admin') then
    drop policy if exists krombo_flags_admin on public.krombo_feature_flags;
    create policy krombo_flags_admin on public.krombo_feature_flags
      for all to authenticated using (public.is_admin()) with check (public.is_admin());
    drop policy if exists krombo_audit_admin on public.krombo_rollout_audit;
    create policy krombo_audit_admin on public.krombo_rollout_audit
      for all to authenticated using (public.is_admin()) with check (public.is_admin());
    drop policy if exists krombo_logs_admin_read on public.krombo_service_logs;
    create policy krombo_logs_admin_read on public.krombo_service_logs
      for select to authenticated using (public.is_admin());
    drop policy if exists krombo_sources_admin on public.krombo_sources;
    create policy krombo_sources_admin on public.krombo_sources
      for all to authenticated using (public.is_admin()) with check (public.is_admin());
  end if;
end $$;
-- Telemetry inserts are allowed for everyone (rows contain counts/error classes only).
drop policy if exists krombo_logs_insert on public.krombo_service_logs;
create policy krombo_logs_insert on public.krombo_service_logs
  for insert to anon, authenticated with check (true);
drop policy if exists krombo_sources_read on public.krombo_sources;
create policy krombo_sources_read on public.krombo_sources
  for select to anon, authenticated using (true);

-- Seed: existing live services stay public; internal-only services stay internal;
-- Lost Phones and ALL its features start in INTERNAL TESTING (admins only).
insert into public.krombo_feature_flags (flag_id, service_id, kind, stage, rollout_pct, reason) values
  ('svc_guide','guide','service','public',100,'خدمة مُطلقة على اللايف'),
  ('svc_compare','compare','service','public',100,'خدمة مُطلقة على اللايف'),
  ('svc_reviews','reviews','service','public',100,'خدمة مُطلقة على اللايف'),
  ('svc_trust','trust','service','public',100,'خدمة مُطلقة على اللايف'),
  ('svc_news','news','service','public',100,'خدمة مُطلقة على اللايف'),
  ('svc_wearables','wearables','service','public',100,'خدمة مُطلقة على اللايف'),
  ('svc_choose','choose','service','public',100,'خدمة مُطلقة على اللايف'),
  ('svc_radar','radar','service','public',100,'خدمة مُطلقة على اللايف'),
  ('svc_gulf','gulf','service','public',100,'خدمة مُطلقة على اللايف'),
  ('svc_tradein','tradein','service','public',100,'خدمة مُطلقة على اللايف'),
  ('svc_installment','installment','service','public',100,'خدمة مُطلقة على اللايف'),
  ('svc_compatibility','compatibility','service','internal',0,'غير مُطلقة على اللايف'),
  ('svc_budget','budget','service','internal',0,'غير مُطلقة على اللايف'),
  ('svc_lostphones','lostphones','service','internal',0,'إطلاق تدريجي — يبدأ داخلي فقط'),
  ('lost_phones_public_listing','lostphones','feature','internal',0,'إطلاق تدريجي'),
  ('lost_phones_report_submission','lostphones','feature','internal',0,'إطلاق تدريجي'),
  ('lost_phones_imei_lookup','lostphones','feature','internal',0,'إطلاق تدريجي'),
  ('lost_phones_ownership_verification','lostphones','feature','internal',0,'إطلاق تدريجي'),
  ('lost_phones_claims','lostphones','feature','internal',0,'إطلاق تدريجي'),
  ('lost_phones_secure_contact','lostphones','feature','internal',0,'إطلاق تدريجي'),
  ('lost_phones_shop_mode','lostphones','feature','internal',0,'إطلاق تدريجي'),
  ('lost_phones_recovery_workflow','lostphones','feature','internal',0,'إطلاق تدريجي')
on conflict (flag_id) do nothing;

-- ---------------------------------------------------------------------
-- 2) Flag helpers used by the Lost Phones RPCs (backend enforcement)
-- ---------------------------------------------------------------------
create or replace function public.krombo_flag(p_flag_id text)
returns jsonb language sql stable security definer set search_path = public as $$
  select to_jsonb(f) from public.krombo_feature_flags f where f.flag_id = p_flag_id;
$$;

-- Deterministic bucket, same idea as the frontend: hash(flag + user) % 100.
create or replace function public.krombo_bucket(p_flag_id text, p_user_key text)
returns int language sql immutable as $$
  select abs(hashtext(p_flag_id || '::' || coalesce(p_user_key, 'anon'))) % 100;
$$;

-- May the public (or this client) use a flag right now? Admins always may.
create or replace function public.krombo_flag_allows(p_flag_id text, p_client_id text default null)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare f jsonb; stage text;
begin
  if exists (select 1 from pg_proc where proname = 'is_admin') then
    begin
      if public.is_admin() then return true; end if;
    exception when others then null;
    end;
  end if;
  f := public.krombo_flag(p_flag_id);
  if f is null then return false; end if;
  if coalesce((f->>'kill_switch')::boolean, false) then return false; end if;
  if not coalesce((f->>'enabled')::boolean, true) then return false; end if;
  if p_client_id is not null and coalesce(f->'deny_list', '[]'::jsonb) ? p_client_id then return false; end if;
  if p_client_id is not null and coalesce(f->'allow_list', '[]'::jsonb) ? p_client_id then return true; end if;
  if f->>'starts_at' is not null and now() < (f->>'starts_at')::timestamptz then return false; end if;
  if f->>'ends_at' is not null and now() > (f->>'ends_at')::timestamptz then return false; end if;
  stage := f->>'stage';
  if stage in ('public', 'open_beta') then return true; end if;
  if stage = 'gradual' then
    return public.krombo_bucket(p_flag_id, coalesce(p_client_id, 'anon')) < coalesce((f->>'rollout_pct')::int, 0);
  end if;
  return false; -- draft/development/internal/closed_beta/maintenance/suspended
end $$;

-- ---------------------------------------------------------------------
-- 3) Lost Phones — schema
-- ---------------------------------------------------------------------
create table if not exists public.lost_phone_reports (
  id                 uuid primary key default gen_random_uuid(),
  report_code        text unique not null,
  owner_client_id    text not null,
  brand              text not null,
  model              text not null,
  variant            text,
  color              text,
  description        text,             -- general, may become public after verification
  distinctive_marks  text,             -- private: verification only
  imei_hmac          text not null unique,
  serial_hmac        text,
  incident_type      text not null default 'lost',   -- lost | stolen
  incident_date      date,
  area_general       text,             -- general area only, never an exact address
  evidence_note      text,             -- private: owner-provided proof notes/refs
  status             text not null default 'pending_review', -- pending_review|active|recovered|closed|rejected|suspended
  verification_status text not null default 'unverified',    -- unverified|pending|verified|rejected|needs_evidence
  is_public          boolean not null default false,
  contact_opt_in     boolean not null default true,
  admin_note         text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  closed_at          timestamptz
);
alter table public.lost_phone_reports enable row level security;

create table if not exists public.lost_phone_claims (
  id                 uuid primary key default gen_random_uuid(),
  report_id          uuid not null references public.lost_phone_reports(id) on delete cascade,
  claimant_client_id text not null,
  evidence_note      text,
  status             text not null default 'submitted', -- submitted|pending_review|under_review|needs_evidence|approved|rejected|contact_requested|recovery_in_progress|recovered|closed|cancelled
  admin_note         text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
alter table public.lost_phone_claims enable row level security;

create table if not exists public.lost_phone_contact_requests (
  id              uuid primary key default gen_random_uuid(),
  report_id       uuid not null references public.lost_phone_reports(id) on delete cascade,
  from_client_id  text not null,
  message         text not null,
  status          text not null default 'pending', -- pending|approved|rejected|blocked
  created_at      timestamptz not null default now()
);
alter table public.lost_phone_contact_requests enable row level security;

create table if not exists public.lost_phone_shops (
  id              uuid primary key default gen_random_uuid(),
  owner_client_id text not null,
  shop_name       text not null,
  area_general    text,
  license_note    text,
  status          text not null default 'pending', -- pending|verified|suspended|rejected
  checks_used     int not null default 0,
  checks_limit    int not null default 50,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
alter table public.lost_phone_shops enable row level security;

create table if not exists public.lost_phone_audit (
  id         bigint generated always as identity primary key,
  actor      text,
  action     text not null,
  entity     text,
  entity_id  text,
  detail     text,
  created_at timestamptz not null default now()
);
alter table public.lost_phone_audit enable row level security;

create table if not exists public.lost_phone_check_hits (
  id           bigint generated always as identity primary key,
  subject_hash text not null,
  created_at   timestamptz not null default now()
);
alter table public.lost_phone_check_hits enable row level security;
revoke all on public.lost_phone_check_hits from anon, authenticated;

-- Admin full access via dashboard (Supabase Auth + is_admin()).
do $$
begin
  if exists (select 1 from pg_proc where proname = 'is_admin') then
    drop policy if exists lp_reports_admin on public.lost_phone_reports;
    create policy lp_reports_admin on public.lost_phone_reports for all to authenticated using (public.is_admin()) with check (public.is_admin());
    drop policy if exists lp_claims_admin on public.lost_phone_claims;
    create policy lp_claims_admin on public.lost_phone_claims for all to authenticated using (public.is_admin()) with check (public.is_admin());
    drop policy if exists lp_contact_admin on public.lost_phone_contact_requests;
    create policy lp_contact_admin on public.lost_phone_contact_requests for all to authenticated using (public.is_admin()) with check (public.is_admin());
    drop policy if exists lp_shops_admin on public.lost_phone_shops;
    create policy lp_shops_admin on public.lost_phone_shops for all to authenticated using (public.is_admin()) with check (public.is_admin());
    drop policy if exists lp_audit_admin on public.lost_phone_audit;
    create policy lp_audit_admin on public.lost_phone_audit for all to authenticated using (public.is_admin()) with check (public.is_admin());
  end if;
end $$;

-- Public listings: SAFE COLUMNS ONLY, verified + public + active reports only.
create or replace view public.lost_phone_public_listings as
  select report_code, brand, model, variant, color, description, area_general,
         incident_type, incident_date, verification_status, created_at
  from public.lost_phone_reports
  where is_public = true and status = 'active';
grant select on public.lost_phone_public_listings to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4) IMEI helpers (Luhn validation + HMAC inside the database)
-- ---------------------------------------------------------------------
create or replace function public.krombo_imei_valid(p_imei text)
returns boolean language plpgsql immutable as $$
declare s text; sum int := 0; d int; i int;
begin
  s := regexp_replace(coalesce(p_imei, ''), '\D', '', 'g');
  if length(s) <> 15 then return false; end if;
  for i in 1..15 loop
    d := substr(s, i, 1)::int;
    if i % 2 = 0 then d := d * 2; if d > 9 then d := d - 9; end if; end if;
    sum := sum + d;
  end loop;
  return sum % 10 = 0;
end $$;

create or replace function public.krombo_hmac(p_value text)
returns text language plpgsql stable security definer set search_path = public as $$
declare k text;
begin
  select value into k from public.krombo_secrets where key = 'imei_hmac_key';
  if k is null then raise exception 'hmac key missing'; end if;
  return encode(hmac(regexp_replace(coalesce(p_value, ''), '\D', '', 'g'), k, 'sha256'), 'hex');
end $$;
revoke all on function public.krombo_hmac(text) from anon, authenticated, public;

-- ---------------------------------------------------------------------
-- 5) Lost Phones RPCs (the ONLY client write/read paths for private data)
-- ---------------------------------------------------------------------
create or replace function public.lost_phone_submit_report(
  p_owner_client_id text, p_brand text, p_model text, p_variant text, p_color text,
  p_description text, p_marks text, p_imei text, p_serial text,
  p_incident_type text, p_incident_date date, p_area text, p_evidence_note text
) returns jsonb language plpgsql security definer set search_path = public as $$
declare v_hmac text; v_code text; v_id uuid;
begin
  if not public.krombo_flag_allows('lost_phones_report_submission', p_owner_client_id) then
    return jsonb_build_object('ok', false, 'error', 'unavailable', 'message', 'خدمة تسجيل البلاغات غير متاحة حالياً');
  end if;
  if p_owner_client_id is null or length(trim(p_owner_client_id)) < 3 then
    return jsonb_build_object('ok', false, 'error', 'auth_required', 'message', 'سجّل الدخول أولاً');
  end if;
  if not public.krombo_imei_valid(p_imei) then
    return jsonb_build_object('ok', false, 'error', 'invalid_imei', 'message', 'رقم IMEI غير صحيح — تأكد من الرقم (15 رقماً)');
  end if;
  v_hmac := public.krombo_hmac(p_imei);
  if exists (select 1 from public.lost_phone_reports where imei_hmac = v_hmac and status not in ('closed', 'rejected')) then
    return jsonb_build_object('ok', false, 'error', 'duplicate', 'message', 'يوجد بلاغ مفتوح مرتبط بهذا الجهاز بالفعل');
  end if;
  v_code := 'LP-' || upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6));
  insert into public.lost_phone_reports (report_code, owner_client_id, brand, model, variant, color, description, distinctive_marks, imei_hmac, serial_hmac, incident_type, incident_date, area_general, evidence_note)
  values (v_code, p_owner_client_id, trim(p_brand), trim(p_model), nullif(trim(coalesce(p_variant, '')), ''), nullif(trim(coalesce(p_color, '')), ''),
          nullif(trim(coalesce(p_description, '')), ''), nullif(trim(coalesce(p_marks, '')), ''), v_hmac,
          case when coalesce(trim(p_serial), '') = '' then null else public.krombo_hmac(p_serial) end,
          case when p_incident_type = 'stolen' then 'stolen' else 'lost' end, p_incident_date,
          nullif(trim(coalesce(p_area, '')), ''), nullif(trim(coalesce(p_evidence_note, '')), ''))
  returning id into v_id;
  insert into public.lost_phone_audit (actor, action, entity, entity_id, detail)
  values (p_owner_client_id, 'report_submitted', 'report', v_id::text, v_code);
  return jsonb_build_object('ok', true, 'report_code', v_code, 'status', 'pending_review');
end $$;

create or replace function public.lost_phone_check_imei(p_imei text, p_client_id text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_subject text; v_hits int; v_found boolean;
begin
  if not public.krombo_flag_allows('lost_phones_imei_lookup', p_client_id) then
    return jsonb_build_object('ok', false, 'result', 'unavailable', 'message', 'خدمة التحقق غير متاحة حالياً');
  end if;
  -- Rate limit: 10 checks/hour per subject (client id or anonymous bucket). Anti-enumeration.
  v_subject := encode(hmac(coalesce(p_client_id, 'anon'), (select value from public.krombo_secrets where key = 'imei_hmac_key'), 'sha256'), 'hex');
  select count(*) into v_hits from public.lost_phone_check_hits
   where subject_hash = v_subject and created_at > now() - interval '1 hour';
  if v_hits >= 10 then
    return jsonb_build_object('ok', false, 'result', 'rate_limited', 'message', 'تم تجاوز حد الاستعلامات المسموح — حاول لاحقاً');
  end if;
  insert into public.lost_phone_check_hits (subject_hash) values (v_subject);
  if not public.krombo_imei_valid(p_imei) then
    return jsonb_build_object('ok', false, 'result', 'invalid', 'message', 'رقم IMEI غير مكتمل أو غير صحيح');
  end if;
  select exists (select 1 from public.lost_phone_reports
                  where imei_hmac = public.krombo_hmac(p_imei)
                    and status in ('pending_review', 'active')) into v_found;
  if v_found then
    return jsonb_build_object('ok', true, 'result', 'match', 'message', 'يوجد بلاغ مرتبط بهذا الجهاز، ويُنصح بالتواصل عبر آلية التواصل الآمنة داخل الخدمة قبل إتمام أي شراء');
  end if;
  return jsonb_build_object('ok', true, 'result', 'no_match', 'message', 'لا توجد مطابقة مؤكدة في قاعدة البلاغات الحالية — هذا لا يضمن أن الجهاز غير مبلغ عنه في جهات أخرى');
end $$;

create or replace function public.lost_phone_my_reports(p_owner_client_id text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare out_rows jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', id, 'report_code', report_code, 'brand', brand, 'model', model, 'variant', variant, 'color', color,
    'incident_type', incident_type, 'incident_date', incident_date, 'area_general', area_general,
    'status', status, 'verification_status', verification_status, 'is_public', is_public, 'created_at', created_at
  ) order by created_at desc), '[]'::jsonb) into out_rows
  from public.lost_phone_reports where owner_client_id = p_owner_client_id;
  return jsonb_build_object('ok', true, 'reports', out_rows);
end $$;

create or replace function public.lost_phone_submit_claim(p_report_code text, p_claimant_client_id text, p_evidence_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; p_report_id uuid;
begin
  if not public.krombo_flag_allows('lost_phones_claims', p_claimant_client_id) then
    return jsonb_build_object('ok', false, 'error', 'unavailable', 'message', 'طلبات الاستعادة غير متاحة حالياً');
  end if;
  select id into p_report_id from public.lost_phone_reports where report_code = p_report_code and status in ('pending_review', 'active');
  if p_report_id is null then
    return jsonb_build_object('ok', false, 'error', 'not_found', 'message', 'البلاغ غير موجود أو مغلق');
  end if;
  if exists (select 1 from public.lost_phone_claims where report_id = p_report_id and claimant_client_id = p_claimant_client_id and status not in ('rejected', 'cancelled', 'closed')) then
    return jsonb_build_object('ok', false, 'error', 'duplicate', 'message', 'لديك طلب مفتوح على هذا البلاغ بالفعل');
  end if;
  insert into public.lost_phone_claims (report_id, claimant_client_id, evidence_note)
  values (p_report_id, p_claimant_client_id, nullif(trim(coalesce(p_evidence_note, '')), '')) returning id into v_id;
  insert into public.lost_phone_audit (actor, action, entity, entity_id, detail)
  values (p_claimant_client_id, 'claim_submitted', 'claim', v_id::text, p_report_id::text);
  return jsonb_build_object('ok', true, 'claim_id', v_id, 'status', 'submitted');
end $$;

create or replace function public.lost_phone_my_claims(p_claimant_client_id text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare out_rows jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'report_id', c.report_id, 'status', c.status, 'created_at', c.created_at,
    'report_code', r.report_code, 'brand', r.brand, 'model', r.model
  ) order by c.created_at desc), '[]'::jsonb) into out_rows
  from public.lost_phone_claims c join public.lost_phone_reports r on r.id = c.report_id
  where c.claimant_client_id = p_claimant_client_id;
  return jsonb_build_object('ok', true, 'claims', out_rows);
end $$;

create or replace function public.lost_phone_contact_request(p_report_code text, p_from_client_id text, p_message text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid; p_report_id uuid;
begin
  if not public.krombo_flag_allows('lost_phones_secure_contact', p_from_client_id) then
    return jsonb_build_object('ok', false, 'error', 'unavailable', 'message', 'التواصل الآمن غير متاح حالياً');
  end if;
  select id into p_report_id from public.lost_phone_reports where report_code = p_report_code and status = 'active' and contact_opt_in = true;
  if p_report_id is null then
    return jsonb_build_object('ok', false, 'error', 'not_available', 'message', 'صاحب البلاغ لا يستقبل طلبات تواصل حالياً');
  end if;
  if length(trim(coalesce(p_message, ''))) < 5 then
    return jsonb_build_object('ok', false, 'error', 'short_message', 'message', 'اكتب رسالة واضحة (5 أحرف على الأقل)');
  end if;
  insert into public.lost_phone_contact_requests (report_id, from_client_id, message)
  values (p_report_id, p_from_client_id, trim(p_message)) returning id into v_id;
  return jsonb_build_object('ok', true, 'request_id', v_id, 'status', 'pending');
end $$;

create or replace function public.lost_phone_apply_shop(p_owner_client_id text, p_shop_name text, p_area text, p_license_note text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.krombo_flag_allows('lost_phones_shop_mode', p_owner_client_id) then
    return jsonb_build_object('ok', false, 'error', 'unavailable', 'message', 'وضع المحلات غير متاح حالياً');
  end if;
  insert into public.lost_phone_shops (owner_client_id, shop_name, area_general, license_note)
  values (p_owner_client_id, trim(p_shop_name), nullif(trim(coalesce(p_area, '')), ''), nullif(trim(coalesce(p_license_note, '')), ''))
  returning id into v_id;
  return jsonb_build_object('ok', true, 'shop_id', v_id, 'status', 'pending');
end $$;

grant execute on function public.lost_phone_submit_report(text, text, text, text, text, text, text, text, text, text, date, text, text) to anon, authenticated;
grant execute on function public.lost_phone_check_imei(text, text) to anon, authenticated;
grant execute on function public.lost_phone_my_reports(text) to anon, authenticated;
grant execute on function public.lost_phone_submit_claim(text, text, text) to anon, authenticated;
grant execute on function public.lost_phone_my_claims(text) to anon, authenticated;
grant execute on function public.lost_phone_contact_request(text, text, text) to anon, authenticated;
grant execute on function public.lost_phone_apply_shop(text, text, text, text) to anon, authenticated;

create or replace function public.lost_phone_my_shop(p_owner_client_id text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare out_row jsonb;
begin
  select to_jsonb(x) into out_row from (
    select id, shop_name, area_general, status, checks_used, checks_limit, created_at
    from public.lost_phone_shops where owner_client_id = p_owner_client_id
    order by created_at desc limit 1
  ) x;
  return jsonb_build_object('ok', true, 'shop', out_row);
end $$;
grant execute on function public.lost_phone_my_shop(text) to anon, authenticated;

-- =====================================================================
-- Verification queries (run after applying; all should return sane rows):
--   select flag_id, stage, rollout_pct from public.krombo_feature_flags order by flag_id;
--   select count(*) from public.lost_phone_public_listings;  -- 0 until a report is verified+public
--   select public.lost_phone_check_imei('000000000000000');  -- invalid (Luhn) while flag is internal => unavailable for anon
-- =====================================================================

-- ============================================================================
-- ELZOGHBI — Review fixes SQL (2026-11-29)  [S1, S2, B1, S3, B5 + optional B3]
-- Repo: marketH2026, branch review-fixes-2026-11-29. Companion to the manual
-- review of the live store verified on 2026-11-28/29 with the anon key.
--
-- HOW TO RUN: Supabase Dashboard → SQL Editor → run ONE PART at a time, in
-- order. PART A is safe to run now (no behaviour change for visitors or the
-- dashboard). PART B is optional data cleanup. PART C is THE LOCK — read its
-- warning before running it. The ROLLBACK section at the end undoes B and C.
--
-- Verified live state before this file (2026-11-29, anon key, REST):
--   * orders / complaints / sourcing_requests / restock_waitlist /
--     feature_flags / app_state_sync: readable AND writable by anon.
--   * spare_parts: cost_price, vip_price, tier_economy_price,
--     tier_first_class_price, tier_original_price and the data jsonb are all
--     readable by anon.
--   * get_cache_versions / track_visit / get_visit_stats RPCs and the
--     site_settings_public view DO NOT exist (404) — PART A creates them.
--   * clients.password and site_settings.credentials are already column-
--     locked (42501) by an earlier script — this file does NOT touch them.
-- ============================================================================


-- ============================================================================
-- PART A — SAFE NOW: missing view + RPCs (B1), stored WhatsApp (S3), stuck ad (B5)
-- ============================================================================

-- A1. Public settings view: exactly the columns the storefront asks for,
--     none of the secret ones (credentials/password stay locked away).
create or replace view public.site_settings_public as
  select id, settings, currencies, notifications, updated_at
  from public.site_settings;
grant select on public.site_settings_public to anon, authenticated;

-- A2. get_visit_stats(): returns the visit_stats payload the dashboard reads.
create or replace function public.get_visit_stats()
returns jsonb
language sql
security definer
set search_path = public
as $$
  select coalesce(
    (select payload from public.app_state_sync where id = 'visit_stats'),
    '{"days":{},"sources":{},"totals":{"visits":0,"uniq":0,"newU":0}}'::jsonb
  );
$$;
grant execute on function public.get_visit_stats() to anon, authenticated;

-- A3. track_visit(...): atomic server-side increment — same maths as the
--     app's applyVisit() (src/lib/utils.jsx): days[p_day] {visits, uniq,
--     newU}, sources[p_source], totals; keeps the last 120 days.
create or replace function public.track_visit(
  p_day text, p_source text, p_first_today boolean, p_new_device boolean
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  cur jsonb; days jsonb; dayj jsonb; srcs jsonb; tot jsonb; k text;
begin
  insert into public.app_state_sync (id, payload, updated_at)
  values ('visit_stats', '{"days":{},"sources":{},"totals":{"visits":0,"uniq":0,"newU":0}}'::jsonb, now())
  on conflict (id) do nothing;

  select payload into cur from public.app_state_sync where id = 'visit_stats' for update;
  cur  := coalesce(cur, '{"days":{},"sources":{},"totals":{"visits":0,"uniq":0,"newU":0}}'::jsonb);
  days := coalesce(cur -> 'days', '{}'::jsonb);
  dayj := coalesce(days -> p_day, '{"visits":0,"uniq":0,"newU":0}'::jsonb);
  dayj := jsonb_set(dayj, '{visits}', to_jsonb(coalesce((dayj ->> 'visits')::int, 0) + 1));
  if p_first_today then dayj := jsonb_set(dayj, '{uniq}', to_jsonb(coalesce((dayj ->> 'uniq')::int, 0) + 1)); end if;
  if p_new_device  then dayj := jsonb_set(dayj, '{newU}', to_jsonb(coalesce((dayj ->> 'newU')::int, 0) + 1)); end if;
  days := jsonb_set(days, array[p_day], dayj);
  for k in select kk from jsonb_object_keys(days) as kk order by kk desc offset 120 loop
    days := days - k;
  end loop;
  srcs := coalesce(cur -> 'sources', '{}'::jsonb);
  srcs := jsonb_set(srcs, array[p_source], to_jsonb(coalesce((srcs ->> p_source)::int, 0) + 1));
  tot  := coalesce(cur -> 'totals', '{"visits":0,"uniq":0,"newU":0}'::jsonb);
  tot  := jsonb_set(tot, '{visits}', to_jsonb(coalesce((tot ->> 'visits')::int, 0) + 1));
  if p_first_today then tot := jsonb_set(tot, '{uniq}', to_jsonb(coalesce((tot ->> 'uniq')::int, 0) + 1)); end if;
  if p_new_device  then tot := jsonb_set(tot, '{newU}', to_jsonb(coalesce((tot ->> 'newU')::int, 0) + 1)); end if;
  cur  := jsonb_build_object('days', days, 'sources', srcs, 'totals', tot);

  update public.app_state_sync set payload = cur, updated_at = now() where id = 'visit_stats';
  return cur;
end;
$$;
grant execute on function public.track_visit(text, text, boolean, boolean) to anon, authenticated;

-- A4. get_cache_versions(): { table: version } map the app compares against
--     its 24h local cache (src/lib/cacheVersions.js). Version = epoch of the
--     newest updated_at (falls back to row count) — any change busts cache.
create or replace function public.get_cache_versions()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  t text; v text; res jsonb := '{}'::jsonb;
begin
  foreach t in array array['spare_parts','brands','mobile_models','store_ads',
                           'showcase_bars','promo_codes','pricing_groups',
                           'site_settings','guide_phones','feature_flags']
  loop
    begin
      execute format('select coalesce(extract(epoch from max(updated_at))::bigint::text, count(*)::text) from public.%I', t) into v;
    exception when others then
      begin
        execute format('select count(*)::text from public.%I', t) into v;
      exception when others then
        v := '0';
      end;
    end;
    res := res || jsonb_build_object(t, v);
  end loop;
  return res;
end;
$$;
grant execute on function public.get_cache_versions() to anon, authenticated;

-- A5. [S3] Correct the stored placeholder WhatsApp in site_settings.settings
--     (only while it still holds the placeholder value).
update public.site_settings
set settings = settings || '{"whatsappUrl":"https://wa.me/447412835581","whatsappNumber":"+44 7412 835581"}'::jsonb,
    updated_at = now()
where id = 'main'
  and coalesce(settings ->> 'whatsappUrl', '') like '%201012345678%';

-- A6. [B5] The featured-offer card whose title was saved literally as
--     "جاري التحميل ...." (store_ads row ad_1793931438342, verified live).
update public.store_ads
set title = 'عروض خاصة للتجار 🔥'
where id = 'ad_1793931438342'
  and title = 'جاري التحميل ....';

-- END OF PART A ==============================================================


-- ============================================================================
-- PART B — OPTIONAL DATA CLEANUP [B3]: strip the "OR - " import prefix
-- ============================================================================
-- Verified: 586 spare_parts names start with "OR - " (exactly the or_prt_*
-- rows), brands like "OR - Majentik", models or_mdl_* under brand
-- "OR - Majentik". Running this section renames them in place (grouping is
-- unchanged — only the prefix goes). Check collisions first:
--
--   select name from public.brands
--   where regexp_replace(name, '^OR - ', '') in (select name from public.brands)
--     and name like 'OR - %';
-- (expected: 0 rows — verified none for Majentik; re-check before running.)
--
-- NOTE on B4: the or_mdl_* "models" actually hold CATEGORIES (e.g.
-- "OR - كابلات ومحولات (Majentik)"). No mechanical SQL can invent the real
-- phone model each product belongs to — that needs a mapping decision, so it
-- is deliberately NOT part of this cleanup.
--
-- Run this section on its own when you are ready for the visible rename:

-- begin;
-- update public.spare_parts
--   set name = regexp_replace(name, '^OR - ', '')
--   where id like 'or_prt_%' and name like 'OR - %';
-- update public.spare_parts
--   set data = jsonb_set(data, '{name}', to_jsonb(regexp_replace(data ->> 'name', '^OR - ', '')))
--   where id like 'or_prt_%' and coalesce(data ->> 'name', '') like 'OR - %';
-- update public.brands
--   set name = regexp_replace(name, '^OR - ', '')
--   where name like 'OR - %';
-- update public.mobile_models
--   set brand = regexp_replace(brand, '^OR - ', ''),
--       name  = regexp_replace(name,  '^OR - ', '')
--   where id like 'or_mdl_%';
-- commit;

-- END OF PART B ==============================================================


-- ============================================================================
-- PART C — THE LOCK [S1, S2] — ⚠️ DO NOT RUN UNTIL YOU HAVE READ THIS ⚠️
-- ============================================================================
-- What it does:
--   * Enables RLS on the store tables with an is_admin() gate for writes and
--     for all customer data. is_admin() trusts the Supabase Auth JWT email.
--   * Revokes table-level SELECT on spare_parts from anon/authenticated and
--     grants back every column EXCEPT cost_price, vip_price,
--     tier_economy_price, tier_first_class_price, tier_original_price and
--     the data jsonb (which embeds costPrice).
--
-- ⚠️ KNOWN GAP (flagged in the review as F1, fix proposed, NOT implemented):
-- the dashboard still logs in with username/password via verify_admin_login,
-- which returns NO JWT. Until admin login moves to Supabase Auth (email +
-- password), the dashboard runs as `anon`, so AFTER this part runs:
--   * dashboard WRITES (products, orders, settings…) will be rejected;
--   * dashboard READS of customer tables (orders, clients…) come back empty;
--   * customer account pages that read their own rows directly will degrade
--     (the app now handles 401/403 gracefully — no white screens);
--   * storefront checkout/submissions keep working (anon INSERT policies);
--   * realtime admin alerts stop (RLS applies to realtime too).
-- Run PART C only together with, or after, wiring Supabase Auth admin login
-- (src/lib/sbAuth.js exists for this and is not yet wired into the app).
--
-- ⚠️ CHOOSE ONE LOCK TRACK: PR #1 (branch hardening-2026-11-26) already
-- contains a different RLS design in sql/11_rls_customer_data.sql with
-- gated RPCs. Do NOT run both. If PR #1 is merged and its SQL run, skip
-- PART C entirely.
--
-- Residual note: custom_group_prices stays readable (the storefront needs
-- it for group pricing) and its jsonb embeds tier-price mirrors
-- (_tierEconomyPrice etc.). Closing that needs an app-level split of that
-- jsonb — out of scope here, recorded honestly.

-- C0. PREREQUISITE (verified live 2026-11-29): the app ALREADY speaks
--     Supabase Auth — sbHeaders sends the admin JWT when a session exists,
--     and email login goes through adminSignIn + my_admin_profile(). The
--     RBAC objects (admin_profiles, my_admin_profile, is_admin based on
--     admin_profiles) also already exist live. The only missing piece is the
--     owner row linking the Auth user to admin_profiles. Run ONCE:
--
--       insert into public.admin_profiles (user_id, role, display_name, is_active)
--       select id, 'owner', 'المالك', true from auth.users
--       where email = 'alaaelzoghiuae@gmail.com'
--       on conflict (user_id) do update set role = 'owner', is_active = true;
--
--     Then log into the dashboard with the EMAIL (not the username) + the
--     Auth password: the success toast reads "دخلت لوحة التحكم بحساب
--     Supabase Auth ✓". Recommended hygiene: Supabase → Authentication →
--     Providers → Email → disable "Allow new users to sign up".
--
-- C1. is_admin(): SKIP THIS if the RBAC is_admin() already exists live
--     (it does — it checks admin_profiles by auth.uid(), which also covers
--     future employee Auth users). The version below (email-claim based) is
--     kept only as a fallback for a DB without the RBAC objects; running it
--     would REPLACE the profile-based one.
create or replace function public.is_admin()
returns boolean
language plpgsql
stable
as $$
declare claims jsonb;
begin
  begin
    claims := coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
  exception when others then
    claims := '{}'::jsonb;
  end;
  return coalesce(claims ->> 'email', '') = 'alaaelzoghiuae@gmail.com';
end;
$$;

-- C2. Public catalog tables: everyone may read; only the admin may write.
--     NOTE: guide_phones does not exist yet on the live DB (it is created by
--     sql/05_karambo_guide.sql, never run — the app serves the guide from its
--     bundled seed meanwhile). The loop SKIPS any missing table instead of
--     aborting; if you run sql/05 later, re-run PART C so the new tables
--     (guide_phones, price_alerts) get their policies too.
do $$
declare t text;
begin
  foreach t in array array['spare_parts','brands','mobile_models','pricing_groups',
                           'store_ads','showcase_bars','promo_codes','feature_flags',
                           'guide_phones']
  loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_public_read', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t || '_public_read', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin_write', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin_write', t);
  end loop;
end $$;

-- C3. Customer-data tables: anon may only INSERT (checkout, complaints,
--     sourcing, returns, account requests, price alerts, restock waitlist);
--     reads/updates/deletes are admin-only.
do $$
declare t text;
begin
  foreach t in array array['orders','complaints','returns_list','sourcing_requests',
                           'account_requests','price_alerts','restock_waitlist']
  loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_anon_insert', t);
    execute format('create policy %I on public.%I for insert to anon, authenticated with check (true)', t || '_anon_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin_all', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin_all', t);
  end loop;
end $$;

-- C4. Fully admin-only tables (login goes through security-definer RPCs,
--     which bypass RLS, so customers keep logging in).
do $$
declare t text;
begin
  foreach t in array array['clients','app_state_sync','auto_templates']
  loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin_all', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin_all', t);
  end loop;
end $$;

-- C5. site_settings: keep today's reads (the existing column lock on
--     credentials/password is untouched); writes become admin-only.
alter table public.site_settings enable row level security;
drop policy if exists site_settings_public_read on public.site_settings;
create policy site_settings_public_read on public.site_settings
  for select to anon, authenticated using (true);
drop policy if exists site_settings_admin_write on public.site_settings;
create policy site_settings_admin_write on public.site_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- C6. [S2] spare_parts secret columns: revoke table SELECT, grant back the
--     explicit public column list (mirrors TABLE_LIGHT_COLUMNS in App.jsx).
revoke select on public.spare_parts from anon, authenticated;
grant select (
  id, sku, brand_id, bundle_discount_pct, cashback_enabled, cashback_pct,
  category, category_id, colors, compatible_models, created_at,
  custom_group_prices, description, image, image_url, image_urls, images,
  is_promoted_ad, is_vip_only, low_stock_threshold, max_order_qty, model_id,
  name, base_price, old_price, quality_grade, search_aliases, sold_out, stock, thumbnail,
  updated_at, waitlist_count, warranty_text
) on public.spare_parts to anon, authenticated;

-- END OF PART C ==============================================================


-- ============================================================================
-- ROLLBACK — undo PART C, then PART B (PART A objects are harmless to keep;
-- drop lines are included, commented, at the very end)
-- ============================================================================
-- PART C rollback:
-- do $$
-- declare t text;
-- begin
--   foreach t in array array['spare_parts','brands','mobile_models','pricing_groups',
--                            'store_ads','showcase_bars','promo_codes','feature_flags',
--                            'guide_phones','orders','complaints','returns_list',
--                            'sourcing_requests','account_requests','price_alerts',
--                            'restock_waitlist','clients','app_state_sync',
--                            'auto_templates','site_settings']
--   loop
--     execute format('alter table public.%I disable row level security', t);
--   end loop;
-- end $$;
-- grant select on public.spare_parts to anon, authenticated;
-- drop function if exists public.is_admin();
--
-- PART B rollback (re-add the prefix to the imported rows):
-- update public.spare_parts set name = 'OR - ' || name
--   where id like 'or_prt_%' and name not like 'OR - %';
-- update public.spare_parts
--   set data = jsonb_set(data, '{name}', to_jsonb('OR - ' || (data ->> 'name')))
--   where id like 'or_prt_%' and coalesce(data ->> 'name', '') not like 'OR - %';
-- update public.mobile_models set brand = 'OR - ' || brand, name = 'OR - ' || name
--   where id like 'or_mdl_%' and brand not like 'OR - %';
-- (brands rollback is manual: the original "OR - " brand names are listed in
--  the review notes — 20 rows, all prefixed "OR - ".)
--
-- PART A rollback (only if ever needed):
-- drop view if exists public.site_settings_public;
-- drop function if exists public.get_visit_stats();
-- drop function if exists public.track_visit(text, text, boolean, boolean);
-- drop function if exists public.get_cache_versions();
-- ============================================================================

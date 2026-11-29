-- ============================================================================
-- 14_lock_policy_reset.sql — why sql/13 reported Success but the S1 lock did
-- not bite on orders / complaints / sourcing_requests / app_state_sync.
--
-- DIAGNOSIS (verified by anon-key REST probes after sql/13 ran, 2026-11-29):
-- those tables still return rows to the anon key. Postgres RLS policies are
-- PERMISSIVE BY DEFAULT and OR-ed together: sql/13 created the correct
-- restrictive policies, but PRE-EXISTING permissive policies from the
-- store's original setup (unknown names) still grant everyone access, and
-- sql/13 only dropped policies carrying its own names.
--
-- THIS FILE: for every table sql/13 covers, drop ALL existing policies
-- (whatever their names), enable RLS, then recreate exactly sql/13's policy
-- set. Ends with a SELECT listing the resulting policies so the outcome is
-- visible in the SQL Editor output.
-- ============================================================================

-- 1) Drop every policy on the target tables.
do $$
declare
  t text;
  p record;
begin
  foreach t in array array['spare_parts','brands','mobile_models','pricing_groups',
                           'store_ads','showcase_bars','promo_codes','feature_flags',
                           'guide_phones',
                           'orders','complaints','returns_list','sourcing_requests',
                           'account_requests','price_alerts','restock_waitlist',
                           'clients','app_state_sync','auto_templates',
                           'site_settings']
  loop
    if to_regclass('public.' || t) is null then continue; end if;
    for p in select policyname from pg_policies
              where schemaname = 'public' and tablename = t
    loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- 2) Public catalog tables: everyone reads; only the admin writes.
do $$
declare t text;
begin
  foreach t in array array['spare_parts','brands','mobile_models','pricing_groups',
                           'store_ads','showcase_bars','promo_codes','feature_flags',
                           'guide_phones']
  loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t || '_public_read', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin_write', t);
  end loop;
end $$;

-- 3) Customer-data tables: anon INSERT only; everything else admin-only.
do $$
declare t text;
begin
  foreach t in array array['orders','complaints','returns_list','sourcing_requests',
                           'account_requests','price_alerts','restock_waitlist']
  loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('create policy %I on public.%I for insert to anon, authenticated with check (true)', t || '_anon_insert', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin_all', t);
  end loop;
end $$;

-- 4) Fully admin-only tables.
do $$
declare t text;
begin
  foreach t in array array['clients','app_state_sync','auto_templates']
  loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('create policy %I on public.%I for all to authenticated using (public.is_admin()) with check (public.is_admin())', t || '_admin_all', t);
  end loop;
end $$;

-- 5) site_settings: public read (existing column locks untouched), admin write.
create policy site_settings_public_read on public.site_settings
  for select to anon, authenticated using (true);
create policy site_settings_admin_write on public.site_settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- 6) Proof: the policies now on the target tables (expect ONLY the policies
--    created above: *_public_read / *_admin_write / *_anon_insert /
--    *_admin_all / site_settings_*).
select tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('spare_parts','brands','mobile_models','pricing_groups',
                    'store_ads','showcase_bars','promo_codes','feature_flags',
                    'guide_phones',
                    'orders','complaints','returns_list','sourcing_requests',
                    'account_requests','price_alerts','restock_waitlist',
                    'clients','app_state_sync','auto_templates','site_settings')
order by tablename, policyname;

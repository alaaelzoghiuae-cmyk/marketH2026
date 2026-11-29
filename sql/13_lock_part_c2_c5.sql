-- ============================================================================
-- 13_lock_part_c2_c5.sql — the S1 table lock, extracted verbatim from
-- sql/12_review_fixes_2026-11-29.sql PART C (sections C2–C5 only).
--
-- PREREQUISITES — ALL DONE AND VERIFIED LIVE 2026-11-29:
--   * Supabase Auth user alaaelzoghiuae@gmail.com created (Auto Confirm).
--   * Owner row inserted into public.admin_profiles (role 'owner').
--   * Dashboard email login verified: toast "دخلت لوحة التحكم بحساب
--     Supabase Auth ✓" — requests now carry the admin JWT, and the EXISTING
--     profile-based is_admin() recognises it. C1 is therefore NOT included
--     (do not overwrite is_admin), and C6 already ran on 2026-11-29.
--
-- AFTER THIS RUNS:
--   * Visitors (anon key) can only READ the public catalog tables, only
--     INSERT into customer-submit tables, and get nothing from clients /
--     app_state_sync / auto_templates / site_settings writes.
--   * The dashboard keeps full access ONLY when logged in with the EMAIL
--     (Supabase Auth). The legacy username login still opens the UI but its
--     data calls carry no JWT and will come back blocked/empty.
--   * Realtime admin alerts stop (RLS applies to the anon websocket); the
--     dashboard's polling refresh keeps working.
--
-- ROLLBACK: the PART C rollback section at the end of
-- sql/12_review_fixes_2026-11-29.sql.
-- ============================================================================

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


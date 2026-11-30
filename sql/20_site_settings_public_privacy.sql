-- =====================================================================
-- sql/20_site_settings_public_privacy.sql
-- ELZOGHBI — close the notifications leak in the PUBLIC settings view.
--
-- Problem (found in the 2026-11-30 egress/privacy audit):
--   public.site_settings_public (created by sql/12 PART A) exposes the
--   `notifications` column — the ADMIN notification feed (new-order alerts
--   containing customer names and phone numbers, ~12 KB). Anyone holding
--   the public anon key (it ships in the site JS bundle) can read it
--   directly over REST, and every storefront boot was downloading it.
--   The app no longer requests the column (code fix, same date); this
--   view change removes it at the source so direct REST reads get
--   nothing either.
--
-- Safe: idempotent (CREATE OR REPLACE), touches no data, the admin
-- dashboard reads public.site_settings directly (unaffected), and the
-- storefront only needs id/settings/currencies/updated_at.
-- Run in Supabase SQL Editor. Rollback at the bottom.
-- =====================================================================

create or replace view public.site_settings_public as
  select id, settings, currencies, updated_at
  from public.site_settings;

grant select on public.site_settings_public to anon, authenticated;

-- ---------- Verification ----------
-- 1) The view must NOT have a notifications column anymore:
--    select column_name from information_schema.columns
--    where table_schema = 'public' and table_name = 'site_settings_public'
--    order by ordinal_position;
--    → expect exactly: id, settings, currencies, updated_at
--
-- 2) Public payload size (was 57,822 B incl. ~12 KB of notifications):
--    select pg_column_size(settings) as settings_bytes,
--           pg_column_size(currencies) as currencies_bytes
--    from public.site_settings;
--
-- ---------- Rollback (NOT recommended — reopens the leak) ----------
-- create or replace view public.site_settings_public as
--   select id, settings, currencies, notifications, updated_at
--   from public.site_settings;
-- grant select on public.site_settings_public to anon, authenticated;

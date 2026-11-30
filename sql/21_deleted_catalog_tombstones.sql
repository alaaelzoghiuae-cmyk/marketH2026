-- =====================================================================
-- sql/21_deleted_catalog_tombstones.sql
-- ELZOGHBI — server-side tombstones for catalog deletions.
--
-- Bug (reproduced live 2026-11-30): items the admin "deleted" many times
-- (e.g. PRT-USED-77 / PRT-USED-93, the كسر زيرو iPhones) kept coming back.
-- Two compounding causes:
--   1) A DELETE issued without the Supabase Auth admin JWT is filtered by
--      RLS: PostgREST answers 204 while deleting ZERO rows. The app read
--      204 as success, so the rows never left the database. (The app now
--      verifies deletions with Prefer: return=representation.)
--   2) Deletion tombstones lived only in each browser's storage, so any
--      other/stale browser holding the item in its local catalog could
--      preserve and later re-upload it.
--
-- This table records deleted catalog ids IN the database. Every client
-- loads it at boot; merges and upserts honour it on every device.
-- Idempotent. Run in Supabase SQL Editor.
-- =====================================================================

create table if not exists public.deleted_catalog_ids (
  id text primary key,
  deleted_at timestamptz not null default now()
);

alter table public.deleted_catalog_ids enable row level security;

drop policy if exists deleted_catalog_ids_read on public.deleted_catalog_ids;
create policy deleted_catalog_ids_read on public.deleted_catalog_ids
  for select to anon, authenticated using (true);

drop policy if exists deleted_catalog_ids_admin_write on public.deleted_catalog_ids;
create policy deleted_catalog_ids_admin_write on public.deleted_catalog_ids
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.deleted_catalog_ids to anon, authenticated;
grant insert, update, delete on public.deleted_catalog_ids to authenticated;

-- =====================================================================
-- OPTIONAL — one-time cleanup of the two zombie كسر زيرو rows that are
-- still in the live catalog (verified present on 2026-11-30).
-- Run this section too if you want them gone immediately and forever:
-- =====================================================================
insert into public.deleted_catalog_ids (id) values
  ('prt_1793633753242'),  -- PRT-USED-77  IPHONE 15 128GB / NO BOX
  ('prt_1793634129849')   -- PRT-USED-93  IPHONE 16 128GB / NO BOX
on conflict (id) do nothing;

delete from public.spare_parts
where id in ('prt_1793633753242', 'prt_1793634129849');

-- ---------- Verification ----------
-- 1) Both zombies gone (expect 0 rows):
--    select id, sku from public.spare_parts
--    where id in ('prt_1793633753242', 'prt_1793634129849');
-- 2) Tombstones recorded (expect 2 rows):
--    select * from public.deleted_catalog_ids order by deleted_at;

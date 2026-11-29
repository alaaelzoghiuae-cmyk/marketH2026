-- ============================================================================
-- 15_or_prefix_cleanup.sql — PART B of sql/12, standalone: strip the
-- "OR - " import prefix from product / brand / model names [B3].
--
-- PRE-CHECKED 2026-11-29 via the live API: 36 brands, 22 of them "OR - …",
-- and ZERO name collisions after stripping (no plain twin exists for any
-- of them), so the rename cannot merge two brands into one.
-- 586 spare_parts rows (exactly the or_prt_* rows) get the same strip in
-- both the name column and the data jsonb copy. Grouping is unchanged —
-- only the visible prefix goes. B4 (or_mdl_* rows holding categories) is
-- deliberately NOT touched: that needs a mapping decision, not a rename.
--
-- Reversible: the rollback at the end of sql/12 re-adds the prefix.
-- ============================================================================

begin;

update public.spare_parts
  set name = regexp_replace(name, '^OR - ', '')
  where id like 'or_prt_%' and name like 'OR - %';

update public.spare_parts
  set data = jsonb_set(data, '{name}', to_jsonb(regexp_replace(data ->> 'name', '^OR - ', '')))
  where id like 'or_prt_%' and coalesce(data ->> 'name', '') like 'OR - %';

update public.brands
  set name = regexp_replace(name, '^OR - ', '')
  where name like 'OR - %';

update public.mobile_models
  set brand = regexp_replace(brand, '^OR - ', ''),
      name  = regexp_replace(name,  '^OR - ', '')
  where id like 'or_mdl_%';

commit;

-- Proof (all three counts must be 0):
select
  (select count(*) from public.spare_parts  where name like 'OR - %')  as parts_left,
  (select count(*) from public.brands       where name like 'OR - %')  as brands_left,
  (select count(*) from public.mobile_models where name like 'OR - %') as models_left;

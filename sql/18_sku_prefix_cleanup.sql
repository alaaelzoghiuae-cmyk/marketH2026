-- ============================================================================
-- 18_sku_prefix_cleanup.sql — strip the "OR-" import prefix from SKUs.
--
-- The imported rows carry SKUs like 'OR-0512', and the SKU is printed on
-- the storefront product card, so customers see the import marker. PART B
-- (sql/15) cleaned names; this does SKUs. Pre-checked across the full
-- catalog via the API on 2026-11-29: stripping the prefix collides with
-- ZERO existing plain SKUs. The first SELECT below repeats that check
-- inside the DB — run it first; the updates are safe only if it says 0.
-- Also strips the prefix inside spare_parts.data.sku (admin views) and
-- from any auto_templates.sku_prefix so future generated products do not
-- re-mint "OR-" SKUs.
-- ============================================================================

-- Pre-check (must be 0):
select count(*) as collisions
from public.spare_parts a
where a.sku like 'OR-%'
  and exists (select 1 from public.spare_parts b where b.sku = substring(a.sku from 4));

begin;

update public.spare_parts
  set sku = substring(sku from 4)
  where sku like 'OR-%';

update public.spare_parts
  set data = jsonb_set(data, '{sku}', to_jsonb(substring(data ->> 'sku' from 4)))
  where coalesce(data ->> 'sku', '') like 'OR-%';

update public.auto_templates
  set sku_prefix = substring(sku_prefix from 4)
  where sku_prefix like 'OR-%';

commit;

-- Proof (must be 0):
select count(*) as or_skus_left from public.spare_parts where sku like 'OR-%';

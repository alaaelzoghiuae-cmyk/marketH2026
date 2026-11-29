-- ============================================================================
-- 17_brand_link_fix.sql — leftovers of the OR-prefix cleanup (sql/15).
--
-- sql/15 renamed mobile_models by ID pattern (or_mdl_%), but TWO models
-- with ordinary ids kept the old brand string:
--   mdl_1794156443376 and 022eef4e-310c-41d2-81d9-95246ac4851b
--   both still carry brand = 'OR - إلكترونيات وإكسسوارات ذكية'
-- while the brand row itself is now 'إلكترونيات وإكسسوارات ذكية'.
-- The storefront groups products by model.brand, so those models'
-- products were orphaned from their brand. This renames by the brand
-- VALUE (any model still carrying an 'OR - ' brand), plus the same
-- prefix inside spare_parts.data.brand for consistency in admin views.
-- ============================================================================

update public.mobile_models
  set brand = regexp_replace(brand, '^OR - ', '')
  where brand like 'OR - %';

update public.spare_parts
  set data = jsonb_set(data, '{brand}', to_jsonb(regexp_replace(data ->> 'brand', '^OR - ', '')))
  where coalesce(data ->> 'brand', '') like 'OR - %';

-- Proof (both counts must be 0):
select
  (select count(*) from public.mobile_models where brand like 'OR - %') as models_left,
  (select count(*) from public.spare_parts where coalesce(data ->> 'brand', '') like 'OR - %') as parts_data_left;

-- =============================================================================
-- SQL 57 — Marketplace optional fields must not crash ad submission
-- Run ONCE in Supabase → SQL Editor (whole file → Run), after SQL 55/56.
-- Idempotent.
--
-- Root cause (proven live 2026-12-19): marketplace_listings.defects,
-- description and area are NOT NULL in the live DB, while mp_submit_listing_v2
-- inserts NULL for them when the seller leaves those optional fields blank.
-- Result: Postgres 23502 and the customer only saw a generic error toast.
-- The API now fills defaults too, so submission works before this file;
-- this file makes the schema itself correct.
-- =============================================================================

DO $$
DECLARE c text;
BEGIN
  FOREACH c IN ARRAY ARRAY['defects','description','area','battery_health','image_path','reject_reason','admin_note','hidden_by']
  LOOP
    IF EXISTS (SELECT 1 FROM information_schema.columns
               WHERE table_schema='public' AND table_name='marketplace_listings'
                 AND column_name=c) THEN
      EXECUTE format('ALTER TABLE public.marketplace_listings ALTER COLUMN %I DROP NOT NULL', c);
    END IF;
  END LOOP;
END $$;

ALTER TABLE public.marketplace_listings ALTER COLUMN defects SET DEFAULT '';
ALTER TABLE public.marketplace_listings ALTER COLUMN description SET DEFAULT '';
ALTER TABLE public.marketplace_listings ALTER COLUMN area SET DEFAULT '';

-- Verify: expect is_nullable = YES for defects/description/area
SELECT column_name, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema='public' AND table_name='marketplace_listings'
  AND column_name IN ('defects','description','area')
ORDER BY column_name;

-- =============================================================================
-- ELZOGHBI MARKET — SQL 58: Karambo store-review tables (2026-12-20)
-- Run ONCE in Supabase -> SQL Editor (paste whole file -> Run). Idempotent:
-- safe to re-run. This replaces the never-run sql/06_korombo_store_reviews.sql
-- (live check 2026-12-20: all three tables returned 404 PGRST205, so every
-- store review lived only in the submitting browser's localStorage while the
-- toast claimed it was "sent for review").
--
-- Shape matches the app: toSnakeCaseRow now whitelists exactly
-- (id, data, created_at, updated_at) for these tables; the full review /
-- entity / question object lives in `data` jsonb.
--
-- SECURITY TRADEOFF (deliberate, matches current app behaviour): the public
-- site submits reviews/questions and the admin moderates from the same
-- anon/authenticated PostgREST path the rest of the app uses, with no
-- per-user ownership column to check against. Policies therefore allow
-- public read + insert/update/delete for anon and authenticated, exactly
-- like sql/06 intended. Anyone with the public anon key could in theory
-- edit/delete a review row; moderation status is not a security boundary.
-- Tightening this needs an ownership/admin check column + RPC writes —
-- a separate decision, not part of this fix.
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.store_review_entities (
  id text PRIMARY KEY,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.store_review_entries (
  id text PRIMARY KEY,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.store_review_questions (
  id text PRIMARY KEY,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- If a partial/older version of a table exists, make sure the columns the
-- app writes are present with safe defaults (never drops data).
ALTER TABLE public.store_review_entities  ADD COLUMN IF NOT EXISTS data jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.store_review_entities  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.store_review_entities  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.store_review_entries   ADD COLUMN IF NOT EXISTS data jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.store_review_entries   ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.store_review_entries   ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.store_review_questions ADD COLUMN IF NOT EXISTS data jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.store_review_questions ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE public.store_review_questions ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_review_entities  TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_review_entries   TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_review_questions TO anon, authenticated;

ALTER TABLE public.store_review_entities  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_review_entries   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_review_questions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "store_review_entities_public_rw"  ON public.store_review_entities;
DROP POLICY IF EXISTS "store_review_entries_public_rw"   ON public.store_review_entries;
DROP POLICY IF EXISTS "store_review_questions_public_rw" ON public.store_review_questions;

CREATE POLICY "store_review_entities_public_rw"
  ON public.store_review_entities
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

CREATE POLICY "store_review_entries_public_rw"
  ON public.store_review_entries
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

CREATE POLICY "store_review_questions_public_rw"
  ON public.store_review_questions
  FOR ALL TO anon, authenticated
  USING (true) WITH CHECK (true);

COMMIT;

-- Verify: expect 3 rows, rls_enabled = true for each.
SELECT c.relname AS table_name, c.relrowsecurity AS rls_enabled
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relname IN ('store_review_entities', 'store_review_entries', 'store_review_questions')
ORDER BY c.relname;

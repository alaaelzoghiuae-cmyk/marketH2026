-- ============================================================================
-- ELZOGHBI MARKET — SQL 52: Admin DELETE grants for clients/account_requests
-- Date: 2026-12-18
--
-- WHY: TEST-record cleanup from the dashboard failed with
--   42501 permission denied for table account_requests / clients (403)
-- 42501 is a missing table-level GRANT (not an RLS row filter). The RLS
-- policies from sql/14 already allow public.is_admin() full access for the
-- authenticated role, but a policy is useless without the underlying GRANT.
-- This file idempotently grants authenticated the CRUD verbs (RLS still
-- restricts rows to admins) and re-asserts the admin policies.
--
-- IMPORTANT: this does NOT help the legacy username login («المالك» badge),
-- which carries no Supabase JWT and runs as anon. Dashboard deletes require
-- signing in with the owner EMAIL + password.
--
-- HOW TO RUN (owner): Supabase Dashboard -> SQL Editor -> paste this whole
-- file -> Run. Safe to re-run. Expect the final SELECT to show
-- can_delete = true for both tables.
-- ============================================================================

BEGIN;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['clients', 'account_requests'] LOOP
    IF to_regclass('public.' || t) IS NULL THEN
      RAISE NOTICE 'table public.% does not exist, skipped', t;
      CONTINUE;
    END IF;
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    -- Table-level privileges for the authenticated role; RLS policies
    -- below still limit every row operation to public.is_admin().
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated', t);
    -- Re-assert the admin policy (sql/14 names: <table>_admin_all).
    IF NOT EXISTS (
      SELECT 1 FROM pg_policies
      WHERE schemaname = 'public' AND tablename = t AND policyname = t || '_admin_all'
    ) THEN
      EXECUTE format(
        'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())',
        t || '_admin_all', t
      );
    END IF;
  END LOOP;
END $$;

-- account_requests also receives public registration inserts (sql/14
-- anon_insert policy); keep the matching INSERT grant for anon.
GRANT INSERT ON TABLE public.account_requests TO anon;

COMMIT;

-- Verification: both rows must show can_delete = true.
SELECT
  t AS table_name,
  has_table_privilege('authenticated', 'public.' || t, 'DELETE') AS can_delete,
  has_table_privilege('authenticated', 'public.' || t, 'SELECT') AS can_select,
  (SELECT count(*) FROM pg_policies
    WHERE schemaname = 'public' AND tablename = t
      AND policyname = t || '_admin_all') AS admin_policy_count
FROM unnest(ARRAY['clients', 'account_requests']) AS t;

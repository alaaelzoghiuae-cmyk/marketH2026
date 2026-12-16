-- ============================================================================
-- ELZOGHBI MARKET — SQL 51: Full Audit Hardening & Section 8 Server Support
-- File: sql/51_gemini_full_audit_2026_12_16.sql
-- Date: 2026-12-16
-- ============================================================================
-- DEPLOYMENT ORDER (IMPORTANT):
--   1. Deploy the updated frontend first (frontend already stopped visitor
--      reads of promo_codes and app_state_sync).
--   2. Run this SQL file once in Supabase SQL Editor as postgres/service_role.
--   3. Safe & idempotent: can be re-run without breaking existing data.
--   4. Does NOT touch or conflict with SQL 49 (compatibility dedupe) or
--      SQL 42 (retail images migration).
--   5. NEVER redefines public.is_admin().
-- ============================================================================

BEGIN;

-- 1. Section 4.2 NOTE: customer-password encryption column intentionally NOT added.
--    Admin must keep seeing/controlling passwords; a ciphertext column in the
--    same DB would leak through existing to_jsonb(c.*) RPCs and add near-zero
--    protection. Residual risk documented; Auth migration remains future work.
--
-- ----------------------------------------------------------------------------
-- 2. Section 4.6: Lock promo_codes & app_state_sync from anonymous enumeration
--    (Frontend already uses validate_promo_code and track_visit RPCs.)
-- ----------------------------------------------------------------------------
DO $$
DECLARE pol record; t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['promo_codes','app_state_sync'] LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name=t) THEN
      EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
      IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public' AND tablename=t AND policyname=t||'_admin_all') THEN
        EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin())', t||'_admin_all', t);
      END IF;
      FOR pol IN SELECT policyname FROM pg_policies WHERE schemaname='public' AND tablename=t AND cmd IN ('SELECT','ALL') AND policyname <> t||'_admin_all' AND (roles @> ARRAY['public']::name[] OR roles @> ARRAY['anon']::name[]) LOOP
        EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', pol.policyname, t);
      END LOOP;
      EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon', t);
      EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated', t);
    END IF;
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- 3. Section 8.2: Server-side Price-Drop Trigger (triggers ONLY on price drop)
-- ----------------------------------------------------------------------------
ALTER TABLE public.product_price_drop_alerts ADD COLUMN IF NOT EXISTS notified_price numeric;
ALTER TABLE public.product_price_drop_alerts ADD COLUMN IF NOT EXISTS ready_at timestamptz;

CREATE OR REPLACE FUNCTION public._on_spare_part_price_drop()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.base_price IS NOT NULL AND OLD.base_price IS NOT NULL AND NEW.base_price < OLD.base_price THEN
    UPDATE public.product_price_drop_alerts
    SET notified_price = NEW.base_price, ready_at = now()
    WHERE part_id = NEW.id AND notified = false
      AND (target_price IS NULL OR target_price <= 0 OR NEW.base_price <= target_price);
  END IF;
  RETURN NEW;
END;
$$;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'spare_parts') THEN
    DROP TRIGGER IF EXISTS trg_spare_parts_price_drop ON public.spare_parts;
    CREATE TRIGGER trg_spare_parts_price_drop
    AFTER UPDATE OF base_price ON public.spare_parts
    FOR EACH ROW
    EXECUTE FUNCTION public._on_spare_part_price_drop();
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 4. Section 8.13: Scheduled Flash Offers (auto-expires server-side)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.flash_offers (
  id text PRIMARY KEY,
  part_id text NOT NULL,
  flash_price numeric(12,2) NOT NULL DEFAULT 0,
  discount_pct numeric(5,2) NOT NULL DEFAULT 0,
  stock_cap integer NOT NULL DEFAULT 0,
  claimed_count integer NOT NULL DEFAULT 0,
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.flash_offers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "flash_offers_public_active_read" ON public.flash_offers;
CREATE POLICY "flash_offers_public_active_read"
ON public.flash_offers
FOR SELECT
TO anon, authenticated
USING (
  active = true
  AND now() >= starts_at
  AND now() < ends_at
  AND (stock_cap <= 0 OR claimed_count < stock_cap)
);

DROP POLICY IF EXISTS "flash_offers_admin_all" ON public.flash_offers;
CREATE POLICY "flash_offers_admin_all"
ON public.flash_offers
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

CREATE OR REPLACE VIEW public.active_flash_offers AS
SELECT id, part_id, flash_price, discount_pct, stock_cap, claimed_count, starts_at, ends_at
FROM public.flash_offers
WHERE active = true
  AND now() >= starts_at
  AND now() < ends_at
  AND (stock_cap <= 0 OR claimed_count < stock_cap);

GRANT SELECT ON public.active_flash_offers TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. Section 8.14: Web Push Subscriptions (locked from anon SELECT)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.web_push_subscriptions (
  endpoint text PRIMARY KEY,
  p256dh text NOT NULL,
  auth text NOT NULL,
  topics text[] NOT NULL DEFAULT ARRAY['price_drop', 'order_status'],
  client_id text,
  client_phone text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.web_push_subscriptions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "web_push_admin_all" ON public.web_push_subscriptions;
CREATE POLICY "web_push_admin_all"
ON public.web_push_subscriptions
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 6. Section 8.10: Abandoned Carts Queue (manual WhatsApp recovery)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.abandoned_carts (
  id text PRIMARY KEY,
  client_id text,
  customer_name text,
  phone text NOT NULL,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  total numeric(12,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'contacted', 'recovered', 'dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.abandoned_carts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "abandoned_carts_admin_all" ON public.abandoned_carts;
CREATE POLICY "abandoned_carts_admin_all"
ON public.abandoned_carts
FOR ALL
TO authenticated
USING (public.is_admin())
WITH CHECK (public.is_admin());

-- 7. Strip new private settings keys from public view (PII / config)
DROP VIEW IF EXISTS public.site_settings_public;
CREATE VIEW public.site_settings_public AS
  SELECT id,
    (coalesce(settings, '{}'::jsonb)
      - 'mobilePushConfig' - 'restockWaitlist' - 'adminRolesConfig'
      - 'adminPassword' - 'ownerPassword' - 'telegramBotToken'
      - 'abandonedCarts' - 'externalPhotoHost' - 'webPushConfig' - 'otpLoginConfig'
    ) AS settings,
    currencies, updated_at
  FROM public.site_settings;
GRANT SELECT ON public.site_settings_public TO anon, authenticated;

COMMIT;

-- ============================================================================
-- POST-RUN VERIFICATION QUERIES (run separately to confirm):
--   SELECT policyname, cmd, roles FROM pg_policies WHERE schemaname='public' AND tablename IN ('promo_codes','app_state_sync');
--   SELECT * FROM public.active_flash_offers LIMIT 5;
--   SELECT tablename, rowsecurity FROM pg_tables
--     WHERE schemaname = 'public'
--       AND tablename IN ('flash_offers','web_push_subscriptions','abandoned_carts','promo_codes','app_state_sync');
--
-- ROLLBACK NOTES:
--   DROP VIEW IF EXISTS public.active_flash_offers;
--   DROP TABLE IF EXISTS public.flash_offers, public.web_push_subscriptions, public.abandoned_carts;
--   DROP TRIGGER IF EXISTS trg_spare_parts_price_drop ON public.spare_parts;
--   DROP FUNCTION IF EXISTS public._on_spare_part_price_drop();
-- ============================================================================

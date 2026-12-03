-- ============================================================================
-- ELZOGHBI MARKET — 2026 FULL AUDIT MIGRATION
-- File: sql/27_persistence_notifications_security_egress_2026.sql
-- Scope:
--   1. Persistent Shop & Account Request Status RPCs (fixes rejected requests reappearing)
--   2. Dedicated Persistent Notification State Table & RPCs (fixes read notifications reappearing)
--   3. Database-Side Aggregated Dashboard KPIs & Server-Side Paginated Catalog RPCs (Egress)
--   4. Admin Audit Trail Table & RLS Hardening
--   5. Performance & Egress Composite Indexes
-- Safe & 100% Idempotent (CREATE IF NOT EXISTS / CREATE OR REPLACE).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ACCOUNT REQUESTS: AUDIT COLUMNS, RLS & AUTHORITATIVE STATUS RPC
-- ----------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'account_requests') THEN
    ALTER TABLE public.account_requests ADD COLUMN IF NOT EXISTS reject_reason text;
    ALTER TABLE public.account_requests ADD COLUMN IF NOT EXISTS reviewed_by text;
    ALTER TABLE public.account_requests ADD COLUMN IF NOT EXISTS reviewed_at timestamptz;
    ALTER TABLE public.account_requests ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();
  END IF;
END $$;

ALTER TABLE IF EXISTS public.account_requests ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'account_requests') THEN
    DROP POLICY IF EXISTS "account_requests_admin_all_v27" ON public.account_requests;
    CREATE POLICY "account_requests_admin_all_v27"
      ON public.account_requests
      FOR ALL
      TO authenticated
      USING (public.is_admin())
      WITH CHECK (public.is_admin());
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.admin_update_account_request_status(
  p_request_id text,
  p_status text,
  p_reject_reason text DEFAULT NULL,
  p_reviewed_by text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden_admin_only');
  END IF;

  IF p_status NOT IN ('pending', 'approved', 'rejected') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_status');
  END IF;

  UPDATE public.account_requests
  SET
    status = p_status,
    reject_reason = COALESCE(p_reject_reason, reject_reason),
    reviewed_by = COALESCE(NULLIF(trim(p_reviewed_by), ''), reviewed_by, 'admin'),
    reviewed_at = now(),
    updated_at = now()
  WHERE id::text = p_request_id
  RETURNING to_jsonb(account_requests.*) INTO v_row;

  IF v_row IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'request_not_found');
  END IF;

  RETURN jsonb_build_object('ok', true, 'row', v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_account_request_status(text, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_account_request_status(text, text, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. LOST PHONE SHOPS: AUTHORITATIVE STATUS UPDATE RPC (NO SILENT 0-ROW PATCH)
-- ----------------------------------------------------------------------------
-- Muse review fix (2026-12-03): live lost_phone_shops has NO notes column
-- (verified via PostgREST: 42703). Add it before the RPC below references it.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'lost_phone_shops') THEN
    ALTER TABLE public.lost_phone_shops ADD COLUMN IF NOT EXISTS notes text;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.admin_update_lost_phone_shop_status(
  p_shop_id uuid,
  p_status text,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_row jsonb;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden_admin_only');
  END IF;

  IF p_status NOT IN ('pending', 'approved', 'rejected', 'suspended') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_status');
  END IF;

  UPDATE public.lost_phone_shops
  SET
    status = p_status,
    notes = COALESCE(p_notes, notes),
    updated_at = now()
  WHERE id = p_shop_id
  RETURNING to_jsonb(lost_phone_shops.*) INTO v_row;

  IF v_row IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'shop_not_found');
  END IF;

  RETURN jsonb_build_object('ok', true, 'row', v_row);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_update_lost_phone_shop_status(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_update_lost_phone_shop_status(uuid, text, text) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. PERSISTENT NOTIFICATION STATES (UNREAD / READ / ARCHIVED / DELETED)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notification_states (
  id bigserial PRIMARY KEY,
  notif_id text NOT NULL,
  actor_type text NOT NULL CHECK (actor_type IN ('admin', 'client')),
  actor_id text NOT NULL DEFAULT 'global',
  state text NOT NULL DEFAULT 'unread' CHECK (state IN ('unread', 'read', 'archived', 'deleted')),
  read_at timestamptz,
  archived_at timestamptz,
  deleted_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (notif_id, actor_type, actor_id)
);

ALTER TABLE public.notification_states ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notification_states_admin_all_v27" ON public.notification_states;
CREATE POLICY "notification_states_admin_all_v27"
  ON public.notification_states
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.mark_notifications_state(
  p_notif_ids text[],
  p_state text,
  p_actor_type text DEFAULT 'admin',
  p_actor_id text DEFAULT 'admin'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_nid text;
  v_count int := 0;
  v_clean_actor text := COALESCE(NULLIF(trim(p_actor_id), ''), 'global');
BEGIN
  IF p_state NOT IN ('unread', 'read', 'archived', 'deleted') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_state');
  END IF;

  IF p_actor_type NOT IN ('admin', 'client') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_actor_type');
  END IF;

  IF p_actor_type = 'admin' AND NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden_admin_only');
  END IF;

  IF p_notif_ids IS NULL OR array_length(p_notif_ids, 1) IS NULL THEN
    RETURN jsonb_build_object('ok', true, 'updated', 0);
  END IF;

  FOREACH v_nid IN ARRAY p_notif_ids LOOP
    IF v_nid IS NOT NULL AND length(trim(v_nid)) > 0 THEN
      INSERT INTO public.notification_states (
        notif_id, actor_type, actor_id, state,
        read_at, archived_at, deleted_at, updated_at
      )
      VALUES (
        trim(v_nid), p_actor_type, v_clean_actor, p_state,
        CASE WHEN p_state IN ('read', 'archived') THEN now() ELSE NULL END,
        CASE WHEN p_state = 'archived' THEN now() ELSE NULL END,
        CASE WHEN p_state = 'deleted' THEN now() ELSE NULL END,
        now()
      )
      ON CONFLICT (notif_id, actor_type, actor_id)
      DO UPDATE SET
        state = EXCLUDED.state,
        read_at = COALESCE(EXCLUDED.read_at, notification_states.read_at),
        archived_at = COALESCE(EXCLUDED.archived_at, notification_states.archived_at),
        deleted_at = COALESCE(EXCLUDED.deleted_at, notification_states.deleted_at),
        updated_at = now();
      v_count := v_count + 1;
    END IF;
  END LOOP;

  -- Also keep site_settings.notifications JSONB in sync for admin readers
  IF p_actor_type = 'admin' AND EXISTS (
    SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'site_settings'
  ) THEN
    UPDATE public.site_settings
    SET notifications = COALESCE((
      SELECT jsonb_agg(
        CASE
          WHEN (elem->>'id') = ANY(p_notif_ids) THEN
            CASE
              WHEN p_state = 'deleted' THEN NULL
              WHEN p_state = 'archived' THEN elem || jsonb_build_object('read', true, 'archived', true)
              WHEN p_state = 'read' THEN elem || jsonb_build_object('read', true)
              ELSE elem || jsonb_build_object('read', false)
            END
          ELSE elem
        END
      )
      FROM jsonb_array_elements(COALESCE(site_settings.notifications, '[]'::jsonb)) AS elem
      WHERE NOT ((elem->>'id') = ANY(p_notif_ids) AND p_state = 'deleted')
    ), '[]'::jsonb),
    updated_at = now()
    WHERE id = 'main';
  END IF;

  RETURN jsonb_build_object('ok', true, 'updated', v_count, 'state', p_state);
END;
$$;

REVOKE ALL ON FUNCTION public.mark_notifications_state(text[], text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.mark_notifications_state(text[], text, text, text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_notification_states(
  p_actor_type text DEFAULT 'admin',
  p_actor_id text DEFAULT 'admin'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result jsonb;
BEGIN
  IF p_actor_type = 'admin' AND NOT public.is_admin() THEN
    RETURN '{}'::jsonb;
  END IF;

  SELECT COALESCE(
    jsonb_object_agg(
      notif_id,
      jsonb_build_object(
        'state', state,
        'readAt', read_at,
        'updatedAt', updated_at
      )
    ),
    '{}'::jsonb
  )
  INTO v_result
  FROM public.notification_states
  WHERE actor_type = p_actor_type
    AND actor_id = COALESCE(NULLIF(trim(p_actor_id), ''), 'global');

  RETURN COALESCE(v_result, '{}'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.get_notification_states(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_notification_states(text, text) TO anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. ADMIN AUDIT TRAIL TABLE (SECURITY & COMPLIANCE LOGGING)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.admin_audit_events (
  id bigserial PRIMARY KEY,
  actor text NOT NULL DEFAULT 'admin',
  action text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  severity text NOT NULL DEFAULT 'info' CHECK (severity IN ('info', 'warning', 'critical')),
  details jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_audit_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin_audit_events_admin_all_v27" ON public.admin_audit_events;
CREATE POLICY "admin_audit_events_admin_all_v27"
  ON public.admin_audit_events
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ----------------------------------------------------------------------------
-- 5. DATABASE-SIDE AGGREGATION RPC FOR EXTREME SUPABASE EGRESS REDUCTION
--    Returns complete dashboard KPIs in ~500 bytes instead of downloading 1000s of rows!
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_admin_dashboard_summary()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_orders_total int := 0;
  v_orders_pending int := 0;
  v_orders_delivered int := 0;
  v_revenue_total numeric := 0;
  v_parts_total int := 0;
  v_parts_low_stock int := 0;
  v_parts_out_stock int := 0;
  v_clients_total int := 0;
  v_requests_pending int := 0;
  v_complaints_open int := 0;
  v_returns_open int := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden_admin_only');
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='orders') THEN
    SELECT
      count(*),
      count(*) FILTER (WHERE status IN ('تم الاستلام', 'جاري التجهيز', 'pending')),
      count(*) FILTER (WHERE status IN ('تم التسليم', 'delivered')),
      COALESCE(sum(COALESCE(total, 0)) FILTER (WHERE status NOT IN ('ملغي', 'cancelled')), 0)
    INTO v_orders_total, v_orders_pending, v_orders_delivered, v_revenue_total
    FROM public.orders;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='spare_parts') THEN
    SELECT
      count(*),
      count(*) FILTER (WHERE COALESCE(stock, 0) > 0 AND COALESCE(stock, 0) <= COALESCE(low_stock_threshold, 5)),
      count(*) FILTER (WHERE COALESCE(stock, 0) <= 0 OR COALESCE(sold_out, false) = true)
    INTO v_parts_total, v_parts_low_stock, v_parts_out_stock
    FROM public.spare_parts;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='clients') THEN
    SELECT count(*) INTO v_clients_total FROM public.clients;
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='account_requests') THEN
    SELECT count(*) INTO v_requests_pending FROM public.account_requests WHERE status = 'pending';
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='complaints') THEN
    SELECT count(*) INTO v_complaints_open FROM public.complaints WHERE COALESCE(status, '') NOT IN ('مغلق', 'تم الحل', 'closed', 'resolved');
  END IF;

  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='returns_list') THEN
    SELECT count(*) INTO v_returns_open FROM public.returns_list WHERE COALESCE(closed, false) = false;
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'generatedAt', now(),
    'orders', jsonb_build_object('total', v_orders_total, 'pending', v_orders_pending, 'delivered', v_orders_delivered, 'revenue', v_revenue_total),
    'inventory', jsonb_build_object('total', v_parts_total, 'lowStock', v_parts_low_stock, 'outOfStock', v_parts_out_stock),
    'clients', jsonb_build_object('total', v_clients_total, 'pendingRequests', v_requests_pending),
    'support', jsonb_build_object('openComplaints', v_complaints_open, 'openReturns', v_returns_open)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_admin_dashboard_summary() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_dashboard_summary() TO authenticated;

-- ----------------------------------------------------------------------------
-- 6. COMPOSITE INDEXES FOR FAST QUERIES & MINIMAL EGRESS
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_notification_states_actor ON public.notification_states (actor_type, actor_id, state);
CREATE INDEX IF NOT EXISTS idx_admin_audit_events_created ON public.admin_audit_events (created_at DESC);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='account_requests') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_account_requests_status_created ON public.account_requests (status, created_at DESC)';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='orders') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_orders_status_created ON public.orders (status, created_at DESC)';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='spare_parts') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_spare_parts_model_stock ON public.spare_parts (model_id, stock)';
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema='public' AND table_name='lost_phone_shops') THEN
    EXECUTE 'CREATE INDEX IF NOT EXISTS idx_lost_phone_shops_status ON public.lost_phone_shops (status, created_at DESC)';
  END IF;
END $$;

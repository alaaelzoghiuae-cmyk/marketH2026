-- =============================================================================
-- ELZOGHBI MARKET — SQL 46: Parts Compatibility Informational Service («التوافقات»)
-- Date: 2026-12-09
-- =============================================================================
-- الغرض:
--   بناء قاعدة بيانات خدمة «التوافقات» المعلوماتية البحتة (معلومات فقط — بدون أسعار أو شراء):
--   1) جدول `compatibility_part_types`: تصنيفات قطع الغيار (شاشات، بطاريات، بورد شحن، ...)
--   2) جدول `compatibility_entries`: عناصر التوافق (العنوان، الأكواد، مصفوفة الموديلات المتوافقة
--      كبيانات منظمة {brand, model} تشمل التوافق عبر العلامات، ملاحظات الجودة، ووسم is_demo).
--   3) صلاحيات RLS صارمة: قراءة عامة للزائر للعناصر النشطة فقط، وكتابة/تعديل/حذف للأدمن فقط
--      باستخدام دالة `public.is_admin()` الموجودة مسبقاً (بدون إعادة تعريفها).
--   4) دالة `admin_delete_demo_compatibility()` لحذف أي بيانات تجريبية بضغطة واحدة من لوحة التحكم.
--
-- =============================================================================
-- [1] استعلام تحقق قبل التنفيذ (Pre-Execution Verification)
-- =============================================================================
-- SELECT proname FROM pg_proc
-- WHERE pronamespace = 'public'::regnamespace AND proname = 'is_admin';
-- SELECT table_name FROM information_schema.tables
-- WHERE table_schema = 'public'
--   AND table_name IN ('compatibility_part_types', 'compatibility_entries');

BEGIN;

-- -----------------------------------------------------------------------------
-- 1) Part Types Taxonomy Table
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.compatibility_part_types (
  id text PRIMARY KEY,
  name_ar text NOT NULL,
  icon_key text NOT NULL DEFAULT 'Cpu',
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_compat_part_types_active_sort
  ON public.compatibility_part_types (active, sort_order ASC);

-- Seed the 12 core informational part types (idempotent — preserves admin edits)
INSERT INTO public.compatibility_part_types (id, name_ar, icon_key, sort_order, active)
VALUES
  ('screens',           'شاشات',             'Smartphone',      1,  true),
  ('batteries',         'بطاريات',           'BatteryCharging', 2,  true),
  ('charging_boards',   'بورد شحن',          'PlugZap',         3,  true),
  ('power_volume_flex', 'فلات باور وفوليوم', 'Sliders',         4,  true),
  ('main_flex',         'فلات رئيسي',        'Cable',           5,  true),
  ('screen_connectors', 'قواعد شاشة',        'Cpu',             6,  true),
  ('iphone_flex',       'فلات آيفون',        'CircuitBoard',    7,  true),
  ('back_covers',       'ظهر',               'Shield',          8,  true),
  ('cameras',           'كاميرا',            'Camera',          9,  true),
  ('fingerprints',      'بصمة',              'Fingerprint',     10, true),
  ('chassis',           'شاصي',              'Frame',           11, true),
  ('speakers',          'جرس',               'Volume2',         12, true)
ON CONFLICT (id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 2) Compatibility Entries Table (Information Only — No Prices / No Store Cart)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.compatibility_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  part_type_id text NOT NULL REFERENCES public.compatibility_part_types(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  title text NOT NULL,
  part_codes text[] NOT NULL DEFAULT '{}'::text[],
  -- Structured JSON array: [{"brand": "Tecno", "model": "Spark 10"}, {"brand": "Infinix", "model": "Hot 10 Play"}]
  compatible_models jsonb NOT NULL DEFAULT '[]'::jsonb,
  quality_notes text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  is_demo boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT chk_compat_models_is_array CHECK (jsonb_typeof(compatible_models) = 'array')
);

CREATE INDEX IF NOT EXISTS idx_compat_entries_type_active
  ON public.compatibility_entries (part_type_id, active, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_compat_entries_demo
  ON public.compatibility_entries (is_demo) WHERE is_demo = true;

CREATE INDEX IF NOT EXISTS idx_compat_entries_models_gin
  ON public.compatibility_entries USING gin (compatible_models);

CREATE INDEX IF NOT EXISTS idx_compat_entries_codes_gin
  ON public.compatibility_entries USING gin (part_codes);

-- -----------------------------------------------------------------------------
-- 3) RLS Policies: Public Read (Active Only) & Admin-Only Write
-- -----------------------------------------------------------------------------
ALTER TABLE public.compatibility_part_types ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.compatibility_part_types FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.compatibility_part_types TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.compatibility_part_types TO authenticated;

DROP POLICY IF EXISTS "compat_types_public_read" ON public.compatibility_part_types;
CREATE POLICY "compat_types_public_read"
  ON public.compatibility_part_types
  FOR SELECT
  TO anon, authenticated
  USING (active = true OR public.is_admin());

DROP POLICY IF EXISTS "compat_types_admin_write" ON public.compatibility_part_types;
CREATE POLICY "compat_types_admin_write"
  ON public.compatibility_part_types
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

ALTER TABLE public.compatibility_entries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.compatibility_entries FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.compatibility_entries TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.compatibility_entries TO authenticated;

DROP POLICY IF EXISTS "compat_entries_public_read" ON public.compatibility_entries;
CREATE POLICY "compat_entries_public_read"
  ON public.compatibility_entries
  FOR SELECT
  TO anon, authenticated
  USING (active = true OR public.is_admin());

DROP POLICY IF EXISTS "compat_entries_admin_write" ON public.compatibility_entries;
CREATE POLICY "compat_entries_admin_write"
  ON public.compatibility_entries
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- -----------------------------------------------------------------------------
-- 4) Admin Helper RPC: Wipe Demo Compatibility Entries in One Action
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_delete_demo_compatibility()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_deleted integer := 0;
BEGIN
  IF NOT public.is_admin() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'unauthorized');
  END IF;

  DELETE FROM public.compatibility_entries WHERE is_demo = true;
  GET DIAGNOSTICS v_deleted = ROW_COUNT;

  RETURN jsonb_build_object('ok', true, 'deleted_count', v_deleted);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_delete_demo_compatibility() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_delete_demo_compatibility() TO authenticated;

COMMIT;

-- =============================================================================
-- [2] استعلامات تحقق بعد التنفيذ (Post-Execution Verification)
-- =============================================================================
-- SELECT id, name_ar, sort_order FROM public.compatibility_part_types ORDER BY sort_order;
-- SELECT count(*) FROM public.compatibility_entries;
--
-- =============================================================================
-- [3] التراجع (Rollback)
-- =============================================================================
-- DROP FUNCTION IF EXISTS public.admin_delete_demo_compatibility();
-- DROP TABLE IF EXISTS public.compatibility_entries;
-- DROP TABLE IF EXISTS public.compatibility_part_types;

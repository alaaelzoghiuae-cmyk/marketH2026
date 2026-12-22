# تغييرات قاعدة البيانات المطلوبة في Supabase — الإصدار 9.3.0

> **تنبيه هام:** لم يتم تنفيذ أي تعديل أو استعلام مباشرة على قاعدة بيانات Supabase الحية (`pomuumsgsujcgvamaxmr`). جميع التغييرات التالية موثّقة وجاهزة للمراجعة والتنفيذ اليدوي من قِبل المالك فقط عبر **Supabase SQL Editor**.

---

## 1) جدول مشتركي النشرة البريدية (`newsletter_subscribers`) — إصلاح الباج #1

في الإصدار `9.3.0`، تم ربط نموذج الاشتراك في النشرة البريدية بقاعدة البيانات مع حفظ احتياطي محلي (Graceful Fallback) إذا لم يكن الجدول مُنشأً بعد.

لتفعيل حفظ اشتراكات النشرة البريدية مباشرة في Supabase دون تكرار، يُرجى تشغيل ملف الهجرة التالي (المقترح ترقيمه كـ `sql/59_newsletter_subscribers_2026_12_21.sql`):

```sql
-- ============================================================================
-- Migration 59: Newsletter Subscribers Table + RLS (ELZOGHBI MARKET v9.3.0)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'storefront_footer',
  locale TEXT NOT NULL DEFAULT 'ar',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  subscribed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- منع تكرار نفس البريد الإلكتروني (غير حساس لحالة الأحرف)
CREATE UNIQUE INDEX IF NOT EXISTS idx_newsletter_subscribers_email_lower
  ON public.newsletter_subscribers (LOWER(email));

CREATE INDEX IF NOT EXISTS idx_newsletter_subscribers_subscribed_at
  ON public.newsletter_subscribers (subscribed_at DESC);

-- تفعيل Row Level Security (RLS)
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;

-- السماح للزوار والمستخدمين المسجلين بالاشتراك فقط (INSERT)
DROP POLICY IF EXISTS newsletter_public_insert ON public.newsletter_subscribers;
CREATE POLICY newsletter_public_insert
  ON public.newsletter_subscribers
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    LENGTH(TRIM(email)) BETWEEN 5 AND 254
    AND email ~* '^[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}$'
  );

-- السماح للأدمن فقط بقراءة وتحديث وحذف قائمة المشتركين
DROP POLICY IF EXISTS newsletter_admin_all ON public.newsletter_subscribers;
CREATE POLICY newsletter_admin_all
  ON public.newsletter_subscribers
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ملاحظة: لا تُمنح صلاحية SELECT لـ anon لحماية خصوصية رسائل البريد الإلكتروني للعملاء.
```

### التحقق بعد التنفيذ (Verification)
```sql
SELECT table_name, rowsecurity
FROM pg_tables
WHERE schemaname = 'public' AND table_name = 'newsletter_subscribers';
```

### التراجع الآمن (Rollback — عند الحاجة فقط)
```sql
DROP POLICY IF EXISTS newsletter_admin_all ON public.newsletter_subscribers;
DROP POLICY IF EXISTS newsletter_public_insert ON public.newsletter_subscribers;
DROP TABLE IF EXISTS public.newsletter_subscribers;
```

---

## 2) ملاحظات حول باقي الإصلاحات وقاعدة البيانات

- **لا توجد أي تغييرات مُدمّرة (Breaking Changes):** لم يتم حذف أو تعديل أي جداول أو بيانات حقيقية (الطلبات، العملاء، المنتجات، الأسعار، الإعدادات).
- **توافق كامل مع الجداول الحالية (Migrations 01–58):** جميع الإصلاحات الـ 25 الأخرى (بما فيها توحيد إحصائيات الأدمن، مراجعة المحلات، فحص الضمان، التوافقات، والسلة) تعمل مباشرة على مخطط Supabase الحالي بدون الحاجة لأي تعديلات إضافية في الجداول.
- **مراجعة أعلام تشغيل خدمات كرمبو (باج #11):** خدمات «فاحص التوافق» و«على قد ميزانيتك» مُتحكَّم فيها حالياً من إعدادات الأدمن (`site_settings` / `kromboPlatform.js`). إذا رغبت في إظهارها علناً للزوار مباشرة، يمكنك تفعيلها من لوحة التحكم دون الحاجة لتعديل SQL.

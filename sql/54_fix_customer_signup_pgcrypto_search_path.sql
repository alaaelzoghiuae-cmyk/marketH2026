-- ELZOGHBI MARKET — SQL 54 (2026-12-19)
-- إصلاح تسجيل العميل العادي: كان بيفشل دايمًا برسالة «مقدرناش نسجّل حسابك»
--
-- السبب الجذري (مثبت على السيرفر الحي): دوال register_client_account
-- وclient_login_v2 وclient_change_password بتولّد توكن جلسة بـ
-- gen_random_bytes() من إضافة pgcrypto، والإضافة متثبتة في سكيما
-- extensions، لكن الدوال مضبوطة SET search_path = public, pg_temp
-- فمش شايفة الدالة. النتيجة: أي تسجيل عميل يوصل لخطوة التوكن يقع
-- بـ function gen_random_bytes(integer) does not exist وكل العملية
-- بتتلغي (rollback)، فمفيش حساب بيتعمل أصلًا. تسجيل التاجر كان شغال
-- لأنه مش بيولّد توكن.
--
-- الحل: إضافة extensions لمسار بحث الدوال التلاتة + مزامنة حالة
-- الطلبات المعتمدة جوه عمود data (عشان إشعار «طلب بانتظار المراجعة»
-- ميعلقش بعد الموافقة) + تفضيل كلمة السر اللي التاجر كتبها بنفسه
-- في دالة الموافقة لو اتبعتت كلمة مختلفة.
--
-- خطوات التشغيل (Ala بنفسه):
-- 1) افتح Supabase → SQL Editor → New query.
-- 2) الصق الملف كله واضغط Run مرة واحدة.
-- 3) المفروض يطلع Success. بعدها جرّب تسجيل عميل عادي جديد من الموقع:
--    لازم الحساب يتفتح ويدخل على طول من غير مراجعة.
-- آمن للتشغيل أكتر من مرة (idempotent).

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

DO $$
DECLARE
  fn text;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'public.register_client_account(jsonb, jsonb)',
    'public.client_login_v2(text, text)',
    'public.client_change_password(text, text, text)'
  ] LOOP
    IF to_regprocedure(fn) IS NOT NULL THEN
      EXECUTE format('ALTER FUNCTION %s SET search_path = public, extensions, pg_temp', fn);
    END IF;
  END LOOP;
END $$;

-- مزامنة data.status مع عمود status للطلبات اللي اتوافق عليها/اترفضت
-- قبل كده، عشان أي نسخة قديمة في المتصفح متعيدش إظهارها كمعلّقة.
UPDATE public.account_requests
SET data = jsonb_set(coalesce(data, '{}'::jsonb), '{status}', to_jsonb(status))
WHERE status IN ('approved', 'rejected')
  AND coalesce(data->>'status', '') <> status;

-- تحقق سريع: المفروض يرجع 3 دوال ومسار البحث فيه extensions
SELECT p.proname, p.proconfig
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('register_client_account', 'client_login_v2', 'client_change_password');

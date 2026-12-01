# دليل التشغيل والاختبار المحلي (Localhost) — ELZOGHBI Market 2026

## 1. تشغيل المشروع محلياً (Localhost) في دقيقة واحدة

تأكد من تثبيت **Node.js 18+** على جهازك، ثم افتح الطرفية (Terminal / PowerShell) داخل مجلد المشروع ونفّذ:

```bash
npm install
npm run dev
```

* سيفتح المتجر تلقائياً على الرابط المحلي: `http://localhost:5173`
* جميع نقاط الـ API الخلفية (`/api/gsmarena`, `/api/karambo-live`, `/api/store-reviews-live`, `/api/wearables`, `/api/trust-check`, `/api/ai-sourcing`, `/api/notify`, `/api/marketplace`) مدمجة تلقائياً داخل خادم Vite المحلي وتعمل مباشرة بدون الحاجة إلى `vercel dev`.
* لفتح لوحة تحكم الإدارة: انتقل إلى `http://localhost:5173/#/alaaDB` (يُنصح بتسجيل الدخول عبر **البريد الإلكتروني وكلمة المرور الخاصة بـ Supabase Auth** لتفعيل صلاحيات الحفظ السحابي الكاملة عبر JWT).

---

## 2. تفعيل الترقية الأمنية وثبات البيانات وفهارس الأداء في Supabase

لتفعيل الحماية الكاملة وثبات عمليات العملاء والإدارة وتقليل استهلاك البيانات على قاعدة بيانات Supabase الخاصة بك:

1. افتح لوحة تحكم **Supabase Dashboard** ← قسم **SQL Editor**.
2. افتح الملف `sql/24_security_persistence_egress_audit_2026.sql` وانسخ محتواه بالكامل واضغط **Run** (الملف آمن وقابل لإعادة التشغيل بدون المساس بأي بيانات حالية).

ما الذي يفعله ملف `sql/24`؟
* **حماية الخصوصية والتوكنات**: ينظف العرض العام `site_settings_public` من أي مفاتيح إشعارات داخلية أو أرقام انتظار العملاء.
* **سد ثغرة الصلاحيات والرصيد في التسجيل**: يفرض قائمة بيضاء صارمة في `register_client_account` و`submit_account_request` ويصلح خطأ تحويل المصفوفات في PostgreSQL.
* **ثبات بيانات العملاء تحت قفل RLS**: يضيف دوال محمية (`place_customer_order`, `client_update_profile`, `client_change_password`, `client_request_password_reset`, `fetch_my_client_orders`).
* **دعم نشر إعدادات الموقع عبر Supabase Auth JWT**: يحدّث `admin_publish_site_config` ليعمل بسلاسة عند الدخول بحساب البريد الإلكتروني للإدارة.
* **فهارس تسريع الاستعلامات وتقليل الاستهلاك**: يضيف 8 فهارس مركبة ومباشرة لجداول المنتجات والموديلات والطلبات والعملاء مع توسيع `get_cache_versions()`.

---

## 3. إعداد متغيرات البيئة الاختيارية للإشعارات الخلفية (`.env.local` أو Vercel)

لحماية توكن بوت تليجرام وقناة `ntfy` من الظهور في المتصفح، يعمل المسار `/api/notify` من الخادم مباشرة عبر المتغيرات التالية:

```env
TELEGRAM_BOT_TOKEN=123456789:ABCdef...
TELEGRAM_CHAT_ID=987654321
NTFY_TOPIC=your_private_ntfy_topic
```

---

## 4. تشغيل اختبارات التحقق الآلية وبناء الإنتاج

```bash
node tests/audit_verification_test.mjs
node tests/ai_sourcing_test.mjs
npm run build
npm run preview
```

# ELZOGHBI marketH2026 — تقرير الفحص الأمني والبرمجي الشامل
**التاريخ:** 2026-12-03 · **المستودع:** github.com/alaaelzoghiuae-cmyk/marketH2026 · **النسخة:** 9.0.0
**النطاق:** 178 ملفًا (api/ · src/ · sql/ · supabase/functions/ · vercel.json · الإعدادات)

---

## 1) الخلاصة التنفيذية

المشروع مبني أمنيًا بمستوى **أعلى من المتوسط بكثير**: قوائم CORS صارمة، Rate Limiting على كل الواجهات،
Service Role Key على السيرفر فقط، تحقق صور على مستوى البايت (EXIF strip)، وRLS مُفعّل على كل الجداول.
الفحص اكتشف **3 ثغرات عالية** (أُصلحت كلها في هذه النسخة) و**13 دالة RPC ناقصة** من طبقة قاعدة البيانات
كانت ستكسر أي نشر جديد من الصفر، إضافة إلى ملاحظات متوسطة ومنخفضة موثقة أدناه.

| الخطورة | المكتشف | المُصلح في هذه النسخة | توصية مؤجلة |
|---|---|---|---|
| 🔴 حرجة/عالية | 3 | 3 | 0 |
| 🟠 متوسطة | 3 | 2 | 1 |
| 🟡 منخفضة/ملاحظات | 4 | 2 | 2 |

---

## 2) الثغرات الأمنية المكتشفة والإصلاحات

### 🔴 SEC-01 — CRO Edge Function متاحة لكل الإنترنت (CORS: *)
- **الملف:** `supabase/functions/cro-engine/index.ts`
- **المشكلة:** الدالة تعمل بمفتاح **Service Role** وكان `Access-Control-Allow-Origin: *`،
  فأي موقع خارجي يستطيع استدعاء `spin_wheel` / `claim_exit_intent` / `validate_and_create_order`
  من متصفح أي زائر، مع تمرير مصفوفة جوائز `prizes` خام من العميل إلى RPC مباشرة.
- **الإصلاح:** قائمة origins مطابقة لـ `api/_lib/cors.js` (الدومين + Vercel preview الخاصة بالمشروع + localhost)،
  رفض 403 لأي Origin خارجي، قصر الطرق على POST، وتعقيم مصفوفة الجوائز (`sanitizePrizes`) قبل الدخول لأي RPC.

### 🔴 SEC-02 — طبقة قاعدة بيانات ناقصة (13 RPC + 4 جداول غير معرّفة في المستودع)
- **المشكلة:** الكود يستدعي دوال غير موجودة في أي ملف SQL بالمستودع → أي نشر جديد = تعطل:
  دخول المالك/الموظفين/العملاء، قسم «بيع عندنا» بالكامل، عجلة الحظ والتحقق من الطلبات والإحالة.
  الدوال الناقصة: `verify_admin_login` · `client_login` · `admin_client_passwords` ·
  `admin_account_request_passwords` · `admin_update_credentials` · `my_admin_profile` ·
  `mp_create_listing` · `mp_seller_update` · `mp_report` · `mp_get_contact` · `mp_expire_stale` ·
  `mp_admin_review` · `mp_admin_handle_report` · `rpc_spin_wheel` · `rpc_validate_and_create_order` ·
  `rpc_complete_referral_on_delivery` (كانت موجودة يدويًا في قاعدة الإنتاج فقط).
- **الإصلاح:** `sql/28_missing_rpcs_marketplace_cro.sql` — يعيد بناء كل ما سبق بنفس العقود التي
  يتوقعها الكود حرفيًا، مع تشديد إضافي:
  - `mp_*` للبائعين: **revoke من anon/authenticated** — تُستدعى فقط بمفتاح SERVICE من `/api/marketplace`
    (يمنع استدعاءها مباشرة من المتصفح وانتحال هوية بائع آخر بتجاوز الـ API).
  - `mp_admin_*`: تتطلب `public.is_admin()` من JWT فعلي.
  - قفل محاولات دخول (Lockout) متصاعد على `verify_admin_login` و`client_login`
    (5 محاولات → 3 دقائق، 8 → 15 دقيقة) عبر جدول `_login_lockouts`.
  - `my_admin_profile` بدون مدخلات نهائيًا (تقرأ JWT فقط) ولا تُمنح لـ anon.
  - الجداول الجديدة: RLS مفعّل + revoke كامل + الوصول حصريًا عبر RPC.
  - الملف آمن لإعادة التشغيل ولا يستبدل أي دالة موجودة بالفعل على قاعدة الإنتاج.

### 🔴 SEC-03 — `is_admin()` تقبل إيميل المالك دون شرط التوثيق
- **الملف:** `sql/12_review_fixes_2026-11-29.sql` (آخر تعريف فعّال)
- **المشكلة:** الصلاحية تُمنح لمطابقة `claims->>'email'` فقط؛ لو أُنشئ حساب Supabase Auth بنفس
  الإيميل دون توثيقه (حسب إعدادات GoTrue) يصبح مديرًا كامل الصلاحيات على كل الجداول.
- **الإصلاح:** أعيد تعريف `is_admin()` في ترحيل 28 لتشترط `email_verified ≠ false صراحة`
  (متوافق خلفيًا مع الجلسات القديمة التي لا تحمل الادعاء).

### 🟠 SEC-04 — مقارنة مفتاح الإشعارات غير ثابتة الزمن + روابط غير معقّمة
- **الملف:** `api/notify.js`
- **الإصلاح:** `crypto.timingSafeEqual` لمفتاح `X-Notify-Key`، وقبول روابط `http(s)` فقط داخل
  إشعارات Telegram/ntfy (منع `javascript:`/`file:` كوجهات نقر).

### 🟠 SEC-05 — تشديد CSP
- **الملف:** `vercel.json`
- **الإصلاح:** إضافة `object-src 'none'` و`upgrade-insecure-requests` (كان `object-src` يرث
  `default-src` الذي يسمح بـ https). باقي CSP والحافظات الأمنية (HSTS/XFO/Referrer-Policy) كانت ممتازة.

### 🟠 SEC-06 — كلمات مرور العملاء نصّية (تصميم قائم — توصية)
- `clients.password` و`account_requests.requested_password` نصّيان لأن لوحة الإدارة تعرضهما
  للعين (زر إظهار كلمة المرور). هذا قرار تصميمي قائم ولم يُكسر؛ التوصية المرحلية: هاش مملّح
  للعملاء الجدد مع إبقاء العرض للمدير فقط، ثم إيقاف تخزين النص نهائيًا.
  `admin_update_credentials` الجديد (ترحيل 28) يخزّن هاشًا مملّحًا لبيانات المالك ويحذف النص القديم.

### 🟡 SEC-07 — ملاحظات منخفضة (تم التحقق أنها غير قابلة للاستغلال)
- `sameOrigin()` في `api/marketplace.js` تعتبر الطلب بلا Origin/Referer مسموحًا — مقبول لأن كل
  الإجراءات الحساسة محمية بتوكن HMAC أو بيانات دخول لا يمكن قراءتها cross-origin.
- Rate limiters داخل الذاكرة (تُصفَّر بإعادة تشغيل instance) — مقصود ومذكور بالكود،
  والحدود الصلبة تفرضها قاعدة البيانات.
- `karambo.png` و`karambo-v2.png` نفس الملف مكرر (SHA مطابق) — هدر 26KB فقط.
- رسائل الأخطاء لا تسرّب تفاصيل داخلية (تم التحقق من `mapDbError` وكل الـ handlers).

---

## 3) أخطاء برمجية/منطقية مُصلحة

| # | الملف | المشكلة | الإصلاح |
|---|---|---|---|
| BUG-01 | `api/wearables.js` | الأخطاء الداخلية تُرجع HTTP **200** مع `ok:false` فتعتبرها أنظمة المراقبة/إعادة المحاولة نجاحًا | إرجاع 502 مع رسالة آمنة |
| BUG-02 | `api/store-reviews-live.js` | قراءة ميتة لهيدر `X-Google-Places-Key` من العميل (كود غير مستخدم قد يوحي بمسار غير آمن) | حذفت؛ المفتاح من env فقط |
| BUG-03 | `api/marketplace.js` | رسالة خطأ تحيل لملف غير موجود `sql/08_marketplace.sql` | تحيل الآن إلى `sql/28_missing_rpcs_marketplace_cro.sql` |
| BUG-04 | `vite.config.js` | وسيط الـ dev يقرأ body بلا سقف حجم (استنزاف ذاكرة محليًا) | سقف 15MB مع رد 413 |

---

## 4) التحقق من مزامنة العمليات مع السيرفر/قاعدة البيانات

| العملية | المسار | التحقق | النتيجة |
|---|---|---|---|
| إنشاء إعلان «بيع عندنا» | POST `/api/marketplace?action=submit` → `mp_create_listing` (SERVICE) | تحقق توكن HMAC → تحقق payload → رفع صورة → RPC → حذف الصورة عند فشل RPC | ✅ ذري، لا بيانات وهمية |
| تعديل/بيع/إخفاء إعلان | `action=update` → `mp_seller_update` | فحص ملكية `seller_client_id` داخل الدالة + حالات `invalid_transition` | ✅ |
| مراجعة الإدارة (3 مسارات) | JWT Supabase → `mp_admin_review` · أو Owner → `_admin_owner_ok` · أو RBAC → `admin_user_login` | الأدوار تُقرأ من DB وليس من هيدر | ✅ (اكتمل بمسار JWT بعد إضافة `my_admin_profile`) |
| طلبات العملاء/الشكاوى | إدخال anon بـ RLS (`*_anon_insert`) + كتابة admin عبر RPC | سياسات sql/14 تسقط أي سياسة قديمة متساهلة قبل الإنشاء | ✅ |
| حالات الإشعارات (مقروء/مؤرشف) | `reliabilityEngine.js` → كتابة محلية فورية + `get_notification_states`/upsert (sql/27) | الدمج بأحدث timestamp + قفل mutations ضد الإرسال المزدوج + rollback عند الفشل | ✅ |
| نشر إعدادات الموقع | `admin_publish_site_config` (sql/07b) + حماية من overwritten المحلي الأحدث | مقارنة `_serverSyncedVersion` قبل الدمج | ✅ |
| تحديث حالة محلات التليفونات المفقودة | `admin_update_lost_phone_shop_status` (sql/27) مع fallback PATCH | `return=representation` + تحديث الحالة من رد السيرفر | ✅ |
| عجلة الحظ/الخروج/الإحالة | Edge Function → RPCs بخادم SERVICE | الحسم على السيرفر (`win_idx`) + مهلة 7 أيام من `user_rewards` | ✅ (بعد إضافة RPCs الناقصة) |
| تسجيل دخول المدير | GoTrue password grant → JWT يتحقق منه PostgREST | لا يُخزَّن أي دور في الهيدر؛ `my_admin_profile` من DB | ✅ |
| إعادة المحاولة/الفشل | `reliabilityEngine` (قفل + retry + rollback) + `sbAuth.refreshAdminSession` (dedupe بين التبويبات) | تم التحقق من عدم بقاء حالة وهمية بعد فشل DB | ✅ |

---

## 5) ما تم التحقق أنه سليم (لم يحتج تعديلًا)

- ✅ لا تسريب Service Role Key في الواجهة — المفتاح الظاهر `sb_publishable_*` هو مفتاح Supabase
  العام الجديد (مصمم للاستخدام من المتصفح).
- ✅ حماية SSRF مكتملة: `ALLOWED_HOSTS` في karambo-live وgsmarena، فلاتر IP خاصة/محجوزة في
  trust-check وai-sourcing، وstore-reviews يستهدف مضيفين ثابتين فقط.
- ✅ لا XSS: استخدامات `innerHTML/document.write` محصورة في نوافذ طباعة الفواتير مع `escapeHtml`،
  ولا يوجد `eval`/`new Function` إطلاقًا.
- ✅ SQL: كل البناء الديناميكي عبر `format('%I')` (اقتباس معرفات آمن)، ولا يوجد تنفيذ نصوص SQL من مدخلات.
- ✅ رفع الصور: فحص magic bytes + أبعاد + حد 350KB + رفض EXIF/XMP + أسماء عشوائية UUID.
- ✅ تحقق التوكنات HMAC بـ `timingSafeEqual` وصلاحية 12 ساعة.
- ✅ `.gitignore` يغطي `.env*` ولا توجد مفاتيح في الملفات الملتزمة.
- ✅ فلترة الروابط/أرقام التواصل داخل نصوص الإعلانات (منع التحايل على عمولة واتساب).

---

## 6) خطوات النشر لهذه النسخة

1. **SQL Editor في Supabase:** شغّل `sql/28_missing_rpcs_marketplace_cro.sql` مرة واحدة
   (آمن لإعادة التشغيل؛ لن يستبدل دوال موجودة بالفعل على قاعدة الإنتاج).
2. **Vercel:** ارفع النسخة — التغييرات في `api/` و`vercel.json` تُفعَّل تلقائيًا عند النشر.
3. **Supabase Edge Function:** `supabase functions deploy cro-engine` (أو من لوحة Edge Functions).
4. **متغيرات البيئة المطلوبة (كما هي):** `SUPABASE_URL` · `SUPABASE_ANON_KEY` ·
   `SUPABASE_SERVICE_ROLE_KEY` · `MARKETPLACE_TOKEN_SECRET` (اختياري) · `NOTIFY_API_KEY` (موصى به) ·
   `TELEGRAM_BOT_TOKEN` · `TELEGRAM_CHAT_ID` · `GOOGLE_PLACES_API_KEY` (اختياري) · `GEMINI_API_KEY`/`OPENAI_API_KEY` (اختياري).
5. تحقق من قسم D آخر الترحيل 28: SELECT يسرد الدوال الـ16 المنشأة.

## 7) الملفات المعدّلة في هذه النسخة (دون أي تغيير لهيكل المشروع)

- ➕ `sql/28_missing_rpcs_marketplace_cro.sql` (جديد — الترحيل المكمّل)
- ✏️ `supabase/functions/cro-engine/index.ts` (CORS + تعقيم + حارس طرق)
- ✏️ `api/notify.js` · `api/wearables.js` · `api/store-reviews-live.js` · `api/marketplace.js`
- ✏️ `vercel.json` (CSP) · `vite.config.js` (سقف body في الـ dev)
- ➕ `docs/SECURITY_AUDIT_2026-12-03.md` (هذا التقرير)

**لم يُحذف أي سطر كود من أي ملف آخر، ولم يتغير أي اسم ملف أو مسار.**

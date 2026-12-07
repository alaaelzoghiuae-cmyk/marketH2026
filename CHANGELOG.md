# CHANGELOG — ELZOGHBI MARKET v9.1 (Master Upgrade Plan)
**التاريخ:** 2026-12-08 · **الأساس:** `main @ 518eba7` · **النسخة الناتجة:** `9.1.0`

التزم هذا التحديث حرفياً بجميع قواعد «لا تُكسر» العشرة في القسم 0 من خطة التطوير: الحفاظ على البراند **ELZOGHBI MARKET / الزغبي ماركت**، البقاء داخل الهوية البصرية الحالية (دارك مود أساسي + لايت مود كامل)، الحفاظ على تحكم الأدمن الكامل بكلمات سر العملاء، صور المنتجات روابط خارجية فقط، ترقيم SQL الجديد بدءاً من `43` مع تحقق قبل/بعد وتراجع، وإبقاء `Marketplace` و`Lost Phones` خلف فلاجاتهما الداخلية.

---

## 1) الأداء والكفاءة (Performance)
- **`src/data/constants.jsx` + `public/images/defaults/*.jpg`**
  - **السبب:** احتوى `constants.jsx` على 12 صورة JPEG مضمّنة بصيغة Base64 (في الواقع 4 صور مكررة 3 مرات) بحجم **~483 KB** كانت تُحمّل داخل `chunk-core` في كل زيارة.
  - **الأثر:** تقليص `constants.jsx` من **556 KB → 73.5 KB (-86.8%)**، وانخفاض `chunk-core` من **719.88 kB (455.04 kB gzip) → 238.78 kB (88.17 kB gzip)** — توفير **366.87 kB gzip (-80.6%)** عند أول تحميل لكل زائر.
- **`package.json` + `package-lock.json`**
  - **السبب:** وجود 14 حزمة npm غير مستخدمة (`@radix-ui/react-avatar`, `checkbox`, `dropdown-menu`, `label`, `popover`, `progress`, `radio-group`, `scroll-area`, `select`, `separator`, `switch`, `tabs`, `tooltip`, `class-variance-authority`).
  - **الأثر:** حذف 30 حزمة (14 مباشرة + 16 فرعية)، اختفاء `vendor-radix` بالكامل (26.76 kB → 0 kB)، وتسريع البناء من **10.71s → 7.67s**.
- **`vite.config.js`**
  - **السبب:** كانت لوحة التحكم كلها في حزمة واحدة ضخمة `chunk-admin` (922.50 kB) تسبب تحذير Rollup > 600 kB.
  - **الأثر:** تقسيم كود الأدمن إلى 5 حزم متوازية أصغر (`chunk-admin-main`, `chunk-admin-catalog`, `chunk-admin-ai`, `chunk-admin-cms`, `chunk-admin-ops` كلها ≤ 240 kB) مع بقاء الزائر العادي معزولاً تماماً عن تحميل أي كود أدمن، واختفاء جميع تحذيرات حجم الحزم.
- **`public/manifest.json` + `public/sw.js` + `index.html` + `src/main.jsx`**
  - **السبب:** توفير تجربة PWA خفيفة وكاش ذكي للأصول الثابتة في الزيارات المتكررة.
  - **الأثر:** Cache-First للأصول الثابتة `/assets/*` و`/images/*` فقط، وNetwork-First لصفحة HTML، بدون لمس `/api/*` أو استعلامات Supabase الحية نهائياً.

---

## 2) صفر أخطاء وQA شامل (Correctness & QA)
- **`src/components/SectionErrorBoundary.jsx` + `src/sections/lazy/LazyAdminPortal.jsx`**
  - **السبب:** منع أي خطأ لحظي داخل قسم من إسقاط المتجر أو لوحة التحكم بالكامل.
  - **الأثر:** عزل الأخطاء برسالة عربية واضحة وزر «إعادة المحاولة».
- **`src/sections/lazy/LazyAdminPortal.jsx`**
  - **السبب:** كان هناك مكونان `AdminCommandPalette` يعملان معاً عند الضغط على `Ctrl+K` (أحدهما في `LazyAdminPortal.jsx` والآخر في `AdminMain.jsx`).
  - **الأثر:** إزالة النسخة المكررة وتوحيد لوحة البحث الفوري `Ctrl+K` في مكان واحد.
- **`src/index.css`**
  - **السبب:** ضمان عدم ظهور شريط التنقل السفلي للموبايل على شاشات الديسكتوب أبداً.
  - **الأثر:** إضافة قاعدة صريحة `@media (min-width: 768px) { nav[aria-label="شريط التنقل السفلي"] { display: none !important; } }`.
- **`tests/v27_full_audit_test.mjs`**
  - **السبب:** كان الاختبار رقم 5 يفشل لأنه يفترض تحويل صور Supabase إلى `/storage/v1/render/image/public/` وهو ما تم إيقافه عمداً سابقاً لأنه يرجع `403 FeatureNotEnabled` على الخطة الحالية.
  - **الأثر:** تحديث الاختبار ليتحقق من الحفاظ على الرابط الأصلي بدون إعادة كتابة تسبب 403، ونجاح 100% من الاختبارات.

---

## 3) التصميم والأنيميشن المحسوس داخل الهوية الحالية (Design & Motion)
- **`src/index.css`**
  - **السبب:** إضافة حركة ناعمة موحدة ومحسوسة بدون إبطاء الموبايل أو تغيير هوية الموقع.
  - **الأثر:** إضافة فئات `.elz-page-enter`, `.elz-modal-enter`, `.elz-card-lift`, `.elz-pop` مع احترام كامل لـ `@media (prefers-reduced-motion: reduce)`.

---

## 4) قفل الثغرات الأمنية وجولة IDOR (Security Closure)
- **`sql/43_idor_and_rate_limit_hardening.sql`** (جديد — مرقم من 43، يحتوي تحقق قبل/بعد وتراجع)
  - **السبب:** إغلاق ثغرات IDOR الثلاث المحددة في القسم 4 من الخطة + إضافة Rate Limiting على مستوى قاعدة البيانات.
  - **الأثر:**
    1. إنشاء جدول `_rpc_rate_limits` ودالة `_check_rpc_rate_limit` الداخلية.
    2. إغلاق تسريب الأسماء وتخمين الأرقام في `client_request_password_reset`: لا يرجع `client_name` أبداً، ويرجع نفس الرد الموحد مع Rate Limit (3 محاولات / 15 دقيقة).
    3. إغلاق IDOR في `mark_notifications_state` و`get_notification_states`: إسقاط التوقيعات القديمة غير المحمية، وإلزام التحقق بـ `is_admin()` للأدمن أو `_verify_client_credentials` للعميل.
    4. إغلاق IDOR في دوال `lost_phone_*` السبع: إسقاط التوقيعات القديمة وإلزام التحقق بـ `is_admin() OR _verify_client_credentials`، مع إبقاء الخدمة `INTERNAL` (قاعدة 8).
    5. إضافة Rate Limit إلى `validate_promo_code`.
- **`src/App.jsx` + `src/components/KaramboLostPhonesView.jsx`**
  - **السبب:** مواءمة نداءات الواجهة مع الدوال المحصّنة في `sql/43`.
  - **الأثر:** تمرير بيانات توثيق العميل (`p_client_phone`, `p_client_password`) لدوال الإشعارات والموبايلات المفقودة، والتعامل الصحيح مع `rate_limited` في استعادة كلمة المرور.

---

## 5) سلامة القراءة والكتابة من السيرفر (Server-First Data Integrity)
- **`src/sections/AdminMain.jsx` + `src/sections/AdminMarketing.jsx`**
  - **السبب:** زر «+10 للمخزن» في `AdminMain.jsx` كان يحدّث الحالة محلياً فقط بدون حفظ على السيرفر، وفي `AdminMarketing.jsx` كان يرسل بدون انتظار أو تراجع عند الفشل.
  - **الأثر:** الحفظ الفوري المؤكد عبر `sbUpsert('spare_parts', ...)` مع `runReliableMutation` والتراجع التلقائي عند الفشل وتسجيل الحدث في سجل التدقيق.
- **`src/App.jsx` + `sql/44_server_integrity_and_audit.sql`**
  - **السبب:** طلبات «نبّهني عند التوفر» (`handleSubmitCustomerRestockNotify`) و«استبدال الضمان» (`handleRequestWarrantyReplacement`) كانت تصطدم بسياسات RLS المقيدة على `site_settings`/`spare_parts`/`returns_list` للعملاء والزوار، كما كانت التعديلات المتتالية السريعة على الإعدادات (مثل التيكر) تسقط `changedKeys` من النداء الأول.
  - **الأثر:**
    - إضافة `submit_restock_notify` و`submit_warranty_replacement` كدوال `SECURITY DEFINER` محمية بـ Rate Limit في `sql/44` واستدعاؤهما من `App.jsx`.
    - دمج `changedKeys` والحفاظ على أقدم `baseUpdatedAt` داخل `saveSiteSettingsImmediate` لمنع سباق الحفظ وتأكد حفظ التيكر والإعدادات من جلسة الإيميل.
    - إضافة `get_admin_audit_events` لعرض سجل التدقيق الحقيقي من `admin_audit_events`.

---

## 6) و7) ذكاء لوحة التحكم والأفكار الإضافية (Dashboard & Growth Features)
- **`src/lib/smartCommerce.js`** (جديد) + **`src/components/GrowthWidgets.jsx`** (جديد) + **`sql/45_growth_features_tables_and_rpcs.sql`** (جديد)
  - **البحث العربي الذكي (فكرة #2):** تطبيع الحروف والتشكيل والمرادفات المصرية (`سماعه/ايربودز`، `اسكرين/شاشه`، `جلاكسي/سامسونج`، إلخ) ودمجه في `partPassesStoreFilters` في `App.jsx`.
  - **تتبع الطلب العام (فكرة #10):** نافذة `OrderTrackingModal` مدمجة في قائمة الهيدر ومرتبطة بدالة السيرفر الآمنة `track_customer_order` (تتطلب رقم الطلب + رقم الموبايل معاً).
  - **حاسبة التقسيط المصرية (فكرة #6) + تنبيه نزول السعر (فكرة #3):** مدمجة في نافذة تفاصيل المنتج (`ProductModals.jsx`) مع جدول ودالة `product_price_drop_alerts` في `sql/45`.
  - **مركز ذكاء التشغيل في لوحة التحكم (`AdminOpsIntelligencePanel` في `AdminMain.jsx`):**
    - درجة مخاطرة الطلب (فكرة #20) من إشارات حقيقية (طلبات COD مرتفعة، عنوان ناقص، تكرار 24 ساعة، سجل إلغاءات/مرتجعات).
    - شرائح العملاء VIP / متكرر / جديد / خامل مع زر واتساب مباشر (فكرة #19).
    - خريطة ذروة المبيعات حسب اليوم والفترة الزمنية من الطلبات الفعلية (فكرة #17).
    - مسودة طلب شراء تلقائية للمورد للنواقص جاهزة للنسخ على واتساب (فكرة #18).
    - عارض سجل التدقيق الحقيقي من السيرفر (`admin_audit_events`).
  - **دفتر عناوين العميل (فكرة #16 — البنية التحتية في `sql/45`):** جدول `client_addresses` ودوال القراءة والحفظ والحذف الموثّقة ببيانات العميل جاهزة للتفعيل.

---

## إصلاحات مراجعة Muse قبل الـPR (2026-12-08)
الحزمة كما سُلّمت كانت قبولًا مشروطًا؛ الإصلاحات التالية طُبقت على الفرع قبل فتح الـPR:
- توصيل `AdminOpsIntelligencePanel` فعليًا في تبويب داش بورد جديد «ذكاء التشغيل والأمان» (`ops_intelligence`) ببيانات حقيقية — كان مستوردًا وغير معروض.
- إضافة `setOrderTrackingOpen` إلى ctxBag — زر تتبع الطلب كان ميتًا؛ وفحص تليفون إلزامي في fallback التتبع المحلي، وplaceholder بصيغة INV-.
- `submit_warranty_replacement` (sql/44): إلزام تطابق التليفون (لا تخطي عند الفراغ)، التحقق أن القطعة ضمن بنود الطلب، `warranty_confirmed=false` حتى يتحقق الأدمن، منع طلب استبدال مكرر مفتوح، وإلغاء fallback الواجهة للـupsert المباشر (فشل مغلق برسائل صادقة).
- restock: مصدر حقيقة واحد (RPC فقط) — حذف حفظ الإعدادات المحلي بعد نجاح RPC الذي كان يمكن أن يمسح تسجيلات عملاء آخرين، ورسالة فشل صادقة بدل نجاح وهمي.
- التقسيط: حذف أسماء الشركات والنسب المخترعة (Sympl/valU/سهولة) — قسط شهري تقديري عام بقسمة السعر على الشهور مع تنبيه صريح، لحين قرار المالك بشركات ونسب حقيقية.
- تنبيه نزول السعر: صياغة صادقة (تسجيل اهتمام، لا وعد بإرسال بلا آلية إرسال) وحذف ذكر SQL من واجهة العميل.
- حد promo (sql/43): سقف سخي لكل كود (300/5د) + سقف عام (2000/5د) حتى لا يُقفل كوبون حملة شغال على عملاء حقيقيين.
- وصف manifest بدون قطع غيار (حُذفت 2026-12-04)، وsw.js بإصدار كاش v2 + تنظيف حجم + stale-while-revalidate للصور الافتراضية.
- تطبيق كلاسات الحركة الثلاث على كارت المنتج والصفحة الرئيسية وزر السلة (كانت CSS ميتًا). محور التصميم/الأنيميشن الكامل وإعادة تشكيل الداش بورد لم يُنفذا في هذه الحزمة ويحتاجان جولة منفصلة بقرار المالك.

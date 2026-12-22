# ELZOGHBI MARKET — دليل التشغيل والنشر (الإصدار 9.4.0)

متجر **الزغبي ماركت** (`elzoghbi.market-h.com`) ولوحة التحكم (`#/AlaaDB`) — مبني بـ **React 18 + Vite 5 + Tailwind CSS v3 + Framer Motion** مع خلفية **Supabase** ودوال **Vercel Serverless** (`/api/*.js`).

---

## محتويات الحزمة (ZIP)

- `src/` — الكود المصدري الكامل (المتجر، لوحة التحكم، نظام الحركة `src/lib/motionSystem.jsx`، مقاييس الأدمن الموحدة `src/lib/adminMetrics.js`).
- `api/` — دوال Vercel Serverless.
- `public/` — الأصول الثابتة وملفات الكتالوج (`public/data/or-catalog.json`).
- `dist/` — نسخة الإنتاج المبنية والجاهزة للمعاينة الفورية.
- `tests/` — 21 مجموعة اختبار آلي تغطي الأمان، الأداء، الإحصائيات، وجميع الإصلاحات الـ 25.
- `sql/` — ملفات هجرات Supabase المرقّمة.
- `VERSION` — رقم الإصدار (`9.4.0`).
- `CHANGELOG.md` — سجل التغييرات الكامل.
- `FIXES_AND_CHANGES_REPORT.md` — تقرير مفصّل بجميع الإصلاحات الـ 25 والتطويرات.
- `SUPABASE_SQL_CHANGES.md` — تعديلات SQL المقترحة (غير مُنفّذة تلقائياً).
- `.env.example` — قالب متغيرات البيئة (خالٍ من أي مفاتيح سرية).

---

## التشغيل المحلي خطوة بخطوة

### المتطلبات
- **Node.js 18+** و **npm 9+**.

### 1) فك الضغط وتثبيت الاعتمادات
```bash
unzip elzoghbi-market-v9.4.0-release.zip -d elzoghbi-v94
cd elzoghbi-v94
npm install
```

### 2) إعداد متغيرات البيئة
```bash
cp .env.example .env.local
```
ثم افتح `.env.local` وضع قيم مشروع Supabase (`VITE_SUPABASE_URL` و`VITE_SUPABASE_ANON_KEY`) ومفاتيحك الخاصة.

### 3) تشغيل بيئة التطوير (Dev Server)
```bash
npm run dev
```

### 4) تشغيل الاختبارات الآلية (21 مجموعة اختبار)
```bash
npm test
```

### 5) البناء للإنتاج ومعاينة نسخة الإنتاج محلياً
```bash
npm run build
npm run preview
```
سيفتح الموقع محلياً على `http://localhost:4173` (ولوحة التحكم على `http://localhost:4173/#/AlaaDB`).

---

## خطوات النشر (عند موافقة المالك)

1. **(اختياري — يُوصى به للنشرة البريدية):** راجع ملف `SUPABASE_SQL_CHANGES.md` ونفّذ استعلام `newsletter_subscribers` يدوياً من **Supabase SQL Editor**.
2. **التأكد من متغيرات البيئة في Vercel:** تحقق من ضبط المتغيرات المذكورة في `.env.example` داخل إعدادات مشروع Vercel.
3. **رفع التغييرات إلى GitHub:** بعد مراجعتك المحلية الكاملة، انسخ الملفات المعدّلة إلى مستودعك المحلي وادفع إلى فرع `main` ليقوم Vercel بالنشر التلقائي.

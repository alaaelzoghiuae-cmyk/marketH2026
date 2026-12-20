import React, { useEffect, useMemo, useState } from 'react';
import { Shield, Search, FileWarning, ScanSearch, ClipboardList, Store, AlertTriangle, CheckCircle2, Lock, Eye, EyeOff, PhoneCall } from 'lucide-react';
import { loadFlags, getServiceAccess, getFeatureAccess, logExecution } from '../lib/kromboPlatform.js';
import { useSubParam } from '../lib/subViewUrl.js';

/**
 * Krombo Lost Phones — الموبايلات المفقودة والمسروقة
 *
 * Privacy-first design:
 *  - Public listings come from the `lost_phone_public_listings` VIEW (safe columns only).
 *  - IMEI is only ever sent inside an RPC POST body to Supabase; it is never put in a URL,
 *    never rendered back, and never stored by this component after submission.
 *  - All writes go through security-definer RPCs that enforce the feature flags
 *    server-side (sql/19_krombo_platform_lost_phones.sql) and rate-limit IMEI checks.
 *  - A listing is NOT proof of theft — wording stays careful everywhere.
 */

const GOVERNORATES = ['القاهرة', 'الجيزة', 'الإسكندرية', 'الدقهلية', 'البحر الأحمر', 'البحيرة', 'الفيوم', 'الغربية', 'الإسماعيلية', 'المنوفية', 'المنيا', 'القليوبية', 'الوادي الجديد', 'السويس', 'أسوان', 'أسيوط', 'بني سويف', 'بورسعيد', 'دمياط', 'الشرقية', 'جنوب سيناء', 'كفر الشيخ', 'مطروح', 'الأقصر', 'قنا', 'شمال سيناء', 'سوهاج'];

const STATUS_LABELS = {
  pending_review: 'قيد المراجعة', active: 'نشط', recovered: 'تمت الاستعادة', closed: 'مغلق',
  rejected: 'مرفوض', suspended: 'موقوف', submitted: 'تم التقديم', under_review: 'قيد الفحص',
  needs_evidence: 'يحتاج أدلة إضافية', approved: 'مقبول', contact_requested: 'تم طلب التواصل',
  recovery_in_progress: 'الاستعادة جارية', cancelled: 'ملغي', unverified: 'غير موثّق',
  pending: 'قيد الانتظار', verified: 'موثّق', needs: 'يحتاج أدلة',
};

export default function KaramboLostPhonesView({ currentClient = null, isAdmin = false, sbConfig = null, sbHeaders = null, showToast, onRequireAuth }) {
  const user = useMemo(() => ({ id: currentClient?.id || null, isAdmin: !!isAdmin, groups: currentClient?.groups || [] }), [currentClient, isAdmin]);
  const flags = useMemo(() => loadFlags(), []);
  const svcAccess = getServiceAccess('lostphones', user, flags);
  const feat = (fid) => getFeatureAccess(fid, user, flags).allowed;

  const [tab, setTab] = useSubParam('lsub', 'home', { valid: ['home','listings','report','check','mine','shop'] });
  const [listings, setListings] = useState([]);
  const [listState, setListState] = useState('idle'); // idle|loading|ready|error|nosql
  const [q, setQ] = useSubParam('lq', '', { push: false });
  const [brandF, setBrandF] = useSubParam('lbrand', '', { push: false });
  const [areaF, setAreaF] = useSubParam('larea', '', { push: false });
  const [pageRaw, setPageRaw] = useSubParam('lpage', '1', { push: false });
  const page = Math.max(1, Number(pageRaw) || 1);
  const setPage = (v) => setPageRaw(String(typeof v === 'function' ? v(page) : v));

  const SB_URL = (sbConfig && (sbConfig.sbUrl || sbConfig.url)) || '';
  const SB_KEY = (sbConfig && (sbConfig.sbKey || sbConfig.key)) || '';
  const sbReady = !!(SB_URL && SB_KEY && sbHeaders);
  const rpc = async (name, body) => {
    const r = await fetch(`${SB_URL.replace(/\/+$/, '')}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: sbHeaders(SB_KEY, { 'Content-Type': 'application/json' }), body: JSON.stringify(body || {}),
    });
    const data = await r.json().catch(() => null);
    if (!r.ok) throw new Error((data && (data.message || data.hint)) || ('HTTP ' + r.status));
    return data;
  };
  const restGet = async (path) => {
    const r = await fetch(`${SB_URL.replace(/\/+$/, '')}/rest/v1/${path}`, { headers: sbHeaders(SB_KEY, {}) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  };

  const LOST_PUBLIC_COLS = 'id,report_code,brand,model,variant,color,incident_type,incident_date,area_general,description,distinctive_marks,verification_status,status,contact_opt_in,created_at';
  const loadListings = async (force = false) => {
    if (!sbReady || !feat('lost_phones_public_listing')) { setListState('idle'); return; }
    if (!force && listings.length > 0 && listState === 'ready') return;
    setListState('loading');
    const t0 = Date.now();
    try {
      const rows = await restGet(`lost_phone_public_listings?select=${LOST_PUBLIC_COLS}&order=created_at.desc&limit=60`);
      setListings(Array.isArray(rows) ? rows : []);
      setListState('ready');
      logExecution({ serviceId: 'lostphones', sourceId: 'supabase_lost_phones', ok: true, durationMs: Date.now() - t0, extracted: Array.isArray(rows) ? rows.length : 0 });
    } catch (e) {
      setListState('nosql');
      logExecution({ serviceId: 'lostphones', sourceId: 'supabase_lost_phones', ok: false, durationMs: Date.now() - t0, errorType: 'Configuration Error', detail: 'public listings unavailable: ' + String(e.message || e).slice(0, 120) });
    }
  };
  useEffect(() => { if (tab === 'listings') loadListings(); /* eslint-disable-next-line */ }, [tab]);

  // ---------- access gate (stage-appropriate, no technical errors) ----------
  if (!svcAccess.allowed) {
    const maintenance = ['maintenance', 'suspended', 'kill_switch', 'disabled'].includes(svcAccess.reason);
    return (
      <div className="bg-surface border border-line rounded-3xl p-10 text-center space-y-3">
        <Shield className="w-10 h-10 mx-auto text-[#0071E3]" />
        <div className="text-base font-black text-fg">خدمة الموبايلات المفقودة والمسروقة</div>
        <p className="text-sm font-bold text-muted leading-relaxed max-w-md mx-auto">
          {maintenance
            ? 'الخدمة متوقفة مؤقتاً للصيانة أو المراجعة — بيانات البلاغات المسجلة محفوظة ولن تضيع. جرّب مرة أخرى لاحقاً.'
            : 'الخدمة دي هتتوفر قريباً. بنجهّزها بعناية عشان نحمي بيانات أصحاب الموبايلات ونمنع أي إساءة استخدام.'}
        </p>
      </div>
    );
  }

  const requireLogin = () => {
    if (currentClient?.id) return true;
    if (showToast) showToast('سجّل الدخول الأول عشان تستخدم الخدمة دي');
    if (onRequireAuth) onRequireAuth('login');
    return false;
  };

  const filtered = listings.filter(l => {
    if (brandF && l.brand !== brandF) return false;
    if (areaF && l.area_general !== areaF) return false;
    if (q) { const hay = `${l.brand} ${l.model} ${l.variant || ''} ${l.report_code}`.toLowerCase(); if (!hay.includes(q.trim().toLowerCase())) return false; }
    return true;
  });
  const brands = [...new Set(listings.map(l => l.brand).filter(Boolean))];
  const pageSize = 9;
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const pageRows = filtered.slice((page - 1) * pageSize, page * pageSize);

  const TabBtn = ({ id, icon: Icon, label }) => (
    <button type="button" onClick={() => setTab(id)} className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black transition ${tab === id ? 'bg-[#0071E3] text-white' : 'bg-surface border border-line text-fg hover:border-[#0071E3]'}`}>
      <Icon className="w-4 h-4" />{label}
    </button>
  );

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-surface border border-line rounded-3xl p-5 space-y-2">
        <div className="flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl bg-slate-700 flex items-center justify-center shrink-0"><Shield className="w-6 h-6 text-white" /></span>
          <div>
            <h2 className="text-lg font-black text-fg">الموبايلات المفقودة والمسروقة</h2>
            <p className="text-xs font-bold text-muted">سجّل بلاغ، اتحقق من موبايل قبل ما تشتريه، وتابع بلاغك — بخصوصية كاملة.</p>
          </div>
        </div>
        <div className="flex items-start gap-2 text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>وجود بلاغ عن جهاز لا يعني إثباتاً قطعياً للسرقة — البلاغات تخضع للمراجعة والتحقق من الملكية قبل اعتمادها. لا تشارك بياناتك الشخصية مع أي طرف، وتعامل فقط عبر آليات التواصل الآمنة هنا.</span>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <TabBtn id="home" icon={Shield} label="الرئيسية" />
        {feat('lost_phones_public_listing') && <TabBtn id="listings" icon={Eye} label="البلاغات العامة" />}
        {feat('lost_phones_report_submission') && <TabBtn id="report" icon={FileWarning} label="بلاغ جديد" />}
        {feat('lost_phones_imei_lookup') && <TabBtn id="check" icon={ScanSearch} label="التحقق من موبايل" />}
        <TabBtn id="mine" icon={ClipboardList} label="بلاغاتي وطلباتي" />
        {feat('lost_phones_shop_mode') && <TabBtn id="shop" icon={Store} label="وضع المحلات" />}
      </div>

      {tab === 'home' && (
        <div className="grid sm:grid-cols-3 gap-3.5">
          {[
            { t: 'بلّغ عن موبايل مفقود أو مسروق', d: 'سجّل بلاغك ببيانات الجهاز — رقم الـ IMEI يفضل خاص ومش بيظهر لأي حد.', act: () => feat('lost_phones_report_submission') ? setTab('report') : showToast && showToast('تسجيل البلاغات غير متاح حالياً'), icon: FileWarning },
            { t: 'اتحقق من موبايل قبل الشراء', d: 'قبل ما تشتري موبايل مستعمل، اتحقق برقم الـ IMEI إن مفيش بلاغ مرتبط بيه عندنا.', act: () => feat('lost_phones_imei_lookup') ? setTab('check') : showToast && showToast('التحقق غير متاح حالياً'), icon: ScanSearch },
            { t: 'تابع بلاغك أو طلب الاستعادة', d: 'شوف حالة بلاغاتك وطلبات الاستعادة خطوة بخطوة من حسابك.', act: () => setTab('mine'), icon: ClipboardList },
          ].map((c, i) => (
            <button key={i} type="button" onClick={c.act} className="bg-surface border border-line hover:border-[#0071E3] rounded-3xl p-4 text-start space-y-2 transition hover:-translate-y-0.5 shadow-sm">
              <c.icon className="w-7 h-7 text-[#0071E3]" />
              <div className="text-sm font-black text-fg">{c.t}</div>
              <div className="text-xs font-bold text-muted leading-relaxed">{c.d}</div>
            </button>
          ))}
          <div className="sm:col-span-3 bg-surface border border-line rounded-3xl p-4 text-xs font-bold text-muted leading-relaxed space-y-1">
            <div className="text-fg font-black text-sm flex items-center gap-1.5"><Lock className="w-4 h-4" /> إيه اللي بيظهر للناس وإيه اللي لأ؟</div>
            <p><Eye className="w-3.5 h-3.5 inline" /> بيظهر بس: الشركة والموديل واللون والمنطقة العامة والتاريخ التقريبي وحالة التحقق — وبعد مراجعة الإدارة فقط.</p>
            <p><EyeOff className="w-3.5 h-3.5 inline" /> عمره ما بيظهر: رقم IMEI أو Serial كامل، رقم تليفونك، اسمك، عنوان دقيق، أو أي مستند إثبات ملكية.</p>
            <p>خطوات الاستعادة الآمنة: قدّم طلب استعادة → الإدارة تراجع الأدلة → التواصل يتم داخل المنصة → الاستلام في مكان عام أو قسم شرطة. بلّغ الشرطة دائماً بالتوازي مع بلاغك هنا.</p>
          </div>
        </div>
      )}

      {tab === 'listings' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <div className="flex items-center gap-1.5 bg-surface border border-line rounded-xl px-3 py-2 flex-1 min-w-[180px]">
              <Search className="w-4 h-4 text-muted" />
              <input value={q} onChange={e => { setQ(e.target.value); setPage(1); }} placeholder="ابحث بالشركة أو الموديل أو كود البلاغ" className="bg-transparent outline-none text-sm font-bold text-fg w-full" />
            </div>
            <select value={brandF} onChange={e => { setBrandF(e.target.value); setPage(1); }} className="bg-surface border border-line rounded-xl px-3 py-2 text-sm font-bold text-fg">
              <option value="">كل الشركات</option>{brands.map(b => <option key={b} value={b}>{b}</option>)}
            </select>
            <select value={areaF} onChange={e => { setAreaF(e.target.value); setPage(1); }} className="bg-surface border border-line rounded-xl px-3 py-2 text-sm font-bold text-fg">
              <option value="">كل المناطق</option>{GOVERNORATES.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          {listState === 'loading' && <div className="text-center text-sm font-bold text-muted py-8">بنحمّل البلاغات…</div>}
          {listState === 'nosql' && <div className="bg-surface border border-line rounded-3xl p-6 text-center text-sm font-bold text-muted">قاعدة بيانات البلاغات لسه مش مفعّلة على السيرفر — الخدمة هتشتغل فور تشغيل ملف SQL الخاص بها من الإدارة.</div>}
          {listState === 'ready' && pageRows.length === 0 && <div className="bg-surface border border-line rounded-3xl p-6 text-center text-sm font-bold text-muted">مفيش بلاغات عامة مطابقة دلوقتي.</div>}
          <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-3.5">
            {pageRows.map(l => (
              <div key={l.report_code} className="bg-surface border border-line rounded-3xl p-4 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{l.report_code}</span>
                  {l.verification_status === 'verified'
                    ? <span className="flex items-center gap-1 text-[10px] font-black text-emerald-600"><CheckCircle2 className="w-3.5 h-3.5" /> بلاغ موثّق</span>
                    : <span className="text-[10px] font-black text-amber-600">بلاغ قيد التحقق</span>}
                </div>
                <div className="text-sm font-black text-fg">{l.brand} {l.model}{l.variant ? ' — ' + l.variant : ''}</div>
                <div className="text-[11px] font-bold text-muted">{[l.color, l.area_general, l.incident_date ? 'حوالي ' + String(l.incident_date).slice(0, 7) : ''].filter(Boolean).join(' • ')}</div>
                {l.description && <p className="text-[11px] font-bold text-muted leading-relaxed line-clamp-3">{l.description}</p>}
                <div className="flex gap-2 pt-1">
                  {feat('lost_phones_claims') && <button type="button" onClick={() => { if (requireLogin()) claimPrompt(l); }} className="px-3 py-1.5 rounded-lg bg-[#0071E3] text-white text-[11px] font-black">لقيت الجهاز / عندي معلومة</button>}
                  {feat('lost_phones_secure_contact') && <button type="button" onClick={() => { if (requireLogin()) contactPrompt(l); }} className="px-3 py-1.5 rounded-lg bg-surface border border-line text-[11px] font-black text-fg flex items-center gap-1"><PhoneCall className="w-3.5 h-3.5" /> تواصل آمن</button>}
                </div>
              </div>
            ))}
          </div>
          {pageCount > 1 && (
            <div className="flex justify-center gap-2">
              {Array.from({ length: pageCount }, (_, i) => i + 1).map(n => (
                <button key={n} type="button" onClick={() => setPage(n)} className={`w-8 h-8 rounded-lg text-xs font-black ${n === page ? 'bg-[#0071E3] text-white' : 'bg-surface border border-line text-fg'}`}>{n}</button>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'report' && <ReportForm sbReady={sbReady} rpc={rpc} currentClient={currentClient} requireLogin={requireLogin} showToast={showToast} />}
      {tab === 'check' && <ImeiCheck sbReady={sbReady} rpc={rpc} currentClient={currentClient} showToast={showToast} />}
      {tab === 'mine' && <MyItems sbReady={sbReady} rpc={rpc} currentClient={currentClient} requireLogin={requireLogin} onRequireAuth={onRequireAuth} />}
      {tab === 'shop' && <ShopMode sbReady={sbReady} rpc={rpc} currentClient={currentClient} requireLogin={requireLogin} showToast={showToast} />}
    </div>
  );

  async function claimPrompt(listing) {
    const note = window.prompt(`طلب استعادة للبلاغ ${listing.report_code}\nاكتب دليلك إن الجهاز معاك أو عندك معلومة موثوقة (مكان الشراء، الفاتورة، إلخ). البيانات دي خاصة وبتوصل للإدارة وصاحب البلاغ عبر المنصة فقط:`);
    if (note === null) return;
    try {
      const res = await rpc('lost_phone_submit_claim', { p_report_code: listing.report_code, p_claimant_client_id: currentClient.id, p_evidence_note: note, p_client_phone: currentClient.phone || '', p_client_password: currentClient.password || '' });
      showToast && showToast(res.ok ? 'تم تقديم طلب الاستعادة — الإدارة هتراجعه' : (res.message || 'تعذر تقديم الطلب'));
    } catch (e) { showToast && showToast('حصلت مشكلة في الاتصال — حاول تاني'); }
  }
  async function contactPrompt(listing) {
    const msg = window.prompt(`رسالة آمنة لصاحب البلاغ ${listing.report_code}\nالرسالة هتتراجع من الإدارة قبل ما توصل. ممنوع تبعت رقم تليفونك أو أي بيانات شخصية:`);
    if (msg === null) return;
    if (/\d{7,}/.test(msg.replace(/\s/g, ''))) { showToast && showToast('الرسالة فيها رقم — شيل الأرقام حفاظاً على أمانك'); return; }
    try {
      const res = await rpc('lost_phone_contact_request', { p_report_code: listing.report_code, p_from_client_id: currentClient.id, p_message: msg, p_client_phone: currentClient.phone || '', p_client_password: currentClient.password || '' });
      showToast && showToast(res.ok ? 'تم إرسال طلب التواصل للمراجعة' : (res.message || 'تعذر إرسال الطلب'));
    } catch (e) { showToast && showToast('حصلت مشكلة في الاتصال — حاول تاني'); }
  }
}

function Field({ label, children, hint }) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-black text-fg">{label}</span>
      {children}
      {hint && <span className="block text-[10px] font-bold text-muted">{hint}</span>}
    </label>
  );
}
const inputCls = 'w-full bg-surface border border-line rounded-xl px-3 py-2.5 text-sm font-bold text-fg outline-none focus:border-[#0071E3]';

function ReportForm({ sbReady, rpc, currentClient, requireLogin, showToast }) {
  const [f, setF] = useState({ brand: '', model: '', variant: '', color: '', description: '', marks: '', imei: '', serial: '', incident_type: 'lost', incident_date: '', area: '', evidence: '' });
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }));
  const submit = async () => {
    if (!requireLogin()) return;
    if (!sbReady) { showToast && showToast('قاعدة البيانات غير مهيأة بعد'); return; }
    if (!f.brand.trim() || !f.model.trim()) { showToast && showToast('اكتب الشركة والموديل'); return; }
    if (f.imei.replace(/\D/g, '').length !== 15) { showToast && showToast('رقم IMEI لازم يكون 15 رقم'); return; }
    setBusy(true);
    try {
      const res = await rpc('lost_phone_submit_report', {
        p_owner_client_id: currentClient.id, p_brand: f.brand, p_model: f.model, p_variant: f.variant, p_color: f.color,
        p_description: f.description, p_marks: f.marks, p_imei: f.imei, p_serial: f.serial,
        p_incident_type: f.incident_type, p_incident_date: f.incident_date || null, p_area: f.area, p_evidence_note: f.evidence, p_client_phone: currentClient.phone || '', p_client_password: currentClient.password || '',
      });
      if (res.ok) { setDone(res.report_code); logExecution({ serviceId: 'lostphones', sourceId: 'supabase_lost_phones', ok: true, extracted: 1 }); }
      else showToast && showToast(res.message || 'تعذر تسجيل البلاغ');
    } catch (e) { showToast && showToast('حصلت مشكلة في الاتصال — حاول تاني'); }
    setBusy(false);
  };
  if (done) return (
    <div className="bg-surface border border-emerald-300 rounded-3xl p-6 text-center space-y-2">
      <CheckCircle2 className="w-9 h-9 mx-auto text-emerald-600" />
      <div className="text-sm font-black text-fg">تم استلام بلاغك بنجاح</div>
      <p className="text-xs font-bold text-muted">كود البلاغ: <b className="text-fg">{done}</b> — احتفظ بيه. البلاغ دلوقتي «قيد المراجعة»، وهيظهر في القائمة العامة بس بعد ما الإدارة تتحقق من الملكية. تابع حالته من «بلاغاتي وطلباتي».</p>
    </div>
  );
  return (
    <div className="bg-surface border border-line rounded-3xl p-5 space-y-4">
      <div className="text-sm font-black text-fg">نموذج تسجيل بلاغ فقد / سرقة</div>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label="الشركة المصنعة *"><input className={inputCls} value={f.brand} onChange={e => set('brand', e.target.value)} placeholder="Samsung / Apple / Xiaomi" /></Field>
        <Field label="الموديل *"><input className={inputCls} value={f.model} onChange={e => set('model', e.target.value)} placeholder="Galaxy S24 / iPhone 15" /></Field>
        <Field label="النسخة (اختياري)"><input className={inputCls} value={f.variant} onChange={e => set('variant', e.target.value)} placeholder="256GB / Pro Max" /></Field>
        <Field label="اللون"><input className={inputCls} value={f.color} onChange={e => set('color', e.target.value)} /></Field>
        <Field label="رقم IMEI *" hint="خاص تماماً — بيتحفظ مشفّر (HMAC) وعمره ما بيظهر لأي حد. هتلاقيه على علبة الجهاز أو بطلب *#06#"><input className={inputCls} value={f.imei} onChange={e => set('imei', e.target.value.replace(/[^\d]/g, '').slice(0, 15))} placeholder="15 رقم" inputMode="numeric" /></Field>
        <Field label="Serial Number (اختياري)" hint="خاص — نفس حماية الـ IMEI"><input className={inputCls} value={f.serial} onChange={e => set('serial', e.target.value)} /></Field>
        <Field label="نوع الحادث">
          <select className={inputCls} value={f.incident_type} onChange={e => set('incident_type', e.target.value)}>
            <option value="lost">مفقود</option><option value="stolen">مسروق</option>
          </select>
        </Field>
        <Field label="التاريخ التقريبي"><input type="date" className={inputCls} value={f.incident_date} onChange={e => set('incident_date', e.target.value)} /></Field>
        <Field label="المنطقة العامة" hint="محافظة/منطقة عامة فقط — ممنوع عنوان دقيق">
          <select className={inputCls} value={f.area} onChange={e => set('area', e.target.value)}>
            <option value="">اختر المحافظة</option>{GOVERNORATES.map(g => <option key={g} value={g}>{g}</option>)}
          </select>
        </Field>
        <Field label="وصف عام (ممكن يظهر بعد التحقق)"><input className={inputCls} value={f.description} onChange={e => set('description', e.target.value)} placeholder="مثال: جراب أسود، خدش بسيط في الضهر" /></Field>
      </div>
      <Field label="علامات مميزة خاصة (لا تظهر للعامة)" hint="أسئلة تحقق: ملصق معين، نقش، كسر في مكان محدد… دي اللي الإدارة هتستخدمها للتأكد إن الجهاز بتاعك فعلاً">
        <textarea className={inputCls} rows={2} value={f.marks} onChange={e => set('marks', e.target.value)} />
      </Field>
      <Field label="إثبات الملكية (اختياري الآن — هيتطلب عند التحقق)" hint="اكتب مرجع الفاتورة أو وصف المستند. رفع الملفات بيتم بالتواصل مع الإدارة بعد المراجعة، ومستنداتك عمرها ما بتتعرض للعامة">
        <textarea className={inputCls} rows={2} value={f.evidence} onChange={e => set('evidence', e.target.value)} placeholder="مثال: فاتورة شراء من متجر كذا بتاريخ كذا" />
      </Field>
      <button type="button" disabled={busy} onClick={submit} className="px-5 py-2.5 rounded-xl bg-[#0071E3] text-white text-sm font-black disabled:opacity-50">{busy ? 'بنبعت…' : 'تسجيل البلاغ'}</button>
      <p className="text-[10px] font-bold text-muted">بتسجيل البلاغ أنت بتقر إن البيانات صحيحة. البلاغات الكاذبة أو بغرض التشهير بتترفض وبتعرض الحساب للإيقاف.</p>
    </div>
  );
}

function ImeiCheck({ sbReady, rpc, currentClient, showToast }) {
  const [imei, setImei] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const run = async () => {
    if (!sbReady) { showToast && showToast('قاعدة البيانات غير مهيأة بعد'); return; }
    if (imei.replace(/\D/g, '').length !== 15) { showToast && showToast('اكتب رقم IMEI كامل (15 رقم)'); return; }
    setBusy(true); setResult(null);
    const t0 = Date.now();
    try {
      const res = await rpc('lost_phone_check_imei', { p_imei: imei, p_client_id: currentClient?.id || null });
      setResult(res);
      logExecution({ serviceId: 'lostphones', sourceId: 'supabase_lost_phones', ok: !!res.ok, durationMs: Date.now() - t0, errorType: res.ok ? null : 'Validation Error', detail: 'imei check: ' + (res.result || '') });
    } catch (e) { setResult({ ok: false, result: 'error', message: 'تعذر الاتصال بالخدمة — حاول مرة أخرى' }); }
    setBusy(false);
    setImei('');
  };
  return (
    <div className="bg-surface border border-line rounded-3xl p-5 space-y-3">
      <div className="text-sm font-black text-fg">التحقق من موبايل قبل الشراء</div>
      <p className="text-xs font-bold text-muted leading-relaxed">اكتب رقم IMEI للجهاز اللي هتشتريه. الرقم بيتبعت للتحقق فقط ومش بيتحفظ عندنا كنص — والنتيجة مش هتعرض أي بيانات عن صاحب أي بلاغ.</p>
      <div className="flex gap-2 flex-wrap">
        <input className={inputCls + ' flex-1 min-w-[220px]'} value={imei} onChange={e => setImei(e.target.value.replace(/[^\d]/g, '').slice(0, 15))} placeholder="رقم IMEI (15 رقم)" inputMode="numeric" />
        <button type="button" disabled={busy} onClick={run} className="px-5 py-2.5 rounded-xl bg-[#0071E3] text-white text-sm font-black disabled:opacity-50">{busy ? 'بنفحص…' : 'افحص الآن'}</button>
      </div>
      {result && (
        <div className={`rounded-2xl border p-4 text-sm font-bold leading-relaxed ${result.result === 'match' ? 'border-rose-300 bg-rose-50 text-rose-800' : result.ok ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-amber-300 bg-amber-50 text-amber-800'}`}>
          {result.message || (result.ok ? 'تم الفحص' : 'تعذر الفحص')}
          {result.result === 'match' && <div className="mt-1 text-xs">نصيحة: ما تتممش الشراء، واتواصل عبر زر «تواصل آمن» في البلاغات العامة أو بلّغ أقرب قسم شرطة.</div>}
        </div>
      )}
      <p className="text-[10px] font-bold text-muted">الاستعلامات محدودة العدد لمنع إساءة الاستخدام وتعداد الأرقام.</p>
    </div>
  );
}

function MyItems({ sbReady, rpc, currentClient, requireLogin, onRequireAuth }) {
  const [reports, setReports] = useState([]);
  const [claims, setClaims] = useState([]);
  const [state, setState] = useState('idle');
  const load = async () => {
    if (!currentClient?.id || !sbReady) { setState('idle'); return; }
    setState('loading');
    try {
      const [r, c] = await Promise.all([rpc('lost_phone_my_reports', { p_owner_client_id: currentClient.id, p_client_phone: currentClient.phone || '', p_client_password: currentClient.password || '' }), rpc('lost_phone_my_claims', { p_claimant_client_id: currentClient.id, p_client_phone: currentClient.phone || '', p_client_password: currentClient.password || '' })]);
      setReports(r.reports || []); setClaims(c.claims || []); setState('ready');
    } catch { setState('error'); }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [currentClient?.id]);
  if (!currentClient?.id) return (
    <div className="bg-surface border border-line rounded-3xl p-6 text-center space-y-2">
      <p className="text-sm font-bold text-muted">لازم تسجل الدخول عشان تشوف بلاغاتك وطلباتك.</p>
      <button type="button" onClick={() => onRequireAuth && onRequireAuth('login')} className="px-4 py-2 rounded-xl bg-[#0071E3] text-white text-xs font-black">تسجيل الدخول</button>
    </div>
  );
  return (
    <div className="space-y-3">
      {state === 'loading' && <div className="text-center text-sm font-bold text-muted py-6">بنحمّل…</div>}
      {state === 'error' && <div className="text-center text-sm font-bold text-muted py-6">قاعدة البيانات غير مهيأة أو حصلت مشكلة في الاتصال.</div>}
      {state === 'ready' && reports.length === 0 && claims.length === 0 && <div className="text-center text-sm font-bold text-muted py-6">لسه معندكش بلاغات أو طلبات استعادة.</div>}
      {reports.length > 0 && <div className="text-sm font-black text-fg">بلاغاتي</div>}
      {reports.map(r => (
        <div key={r.id} className="bg-surface border border-line rounded-2xl p-3.5 flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{r.report_code}</span>
          <span className="text-sm font-black text-fg">{r.brand} {r.model}</span>
          <span className="text-[11px] font-bold text-muted">الحالة: {STATUS_LABELS[r.status] || r.status} • التحقق: {STATUS_LABELS[r.verification_status] || r.verification_status} • {r.is_public ? 'ظاهر في القائمة العامة' : 'غير ظاهر للعامة'}</span>
        </div>
      ))}
      {claims.length > 0 && <div className="text-sm font-black text-fg">طلبات الاستعادة بتاعتي</div>}
      {claims.map(c => (
        <div key={c.id} className="bg-surface border border-line rounded-2xl p-3.5 flex flex-wrap items-center gap-2">
          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{c.report_code}</span>
          <span className="text-sm font-black text-fg">{c.brand} {c.model}</span>
          <span className="text-[11px] font-bold text-muted">حالة الطلب: {STATUS_LABELS[c.status] || c.status}</span>
        </div>
      ))}
    </div>
  );
}

function ShopMode({ sbReady, rpc, currentClient, requireLogin, showToast }) {
  const [shop, setShop] = useState(undefined);
  const [f, setF] = useState({ name: '', area: '', license: '' });
  const load = async () => {
    if (!currentClient?.id || !sbReady) return;
    try { const r = await rpc('lost_phone_my_shop', { p_owner_client_id: currentClient.id, p_client_phone: currentClient.phone || '', p_client_password: currentClient.password || '' }); setShop(r.shop || null); } catch { setShop(null); }
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, [currentClient?.id]);
  const apply = async () => {
    if (!requireLogin()) return;
    if (!f.name.trim()) { showToast && showToast('اكتب اسم المحل'); return; }
    try {
      const res = await rpc('lost_phone_apply_shop', { p_owner_client_id: currentClient.id, p_shop_name: f.name, p_area: f.area, p_license_note: f.license, p_client_phone: currentClient.phone || '', p_client_password: currentClient.password || '' });
      showToast && showToast(res.ok ? 'تم استلام طلب تسجيل المحل — هيتراجع من الإدارة' : (res.message || 'تعذر التقديم'));
      load();
    } catch { showToast && showToast('حصلت مشكلة في الاتصال'); }
  };
  return (
    <div className="bg-surface border border-line rounded-3xl p-5 space-y-3">
      <div className="text-sm font-black text-fg flex items-center gap-2"><Store className="w-5 h-5 text-[#0071E3]" /> وضع المحلات</div>
      <p className="text-xs font-bold text-muted leading-relaxed">لأصحاب المحلات الموثّقة: اتحقق من أي جهاز قبل شرائه من عميل، بحدود استعلام شهرية ونتائج مختصرة (مطابقة/لا مطابقة فقط) — بدون أي بيانات عن أصحاب البلاغات. إساءة الاستخدام تؤدي لتعليق الحساب فوراً.</p>
      {shop === undefined && <div className="text-xs font-bold text-muted">بنحمّل حالة المحل…</div>}
      {shop && (
        <div className="rounded-2xl border border-line p-3.5 text-xs font-bold text-muted space-y-1">
          <div className="text-sm font-black text-fg">{shop.shop_name}</div>
          <div>الحالة: {STATUS_LABELS[shop.status] || shop.status} • الاستعلامات المستخدمة: {shop.checks_used} من {shop.checks_limit}</div>
          {shop.status === 'verified' && <div>المحل موثّق — تقدر تستخدم «التحقق من موبايل» بحدود المحل.</div>}
          {shop.status === 'pending' && <div>طلبك قيد مراجعة الإدارة (التحقق من النشاط التجاري).</div>}
        </div>
      )}
      {!shop && currentClient?.id && (
        <div className="grid sm:grid-cols-2 gap-3">
          <Field label="اسم المحل *"><input className={inputCls} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field>
          <Field label="المنطقة"><input className={inputCls} value={f.area} onChange={e => setF({ ...f, area: e.target.value })} /></Field>
          <div className="sm:col-span-2"><Field label="بيانات التحقق من النشاط (سجل تجاري / بطاقة ضريبية — مرجع فقط)"><input className={inputCls} value={f.license} onChange={e => setF({ ...f, license: e.target.value })} /></Field></div>
          <button type="button" onClick={apply} className="px-5 py-2.5 rounded-xl bg-[#0071E3] text-white text-sm font-black w-fit">تقديم طلب تسجيل محل</button>
        </div>
      )}
      {!currentClient?.id && <button type="button" onClick={() => requireLogin()} className="px-4 py-2 rounded-xl bg-[#0071E3] text-white text-xs font-black">سجل الدخول للتقديم</button>}
    </div>
  );
}

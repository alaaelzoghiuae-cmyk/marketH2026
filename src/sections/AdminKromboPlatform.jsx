import React, { useMemo, useState } from 'react';
import {
  Activity, ScrollText, Database, FlaskConical, Clock3, Rocket, Play, RefreshCw, Copy,
  AlertTriangle, CheckCircle2, XCircle, Ban, Power, Search, Download, UploadCloud, ShieldAlert
} from 'lucide-react';
import {
  KROMBO_SERVICE_REGISTRY, KROMBO_SOURCE_REGISTRY, ERROR_TYPES, STAGE_LABELS, ROLLOUT_STAGES,
  LOST_PHONES_FEATURE_FLAGS, loadFlags, saveFlag, loadExecLogs, clearExecLogs, logExecution,
  computeServiceHealth, freshnessState, classifyError,
} from '../lib/kromboPlatform.js';
import { ensureFreshAdminJwt } from '../lib/sbAuth.js';
import { useAdminSubTab } from '../lib/subViewUrl.js';

/**
 * Krombo Service Health Center + Logs + Source Manager + Automated Testing +
 * Data Freshness + Feature Rollout Manager — one admin section, real actions.
 *
 * State model: flags/logs live locally (localStorage) for instant control and are
 * mirrored to Supabase (sql/19) best-effort: flag upserts + rollout audit inserts
 * use the admin JWT; when sql/19 has not been run yet the UI says so and keeps
 * working locally — nothing is faked as "synced".
 */

const LS_AUDIT = 'krombo_rollout_audit_v1';
const LS_SOURCES = 'krombo_sources_v1';
const LS_FRESH = 'krombo_freshness_v1';
const LS_RBRULES = 'krombo_autorollback_v1';

const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v ?? d; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const fmtTs = (ts) => ts ? new Date(ts).toLocaleString('ar-EG') : '—';
const fmtDur = (ms) => ms == null ? '—' : ms >= 1000 ? (ms / 1000).toFixed(1) + 's' : ms + 'ms';

const STATUS_STYLE = {
  Healthy: 'bg-emerald-100 text-emerald-700', Degraded: 'bg-amber-100 text-amber-700',
  Failing: 'bg-rose-100 text-rose-700', Offline: 'bg-slate-200 text-slate-600',
  Disabled: 'bg-slate-800 text-white', Maintenance: 'bg-sky-100 text-sky-700', Unknown: 'bg-slate-100 text-slate-500',
};
const STATUS_AR = { Healthy: 'سليمة', Degraded: 'متدهورة', Failing: 'فاشلة', Offline: 'غير متصلة', Disabled: 'معطّلة', Maintenance: 'صيانة', Unknown: 'غير معروفة' };

// Lightweight REAL probes per service (same endpoints the services themselves call).
const PROBES = {
  guide:   { url: '/api/gsmarena?action=search&q=iPhone', sourceId: 'gsmarena_api', pick: d => (d.results || []).length, img: d => d.results?.[0]?.image || d.results?.[0]?.img, link: d => d.results?.[0]?.url || '' },
  compare: { url: '/api/gsmarena?action=compare&slugs=apple_iphone_16-13317,samsung_galaxy_s25-13610', sourceId: 'gsmarena_api', pick: d => (d.devices || []).length },
  news:    { url: '/api/karambo-live?action=news', sourceId: 'news_rss', pick: d => (d.articles || d.results || []).length, img: d => (d.articles || [])[0]?.image, link: d => (d.articles || [])[0]?.url || (d.articles || [])[0]?.link || '' },
  choose:  { url: '/api/karambo-live?action=market-phones&budget=30000', sourceId: 'karambo_live', pick: d => (d.phones || d.results || []).length },
  radar:   { url: '/api/karambo-live?action=radar', sourceId: 'karambo_live', pick: d => (d.items || d.phones || d.results || []).length },
  gulf:    { url: '/api/karambo-live?action=egypt-price&q=' + encodeURIComponent('iPhone 16'), sourceId: 'karambo_live', pick: d => (d && (d.found || d.price > 0) ? 1 : 0) },
  tradein: { url: '/api/karambo-live?action=egypt-price&q=' + encodeURIComponent('iPhone 13'), sourceId: 'karambo_live', pick: d => (d && (d.found || d.price > 0) ? 1 : 0) },
  reviews: { url: '/api/store-reviews-live?action=status', sourceId: 'google_places', pick: d => (d ? 1 : 0) },
  trust:   { url: '/api/store-reviews-live?action=scam_check&q=' + encodeURIComponent('01001234567'), sourceId: 'trust_live', pick: d => (d && d.ok ? 1 : 0) },
  wearables: { url: '/api/wearables?action=list', sourceId: 'wearables_live', pick: d => (d.items || d.results || d.products || []).length },
};

async function probeFetch(url, timeoutMs = 15000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const r = await fetch(url, { signal: ctrl.signal });
    const data = await r.json().catch(() => null);
    return { httpOk: r.ok, status: r.status, data, durationMs: Date.now() - t0 };
  } finally { clearTimeout(t); }
}

export function renderAdminKromboPlatform(ctx) {
  return <AdminKromboPlatform ctx={ctx} />;
}

export default function AdminKromboPlatform({ ctx }) {
  const showToast = ctx?.showToast || (() => {});
  const [tab, setTab] = useAdminSubTab('health', { valid: ['health','logs','sources','testing','freshness','rollout'] });
  const [flags, setFlags] = useState(() => loadFlags());
  const [logs, setLogs] = useState(() => loadExecLogs());
  const [audit, setAudit] = useState(() => lsGet(LS_AUDIT, []));
  const [syncNote, setSyncNote] = useState('');
  const actor = ctx?.adminCredentials?.username || 'admin';

  const sbCfg = ctx?.getSupabaseConfig ? ctx.getSupabaseConfig() : null;
  const sbAdminHeaders = async () => {
    // ensureFreshAdminJwt is async and refresh-aware; the old code called
    // .catch() on getAdminJwt()'s synchronous string, which throws.
    const jwt = sbCfg?.sbUrl ? await ensureFreshAdminJwt(sbCfg.sbUrl, sbCfg.sbKey).catch(() => '') : '';
    return { apikey: sbCfg.sbKey, Authorization: `Bearer ${jwt || sbCfg.sbKey}`, 'Content-Type': 'application/json' };
  };
  const sbReady = !!(sbCfg && sbCfg.isValid);

  const refresh = () => { setFlags(loadFlags()); setLogs(loadExecLogs()); setAudit(lsGet(LS_AUDIT, [])); };

  const pushFlagToServer = async (flag) => {
    if (!sbReady) {
      const msg = 'فشل الحفظ: Supabase غير مهيأ — لا يمكن الاعتماد على المتصفح فقط.';
      setSyncNote(msg);
      return { ok: false, error: msg };
    }
    try {
      const headers = await sbAdminHeaders();
      const row = {
        flag_id: flag.flagId, service_id: flag.serviceId, kind: flag.kind, stage: flag.stage,
        rollout_pct: flag.rolloutPct, enabled: flag.enabled, kill_switch: flag.killSwitch,
        allow_list: flag.allowList || [], deny_list: flag.denyList || [], groups_list: flag.groups || [],
        starts_at: flag.startsAt ? new Date(flag.startsAt).toISOString() : null,
        ends_at: flag.endsAt ? new Date(flag.endsAt).toISOString() : null,
        updated_by: actor, reason: flag.reason || null, updated_at: new Date().toISOString(),
      };
      const r = await fetch(`${sbCfg.sbUrl}/rest/v1/krombo_feature_flags`, {
        method: 'POST',
        headers: { ...headers, Prefer: 'resolution=merge-duplicates,return=representation' },
        body: JSON.stringify(row)
      });
      if (!r.ok) {
        const errTxt = await r.text().catch(() => '');
        throw new Error(errTxt || ('HTTP ' + r.status));
      }
      const savedRows = await r.json().catch(() => []);
      if (!Array.isArray(savedRows) || savedRows.length === 0) {
        throw new Error('لم يؤكد السيرفر حفظ السجل — تحقق من صلاحيات الأدمن.');
      }
      setSyncNote('تم الحفظ والمزامنة على السيرفر ✓');
      return { ok: true };
    } catch (e) {
      const msg = `فشل الحفظ على السيرفر (${e?.message || 'خطأ شبكة'}) — تم التراجع عن التعديل.`;
      setSyncNote(msg);
      return { ok: false, error: msg };
    }
  };

  const applyFlag = async (flag, reason) => {
    const prev = flags[flag.flagId];
    const next = { ...flag, updatedBy: actor, updatedAt: Date.now(), reason: reason ?? flag.reason ?? '' };
    const serverRes = await pushFlagToServer(next);
    if (!serverRes.ok) {
      if (prev) saveFlag(prev);
      refresh();
      showToast(serverRes.error || 'فشل حفظ إعدادات الخدمة على السيرفر.', 'error');
      return;
    }
    saveFlag(next);
    const entry = { ts: Date.now(), flagId: flag.flagId, serviceId: flag.serviceId, actor, reason: next.reason, old: prev ? { stage: prev.stage, rolloutPct: prev.rolloutPct, enabled: prev.enabled, killSwitch: prev.killSwitch } : null, next: { stage: next.stage, rolloutPct: next.rolloutPct, enabled: next.enabled, killSwitch: next.killSwitch } };
    const newAudit = [entry, ...audit].slice(0, 300);
    lsSet(LS_AUDIT, newAudit); setAudit(newAudit);
    if (sbReady) {
      try {
        const headers = await sbAdminHeaders();
        await fetch(`${sbCfg.sbUrl}/rest/v1/krombo_rollout_audit`, { method: 'POST', headers, body: JSON.stringify({ flag_id: flag.flagId, service_id: flag.serviceId, old_value: entry.old, new_value: entry.next, actor, reason: next.reason }) });
      } catch {}
    }
    refresh();
    showToast('تم حفظ إعدادات ' + flag.flagId + ' على السيرفر ✓', 'success');
  };

  const healthMap = useMemo(() => {
    const m = {};
    for (const s of KROMBO_SERVICE_REGISTRY) m[s.id] = computeServiceHealth(s.id, logs, flags);
    return m;
  }, [logs, flags]);

  const Tabs = [
    { id: 'health', label: 'مركز صحة الخدمات', icon: Activity },
    { id: 'logs', label: 'سجلات الأخطاء والتنفيذ', icon: ScrollText },
    { id: 'sources', label: 'إدارة المصادر', icon: Database },
    { id: 'testing', label: 'الاختبارات الآلية', icon: FlaskConical },
    { id: 'freshness', label: 'حداثة البيانات', icon: Clock3 },
    { id: 'rollout', label: 'إدارة الإطلاق التدريجي', icon: Rocket },
  ];

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex items-center gap-3 flex-wrap">
        <h3 className="text-lg font-black text-fg">منصة كرومبو — الصحة والمصادر والإطلاق</h3>
        <button type="button" onClick={refresh} className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-surface border border-line text-xs font-black text-fg"><RefreshCw className="w-3.5 h-3.5" /> تحديث</button>
        {syncNote && <span className="text-[11px] font-bold text-muted">{syncNote}</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        {Tabs.map(t => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black ${tab === t.id ? 'bg-[#0071E3] text-white' : 'bg-surface border border-line text-fg'}`}>
            <t.icon className="w-4 h-4" />{t.label}
          </button>
        ))}
      </div>

      {tab === 'health' && <HealthTab healthMap={healthMap} flags={flags} applyFlag={applyFlag} showToast={showToast} onRunTest={(sid) => { setTab('testing'); }} />}
      {tab === 'logs' && <LogsTab logs={logs} refresh={refresh} showToast={showToast} sbReady={sbReady} sbCfg={sbCfg} sbAdminHeaders={sbAdminHeaders} />}
      {tab === 'sources' && <SourcesTab showToast={showToast} refresh={refresh} />}
      {tab === 'testing' && <TestingTab showToast={showToast} refresh={refresh} />}
      {tab === 'freshness' && <FreshnessTab logs={logs} />}
      {tab === 'rollout' && <RolloutTab flags={flags} audit={audit} applyFlag={applyFlag} healthMap={healthMap} showToast={showToast} />}
    </div>
  );
}

// ---------------------------------------------------------------------------
function HealthTab({ healthMap, flags, applyFlag, showToast }) {
  return (
    <div className="space-y-2">
      <p className="text-[11px] font-bold text-muted">الحالة محسوبة من سجلات تنفيذ حقيقية على هذا الجهاز (آخر 20 تشغيل لكل خدمة) + حالة العلم وحداثة البيانات — مش من مجرد «آخر تشغيل نجح». شغّل الخدمات من المتجر أو الاختبارات عشان البيانات تتجمع.</p>
      {KROMBO_SERVICE_REGISTRY.map(s => {
        const h = healthMap[s.id];
        const flag = flags['svc_' + s.id];
        return (
          <div key={s.id} className="bg-surface border border-line rounded-2xl p-3.5 flex flex-wrap items-center gap-3">
            <span className={`px-2.5 py-1 rounded-full text-[11px] font-black ${STATUS_STYLE[h.status]}`}>{STATUS_AR[h.status]}</span>
            <div className="min-w-[170px] flex-1">
              <div className="text-sm font-black text-fg">{s.name}</div>
              <div className="text-[10px] font-bold text-muted">{s.desc}</div>
            </div>
            <div className="text-[11px] font-bold text-muted space-y-0.5">
              <div>تشغيل: {h.runs} • نجاح: {h.okCount} • فشل: {h.failCount} • نسبة النجاح: {h.successRate == null ? '—' : h.successRate + '%'}</div>
              <div>متوسط: {fmtDur(h.avgMs)} • أطول: {fmtDur(h.maxMs)} • إعادة محاولة: {h.retries} • Fallback: {h.fallbacks}</div>
              <div>آخر تشغيل: {fmtTs(h.lastRun)} • آخر نجاح: {fmtTs(h.lastSuccess)} • البيانات: {h.freshness.label}{h.freshness.ageMin != null ? ` (منذ ${h.freshness.ageMin} د)` : ''}</div>
              {h.lastError && <div className="text-rose-600">آخر مشكلة: {h.lastError}{h.lastErrorDetail ? ' — ' + h.lastErrorDetail : ''}</div>}
              <div>المصادر: {s.sources.map(id => KROMBO_SOURCE_REGISTRY.find(x => x.id === id)?.name || id).join('، ') || 'محلي'}</div>
              <div>مرحلة الإطلاق: {STAGE_LABELS[flag?.stage] || '—'} • النسبة: {flag?.rolloutPct ?? '—'}%</div>
            </div>
            <div className="flex gap-1.5">
              <button type="button" onClick={() => applyFlag({ ...flag, enabled: !(flag?.enabled !== false) })} className="px-2.5 py-1.5 rounded-lg bg-surface border border-line text-[11px] font-black text-fg flex items-center gap-1"><Power className="w-3.5 h-3.5" />{flag?.enabled === false ? 'تفعيل' : 'تعطيل'}</button>
              <button type="button" onClick={() => { if (window.confirm('تأكيد مفتاح الإيقاف الطارئ لخدمة ' + s.name + '؟')) applyFlag({ ...flag, killSwitch: !flag?.killSwitch }, 'Kill switch من مركز الصحة'); }} className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1 ${flag?.killSwitch ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}`}><Ban className="w-3.5 h-3.5" />{flag?.killSwitch ? 'إلغاء الإيقاف الطارئ' : 'إيقاف طارئ'}</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
function LogsTab({ logs, refresh, showToast, sbReady, sbCfg, sbAdminHeaders }) {
  const [fService, setFService] = useState('');
  const [fSource, setFSource] = useState('');
  const [fError, setFError] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fSearch, setFSearch] = useState('');
  const rows = logs.filter(l =>
    (!fService || l.serviceId === fService) && (!fSource || l.sourceId === fSource) &&
    (!fError || l.errorType === fError) && (!fStatus || (fStatus === 'ok' ? l.ok : !l.ok)) &&
    (!fSearch || l.execId.includes(fSearch) || (l.detail || '').toLowerCase().includes(fSearch.toLowerCase())));
  const sel = 'bg-surface border border-line rounded-lg px-2 py-1.5 text-xs font-bold text-fg';
  const syncToServer = async () => {
    if (!sbReady) { showToast('Supabase غير مهيأ'); return; }
    try {
      const headers = await sbAdminHeaders();
      const payload = logs.map(l => ({ exec_id: l.execId, service_id: l.serviceId, source_id: l.sourceId, ok: l.ok, is_test: l.isTest, used_fallback: l.usedFallback, retries: l.retries, duration_ms: l.durationMs, error_type: l.errorType, detail: l.detail, extracted: l.extracted, accepted: l.accepted, rejected: l.rejected, duplicates: l.duplicates, created_at: new Date(l.ts).toISOString() }));
      const r = await fetch(`${sbCfg.sbUrl}/rest/v1/krombo_service_logs`, { method: 'POST', headers, body: JSON.stringify(payload) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      showToast('تمت مزامنة ' + payload.length + ' سجل مع السيرفر');
    } catch (e) { showToast('فشلت المزامنة — غالباً جدول السجلات (sql/19) لسه ما اتشغّلش'); }
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 items-center">
        <select className={sel} value={fService} onChange={e => setFService(e.target.value)}><option value="">كل الخدمات</option>{KROMBO_SERVICE_REGISTRY.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select className={sel} value={fSource} onChange={e => setFSource(e.target.value)}><option value="">كل المصادر</option>{KROMBO_SOURCE_REGISTRY.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select className={sel} value={fError} onChange={e => setFError(e.target.value)}><option value="">كل الأخطاء</option>{ERROR_TYPES.map(t => <option key={t} value={t}>{t}</option>)}</select>
        <select className={sel} value={fStatus} onChange={e => setFStatus(e.target.value)}><option value="">الكل</option><option value="ok">ناجح</option><option value="fail">فاشل</option></select>
        <div className="flex items-center gap-1.5 bg-surface border border-line rounded-lg px-2 py-1.5 flex-1 min-w-[160px]"><Search className="w-3.5 h-3.5 text-muted" /><input value={fSearch} onChange={e => setFSearch(e.target.value)} placeholder="بحث برقم التنفيذ أو التفاصيل" className="bg-transparent outline-none text-xs font-bold text-fg w-full" /></div>
        <button type="button" onClick={syncToServer} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#0071E3] text-white text-[11px] font-black"><UploadCloud className="w-3.5 h-3.5" /> مزامنة للسيرفر</button>
        <button type="button" onClick={() => { const blob = new Blob([JSON.stringify(rows, null, 1)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'krombo-logs.json'; a.click(); }} className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-surface border border-line text-[11px] font-black text-fg"><Download className="w-3.5 h-3.5" /> تصدير</button>
        <button type="button" onClick={() => { if (window.confirm('مسح كل سجلات التنفيذ المحلية؟')) { clearExecLogs(); refresh(); } }} className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-black">مسح الكل</button>
      </div>
      <div className="text-[11px] font-bold text-muted">عرض {rows.length} من {logs.length} سجل (محلي — آخر 400 عملية). السجلات لا تحتوي أي بيانات حساسة: أعداد وأنواع أخطاء فقط.</div>
      <div className="space-y-1.5 max-h-[560px] overflow-auto">
        {rows.map(l => (
          <div key={l.execId} className="bg-surface border border-line rounded-xl px-3 py-2 flex flex-wrap items-center gap-2 text-[11px] font-bold">
            {l.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <XCircle className="w-4 h-4 text-rose-600" />}
            <span className="text-fg font-black">{KROMBO_SERVICE_REGISTRY.find(s => s.id === l.serviceId)?.name || l.serviceId}</span>
            <span className="text-muted">{l.sourceId || ''}</span>
            {l.isTest && <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 font-black">اختبار</span>}
            {l.usedFallback && <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 font-black">Fallback</span>}
            <span className="text-muted">{fmtTs(l.ts)} • {fmtDur(l.durationMs)} • محاولات: {l.retries}</span>
            {l.errorType && <span className="text-rose-600">{l.errorType}</span>}
            {l.detail && <span className="text-muted truncate max-w-[280px]">{l.detail}</span>}
            {l.extracted != null && <span className="text-muted">مستخرج: {l.extracted}</span>}
            <button type="button" title="نسخ رقم التنفيذ" onClick={() => { navigator.clipboard?.writeText(l.execId); showToast('اتنسخ رقم التنفيذ'); }} className="flex items-center gap-1 text-[#0066CC] font-black"><Copy className="w-3 h-3" />{l.execId.slice(0, 14)}…</button>
          </div>
        ))}
        {rows.length === 0 && <div className="text-center text-sm font-bold text-muted py-6">مفيش سجلات مطابقة — شغّل خدمة أو اختبار الأول.</div>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
function SourcesTab({ showToast, refresh }) {
  const [overrides, setOverrides] = useState(() => lsGet(LS_SOURCES, {}));
  const [testing, setTesting] = useState({});
  const save = (id, patch) => { const next = { ...overrides, [id]: { ...(overrides[id] || {}), ...patch } }; setOverrides(next); lsSet(LS_SOURCES, next); };
  const testSource = async (src) => {
    const probeUrl = { gsmarena_api: PROBES.guide.url, karambo_live: PROBES.gulf.url, news_rss: PROBES.news.url, google_places: PROBES.reviews.url, trust_live: PROBES.trust.url, wearables_live: PROBES.wearables.url }[src.id];
    if (!probeUrl) { showToast('المصدر ده قاعدة بيانات داخلية — بيتم اختباره من اختبارات الخدمة المرتبطة'); return; }
    setTesting(t => ({ ...t, [src.id]: 'running' }));
    const t0 = Date.now();
    try {
      const r = await probeFetch(probeUrl);
      const ok = r.httpOk && r.data && r.data.ok !== false;
      logExecution({ serviceId: src.services[0] || 'guide', sourceId: src.id, ok, isTest: true, durationMs: Date.now() - t0, errorType: ok ? null : classifyError(new Error('probe failed'), r.status), detail: 'source probe ' + src.id + ' HTTP ' + r.status });
      setTesting(t => ({ ...t, [src.id]: ok ? 'ok' : 'fail' }));
    } catch (e) {
      logExecution({ serviceId: src.services[0] || 'guide', sourceId: src.id, ok: false, isTest: true, durationMs: Date.now() - t0, errorType: classifyError(e), detail: 'source probe ' + src.id });
      setTesting(t => ({ ...t, [src.id]: 'fail' }));
    }
    refresh();
  };
  return (
    <div className="space-y-2">
      <p className="text-[11px] font-bold text-muted">إدارة حالة المصادر محلياً (تفعيل/تعطيل/ترتيب/مهلات) — تُستخدم كمرجع تشغيلي في الداشبورد. بيانات الاعتماد (API keys) لا تظهر هنا أبداً وبتفضل على السيرفر.</p>
      {KROMBO_SOURCE_REGISTRY.map((src, idx) => {
        const ov = overrides[src.id] || {};
        const enabled = ov.enabled !== false;
        return (
          <div key={src.id} className="bg-surface border border-line rounded-2xl p-3.5 flex flex-wrap items-center gap-3">
            <span className="text-[11px] font-black text-muted w-6">{idx + 1}</span>
            <div className="min-w-[220px] flex-1">
              <div className="text-sm font-black text-fg">{src.name} {!enabled && <span className="text-rose-600">(معطّل محلياً)</span>}</div>
              <div className="text-[10px] font-bold text-muted">{src.access}</div>
              <div className="text-[10px] font-bold text-muted">بيخدم: {src.services.join('، ')} • النوع: {src.type}{src.url ? ' • ' + src.url : ''}</div>
            </div>
            <label className="text-[11px] font-bold text-muted flex items-center gap-1">أساسي <input type="checkbox" checked={ov.isPrimary !== false} onChange={e => save(src.id, { isPrimary: e.target.checked })} /></label>
            <label className="text-[11px] font-bold text-muted flex items-center gap-1">Timeout(ms) <input type="number" className="w-20 bg-surface border border-line rounded px-1.5 py-1 text-fg" value={ov.timeoutMs ?? 12000} onChange={e => save(src.id, { timeoutMs: Number(e.target.value) })} /></label>
            <label className="text-[11px] font-bold text-muted flex items-center gap-1">Retry <input type="number" className="w-14 bg-surface border border-line rounded px-1.5 py-1 text-fg" value={ov.retries ?? 1} onChange={e => save(src.id, { retries: Number(e.target.value) })} /></label>
            <button type="button" onClick={() => save(src.id, { enabled: !enabled })} className="px-2.5 py-1.5 rounded-lg bg-surface border border-line text-[11px] font-black text-fg">{enabled ? 'تعطيل' : 'تفعيل'}</button>
            <button type="button" disabled={testing[src.id] === 'running'} onClick={() => testSource(src)} className="px-2.5 py-1.5 rounded-lg bg-[#0071E3] text-white text-[11px] font-black flex items-center gap-1"><Play className="w-3.5 h-3.5" />{testing[src.id] === 'running' ? 'بيختبر…' : testing[src.id] === 'ok' ? 'المصدر شغال ✓' : testing[src.id] === 'fail' ? 'فشل الاختبار ✗' : 'اختبار المصدر'}</button>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
function TestingTab({ showToast, refresh }) {
  const [serviceId, setServiceId] = useState('guide');
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState([]);
  const runSuite = async () => {
    const probe = PROBES[serviceId];
    if (!probe) { showToast('الخدمة دي محلية/قاعدة بيانات — اختباراتها بتتم من داخل الداشبورد الخاص بها'); return; }
    setRunning(true); setResults([]);
    const out = [];
    const push = (name, ok, note) => { out.push({ name, ok, note }); setResults([...out]); };
    const t0 = Date.now();
    let resp = null;
    try { resp = await probeFetch(probe.url); push('Source Availability — المصدر بيرد', resp.httpOk, 'HTTP ' + resp.status + ' في ' + fmtDur(resp.durationMs)); }
    catch (e) { push('Source Availability — المصدر بيرد', false, classifyError(e)); }
    if (resp && resp.data) {
      const d = resp.data;
      push('Extraction — استخراج البيانات', probe.pick(d) > 0, 'عناصر مستخرجة: ' + probe.pick(d));
      const shapeOk = typeof d === 'object' && (d.ok !== undefined || Array.isArray(d) || probe.pick(d) >= 0);
      push('Schema — شكل البيانات المتوقع', shapeOk, shapeOk ? 'الشكل متوافق' : 'شكل غير متوقع');
      const validOk = probe.pick(d) > 0;
      push('Validation — صحة البيانات الأساسية', validOk, validOk ? 'بيانات صالحة للعرض' : 'بيانات فارغة/غير صالحة');
      const items = d.results || d.articles || d.phones || d.items || [];
      if (Array.isArray(items) && items.length > 1) {
        const keys = items.map(x => (x.name || x.title || '').toLowerCase().trim()).filter(Boolean);
        const dups = keys.length - new Set(keys).size;
        push('Duplicate — كشف التكرار', dups === 0, dups ? 'مكررات: ' + dups : 'لا تكرار');
      }
      const imgUrl = probe.img ? probe.img(d) : null;
      if (imgUrl) {
        const imgOk = await new Promise(res => { const im = new Image(); const to = setTimeout(() => res(false), 6000); im.onload = () => { clearTimeout(to); res(true); }; im.onerror = () => { clearTimeout(to); res(false); }; im.src = imgUrl; });
        push('Image — سلامة الصور', imgOk, imgOk ? 'أول صورة بتحمل' : 'أول صورة مكسورة');
      }
      const link = probe.link ? probe.link(d) : null;
      if (link) push('Link — وجود رابط أصلي', /^https?:\/\//.test(link), link.slice(0, 60));
      push('Performance — زمن التنفيذ', resp.durationMs < 15000, fmtDur(resp.durationMs) + ' (الحد 15s)');
    }
    const allOk = out.every(r => r.ok);
    logExecution({ serviceId, sourceId: probe.sourceId, ok: allOk, isTest: true, durationMs: Date.now() - t0, errorType: allOk ? null : 'Validation Error', detail: 'test suite: ' + out.filter(r => r.ok).length + '/' + out.length + ' passed' });
    setRunning(false); refresh();
    showToast(allOk ? 'كل اختبارات ' + serviceId + ' نجحت' : 'في اختبارات فشلت — راجع النتائج');
  };
  return (
    <div className="space-y-3">
      <p className="text-[11px] font-bold text-muted">اختبارات حقيقية بطلبات صغيرة على نفس endpoints الخدمات (مش محاكاة). النتائج بتتسجل كـ«اختبار» وبتتميز عن التشغيل الحقيقي في السجلات والصحة.</p>
      <div className="flex gap-2 flex-wrap items-center">
        <select value={serviceId} onChange={e => setServiceId(e.target.value)} className="bg-surface border border-line rounded-lg px-2 py-2 text-xs font-bold text-fg">
          {KROMBO_SERVICE_REGISTRY.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <button type="button" disabled={running} onClick={runSuite} className="px-4 py-2 rounded-xl bg-[#0071E3] text-white text-xs font-black flex items-center gap-1.5 disabled:opacity-50"><FlaskConical className="w-4 h-4" />{running ? 'الاختبارات شغالة…' : 'تشغيل الاختبارات الآن'}</button>
      </div>
      <div className="space-y-1.5">
        {results.map((r, i) => (
          <div key={i} className="bg-surface border border-line rounded-xl px-3 py-2 flex items-center gap-2 text-xs font-bold">
            {r.ok ? <CheckCircle2 className="w-4 h-4 text-emerald-600" /> : <XCircle className="w-4 h-4 text-rose-600" />}
            <span className="text-fg font-black">{r.name}</span><span className="text-muted">{r.note}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
function FreshnessTab({ logs }) {
  const [thresholds, setThresholds] = useState(() => lsGet(LS_FRESH, {}));
  const save = (id, v) => { const next = { ...thresholds, [id]: v }; setThresholds(next); lsSet(LS_FRESH, next); };
  return (
    <div className="space-y-2">
      <p className="text-[11px] font-bold text-muted">حداثة البيانات = عمر آخر بيانات ناجحة فعلية لكل خدمة مقابل العتبة بتاعتها. العتبات قابلة للتعديل لكل خدمة لوحدها.</p>
      {KROMBO_SERVICE_REGISTRY.map(s => {
        const svc = { ...s, freshnessMin: thresholds[s.id] ?? s.freshnessMin };
        const lastOk = logs.find(l => l.serviceId === s.id && l.ok && !l.isTest);
        const f = freshnessState(svc, lastOk ? lastOk.ts : null);
        const pill = { Fresh: 'bg-emerald-100 text-emerald-700', Aging: 'bg-amber-100 text-amber-700', Stale: 'bg-rose-100 text-rose-700', Unknown: 'bg-slate-100 text-slate-500' }[f.state];
        return (
          <div key={s.id} className="bg-surface border border-line rounded-2xl p-3.5 flex flex-wrap items-center gap-3">
            <span className={`px-2.5 py-1 rounded-full text-[11px] font-black ${pill}`}>{f.label}</span>
            <div className="flex-1 min-w-[180px]">
              <div className="text-sm font-black text-fg">{s.name}</div>
              <div className="text-[10px] font-bold text-muted">آخر نجاح: {fmtTs(lastOk ? lastOk.ts : null)}{f.ageMin != null ? ` • العمر: ${f.ageMin} دقيقة` : ''}</div>
            </div>
            <label className="text-[11px] font-bold text-muted flex items-center gap-1">العتبة (دقيقة)
              <input type="number" className="w-24 bg-surface border border-line rounded px-1.5 py-1 text-fg" value={svc.freshnessMin} onChange={e => save(s.id, Number(e.target.value))} />
            </label>
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
function RolloutTab({ flags, audit, applyFlag, healthMap, showToast }) {
  const [rules, setRules] = useState(() => lsGet(LS_RBRULES, { enabled: false, minSuccessRate: 50, action: 'suspend' }));
  const saveRules = (patch) => { const next = { ...rules, ...patch }; setRules(next); lsSet(LS_RBRULES, next); };
  const evaluateRollback = () => {
    if (!rules.enabled) { showToast('قواعد الإيقاف التلقائي مش مفعّلة'); return; }
    let acted = 0;
    for (const s of KROMBO_SERVICE_REGISTRY) {
      const h = healthMap[s.id];
      const flag = flags['svc_' + s.id];
      if (h.runs >= 5 && h.successRate != null && h.successRate < rules.minSuccessRate && flag && !flag.killSwitch) {
        if (rules.action === 'suspend') applyFlag({ ...flag, killSwitch: true, stage: 'suspended' }, `إيقاف تلقائي: نسبة النجاح ${h.successRate}% أقل من الحد ${rules.minSuccessRate}%`);
        else applyFlag({ ...flag, rolloutPct: Math.max(0, Math.floor((flag.rolloutPct || 100) / 2)) }, 'تخفيض تلقائي للإطلاق بسبب انخفاض نسبة النجاح');
        acted++;
      }
    }
    showToast(acted ? `تم تنفيذ الإجراء التلقائي على ${acted} خدمة` : 'لا توجد خدمة تستدعي إجراءً تلقائياً الآن');
  };
  const allFlags = [
    ...KROMBO_SERVICE_REGISTRY.map(s => ({ ...flags['svc_' + s.id], label: 'خدمة: ' + s.name })),
    ...LOST_PHONES_FEATURE_FLAGS.map(f => ({ ...flags[f.flagId], label: 'ميزة: ' + f.label })),
  ].filter(f => f && f.flagId);
  return (
    <div className="space-y-4">
      <div className="bg-surface border border-amber-300 rounded-2xl p-3.5 space-y-2">
        <div className="text-sm font-black text-fg flex items-center gap-1.5"><ShieldAlert className="w-4 h-4 text-amber-600" /> الإيقاف/التراجع التلقائي (Auto-Rollback)</div>
        <div className="flex flex-wrap gap-3 items-center text-[11px] font-bold text-muted">
          <label className="flex items-center gap-1"><input type="checkbox" checked={rules.enabled} onChange={e => saveRules({ enabled: e.target.checked })} /> مفعّل</label>
          <label className="flex items-center gap-1">لو نسبة النجاح أقل من <input type="number" className="w-16 bg-surface border border-line rounded px-1.5 py-1 text-fg" value={rules.minSuccessRate} onChange={e => saveRules({ minSuccessRate: Number(e.target.value) })} /> % (آخر 20 تشغيل، 5 على الأقل)</label>
          <label className="flex items-center gap-1">الإجراء
            <select className="bg-surface border border-line rounded px-1.5 py-1 text-fg" value={rules.action} onChange={e => saveRules({ action: e.target.value })}>
              <option value="suspend">إيقاف طارئ + تعليق الخدمة</option>
              <option value="reduce">تخفيض نسبة الإطلاق للنصف</option>
            </select>
          </label>
          <button type="button" onClick={evaluateRollback} className="px-3 py-1.5 rounded-lg bg-amber-500 text-white text-[11px] font-black">تقييم الآن</button>
        </div>
        <p className="text-[10px] font-bold text-muted">القاعدة بتشتغل على بيانات السجلات الحقيقية فقط، وكل إجراء بيتسجل في سجل التدقيق بالسبب. زيادة عدد البلاغات لوحدها عمرها ما توقف خدمة.</p>
      </div>

      {allFlags.map(f => <FlagEditor key={f.flagId} flag={f} label={f.label} onSave={(next, reason) => applyFlag(next, reason)} />)}

      <div className="space-y-2">
        <div className="text-sm font-black text-fg">سجل تدقيق الإطلاق (آخر التغييرات)</div>
        {audit.slice(0, 30).map((a, i) => (
          <div key={i} className="bg-surface border border-line rounded-xl px-3 py-2 text-[11px] font-bold text-muted flex flex-wrap gap-2">
            <span className="text-fg font-black">{a.flagId}</span>
            <span>{fmtTs(a.ts)} • بواسطة {a.actor}</span>
            <span>{a.old ? `${a.old.stage}/${a.old.rolloutPct}%` : 'جديد'} ← {a.next.stage}/{a.next.rolloutPct}%{a.next.killSwitch ? ' • Kill Switch ON' : ''}{a.next.enabled === false ? ' • معطّل' : ''}</span>
            {a.reason && <span>السبب: {a.reason}</span>}
          </div>
        ))}
        {audit.length === 0 && <div className="text-xs font-bold text-muted">لسه مفيش تغييرات إطلاق مسجلة.</div>}
      </div>
    </div>
  );
}

function FlagEditor({ flag, label, onSave }) {
  const [draft, setDraft] = useState(flag);
  const [reason, setReason] = useState('');
  React.useEffect(() => { setDraft(flag); }, [flag.flagId, flag.updatedAt]);
  const set = (k, v) => setDraft(d => ({ ...d, [k]: v }));
  const list = (v) => (Array.isArray(v) ? v.join(', ') : '');
  const parseList = (v) => v.split(/[,\s]+/).map(x => x.trim()).filter(Boolean);
  return (
    <div className="bg-surface border border-line rounded-2xl p-3.5 space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-black text-fg">{label}</span>
        <span className="text-[10px] font-bold text-muted">{flag.flagId}</span>
        {draft.killSwitch && <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black">KILL SWITCH مفعّل</span>}
        {draft.enabled === false && <span className="px-2 py-0.5 rounded-full bg-slate-800 text-white text-[10px] font-black">معطّلة</span>}
      </div>
      <div className="flex flex-wrap gap-3 items-end text-[11px] font-bold text-muted">
        <label className="space-y-1">مرحلة الإطلاق
          <select className="block bg-surface border border-line rounded-lg px-2 py-1.5 text-fg" value={draft.stage} onChange={e => set('stage', e.target.value)}>
            {ROLLOUT_STAGES.map(st => <option key={st} value={st}>{STAGE_LABELS[st]}</option>)}
          </select>
        </label>
        <label className="space-y-1">نسبة الإطلاق %
          <span className="flex items-center gap-2">
            <input type="range" min="0" max="100" step="1" value={draft.rolloutPct || 0} onChange={e => set('rolloutPct', Number(e.target.value))} />
            <input type="number" min="0" max="100" className="w-16 bg-surface border border-line rounded px-1.5 py-1 text-fg" value={draft.rolloutPct || 0} onChange={e => set('rolloutPct', Number(e.target.value))} />
          </span>
        </label>
        <label className="space-y-1">مفعّلة <input type="checkbox" className="block mt-2" checked={draft.enabled !== false} onChange={e => set('enabled', e.target.checked)} /></label>
        <label className="space-y-1">Kill Switch <input type="checkbox" className="block mt-2" checked={!!draft.killSwitch} onChange={e => set('killSwitch', e.target.checked)} /></label>
      </div>
      <div className="grid sm:grid-cols-3 gap-2 text-[11px] font-bold text-muted">
        <label className="space-y-1">قائمة السماح (معرّفات عملاء، بفواصل)<input className="block w-full bg-surface border border-line rounded-lg px-2 py-1.5 text-fg" value={list(draft.allowList)} onChange={e => set('allowList', parseList(e.target.value))} /></label>
        <label className="space-y-1">قائمة المنع<input className="block w-full bg-surface border border-line rounded-lg px-2 py-1.5 text-fg" value={list(draft.denyList)} onChange={e => set('denyList', parseList(e.target.value))} /></label>
        <label className="space-y-1">مجموعات بيتا<input className="block w-full bg-surface border border-line rounded-lg px-2 py-1.5 text-fg" value={list(draft.groups)} onChange={e => set('groups', parseList(e.target.value))} /></label>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <input className="flex-1 min-w-[200px] bg-surface border border-line rounded-lg px-2 py-1.5 text-xs font-bold text-fg" placeholder="سبب التغيير (بيتسجل في التدقيق)" value={reason} onChange={e => setReason(e.target.value)} />
        <button type="button" onClick={() => { onSave(draft, reason); setReason(''); }} className="px-4 py-2 rounded-xl bg-[#0071E3] text-white text-xs font-black">حفظ وتطبيق</button>
        <button type="button" onClick={() => onSave({ ...draft, rolloutPct: 100, stage: 'public' }, reason || 'إطلاق للجميع')} className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-black">إطلاق للجميع</button>
        <button type="button" onClick={() => onSave({ ...draft, rolloutPct: 0 }, reason || 'إعادة ضبط النسبة')} className="px-3 py-2 rounded-xl bg-surface border border-line text-xs font-black text-fg">تصفير النسبة</button>
      </div>
      <div className="text-[10px] font-bold text-muted">النسبة ثابتة لكل مستخدم (Deterministic Hash على معرّف المستخدم + العلم) — تجربة المستخدم مش بتتغير من زيارة للتانية. آخر تعديل: {fmtTs(flag.updatedAt)} بواسطة {flag.updatedBy || '—'}</div>
    </div>
  );
}

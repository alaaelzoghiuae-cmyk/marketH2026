import React, { useEffect, useState } from 'react';
import { Shield, RefreshCw, FileWarning, ClipboardList, MessagesSquare, Store, ScrollText, CheckCircle2, XCircle, Eye, EyeOff, Flag, Archive, Wrench } from 'lucide-react';
import { ensureFreshAdminJwt } from '../lib/sbAuth.js';
import { useAdminSubTab } from '../lib/subViewUrl.js';

/**
 * Lost Phones Admin — إدارة بلاغات وطلبات الموبايلات المفقودة والمسروقة.
 * All data flows through Supabase REST with the admin JWT; RLS policies
 * (sql/19) restrict these tables to is_admin() accounts. IMEI is never
 * selected — the column exposed here is only its HMAC fingerprint length,
 * and even that is not rendered. Every admin action writes an audit row.
 */

const REPORT_STATUS = { pending_review: 'قيد المراجعة', active: 'نشط', recovered: 'تمت الاستعادة', closed: 'مغلق', rejected: 'مرفوض', suspended: 'موقوف' };
const VERIF_STATUS = { unverified: 'غير موثّق', pending: 'قيد التحقق', verified: 'موثّق', rejected: 'مرفوض', needs_evidence: 'يحتاج أدلة إضافية' };
const CLAIM_STATUS = { submitted: 'تم التقديم', pending_review: 'قيد المراجعة', under_review: 'قيد الفحص', needs_evidence: 'يحتاج أدلة', approved: 'مقبول', rejected: 'مرفوض', contact_requested: 'تم طلب التواصل', recovery_in_progress: 'الاستعادة جارية', recovered: 'تمت الاستعادة', closed: 'مغلق', cancelled: 'ملغي' };

export function renderAdminLostPhones(ctx) {
  return <AdminLostPhones ctx={ctx} />;
}

export default function AdminLostPhones({ ctx }) {
  const showToast = ctx?.showToast || (() => {});
  const sbCfg = ctx?.getSupabaseConfig ? ctx.getSupabaseConfig() : null;
  const [tab, setTab] = useAdminSubTab('overview', { valid: ['overview','reports','claims','contacts','shops','audit'] });
  const [state, setState] = useState('loading'); // loading|ready|nosql
  const [reports, setReports] = useState([]);
  const [claims, setClaims] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [shops, setShops] = useState([]);
  const [audit, setAudit] = useState([]);
  const [fStatus, setFStatus] = useState('');

  const headers = async (extra = {}) => {
    // getAdminJwt() is synchronous and never refreshes; ensureFreshAdminJwt
    // renews an expiring token first. (Calling .catch() on the old sync
    // string return threw a TypeError that this section misread as
    // "tables missing" — the sql/19 warning was a false alarm.)
    const jwt = sbCfg?.sbUrl ? await ensureFreshAdminJwt(sbCfg.sbUrl, sbCfg.sbKey).catch(() => '') : '';
    return { apikey: sbCfg.sbKey, Authorization: `Bearer ${jwt || sbCfg.sbKey}`, 'Content-Type': 'application/json', ...extra };
  };
  const api = async (path, init = {}) => {
    const r = await fetch(`${sbCfg.sbUrl}/rest/v1/${path}`, { ...init, headers: await headers(init.headers || {}) });
    if (!r.ok) { const err = new Error('HTTP ' + r.status); err.status = r.status; throw err; }
    return r.status === 204 ? null : r.json().catch(() => null);
  };

  const load = async () => {
    if (!sbCfg || !sbCfg.isValid) { setState('nosql'); return; }
    setState('loading');
    // Load each table independently: one failing query must not blank the
    // whole section, and only a genuine 404 means "sql/19 not run yet".
    const settled = await Promise.allSettled([
      api('lost_phone_reports?select=id,report_code,owner_client_id,brand,model,variant,color,description,distinctive_marks,incident_type,incident_date,area_general,evidence_note,status,verification_status,is_public,contact_opt_in,admin_note,created_at,updated_at&order=created_at.desc&limit=100'),
      api('lost_phone_claims?select=id,report_id,claimant_client_id,evidence_note,status,admin_note,created_at,updated_at,report:lost_phone_reports(report_code,brand,model)&order=created_at.desc&limit=100'),
      api('lost_phone_contact_requests?select=id,report_id,from_client_id,message,status,created_at,report:lost_phone_reports(report_code,brand,model)&order=created_at.desc&limit=100'),
      api('lost_phone_shops?select=id,owner_client_id,shop_name,area_general,license_note,status,checks_used,checks_limit,created_at,updated_at&order=created_at.desc&limit=100'),
      api('lost_phone_audit?select=id,actor,action,entity,entity_id,detail,created_at&order=created_at.desc&limit=100'),
    ]);
    const vals = settled.map(s => (s.status === 'fulfilled' ? (s.value || []) : null));
    const errs = settled.filter(s => s.status === 'rejected').map(s => s.reason);
    if (vals[0]) setReports(vals[0]);
    if (vals[1]) setClaims(vals[1]);
    if (vals[2]) setContacts(vals[2]);
    if (vals[3]) setShops(vals[3]);
    if (vals[4]) setAudit(vals[4]);
    if (errs.length === 0) { setState('ready'); return; }
    if (errs.every(e => e && e.status === 404)) { setState('nosql'); return; }
    if (errs.some(e => e && (e.status === 401 || e.status === 403))) { setState('auth'); return; }
    setState(vals.some(v => v) ? 'ready' : 'error');
  };
  useEffect(() => { load(); /* eslint-disable-next-line */ }, []);

  const auditLog = async (action, entity, entityId, detail) => {
    try { await api('lost_phone_audit', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ actor: ctx?.adminCredentials?.username || 'admin', action, entity, entity_id: String(entityId), detail }) }); } catch {}
  };
  const [busyRowId, setBusyRowId] = useState(null);
  const assertUpdated = (rows) => {
    if (!Array.isArray(rows) || rows.length === 0) {
      throw new Error('RLS_REJECTED_OR_NOT_FOUND');
    }
    return rows[0];
  };
  const patchReport = async (rep, patch, actionLabel) => {
    if (busyRowId === rep.id) return;
    setBusyRowId(rep.id);
    try {
      const updated = assertUpdated(await api(`lost_phone_reports?id=eq.${rep.id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }) }));
      setReports(prev => prev.map(r => (r.id === rep.id ? { ...r, ...updated } : r)));
      await auditLog('report_' + Object.keys(patch).join('_'), 'report', rep.id, `${rep.report_code}: ${actionLabel}`);
      showToast('✓ تم الحفظ وتأكيده في قاعدة البيانات: ' + actionLabel, 'success');
    } catch { showToast('فشل حفظ التحديث في قاعدة البيانات — تأكد من تسجيل دخول الأدمن وصلاحيات RLS.', 'error'); }
    finally { setBusyRowId(null); }
  };
  const patchClaim = async (cl, status) => {
    if (busyRowId === cl.id) return;
    setBusyRowId(cl.id);
    try {
      const updated = assertUpdated(await api(`lost_phone_claims?id=eq.${cl.id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ status, updated_at: new Date().toISOString() }) }));
      setClaims(prev => prev.map(c => (c.id === cl.id ? { ...c, ...updated } : c)));
      await auditLog('claim_status_' + status, 'claim', cl.id, cl.report?.report_code || '');
      showToast('✓ تم تحديث حالة الطلب وتأكيدها.', 'success');
    } catch { showToast('فشل التحديث في قاعدة البيانات — تأكد من صلاحيات الأدمن.', 'error'); }
    finally { setBusyRowId(null); }
  };
  const patchContact = async (ct, status) => {
    if (busyRowId === ct.id) return;
    setBusyRowId(ct.id);
    try {
      const updated = assertUpdated(await api(`lost_phone_contact_requests?id=eq.${ct.id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ status }) }));
      setContacts(prev => prev.map(c => (c.id === ct.id ? { ...c, ...updated } : c)));
      await auditLog('contact_' + status, 'contact_request', ct.id, ct.report?.report_code || '');
      showToast('✓ تم تحديث طلب التواصل وتأكيده.', 'success');
    } catch { showToast('فشل التحديث في قاعدة البيانات.', 'error'); }
    finally { setBusyRowId(null); }
  };
  const patchShop = async (sh, patch) => {
    if (busyRowId === sh.id) return;
    setBusyRowId(sh.id);
    try {
      let updated = null;
      // Prefer authoritative SECURITY DEFINER RPC first, fallback to verified PATCH return=representation
      if (patch && patch.status) {
        try {
          const rpcRes = await api('rpc/admin_update_lost_phone_shop_status', {
            method: 'POST',
            body: JSON.stringify({ p_shop_id: sh.id, p_status: patch.status, p_notes: patch.notes ?? null })
          });
          if (rpcRes && rpcRes.ok && rpcRes.row) updated = rpcRes.row;
        } catch {}
      }
      if (!updated) {
        updated = assertUpdated(await api(`lost_phone_shops?id=eq.${sh.id}`, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() }) }));
      }
      setShops(prev => prev.map(s => (s.id === sh.id ? { ...s, ...updated } : s)));
      await auditLog('shop_update_' + (patch.status || 'edit'), 'shop', sh.id, sh.shop_name);
      showToast(`✓ تم حفظ حالة المحل "${sh.shop_name}" نهائياً في قاعدة البيانات.`, 'success');
    } catch { showToast('فشل حفظ تحديث المحل في قاعدة البيانات — تأكد من تسجيل الدخول كأدمن وتنفيذ ترحيل SQL 27.', 'error'); }
    finally { setBusyRowId(null); }
  };

  const stats = {
    total: reports.length,
    fresh: reports.filter(r => r.status === 'pending_review').length,
    inReview: reports.filter(r => r.verification_status === 'pending' || r.verification_status === 'needs_evidence').length,
    verified: reports.filter(r => r.verification_status === 'verified').length,
    rejected: reports.filter(r => r.status === 'rejected').length,
    recovered: reports.filter(r => r.status === 'recovered').length,
    claimsOpen: claims.filter(c => !['rejected', 'closed', 'cancelled', 'recovered'].includes(c.status)).length,
    shopsPending: shops.filter(s => s.status === 'pending').length,
    shopsTotal: shops.length,
  };
  const recoveryRate = stats.total ? Math.round((stats.recovered / stats.total) * 100) : 0;
  const filteredReports = reports.filter(r => !fStatus || r.status === fStatus);
  const fmt = (ts) => ts ? new Date(ts).toLocaleString('ar-EG') : '—';
  const sel = 'bg-surface border border-line rounded-lg px-2 py-1.5 text-xs font-bold text-fg';
  const btn = 'px-2.5 py-1.5 rounded-lg text-[11px] font-black flex items-center gap-1';

  const Tabs = [
    { id: 'overview', label: 'نظرة عامة', icon: Shield },
    { id: 'reports', label: 'البلاغات', icon: FileWarning },
    { id: 'claims', label: 'طلبات الاستعادة', icon: ClipboardList },
    { id: 'contacts', label: 'طلبات التواصل', icon: MessagesSquare },
    { id: 'shops', label: 'المحلات', icon: Store },
    { id: 'audit', label: 'سجل التدقيق', icon: ScrollText },
  ];

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex items-center gap-3 flex-wrap">
        <h3 className="text-lg font-black text-fg">الموبايلات المفقودة والمسروقة — إدارة</h3>
        <button type="button" onClick={load} className={`${btn} bg-surface border border-line text-fg`}><RefreshCw className="w-3.5 h-3.5" /> تحديث</button>
      </div>
      <div className="flex flex-wrap gap-2">
        {Tabs.map(t => (
          <button key={t.id} type="button" onClick={() => setTab(t.id)} className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-black ${tab === t.id ? 'bg-[#0071E3] text-white' : 'bg-surface border border-line text-fg'}`}>
            <t.icon className="w-4 h-4" />{t.label}
          </button>
        ))}
      </div>

      {state === 'loading' && <div className="text-sm font-bold text-muted py-8 text-center">بنحمّل بيانات البلاغات…</div>}
      {state === 'auth' && (
        <div className="bg-surface border border-rose-300 rounded-3xl p-6 space-y-2">
          <div className="text-sm font-black text-fg flex items-center gap-2"><Wrench className="w-5 h-5 text-rose-600" /> مقدرناش نقرأ بيانات الخدمة بجلسة الدخول الحالية</div>
          <p className="text-xs font-bold text-muted leading-relaxed">الجداول موجودة على السيرفر، لكن جلسة الداشبورد الحالية انتهت أو مش مربوطة بدخول البريد الإلكتروني. سجّل خروج وادخل بالإيميل وكلمة المرور، وبعدين اضغط «تحديث».</p>
        </div>
      )}
      {state === 'error' && (
        <div className="bg-surface border border-line rounded-3xl p-6 space-y-2">
          <div className="text-sm font-black text-fg flex items-center gap-2"><Wrench className="w-5 h-5 text-muted" /> حصلت مشكلة في الاتصال بالسيرفر</div>
          <p className="text-xs font-bold text-muted leading-relaxed">مقدرناش نوصل لبيانات الخدمة دلوقتي. اتأكد من الاتصال واضغط «تحديث» وحاول تاني.</p>
        </div>
      )}
      {state === 'nosql' && (
        <div className="bg-surface border border-amber-300 rounded-3xl p-6 space-y-2">
          <div className="text-sm font-black text-fg flex items-center gap-2"><Wrench className="w-5 h-5 text-amber-600" /> جداول الخدمة لسه مش موجودة على السيرفر</div>
          <p className="text-xs font-bold text-muted leading-relaxed">عشان القسم ده يشتغل، شغّل ملف <b className="text-fg">sql/19_krombo_platform_lost_phones.sql</b> في Supabase SQL Editor (مرة واحدة). الملف آمن وقابل لإعادة التشغيل، وبيعمل الجداول والـ RPCs والصلاحيات وبيزرع أعلام الإطلاق التدريجي بحالة «اختبار داخلي» — الخدمة مش هتتفتح للعامة تلقائياً.</p>
        </div>
      )}

      {state === 'ready' && tab === 'overview' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3">
          {[
            ['إجمالي البلاغات', stats.total], ['بلاغات جديدة', stats.fresh], ['قيد المراجعة/التحقق', stats.inReview],
            ['بلاغات موثّقة', stats.verified], ['مرفوضة', stats.rejected], ['أجهزة مستعادة', stats.recovered],
            ['طلبات استعادة مفتوحة', stats.claimsOpen], ['محلات مسجلة', stats.shopsTotal], ['محلات بانتظار التحقق', stats.shopsPending],
            ['معدل الاستعادة', recoveryRate + '%'],
          ].map(([label, v]) => (
            <div key={label} className="bg-surface border border-line rounded-2xl p-3.5">
              <div className="text-xl font-black text-fg">{v}</div>
              <div className="text-[11px] font-bold text-muted">{label}</div>
            </div>
          ))}
          <div className="col-span-full text-[11px] font-bold text-muted">معدل الاستعادة محسوب من البلاغات المسجلة فعلياً في قاعدة البيانات — لو مفيش بيانات بيظهر 0%، مش رقم تقديري.</div>
        </div>
      )}

      {state === 'ready' && tab === 'reports' && (
        <div className="space-y-2">
          <select className={sel} value={fStatus} onChange={e => setFStatus(e.target.value)}>
            <option value="">كل الحالات</option>{Object.entries(REPORT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {filteredReports.map(r => (
            <div key={r.id} className="bg-surface border border-line rounded-2xl p-3.5 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{r.report_code}</span>
                <span className="text-sm font-black text-fg">{r.brand} {r.model}{r.variant ? ' — ' + r.variant : ''}</span>
                <span className="text-[11px] font-bold text-muted">{r.incident_type === 'stolen' ? 'مسروق' : 'مفقود'} • {r.area_general || '—'} • {r.incident_date || ''}</span>
                <span className="text-[11px] font-black text-[#0066CC]">{REPORT_STATUS[r.status] || r.status}</span>
                <span className="text-[11px] font-bold text-muted">التحقق: {VERIF_STATUS[r.verification_status] || r.verification_status}</span>
                <span className="text-[11px] font-bold text-muted">{r.is_public ? 'ظاهر للعامة' : 'غير ظاهر'}</span>
                <span className="text-[10px] font-bold text-muted">{fmt(r.created_at)}</span>
              </div>
              {r.description && <p className="text-[11px] font-bold text-muted">وصف عام: {r.description}</p>}
              {r.distinctive_marks && <p className="text-[11px] font-bold text-amber-700">علامات تحقق خاصة (سرية): {r.distinctive_marks}</p>}
              {r.evidence_note && <p className="text-[11px] font-bold text-muted">إثبات ملكية (مرجع): {r.evidence_note}</p>}
              <div className="flex flex-wrap gap-1.5">
                <button type="button" className={`${btn} bg-emerald-600 text-white`} onClick={() => patchReport(r, { verification_status: 'verified', status: 'active', is_public: true }, 'توثيق البلاغ ونشره')}><CheckCircle2 className="w-3.5 h-3.5" /> توثيق + نشر</button>
                <button type="button" className={`${btn} bg-surface border border-line text-fg`} onClick={() => patchReport(r, { verification_status: 'needs_evidence' }, 'طلب أدلة إضافية')}>طلب أدلة</button>
                <button type="button" className={`${btn} bg-surface border border-line text-fg`} onClick={() => patchReport(r, { is_public: !r.is_public }, r.is_public ? 'إخفاء من العامة' : 'إظهار للعامة')}>{r.is_public ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}{r.is_public ? 'إخفاء' : 'إظهار'}</button>
                <button type="button" className={`${btn} bg-sky-600 text-white`} onClick={() => patchReport(r, { status: 'recovered', closed_at: new Date().toISOString() }, 'تأكيد الاستعادة')}>تمت الاستعادة</button>
                <button type="button" className={`${btn} bg-amber-500 text-white`} onClick={() => patchReport(r, { status: 'suspended' }, 'تعليق البلاغ')}><Flag className="w-3.5 h-3.5" /> تعليق</button>
                <button type="button" className={`${btn} bg-rose-600 text-white`} onClick={() => patchReport(r, { verification_status: 'rejected', status: 'rejected', is_public: false }, 'رفض البلاغ')}><XCircle className="w-3.5 h-3.5" /> رفض</button>
                <button type="button" className={`${btn} bg-slate-700 text-white`} onClick={() => patchReport(r, { status: 'closed', closed_at: new Date().toISOString(), is_public: false }, 'إغلاق وأرشفة البلاغ')}><Archive className="w-3.5 h-3.5" /> إغلاق</button>
              </div>
            </div>
          ))}
          {filteredReports.length === 0 && <div className="text-sm font-bold text-muted text-center py-6">مفيش بلاغات بالحالة دي.</div>}
        </div>
      )}

      {state === 'ready' && tab === 'claims' && (
        <div className="space-y-2">
          {claims.map(c => (
            <div key={c.id} className="bg-surface border border-line rounded-2xl p-3.5 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{c.report?.report_code || ''}</span>
                <span className="text-sm font-black text-fg">{c.report?.brand} {c.report?.model}</span>
                <span className="text-[11px] font-black text-[#0066CC]">{CLAIM_STATUS[c.status] || c.status}</span>
                <span className="text-[10px] font-bold text-muted">{fmt(c.created_at)} • مقدم الطلب: {String(c.claimant_client_id).slice(0, 14)}…</span>
              </div>
              {c.evidence_note && <p className="text-[11px] font-bold text-muted">أدلة مقدم الطلب: {c.evidence_note}</p>}
              <div className="flex flex-wrap gap-1.5">
                {['under_review', 'needs_evidence', 'approved', 'contact_requested', 'recovery_in_progress', 'recovered', 'rejected', 'closed'].map(st => (
                  <button key={st} type="button" className={`${btn} ${c.status === st ? 'bg-[#0071E3] text-white' : 'bg-surface border border-line text-fg'}`} onClick={() => patchClaim(c, st)}>{CLAIM_STATUS[st]}</button>
                ))}
              </div>
            </div>
          ))}
          {claims.length === 0 && <div className="text-sm font-bold text-muted text-center py-6">مفيش طلبات استعادة لسه.</div>}
        </div>
      )}

      {state === 'ready' && tab === 'contacts' && (
        <div className="space-y-2">
          {contacts.map(c => (
            <div key={c.id} className="bg-surface border border-line rounded-2xl p-3.5 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">{c.report?.report_code || ''}</span>
                <span className="text-sm font-black text-fg">{c.report?.brand} {c.report?.model}</span>
                <span className="text-[11px] font-black text-[#0066CC]">{c.status === 'pending' ? 'بانتظار المراجعة' : c.status === 'approved' ? 'مقبول' : c.status === 'rejected' ? 'مرفوض' : 'محظور'}</span>
                <span className="text-[10px] font-bold text-muted">{fmt(c.created_at)}</span>
              </div>
              <p className="text-[11px] font-bold text-muted">الرسالة: {c.message}</p>
              <div className="flex gap-1.5">
                <button type="button" className={`${btn} bg-emerald-600 text-white`} onClick={() => patchContact(c, 'approved')}>قبول وتمرير</button>
                <button type="button" className={`${btn} bg-surface border border-line text-fg`} onClick={() => patchContact(c, 'rejected')}>رفض</button>
                <button type="button" className={`${btn} bg-rose-600 text-white`} onClick={() => patchContact(c, 'blocked')}>حظر</button>
              </div>
            </div>
          ))}
          {contacts.length === 0 && <div className="text-sm font-bold text-muted text-center py-6">مفيش طلبات تواصل لسه.</div>}
        </div>
      )}

      {state === 'ready' && tab === 'shops' && (
        <div className="space-y-2">
          {shops.map(sh => (
            <div key={sh.id} className="bg-surface border border-line rounded-2xl p-3.5 flex flex-wrap items-center gap-3">
              <div className="flex-1 min-w-[200px]">
                <div className="text-sm font-black text-fg">{sh.shop_name}</div>
                <div className="text-[11px] font-bold text-muted">{sh.area_general || ''} • الحالة: {sh.status} • استعلامات: {sh.checks_used}/{sh.checks_limit}</div>
                {sh.license_note && <div className="text-[11px] font-bold text-muted">مرجع النشاط: {sh.license_note}</div>}
              </div>
              <label className="text-[11px] font-bold text-muted flex items-center gap-1">حد الاستعلام
                <input type="number" className="w-20 bg-surface border border-line rounded px-1.5 py-1 text-fg" defaultValue={sh.checks_limit} onBlur={e => patchShop(sh, { checks_limit: Number(e.target.value) })} />
              </label>
              <button type="button" className={`${btn} bg-emerald-600 text-white`} onClick={() => patchShop(sh, { status: 'verified' })}>توثيق</button>
              <button type="button" className={`${btn} bg-amber-500 text-white`} onClick={() => patchShop(sh, { status: 'suspended' })}>تعليق</button>
              <button type="button" className={`${btn} bg-rose-600 text-white`} onClick={() => patchShop(sh, { status: 'rejected' })}>رفض</button>
            </div>
          ))}
          {shops.length === 0 && <div className="text-sm font-bold text-muted text-center py-6">مفيش محلات مسجلة لسه.</div>}
        </div>
      )}

      {state === 'ready' && tab === 'audit' && (
        <div className="space-y-1.5 max-h-[560px] overflow-auto">
          {audit.map(a => (
            <div key={a.id} className="bg-surface border border-line rounded-xl px-3 py-2 text-[11px] font-bold text-muted flex flex-wrap gap-2">
              <span className="text-fg font-black">{a.action}</span><span>{a.entity} • {a.detail || ''}</span><span>بواسطة {a.actor || '—'} • {fmt(a.created_at)}</span>
            </div>
          ))}
          {audit.length === 0 && <div className="text-sm font-bold text-muted text-center py-6">سجل التدقيق فاضي.</div>}
        </div>
      )}
    </div>
  );
}

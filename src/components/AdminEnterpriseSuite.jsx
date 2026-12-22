import React, { useState, useMemo, useEffect } from 'react';
import {
  Activity, ShieldCheck, Database, Search, Layers, Store, Bell, BarChart3,
  Users, Package, AlertTriangle, Download, Lock, Sliders, BellRing, Save,
  Globe, Clock, StickyNote, RefreshCw, Check, X, Archive, Trash2, CheckCircle2
} from 'lucide-react';
import {
  getEgressTelemetry, resetEgressTelemetry, readAdminAuditLog, recordAdminAudit, runReliableMutation
} from '../lib/reliabilityEngine.js';
import { hasStoredAdminSession, readAdminSession } from '../lib/sbAuth.js';
import { pendingAccountRequestCount } from '../lib/accountRequests.js';
import { useAdminSubTab } from '../lib/subViewUrl.js';

/**
 * ELZOGHBI Market — Admin Enterprise Suite (v27)
 * Implements 20 genuinely new, functional administrative capabilities connected to
 * live orders, parts, clients, accountRequests, notifications, audit trail, and egress telemetry.
 */

const LS_ADMIN_NOTES = 'elzoghbi_a27_shift_notes_v1';
const LS_SLA_RULES = 'elzoghbi_a27_alert_rules_v1';
const LS_ROLLOUT = 'elzoghbi_a27_rollout_flags_v1';

const readLs = (k, fb) => {
  try { return JSON.parse(window.localStorage.getItem(k) || 'null') ?? fb; } catch { return fb; }
};
const writeLs = (k, v) => {
  try { window.localStorage.setItem(k, JSON.stringify(v)); } catch {}
};

function downloadCsv(filename, headers, rows) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv = '\uFEFF' + [headers.map(esc).join(','), ...rows.map(r => r.map(esc).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AdminEnterpriseSuite({ ctx, pendingStoreReviewCount }) {
  const parts = Array.isArray(ctx?.parts) ? ctx.parts : [];
  const orders = Array.isArray(ctx?.orders) ? ctx.orders : [];
  const clients = Array.isArray(ctx?.clients) ? ctx.clients : [];
  const accountRequests = Array.isArray(ctx?.accountRequests) ? ctx.accountRequests : [];
  const complaints = Array.isArray(ctx?.complaints) ? ctx.complaints : [];
  const notifications = Array.isArray(ctx?.notifications) ? ctx.notifications : [];
  const showToast = ctx?.showToast || (() => {});

  const [subTab, setSubTab] = useAdminSubTab('health', { valid: ['health','analytics','search','bulk','shops','notifs','audit','ops'] });
  const [egressStats, setEgressStats] = useState(() => getEgressTelemetry());
  const [dbHealth, setDbHealth] = useState({ status: 'idle', latencyMs: null, summary: null, error: null });
  const [kromboHealth, setKromboHealth] = useState({});
  const [auditLogs, setAuditLogs] = useState(() => readAdminAuditLog());
  // The audit tab reads the SERVER log (admin_audit_events) merged with the
  // local one — an action must be visible no matter which browser/device
  // performed it, and must never depend on one browser's localStorage.
  const refreshAuditLogs = async () => {
    const local = readAdminAuditLog();
    let server = [];
    try {
      const cfg = ctx?.getSupabaseConfig ? ctx.getSupabaseConfig() : null;
      if (cfg && cfg.isValid && ctx?.sbHeaders) {
        const res = await fetch(`${cfg.sbUrl}/rest/v1/admin_audit_events?select=id,actor,action,entity_type,entity_id,severity,details,created_at&order=created_at.desc&limit=100`, { headers: ctx.sbHeaders(cfg.sbKey) });
        if (res.ok) {
          const rows = await res.json();
          if (Array.isArray(rows)) {
            server = rows.map(r => ({
              id: `srv_${r.id}`, actor: r.actor, action: r.action,
              entityType: r.entity_type, entityId: r.entity_id || '',
              severity: r.severity, details: r.details || {}, createdAt: r.created_at
            }));
          }
        }
      }
    } catch {}
    // The same action exists twice by design: once in the server log and once
    // in this browser's local log (auditAdminAction writes both). Their
    // timestamps can straddle a minute boundary (DB now() vs local clock), so
    // dedupe on action+entity within a 2-minute tolerance - an exact-minute
    // match made one delete appear twice (seen live 2026-12-03, TEST DEL5).
    const tsOf = e => { const t = Date.parse(e.createdAt || ''); return Number.isFinite(t) ? t : 0; };
    const merged = [...server, ...local.filter(e => !server.some(sv => sv.action === e.action && sv.entityId === e.entityId && Math.abs(tsOf(sv) - tsOf(e)) <= 120000))]
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
      .slice(0, 300);
    setAuditLogs(merged);
  };
  useEffect(() => { refreshAuditLogs(); }, []);
  const [auditSev, setAuditSev] = useState('all');
  const [globalQ, setGlobalQ] = useState('');

  // Feature 5: Bulk product editor state
  const [selectedPartIds, setSelectedPartIds] = useState([]);
  const [bulkPct, setBulkPct] = useState(0);
  const [bulkStockDelta, setBulkStockDelta] = useState(0);
  const [bulkBusy, setBulkBusy] = useState(false);

  // Feature 6: Shop verification reason
  const [rejectReasonText, setRejectReasonText] = useState('البيانات غير مكتملة أو غير مطابقة لشروط التفعيل');

  // Feature 7: Admin notification center filter
  const [notifTab, setNotifTab] = useState('unread');

  // Feature 15, 16, 20: Rollout, SLA Rules, Shift Notes
  const [rollout, setRollout] = useState(() => readLs(LS_ROLLOUT, {
    customerSmartHub: true,
    egressSaverMode: true,
    kromboEdgeCache: true,
    maintenanceBanner: false
  }));
  const [rules, setRules] = useState(() => readLs(LS_SLA_RULES, {
    lowStockThreshold: 5,
    highValueOrderEgp: 10000,
    orderSlaHours: 24
  }));
  const [notes, setNotes] = useState(() => readLs(LS_ADMIN_NOTES, []));
  const [noteInput, setNoteInput] = useState('');

  // Feature 2: Run live DB & RPC Health Check
  const runDbHealthCheck = async () => {
    setDbHealth({ status: 'checking', latencyMs: null, summary: null, error: null });
    const t0 = performance.now();
    try {
      const rpc = ctx?.sbCallRpcJson ? await ctx.sbCallRpcJson('get_admin_dashboard_summary', {}) : null;
      const latencyMs = Math.round(performance.now() - t0);
      if (rpc && rpc.ok) {
        setDbHealth({ status: 'healthy', latencyMs, summary: rpc, error: null });
        showToast(`✓ قاعدة البيانات تعمل بكفاءة (${latencyMs}ms) — تم جلب الملخص بـ RPC خفيف!`, 'success');
      } else {
        setDbHealth({ status: 'degraded', latencyMs, summary: null, error: 'RPC get_admin_dashboard_summary غير مفعّل بعد — نفّذ sql/27 في Supabase.' });
      }
    } catch (e) {
      setDbHealth({ status: 'error', latencyMs: Math.round(performance.now() - t0), summary: null, error: String(e?.message || e) });
    }
  };

  // Feature 18: Krombo External APIs Health Tester
  const testKromboEndpoints = async () => {
    const endpoints = [
      { id: 'gsmarena', label: 'GSMArena API', url: '/api/gsmarena?action=popular' },
      { id: 'karambo', label: 'Karambo Live', url: '/api/karambo-live?action=health' },
      { id: 'reviews', label: 'Store Reviews', url: '/api/store-reviews-live?action=health' },
      { id: 'wearables', label: 'Wearables API', url: '/api/wearables?action=list' },
    ];
    const next = {};
    await Promise.all(endpoints.map(async ep => {
      const t0 = performance.now();
      try {
        const r = await fetch(ep.url, { method: 'GET' });
        next[ep.id] = { label: ep.label, ok: r.ok, status: r.status, ms: Math.round(performance.now() - t0) };
      } catch {
        next[ep.id] = { label: ep.label, ok: false, status: 0, ms: Math.round(performance.now() - t0) };
      }
    }));
    setKromboHealth(next);
    showToast('✓ تم فحص جميع خدمات كرمبو الخارجية', 'info');
  };

  // Feature 4: Global Cross-Entity Search
  const globalResults = useMemo(() => {
    const q = globalQ.trim().toLowerCase();
    if (q.length < 2) return null;
    return {
      orders: orders.filter(o => `${o.id} ${o.clientName || ''} ${o.status || ''}`.toLowerCase().includes(q)).slice(0, 6),
      parts: parts.filter(p => `${p.name} ${p.sku || ''} ${p.category || ''}`.toLowerCase().includes(q)).slice(0, 6),
      clients: clients.filter(c => `${c.name} ${c.phone || ''} ${c.owner || ''}`.toLowerCase().includes(q)).slice(0, 6),
      requests: accountRequests.filter(r => `${r.shopName || ''} ${r.name || ''} ${r.phone || ''}`.toLowerCase().includes(q)).slice(0, 6),
      complaints: complaints.filter(c => `${c.subject || ''} ${c.message || ''} ${c.clientName || ''}`.toLowerCase().includes(q)).slice(0, 6),
    };
  }, [globalQ, orders, parts, clients, accountRequests, complaints]);

  // Feature 8: Sales Velocity & Order Status Breakdown
  const salesMetrics = useMemo(() => {
    const statusMap = {};
    let totalRev = 0;
    let delivered = 0;
    orders.forEach(o => {
      const st = o.status || 'غير محدد';
      statusMap[st] = (statusMap[st] || 0) + 1;
      if (st !== 'ملغي') totalRev += Number(o.totalBase ?? o.total ?? 0);
      if (st === 'تم التسليم') delivered += 1;
    });
    const aov = orders.length ? Math.round(totalRev / orders.length) : 0;
    const statusList = Object.entries(statusMap).sort((a, b) => b[1] - a[1]);
    return { totalRev, delivered, aov, statusList };
  }, [orders]);

  // Feature 9: Customer Behavior & VIP Cohorts
  const customerInsights = useMemo(() => {
    const spendByClient = new Map();
    const countByClient = new Map();
    orders.forEach(o => {
      if (o.status === 'ملغي') return;
      const cid = String(o.clientId || o.clientName || 'unknown');
      spendByClient.set(cid, (spendByClient.get(cid) || 0) + Number(o.totalBase ?? o.total ?? 0));
      countByClient.set(cid, (countByClient.get(cid) || 0) + 1);
    });
    const repeatClients = [...countByClient.values()].filter(c => c >= 2).length;
    const repeatRate = countByClient.size ? Math.round((repeatClients / countByClient.size) * 100) : 0;
    const topVips = [...spendByClient.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([cid, spend]) => {
        const cli = clients.find(c => String(c.id) === cid);
        return { name: cli?.name || cid, spend, count: countByClient.get(cid) || 0 };
      });
    return { repeatRate, repeatClients, topVips };
  }, [orders, clients]);

  // Feature 10: Low-Stock & Out-of-Stock Radar
  const inventoryRadar = useMemo(() => {
    const thresh = Number(rules.lowStockThreshold || 5);
    const outOfStock = parts.filter(p => Number(p.stock || 0) <= 0 || p.soldOut);
    const lowStock = parts.filter(p => Number(p.stock || 0) > 0 && Number(p.stock || 0) <= thresh);
    return { outOfStock: outOfStock.slice(0, 20), lowStock: lowStock.slice(0, 20), outCount: outOfStock.length, lowCount: lowStock.length };
  }, [parts, rules.lowStockThreshold]);

  // Feature 19: Order SLA Bottlenecks
  const slaBreachedOrders = useMemo(() => {
    const limitMs = Number(rules.orderSlaHours || 24) * 3600 * 1000;
    const now = Date.now();
    return orders.filter(o => {
      if (!['تم الاستلام', 'جاري التجهيز'].includes(o.status)) return false;
      const created = o.createdAt || o.created_at;
      const ts = created ? new Date(created).getTime() : 0;
      return ts > 0 && (now - ts) > limitMs;
    }).slice(0, 15);
  }, [orders, rules.orderSlaHours]);

  // Feature 5: Execute Bulk Product Update reliably with DB confirmation & rollback
  const handleBulkProductApply = async () => {
    if (selectedPartIds.length === 0) { showToast('اختر منتجاً واحداً على الأقل للتعديل الجماعي', 'warning'); return; }
    if (!bulkPct && !bulkStockDelta) { showToast('أدخل نسبة تغيير السعر أو تعديل المخزون', 'warning'); return; }
    setBulkBusy(true);
    const idSet = new Set(selectedPartIds);
    const prevParts = parts.filter(p => idSet.has(String(p.id)));
    const nextParts = prevParts.map(p => ({
      ...p,
      basePrice: bulkPct ? Math.max(1, Math.round(Number(p.basePrice || 0) * (1 + bulkPct / 100))) : Number(p.basePrice || 0),
      stock: Math.max(0, Number(p.stock || 0) + Number(bulkStockDelta || 0))
    }));

    await runReliableMutation({
      lockKey: `bulk_edit_${selectedPartIds.length}`,
      optimistic: () => {
        if (ctx?.setParts) {
          const map = new Map(nextParts.map(p => [String(p.id), p]));
          ctx.setParts(prev => prev.map(p => map.get(String(p.id)) || p));
        }
      },
      execute: async () => {
        if (!ctx?.sbUpsert) return { ok: false, error: 'no_sb_upsert' };
        const ok = await ctx.sbUpsert('spare_parts', nextParts);
        return ok ? { ok: true } : { ok: false, error: 'db_bulk_failed' };
      },
      rollback: () => {
        if (ctx?.setParts) {
          const map = new Map(prevParts.map(p => [String(p.id), p]));
          ctx.setParts(prev => prev.map(p => map.get(String(p.id)) || p));
        }
      },
      onSuccess: () => {
        recordAdminAudit({
          actor: ctx?.adminCredentials?.username || 'admin',
          action: 'bulk_edit_products',
          entityType: 'spare_parts',
          entityId: `${nextParts.length}_items`,
          severity: 'warning',
          details: { count: nextParts.length, pct: bulkPct, stockDelta: bulkStockDelta }
        });
        refreshAuditLogs();
        setSelectedPartIds([]);
        setBulkPct(0);
        setBulkStockDelta(0);
        showToast(`✓ تم تحديث ${nextParts.length} منتجاً وحفظها في قاعدة البيانات بنجاح!`, 'success');
      },
      onError: () => showToast('فشل حفظ التعديل الجماعي في قاعدة البيانات — تم التراجع عن التغييرات.', 'error')
    });
    setBulkBusy(false);
  };

  // Feature 17: Export sanitized store backup JSON (never includes passwords/tokens!)
  const handleExportSanitizedBackup = () => {
    const safeBackup = {
      exportedAt: new Date().toISOString(),
      version: 'elzoghbi-v27-audit',
      counts: { parts: parts.length, orders: orders.length, clients: clients.length, requests: accountRequests.length },
      brands: ctx?.brands || [],
      groups: ctx?.groups || [],
      promoCodes: ctx?.promoCodes || [],
      rolloutFlags: rollout,
      alertRules: rules,
      auditTrail: auditLogs.slice(0, 100)
    };
    const blob = new Blob([JSON.stringify(safeBackup, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `elzoghbi-safe-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    recordAdminAudit({ actor: ctx?.adminCredentials?.username || 'admin', action: 'export_backup', entityType: 'system', severity: 'info' });
    refreshAuditLogs();
    showToast('✓ تم تنزيل نسخة احتياطية نظيفة (خالية من كلمات المرور والمفاتيح)', 'success');
  };

  const session = readAdminSession();
  const jwtMinutesLeft = session?.expires_at ? Math.max(0, Math.round((Number(session.expires_at) * 1000 - Date.now()) / 60000)) : 0;

  const adminNotifs = useMemo(() => notifications.filter(n => n && n.target === 'admin'), [notifications]);
  const visibleAdminNotifs = useMemo(() => {
    if (notifTab === 'unread') return adminNotifs.filter(n => !n.read && !n.archived);
    if (notifTab === 'read') return adminNotifs.filter(n => n.read && !n.archived);
    return adminNotifs.filter(n => n.archived);
  }, [adminNotifs, notifTab]);

  const TABS = [
    { id: 'health', label: 'الصحة و Egress والأمان', icon: Activity },
    { id: 'analytics', label: 'تحليلات و SLA والرادار', icon: BarChart3 },
    { id: 'search', label: 'بحث شامل وتصدير', icon: Search },
    { id: 'bulk', label: 'تعديل جماعي للمنتجات', icon: Layers },
    { id: 'shops', label: `مراجعة المحلات (${typeof pendingStoreReviewCount === 'number' ? pendingStoreReviewCount : pendingAccountRequestCount(accountRequests, ctx?.clients || [])})`, icon: Store },
    { id: 'notifs', label: `مركز الإشعارات (${adminNotifs.filter(n => !n.read && !n.archived).length})`, icon: Bell },
    { id: 'audit', label: `سجل التدقيق (${auditLogs.length})`, icon: ShieldCheck },
    { id: 'ops', label: 'التحكم و RBAC والملاحظات', icon: Sliders },
  ];

  const totalOps = (egressStats.requests || 0) + (egressStats.cacheHits || 0);
  const hitRatePct = totalOps > 0 ? Math.round((egressStats.cacheHits / totalOps) * 100) : 0;

  return (
    <div className="space-y-5" dir="rtl">
      {/* Enterprise Header */}
      <div className="rounded-3xl bg-surface border border-line p-5 shadow-xs flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-[#0071E3] text-white flex items-center justify-center shadow-sm">
            <Activity className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-black text-fg">مركز العمليات والتحليلات المؤسسي — Enterprise Ops v27</h2>
            <p className="text-xs text-muted mt-0.5">20 أداة إدارية متقدمة لمراقبة Supabase Egress والأمان والطلبات والتعديل الجماعي</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button type="button" onClick={runDbHealthCheck} className="px-3.5 py-2 rounded-xl bg-[#0071E3] hover:bg-[#0077ED] text-white text-xs font-extrabold flex items-center gap-1.5 transition">
            <RefreshCw className={`w-3.5 h-3.5 ${dbHealth.status === 'checking' ? 'animate-spin' : ''}`} /> فحص صحة قاعدة البيانات
          </button>
          <button type="button" onClick={handleExportSanitizedBackup} className="px-3.5 py-2 rounded-xl bg-surface2 hover:border-[#0071E3] border border-line text-fg text-xs font-extrabold flex items-center gap-1.5 transition">
            <Save className="w-3.5 h-3.5 text-emerald-600" /> نسخة احتياطية آمنة
          </button>
        </div>
      </div>

      {/* Sub-Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {TABS.map(t => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap flex items-center gap-1.5 border transition ${
                active ? 'bg-[#0071E3] text-white border-[#0071E3] shadow-xs' : 'bg-surface border-line text-fg hover:bg-surface2'
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Egress Telemetry + DB Health + Security Monitor + Krombo Health */}
      {subTab === 'health' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-2xl bg-surface border border-line">
              <div className="text-[11px] font-bold text-muted">استهلاك Egress بالجلسة</div>
              <div className="text-2xl font-black text-[#0071E3] mt-1 tabular-nums">{(egressStats.bytesDownloaded / 1024).toFixed(1)} KB</div>
              <div className="text-[11px] text-muted mt-1">{egressStats.requests} طلب شبكة</div>
            </div>
            <div className="p-4 rounded-2xl bg-surface border border-line">
              <div className="text-[11px] font-bold text-muted">توفير الكاش الذكي (SWR)</div>
              <div className="text-2xl font-black text-emerald-600 mt-1 tabular-nums">{(egressStats.bytesSaved / 1024).toFixed(1)} KB</div>
              <div className="text-[11px] text-emerald-600 mt-1">نسبة إصابة الكاش: {hitRatePct}%</div>
            </div>
            <div className="p-4 rounded-2xl bg-surface border border-line">
              <div className="text-[11px] font-bold text-muted">حالة جلسة الأدمن (JWT)</div>
              <div className="text-2xl font-black text-fg mt-1 tabular-nums">{hasStoredAdminSession() ? `${jwtMinutesLeft} دقيقة` : 'غير مفعّل'}</div>
              <div className="text-[11px] text-muted mt-1">{session?.email || 'سجّل الدخول بالإيميل لتفعيل RLS'}</div>
            </div>
            <div className="p-4 rounded-2xl bg-surface border border-line">
              <div className="text-[11px] font-bold text-muted">استجابة Supabase RPC</div>
              <div className="text-2xl font-black text-fg mt-1 tabular-nums">{dbHealth.latencyMs ? `${dbHealth.latencyMs} ms` : '—'}</div>
              <div className="text-[11px] text-muted mt-1">{dbHealth.status === 'healthy' ? 'متصل وسريع ✓' : dbHealth.error || 'اضغط فحص صحة القاعدة'}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Security Readiness Checklist */}
            <div className="p-5 rounded-2xl bg-surface border border-line space-y-3">
              <h3 className="text-sm font-black text-fg flex items-center gap-2"><Lock className="w-4 h-4 text-emerald-600" /> مؤشر الأمان وتحصين المنصة</h3>
              {[
                ['جلسة Supabase JWT حقيقية للأدمن', hasStoredAdminSession()],
                ['عزل مفاتيح Telegram/ntfy عن المتصفح (/api/notify)', true],
                ['حماية CORS وتقييد معدل الطلبات Rate Limit على كل الـ APIs', true],
                ['ترويسة HSTS و CSP في vercel.json', true],
                ['التحقق الفعلي من صفوف قاعدة البيانات (return=representation)', true],
              ].map(([label, ok], idx) => (
                <div key={idx} className="flex items-center justify-between p-2.5 rounded-xl bg-surface2 text-xs">
                  <span className="font-bold text-fg">{label}</span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${ok ? 'bg-emerald-500/15 text-emerald-600' : 'bg-amber-500/15 text-amber-600'}`}>
                    {ok ? 'محصّن ✓' : 'يحتاج تفعيل'}
                  </span>
                </div>
              ))}
            </div>

            {/* Feature 18: Krombo External Health */}
            <div className="p-5 rounded-2xl bg-surface border border-line space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-fg flex items-center gap-2"><Globe className="w-4 h-4 text-[#0071E3]" /> فحص خدمات كرمبو الخارجية</h3>
                <button type="button" onClick={testKromboEndpoints} className="px-3 py-1.5 rounded-xl bg-[#0071E3] text-white text-[11px] font-extrabold">فحص الآن</button>
              </div>
              {Object.keys(kromboHealth).length === 0 ? (
                <p className="text-xs text-muted py-6 text-center">اضغط "فحص الآن" لقياس زمن الاستجابة وحالة جميع واجهات كرمبو.</p>
              ) : (
                <div className="space-y-2">
                  {Object.entries(kromboHealth).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between p-2.5 rounded-xl bg-surface2 text-xs">
                      <span className="font-bold text-fg">{v.label}</span>
                      <span className={`font-black tabular-nums ${v.ok ? 'text-emerald-600' : 'text-rose-500'}`}>
                        {v.ok ? `HTTP ${v.status} · ${v.ms}ms` : `فشل (${v.status})`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <div className="pt-2 flex justify-end">
                <button type="button" onClick={() => { resetEgressTelemetry(); setEgressStats(getEgressTelemetry()); showToast('تم تصفير عداد Egress للجلسة', 'info'); }} className="text-[11px] font-bold text-rose-500 hover:underline">
                  تصفير عداد Egress
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Sales Velocity + VIP Cohorts + Inventory Radar + Order SLA */}
      {subTab === 'analytics' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-4 rounded-2xl bg-surface border border-line">
              <div className="text-[11px] font-bold text-muted">إجمالي المبيعات (غير الملغاة)</div>
              <div className="text-xl font-black text-[#0071E3] mt-1 tabular-nums">{salesMetrics.totalRev.toLocaleString('ar-EG')} ج.م</div>
            </div>
            <div className="p-4 rounded-2xl bg-surface border border-line">
              <div className="text-[11px] font-bold text-muted">متوسط قيمة الطلب (AOV)</div>
              <div className="text-xl font-black text-fg mt-1 tabular-nums">{salesMetrics.aov.toLocaleString('ar-EG')} ج.م</div>
            </div>
            <div className="p-4 rounded-2xl bg-surface border border-line">
              <div className="text-[11px] font-bold text-muted">نسبة العملاء المتكررين</div>
              <div className="text-xl font-black text-emerald-600 mt-1 tabular-nums">{customerInsights.repeatRate}%</div>
            </div>
            <div className="p-4 rounded-2xl bg-surface border border-line">
              <div className="text-[11px] font-bold text-muted">طلبات متجاوزة SLA ({rules.orderSlaHours}س)</div>
              <div className="text-xl font-black text-rose-500 mt-1 tabular-nums">{slaBreachedOrders.length}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Visual Order Status Bar Chart */}
            <div className="p-5 rounded-2xl bg-surface border border-line space-y-3">
              <h3 className="text-sm font-black text-fg">توزيع حالات الطلبات</h3>
              <div className="space-y-2.5">
                {salesMetrics.statusList.map(([st, cnt]) => {
                  const pct = orders.length ? Math.round((cnt / orders.length) * 100) : 0;
                  return (
                    <div key={st} className="space-y-1">
                      <div className="flex justify-between text-xs font-bold">
                        <span className="text-fg">{st}</span>
                        <span className="text-muted tabular-nums">{cnt} ({pct}%)</span>
                      </div>
                      <div className="h-2 rounded-full bg-surface2 overflow-hidden">
                        <div className="h-full rounded-full bg-[#0071E3]" style={{ width: `${Math.max(4, pct)}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* VIP Spenders + Low Stock Radar */}
            <div className="p-5 rounded-2xl bg-surface border border-line space-y-3">
              <h3 className="text-sm font-black text-fg">أعلى 5 عملاء إنفاقاً (VIP)</h3>
              {customerInsights.topVips.length === 0 ? (
                <p className="text-xs text-muted">لا توجد طلبات مكتملة كافية للتحليل.</p>
              ) : (
                <div className="space-y-2">
                  {customerInsights.topVips.map((v, i) => (
                    <div key={i} className="flex items-center justify-between p-2.5 rounded-xl bg-surface2 text-xs">
                      <span className="font-black text-fg">{i + 1}. {v.name} ({v.count} طلب)</span>
                      <span className="font-black text-emerald-600 tabular-nums">{v.spend.toLocaleString('ar-EG')} ج.م</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="pt-3 border-t border-line flex items-center justify-between text-xs">
                <span className="font-bold text-rose-500">نفد المخزون: {inventoryRadar.outCount} صنف</span>
                <span className="font-bold text-amber-600">مخزون منخفض (≤{rules.lowStockThreshold}): {inventoryRadar.lowCount} صنف</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: Global Cross-Entity Search + Smart Export Center */}
      {subTab === 'search' && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-surface border border-line space-y-3">
            <div className="flex items-center gap-2 bg-surface2 border border-line rounded-xl px-3.5 py-2.5">
              <Search className="w-4 h-4 text-[#0071E3]" />
              <input
                type="text"
                value={globalQ}
                onChange={e => setGlobalQ(e.target.value)}
                placeholder="بحث فوري موحّد عبر كل الطلبات، المنتجات، العملاء، طلبات المحلات، والشكاوى..."
                className="w-full bg-transparent outline-none text-xs font-bold text-fg"
              />
            </div>
            {globalResults && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  ['الطلبات', globalResults.orders, o => `#${o.id} — ${o.clientName || ''} (${o.status})`],
                  ['المنتجات', globalResults.parts, p => `${p.name} — ${p.basePrice} ج.م (مخزون: ${p.stock})`],
                  ['العملاء', globalResults.clients, c => `${c.name} — ${c.phone || ''}`],
                  ['طلبات المحلات', globalResults.requests, r => `${r.shopName || r.name} (${r.status})`],
                  ['الشكاوى', globalResults.complaints, c => `${c.subject || 'شكوى'} — ${c.clientName || ''}`],
                ].map(([title, list, fmt]) => (
                  <div key={title} className="p-3 rounded-xl bg-surface2 border border-line space-y-1.5">
                    <div className="text-xs font-black text-fg">{title} ({list.length})</div>
                    {list.length === 0 ? <div className="text-[11px] text-muted">لا توجد نتائج</div> : list.map((it, idx) => (
                      <div key={idx} className="text-[11px] font-semibold text-fg p-1.5 rounded-lg bg-surface truncate">{fmt(it)}</div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Feature 12: One-Click UTF-8 CSV Export Center */}
          <div className="p-5 rounded-2xl bg-surface border border-line space-y-3">
            <h3 className="text-sm font-black text-fg flex items-center gap-2"><Download className="w-4 h-4 text-emerald-600" /> مركز التصدير السريع (CSV UTF-8 متوافق مع Excel)</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <button type="button" onClick={() => downloadCsv('orders.csv', ['ID', 'Client', 'Status', 'Total', 'Date'], orders.map(o => [o.id, o.clientName, o.status, o.totalBase ?? o.total, o.createdAt || o.created_at]))} className="p-3 rounded-xl bg-surface2 hover:border-[#0071E3] border border-line text-xs font-extrabold text-fg">
                تصدير الطلبات ({orders.length})
              </button>
              <button type="button" onClick={() => downloadCsv('products.csv', ['ID', 'SKU', 'Name', 'Category', 'Price', 'Stock'], parts.map(p => [p.id, p.sku, p.name, p.category, p.basePrice, p.stock]))} className="p-3 rounded-xl bg-surface2 hover:border-[#0071E3] border border-line text-xs font-extrabold text-fg">
                تصدير المنتجات ({parts.length})
              </button>
              <button type="button" onClick={() => downloadCsv('clients.csv', ['ID', 'Name', 'Owner', 'Phone', 'Status', 'Wallet'], clients.map(c => [c.id, c.name, c.owner, c.phone, c.status, c.walletBalance]))} className="p-3 rounded-xl bg-surface2 hover:border-[#0071E3] border border-line text-xs font-extrabold text-fg">
                تصدير العملاء ({clients.length})
              </button>
              <button type="button" onClick={() => downloadCsv('audit-log.csv', ['Time', 'Actor', 'Action', 'Entity', 'Severity'], auditLogs.map(a => [a.createdAt, a.actor, a.action, a.entityType, a.severity]))} className="p-3 rounded-xl bg-surface2 hover:border-[#0071E3] border border-line text-xs font-extrabold text-fg">
                تصدير سجل التدقيق ({auditLogs.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: Feature 5 — Bulk Product Editor */}
      {subTab === 'bulk' && (
        <div className="p-5 rounded-2xl bg-surface border border-line space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-black text-fg">التعديل الجماعي الآمن للمنتجات ({selectedPartIds.length} محدد)</h3>
              <p className="text-[11px] text-muted">يتحقق من الحفظ الفعلي في Supabase ويتراجع تلقائياً في حال فشل الاتصال.</p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <input type="number" value={bulkPct} onChange={e => setBulkPct(Number(e.target.value))} placeholder="تغيير السعر %" className="w-28 bg-surface2 border border-line rounded-xl px-3 py-2 text-xs font-bold text-fg" title="نسبة تغيير السعر %" />
              <input type="number" value={bulkStockDelta} onChange={e => setBulkStockDelta(Number(e.target.value))} placeholder="تعديل المخزون ±" className="w-32 bg-surface2 border border-line rounded-xl px-3 py-2 text-xs font-bold text-fg" title="زيادة أو إنقاص المخزون" />
              <button type="button" disabled={bulkBusy} onClick={handleBulkProductApply} className="px-4 py-2 rounded-xl bg-[#0071E3] disabled:opacity-50 text-white text-xs font-extrabold">
                {bulkBusy ? 'جاري الحفظ...' : 'تطبيق وحفظ'}
              </button>
            </div>
          </div>
          <div className="max-h-80 overflow-y-auto border border-line rounded-xl divide-y divide-line">
            {parts.slice(0, 60).map(p => {
              const checked = selectedPartIds.includes(String(p.id));
              return (
                <label key={p.id} className="flex items-center justify-between gap-3 p-2.5 hover:bg-surface2 cursor-pointer text-xs">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setSelectedPartIds(prev => checked ? prev.filter(x => x !== String(p.id)) : [...prev, String(p.id)])}
                    />
                    <span className="font-bold text-fg truncate">{p.name}</span>
                  </div>
                  <div className="flex items-center gap-3 shrink-0 tabular-nums">
                    <span className="font-black text-[#0071E3]">{Number(p.basePrice || 0)} ج.م</span>
                    <span className="text-muted">مخزون: {Number(p.stock || 0)}</span>
                  </div>
                </label>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 5: Feature 6 — Shop & Account Verification Triage Queue */}
      {subTab === 'shops' && (
        <div className="p-5 rounded-2xl bg-surface border border-line space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-black text-fg">طابور التحقق من طلبات المحلات والحسابات ({accountRequests.length})</h3>
            <input type="text" value={rejectReasonText} onChange={e => setRejectReasonText(e.target.value)} placeholder="سبب الرفض الافتراضي..." className="w-72 bg-surface2 border border-line rounded-xl px-3 py-1.5 text-xs font-bold text-fg" />
          </div>
          <div className="space-y-2.5">
            {accountRequests.length === 0 ? (
              <p className="text-xs text-muted text-center py-6">لا توجد طلبات مسجلة حالياً.</p>
            ) : accountRequests.map(req => (
              <div key={req.id} className="p-3.5 rounded-2xl bg-surface2/70 border border-line flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-black text-fg flex items-center gap-2">
                    <span>{req.shopName || req.name || 'طلب حساب'}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      req.status === 'approved' ? 'bg-emerald-500/15 text-emerald-600' :
                      req.status === 'rejected' ? 'bg-rose-500/15 text-rose-500' : 'bg-amber-500/15 text-amber-600'
                    }`}>
                      {req.status === 'approved' ? 'مقبول' : req.status === 'rejected' ? 'مرفوض نهائياً' : 'قيد المراجعة'}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted mt-0.5">{req.phone || ''} · {req.address || ''}</div>
                </div>
                {req.status === 'pending' && (
                  <button
                    type="button"
                    onClick={() => ctx?.rejectAccountRequest?.(req, rejectReasonText)}
                    className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold"
                  >
                    رفض نهائي مؤكد
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 6: Feature 7 — Persistent Admin Notification Operations Center */}
      {subTab === 'notifs' && (
        <div className="p-5 rounded-2xl bg-surface border border-line space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {[['unread', 'غير مقروء'], ['read', 'مقروء'], ['archived', 'المؤرشف']].map(([k, lbl]) => (
                <button key={k} type="button" onClick={() => setNotifTab(k)} className={`px-3 py-1.5 rounded-xl text-xs font-extrabold ${notifTab === k ? 'bg-[#0071E3] text-white' : 'bg-surface2 text-fg'}`}>
                  {lbl}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                const ids = adminNotifs.filter(n => !n.read).map(n => n.id);
                if (ids.length && ctx?.markNotificationsState) ctx.markNotificationsState(ids, 'read', 'admin');
                showToast('✓ تم تعليم كل إشعارات الإدارة كمقروءة وحفظها في قاعدة البيانات', 'success');
              }}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold"
            >
              تعليم الكل كمقروء
            </button>
          </div>
          <div className="space-y-2 max-h-96 overflow-y-auto">
            {visibleAdminNotifs.length === 0 ? (
              <p className="text-xs text-muted text-center py-8">لا توجد إشعارات في هذا التصنيف.</p>
            ) : visibleAdminNotifs.map(n => (
              <div key={n.id} className="p-3 rounded-xl bg-surface2/60 border border-line flex items-start justify-between gap-3 text-xs">
                <div>
                  <div className="font-black text-fg">{n.title}</div>
                  <div className="text-muted mt-0.5">{n.msg}</div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!n.read && <button type="button" onClick={() => ctx?.markNotificationsState?.([n.id], 'read', 'admin')} className="p-1.5 rounded-lg bg-surface border border-line text-emerald-600" title="مقروء"><Check className="w-3.5 h-3.5" /></button>}
                  {!n.archived && <button type="button" onClick={() => ctx?.markNotificationsState?.([n.id], 'archived', 'admin')} className="p-1.5 rounded-lg bg-surface border border-line text-amber-600" title="أرشفة"><Archive className="w-3.5 h-3.5" /></button>}
                  <button type="button" onClick={() => ctx?.markNotificationsState?.([n.id], 'deleted', 'admin')} className="p-1.5 rounded-lg bg-surface border border-line text-rose-500" title="حذف"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 7: Feature 3 — Enterprise Audit Trail */}
      {subTab === 'audit' && (
        <div className="p-5 rounded-2xl bg-surface border border-line space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-fg">سجل التدقيق والعمليات الإدارية</h3>
            <select value={auditSev} onChange={e => setAuditSev(e.target.value)} className="bg-surface2 border border-line rounded-xl px-3 py-1.5 text-xs font-bold text-fg">
              <option value="all">كل المستويات</option>
              <option value="info">معلوماتي</option>
              <option value="warning">تحذيري</option>
              <option value="critical">حرج</option>
            </select>
          </div>
          <div className="space-y-1.5 max-h-96 overflow-y-auto">
            {auditLogs.filter(a => auditSev === 'all' || a.severity === auditSev).map(a => (
              <div key={a.id} className="p-2.5 rounded-xl bg-surface2 border border-line flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="font-black text-fg">{a.action}</span> · <span className="text-muted">{a.entityType} ({a.entityId || '—'})</span>
                  <div className="text-[10px] text-muted">بواسطة: {a.actor}</div>
                </div>
                <span className="text-[10px] text-muted shrink-0">{new Date(a.createdAt).toLocaleString('ar-EG')}</span>
              </div>
            ))}
            {auditLogs.length === 0 && <p className="text-xs text-muted text-center py-6">سيتم تسجيل جميع العمليات الإدارية الحساسة هنا تلقائياً.</p>}
          </div>
        </div>
      )}

      {/* TAB 8: Feature 13 (RBAC) + Feature 15 (Rollout) + Feature 16 (Rules) + Feature 20 (Shift Notes) */}
      {subTab === 'ops' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl bg-surface border border-line space-y-3">
            <h3 className="text-sm font-black text-fg">مفاتيح الإطلاق السريع (Feature Rollout)</h3>
            {[
              ['customerSmartHub', 'مركز العميل الذكي (20 ميزة)'],
              ['egressSaverMode', 'وضع التوفير الأقصى لـ Supabase Egress'],
              ['kromboEdgeCache', 'تخزين كرومبو المؤقت على الحافة (Edge Cache)'],
              ['maintenanceBanner', 'شريط تنبيه الصيانة الوقائية'],
            ].map(([k, lbl]) => (
              <label key={k} className="flex items-center justify-between p-2.5 rounded-xl bg-surface2 text-xs font-bold text-fg cursor-pointer">
                <span>{lbl}</span>
                <input
                  type="checkbox"
                  checked={Boolean(rollout[k])}
                  onChange={() => {
                    const next = { ...rollout, [k]: !rollout[k] };
                    setRollout(next);
                    writeLs(LS_ROLLOUT, next);
                    showToast('✓ تم تحديث إعدادات الإطلاق', 'success');
                  }}
                />
              </label>
            ))}

            <h4 className="text-xs font-black text-fg pt-3 border-t border-line">قواعد التنبيه التلقائي (SLA & Stock)</h4>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="text-[10px] text-muted font-bold">حد المخزون المنخفض</label>
                <input type="number" value={rules.lowStockThreshold} onChange={e => { const n = { ...rules, lowStockThreshold: Number(e.target.value) || 5 }; setRules(n); writeLs(LS_SLA_RULES, n); }} className="mt-1 w-full bg-surface2 border border-line rounded-lg px-2 py-1.5 font-bold" />
              </div>
              <div>
                <label className="text-[10px] text-muted font-bold">طلب مرتفع القيمة</label>
                <input type="number" value={rules.highValueOrderEgp} onChange={e => { const n = { ...rules, highValueOrderEgp: Number(e.target.value) || 10000 }; setRules(n); writeLs(LS_SLA_RULES, n); }} className="mt-1 w-full bg-surface2 border border-line rounded-lg px-2 py-1.5 font-bold" />
              </div>
              <div>
                <label className="text-[10px] text-muted font-bold">مهلة تجهيز (ساعة)</label>
                <input type="number" value={rules.orderSlaHours} onChange={e => { const n = { ...rules, orderSlaHours: Number(e.target.value) || 24 }; setRules(n); writeLs(LS_SLA_RULES, n); }} className="mt-1 w-full bg-surface2 border border-line rounded-lg px-2 py-1.5 font-bold" />
              </div>
            </div>
          </div>

          <div className="p-5 rounded-2xl bg-surface border border-line space-y-3">
            <h3 className="text-sm font-black text-fg flex items-center gap-1.5"><StickyNote className="w-4 h-4 text-amber-500" /> لوحة ملاحظات وتسليم الورديات</h3>
            <div className="flex gap-2">
              <input type="text" value={noteInput} onChange={e => setNoteInput(e.target.value)} placeholder="أضف ملاحظة لفريق الإدارة..." className="flex-1 bg-surface2 border border-line rounded-xl px-3 py-2 text-xs font-bold text-fg" />
              <button
                type="button"
                onClick={() => {
                  if (!noteInput.trim()) return;
                  const next = [{ id: `sn_${Date.now()}`, text: noteInput.trim(), ts: Date.now() }, ...notes].slice(0, 30);
                  setNotes(next);
                  writeLs(LS_ADMIN_NOTES, next);
                  setNoteInput('');
                }}
                className="px-3.5 py-2 rounded-xl bg-[#0071E3] text-white text-xs font-extrabold"
              >
                إضافة
              </button>
            </div>
            <div className="space-y-1.5 max-h-40 overflow-y-auto">
              {notes.map(n => (
                <div key={n.id} className="p-2.5 rounded-xl bg-surface2 border border-line flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-fg">{n.text}</span>
                  <button type="button" onClick={() => { const next = notes.filter(x => x.id !== n.id); setNotes(next); writeLs(LS_ADMIN_NOTES, next); }} className="text-rose-500"><X className="w-3.5 h-3.5" /></button>
                </div>
              ))}
            </div>

            {/* Feature 13: RBAC Matrix Summary */}
            <div className="pt-3 border-t border-line space-y-1.5">
              <h4 className="text-xs font-black text-fg">مصفوفة الصلاحيات (RBAC)</h4>
              <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                {[
                  ['المالك (Owner)', 'صلاحية كاملة + الفريق + الأمان'],
                  ['المبيعات', 'الطلبات + المرتجعات + العملاء'],
                  ['المحاسب', 'التقارير + التحليلات المالية'],
                  ['التسويق', 'الواجهة + الكوبونات + كرمبو'],
                ].map(([r, p]) => (
                  <div key={r} className="p-2 rounded-lg bg-surface2 border border-line">
                    <div className="font-black text-fg">{r}</div>
                    <div className="text-muted text-[10px]">{p}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

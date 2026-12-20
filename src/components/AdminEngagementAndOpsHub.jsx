import React, { useEffect, useMemo, useState } from 'react';
import {
  Star, MessageCircle, Bell, Package, Activity, FileText, Trash2, Check,
  RefreshCw, Plus, Download, Send, TrendingDown, Copy, Database
} from 'lucide-react';
import { ensureFreshAdminJwt } from '../lib/sbAuth.js';
import { useAdminSubTab } from '../lib/subViewUrl.js';
import { getEgressSnapshot, resetEgressTelemetry, subscribeEgressTelemetry } from '../lib/egressTelemetry.js';

export default function AdminEngagementAndOpsHub({
  sbUrl,
  sbKey,
  parts = [],
  orders = [],
  showToast,
  initialSubTab = 'reviews_qa',
  onClearClientCache = null,
}) {
  const [subTab, setSubTab] = useAdminSubTab(initialSubTab || 'reviews_qa', { valid: ['reviews_qa','price_alerts','bundles','notes_templates','turnover','egress'] });
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  // Data slices
  const [reviews, setReviews] = useState([]);
  const [questions, setQuestions] = useState([]);
  const [priceAlerts, setPriceAlerts] = useState([]);
  const [bundles, setBundles] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [orderNotes, setOrderNotes] = useState([]);
  const [egressSnap, setEgressSnap] = useState(getEgressSnapshot());

  // Form states
  const [replyDrafts, setReplyDrafts] = useState({});
  const [qaAnswerDrafts, setQaAnswerDrafts] = useState({});
  const [newBundleTitle, setNewBundleTitle] = useState('');
  const [newBundleSub, setNewBundleSub] = useState('');
  const [newBundleDisc, setNewBundleDisc] = useState(10);
  const [newBundlePartIds, setNewBundlePartIds] = useState([]);
  const [noteOrderId, setNoteOrderId] = useState('');
  const [noteText, setNoteText] = useState('');
  const [tplTitle, setTplTitle] = useState('');
  const [tplBody, setTplBody] = useState('');

  const base = String(sbUrl || '').replace(/\/+$/, '');
  const getHeaders = async (extra = {}) => {
    const jwt = base ? await ensureFreshAdminJwt(base, sbKey).catch(() => '') : '';
    return {
      apikey: sbKey,
      Authorization: `Bearer ${jwt || sbKey}`,
      'Content-Type': 'application/json',
      ...extra,
    };
  };

  useEffect(() => {
    return subscribeEgressTelemetry(setEgressSnap);
  }, []);

  const verifyMutationOk = async (res, fallbackMsg) => {
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      showToast(`${fallbackMsg}${txt ? ' (' + txt.slice(0, 90) + ')' : ''}`, 'error');
      return false;
    }
    const rows = await res.json().catch(() => []);
    if (!Array.isArray(rows) || rows.length === 0) {
      showToast('لم يؤكد السيرفر التعديل — تحقق من صلاحيات الأدمن وتشغيل SQL 47.', 'error');
      return false;
    }
    return true;
  };

  const loadTabData = async (target = subTab) => {
    if (!base || !sbKey) return;
    setLoading(true);
    setLoadError('');
    try {
      const headers = await getHeaders();
      const checkRes = (r) => {
        if (r.status === 404) setLoadError('بعض الجداول غير موجودة بعد — يرجى تشغيل sql/47_twenty_features_and_egress.sql في Supabase.');
        else if (r.status === 401 || r.status === 403) setLoadError('صلاحية الأدمن غير مفعلة لهذه القراءة — يرجى إعادة تسجيل الدخول.');
        return r.ok;
      };
      if (target === 'reviews_qa') {
        const [r1, r2] = await Promise.all([
          fetch(`${base}/rest/v1/product_reviews?select=id,part_id,part_name,reviewer_name,rating,comment,approved,admin_reply,created_at&order=created_at.desc&limit=100`, { headers }),
          fetch(`${base}/rest/v1/product_questions?select=id,part_id,part_name,asker_name,question,answer,published,created_at&order=created_at.desc&limit=100`, { headers }),
        ]);
        if (checkRes(r1)) setReviews(await r1.json());
        if (checkRes(r2)) setQuestions(await r2.json());
      } else if (target === 'price_alerts') {
        const r = await fetch(`${base}/rest/v1/product_price_drop_alerts?select=id,part_id,part_name,phone,client_name,current_price,target_price,notified,created_at&order=created_at.desc&limit=150`, { headers });
        if (checkRes(r)) setPriceAlerts(await r.json());
      } else if (target === 'bundles') {
        const r = await fetch(`${base}/rest/v1/product_bundles?select=id,title,subtitle,part_ids,discount_pct,active,sort_order&order=sort_order.asc&limit=50`, { headers });
        if (checkRes(r)) setBundles(await r.json());
      } else if (target === 'notes_templates') {
        const [r1, r2] = await Promise.all([
          fetch(`${base}/rest/v1/order_internal_notes?select=id,order_id,author,note,created_at&order=created_at.desc&limit=80`, { headers }),
          fetch(`${base}/rest/v1/admin_message_templates?select=id,title,category,body,sort_order&order=sort_order.asc&limit=50`, { headers }),
        ]);
        if (checkRes(r1)) setOrderNotes(await r1.json());
        if (checkRes(r2)) setTemplates(await r2.json());
      }
    } catch {
      setLoadError('تعذّر الاتصال بالسيرفر لتحميل البيانات.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTabData(subTab);
  }, [subTab, sbUrl, sbKey]);

  // Feature #17: Real Stock Turnover & Dead Stock Analyzer
  const turnoverData = useMemo(() => {
    const soldQty30 = {};
    const cutoff30 = Date.now() - 30 * 24 * 60 * 60 * 1000;
    for (const o of orders) {
      if (String(o.status || '').includes('ملغي')) continue;
      const ts = new Date(o.createdAt || o.created_at || 0).getTime();
      if (!ts || ts < cutoff30) continue;
      const items = Array.isArray(o.items) ? o.items : [];
      for (const it of items) {
        const pid = String(it.partId || it.id || '');
        if (!pid) continue;
        soldQty30[pid] = (soldQty30[pid] || 0) + (Number(it.qty) || 1);
      }
    }
    const rows = parts.map((p) => {
      const stock = Number(p.stock) || 0;
      const sold30 = soldQty30[String(p.id)] || 0;
      const dailyRate = sold30 / 30;
      const estDaysLeft = dailyRate > 0 ? Math.round(stock / dailyRate) : null;
      return { id: p.id, name: p.name, category: p.category, stock, sold30, estDaysLeft };
    });
    const critical = rows.filter((r) => r.estDaysLeft !== null && r.estDaysLeft <= 14).sort((a, b) => a.estDaysLeft - b.estDaysLeft);
    const deadStock = rows.filter((r) => r.stock > 0 && r.sold30 === 0).sort((a, b) => b.stock - a.stock);
    return { critical, deadStock, totalAnalyzed: rows.length };
  }, [parts, orders]);

  // Server mutations with strict representation check & honest error messages
  const approveReview = async (rv) => {
    const headers = await getHeaders({ Prefer: 'return=representation' });
    const res = await fetch(`${base}/rest/v1/product_reviews?id=eq.${encodeURIComponent(rv.id)}&select=id,approved,admin_reply`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ approved: !rv.approved, admin_reply: replyDrafts[rv.id] ?? rv.admin_reply ?? '' }),
    });
    if (!(await verifyMutationOk(res, 'فشل تحديث التقييم على السيرفر.'))) return;
    await loadTabData('reviews_qa');
    showToast('تم حفظ حالة التقييم على السيرفر ✓', 'success');
  };

  const deleteReview = async (id) => {
    const headers = await getHeaders({ Prefer: 'return=representation' });
    const res = await fetch(`${base}/rest/v1/product_reviews?id=eq.${encodeURIComponent(id)}&select=id`, { method: 'DELETE', headers });
    if (!(await verifyMutationOk(res, 'فشل حذف التقييم.'))) return;
    setReviews((prev) => prev.filter((x) => x.id !== id));
    showToast('تم حذف التقييم ✓', 'success');
  };

  const answerQuestion = async (q) => {
    const ans = (qaAnswerDrafts[q.id] ?? q.answer ?? '').trim();
    if (!ans) return showToast('اكتب الرد أولاً.', 'error');
    const headers = await getHeaders({ Prefer: 'return=representation' });
    const res = await fetch(`${base}/rest/v1/product_questions?id=eq.${encodeURIComponent(q.id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ answer: ans, published: true, answered_at: new Date().toISOString() }),
    });
    if (!(await verifyMutationOk(res, 'فشل حفظ الرد على السيرفر.'))) return;
    await loadTabData('reviews_qa');
    showToast('تم نشر الرد على السيرفر ✓', 'success');
  };

  const markPriceAlertNotified = async (al) => {
    const headers = await getHeaders({ Prefer: 'return=representation' });
    const res = await fetch(`${base}/rest/v1/product_price_drop_alerts?id=eq.${encodeURIComponent(al.id)}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ notified: !al.notified }),
    });
    if (!(await verifyMutationOk(res, 'فشل تحديث حالة التنبيه.'))) return;
    await loadTabData('price_alerts');
    showToast('تم تحديث التنبيه على السيرفر ✓', 'success');
  };

  const createBundle = async (e) => {
    e.preventDefault();
    if (!newBundleTitle.trim() || newBundlePartIds.length < 2) {
      return showToast('أدخل عنوان الباكدج واختر منتجين على الأقل.', 'error');
    }
    const headers = await getHeaders({ Prefer: 'return=representation' });
    const res = await fetch(`${base}/rest/v1/product_bundles`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title: newBundleTitle.trim(),
        subtitle: newBundleSub.trim(),
        part_ids: newBundlePartIds,
        discount_pct: Number(newBundleDisc) || 0,
        active: true,
      }),
    });
    if (!(await verifyMutationOk(res, 'فشل إنشاء الباكدج على السيرفر.'))) return;
    setNewBundleTitle('');
    setNewBundleSub('');
    setNewBundlePartIds([]);
    await loadTabData('bundles');
    showToast('تم حفظ الباكدج على السيرفر ✓', 'success');
  };

  const deleteBundle = async (id) => {
    const headers = await getHeaders({ Prefer: 'return=representation' });
    const res = await fetch(`${base}/rest/v1/product_bundles?id=eq.${encodeURIComponent(id)}`, { method: 'DELETE', headers });
    if (!(await verifyMutationOk(res, 'فشل حذف الباكدج.'))) return;
    setBundles((prev) => prev.filter((b) => b.id !== id));
    showToast('تم حذف الباكدج ✓', 'success');
  };

  const addOrderNote = async (e) => {
    e.preventDefault();
    if (!noteOrderId.trim() || !noteText.trim()) return;
    const headers = await getHeaders({ Prefer: 'return=representation' });
    const res = await fetch(`${base}/rest/v1/order_internal_notes`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ order_id: noteOrderId.trim(), note: noteText.trim(), author: 'admin' }),
    });
    if (!(await verifyMutationOk(res, 'فشل حفظ الملاحظة على السيرفر.'))) return;
    setNoteText('');
    await loadTabData('notes_templates');
    showToast('تم حفظ الملاحظة الداخلية على السيرفر ✓', 'success');
  };

  const saveMessageTemplate = async (e) => {
    e.preventDefault();
    if (!tplTitle.trim() || !tplBody.trim()) return;
    const id = 'tpl_' + Date.now();
    const headers = await getHeaders({ Prefer: 'resolution=merge-duplicates,return=representation' });
    const res = await fetch(`${base}/rest/v1/admin_message_templates`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ id, title: tplTitle.trim(), category: 'orders', body: tplBody.trim(), sort_order: templates.length + 1 }),
    });
    if (!(await verifyMutationOk(res, 'فشل حفظ القالب على السيرفر.'))) return;
    setTplTitle('');
    setTplBody('');
    await loadTabData('notes_templates');
    showToast('تم حفظ قالب واتساب على السيرفر ✓', 'success');
  };

  const exportDeadStockCsv = () => {
    const lines = ['id,name,category,stock,sold_30d'];
    turnoverData.deadStock.forEach((r) => {
      lines.push(`"${r.id}","${String(r.name || '').replace(/"/g, '""')}","${r.category || ''}",${r.stock},${r.sold30}`);
    });
    const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'elzoghbi-dead-stock.csv';
    a.click();
  };

  const TABS = [
    { id: 'reviews_qa', label: 'المراجعات والأسئلة', icon: Star },
    { id: 'price_alerts', label: 'تنبيهات نزول السعر', icon: Bell },
    { id: 'bundles', label: 'باكدجات التوفير', icon: Package },
    { id: 'notes_templates', label: 'ملاحظات الطلبات وقوالب واتساب', icon: FileText },
    { id: 'turnover', label: 'دوران المخزون والراكد', icon: TrendingDown },
    { id: 'egress', label: 'مراقب Egress والكاش الحي', icon: Activity },
  ];

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2 bg-surface border border-line rounded-2xl p-4">
        <div>
          <h3 className="text-base sm:text-lg font-black text-fg">مركز التفاعل والعمليات الذكي</h3>
          <p className="text-xs text-muted">إدارة المراجعات، الأسئلة، تنبيهات السعر، الباكدجات، دوران المخزون، ومراقبة Egress.</p>
        </div>
        <button type="button" onClick={() => loadTabData(subTab)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface2 border border-line text-xs font-extrabold text-fg">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> تحديث
        </button>
      </div>

      {loadError && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-xs font-bold text-amber-700 dark:text-amber-300">
          {loadError}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold transition ${
              subTab === t.id ? 'bg-[#0071E3] text-white' : 'bg-surface border border-line text-fg hover:bg-surface2'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" />
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      {/* TAB: Reviews & Q&A */}
      {subTab === 'reviews_qa' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-surface border border-line rounded-2xl p-4 space-y-3">
            <h4 className="text-sm font-black text-fg flex items-center gap-1.5"><Star className="w-4 h-4 text-amber-500" /> تقييمات المنتجات ({reviews.length})</h4>
            {reviews.length === 0 ? <div className="text-xs text-muted">لا توجد تقييمات مسجلة بعد.</div> : reviews.map((rv) => (
              <div key={rv.id} className="rounded-xl bg-surface2 border border-line p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-black text-fg">{rv.reviewer_name} • {rv.part_name}</span>
                  <span className="text-amber-500 font-black">{'★'.repeat(rv.rating)}</span>
                </div>
                {rv.comment && <p className="text-muted">{rv.comment}</p>}
                <input
                  value={replyDrafts[rv.id] ?? rv.admin_reply ?? ''}
                  onChange={(e) => setReplyDrafts((p) => ({ ...p, [rv.id]: e.target.value }))}
                  placeholder="رد الإدارة (اختياري)..."
                  className="w-full rounded-lg bg-surface border border-line px-2.5 py-1.5 text-xs text-fg"
                />
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => approveReview(rv)} className={`px-3 py-1 rounded-lg text-[11px] font-extrabold ${rv.approved ? 'bg-amber-500/20 text-amber-700' : 'bg-emerald-600 text-white'}`}>
                    {rv.approved ? 'إخفاء التقييم' : 'اعتماد ونشر'}
                  </button>
                  <button type="button" onClick={() => deleteReview(rv.id)} className="px-2.5 py-1 rounded-lg bg-rose-500/15 text-rose-600 text-[11px] font-extrabold">حذف</button>
                </div>
              </div>
            ))}
          </div>

          <div className="bg-surface border border-line rounded-2xl p-4 space-y-3">
            <h4 className="text-sm font-black text-fg flex items-center gap-1.5"><MessageCircle className="w-4 h-4 text-[#0071E3]" /> أسئلة العملاء ({questions.length})</h4>
            {questions.length === 0 ? <div className="text-xs text-muted">لا توجد أسئلة مسجلة بعد.</div> : questions.map((q) => (
              <div key={q.id} className="rounded-xl bg-surface2 border border-line p-3 space-y-2 text-xs">
                <div className="font-black text-fg">{q.asker_name} — <span className="text-[#0071E3]">{q.part_name}</span></div>
                <div className="text-muted">{q.question}</div>
                <div className="flex gap-2">
                  <input
                    value={qaAnswerDrafts[q.id] ?? q.answer ?? ''}
                    onChange={(e) => setQaAnswerDrafts((p) => ({ ...p, [q.id]: e.target.value }))}
                    placeholder="اكتب الرد لنشره..."
                    className="flex-1 rounded-lg bg-surface border border-line px-2.5 py-1.5 text-xs text-fg"
                  />
                  <button type="button" onClick={() => answerQuestion(q)} className="px-3 py-1.5 rounded-lg bg-[#0071E3] text-white text-[11px] font-extrabold">
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: Price Drop Alerts */}
      {subTab === 'price_alerts' && (
        <div className="bg-surface border border-line rounded-2xl p-4 space-y-3">
          <h4 className="text-sm font-black text-fg">سجل العملاء المهتمين بنزول السعر ({priceAlerts.length})</h4>
          {priceAlerts.length === 0 ? (
            <div className="text-xs text-muted">لا توجد طلبات تنبيه سعر مسجلة بعد.</div>
          ) : (
            <div className="divide-y divide-line">
              {priceAlerts.map((al) => (
                <div key={al.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-black text-fg">{al.part_name}</div>
                    <div className="text-muted">العميل: {al.client_name || 'زائر'} • الموبايل: <span className="font-mono font-bold text-fg">{al.phone}</span> • السعر وقت الطلب: {al.current_price} {al.target_price ? `• المستهدف: ${al.target_price}` : ''}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <a
                      href={`https://wa.me/2${String(al.phone || '').replace(/^0?/, '0')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-extrabold"
                    >
                      واتساب
                    </a>
                    <button
                      type="button"
                      onClick={() => markPriceAlertNotified(al)}
                      className={`px-3 py-1.5 rounded-lg font-extrabold ${al.notified ? 'bg-surface2 text-muted' : 'bg-[#0071E3] text-white'}`}
                    >
                      {al.notified ? 'تم التواصل ✓' : 'تحديد كتم التواصل'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB: Smart Bundles */}
      {subTab === 'bundles' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <form onSubmit={createBundle} className="bg-surface border border-line rounded-2xl p-4 space-y-3">
            <h4 className="text-sm font-black text-fg">إنشاء باكدج توفير جديد</h4>
            <input value={newBundleTitle} onChange={(e) => setNewBundleTitle(e.target.value)} placeholder="عنوان الباكدج" required className="w-full rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg" />
            <input value={newBundleSub} onChange={(e) => setNewBundleSub(e.target.value)} placeholder="وصف مختصر (اختياري)" className="w-full rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg" />
            <div>
              <label className="text-[11px] font-bold text-muted">نسبة الخصم %</label>
              <input type="number" min={0} max={70} value={newBundleDisc} onChange={(e) => setNewBundleDisc(e.target.value)} className="w-full rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg mt-1" />
            </div>
            <div>
              <label className="text-[11px] font-bold text-muted">اختر منتجات الباكدج (منتجين فأكثر):</label>
              <select
                onChange={(e) => {
                  const id = e.target.value;
                  if (id && !newBundlePartIds.includes(id)) setNewBundlePartIds((p) => [...p, id]);
                }}
                value=""
                className="w-full rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg mt-1"
              >
                <option value="">-- أضف منتجاً للباكدج --</option>
                {parts.slice(0, 150).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <div className="flex flex-wrap gap-1 mt-2">
                {newBundlePartIds.map((id) => {
                  const p = parts.find((x) => String(x.id) === String(id));
                  return (
                    <span key={id} className="px-2 py-0.5 rounded-full bg-surface2 border border-line text-[11px] font-bold text-fg inline-flex items-center gap-1">
                      {p?.name || id}
                      <button type="button" onClick={() => setNewBundlePartIds((prev) => prev.filter((x) => x !== id))} className="text-rose-500">×</button>
                    </span>
                  );
                })}
              </div>
            </div>
            <button type="submit" className="w-full py-2.5 rounded-xl bg-[#0071E3] text-white text-xs font-extrabold">حفظ الباكدج على السيرفر</button>
          </form>

          <div className="lg:col-span-2 space-y-2.5">
            {bundles.length === 0 ? (
              <div className="bg-surface border border-line rounded-2xl p-6 text-xs text-muted text-center">لا توجد باكدجات مسجلة حالياً.</div>
            ) : bundles.map((b) => (
              <div key={b.id} className="bg-surface border border-line rounded-2xl p-4 flex items-center justify-between gap-3 text-xs">
                <div>
                  <div className="font-black text-fg">{b.title} <span className="text-emerald-600">(خصم {b.discount_pct}%)</span></div>
                  <div className="text-muted mt-0.5">{(b.part_ids || []).length} منتجات • {b.subtitle}</div>
                </div>
                <button type="button" onClick={() => deleteBundle(b.id)} className="p-2 rounded-lg bg-rose-500/10 text-rose-600"><Trash2 className="w-4 h-4" /></button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: Order Internal Notes & WhatsApp Templates */}
      {subTab === 'notes_templates' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-surface border border-line rounded-2xl p-4 space-y-3">
            <h4 className="text-sm font-black text-fg">ملاحظات داخلية على الطلبات</h4>
            <form onSubmit={addOrderNote} className="space-y-2">
              <input value={noteOrderId} onChange={(e) => setNoteOrderId(e.target.value)} placeholder="رقم الطلب (مثال: INV-1024)" required className="w-full rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg" />
              <div className="flex gap-2">
                <input value={noteText} onChange={(e) => setNoteText(e.target.value)} placeholder="ملاحظة تشغيل داخلية (لا تظهر للعميل)..." required className="flex-1 rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg" />
                <button type="submit" className="px-4 py-2 rounded-xl bg-[#0071E3] text-white text-xs font-extrabold">حفظ</button>
              </div>
            </form>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {orderNotes.map((n) => (
                <div key={n.id} className="rounded-xl bg-surface2 border border-line p-2.5 text-xs">
                  <div className="font-black text-[#0071E3]">{n.order_id}</div>
                  <div className="text-fg mt-0.5">{n.note}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-surface border border-line rounded-2xl p-4 space-y-3">
            <h4 className="text-sm font-black text-fg">قوالب ردود واتساب الجاهزة (السيرفر)</h4>
            <form onSubmit={saveMessageTemplate} className="space-y-2">
              <input value={tplTitle} onChange={(e) => setTplTitle(e.target.value)} placeholder="عنوان القالب" required className="w-full rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg" />
              <textarea rows={2} value={tplBody} onChange={(e) => setTplBody(e.target.value)} placeholder="نص الرسالة — المتغيرات: {client_name}, {order_id}, {total}" required className="w-full rounded-xl bg-surface2 border border-line px-3 py-2 text-xs font-bold text-fg" />
              <button type="submit" className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold">+ حفظ قالب جديد</button>
            </form>
            <div className="space-y-2 max-h-60 overflow-y-auto">
              {templates.map((t) => (
                <div key={t.id} className="rounded-xl bg-surface2 border border-line p-2.5 text-xs flex items-start justify-between gap-2">
                  <div>
                    <div className="font-black text-fg">{t.title}</div>
                    <div className="text-muted mt-0.5">{t.body}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => { navigator.clipboard?.writeText(t.body); showToast('تم نسخ القالب ✓', 'success'); }}
                    className="p-1.5 rounded-lg bg-surface border border-line text-fg shrink-0"
                    title="نسخ القالب"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: Stock Turnover & Dead Stock Analyzer */}
      {subTab === 'turnover' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-surface border border-line rounded-2xl p-4 space-y-2.5">
              <h4 className="text-sm font-black text-rose-600">مخزون حرج (توقع نفاد تقديري ≤ 14 يوم)</h4>
              <p className="text-[11px] text-muted">محسوب تقديرياً من معدل البيع الفعلي خلال آخر 30 يوماً.</p>
              {turnoverData.critical.length === 0 ? (
                <div className="text-xs text-muted">لا توجد منتجات مهددة بالنفاد السريع حالياً.</div>
              ) : turnoverData.critical.slice(0, 12).map((r) => (
                <div key={r.id} className="flex items-center justify-between text-xs py-1.5 border-b border-line/60">
                  <span className="font-bold text-fg truncate max-w-[60%]">{r.name}</span>
                  <span className="text-rose-600 font-black">متبقي {r.stock} • ~{r.estDaysLeft} يوم (تقديري)</span>
                </div>
              ))}
            </div>

            <div className="bg-surface border border-line rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-black text-amber-600">المنتجات الراكدة (لم تُبع آخر 30 يوماً: {turnoverData.deadStock.length})</h4>
                <button type="button" onClick={exportDeadStockCsv} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface2 border border-line text-[11px] font-extrabold text-fg">
                  <Download className="w-3 h-3" /> CSV
                </button>
              </div>
              <div className="max-h-60 overflow-y-auto divide-y divide-line/60">
                {turnoverData.deadStock.slice(0, 15).map((r) => (
                  <div key={r.id} className="flex items-center justify-between text-xs py-1.5">
                    <span className="font-bold text-fg truncate max-w-[65%]">{r.name}</span>
                    <span className="text-muted font-bold">المخزون: {r.stock}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: Live Egress & Cache Telemetry */}
      {subTab === 'egress' && (
        <div className="bg-surface border border-line rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm sm:text-base font-black text-fg flex items-center gap-2">
                <Database className="w-4 h-4 text-[#0071E3]" />
                <span>مراقب استهلاك Supabase Egress والكاش الحي</span>
              </h4>
              <p className="text-xs text-muted">رصد فعلي لطلبات الجلسة الحالية وحجم البيانات المنقولة ونسبة إصابات الكاش.</p>
            </div>
            <div className="flex gap-2">
              {onClearClientCache && (
                <button type="button" onClick={onClearClientCache} className="px-3 py-1.5 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 text-xs font-extrabold">
                  تنظيف كاش الجداول
                </button>
              )}
              <button type="button" onClick={resetEgressTelemetry} className="px-3 py-1.5 rounded-xl bg-surface2 border border-line text-xs font-extrabold text-fg">
                تصفير العدّاد
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl bg-surface2 border border-line p-3">
              <div className="text-[11px] font-bold text-muted">طلبات الشبكة الفعلية</div>
              <div className="text-xl font-black text-fg mt-1">{egressSnap.networkRequests}</div>
            </div>
            <div className="rounded-xl bg-surface2 border border-line p-3">
              <div className="text-[11px] font-bold text-muted">إصابات الكاش</div>
              <div className="text-xl font-black text-emerald-600 mt-1">{egressSnap.cacheHits + egressSnap.dedupHits}</div>
            </div>
            <div className="rounded-xl bg-surface2 border border-line p-3">
              <div className="text-[11px] font-bold text-muted">نسبة التوفير (Hit Ratio)</div>
              <div className="text-xl font-black text-[#0071E3] mt-1">{egressSnap.hitRatioPct}%</div>
            </div>
            <div className="rounded-xl bg-surface2 border border-line p-3">
              <div className="text-[11px] font-bold text-muted">حجم البيانات (تقديري)</div>
              <div className="text-xl font-black text-fg mt-1">{egressSnap.kbTransferred} KB</div>
            </div>
          </div>

          {egressSnap.byTable.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-start">
                <thead>
                  <tr className="border-b border-line text-muted">
                    <th className="py-2 font-extrabold">الجدول / الدالة</th>
                    <th className="py-2 font-extrabold">طلبات شبكة</th>
                    <th className="py-2 font-extrabold">كاش</th>
                    <th className="py-2 font-extrabold">الحجم (KB)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/60">
                  {egressSnap.byTable.map((row) => (
                    <tr key={row.table}>
                      <td className="py-2 font-mono font-bold text-fg">{row.table}</td>
                      <td className="py-2 font-bold text-fg">{row.requests}</td>
                      <td className="py-2 font-bold text-emerald-600">{row.cacheHits}</td>
                      <td className="py-2 font-mono font-bold text-fg">{row.kb} KB</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

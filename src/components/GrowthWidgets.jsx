import React, { useState, useMemo, useEffect } from 'react';
import {
  computeOrderRiskScore,
  segmentCustomers,
  computeSalesPeakHeatmap,
  buildSupplierPoDraft
} from '../lib/smartCommerce.js';
import { computePartnerInstallments } from '../lib/storeConfig.js';

// ---------------------------------------------------------------------------
// 1. Public Order Tracking Modal (Idea #10 — backed by track_customer_order RPC)
// ---------------------------------------------------------------------------
const ORDER_STEPS = ['جديد', 'قيد التجهيز', 'تم الشحن', 'مكتمل'];

export function OrderTrackingModal({ open, onClose, sbCallRpcJson, localOrders = [], showToast }) {
  const [orderId, setOrderId] = useState('');
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  if (!open) return null;

  const handleTrack = async (e) => {
    e.preventDefault();
    const cleanId = orderId.trim();
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    if (cleanId.length < 3 || cleanPhone.length < 10) {
      setErrorMsg('اكتب رقم الطلب ورقم الموبايل (11 رقم) بشكل صحيح.');
      return;
    }
    setLoading(true);
    setErrorMsg('');
    setResult(null);
    try {
      const rpcRes = sbCallRpcJson
        ? await sbCallRpcJson('track_customer_order', { p_order_id: cleanId, p_phone: cleanPhone })
        : null;
      if (rpcRes && rpcRes.ok && rpcRes.order) {
        setResult(rpcRes.order);
      } else if (rpcRes && rpcRes.reason === 'rate_limited') {
        setErrorMsg('تم تجاوز عدد محاولات الاستعلام — حاول مرة أخرى بعد دقائق.');
      } else {
        // Fallback for a logged-in client viewing their own already-loaded
        // orders if SQL 44 is pending — phone must still match the order,
        // exactly like the server RPC. Knowing an invoice number is not enough.
        const localHit = (localOrders || []).find(o => {
          if (String(o.id || '').toLowerCase() !== cleanId.toLowerCase()) return false;
          const orderPhone = String(o.clientPhone || o.client_phone || o.phone || '').replace(/[^0-9]/g, '');
          return orderPhone.length >= 10 && orderPhone === cleanPhone;
        });
        if (localHit) {
          setResult({
            id: localHit.id,
            status: localHit.status,
            created_at: localHit.createdAt || localHit.created_at,
            total: localHit.total,
            delivery_fee: localHit.deliveryFeeBase || 0,
            payment_method: localHit.paymentMethod || '',
            items_count: Array.isArray(localHit.items) ? localHit.items.length : 0
          });
        } else {
          setErrorMsg('لم يتم العثور على طلب مطابق لهذا الرقم والموبايل. تأكد من البيانات وحاول مرة أخرى.');
        }
      }
    } catch {
      setErrorMsg('تعذر الاتصال بالسيرفر الآن — حاول مرة أخرى.');
      showToast && showToast('تعذر الاتصال بخدمة تتبع الطلبات', 'error');
    } finally {
      setLoading(false);
    }
  };

  const activeIdx = result ? ORDER_STEPS.findIndex(s => String(result.status || '').includes(s)) : -1;

  return (
    <div dir="rtl" className="fixed inset-0 z-[90] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-md rounded-3xl bg-surface border border-line shadow-2xl p-5 sm:p-6 elz-modal-enter" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-extrabold text-fg">📦 تتبع طلبك لحظة بلحظة</h3>
            <p className="text-xs text-muted mt-0.5">أدخل رقم الفاتورة ورقم الموبايل المسجل بالطلب</p>
          </div>
          <button type="button" onClick={onClose} className="w-8 h-8 rounded-full bg-surface2 text-muted hover:text-fg font-bold">✕</button>
        </div>

        <form onSubmit={handleTrack} className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-muted mb-1">رقم الطلب / الفاتورة</label>
            <input
              type="text"
              value={orderId}
              onChange={e => setOrderId(e.target.value)}
              placeholder="مثال: INV-123456"
              className="w-full px-3.5 py-2.5 rounded-xl border border-line bg-surface2 text-fg text-sm font-bold"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-muted mb-1">رقم الموبايل</label>
            <input
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="01xxxxxxxxx"
              className="w-full px-3.5 py-2.5 rounded-xl border border-line bg-surface2 text-fg text-sm font-bold"
              required
            />
          </div>
          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs font-bold">
              {errorMsg}
            </div>
          )}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-[#0071E3] hover:bg-[#0077ED] text-white font-extrabold text-sm transition disabled:opacity-60"
          >
            {loading ? 'جاري البحث في السيرفر...' : '🔍 عرض حالة الطلب'}
          </button>
        </form>

        {result && (
          <div className="mt-5 pt-4 border-t border-line space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-mono font-bold text-muted">{result.id}</span>
              <span className="px-2.5 py-1 rounded-full bg-[#0071E3]/15 text-[#0071E3] dark:text-[#2997FF] font-extrabold">
                {result.status}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 pt-1">
              {ORDER_STEPS.map((step, i) => {
                const done = activeIdx >= i;
                return (
                  <div key={step} className="text-center">
                    <div className={`h-1.5 rounded-full mb-1.5 transition-all ${done ? 'bg-[#0071E3]' : 'bg-surface2'}`} />
                    <span className={`text-[10px] font-bold ${done ? 'text-fg' : 'text-muted'}`}>{step}</span>
                  </div>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs bg-surface2/70 rounded-2xl p-3">
              <div><span className="text-muted">التاريخ:</span> <strong className="text-fg">{result.created_at || '—'}</strong></div>
              <div><span className="text-muted">الأصناف:</span> <strong className="text-fg">{result.items_count || 1}</strong></div>
              <div><span className="text-muted">الدفع:</span> <strong className="text-fg">{result.payment_method || '—'}</strong></div>
              <div><span className="text-muted">الإجمالي:</span> <strong className="text-[#0071E3] dark:text-[#2997FF]">{Number(result.total || 0).toLocaleString()} ج.م</strong></div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Egyptian Installment Preview Box (Idea #6)
// ---------------------------------------------------------------------------
export function InstallmentPreviewBox({ priceEgp, partners = [] }) {
  const [expanded, setExpanded] = useState(false);
  // Section 8.1: Hidden until at least one active admin-managed partner exists.
  const plans = useMemo(() => computePartnerInstallments(priceEgp, partners), [priceEgp, partners]);
  if (plans.length === 0) return null;
  const lowest = plans.reduce((a, b) => (a.monthly < b.monthly ? a : b), plans[0]);

  return (
    <div dir="rtl" className="rounded-2xl border border-line bg-surface2/60 p-3 mt-3">
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs font-bold text-fg">
          💳 قسّطها ابتداءً من <span className="text-[#0071E3] dark:text-[#2997FF] font-black">{lowest.monthly.toLocaleString()} ج.م/شهر</span>
        </div>
        <button
          type="button"
          onClick={() => setExpanded(v => !v)}
          className="text-[11px] font-extrabold text-[#0071E3] dark:text-[#2997FF] hover:underline"
        >
          {expanded ? 'إخفاء الخطط' : 'عرض خطط التقسيط'}
        </button>
      </div>
      {expanded && (
        <>
        <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
          {plans.map(p => (
            <div key={p.id} className="rounded-xl border border-line bg-surface p-2.5 text-xs space-y-1">
              <div className="flex items-center justify-between gap-2">
                <div className="font-extrabold text-fg">{p.name} ({p.months} شهر)</div>
                <div className="font-black text-[#0071E3] dark:text-[#2997FF]">
                  {p.monthly.toLocaleString()} ج.م/شهر
                </div>
              </div>
              <div className="text-[10px] text-muted flex flex-wrap gap-x-2">
                <span>المقدم: {p.downPayment.toLocaleString()} ج.م ({p.downPaymentPct}%)</span>
                <span>• الإجمالي: <b className="text-fg">{p.totalCost.toLocaleString()} ج.م</b></span>
                {p.totalInterest > 0 && <span>• الفارق عن الكاش: +{p.totalInterest.toLocaleString()} ج.م ({p.ratePct}%)</span>}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-2 text-[10px] text-muted">
          إفصاح إجمالي التكلفة: الأرقام محسوبة وفق شروط الشركاء المعتمدة في لوحة التحكم وتخضع لموافقة جهة التمويل.
        </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Price Drop Alert Box (Idea #3 — backed by submit_product_price_drop_alert RPC)
// ---------------------------------------------------------------------------
export function PriceDropAlertBox({ part, currentPrice, currentClient, sbCallRpcJson, showToast }) {
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(currentClient?.phone || '');
  const [targetPrice, setTargetPrice] = useState('');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  if (!part) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const cleanPhone = phone.replace(/[^0-9]/g, '');
    if (cleanPhone.length < 10) {
      showToast && showToast('اكتب رقم موبايل صحيح (11 رقم) عشان نسجل اهتمامك بالمنتج.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const res = sbCallRpcJson
        ? await sbCallRpcJson('submit_product_price_drop_alert', {
            p_part_id: String(part.id),
            p_phone: cleanPhone,
            p_target_price: targetPrice ? Number(targetPrice) : null,
            p_name: currentClient?.name || ''
          })
        : null;
      if (res && res.ok) {
        setSaved(true);
        showToast && showToast(res.already_registered ? 'رقمك مسجل بالفعل لمتابعة سعر هذا المنتج.' : '🔔 تم تسجيل اهتمامك بسعر المنتج بنجاح!', 'success');
      } else if (res && res.reason === 'rate_limited') {
        showToast && showToast('تم تجاوز عدد المحاولات المسموح — حاول لاحقاً.', 'warning');
      } else {
        showToast && showToast('تعذر تسجيل الطلب حالياً — حاول مرة أخرى بعد قليل.', 'error');
      }
    } finally {
      setSaving(false);
    }
  };

  if (saved) {
    return (
      <div className="mt-2 px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
        ✅ سجلنا اهتمامك بـ"{part.name}" — تابع سعر المنتج على المتجر أو كلمنا واتساب لأحدث سعر.
      </div>
    );
  }

  return (
    <div dir="rtl" className="mt-2">
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="text-xs font-bold text-muted hover:text-[#0071E3] dark:hover:text-[#2997FF] transition flex items-center gap-1.5"
        >
          <span>📉</span>
          <span>سجّل اهتمامي لو سعر المنتج نزل</span>
        </button>
      ) : (
        <form onSubmit={handleSubmit} className="p-3 rounded-2xl border border-line bg-surface2/70 space-y-2">
          <div className="text-xs font-extrabold text-fg">📉 تنبيه نزول السعر</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
              placeholder="رقم الواتساب (01xxxxxxxxx)"
              className="px-3 py-2 rounded-xl border border-line bg-surface text-fg text-xs font-bold"
              required
            />
            <input
              type="number"
              min={1}
              value={targetPrice}
              onChange={e => setTargetPrice(e.target.value)}
              placeholder={`السعر المستهدف (الحالي ${Math.round(currentPrice || 0)})`}
              className="px-3 py-2 rounded-xl border border-line bg-surface text-fg text-xs font-bold"
            />
          </div>
          <div className="flex items-center gap-2">
            <button type="submit" disabled={saving} className="px-3.5 py-1.5 rounded-xl bg-[#0071E3] text-white text-xs font-extrabold">
              {saving ? 'جاري الحفظ...' : 'تسجيل الاهتمام'}
            </button>
            <button type="button" onClick={() => setOpen(false)} className="px-3 py-1.5 rounded-xl text-xs font-bold text-muted">
              إلغاء
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Admin Operations Intelligence Panel (Ideas #17, #18, #19, #20 + Audit Log)
// ---------------------------------------------------------------------------
export function AdminOpsIntelligencePanel({ orders = [], parts = [], clients = [], returnsList = [], sbCallRpcJson, readAdminAuditLog, showToast }) {
  const [subView, setSubView] = useState('risk');
  const [serverAuditRows, setServerAuditRows] = useState([]);
  const [auditLoading, setAuditLoading] = useState(false);

  const riskyOrders = useMemo(() => {
    return (orders || [])
      .filter(o => o && !/مكتمل|ملغ|مرفوض/i.test(String(o.status || '')))
      .map(o => ({ order: o, risk: computeOrderRiskScore(o, orders, returnsList) }))
      .filter(x => x.risk.score > 0)
      .sort((a, b) => b.risk.score - a.risk.score)
      .slice(0, 20);
  }, [orders, returnsList]);

  const segments = useMemo(() => segmentCustomers(clients, orders), [clients, orders]);
  const heatmap = useMemo(() => computeSalesPeakHeatmap(orders), [orders]);
  const poDraft = useMemo(() => buildSupplierPoDraft(parts), [parts]);

  useEffect(() => {
    if (subView !== 'audit' || !sbCallRpcJson) return;
    let alive = true;
    setAuditLoading(true);
    sbCallRpcJson('get_admin_audit_events', { p_limit: 80 })
      .then(rows => {
        if (!alive) return;
        if (Array.isArray(rows) && rows.length > 0) {
          setServerAuditRows(rows);
        } else if (typeof readAdminAuditLog === 'function') {
          setServerAuditRows(readAdminAuditLog() || []);
        }
      })
      .catch(() => {
        if (alive && typeof readAdminAuditLog === 'function') {
          setServerAuditRows(readAdminAuditLog() || []);
        }
      })
      .finally(() => { if (alive) setAuditLoading(false); });
    return () => { alive = false; };
  }, [subView, sbCallRpcJson, readAdminAuditLog]);

  const openWa = (phone, text) => {
    const clean = String(phone || '').replace(/[^0-9]/g, '');
    if (clean.length < 10) return;
    const wa = clean.startsWith('0') ? `2${clean}` : clean;
    window.open(`https://wa.me/${wa}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  return (
    <div dir="rtl" className="rounded-3xl border border-line bg-surface p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-extrabold text-fg">🧠 مركز ذكاء التشغيل والأمان</h3>
          <p className="text-xs text-muted">بيانات حقيقية 100% من طلبات ومخزون وعملاء المتجر</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'risk', label: `🛡️ مخاطر الطلبات (${riskyOrders.length})` },
            { id: 'segments', label: '👥 شرائح العملاء' },
            { id: 'heatmap', label: '🔥 ذروة المبيعات' },
            { id: 'po', label: `📦 طلب شراء المورد (${poDraft.items.length})` },
            { id: 'audit', label: '📋 سجل التدقيق' }
          ].map(t => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubView(t.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold transition ${
                subView === t.id ? 'bg-[#0071E3] text-white' : 'bg-surface2 text-muted hover:text-fg'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {subView === 'risk' && (
        <div className="space-y-2">
          {riskyOrders.length === 0 ? (
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
              ✅ لا توجد طلبات مفتوحة بمؤشرات مخاطرة حالياً.
            </div>
          ) : (
            riskyOrders.map(({ order, risk }) => (
              <div key={order.id} className="p-3 rounded-2xl border border-line bg-surface2/50 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-extrabold text-fg">{order.id}</span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                      risk.level === 'high' ? 'bg-rose-500/15 text-rose-500' : 'bg-amber-500/15 text-amber-500'
                    }`}>
                      {risk.label} ({risk.score}/100)
                    </span>
                    <span className="text-xs text-muted">{order.clientName || 'زائر'} · {Number(order.total || 0).toLocaleString()} ج.م</span>
                  </div>
                  <ul className="mt-1 text-[11px] text-muted list-disc list-inside">
                    {risk.reasons.map((r, i) => <li key={i}>{r}</li>)}
                  </ul>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {subView === 'segments' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { key: 'vip', title: '💎 VIP', list: segments.vip, msg: 'أهلاً بك يا عميلنا المميز في ELZOGHBI MARKET! لدينا عروض حصرية خاصة لعملاء VIP هذا الأسبوع.' },
            { key: 'repeat', title: '🔄 متكرر', list: segments.repeat, msg: 'شكراً لثقتك الدائمة في ELZOGHBI MARKET! وصلتنا تشكيلة جديدة من القطع الأصلية.' },
            { key: 'fresh', title: '✨ جديد', list: segments.fresh, msg: 'أهلاً بك في ELZOGHBI MARKET! يسعدنا مساعدتك في أول طلب لك.' },
            { key: 'dormant', title: '😴 خامل (+45 يوم)', list: segments.dormant, msg: 'وحشتنا في ELZOGHBI MARKET! راجع أحدث العروض والأسعار المحدثة الآن.' }
          ].map(seg => (
            <div key={seg.key} className="rounded-2xl border border-line bg-surface2/50 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-fg">{seg.title}</span>
                <span className="px-2 py-0.5 rounded-full bg-surface text-xs font-black text-[#0071E3]">{seg.list.length}</span>
              </div>
              <div className="max-h-44 overflow-y-auto space-y-1.5">
                {seg.list.slice(0, 8).map(c => (
                  <div key={c.id} className="flex items-center justify-between text-[11px] bg-surface rounded-xl px-2.5 py-1.5">
                    <div className="truncate">
                      <div className="font-bold text-fg truncate">{c.name || c.shopName || 'عميل'}</div>
                      <div className="text-[10px] text-muted">{c._orderCount} طلب · {Math.round(c._totalSpent).toLocaleString()} ج.م</div>
                    </div>
                    {c.phone && (
                      <button
                        type="button"
                        onClick={() => openWa(c.phone, seg.msg)}
                        className="px-2 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-bold shrink-0"
                      >
                        واتساب
                      </button>
                    )}
                  </div>
                ))}
                {seg.list.length === 0 && <div className="text-[11px] text-muted">لا يوجد عملاء في هذه الشريحة حالياً.</div>}
              </div>
            </div>
          ))}
        </div>
      )}

      {subView === 'heatmap' && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-right border-collapse">
            <thead>
              <tr className="text-muted border-b border-line">
                <th className="py-2 px-2">اليوم</th>
                <th className="py-2 px-2">صباحاً (6-12)</th>
                <th className="py-2 px-2">ظهراً (12-18)</th>
                <th className="py-2 px-2">مساءً (18-24)</th>
                <th className="py-2 px-2">ليلاً (0-6)</th>
                <th className="py-2 px-2">الإجمالي</th>
              </tr>
            </thead>
            <tbody>
              {heatmap.days.map(d => (
                <tr key={d.dayIdx} className="border-b border-line/50">
                  <td className="py-2 px-2 font-bold text-fg">{d.dayName}</td>
                  {d.slots.map(s => {
                    const intensity = heatmap.maxSlotOrders > 0 ? s.orders / heatmap.maxSlotOrders : 0;
                    const bg = intensity > 0.66 ? 'bg-[#0071E3] text-white' : intensity > 0.33 ? 'bg-[#0071E3]/40 text-fg' : intensity > 0 ? 'bg-[#0071E3]/15 text-fg' : 'bg-surface2/40 text-muted';
                    return (
                      <td key={s.id} className="py-1.5 px-1.5">
                        <div className={`rounded-lg px-2 py-1 text-center font-bold ${bg}`}>
                          {s.orders}
                        </div>
                      </td>
                    );
                  })}
                  <td className="py-2 px-2 font-black text-fg">{d.totalOrders} ({Math.round(d.totalRevenue).toLocaleString()} ج.م)</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {subView === 'po' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-muted">
              أصناف تحت حد النواقص: <strong className="text-fg">{poDraft.items.length}</strong> · إجمالي قطع مقترحة: <strong className="text-fg">{poDraft.totalUnits}</strong> · تكلفة تقديرية: <strong className="text-[#0071E3]">{poDraft.totalEstimatedCost.toLocaleString()} ج.م</strong>
            </div>
            {poDraft.items.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(poDraft.whatsappText);
                  showToast && showToast('📋 تم نسخ مسودة طلب الشراء للمورد بنجاح!', 'success');
                }}
                className="px-3.5 py-1.5 rounded-xl bg-amber-500 text-slate-950 font-extrabold text-xs"
              >
                📋 نسخ مسودة طلب الشراء لواتساب المورد
              </button>
            )}
          </div>
          {poDraft.items.length === 0 ? (
            <div className="p-4 rounded-2xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 text-xs font-bold">
              ✅ جميع الأصناف فوق حد النواقص حالياً.
            </div>
          ) : (
            <div className="max-h-60 overflow-y-auto space-y-1.5">
              {poDraft.items.slice(0, 25).map(r => (
                <div key={r.id} className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-surface2/60 border border-line">
                  <div className="truncate">
                    <span className="font-bold text-fg">{r.name}</span>
                    {r.sku && <span className="text-[10px] font-mono text-muted mr-2">[{r.sku}]</span>}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="text-rose-500 font-bold">متبقي: {r.currentStock}</span>
                    <span className="px-2 py-0.5 rounded-lg bg-[#0071E3]/15 text-[#0071E3] font-black">اطلب: {r.suggestedQty}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {subView === 'audit' && (
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {auditLoading && <div className="text-xs text-muted">جاري تحميل سجل التدقيق من السيرفر...</div>}
          {!auditLoading && serverAuditRows.length === 0 && (
            <div className="text-xs text-muted">لا توجد أحداث تدقيق مسجلة بعد.</div>
          )}
          {serverAuditRows.slice(0, 50).map((ev, idx) => (
            <div key={ev.id || idx} className="flex flex-wrap items-center justify-between gap-2 text-xs p-2.5 rounded-xl bg-surface2/60 border border-line">
              <div className="flex items-center gap-2">
                <span className={`px-2 py-0.5 rounded-md text-[10px] font-black ${
                  ev.severity === 'warn' || ev.severity === 'error' ? 'bg-rose-500/15 text-rose-500' : 'bg-[#0071E3]/15 text-[#0071E3]'
                }`}>{ev.action}</span>
                <span className="font-bold text-fg">{ev.entity_type || ev.entityType}</span>
                <span className="font-mono text-[10px] text-muted">{ev.entity_id || ev.entityId}</span>
              </div>
              <div className="text-[10px] text-muted">
                {ev.actor || 'admin'} · {String(ev.created_at || ev.ts || '').slice(0, 19).replace('T', ' ')}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

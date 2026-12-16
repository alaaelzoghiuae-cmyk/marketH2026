import React, { useEffect, useMemo, useState } from 'react';
import { Bell, CheckCircle2, Clock, Flame, Package, Plus, ShoppingCart, Sparkles, Trash2, AlertTriangle, X } from 'lucide-react';
import { evaluateBundleSelection, getActiveFlashPriceForPart } from '../lib/storeConfig.js';
import { isWebPushConfigured, isWebPushSupported, subscribeToWebPush } from '../lib/webPushClient.js';

/**
 * Section 8.13: Live countdown badge + stock cap display for active flash offers.
 */
export function FlashOfferBadgeAndTimer({ part, flashOffers = [], formatMoney }) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const flash = useMemo(() => getActiveFlashPriceForPart(part, flashOffers, nowMs), [part, flashOffers, nowMs]);

  useEffect(() => {
    if (!flash || !flash.remainingMs) return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [Boolean(flash)]);

  if (!flash) return null;

  const totalSec = Math.max(0, Math.floor(flash.remainingMs / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  const pad = (n) => String(n).padStart(2, '0');

  return (
    <div dir="rtl" className="rounded-xl bg-rose-500/10 border border-rose-500/30 px-2.5 py-1.5 text-[11px] space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-black text-rose-600 dark:text-rose-400 flex items-center gap-1">
          <Flame className="w-3.5 h-3.5" />
          <span>عرض فلاش (-{flash.savingsPct}%)</span>
        </span>
        {flash.remainingMs > 0 && (
          <span className="font-mono font-black text-fg flex items-center gap-1">
            <Clock className="w-3 h-3 text-rose-500" />
            {pad(hrs)}:{pad(mins)}:{pad(secs)}
          </span>
        )}
      </div>
      <div className="flex items-center justify-between text-[10px]">
        <span className="font-extrabold text-fg">
          السعر الآن: {formatMoney ? formatMoney(flash.flashPrice) : `${flash.flashPrice} ج.م`}
          <span className="line-through text-muted mr-1.5">
            {formatMoney ? formatMoney(flash.originalPrice) : `${flash.originalPrice} ج.م`}
          </span>
        </span>
        {Number.isFinite(flash.remainingStock) && (
          <span className="font-bold text-amber-600 dark:text-amber-400">
            متبقي {flash.remainingStock} قطعة بالعرض
          </span>
        )}
      </div>
    </div>
  );
}

/**
 * Section 8.11: Customer Build-Your-Bundle interactive modal
 * with Section 5 compatibility check, stock check per item, and dynamic bundle discount.
 */
export function CustomerBundleBuilderModal({
  open,
  onClose,
  parts = [],
  models = [],
  compatEntries = [],
  siteSettings = {},
  onAddBundleToCart,
  formatMoney,
  showToast
}) {
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState([]);

  const discountRules = useMemo(() => {
    const rules = siteSettings?.bundleDiscountRules;
    return Array.isArray(rules) && rules.length > 0
      ? rules
      : [
          { id: 'b2', minItems: 2, type: 'percent', value: 0, label: 'خصم باقة قطعتين (حسب إعدادات المتجر)', active: false }
        ];
  }, [siteSettings?.bundleDiscountRules]);

  const evaluation = useMemo(
    () => evaluateBundleSelection(selectedIds, parts, models, compatEntries, discountRules),
    [selectedIds, parts, models, compatEntries, discountRules]
  );

  const availableParts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (parts || [])
      .filter((p) => p && !p.hidden && Number(p.basePrice || 0) > 0)
      .filter((p) => !q || String(p.name || '').toLowerCase().includes(q) || String(p.category || '').toLowerCase().includes(q))
      .slice(0, 40);
  }, [parts, search]);

  if (!open) return null;

  const togglePart = (id) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleConfirm = () => {
    if (!evaluation.allInStock) {
      showToast && showToast('تأكد أن كل القطع المختارة متوفرة في المخزن أولاً.', 'warning');
      return;
    }
    if (onAddBundleToCart) {
      onAddBundleToCart(evaluation);
    }
    setSelectedIds([]);
    onClose && onClose();
  };

  return (
    <div dir="rtl" className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3">
      <div className="bg-surface border border-line rounded-3xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="p-4 border-b border-line flex items-center justify-between">
          <div>
            <h3 className="text-base font-black text-fg flex items-center gap-2">
              <Package className="w-5 h-5 text-accent-text" />
              <span>اصنع باقتك بنفسك (مع فحص التوافق والمخزن)</span>
            </h3>
            <p className="text-[11px] text-muted">اختر قطعتين أو أكثر وسيتم فحص التوافق والمخزون تلقائياً.</p>
          </div>
          <button type="button" onClick={onClose} className="p-2 rounded-xl bg-surface2 text-muted hover:text-fg">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 overflow-y-auto space-y-4 flex-1">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="ابحث عن شاشة، بطارية، جراب، شاحن..."
            className="w-full px-3 py-2 rounded-xl bg-surface2 border border-line text-xs text-fg"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-60 overflow-y-auto">
            {availableParts.map((p) => {
              const selected = selectedIds.includes(p.id);
              const outOfStock = Boolean(p.soldOut) || Number(p.stock || 0) <= 0;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={outOfStock}
                  onClick={() => togglePart(p.id)}
                  className={`p-2.5 rounded-xl border text-right transition flex items-center justify-between gap-2 ${
                    selected
                      ? 'border-accent bg-accent/10'
                      : 'border-line bg-surface2/50 hover:border-accent/50'
                  } ${outOfStock ? 'opacity-45 cursor-not-allowed' : ''}`}
                >
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-fg truncate">{p.name}</div>
                    <div className="text-[10px] text-muted">
                      {p.category} · {outOfStock ? 'نفد' : `متاح (${p.stock})`}
                    </div>
                  </div>
                  <div className="text-left shrink-0">
                    <div className="text-xs font-black text-accent-text">
                      {formatMoney ? formatMoney(p.basePrice) : `${p.basePrice} ج.م`}
                    </div>
                    <span className="text-[10px] font-bold text-muted">{selected ? '✓ مضاف' : '+ أضف'}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Compatibility & Summary Box */}
          {evaluation.itemCount > 0 && (
            <div className="bg-surface2 border border-line rounded-2xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-fg">القطع المختارة ({evaluation.itemCount})</span>
                <button type="button" onClick={() => setSelectedIds([])} className="text-[11px] text-rose-500 font-bold flex items-center gap-1">
                  <Trash2 className="w-3 h-3" /> مسح
                </button>
              </div>
              {evaluation.compatNotes.map((note, idx) => (
                <div
                  key={idx}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1.5 ${
                    evaluation.compatibilityStatus === 'compatible'
                      ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      : 'bg-amber-500/10 text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {evaluation.compatibilityStatus === 'compatible' ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
                  <span>{note}</span>
                </div>
              ))}
              <div className="flex items-center justify-between pt-2 border-t border-line">
                <span className="text-muted">المجموع قبل الخصم:</span>
                <span className="font-bold text-fg">{formatMoney ? formatMoney(evaluation.subtotal) : `${evaluation.subtotal} ج.م`}</span>
              </div>
              {evaluation.discountAmount > 0 && (
                <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400 font-extrabold">
                  <span>خصم الباقة:</span>
                  <span>-{formatMoney ? formatMoney(evaluation.discountAmount) : `${evaluation.discountAmount} ج.م`}</span>
                </div>
              )}
              <div className="flex items-center justify-between text-sm font-black text-fg">
                <span>الإجمالي النهائي للباقة:</span>
                <span className="text-accent-text">{formatMoney ? formatMoney(evaluation.finalTotal) : `${evaluation.finalTotal} ج.م`}</span>
              </div>
            </div>
          )}
        </div>

        <div className="p-4 border-t border-line flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-surface2 text-fg text-xs font-bold">
            إغلاق
          </button>
          <button
            type="button"
            disabled={!evaluation.allInStock}
            onClick={handleConfirm}
            className="px-5 py-2 rounded-xl bg-go text-go-ink text-xs font-black disabled:opacity-40 flex items-center gap-1.5"
          >
            <ShoppingCart className="w-4 h-4" />
            <span>إضافة الباقة للسلة</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Section 8.14: Web Push Notification opt-in banner (gracefully hidden until VAPID configured).
 */
export function WebPushOptInBanner({ siteSettings = {}, currentClient = null, showToast }) {
  const [topics, setTopics] = useState(['price_drop', 'order_status']);
  const [busy, setBusy] = useState(false);
  const [subscribed, setSubscribed] = useState(false);

  if (!isWebPushConfigured(siteSettings) || !isWebPushSupported()) return null;

  const toggleTopic = (t) => {
    setTopics((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  };

  const handleSubscribe = async () => {
    setBusy(true);
    try {
      const res = await subscribeToWebPush({
        siteSettings,
        topics,
        clientId: currentClient?.id || null,
        clientPhone: currentClient?.phone || ''
      });
      if (res.ok) {
        setSubscribed(true);
        showToast && showToast('✓ تم تفعيل إشعارات المتصفح بنجاح!', 'success');
      } else {
        showToast && showToast('تعذر تفعيل الإشعارات — تأكد من السماح للإشعارات من المتصفح.', 'warning');
      }
    } finally {
      setBusy(false);
    }
  };

  if (subscribed) {
    return (
      <div dir="rtl" className="rounded-2xl bg-emerald-500/10 border border-emerald-500/25 px-3.5 py-2.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
        <CheckCircle2 className="w-4 h-4" />
        <span>إشعارات انخفاض السعر وحالة الطلب مفعّلة على جهازك.</span>
      </div>
    );
  }

  return (
    <div dir="rtl" className="rounded-2xl bg-surface2 border border-line p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="space-y-1">
        <div className="font-black text-fg flex items-center gap-1.5">
          <Bell className="w-4 h-4 text-accent-text" />
          <span>فعّل إشعارات المتصفح الفورية</span>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-muted">
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={topics.includes('price_drop')} onChange={() => toggleTopic('price_drop')} />
            <span>انخفاض الأسعار</span>
          </label>
          <label className="flex items-center gap-1 cursor-pointer">
            <input type="checkbox" checked={topics.includes('order_status')} onChange={() => toggleTopic('order_status')} />
            <span>حالة الطلبات</span>
          </label>
        </div>
      </div>
      <button
        type="button"
        disabled={busy || topics.length === 0}
        onClick={handleSubscribe}
        className="px-4 py-2 rounded-xl bg-accent text-accent-ink font-extrabold disabled:opacity-40"
      >
        {busy ? 'جاري التفعيل...' : 'تفعيل الإشعارات'}
      </button>
    </div>
  );
}

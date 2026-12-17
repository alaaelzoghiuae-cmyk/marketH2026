import React, { useState, useEffect, useMemo } from 'react';
import {
  Clock, Scale, Sparkles, Search, SlidersHorizontal, Heart, PackageCheck,
  FileText, Compass, History, Truck, Bell, BellRing, Bookmark, HelpCircle,
  MessageSquareHeart, Calculator, Smartphone, Share2, Eye, X, Check,
  Trash2, Archive, ShoppingCart, Copy, ArrowLeftRight, Star, ChevronDown
} from 'lucide-react';
import { optimizeSupabaseImageUrl } from '../lib/reliabilityEngine.js';
import { formatNotificationTime } from '../lib/notificationTime.js';

/**
 * ELZOGHBI Market — Customer Smart Suite (v27)
 * Implements 20 genuinely new, functional customer-facing features connected to real
 * catalog, cart, orders, notifications, and device context.
 */

const LS_RECENT = 'elzoghbi_c27_recent_v1';
const LS_COMPARE = 'elzoghbi_c27_compare_v1';
const LS_HISTORY = 'elzoghbi_c27_activity_v1';
const LS_ALERTS = 'elzoghbi_c27_price_alerts_v1';
const LS_BUNDLES = 'elzoghbi_c27_saved_carts_v1';
const LS_DEVICE = 'elzoghbi_c27_my_device_v1';
const LS_FEEDBACK = 'elzoghbi_c27_feedback_v1';
const LS_COMFORT = 'elzoghbi_c27_comfort_v1';
const LS_SEARCH_HIST = 'elzoghbi_c27_search_hist_v1';

const readJson = (k, fallback) => {
  try {
    const v = JSON.parse(window.localStorage.getItem(k) || 'null');
    return v ?? fallback;
  } catch { return fallback; }
};
const writeJson = (k, v) => {
  try { window.localStorage.setItem(k, JSON.stringify(v)); } catch {}
};

// Feature 1 & 10 helper: track recently viewed product & activity
export function trackCustomerProductView(part) {
  if (!part || !part.id) return;
  const recent = readJson(LS_RECENT, []).filter(x => x.id !== part.id);
  recent.unshift({
    id: part.id,
    name: part.name || '',
    sku: part.sku || '',
    category: part.category || '',
    image: part.image || '',
    basePrice: Number(part.basePrice ?? part.base_price ?? 0),
    stock: Number(part.stock ?? 0),
    viewedAt: Date.now()
  });
  writeJson(LS_RECENT, recent.slice(0, 16));

  const act = readJson(LS_HISTORY, []);
  act.unshift({ id: `act_${Date.now()}`, type: 'view', label: `عاينت: ${part.name}`, ts: Date.now() });
  writeJson(LS_HISTORY, act.slice(0, 50));
}

const SMART_FAQ_ITEMS = [
  { q: 'ما هي مدة الشحن للمحافظات؟', a: 'الشحن داخل الدقهلية ودمياط وبورسعيد خلال 24 ساعة، وباقي المحافظات خلال 24 إلى 72 ساعة بتغليف آمن ضد الكسر.', cat: 'شحن' },
  { q: 'هل يمكن معاينة القطعة قبل الاستلام؟', a: 'نعم، متاح المعاينة الكاملة للقطعة والتأكد من جودتها وتوافقها قبل الدفع والاستلام.', cat: 'ضمان' },
  { q: 'كيف أحصل على أسعار الجملة للمحلات والفنيين؟', a: 'سجّل حساب محل أو فني صيانة من صفحة الحساب، وبعد موافقة الإدارة تتفعل تلقائياً قائمة أسعار الجملة والحد الائتماني.', cat: 'جملة' },
  { q: 'ما سياسة الاستبدال والمرتجعات؟', a: 'يمكن تقديم طلب مرتجع أو استبدال من صفحة حسابك مع إرفاق صور القطعة خلال فترة الضمان الموضحة على كل صنف.', cat: 'مرتجعات' },
  { q: 'كيف أستخدم خدمات كرومبو الشغلانة؟', a: 'افتح قسم كرومبو الشغلانة من الشريط العلوي لمقارنة الموبايلات، فحص النصب، رادار الأسعار، وحاسبة التقسيط مجاناً.', cat: 'كرومبو' },
  { q: 'كيف أتابع حالة طلبي خطوة بخطوة؟', a: 'من مركز العميل الذكي أو صفحة حسابي يظهر شريط التتبع المباشر لكل طلب من الاستلام حتى التسليم.', cat: 'طلبات' },
];

export default function CustomerSmartSuite({ ctx, open, onClose }) {
  const parts = Array.isArray(ctx?.parts) ? ctx.parts : [];
  const orders = Array.isArray(ctx?.orders) ? ctx.orders : [];
  // The app cart is an id->entry map, not an array; cartSummary.items is the
  // array shape this suite expects (the raw ctx.cart read was always []).
  const cart = Array.isArray(ctx?.cart) ? ctx.cart
    : (Array.isArray(ctx?.cartSummary?.items)
      ? ctx.cartSummary.items.map(i => ({ partId: i.part?.id, id: i.part?.id, name: i.part?.name || '', qty: i.qty || 1, unitPriceBase: Number(i.priceInfo?.baseEgpPrice ?? i.part?.basePrice ?? 0), basePrice: Number(i.part?.basePrice ?? 0) }))
      : []);
  const models = Array.isArray(ctx?.models) ? ctx.models : [];
  const notifications = Array.isArray(ctx?.notifications) ? ctx.notifications : [];
  const currentClient = ctx?.currentClient || null;
  // The app exposes favorites as favoritePartIds (the old ctx.favorites key
  // never existed, so the favorites counter was permanently 0).
  const favorites = Array.isArray(ctx?.favorites) ? ctx.favorites
    : (Array.isArray(ctx?.favoritePartIds) ? ctx.favoritePartIds : []);
  const showToast = ctx?.showToast || (() => {});

  const [tab, setTab] = useState('dashboard');
  const [localRecent] = useState(() => readJson(LS_RECENT, []));
  const [recentCleared, setRecentCleared] = useState(false);
  // trackCustomerProductView was never wired into the product page, so the
  // local list stayed empty; fall back to the app's own recently-viewed ids.
  const recentItems = recentCleared ? [] : (localRecent.length ? localRecent
    : (Array.isArray(ctx?.recentlyViewedIds) ? ctx.recentlyViewedIds : [])
        .map(id => parts.find(p => String(p.id) === String(id)))
        .filter(Boolean)
        .map(p => ({ id: p.id, name: p.name || '', sku: p.sku || '', category: p.category || '', image: p.image || '', basePrice: Number(p.basePrice ?? 0), stock: Number(p.stock ?? 0), viewedAt: 0 }))
        .slice(0, 16));
  const [compareIds, setCompareIds] = useState(() => readJson(LS_COMPARE, []));
  const [activityLog, setActivityLog] = useState(() => readJson(LS_HISTORY, []));
  const [priceAlerts, setPriceAlerts] = useState(() => readJson(LS_ALERTS, []));
  const [savedBundles, setSavedBundles] = useState(() => readJson(LS_BUNDLES, []));
  const [myDevice, setMyDevice] = useState(() => readJson(LS_DEVICE, ''));
  const [comfort, setComfort] = useState(() => readJson(LS_COMFORT, { fontScale: 'normal', highContrast: false, density: 'comfortable' }));
  const [searchHist, setSearchHist] = useState(() => readJson(LS_SEARCH_HIST, []));

  // Interactive inputs
  const [smartQuery, setSmartQuery] = useState('');
  const [filterInStock, setFilterInStock] = useState(true);
  const [filterMaxPrice, setFilterMaxPrice] = useState(0);
  const [filterSort, setFilterSort] = useState('relevance');
  const [notifFilter, setNotifFilter] = useState('all'); // all | unread | read | archived
  const [alertPartId, setAlertPartId] = useState('');
  const [alertTargetPrice, setAlertTargetPrice] = useState('');
  const [bundleName, setBundleName] = useState('');
  const [faqQuery, setFaqQuery] = useState('');
  const [fbStars, setFbStars] = useState(5);
  const [fbText, setFbText] = useState('');
  const [bulkQty, setBulkQty] = useState(10);
  const [bulkUnitPrice, setBulkUnitPrice] = useState(250);

  // Apply Feature 20: Reading comfort & accessibility preferences to document
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.fontScale = comfort.fontScale || 'normal';
    document.documentElement.dataset.highContrast = comfort.highContrast ? 'true' : 'false';
    document.documentElement.dataset.gridDensity = comfort.density || 'comfortable';
    writeJson(LS_COMFORT, comfort);
  }, [comfort]);

  const logActivity = (type, label) => {
    const next = [{ id: `act_${Date.now()}`, type, label, ts: Date.now() }, ...activityLog].slice(0, 50);
    setActivityLog(next);
    writeJson(LS_HISTORY, next);
  };

  // Client-scoped orders & notifications
  const myOrders = useMemo(() => {
    if (!currentClient) return [];
    return orders.filter(o => String(o.clientId || o.client_id) === String(currentClient.id));
  }, [orders, currentClient]);

  const myNotifs = useMemo(() => {
    const cid = currentClient ? String(currentClient.id) : '';
    return notifications.filter(n => {
      if (!n) return false;
      if (n.target === 'admin') return false;
      if (cid && n.clientId && String(n.clientId) !== cid) return false;
      return true;
    });
  }, [notifications, currentClient]);

  const filteredNotifs = useMemo(() => {
    if (notifFilter === 'unread') return myNotifs.filter(n => !n.read && !n.archived);
    if (notifFilter === 'read') return myNotifs.filter(n => n.read && !n.archived);
    if (notifFilter === 'archived') return myNotifs.filter(n => n.archived);
    return myNotifs.filter(n => !n.archived);
  }, [myNotifs, notifFilter]);

  // Feature 4 & 5: Intelligent Search + Multi-Facet Filter
  const normAr = (s) => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
  const discoveredParts = useMemo(() => {
    const q = normAr(smartQuery);
    const dev = normAr(myDevice);
    let list = parts.filter(p => {
      if (!p) return false;
      const stk = Number(p.stock ?? 0);
      if (filterInStock && (stk <= 0 || p.soldOut || p.sold_out)) return false;
      const price = Number(p.basePrice ?? p.base_price ?? 0);
      if (filterMaxPrice > 0 && price > filterMaxPrice) return false;
      if (q) {
        const hay = normAr(`${p.name} ${p.sku} ${p.category} ${p.qualityGrade || ''}`);
        if (!q.split(/\s+/).every(w => hay.includes(w))) return false;
      } else if (dev && tab === 'discover') {
        const hay = normAr(`${p.name} ${p.category}`);
        if (!hay.includes(dev)) return false;
      }
      return true;
    });
    if (filterSort === 'price_asc') list = [...list].sort((a, b) => Number(a.basePrice || 0) - Number(b.basePrice || 0));
    if (filterSort === 'price_desc') list = [...list].sort((a, b) => Number(b.basePrice || 0) - Number(a.basePrice || 0));
    if (filterSort === 'stock_desc') list = [...list].sort((a, b) => Number(b.stock || 0) - Number(a.stock || 0));
    return list.slice(0, 24);
  }, [parts, smartQuery, myDevice, filterInStock, filterMaxPrice, filterSort, tab]);

  // Feature 2: Comparison list
  const compareParts = useMemo(() => {
    const idSet = new Set(compareIds);
    return parts.filter(p => idSet.has(String(p.id))).slice(0, 4);
  }, [parts, compareIds]);

  const toggleCompare = (partId) => {
    const id = String(partId);
    setCompareIds(prev => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter(x => x !== id) : [...prev, id].slice(-4);
      writeJson(LS_COMPARE, next);
      showToast(exists ? 'تمت الإزالة من المقارنة' : '✓ تمت الإضافة للمقارنة الذكية', 'info');
      return next;
    });
  };

  // Feature 9: Smart Recommendations based on cart / myDevice / recent
  const recommendations = useMemo(() => {
    const cartIds = new Set(cart.map(c => String(c.partId || c.id)));
    const dev = normAr(myDevice);
    const scored = parts
      .filter(p => p && !cartIds.has(String(p.id)) && Number(p.stock || 0) > 0 && !p.soldOut)
      .map(p => {
        let score = 0;
        if (dev && normAr(p.name).includes(dev)) score += 50;
        if (Number(p.stock || 0) >= 10) score += 10;
        if (recentItems.some(r => r.category && r.category === p.category)) score += 25;
        return { p, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map(x => x.p);
    return scored;
  }, [parts, cart, myDevice, recentItems]);

  // Feature 7: Availability tier helper
  const stockBadge = (p) => {
    const stk = Number(p?.stock ?? 0);
    if (stk <= 0 || p?.soldOut) return { label: 'نفد المخزون', cls: 'bg-rose-500/15 text-rose-600 dark:text-rose-400' };
    if (stk <= 3) return { label: `آخر ${stk} قطع`, cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300' };
    if (stk <= 10) return { label: `كمية محدودة (${stk})`, cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300' };
    return { label: `متوفر بوفرة (${stk})`, cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' };
  };

  // Feature 13: Add price alert
  const handleAddPriceAlert = (e) => {
    e.preventDefault();
    const target = Number(alertTargetPrice);
    const part = parts.find(p => String(p.id) === String(alertPartId));
    if (!part || !target || target <= 0) {
      showToast('اختر منتجاً وأدخل السعر المستهدف الصحيح', 'warning');
      return;
    }
    const next = [{
      id: `pa_${Date.now()}`,
      partId: part.id,
      partName: part.name,
      currentPrice: Number(part.basePrice || 0),
      targetPrice: target,
      createdAt: new Date().toISOString()
    }, ...priceAlerts.filter(a => String(a.partId) !== String(part.id))].slice(0, 30);
    setPriceAlerts(next);
    writeJson(LS_ALERTS, next);
    setAlertTargetPrice('');
    logActivity('alert', `تنبيه سعر لـ ${part.name} عند ${target} ج.م`);
    showToast('✓ تم حفظ تنبيه انخفاض السعر بنجاح', 'success');
  };

  // Feature 14: Save cart bundle
  const handleSaveBundle = () => {
    if (cart.length === 0) { showToast('السلة فارغة حالياً', 'warning'); return; }
    const name = bundleName.trim() || `طلبية محفوظة #${savedBundles.length + 1}`;
    const next = [{ id: `bnd_${Date.now()}`, name, items: cart, createdAt: new Date().toISOString() }, ...savedBundles].slice(0, 12);
    setSavedBundles(next);
    writeJson(LS_BUNDLES, next);
    setBundleName('');
    logActivity('bundle', `حفظ باقة سلة: ${name}`);
    showToast(`✓ تم حفظ السلة باسم "${name}"`, 'success');
  };

  // Feature 19: WhatsApp / Clipboard quote generator
  const handleShareCartQuote = () => {
    if (cart.length === 0) { showToast('أضف منتجات للسلة أولاً لمشاركة عرض السعر', 'warning'); return; }
    const lines = [
      '📋 *عرض سعر — متجر الزغبي ELZOGHBI*',
      ...cart.map((it, idx) => `${idx + 1}. ${it.name || it.partName} × ${it.qty || 1} — ${Number(it.unitPriceBase || it.basePrice || 0)} ج.م`),
      `💰 الإجمالي التقديري: ${cart.reduce((s, i) => s + Number(i.unitPriceBase || i.basePrice || 0) * Number(i.qty || 1), 0)} ج.م`
    ].join('\n');
    try { navigator.clipboard?.writeText(lines); } catch {}
    showToast('✓ تم نسخ ملخص عرض السعر — جاهز للصق في واتساب!', 'success');
  };

  // Feature 16: Submit feedback
  const handleSubmitFeedback = (e) => {
    e.preventDefault();
    if (!fbText.trim()) return;
    const prev = readJson(LS_FEEDBACK, []);
    prev.unshift({ id: `fb_${Date.now()}`, stars: fbStars, text: fbText.trim(), client: currentClient?.name || 'زائر', ts: Date.now() });
    writeJson(LS_FEEDBACK, prev.slice(0, 40));
    setFbText('');
    logActivity('feedback', `أرسلت تقييماً (${fbStars}/5 نجوم)`);
    showToast('شكراً لك! تم استلام تقييمك وملاحظاتك بنجاح ✓', 'success');
  };

  // Feature 17: Wholesale bulk calculator
  const bulkDiscountPct = bulkQty >= 50 ? 15 : bulkQty >= 20 ? 10 : bulkQty >= 10 ? 6 : bulkQty >= 5 ? 3 : 0;
  const bulkGross = bulkQty * bulkUnitPrice;
  const bulkSaved = Math.round((bulkGross * bulkDiscountPct) / 100);
  const bulkNet = bulkGross - bulkSaved;

  if (!open) return null;

  const TABS = [
    { id: 'dashboard', label: 'لوحتي الذكية', icon: Sparkles },
    { id: 'discover', label: 'بحث وفلاتر متقدمة', icon: Search },
    { id: 'compare', label: `مقارنة (${compareParts.length})`, icon: Scale },
    { id: 'notifs', label: `الإشعارات (${myNotifs.filter(n => !n.read && !n.archived).length})`, icon: Bell },
    { id: 'tracking', label: 'تتبع وطلباتي', icon: Truck },
    { id: 'alerts', label: 'تنبيهات السعر والباقات', icon: BellRing },
    { id: 'tools', label: 'حاسبة الجملة والدعم', icon: Calculator },
  ];

  const ORDER_STEPS = ['تم الاستلام', 'جاري التجهيز', 'جاهز للتسليم', 'في الطريق (دليفري)', 'تم التسليم'];

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-2 sm:p-4 bg-black/60 backdrop-blur-sm" dir="rtl">
      <div className="w-full max-w-6xl max-h-[92vh] bg-surface border border-line rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-line bg-surface2/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#0071E3] text-white flex items-center justify-center shadow-sm">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black text-fg">مركز العميل الذكي — ELZOGHBI Smart Hub</h2>
              <p className="text-xs text-muted">20 أداة ذكية للتسوق والمقارنة والتتبع وتنبيهات الأسعار</p>
            </div>
          </div>

          {/* Feature 18: My Device Quick Switcher + Feature 19: Share Cart Quote */}
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 bg-surface border border-line rounded-xl px-2.5 py-1.5 text-xs">
              <Smartphone className="w-3.5 h-3.5 text-[#0071E3]" />
              <input
                type="text"
                value={myDevice}
                onChange={(e) => { setMyDevice(e.target.value); writeJson(LS_DEVICE, e.target.value); }}
                placeholder="جهازي (مثلاً iPhone 16)"
                className="bg-transparent outline-none w-32 sm:w-40 text-xs font-bold text-fg"
              />
            </div>
            <button type="button" onClick={handleShareCartQuote} className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center gap-1.5 transition">
              <Share2 className="w-3.5 h-3.5" /> نسخ عرض سعر السلة
            </button>
            <button type="button" onClick={onClose} className="w-9 h-9 rounded-xl bg-surface border border-line hover:border-rose-500 text-fg flex items-center justify-center transition" aria-label="إغلاق">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="px-4 py-2.5 border-b border-line bg-surface flex items-center gap-1.5 overflow-x-auto">
          {TABS.map(t => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-extrabold whitespace-nowrap flex items-center gap-1.5 transition ${
                  active ? 'bg-[#0071E3] text-white shadow-xs' : 'bg-surface2 text-fg hover:bg-surface2/80'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* TAB 1: Personalized Dashboard + Recently Viewed + Recommendations + Activity + Comfort */}
          {tab === 'dashboard' && (
            <div className="space-y-6">
              {/* KPI Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-4 rounded-2xl bg-surface2 border border-line">
                  <div className="text-[11px] font-bold text-muted">طلباتي</div>
                  <div className="text-2xl font-black text-fg mt-1 tabular-nums">{myOrders.length}</div>
                </div>
                <div className="p-4 rounded-2xl bg-surface2 border border-line">
                  <div className="text-[11px] font-bold text-muted">المفضلة</div>
                  <div className="text-2xl font-black text-rose-500 mt-1 tabular-nums">{favorites.length}</div>
                </div>
                <div className="p-4 rounded-2xl bg-surface2 border border-line">
                  <div className="text-[11px] font-bold text-muted">تنبيهات السعر</div>
                  <div className="text-2xl font-black text-amber-500 mt-1 tabular-nums">{priceAlerts.length}</div>
                </div>
                <div className="p-4 rounded-2xl bg-surface2 border border-line">
                  <div className="text-[11px] font-bold text-muted">في المقارنة</div>
                  <div className="text-2xl font-black text-[#0071E3] mt-1 tabular-nums">{compareParts.length}/4</div>
                </div>
              </div>

              {/* Feature 9: Smart Recommendations */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-black text-fg flex items-center gap-1.5">
                    <Compass className="w-4 h-4 text-[#0071E3]" /> ترشيحات ذكية لك {myDevice ? `(متوافقة مع ${myDevice})` : ''}
                  </h3>
                  <span className="text-[11px] text-muted font-bold">بناءً على جهازك وتصفحك</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {recommendations.map(p => {
                    const sb = stockBadge(p);
                    return (
                      <div key={p.id} className="p-3 rounded-2xl bg-surface2/60 border border-line flex flex-col justify-between gap-2">
                        <div className="flex items-start gap-2.5">
                          {p.image && (
                            <img src={optimizeSupabaseImageUrl(p.image, { width: 160 })} alt={p.name} loading="lazy" className="w-12 h-12 rounded-xl object-cover bg-surface shrink-0 border border-line" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-fg line-clamp-2">{p.name}</div>
                            <span className={`inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${sb.cls}`}>{sb.label}</span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-line/60">
                          <span className="text-xs font-black text-[#0071E3] tabular-nums">{Number(p.basePrice || 0)} ج.م</span>
                          <div className="flex items-center gap-1">
                            <button type="button" onClick={() => toggleCompare(p.id)} className="p-1.5 rounded-lg bg-surface border border-line text-fg hover:border-[#0071E3]" title="قارن">
                              <Scale className="w-3.5 h-3.5" />
                            </button>
                            {ctx?.addToCart && (
                              <button type="button" onClick={() => { ctx.addToCart(p); logActivity('cart', `أضفت للسلة: ${p.name}`); }} className="px-2.5 py-1 rounded-lg bg-[#0071E3] text-white text-[11px] font-bold">
                                + سلة
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Feature 1: Recently Viewed + Feature 10: Activity History */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-surface2/50 border border-line space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black text-fg flex items-center gap-1.5"><Clock className="w-4 h-4 text-[#0071E3]" /> شاهدتها مؤخراً ({recentItems.length})</h4>
                    {recentItems.length > 0 && (
                      <button type="button" onClick={() => { setRecentCleared(true); writeJson(LS_RECENT, []); }} className="text-[11px] text-rose-500 font-bold hover:underline">مسح</button>
                    )}
                  </div>
                  {recentItems.length === 0 ? (
                    <p className="text-xs text-muted py-4 text-center">لم تعاين منتجات بعد — ستظهر هنا تلقائياً عند التصفح.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {recentItems.slice(0, 8).map(item => (
                        <div key={item.id} className="flex items-center justify-between gap-2 p-2 rounded-xl bg-surface border border-line/70 text-xs">
                          <span className="font-bold text-fg truncate">{item.name}</span>
                          <span className="font-black text-[#0071E3] shrink-0 tabular-nums">{item.basePrice} ج.م</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-4 rounded-2xl bg-surface2/50 border border-line space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black text-fg flex items-center gap-1.5"><History className="w-4 h-4 text-emerald-500" /> سجل نشاطك الأخير</h4>
                    {activityLog.length > 0 && (
                      <button type="button" onClick={() => { setActivityLog([]); writeJson(LS_HISTORY, []); }} className="text-[11px] text-rose-500 font-bold hover:underline">مسح</button>
                    )}
                  </div>
                  {activityLog.length === 0 ? (
                    <p className="text-xs text-muted py-4 text-center">سيتم تسجيل عمليات البحث والمقارنة والطلبات هنا.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto">
                      {activityLog.slice(0, 10).map(a => (
                        <div key={a.id} className="flex items-center justify-between gap-2 p-2 rounded-xl bg-surface border border-line/70 text-xs">
                          <span className="text-fg font-semibold truncate">{a.label}</span>
                          <span className="text-[10px] text-muted shrink-0">{new Date(a.ts).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Feature 20: Accessibility & Reading Comfort Controls */}
              <div className="p-4 rounded-2xl bg-surface2/50 border border-line flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Eye className="w-4 h-4 text-[#0071E3]" />
                  <span className="text-xs font-black text-fg">راحة القراءة وسهولة الوصول</span>
                </div>
                <div className="flex items-center gap-2 flex-wrap text-xs">
                  <select value={comfort.fontScale} onChange={e => setComfort(c => ({ ...c, fontScale: e.target.value }))} className="bg-surface border border-line rounded-xl px-2.5 py-1.5 font-bold text-fg">
                    <option value="normal">حجم خط قياسي</option>
                    <option value="large">حجم خط كبير</option>
                  </select>
                  <select value={comfort.density} onChange={e => setComfort(c => ({ ...c, density: e.target.value }))} className="bg-surface border border-line rounded-xl px-2.5 py-1.5 font-bold text-fg">
                    <option value="comfortable">عرض مريح</option>
                    <option value="compact">عرض مضغوط</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setComfort(c => ({ ...c, highContrast: !c.highContrast }))}
                    className={`px-3 py-1.5 rounded-xl font-bold border transition ${comfort.highContrast ? 'bg-[#0071E3] text-white border-[#0071E3]' : 'bg-surface border-line text-fg'}`}
                  >
                    تباين عالٍ: {comfort.highContrast ? 'مفعّل' : 'متوقف'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: Intelligent Search & Multi-Facet Filter */}
          {tab === 'discover' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 p-3.5 rounded-2xl bg-surface2 border border-line">
                <div className="md:col-span-5 flex items-center gap-2 bg-surface border border-line rounded-xl px-3 py-2">
                  <Search className="w-4 h-4 text-muted shrink-0" />
                  <input
                    type="text"
                    value={smartQuery}
                    onChange={e => setSmartQuery(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && smartQuery.trim()) {
                        const next = [smartQuery.trim(), ...searchHist.filter(x => x !== smartQuery.trim())].slice(0, 8);
                        setSearchHist(next);
                        writeJson(LS_SEARCH_HIST, next);
                        logActivity('search', `بحث عن: ${smartQuery.trim()}`);
                      }
                    }}
                    placeholder="ابحث بالاسم أو الكود SKU أو الموديل (مع تصحيح عربي تلقائي)..."
                    className="w-full bg-transparent outline-none text-xs font-bold text-fg"
                  />
                </div>
                <div className="md:col-span-3 flex items-center gap-2 bg-surface border border-line rounded-xl px-3 py-2">
                  <span className="text-[11px] font-bold text-muted shrink-0">أقصى سعر:</span>
                  <input type="number" min="0" value={filterMaxPrice || ''} onChange={e => setFilterMaxPrice(Number(e.target.value) || 0)} placeholder="الكل" className="w-full bg-transparent outline-none text-xs font-bold text-fg" />
                </div>
                <select value={filterSort} onChange={e => setFilterSort(e.target.value)} className="md:col-span-2 bg-surface border border-line rounded-xl px-3 py-2 text-xs font-bold text-fg">
                  <option value="relevance">الأكثر صلة</option>
                  <option value="price_asc">الأرخص أولاً</option>
                  <option value="price_desc">الأغلى أولاً</option>
                  <option value="stock_desc">الأكثر توفراً</option>
                </select>
                <label className="md:col-span-2 flex items-center justify-center gap-1.5 bg-surface border border-line rounded-xl px-3 py-2 text-xs font-bold text-fg cursor-pointer">
                  <input type="checkbox" checked={filterInStock} onChange={e => setFilterInStock(e.target.checked)} />
                  متوفر فقط
                </label>
              </div>

              {searchHist.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                  <span className="text-muted font-bold">بحث سابق:</span>
                  {searchHist.map(h => (
                    <button key={h} type="button" onClick={() => setSmartQuery(h)} className="px-2.5 py-1 rounded-full bg-surface2 hover:bg-[#0071E3] hover:text-white font-bold text-fg transition">
                      {h}
                    </button>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {discoveredParts.map(p => {
                  const sb = stockBadge(p);
                  const inCmp = compareIds.includes(String(p.id));
                  return (
                    <div key={p.id} className="p-3.5 rounded-2xl bg-surface2/60 border border-line flex flex-col justify-between gap-2.5">
                      <div className="flex items-start gap-3">
                        {p.image && <img src={optimizeSupabaseImageUrl(p.image, { width: 180 })} alt={p.name} loading="lazy" className="w-14 h-14 rounded-xl object-cover border border-line bg-surface shrink-0" />}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-black text-fg line-clamp-2">{p.name}</div>
                          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${sb.cls}`}>{sb.label}</span>
                            {p.sku && (
                              <button type="button" onClick={() => { navigator.clipboard?.writeText(p.sku); showToast('تم نسخ الكود SKU', 'info'); }} className="text-[10px] text-muted hover:text-fg flex items-center gap-0.5">
                                <Copy className="w-2.5 h-2.5" /> {p.sku}
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between pt-2 border-t border-line/60">
                        <span className="text-sm font-black text-[#0071E3] tabular-nums">{Number(p.basePrice || 0)} ج.م</span>
                        <div className="flex items-center gap-1.5">
                          <button type="button" onClick={() => toggleCompare(p.id)} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${inCmp ? 'bg-[#0071E3] text-white border-[#0071E3]' : 'bg-surface border-line text-fg'}`}>
                            {inCmp ? 'في المقارنة' : 'قارن'}
                          </button>
                          {ctx?.addToCart && (
                            <button type="button" onClick={() => ctx.addToCart(p)} className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold">
                              أضف للسلة
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {discoveredParts.length === 0 && (
                  <div className="col-span-full py-10 text-center text-xs text-muted font-bold">لا توجد منتجات مطابقة للفلاتر الحالية — جرّب توسيع البحث.</div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: Feature 2 & 8 — Smart Product Comparison + Spec Sheet */}
          {tab === 'compare' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black text-fg">المقارنة الذكية للمنتجات (حتى 4 منتجات)</h3>
                {compareParts.length > 0 && (
                  <button type="button" onClick={() => { setCompareIds([]); writeJson(LS_COMPARE, []); }} className="text-xs font-bold text-rose-500 hover:underline">تفريغ المقارنة</button>
                )}
              </div>
              {compareParts.length === 0 ? (
                <div className="p-8 rounded-2xl bg-surface2 border border-line text-center space-y-2">
                  <Scale className="w-8 h-8 text-muted mx-auto" />
                  <p className="text-xs font-bold text-muted">اختر منتجات من تبويب "بحث وفلاتر متقدمة" أو "لوحتي الذكية" لمقارنة السعر والجودة والضمان والمخزون جنباً إلى جنب.</p>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl border border-line">
                  <table className="w-full text-xs text-right">
                    <thead className="bg-surface2 border-b border-line">
                      <tr>
                        <th className="p-3 font-black text-muted w-36">المواصفة</th>
                        {compareParts.map(p => (
                          <th key={p.id} className="p-3 font-black text-fg min-w-[170px]">
                            <div className="flex items-center justify-between gap-1">
                              <span className="line-clamp-2">{p.name}</span>
                              <button type="button" onClick={() => toggleCompare(p.id)} className="text-rose-500 p-1"><X className="w-3.5 h-3.5" /></button>
                            </div>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      <tr>
                        <td className="p-3 font-bold text-muted">السعر الأساسي</td>
                        {compareParts.map(p => <td key={p.id} className="p-3 font-black text-[#0071E3] tabular-nums">{Number(p.basePrice || 0)} ج.م</td>)}
                      </tr>
                      <tr>
                        <td className="p-3 font-bold text-muted">حالة المخزون</td>
                        {compareParts.map(p => { const sb = stockBadge(p); return <td key={p.id} className="p-3"><span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${sb.cls}`}>{sb.label}</span></td>; })}
                      </tr>
                      <tr>
                        <td className="p-3 font-bold text-muted">القسم</td>
                        {compareParts.map(p => <td key={p.id} className="p-3 font-semibold text-fg">{p.category || '—'}</td>)}
                      </tr>
                      <tr>
                        <td className="p-3 font-bold text-muted">درجة الجودة</td>
                        {compareParts.map(p => <td key={p.id} className="p-3 font-semibold text-fg">{p.qualityGrade || 'أصلي / ممتاز'}</td>)}
                      </tr>
                      <tr>
                        <td className="p-3 font-bold text-muted">كود SKU</td>
                        {compareParts.map(p => <td key={p.id} className="p-3 font-mono text-muted">{p.sku || p.id}</td>)}
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Feature 12 — Persistent Customer Notifications Center */}
          {tab === 'notifs' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {[['all', 'الكل'], ['unread', 'غير مقروء'], ['read', 'مقروء'], ['archived', 'المؤرشف']].map(([k, lbl]) => (
                    <button key={k} type="button" onClick={() => setNotifFilter(k)} className={`px-3 py-1.5 rounded-xl text-xs font-extrabold ${notifFilter === k ? 'bg-[#0071E3] text-white' : 'bg-surface2 text-fg'}`}>
                      {lbl}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const ids = myNotifs.filter(n => !n.read).map(n => n.id);
                    if (ids.length && ctx?.markNotificationsState) ctx.markNotificationsState(ids, 'read', 'client');
                    showToast('✓ تم تعليم كل الإشعارات كمقروءة وحفظها نهائياً', 'success');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-extrabold"
                >
                  تحديد الكل كمقروء
                </button>
              </div>
              <div className="space-y-2">
                {filteredNotifs.length === 0 ? (
                  <div className="p-8 rounded-2xl bg-surface2 border border-line text-center text-xs font-bold text-muted">لا توجد إشعارات في هذا القسم حالياً.</div>
                ) : filteredNotifs.map(n => (
                  <div key={n.id} className={`p-3.5 rounded-2xl border flex items-start justify-between gap-3 ${!n.read ? 'bg-[#0071E3]/5 border-[#0071E3]/30' : 'bg-surface2/50 border-line'}`}>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        {!n.read && <span className="w-2 h-2 rounded-full bg-[#0071E3] shrink-0" />}
                        <span className="text-xs font-black text-fg">{n.title}</span>
                        <span className="text-[10px] text-muted">{formatNotificationTime(n, orders)}</span>
                      </div>
                      <p className="text-xs text-muted mt-1">{n.msg}</p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {!n.read && (
                        <button type="button" onClick={() => ctx?.markNotificationsState?.([n.id], 'read', 'client')} className="p-1.5 rounded-lg bg-surface border border-line hover:border-emerald-500 text-emerald-600" title="تحديد كمقروء">
                          <Check className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {!n.archived && (
                        <button type="button" onClick={() => ctx?.markNotificationsState?.([n.id], 'archived', 'client')} className="p-1.5 rounded-lg bg-surface border border-line hover:border-amber-500 text-amber-600" title="أرشفة">
                          <Archive className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button type="button" onClick={() => ctx?.markNotificationsState?.([n.id], 'deleted', 'client')} className="p-1.5 rounded-lg bg-surface border border-line hover:border-rose-500 text-rose-500" title="حذف">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 5: Feature 11 — Visual Order & Request Tracker */}
          {tab === 'tracking' && (
            <div className="space-y-4">
              <h3 className="text-sm font-black text-fg">تتبع الطلبات المباشر ({myOrders.length})</h3>
              {myOrders.length === 0 ? (
                <div className="p-8 rounded-2xl bg-surface2 border border-line text-center text-xs font-bold text-muted">
                  {currentClient ? 'لا توجد طلبات مسجلة على حسابك بعد.' : 'سجّل الدخول بحسابك لمتابعة حالة طلباتك لحظة بلحظة.'}
                </div>
              ) : myOrders.slice(0, 10).map(ord => {
                const stepIdx = Math.max(0, ORDER_STEPS.indexOf(ord.status));
                return (
                  <div key={ord.id} className="p-4 rounded-2xl bg-surface2/60 border border-line space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-black text-fg">طلب #{ord.id}</span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#0071E3]/15 text-[#0071E3] text-[11px] font-black">{ord.status}</span>
                      <span className="text-xs font-black text-fg tabular-nums">{Number(ord.total || 0)} ج.م</span>
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {ORDER_STEPS.map((st, idx) => (
                        <div key={st} className="space-y-1">
                          <div className={`h-1.5 rounded-full ${idx <= stepIdx ? 'bg-emerald-500' : 'bg-line'}`} />
                          <div className={`text-[10px] font-bold truncate ${idx <= stepIdx ? 'text-fg' : 'text-muted'}`}>{st}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* TAB 6: Feature 13 (Price Alerts) + Feature 14 (Saved Cart Bundles) */}
          {tab === 'alerts' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="p-4 rounded-2xl bg-surface2/50 border border-line space-y-3">
                <h3 className="text-sm font-black text-fg flex items-center gap-1.5"><BellRing className="w-4 h-4 text-amber-500" /> تنبيهات انخفاض السعر</h3>
                <form onSubmit={handleAddPriceAlert} className="space-y-2.5">
                  <select value={alertPartId} onChange={e => setAlertPartId(e.target.value)} className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs font-bold text-fg">
                    <option value="">اختر منتجاً للمراقبة...</option>
                    {parts.slice(0, 80).map(p => <option key={p.id} value={p.id}>{p.name} ({Number(p.basePrice || 0)} ج.م)</option>)}
                  </select>
                  <div className="flex gap-2">
                    <input type="number" min="1" value={alertTargetPrice} onChange={e => setAlertTargetPrice(e.target.value)} placeholder="السعر المستهدف (ج.م)" className="flex-1 bg-surface border border-line rounded-xl px-3 py-2 text-xs font-bold text-fg" />
                    <button type="submit" className="px-4 py-2 rounded-xl bg-[#0071E3] text-white text-xs font-extrabold">حفظ التنبيه</button>
                  </div>
                </form>
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {priceAlerts.map(a => {
                    const livePart = parts.find(p => String(p.id) === String(a.partId));
                    const livePrice = livePart ? Number(livePart.basePrice || 0) : a.currentPrice;
                    const hit = livePrice > 0 && livePrice <= a.targetPrice;
                    return (
                      <div key={a.id} className={`p-2.5 rounded-xl border text-xs flex items-center justify-between gap-2 ${hit ? 'bg-emerald-500/10 border-emerald-500/40' : 'bg-surface border-line'}`}>
                        <div className="min-w-0">
                          <div className="font-bold text-fg truncate">{a.partName}</div>
                          <div className="text-[11px] text-muted">المستهدف: {a.targetPrice} ج.م · الحالي: {livePrice} ج.م {hit ? '🔥 وصل للسعر!' : ''}</div>
                        </div>
                        <button type="button" onClick={() => { const next = priceAlerts.filter(x => x.id !== a.id); setPriceAlerts(next); writeJson(LS_ALERTS, next); }} className="text-rose-500 p-1"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-surface2/50 border border-line space-y-3">
                <h3 className="text-sm font-black text-fg flex items-center gap-1.5"><Bookmark className="w-4 h-4 text-[#0071E3]" /> باقات السلة المحفوظة (إعادة طلب سريع)</h3>
                <div className="flex gap-2">
                  <input type="text" value={bundleName} onChange={e => setBundleName(e.target.value)} placeholder="اسم الباقة (مثلاً: طلبية الأسبوع)" className="flex-1 bg-surface border border-line rounded-xl px-3 py-2 text-xs font-bold text-fg" />
                  <button type="button" onClick={handleSaveBundle} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-extrabold">حفظ السلة ({cart.length})</button>
                </div>
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {savedBundles.map(b => (
                    <div key={b.id} className="p-2.5 rounded-xl bg-surface border border-line text-xs flex items-center justify-between gap-2">
                      <div>
                        <div className="font-black text-fg">{b.name}</div>
                        <div className="text-[11px] text-muted">{b.items.length} أصناف</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {ctx?.setCart && (
                          <button type="button" onClick={() => { ctx.setCart(b.items); showToast(`✓ تم استعادة باقة "${b.name}" إلى السلة`, 'success'); }} className="px-2.5 py-1 rounded-lg bg-[#0071E3] text-white font-bold">
                            استعادة
                          </button>
                        )}
                        <button type="button" onClick={() => { const next = savedBundles.filter(x => x.id !== b.id); setSavedBundles(next); writeJson(LS_BUNDLES, next); }} className="text-rose-500 p-1"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 7: Feature 17 (Bulk Calc) + Feature 15 (Smart FAQ) + Feature 16 (Feedback) */}
          {tab === 'tools' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Bulk Savings Calculator */}
              <div className="p-4 rounded-2xl bg-surface2/50 border border-line space-y-3">
                <h3 className="text-sm font-black text-fg flex items-center gap-1.5"><Calculator className="w-4 h-4 text-[#0071E3]" /> حاسبة توفير الجملة والكميات</h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[11px] font-bold text-muted">الكمية المطلوبة</label>
                    <input type="number" min="1" value={bulkQty} onChange={e => setBulkQty(Math.max(1, Number(e.target.value) || 1))} className="mt-1 w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs font-black text-fg" />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-muted">سعر القطعة (ج.م)</label>
                    <input type="number" min="1" value={bulkUnitPrice} onChange={e => setBulkUnitPrice(Math.max(1, Number(e.target.value) || 1))} className="mt-1 w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs font-black text-fg" />
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-surface border border-line grid grid-cols-3 gap-2 text-center">
                  <div><div className="text-[10px] text-muted font-bold">خصم الشريحة</div><div className="text-sm font-black text-emerald-600">{bulkDiscountPct}%</div></div>
                  <div><div className="text-[10px] text-muted font-bold">توفيرك</div><div className="text-sm font-black text-amber-600 tabular-nums">{bulkSaved} ج.م</div></div>
                  <div><div className="text-[10px] text-muted font-bold">الصافي</div><div className="text-sm font-black text-[#0071E3] tabular-nums">{bulkNet} ج.م</div></div>
                </div>

                {/* Feature 16: Customer Feedback */}
                <form onSubmit={handleSubmitFeedback} className="pt-3 border-t border-line space-y-2.5">
                  <h4 className="text-xs font-black text-fg flex items-center gap-1.5"><MessageSquareHeart className="w-4 h-4 text-rose-500" /> قيّم تجربتك مع متجر الزغبي</h4>
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map(s => (
                      <button key={s} type="button" onClick={() => setFbStars(s)} className={`p-1 rounded-lg ${s <= fbStars ? 'text-amber-400' : 'text-muted'}`}>
                        <Star className="w-5 h-5 fill-current" />
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <input type="text" value={fbText} onChange={e => setFbText(e.target.value)} placeholder="اكتب رأيك أو اقتراحك لتحسين تجربتك..." className="flex-1 bg-surface border border-line rounded-xl px-3 py-2 text-xs font-bold text-fg" />
                    <button type="submit" className="px-4 py-2 rounded-xl bg-[#0071E3] text-white text-xs font-extrabold">إرسال</button>
                  </div>
                </form>
              </div>

              {/* Feature 15: Smart Searchable FAQ */}
              <div className="p-4 rounded-2xl bg-surface2/50 border border-line space-y-3">
                <h3 className="text-sm font-black text-fg flex items-center gap-1.5"><HelpCircle className="w-4 h-4 text-emerald-500" /> الأسئلة الشائعة الذكية</h3>
                <input type="text" value={faqQuery} onChange={e => setFaqQuery(e.target.value)} placeholder="ابحث في الأسئلة (شحن، ضمان، جملة، كرومبو)..." className="w-full bg-surface border border-line rounded-xl px-3 py-2 text-xs font-bold text-fg" />
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {SMART_FAQ_ITEMS.filter(f => !faqQuery.trim() || `${f.q} ${f.a} ${f.cat}`.includes(faqQuery.trim())).map((f, i) => (
                    <div key={i} className="p-3 rounded-xl bg-surface border border-line space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-fg">{f.q}</span>
                        <span className="px-2 py-0.5 rounded-full bg-surface2 text-[10px] font-bold text-muted shrink-0">{f.cat}</span>
                      </div>
                      <p className="text-[11px] text-muted leading-relaxed">{f.a}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

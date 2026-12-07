/**
 * ELZOGHBI MARKET — Smart Commerce & Operations Intelligence
 * Pure, deterministic, 100% real-data functions (zero fake/random metrics).
 */

// ---------------------------------------------------------------------------
// 1. Smart Arabic Search Normalization & Egyptian Synonyms (Idea #2)
// ---------------------------------------------------------------------------
const ARABIC_SYNONYM_GROUPS = [
  ['سماعه', 'سماعة', 'سماعات', 'ايربودز', 'بودز', 'هاندفري', 'airpods', 'buds', 'earbuds', 'headset'],
  ['شاحن', 'شواحن', 'ادابتور', 'ادابتر', 'تشارجر', 'charger', 'adapter', 'power'],
  ['كابل', 'كابلات', 'وصله', 'وصلة', 'سلك', 'cable', 'usb', 'typec', 'lightning'],
  ['سكرينه', 'اسكرينه', 'سكرين', 'واقي شاشه', 'جلاس', 'glass', 'protector'],
  ['جراب', 'جرابات', 'كفر', 'كافر', 'حافظه', 'case', 'cover'],
  ['بطاريه', 'بطارية', 'بطاريات', 'باتري', 'battery'],
  ['شاشه', 'شاشة', 'شاشات', 'تاتش', 'اسكرين', 'lcd', 'oled', 'amoled', 'screen', 'display'],
  ['فلاته', 'فلاتة', 'فلات', 'سوكت', 'فليكس', 'flex', 'connector', 'charging port'],
  ['كاميرا', 'كميرا', 'عدسه', 'camera', 'lens'],
  ['ايفون', 'آيفون', 'ابل', 'iphone', 'apple'],
  ['سامسونج', 'جلاكسي', 'جالاكسي', 'samsung', 'galaxy'],
  ['شاومي', 'ريدمي', 'بوكو', 'xiaomi', 'redmi', 'poco'],
  ['اوبو', 'ريلمي', 'oppo', 'realme'],
  ['هواوي', 'اونر', 'huawei', 'honor'],
  ['ساعه', 'ساعة', 'سمارت واتش', 'watch', 'smartwatch'],
  ['باور بانك', 'باوربانك', 'شاحن متنقل', 'powerbank', 'power bank']
];

export function normalizeArabicSmart(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '') // strip Arabic diacritics
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

const _SYNONYM_INDEX = (() => {
  const map = new Map();
  for (const group of ARABIC_SYNONYM_GROUPS) {
    const normGroup = group.map(normalizeArabicSmart);
    for (const term of normGroup) {
      map.set(term, normGroup);
    }
  }
  return map;
})();

export function expandArabicSearchTerms(query) {
  const norm = normalizeArabicSmart(query);
  if (!norm) return [];
  const words = norm.split(' ').filter(Boolean);
  return words.map(w => {
    const syns = _SYNONYM_INDEX.get(w);
    return syns ? syns : [w];
  });
}

export function matchesSmartArabicQuery(haystackText, query) {
  const groups = expandArabicSearchTerms(query);
  if (groups.length === 0) return true;
  const normHay = normalizeArabicSmart(haystackText);
  return groups.every(alts => alts.some(term => normHay.includes(term)));
}

// ---------------------------------------------------------------------------
// 2. Egyptian Installment Calculator (Idea #6)
// ---------------------------------------------------------------------------
export function computeInstallmentPlans(priceEgp, { minAmount = 500 } = {}) {
  const price = Number(priceEgp) || 0;
  if (price < minAmount) return [];
  const providers = [
    { id: 'sympl', name: 'Sympl (بدون فوائد)', months: 5, monthlyRate: 0, note: '5 دفعات' },
    { id: 'bank6', name: 'تقسيط بنكي 6 شهور', months: 6, monthlyRate: 0.015, note: 'تقديري' },
    { id: 'valu12', name: 'valU — 12 شهر', months: 12, monthlyRate: 0.022, note: 'تقديري' },
    { id: 'souhoola12', name: 'سهولة / أمان — 12 شهر', months: 12, monthlyRate: 0.024, note: 'تقديري' }
  ];
  return providers.map(p => {
    const total = Math.round(price * (1 + p.monthlyRate * p.months));
    const monthly = Math.ceil(total / p.months);
    return { ...p, monthly, total };
  });
}

// ---------------------------------------------------------------------------
// 3. Order Risk Scoring Engine (Idea #20 — 100% real order/client signals)
// ---------------------------------------------------------------------------
export function computeOrderRiskScore(order, allOrders = [], allReturns = []) {
  if (!order) return { score: 0, level: 'low', label: 'آمن', reasons: [] };
  let score = 0;
  const reasons = [];

  const total = Number(order.total || 0);
  const payment = String(order.paymentMethod || order.payment_method || '');
  const address = String(order.address || '').trim();
  const clientId = String(order.clientId || order.client_id || '');
  const items = Array.isArray(order.items) ? order.items : [];

  // Signal 1: Guest / unregistered high-value COD order
  if ((!clientId || clientId === 'guest') && total >= 3000 && /استلام|نقد|cod/i.test(payment)) {
    score += 30;
    reasons.push('طلب دفع عند الاستلام بقيمة مرتفعة من زائر غير مسجل');
  }

  // Signal 2: Incomplete or very short shipping address
  if (address.length > 0 && address.length < 12) {
    score += 20;
    reasons.push('العنوان قصير جداً وقد يحتاج تأكيداً هاتفياً');
  } else if (!address) {
    score += 25;
    reasons.push('لا يوجد عنوان شحن مسجل في الطلب');
  }

  // Signal 3: Duplicate / rapid orders from same client within 24h
  if (clientId && clientId !== 'guest' && Array.isArray(allOrders)) {
    const ordTs = Date.parse(order.createdAt || order.created_at || '') || 0;
    const recentSame = allOrders.filter(o => {
      if (!o || o.id === order.id) return false;
      if (String(o.clientId || o.client_id || '') !== clientId) return false;
      const t = Date.parse(o.createdAt || o.created_at || '') || 0;
      return ordTs > 0 && t > 0 && Math.abs(ordTs - t) <= 24 * 3600 * 1000;
    });
    if (recentSame.length >= 2) {
      score += 25;
      reasons.push(`تكرار ${recentSame.length + 1} طلبات لنفس العميل خلال 24 ساعة`);
    }

    // Signal 4: History of cancelled orders
    const cancelledCount = allOrders.filter(
      o => String(o.clientId || o.client_id || '') === clientId && /ملغ|مرفوض|cancel/i.test(String(o.status || ''))
    ).length;
    if (cancelledCount >= 2) {
      score += 25;
      reasons.push(`سجل العميل يحتوي على ${cancelledCount} طلبات ملغاة سابقة`);
    }
  }

  // Signal 5: Unusually high quantity of a single item
  const maxQty = items.reduce((mx, it) => Math.max(mx, Number(it?.qty || 0)), 0);
  if (maxQty >= 10) {
    score += 15;
    reasons.push(`كمية كبيرة (${maxQty} قطعة) من صنف واحد — يُنصح بالتأكيد`);
  }

  // Signal 6: Repeated returns by same client
  if (clientId && clientId !== 'guest' && Array.isArray(allReturns)) {
    const retCount = allReturns.filter(r => String(r.clientId || r.client_id || '') === clientId).length;
    if (retCount >= 3) {
      score += 15;
      reasons.push(`لدى العميل ${retCount} طلبات مرتجع/استبدال مسجلة`);
    }
  }

  score = Math.min(100, score);
  const level = score >= 50 ? 'high' : score >= 25 ? 'medium' : 'low';
  const label = level === 'high' ? 'مخاطرة عالية' : level === 'medium' ? 'يحتاج تأكيد' : 'موثوق';
  return { score, level, label, reasons };
}

// ---------------------------------------------------------------------------
// 4. Customer Segmentation (Idea #19 — VIP / Repeat / New / Dormant)
// ---------------------------------------------------------------------------
export function segmentCustomers(clients = [], orders = [], { vipSpentThreshold = 15000, dormantDays = 45 } = {}) {
  const now = Date.now();
  const byClient = new Map();
  for (const o of orders || []) {
    if (!o || /ملغ|مرفوض|cancel/i.test(String(o.status || ''))) continue;
    const cid = String(o.clientId || o.client_id || '');
    if (!cid) continue;
    const cur = byClient.get(cid) || { count: 0, spent: 0, lastTs: 0 };
    cur.count += 1;
    cur.spent += Number(o.total || 0);
    const ts = Date.parse(o.createdAt || o.created_at || '') || 0;
    if (ts > cur.lastTs) cur.lastTs = ts;
    byClient.set(cid, cur);
  }

  const segments = { vip: [], repeat: [], fresh: [], dormant: [] };
  for (const c of clients || []) {
    if (!c) continue;
    const stats = byClient.get(String(c.id)) || { count: 0, spent: 0, lastTs: 0 };
    const daysSinceLast = stats.lastTs > 0 ? Math.floor((now - stats.lastTs) / 86400000) : null;
    const enriched = { ...c, _orderCount: stats.count, _totalSpent: stats.spent, _daysSinceLast: daysSinceLast };
    if (stats.spent >= vipSpentThreshold || stats.count >= 5) {
      segments.vip.push(enriched);
    } else if (daysSinceLast !== null && daysSinceLast >= dormantDays) {
      segments.dormant.push(enriched);
    } else if (stats.count >= 2) {
      segments.repeat.push(enriched);
    } else {
      segments.fresh.push(enriched);
    }
  }
  return segments;
}

// ---------------------------------------------------------------------------
// 5. Sales Peak Heatmap (Idea #17 — real orders grouped by weekday & time block)
// ---------------------------------------------------------------------------
export function computeSalesPeakHeatmap(orders = []) {
  const daysAr = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
  const slots = [
    { id: 'morning', label: 'صباحاً (6-12)', from: 6, to: 11 },
    { id: 'afternoon', label: 'ظهراً (12-18)', from: 12, to: 17 },
    { id: 'evening', label: 'مساءً (18-24)', from: 18, to: 23 },
    { id: 'night', label: 'ليلاً (0-6)', from: 0, to: 5 }
  ];
  const grid = daysAr.map((dayName, dayIdx) => ({
    dayIdx,
    dayName,
    totalOrders: 0,
    totalRevenue: 0,
    slots: slots.map(s => ({ ...s, orders: 0, revenue: 0 }))
  }));

  let maxSlotOrders = 0;
  for (const o of orders || []) {
    if (!o || /ملغ|مرفوض|cancel/i.test(String(o.status || ''))) continue;
    const rawDate = o.createdAt || o.created_at;
    if (!rawDate) continue;
    const dt = new Date(String(rawDate).replace(' ', 'T'));
    if (Number.isNaN(dt.getTime())) continue;
    const d = dt.getDay();
    const h = dt.getHours();
    const rev = Number(o.total || 0);
    grid[d].totalOrders += 1;
    grid[d].totalRevenue += rev;
    const slot = grid[d].slots.find(s => h >= s.from && h <= s.to);
    if (slot) {
      slot.orders += 1;
      slot.revenue += rev;
      if (slot.orders > maxSlotOrders) maxSlotOrders = slot.orders;
    }
  }

  return { days: grid, maxSlotOrders };
}

// ---------------------------------------------------------------------------
// 6. Low-Stock Auto Supplier PO Draft (Idea #18 — real catalog data)
// ---------------------------------------------------------------------------
export function buildSupplierPoDraft(parts = []) {
  const shortages = (parts || [])
    .filter(p => p && !p.hidden && Number(p.stock ?? 0) <= Math.max(1, Number(p.lowStockThreshold || 5)))
    .map(p => {
      const current = Math.max(0, Number(p.stock || 0));
      const threshold = Math.max(2, Number(p.lowStockThreshold || 5));
      const suggestedQty = Math.max(5, threshold * 2 - current);
      const unitCost = Math.max(0, Number(p.costPrice || p.cost_price || 0));
      return {
        id: p.id,
        sku: p.sku || '',
        name: p.name || '',
        currentStock: current,
        threshold,
        suggestedQty,
        unitCost,
        estimatedCost: suggestedQty * unitCost
      };
    })
    .sort((a, b) => a.currentStock - b.currentStock);

  const totalEstimatedCost = shortages.reduce((sum, r) => sum + r.estimatedCost, 0);
  const totalUnits = shortages.reduce((sum, r) => sum + r.suggestedQty, 0);

  const whatsappText = shortages.length === 0
    ? ''
    : `📦 *مسودة طلب شراء للمورد — ELZOGHBI MARKET (${new Date().toISOString().slice(0, 10)})*\n` +
      `عدد الأصناف: ${shortages.length} | إجمالي القطع المطلوبة: ${totalUnits}\n` +
      `━━━━━━━━━━━━━━\n` +
      shortages.map((r, i) => `${i + 1}. ${r.name}${r.sku ? ` [${r.sku}]` : ''} — المتبقي: ${r.currentStock} | المطلوب: ${r.suggestedQty} قطعة`).join('\n');

  return { items: shortages, totalUnits, totalEstimatedCost, whatsappText };
}

/**
 * ELZOGHBI Admin Metrics — Single Source of Truth (v9.3.0)
 *
 * Unifies KPI, revenue, net profit, stock, catalog counts, coupon counts,
 * cashback totals, and canonical order totals/customer resolution across:
 *   - Admin Overview (adminKpis)
 *   - Executive GM Reports (computeGmReportData)
 *   - Order Workflow Board (Kanban & Table)
 *   - AI Command Center
 *   - Admin Catalog & Marketing
 *
 * Fixes Bug #16 (inconsistent numbers across admin screens) and provides
 * Arabic HTML5 validation helpers (Fixes Bug #25).
 */

export const CANCELLED_STATUSES = new Set(['ملغي', 'ملغى', 'cancelled', 'canceled']);

export function isOrderCancelled(order) {
  const st = String(order?.status || '').trim().toLowerCase();
  return CANCELLED_STATUSES.has(st);
}

/**
 * Canonical invoice financial breakdown for a single order.
 * Always computes consistently from items + delivery - discount, falling back
 * to stored totals only when items array is empty.
 */
export function computeCanonicalOrderMetrics(order) {
  const items = Array.isArray(order?.items) ? order.items : [];
  let itemsSubtotalBase = 0;
  let itemsCostBase = 0;
  let totalQty = 0;

  for (const i of items) {
    const qty = Number(i?.qty) || 0;
    const unitPrice = Number(i?.unitPriceBase ?? i?.price ?? 0) || 0;
    const unitCost = Number(i?.costPriceBase ?? i?.cost ?? 0) || 0;
    totalQty += qty;
    itemsSubtotalBase += qty * unitPrice;
    itemsCostBase += qty * unitCost;
  }

  const discountBase = Math.max(0, Number(order?.discountBase) || 0);
  const deliveryFeeBase = Math.max(0, Number(order?.deliveryFeeBase) || 0);
  const walletDeductedBase = Math.max(0, Number(order?.walletDeductedBase) || 0);

  // Net items revenue after discount (excluding delivery pass-through)
  const netSalesBase = items.length > 0
    ? Math.max(0, itemsSubtotalBase - discountBase)
    : Math.max(0, Number(order?.total || order?.grandTotal || 0) - deliveryFeeBase);

  // Grand invoice total payable by customer (including delivery)
  const invoiceGrandTotalBase = items.length > 0
    ? Math.max(0, itemsSubtotalBase - discountBase + deliveryFeeBase)
    : Math.max(0, Number(order?.total || order?.grandTotal || 0));

  const netProfitBase = netSalesBase - itemsCostBase;

  return {
    totalQty,
    itemsSubtotalBase,
    discountBase,
    deliveryFeeBase,
    walletDeductedBase,
    netSalesBase,
    invoiceGrandTotalBase,
    itemsCostBase,
    netProfitBase
  };
}

/**
 * Resolves the canonical customer name and phone for an order, matching by
 * clientId in `clients` first (preventing swapped names between views), then
 * falling back to fields stored on the order.
 */
export function resolveCanonicalOrderCustomer(order, clients = []) {
  const list = Array.isArray(clients) ? clients : [];
  const matched = order?.clientId != null
    ? list.find((c) => String(c.id) === String(order.clientId))
    : null;
  const name = (order?.clientName || order?.customerName || matched?.name || 'عميل').trim();
  const phone = (order?.clientPhone || order?.phone || order?.customerPhone || matched?.phone || '').trim();
  return { name, phone, client: matched || null };
}

/**
 * Canonical inventory classification (consistent across Overview, Reports, Catalog).
 */
export function computeCanonicalInventoryStats(parts = []) {
  const list = Array.isArray(parts) ? parts.filter(Boolean) : [];
  const activeParts = list.filter((p) => !p.hidden && !(p.customGroupPrices && p.customGroupPrices._hidden));
  const outOfStockParts = activeParts.filter((p) => Number(p.stock) <= 0 || Boolean(p.soldOut));
  const lowStockParts = activeParts.filter((p) => {
    const s = Number(p.stock) || 0;
    const th = Number(p.lowStockThreshold) || 5;
    return s > 0 && !p.soldOut && s <= th;
  });
  const inStockParts = activeParts.filter((p) => Number(p.stock) > 0 && !p.soldOut);
  const totalWaitlist = activeParts.reduce((s, p) => s + (Number(p.waitlistCount) || 0), 0);

  return {
    totalCatalogCount: list.length,
    activePartsCount: activeParts.length,
    hiddenPartsCount: list.length - activeParts.length,
    inStockCount: inStockParts.length,
    outOfStockParts,
    lowStockParts,
    totalWaitlist
  };
}

/**
 * Canonical summary metrics across all valid (non-cancelled) orders and approved returns.
 */
export function computeCanonicalAdminTotals({ orders = [], parts = [], clients = [], returnsList = [], promoCodes = [] }) {
  const allOrders = Array.isArray(orders) ? orders : [];
  const validOrders = allOrders.filter((o) => !isOrderCancelled(o));

  let totalRevenueBase = 0;
  let totalGrandBilledBase = 0;
  let totalCostBase = 0;
  let totalCashbackAwardedBase = 0;

  for (const o of validOrders) {
    const m = computeCanonicalOrderMetrics(o);
    totalRevenueBase += m.netSalesBase;
    totalGrandBilledBase += m.invoiceGrandTotalBase;
    totalCostBase += m.itemsCostBase;
    totalCashbackAwardedBase += Number(o?.cashbackAwardedBase || o?.expectedCashbackBase || 0);
  }

  const approvedReturnsLossBase = (Array.isArray(returnsList) ? returnsList : [])
    .filter((r) => r && (r.status === 'مقبول' || r.status === 'تم التعويض' || r.status === 'تم الاستبدال'))
    .reduce((s, r) => s + (Number(r.refundAmountBase) || 0), 0);

  const netProfitBase = totalRevenueBase - totalCostBase - approvedReturnsLossBase;
  const inv = computeCanonicalInventoryStats(parts);

  const totalReceivablesBase = (Array.isArray(clients) ? clients : []).reduce(
    (s, c) => (Number(c?.walletBalance) < 0 ? s + Math.abs(Number(c.walletBalance)) : s),
    0
  );

  const promos = Array.isArray(promoCodes) ? promoCodes : [];
  const activeCouponsCount = promos.filter((p) => p && p.active !== false).length;
  const inactiveCouponsCount = promos.length - activeCouponsCount;

  return {
    totalRevenueBase,
    totalGrandBilledBase,
    totalCostBase,
    approvedReturnsLossBase,
    netProfitBase,
    totalCashbackAwardedBase,
    validOrdersCount: validOrders.length,
    activeOrdersCount: allOrders.filter((o) => o && o.status !== 'تم التسليم' && !isOrderCancelled(o)).length,
    ...inv,
    totalReceivablesBase,
    totalCouponsCount: promos.length,
    activeCouponsCount,
    inactiveCouponsCount
  };
}

/**
 * Arabic HTML5 form validation helper (Fixes Bug #25 — no browser English tooltips in Arabic UI).
 * Attach to any <form> via onInvalidCapture / onInputCapture or call installArabicValidation().
 */
export function getArabicValidationMessage(el) {
  if (!el || !el.validity) return '';
  const v = el.validity;
  if (v.valueMissing) return 'يرجى ملء هذا الحقل المطلوب';
  if (v.typeMismatch) {
    if (el.type === 'email') return 'يرجى إدخال بريد إلكتروني صحيح (مثال: name@example.com)';
    if (el.type === 'url') return 'يرجى إدخال رابط صحيح يبدأ بـ https://';
    return 'القيمة المدخلة غير صحيحة الصيغة';
  }
  if (v.patternMismatch) return 'يرجى مطابقة الصيغة المطلوبة لهذا الحقل';
  if (v.tooShort) return `يجب ألا يقل النص عن ${el.minLength} أحرف`;
  if (v.tooLong) return `يجب ألا يتجاوز النص ${el.maxLength} حرف`;
  if (v.rangeUnderflow) return `يجب أن تكون القيمة ${el.min} أو أكبر`;
  if (v.rangeOverflow) return `يجب أن تكون القيمة ${el.max} أو أقل`;
  if (v.stepMismatch) return 'يرجى إدخال قيمة رقمية صحيحة';
  if (v.badInput) return 'يرجى إدخال رقم صحيح';
  return 'يرجى مراجعة قيمة هذا الحقل';
}

export function installGlobalArabicValidation() {
  if (typeof document === 'undefined' || document.__elzArValidationInstalled) return;
  document.__elzArValidationInstalled = true;

  document.addEventListener(
    'invalid',
    (e) => {
      const target = e.target;
      if (!target || typeof target.setCustomValidity !== 'function') return;
      const isEn = document.documentElement.lang === 'en';
      if (isEn) {
        target.setCustomValidity('');
        return;
      }
      target.setCustomValidity(getArabicValidationMessage(target));
    },
    true
  );

  const clearValidity = (e) => {
    const target = e.target;
    if (target && typeof target.setCustomValidity === 'function') {
      target.setCustomValidity('');
    }
  };
  document.addEventListener('input', clearValidity, true);
  document.addEventListener('change', clearValidity, true);
}

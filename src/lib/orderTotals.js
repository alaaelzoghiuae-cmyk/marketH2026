// Single calculation source for ELZOGHBI MARKET order totals (Section 8.9).
// Shared by Checkout, Print Invoice, Order Detail, and Dashboard KPIs so numbers
// never drift across screens.

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Compute consistent order totals from items and adjustments.
 * Works both for live checkout cart items and persisted order records.
 *
 * @param {Object} input
 * @param {Array<{qty?: number, quantity?: number, unitPriceBase?: number, price?: number, unit_price?: number}>} input.items
 * @param {number} [input.deliveryFeeBase=0]
 * @param {number} [input.discountBase=0]
 * @param {number} [input.bundleDiscountBase=0]
 * @param {number} [input.walletUsedBase=0]
 * @param {number} [input.taxPct=0]
 * @param {number} [input.exchangeRate=1]
 */
export function computeOrderTotals({
  items = [],
  deliveryFeeBase = 0,
  discountBase = 0,
  bundleDiscountBase = 0,
  walletUsedBase = 0,
  taxPct = 0,
  exchangeRate = 1
} = {}) {
  const safeRate = Number(exchangeRate) > 0 ? Number(exchangeRate) : 1;
  const normalizedItems = Array.isArray(items) ? items : [];

  let itemsCount = 0;
  let subtotalBase = 0;
  for (const it of normalizedItems) {
    if (!it) continue;
    const qty = Math.max(0, Number(it.qty ?? it.quantity ?? 0) || 0);
    const unitPriceBase = Math.max(0, Number(it.unitPriceBase ?? it.unitPrice ?? it.unit_price ?? it.price ?? 0) || 0);
    itemsCount += qty;
    subtotalBase += qty * unitPriceBase;
  }
  subtotalBase = round2(subtotalBase);

  const deliveryFee = Math.max(0, round2(deliveryFeeBase));
  const promoDiscount = Math.max(0, round2(discountBase));
  const bundleDiscount = Math.max(0, round2(bundleDiscountBase));
  const totalDiscount = Math.min(subtotalBase, round2(promoDiscount + bundleDiscount));

  const taxableBase = Math.max(0, round2(subtotalBase - totalDiscount));
  const safeTaxPct = Math.max(0, Number(taxPct) || 0);
  const taxBase = safeTaxPct > 0 ? round2(taxableBase * (safeTaxPct / 100)) : 0;

  const grossBeforeWallet = round2(taxableBase + taxBase + deliveryFee);
  const walletUsed = Math.min(grossBeforeWallet, Math.max(0, round2(walletUsedBase)));
  const totalBase = Math.max(0, round2(grossBeforeWallet - walletUsed));

  const toDisplay = (v) => round2(v * safeRate);

  return {
    itemsCount,
    subtotalBase,
    promoDiscountBase: promoDiscount,
    bundleDiscountBase: bundleDiscount,
    discountBase: totalDiscount,
    taxPct: safeTaxPct,
    taxBase,
    deliveryFeeBase: deliveryFee,
    walletUsedBase: walletUsed,
    grossBeforeWalletBase: grossBeforeWallet,
    totalBase,
    // Display currency equivalents
    exchangeRate: safeRate,
    subtotalDisplay: toDisplay(subtotalBase),
    discountDisplay: toDisplay(totalDiscount),
    taxDisplay: toDisplay(taxBase),
    deliveryFeeDisplay: toDisplay(deliveryFee),
    walletUsedDisplay: toDisplay(walletUsed),
    totalDisplay: toDisplay(totalBase)
  };
}

/**
 * Reconcile a persisted order object against computeOrderTotals.
 * Returns { expected, recordedTotal, delta, isConsistent }.
 */
export function reconcileOrderTotals(order) {
  if (!order || typeof order !== 'object') {
    return { expected: computeOrderTotals(), recordedTotal: 0, delta: 0, isConsistent: true };
  }
  const expected = computeOrderTotals({
    items: order.items || [],
    deliveryFeeBase: order.deliveryFeeBase ?? order.delivery_fee_base ?? 0,
    discountBase: order.discountBase ?? order.discount_base ?? 0,
    bundleDiscountBase: order.bundleDiscountBase ?? order.bundle_discount_base ?? 0,
    walletUsedBase: order.walletUsedBase ?? order.wallet_used_base ?? 0,
    taxPct: order.taxPct ?? order.tax_pct ?? 0,
    exchangeRate: order.exchangeRateUsed ?? order.exchange_rate_used ?? 1
  });
  const recordedTotal = round2(order.total ?? order.totalBase ?? expected.totalBase);
  const delta = round2(recordedTotal - expected.totalBase);
  return {
    expected,
    recordedTotal,
    delta,
    isConsistent: Math.abs(delta) <= 0.01
  };
}

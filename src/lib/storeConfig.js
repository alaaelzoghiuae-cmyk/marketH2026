// Centralized store configuration, WhatsApp single source of truth (8.4),
// admin-managed installments (8.1), flash offers (8.13), product margins (8.7),
// bulk repricing preview (8.8), bundle builder (8.11), external photo host (8.12),
// model mapper detector (5.2), and client dedupe/test-row detectors (1.9, 1.10).

import { normalizeModelKey } from './compatibilityEngine.js';

export const DEFAULT_STORE_WHATSAPP = '+44 7412 835581';

/**
 * Section 8.4: Single source of truth for the store WhatsApp number.
 * Reads from siteSettings (server-first) and falls back to the current stored default.
 */
export function getStoreWhatsappNumber(siteSettings = {}) {
  const s = siteSettings && typeof siteSettings === 'object' ? siteSettings : {};
  const raw =
    s.whatsappNumber ||
    s.contactWhatsapp ||
    s.storeWhatsapp ||
    (s.footerConfig && s.footerConfig.whatsappUrl ? String(s.footerConfig.whatsappUrl).replace(/^https?:\/\/wa\.me\//i, '').split('?')[0] : '') ||
    DEFAULT_STORE_WHATSAPP;
  return String(raw || DEFAULT_STORE_WHATSAPP).trim();
}

/**
 * Returns digits-only international WhatsApp phone (no + or spaces).
 * Converts Egyptian local 01xxxxxxxxx -> 201xxxxxxxxx automatically.
 */
export function normalizeWhatsappDigits(rawPhone) {
  const digits = String(rawPhone || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('01') && digits.length === 11) return `20${digits.slice(1)}`;
  if (digits.startsWith('00')) return digits.slice(2);
  return digits;
}

export function buildStoreWhatsappUrl(siteSettings = {}, message = '') {
  const digits = normalizeWhatsappDigits(getStoreWhatsappNumber(siteSettings));
  if (!digits) return message ? `https://wa.me/?text=${encodeURIComponent(message)}` : 'https://wa.me/';
  return message
    ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
    : `https://wa.me/${digits}`;
}

export function buildCustomerWhatsappUrl(customerPhone, message = '') {
  const digits = normalizeWhatsappDigits(customerPhone);
  if (!digits) return '';
  return message
    ? `https://wa.me/${digits}?text=${encodeURIComponent(message)}`
    : `https://wa.me/${digits}`;
}

/**
 * Section 8.1: Admin-managed installment partners calculator.
 * NEVER invents partners or rates. Returns [] (hidden) until at least one active partner exists.
 *
 * Partner shape: { id, name, months, ratePct, downPaymentPct, minAmount, active }
 */
export function computePartnerInstallments(priceEgp, partners = []) {
  const price = Number(priceEgp) || 0;
  if (price <= 0 || !Array.isArray(partners) || partners.length === 0) return [];

  const activePartners = partners.filter(
    (p) => p && p.active === true && String(p.name || '').trim().length > 0 && Number(p.months) > 0
  );
  if (activePartners.length === 0) return [];

  const plans = [];
  for (const p of activePartners) {
    const minAmount = Math.max(0, Number(p.minAmount) || 0);
    if (price < minAmount) continue;

    const months = Math.max(1, Math.round(Number(p.months)));
    const ratePct = Math.max(0, Number(p.ratePct) || 0);
    const downPaymentPct = Math.min(90, Math.max(0, Number(p.downPaymentPct) || 0));

    const downPayment = Math.round(price * (downPaymentPct / 100));
    const principal = Math.max(0, price - downPayment);
    // Flat/total period interest rate configured by the owner for the term
    const totalInterest = Math.round(principal * (ratePct / 100));
    const financedTotal = principal + totalInterest;
    const monthly = Math.ceil(financedTotal / months);
    const totalCost = downPayment + monthly * months;
    const extraOverCash = Math.max(0, totalCost - price);

    plans.push({
      id: p.id || `${p.name}_${months}`,
      name: String(p.name).trim(),
      months,
      ratePct,
      downPaymentPct,
      downPayment,
      principal,
      monthly,
      totalInterest: extraOverCash,
      totalCost,
      cashPrice: price
    });
  }
  return plans.sort((a, b) => a.monthly - b.monthly);
}

/**
 * Section 8.7: Dashboard-only product margin calculator.
 */
export function computeMarginInfo(basePrice, costPrice) {
  const sell = Number(basePrice) || 0;
  const cost = Number(costPrice) || 0;
  if (sell <= 0 || cost <= 0) {
    return { hasCost: cost > 0, profitEgp: 0, marginPct: 0, markupPct: 0, status: 'missing_cost' };
  }
  const profitEgp = Math.round((sell - cost) * 100) / 100;
  const marginPct = Math.round((profitEgp / sell) * 1000) / 10;
  const markupPct = Math.round((profitEgp / cost) * 1000) / 10;
  const status = profitEgp < 0 ? 'loss' : marginPct < 10 ? 'low' : 'healthy';
  return { hasCost: true, profitEgp, marginPct, markupPct, status };
}

/**
 * Section 8.8: Bulk repricing preview generator (brand / category / type, % or fixed EGP).
 */
export function computeBulkRepricePreview(parts = [], models = [], rule = {}) {
  const {
    brand = 'ALL',
    category = 'ALL',
    modelId = 'ALL',
    mode = 'percent', // 'percent' | 'fixed'
    value = 0,
    roundTo = 5,
    minFloor = 1
  } = rule || {};

  const numVal = Number(value) || 0;
  const safeRound = Math.max(1, Number(roundTo) || 1);
  const modelMap = new Map((models || []).map((m) => [String(m.id), m]));

  const changes = [];
  for (const p of parts || []) {
    if (!p || !p.id) continue;
    const mod = modelMap.get(String(p.modelId || p.model_id || ''));
    const pBrand = mod ? String(mod.brand || '').trim() : '';
    const pCat = String(p.category || '').trim();

    if (brand !== 'ALL' && pBrand.toLowerCase() !== String(brand).toLowerCase()) continue;
    if (category !== 'ALL' && pCat.toLowerCase() !== String(category).toLowerCase()) continue;
    if (modelId !== 'ALL' && String(p.modelId || p.model_id) !== String(modelId)) continue;

    const oldPrice = Number(p.basePrice ?? p.base_price ?? 0) || 0;
    if (oldPrice <= 0) continue;

    let rawNext = mode === 'fixed' ? oldPrice + numVal : oldPrice * (1 + numVal / 100);
    let nextPrice = Math.max(minFloor, Math.round(rawNext / safeRound) * safeRound);
    if (nextPrice === oldPrice) continue;

    changes.push({
      id: p.id,
      sku: p.sku || '',
      name: p.name || '',
      brand: pBrand,
      category: pCat,
      oldPrice,
      newPrice: nextPrice,
      delta: nextPrice - oldPrice,
      deltaPct: Math.round(((nextPrice - oldPrice) / oldPrice) * 1000) / 10
    });
  }

  return {
    matchedCount: changes.length,
    changes,
    totalDelta: changes.reduce((s, c) => s + c.delta, 0)
  };
}

/**
 * Section 8.13: Flash offers evaluator (server-first timestamps, stock cap, auto-expire).
 * Guarantees original price restoration even if the admin dashboard is closed.
 */
export function evaluateFlashOffer(offer, nowMs = Date.now()) {
  if (!offer || !offer.active) return { status: 'inactive', isActive: false, remainingMs: 0, remainingStock: 0 };
  const startMs = offer.startsAt ? new Date(offer.startsAt).getTime() : 0;
  const endMs = offer.endsAt ? new Date(offer.endsAt).getTime() : 0;
  const stockCap = Number(offer.stockCap) || 0;
  const claimed = Number(offer.claimedCount) || 0;
  const remainingStock = stockCap > 0 ? Math.max(0, stockCap - claimed) : Infinity;

  if (startMs && nowMs < startMs) {
    return { status: 'scheduled', isActive: false, remainingMs: startMs - nowMs, remainingStock };
  }
  if (endMs && nowMs >= endMs) {
    return { status: 'expired', isActive: false, remainingMs: 0, remainingStock };
  }
  if (stockCap > 0 && claimed >= stockCap) {
    return { status: 'sold_out', isActive: false, remainingMs: Math.max(0, endMs - nowMs), remainingStock: 0 };
  }
  return {
    status: 'active',
    isActive: true,
    remainingMs: endMs ? Math.max(0, endMs - nowMs) : 0,
    remainingStock
  };
}

export function getActiveFlashPriceForPart(part, flashOffers = [], nowMs = Date.now()) {
  if (!part || !Array.isArray(flashOffers) || flashOffers.length === 0) return null;
  const basePrice = Number(part.basePrice ?? part.base_price ?? 0) || 0;
  if (basePrice <= 0) return null;

  for (const offer of flashOffers) {
    if (!offer || String(offer.partId) !== String(part.id)) continue;
    const state = evaluateFlashOffer(offer, nowMs);
    if (!state.isActive) continue;

    let flashPrice = basePrice;
    if (Number(offer.flashPrice) > 0) {
      flashPrice = Math.min(basePrice, Math.round(Number(offer.flashPrice)));
    } else if (Number(offer.discountPct) > 0) {
      flashPrice = Math.max(1, Math.round(basePrice * (1 - Math.min(90, Number(offer.discountPct)) / 100)));
    }
    if (flashPrice >= basePrice) continue;
    return {
      offer,
      flashPrice,
      originalPrice: basePrice,
      savings: basePrice - flashPrice,
      savingsPct: Math.round(((basePrice - flashPrice) / basePrice) * 100),
      remainingMs: state.remainingMs,
      remainingStock: state.remainingStock
    };
  }
  return null;
}

/**
 * Section 8.11: Customer Build-Your-Bundle compatibility, stock, and discount evaluator.
 */
export function evaluateBundleSelection(
  selectedPartIds = [],
  parts = [],
  models = [],
  compatEntries = [],
  discountRules = []
) {
  const partMap = new Map((parts || []).map((p) => [String(p.id), p]));
  const modelMap = new Map((models || []).map((m) => [String(m.id), m]));
  const items = [];
  const stockIssues = [];

  for (const pid of selectedPartIds || []) {
    const p = partMap.get(String(pid));
    if (!p) continue;
    const stock = Number(p.stock) || 0;
    const soldOut = Boolean(p.soldOut || p.sold_out) || stock <= 0;
    const mod = modelMap.get(String(p.modelId || p.model_id || ''));
    const modelLabel = mod ? `${mod.brand || ''} ${mod.name || ''}`.trim() : '';
    items.push({
      part: p,
      modelLabel,
      stock,
      inStock: !soldOut,
      price: Number(p.basePrice ?? p.base_price ?? 0) || 0
    });
    if (soldOut) {
      stockIssues.push({ partId: p.id, name: p.name, reason: 'نفد من المخزن' });
    }
  }

  // Check model compatibility across chosen items using Section 5 compatibility data
  const compatNotes = [];
  let compatibilityStatus = 'compatible'; // 'compatible' | 'mixed_models' | 'empty'
  if (items.length === 0) {
    compatibilityStatus = 'empty';
  } else if (items.length >= 2) {
    const modelKeys = items.map((it) => normalizeModelKey(it.modelLabel)).filter(Boolean);
    const uniqueKeys = [...new Set(modelKeys)];
    if (uniqueKeys.length > 1) {
      // Check if Section 5 compatibility data links these models
      const linked = uniqueKeys.every((k1) =>
        uniqueKeys.every((k2) => {
          if (k1 === k2) return true;
          return (compatEntries || []).some((entry) => {
            const list = [
              normalizeModelKey(entry.sourceModel || entry.source_model || entry.model_name || ''),
              ...(Array.isArray(entry.compatibleModels || entry.compatible_models)
                ? (entry.compatibleModels || entry.compatible_models).map((x) => normalizeModelKey(x))
                : [])
            ];
            return list.includes(k1) && list.includes(k2);
          });
        })
      );
      if (linked) {
        compatNotes.push('✓ الموديلات المختارة متوافقة ومؤكدة في قاعدة التوافقات');
      } else {
        compatibilityStatus = 'mixed_models';
        compatNotes.push('تنبيه: الباقة تحتوي على قطع لموديلات مختلفة (تأكد من التوافق قبل التأكيد)');
      }
    } else if (uniqueKeys.length === 1) {
      compatNotes.push('✓ كل القطع لنفس الموديل ومتوافقة 100%');
    }
  }

  const subtotal = items.reduce((s, it) => s + it.price, 0);
  // Pick best matching active discount rule by minItems
  const sortedRules = (Array.isArray(discountRules) ? discountRules : [])
    .filter((r) => r && r.active !== false && items.length >= (Number(r.minItems) || 2))
    .sort((a, b) => (Number(b.minItems) || 0) - (Number(a.minItems) || 0));

  const appliedRule = sortedRules[0] || null;
  let discountAmount = 0;
  if (appliedRule) {
    if (appliedRule.type === 'fixed') {
      discountAmount = Math.min(subtotal, Math.max(0, Number(appliedRule.value) || 0));
    } else {
      discountAmount = Math.round(subtotal * (Math.min(50, Math.max(0, Number(appliedRule.value) || 0)) / 100));
    }
  }

  return {
    items,
    itemCount: items.length,
    subtotal,
    appliedRule,
    discountAmount,
    finalTotal: Math.max(0, subtotal - discountAmount),
    stockIssues,
    allInStock: stockIssues.length === 0 && items.length > 0,
    compatibilityStatus,
    compatNotes
  };
}

/**
 * Section 3.1 & 8.12: External image URL validator & photo review external host check.
 */
export function validateExternalImageUrl(url) {
  const s = String(url || '').trim();
  if (!s) return { valid: false, reason: 'empty' };
  if (/supabase\.co\/storage/i.test(s)) {
    return { valid: false, reason: 'supabase_storage_blocked' };
  }
  try {
    const parsed = new URL(s);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, reason: 'invalid_protocol' };
    }
    return { valid: true, url: parsed.toString() };
  } catch {
    return { valid: false, reason: 'invalid_url' };
  }
}

export function isExternalPhotoHostConfigured(siteSettings = {}) {
  const cfg = siteSettings?.externalPhotoHost || {};
  return Boolean(cfg.enabled && String(cfg.uploadUrl || '').trim().startsWith('https://'));
}

/**
 * Section 1.9: Detect duplicate-phone client rows without modifying or deleting data.
 */
export function detectDuplicatePhoneClients(clients = []) {
  const byPhone = new Map();
  for (const c of clients || []) {
    if (!c || !c.id) continue;
    const norm = normalizeWhatsappDigits(c.phone);
    if (!norm || norm.length < 8) continue;
    if (!byPhone.has(norm)) byPhone.set(norm, []);
    byPhone.get(norm).push(c);
  }
  const groups = [];
  for (const [phone, rows] of byPhone.entries()) {
    if (rows.length > 1) {
      groups.push({ phone, rows });
    }
  }
  return groups;
}

/**
 * Section 1.10: Detect test/live-graft rows (cli_LIVE_GRAFT, req_LIVE_SHOP*, TEST_*) safely.
 */
const TEST_ROW_RE = /^(?:cli_LIVE_|req_LIVE_|TEST_|test_|smoke_|qa_)/i;
// Owner-created QA rows are named "TEST فحص / TEST عميل واجهة / TEST ترقية"
// with synthetic phones like 01000000006. A TEST-prefixed name alone is NOT
// enough (a real shop could brand itself TEST) — require the synthetic phone
// pattern too: Egyptian mobile whose subscriber part is mostly zeros.
const TEST_NAME_RE = /^\s*TEST(?:\b|[_\-\s])/i;
const TEST_PHONE_RE = /^(?:\+?20|0)?1[0125]0{5,}\d{1,3}$/;
export function isTestAccountRow(row = {}) {
  if (!row) return false;
  if (TEST_ROW_RE.test(String(row.id || ''))) return true;
  const name = String(row.shopName || row.name || '');
  if (/\b(LIVE_GRAFT|LIVE_SHOP|TEST_USER)\b/i.test(name)) return true;
  const phone = String(row.phone || '').replace(/[^0-9+]/g, '');
  return TEST_NAME_RE.test(name) && TEST_PHONE_RE.test(phone);
}
export function detectTestAccountRows(clients = [], accountRequests = []) {
  const testClients = (clients || []).filter((c) => isTestAccountRow(c));
  const testRequests = (accountRequests || []).filter((r) => isTestAccountRow(r));
  return { testClients, testRequests, total: testClients.length + testRequests.length };
}

/**
 * Section 5.2: Detect category-named models awaiting proper Brand > Model/Type mapping.
 */
const CATEGORY_NAME_RE = /(?:شاحن|كابل|كابلات|سماعة|سماعات|جراب|جرابات|اسكرين|اسكرينة|باور\s*بانك|بطارية|بطاريات|شاشات|فلاتة|اكسسوار|إكسسوار|ملحقات|كفر|وصلة|مكبر|حامل|ستاند|ساعة|ساعات|ايربودز|charger|cable|earphone|headphone|case|cover|screen\s*protector|power\s*bank|accessory|accessories|adapter|holder|general|عام|أقسام|متنوع)/i;
export function detectCategoryNamedModels(models = []) {
  return (models || []).filter((m) => {
    if (!m || !m.id) return false;
    const name = String(m.name || '').trim();
    const brand = String(m.brand || '').trim();
    if (!name) return true;
    return CATEGORY_NAME_RE.test(name) || /^(?:عام|أقسام عامة|general|other|متنوع)$/i.test(brand);
  });
}

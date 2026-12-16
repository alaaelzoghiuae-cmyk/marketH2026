// «التوافقات» — Parts Compatibility Informational Engine (Information-Only, Zero Sales/Prices)
import { recordCacheHit, recordNetworkEgress, estimateJsonBytes } from './egressTelemetry.js';

export const DEFAULT_COMPAT_PART_TYPES = [
  { id: 'screens',           name_ar: 'شاشات',             icon_key: 'Smartphone',      sort_order: 1,  active: true },
  { id: 'batteries',         name_ar: 'بطاريات',           icon_key: 'BatteryCharging', sort_order: 2,  active: true },
  { id: 'charging_boards',   name_ar: 'بورد شحن',          icon_key: 'PlugZap',         sort_order: 3,  active: true },
  { id: 'power_volume_flex', name_ar: 'فلات باور وفوليوم', icon_key: 'Sliders',         sort_order: 4,  active: true },
  { id: 'main_flex',         name_ar: 'فلات رئيسي',        icon_key: 'Cable',           sort_order: 5,  active: true },
  { id: 'screen_connectors', name_ar: 'قواعد شاشة',        icon_key: 'Cpu',             sort_order: 6,  active: true },
  { id: 'iphone_flex',       name_ar: 'فلات آيفون',        icon_key: 'CircuitBoard',    sort_order: 7,  active: true },
  { id: 'back_covers',       name_ar: 'ظهر',               icon_key: 'Shield',          sort_order: 8,  active: true },
  { id: 'cameras',           name_ar: 'كاميرا',            icon_key: 'Camera',          sort_order: 9,  active: true },
  { id: 'fingerprints',      name_ar: 'بصمة',              icon_key: 'Fingerprint',     sort_order: 10, active: true },
  { id: 'chassis',           name_ar: 'شاصي',              icon_key: 'Frame',           sort_order: 11, active: true },
  { id: 'speakers',          name_ar: 'جرس',               icon_key: 'Volume2',         sort_order: 12, active: true },
];

export const DEFAULT_COMPAT_BRANDS = [
  'Samsung', 'iPhone', 'Xiaomi', 'Redmi', 'Poco', 'Huawei', 'Honor',
  'Infinix', 'Tecno', 'Realme', 'Oppo', 'Vivo', 'Itel', 'ZTE',
  'Nokia', 'Motorola', 'OnePlus', 'Google Pixel', 'Lenovo', 'Nothing'
];

// Clearly marked illustrative demo records ONLY (shown only when admin opts in or DB has 0 records,
// always badged as «بيانات تجريبية للتوضيح» and removable from the Admin panel).
export const DEMO_COMPAT_ENTRIES = [
  {
    id: 'demo-screen-spark10',
    part_type_id: 'screens',
    title: 'شاشة عرض كاملة LCD (مثال توضيحي لتوافق عبر العلامات)',
    part_codes: ['LCD-SP10-DEMO'],
    compatible_models: [
      { brand: 'Tecno', model: 'Spark 10' },
      { brand: 'Infinix', model: 'Hot 10 Play' },
      { brand: 'Itel', model: 'A70' },
    ],
    quality_notes: 'درجة أولى / بدون فريم',
    notes: 'مثال تجريبي لتوضيح التوافق المشترك بين أكثر من شركة — قابل للحذف أو الاستبدال من لوحة التحكم.',
    is_demo: true,
    active: true,
  },
  {
    id: 'demo-battery-bl49ft',
    part_type_id: 'batteries',
    title: 'بطارية داخلية كود BL-49FT (مثال توضيحي)',
    part_codes: ['BL-49FT'],
    compatible_models: [
      { brand: 'Infinix', model: 'Hot 11 Play' },
      { brand: 'Tecno', model: 'Spark 7' },
    ],
    quality_notes: 'أصلي / سعة كاملة',
    notes: 'مثال تجريبي لكود البطارية — قابل للحذف من لوحة التحكم.',
    is_demo: true,
    active: true,
  },
  {
    id: 'demo-battery-bn57',
    part_type_id: 'batteries',
    title: 'بطارية داخلية كود BN57 (مثال توضيحي)',
    part_codes: ['BN57'],
    compatible_models: [
      { brand: 'Xiaomi', model: 'Redmi Note 10' },
      { brand: 'Poco', model: 'X3 Pro' },
    ],
    quality_notes: 'أصلي',
    notes: 'مثال تجريبي — قابل للحذف من لوحة التحكم.',
    is_demo: true,
    active: true,
  },
  {
    id: 'demo-screen-a30',
    part_type_id: 'screens',
    title: 'شاشة OLED كاملة مع فريم (مثال توضيحي)',
    part_codes: ['GH82-19204A'],
    compatible_models: [
      { brand: 'Samsung', model: 'A30' },
      { brand: 'Samsung', model: 'A50' },
      { brand: 'Samsung', model: 'A30s' },
    ],
    quality_notes: 'OLED / مع فريم',
    notes: 'مثال تجريبي — قابل للحذف من لوحة التحكم.',
    is_demo: true,
    active: true,
  },
];

/**
 * Normalizes model/part search strings so SPARK10 === SPARK 10, a-30 === A30, etc.
 */
export function normalizeCompatQuery(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\s\-_/.:+()]+/g, '')
    .trim();
}

export function normalizeModelList(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const out = [];
  for (const item of raw) {
    if (!item) continue;
    let brand = '';
    let model = '';
    if (typeof item === 'string') {
      const parts = item.trim().split(/\s+/);
      brand = parts[0] || '';
      model = parts.slice(1).join(' ').trim() || brand;
    } else {
      brand = String(item.brand || '').trim();
      model = String(item.model || '').trim();
    }
    if (!brand && !model) continue;
    const key = normalizeCompatQuery(`${brand} ${model}`);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ brand: brand || 'أخرى', model: model || brand });
  }
  return out;
}

export function entryHasCrossBrand(entry) {
  const models = normalizeModelList(entry?.compatible_models);
  const brands = new Set(models.map((m) => normalizeCompatQuery(m.brand)).filter(Boolean));
  return brands.size > 1;
}

export function extractEntryBrands(entry) {
  const models = normalizeModelList(entry?.compatible_models);
  const map = new Map();
  for (const m of models) {
    const k = normalizeCompatQuery(m.brand);
    if (k && !map.has(k)) map.set(k, m.brand);
  }
  return Array.from(map.values());
}

/**
 * Matches a compatibility entry against a user query (model, brand+model, part code, or title).
 */
export function matchesCompatEntry(entry, rawQuery) {
  const qNorm = normalizeCompatQuery(rawQuery);
  if (!qNorm) return true;
  const tokens = String(rawQuery || '')
    .trim()
    .split(/\s+/)
    .map(normalizeCompatQuery)
    .filter(Boolean);

  const models = normalizeModelList(entry?.compatible_models);
  const codes = Array.isArray(entry?.part_codes) ? entry.part_codes : [];
  const haystackParts = [
    entry?.title || '',
    entry?.quality_notes || '',
    entry?.notes || '',
    ...codes,
    ...models.map((m) => `${m.brand} ${m.model}`),
    ...models.map((m) => m.model),
    ...models.map((m) => m.brand),
  ].map(normalizeCompatQuery);

  const combined = haystackParts.join(' ');
  if (haystackParts.some((h) => h.includes(qNorm))) return true;
  if (tokens.length > 1 && tokens.every((tk) => combined.includes(tk))) return true;
  return false;
}

/**
 * Filters entries either globally (when globalSearch is active with a non-empty query)
 * or scoped by partTypeId + brand + query.
 */
export function filterCompatEntries(entries, { query = '', partTypeId = '', brand = '', globalSearch = true } = {}) {
  const list = Array.isArray(entries) ? entries.filter((e) => e && e.active !== false) : [];
  const hasQuery = Boolean(normalizeCompatQuery(query));
  const brandNorm = normalizeCompatQuery(brand);

  return list.filter((entry) => {
    if (hasQuery && globalSearch) {
      return matchesCompatEntry(entry, query);
    }
    if (partTypeId && entry.part_type_id !== partTypeId) return false;
    if (brandNorm) {
      const models = normalizeModelList(entry.compatible_models);
      const hasBrand = models.some((m) => normalizeCompatQuery(m.brand) === brandNorm);
      if (!hasBrand) return false;
    }
    if (hasQuery && !matchesCompatEntry(entry, query)) return false;
    return true;
  });
}

/**
 * Computes brand cards and item counts for Step 2, respecting selected partTypeId.
 */
export function computeBrandCounts(entries, partTypeId = '') {
  const list = (Array.isArray(entries) ? entries : []).filter(
    (e) => e && e.active !== false && (!partTypeId || e.part_type_id === partTypeId)
  );
  const counts = new Map();
  for (const b of DEFAULT_COMPAT_BRANDS) {
    counts.set(normalizeCompatQuery(b), { brand: b, count: 0 });
  }
  for (const entry of list) {
    const entryBrands = extractEntryBrands(entry);
    for (const b of entryBrands) {
      const k = normalizeCompatQuery(b);
      if (!counts.has(k)) counts.set(k, { brand: b, count: 0 });
      counts.get(k).count += 1;
    }
  }
  return Array.from(counts.values()).sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    return a.brand.localeCompare(b.brand);
  });
}

/**
 * Deep link builder & parser for shareable compatibility links.
 */
export function buildCompatDeepLink({ query = '', partTypeId = '', brand = '', itemId = '' } = {}) {
  const params = new URLSearchParams();
  if (partTypeId) params.set('type', partTypeId);
  if (brand) params.set('brand', brand);
  if (query) params.set('q', query);
  if (itemId) params.set('item', itemId);
  const qs = params.toString();
  const base = typeof window !== 'undefined'
    ? `${window.location.origin}${window.location.pathname}`
    : '';
  return `${base}#/compatibility${qs ? `?${qs}` : ''}`;
}

export function parseCompatDeepLink(hashStr = '', searchStr = '') {
  const h = String(hashStr || '');
  const isCompatHash = h.toLowerCase().startsWith('#/compatibility') || h.toLowerCase().startsWith('#compatibility');
  const sp = new URLSearchParams(String(searchStr || ''));
  const isCompatParam = sp.get('tab') === 'compatibility' || sp.get('service') === 'parts_compat';
  if (!isCompatHash && !isCompatParam) return null;

  const qPart = h.includes('?') ? h.slice(h.indexOf('?') + 1) : '';
  const hp = new URLSearchParams(qPart);
  return {
    partTypeId: hp.get('type') || sp.get('type') || '',
    brand: hp.get('brand') || sp.get('brand') || '',
    query: hp.get('q') || sp.get('q') || '',
    itemId: hp.get('item') || sp.get('item') || '',
  };
}

/**
 * CSV Bulk Parser for Admin Import.
 * Expected columns: part_type_id, title, compatible_models (e.g. "Tecno:Spark 10 | Infinix:Hot 10 Play"), part_codes (e.g. "BL-49FT;BN57"), quality_notes, notes
 */
export function parseCompatCsv(csvText, validTypeIds = null) {
  const lines = String(csvText || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return { rows: [], errors: ['الملف فارغ أو لا يحتوي صفوف بيانات بعد العناوين.'] };

  const parseLine = (line) => {
    const out = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = !inQ;
      } else if (ch === ',' && !inQ) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  const headers = parseLine(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, '_'));
  const idxOf = (...names) => headers.findIndex((h) => names.includes(h));
  const iType = idxOf('part_type_id', 'type', 'part_type', 'النوع');
  const iTitle = idxOf('title', 'name', 'العنوان');
  const iModels = idxOf('compatible_models', 'models', 'الموديلات');
  const iCodes = idxOf('part_codes', 'codes', 'الأكواد');
  const iQuality = idxOf('quality_notes', 'quality', 'الجودة');
  const iNotes = idxOf('notes', 'ملاحظات');

  const rows = [];
  const errors = [];

  for (let r = 1; r < lines.length; r++) {
    const cols = parseLine(lines[r]);
    const part_type_id = (cols[iType >= 0 ? iType : 0] || 'screens').trim();
    const title = (cols[iTitle >= 0 ? iTitle : 1] || '').trim();
    const rawModels = (cols[iModels >= 0 ? iModels : 2] || '').trim();
    const rawCodes = (cols[iCodes >= 0 ? iCodes : 3] || '').trim();
    const quality_notes = (cols[iQuality >= 0 ? iQuality : 4] || '').trim();
    const notes = (cols[iNotes >= 0 ? iNotes : 5] || '').trim();

    if (!title) {
      errors.push(`صف ${r + 1}: العنوان مطلوب.`);
      continue;
    }
    if (validTypeIds && !validTypeIds.has(part_type_id)) {
      errors.push(`صف ${r + 1}: نوع القطعة "${part_type_id}" غير موجود.`);
      continue;
    }

    const compatible_models = rawModels
      .split(/[|،\n]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .map((pair) => {
        if (pair.includes(':')) {
          const [b, ...rest] = pair.split(':');
          return { brand: b.trim(), model: rest.join(':').trim() };
        }
        const parts = pair.split(/\s+/);
        return { brand: parts[0] || '', model: parts.slice(1).join(' ').trim() || parts[0] || '' };
      })
      .filter((m) => m.brand && m.model);

    if (!compatible_models.length) {
      errors.push(`صف ${r + 1}: يجب إدخال موديل متوافق واحد على الأقل (مثال: Tecno:Spark 10 | Infinix:Hot 10 Play).`);
      continue;
    }

    const part_codes = rawCodes
      ? rawCodes.split(/[;|،\s]+/).map((c) => c.trim()).filter(Boolean)
      : [];

    rows.push({
      part_type_id,
      title,
      part_codes,
      compatible_models,
      quality_notes,
      notes,
      is_demo: false,
      active: true,
    });
  }

  return { rows, errors };
}

export function parseCompatJson(jsonText, validTypeIds = null) {
  try {
    const parsed = JSON.parse(jsonText);
    const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.entries) ? parsed.entries : null);
    if (!arr) return { rows: [], errors: ['ملف JSON يجب أن يكون مصفوفة عناصر أو كائن يحتوي على entries.'] };
    const rows = [];
    const errors = [];
    arr.forEach((item, idx) => {
      const part_type_id = String(item?.part_type_id || 'screens').trim();
      const title = String(item?.title || '').trim();
      const compatible_models = normalizeModelList(item?.compatible_models);
      if (!title || !compatible_models.length) {
        errors.push(`عنصر #${idx + 1}: العنوان والموديلات المتوافقة مطلوبة.`);
        return;
      }
      if (validTypeIds && !validTypeIds.has(part_type_id)) {
        errors.push(`عنصر #${idx + 1}: نوع القطعة "${part_type_id}" غير موجود.`);
        return;
      }
      const part_codes = Array.isArray(item?.part_codes)
        ? item.part_codes.map((c) => String(c || '').trim()).filter(Boolean)
        : String(item?.part_codes || '').split(/[;|،]+/).map((c) => c.trim()).filter(Boolean);
      rows.push({
        part_type_id,
        title,
        part_codes,
        compatible_models,
        quality_notes: String(item?.quality_notes || '').trim(),
        notes: String(item?.notes || '').trim(),
        is_demo: Boolean(item?.is_demo),
        active: item?.active !== false,
      });
    });
    return { rows, errors };
  } catch {
    return { rows: [], errors: ['تعذّر قراءة ملف JSON — تأكد من صحة الصياغة.'] };
  }
}

// ============================================================================
// Lightweight Column-Explicit Supabase Fetcher with 10-min SWR Cache (Egress-Safe)
// ============================================================================
const COMPAT_CACHE_KEY = 'elzoghbi_compat_cache_v1';
const COMPAT_CACHE_TTL_MS = 10 * 60 * 1000;
let memCache = null;

export function invalidateCompatCache() {
  memCache = null;
  try { window.localStorage.removeItem(COMPAT_CACHE_KEY); } catch {}
}

export async function fetchCompatData({ sbUrl, sbKey, authHeader = '', forceNetwork = false } = {}) {
  const now = Date.now();
  if (!forceNetwork && memCache && now - memCache.ts < COMPAT_CACHE_TTL_MS) {
    recordCacheHit('compatibility_entries', 'cache');
    return memCache.data;
  }
  if (!forceNetwork) {
    try {
      const raw = window.localStorage.getItem(COMPAT_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.ts && now - parsed.ts < COMPAT_CACHE_TTL_MS && Array.isArray(parsed.data?.partTypes)) {
          memCache = parsed;
          recordCacheHit('compatibility_entries', 'cache');
          return parsed.data;
        }
      }
    } catch {}
  }

  if (!sbUrl || !sbKey) {
    return { partTypes: DEFAULT_COMPAT_PART_TYPES, entries: [], source: 'offline', tableMissing: false };
  }

  const base = String(sbUrl).replace(/\/+$/, '');
  const headers = {
    apikey: sbKey,
    Authorization: authHeader || `Bearer ${sbKey}`,
  };

  const TYPE_COLS = 'id,name_ar,icon_key,sort_order,active';
  const ENTRY_COLS = 'id,part_type_id,title,part_codes,compatible_models,quality_notes,notes,is_demo,active,updated_at';

  try {
    const [rTypes, rEntries] = await Promise.all([
      fetch(`${base}/rest/v1/compatibility_part_types?select=${TYPE_COLS}&order=sort_order.asc&limit=100`, { headers }),
      fetch(`${base}/rest/v1/compatibility_entries?select=${ENTRY_COLS}&order=updated_at.desc&limit=1500`, { headers }),
    ]);

    if (rTypes.status === 404 || rEntries.status === 404) {
      return { partTypes: DEFAULT_COMPAT_PART_TYPES, entries: [], source: 'missing_sql', tableMissing: true };
    }
    if (!rTypes.ok || !rEntries.ok) {
      const errTxt = await (rEntries.ok ? rTypes.text() : rEntries.text()).catch(() => '');
      return {
        partTypes: DEFAULT_COMPAT_PART_TYPES,
        entries: [],
        source: 'error',
        error: errTxt || `HTTP ${rTypes.status}/${rEntries.status}`,
      };
    }

    const types = await rTypes.json();
    const entries = await rEntries.json();
    recordNetworkEgress('compatibility_part_types', estimateJsonBytes(types));
    recordNetworkEgress('compatibility_entries', estimateJsonBytes(entries));

    const data = {
      partTypes: Array.isArray(types) && types.length ? types : DEFAULT_COMPAT_PART_TYPES,
      entries: Array.isArray(entries) ? entries : [],
      source: 'server',
      tableMissing: false,
    };
    memCache = { ts: now, data };
    try { window.localStorage.setItem(COMPAT_CACHE_KEY, JSON.stringify(memCache)); } catch {}
    return data;
  } catch (e) {
    return { partTypes: DEFAULT_COMPAT_PART_TYPES, entries: [], source: 'error', error: e?.message || 'network_error' };
  }
}

/**
 * Section 5.3: Prevent duplicate compatibility entries on future imports
 * (works cleanly both before and after SQL 49 dedupe 427 -> 399).
 */

export function normalizeModelKey(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, '')
    .trim();
}

export function dedupeCompatibilityEntries(entries = []) {
  const seen = new Set();
  const unique = [];
  let duplicatesSkipped = 0;
  for (const row of entries || []) {
    if (!row) continue;
    const partType = String(row.part_type || row.partType || '').trim().toLowerCase();
    const models = Array.isArray(row.compatible_models || row.compatibleModels)
      ? (row.compatible_models || row.compatibleModels)
      : [];
    const normModels = [...new Set(models.map((m) => normalizeModelKey(m)).filter(Boolean))].sort();
    const src = normalizeModelKey(row.source_model || row.sourceModel || row.model_name || '');
    const sig = `${partType}|${src}|${normModels.join(',')}`;
    if (seen.has(sig)) {
      duplicatesSkipped += 1;
      continue;
    }
    seen.add(sig);
    unique.push(row);
  }
  return { unique, duplicatesSkipped };
}

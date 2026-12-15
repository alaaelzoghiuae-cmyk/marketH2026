
/**
 * KROMBO PLATFORM — unified service platform for all Krombo (كرومبو) services.
 * Server-first flags hydration: server table `krombo_feature_flags` / view `krombo_flags_public`
 * is the single source of truth; localStorage acts only as a read-through cache.
 */

// ---------------------------------------------------------------------------
// 1) SERVICE REGISTRY
// ---------------------------------------------------------------------------
export const KROMBO_SERVICE_REGISTRY = [
  { id: 'guide', name: 'دليل الموبايلات', type: 'catalog', sources: ['gsmarena_api', 'supabase_guide'], freshnessMin: 60 * 24 * 7, desc: 'مواصفات وأسعار الموبايلات العالمية + الدليل المحلي المحفوظ' },
  { id: 'compare', name: 'قارن بنفسك', type: 'live', sources: ['gsmarena_api'], freshnessMin: 60 * 24, desc: 'مقارنة مواصفات جهازين من GSMArena' },
  { id: 'reviews', name: 'تحريات كرومبو: تقييم المحلات', type: 'hybrid', sources: ['google_places', 'openstreetmap', 'supabase_reviews'], freshnessMin: 60 * 24, desc: 'تقييمات المحلات والمنصات من خرائط جوجل وOSM ومراجعات المتجر' },
  { id: 'trust', name: 'كشّاف النصب', type: 'live', sources: ['trust_live'], freshnessMin: 60, desc: 'فحص أرقام وصفحات وروابط ضد مؤشرات الاحتيال' },
  { id: 'news', name: 'آخر الأخبار', type: 'live', sources: ['news_rss'], freshnessMin: 60, desc: 'أخبار الموبايلات من خلاصات RSS عربية وعالمية' },
  { id: 'wearables', name: 'ساعات وسماعات ذكية', type: 'live', sources: ['wearables_live'], freshnessMin: 60 * 6, desc: 'ساعات وسماعات من متاجر خارجية عبر واجهة المتجر' },
  { id: 'choose', name: 'ساعدني أختار', type: 'live', sources: ['karambo_live'], freshnessMin: 60 * 3, desc: 'ترشيحات حية من السوق المصري حسب الميزانية' },
  { id: 'radar', name: 'رادار الأسعار', type: 'live', sources: ['karambo_live'], freshnessMin: 60 * 3, desc: 'مؤشر أسعار السوق الحي (صعود/هبوط)' },
  { id: 'gulf', name: 'من الخليج ولا مصر؟', type: 'live', sources: ['karambo_live'], freshnessMin: 60 * 6, desc: 'مقارنة أسعار الخليج ومصر مع الجمارك وسعر الصرف' },
  { id: 'tradein', name: 'قيّم موبايلك القديم', type: 'live', sources: ['karambo_live', 'gsmarena_api'], freshnessMin: 60 * 6, desc: 'تقدير سعر بيع الجهاز المستعمل وفرق الاستبدال' },
  { id: 'compatibility', name: 'فاحص التوافق', type: 'internal', sources: ['supabase_catalog'], freshnessMin: 60 * 24, desc: 'إكسسوارات المتجر المتوافقة مع الجهاز (داخلي — غير مُطلق على اللايف)' },
  { id: 'budget', name: 'على قد ميزانيتك', type: 'internal', sources: ['supabase_catalog'], freshnessMin: 60 * 24, desc: 'منتجات المتجر داخل حدود الميزانية (داخلي — غير مُطلق على اللايف)' },
  { id: 'installment', name: 'حاسبة التقسيط', type: 'internal', sources: [], freshnessMin: 60 * 24 * 30, desc: 'حاسبة تقسيط محلية بالكامل (بدون مصدر خارجي)' },
  { id: 'lostphones', name: 'الموبايلات المفقودة والمسروقة', type: 'platform', sources: ['supabase_lost_phones'], freshnessMin: 60, desc: 'بلاغات فقد/سرقة، تحقق IMEI آمن، طلبات استعادة، وضع المحلات — إطلاق تدريجي فقط' },
];

export const KROMBO_SOURCE_REGISTRY = [
  { id: 'gsmarena_api', name: 'GSMArena (عبر /api/gsmarena)', url: 'https://www.gsmarena.com', type: 'scrape-proxy', access: 'Vercel serverless → GSMArena web + m.gsmarena + fdn2 images', services: ['guide', 'compare', 'tradein'] },
  { id: 'karambo_live', name: 'أسعار السوق الحي (/api/karambo-live)', url: 'https://www.kanbkam.com', type: 'scrape-proxy', access: 'Vercel serverless → كان بكام، B.TECH، Dream2000، أمان، متاجر Shopify خليجية', services: ['choose', 'radar', 'gulf', 'tradein'] },
  { id: 'news_rss', name: 'خلاصات أخبار RSS', url: 'https://arabhardware.net/feed', type: 'rss', access: 'Vercel serverless → ArabHardware، عالم التقنية، اليوم السابع، GSMArena RSS، Google News RSS، Mobizil API', services: ['news'] },
  { id: 'google_places', name: 'Google Places API', url: 'https://places.googleapis.com', type: 'api', access: 'Vercel serverless بمفتاح سيرفر (لا يظهر في المتصفح)', services: ['reviews'] },
  { id: 'openstreetmap', name: 'OpenStreetMap (Nominatim/Overpass/Photon)', url: 'https://overpass-api.de', type: 'api', access: 'Vercel serverless → بديل/مكمّل لبيانات المحلات', services: ['reviews'] },
  { id: 'trust_live', name: 'فحص الثقة (/api/trust-check)', url: 'https://rdap.org', type: 'multi', access: 'Vercel serverless → RDAP، DuckDuckGo، Bing، جلب الصفحة نفسها', services: ['trust'] },
  { id: 'wearables_live', name: 'الساعات والسماعات (/api/wearables)', url: '', type: 'scrape-proxy', access: 'Vercel serverless → متاجر خارجية', services: ['wearables'] },
  { id: 'supabase_guide', name: 'Supabase — guide_phones', url: '', type: 'database', access: 'REST عبر إعدادات Supabase العامة (قراءة عامة + كتابة أدمن)', services: ['guide'] },
  { id: 'supabase_reviews', name: 'Supabase — store reviews', url: '', type: 'database', access: 'REST — كيانات وتقييمات وأسئلة المحلات', services: ['reviews'] },
  { id: 'supabase_catalog', name: 'Supabase — spare_parts catalog', url: '', type: 'database', access: 'REST — كتالوج المتجر', services: ['compatibility', 'budget'] },
  { id: 'supabase_lost_phones', name: 'Supabase — Lost Phones', url: '', type: 'database', access: 'RPCs آمنة (HMAC للـ IMEI داخل Postgres) + Views عامة آمنة + RLS', services: ['lostphones'] },
];

export const serviceById = (id) => KROMBO_SERVICE_REGISTRY.find((s) => s.id === id) || null;
export const sourceById = (id) => KROMBO_SOURCE_REGISTRY.find((s) => s.id === id) || null;

// ---------------------------------------------------------------------------
// 2) ERROR CLASSIFICATION (shared taxonomy)
// ---------------------------------------------------------------------------
export const ERROR_TYPES = [
  'Source Unavailable', 'Timeout', 'Rate Limit', 'Authentication Error',
  'Parsing Error', 'Schema Changed', 'Validation Error', 'Empty Result',
  'Duplicate Data', 'Network Error', 'Internal Error', 'Permission Error',
  'Configuration Error', 'Unknown Error',
];

export function classifyError(err, status) {
  const msg = String((err && err.message) || err || '').toLowerCase();
  if (status === 429 || /rate|too many|429/.test(msg)) return 'Rate Limit';
  if (status === 401 || status === 403 || /unauthor|forbidden|api key|auth/.test(msg)) return status === 403 ? 'Permission Error' : 'Authentication Error';
  if (/timeout|timed out|abort/.test(msg)) return 'Timeout';
  if (/failed to fetch|network|econn|dns|socket/.test(msg)) return 'Network Error';
  if (/json|parse|unexpected token/.test(msg)) return 'Parsing Error';
  if (/empty|no results|not found/.test(msg)) return 'Empty Result';
  if (status >= 500) return 'Source Unavailable';
  return 'Unknown Error';
}

// ---------------------------------------------------------------------------
// 3) EXECUTION LOGGING (local ring buffer; optional Supabase sync by caller)
// ---------------------------------------------------------------------------
const LS_LOGS = 'krombo_exec_logs_v1';
const MAX_LOGS = 400;

export function loadExecLogs() {
  try {
    const raw = localStorage.getItem(LS_LOGS);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveExecLogs(logs) {
  try {
    localStorage.setItem(LS_LOGS, JSON.stringify(logs.slice(0, MAX_LOGS)));
  } catch {
    // ignore
  }
}

let execSeq = 0;
export function logExecution(entry) {
  const e = {
    execId: 'ex_' + Date.now().toString(36) + '_' + (++execSeq).toString(36) + Math.floor(Math.random() * 1296).toString(36),
    ts: Date.now(),
    serviceId: entry.serviceId || 'unknown',
    sourceId: entry.sourceId || null,
    ok: !!entry.ok,
    isTest: !!entry.isTest,
    usedFallback: !!entry.usedFallback,
    retries: entry.retries || 0,
    durationMs: Math.round(entry.durationMs || 0),
    errorType: entry.ok ? null : (entry.errorType || 'Unknown Error'),
    detail: entry.detail ? String(entry.detail).slice(0, 240) : '',
    extracted: entry.extracted ?? null,
    accepted: entry.accepted ?? null,
    rejected: entry.rejected ?? null,
    duplicates: entry.duplicates ?? null,
  };
  const logs = loadExecLogs();
  logs.unshift(e);
  saveExecLogs(logs);
  return e;
}

export function clearExecLogs() {
  saveExecLogs([]);
}

// ---------------------------------------------------------------------------
// 4) FEATURE FLAGS + GRADUAL ROLLOUT (SERVER-FIRST HYDRATION)
// ---------------------------------------------------------------------------
export const ROLLOUT_STAGES = ['draft', 'development', 'internal', 'closed_beta', 'open_beta', 'gradual', 'public', 'maintenance', 'suspended'];
export const STAGE_LABELS = {
  draft: 'مسودة',
  development: 'تطوير',
  internal: 'اختبار داخلي',
  closed_beta: 'بيتا مغلقة',
  open_beta: 'بيتا مفتوحة',
  gradual: 'إطلاق تدريجي',
  public: 'إطلاق عام',
  maintenance: 'صيانة',
  suspended: 'موقوفة',
};

const LS_FLAGS = 'krombo_flags_v1';
const LS_ANON = 'krombo_anon_id';

export function getAnonId() {
  try {
    let id = localStorage.getItem(LS_ANON);
    if (!id) {
      id = 'anon_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
      localStorage.setItem(LS_ANON, id);
    }
    return id;
  } catch {
    return 'anon_static';
  }
}

export function defaultFlagFor(serviceId) {
  if (serviceId === 'lostphones') {
    return { flagId: 'svc_lostphones', serviceId, kind: 'service', stage: 'internal', rolloutPct: 0, enabled: true, killSwitch: false, allowList: [], denyList: [], groups: [], startsAt: null, endsAt: null, updatedBy: 'system', updatedAt: Date.now(), reason: 'إعداد افتراضي آمن: اختبار داخلي فقط' };
  }
  if (serviceId === 'compatibility' || serviceId === 'budget') {
    return { flagId: 'svc_' + serviceId, serviceId, kind: 'service', stage: 'internal', rolloutPct: 0, enabled: true, killSwitch: false, allowList: [], denyList: [], groups: [], startsAt: null, endsAt: null, updatedBy: 'system', updatedAt: Date.now(), reason: 'غير مُطلقة على اللايف حالياً' };
  }
  return { flagId: 'svc_' + serviceId, serviceId, kind: 'service', stage: 'public', rolloutPct: 100, enabled: true, killSwitch: false, allowList: [], denyList: [], groups: [], startsAt: null, endsAt: null, updatedBy: 'system', updatedAt: Date.now(), reason: 'خدمة مُطلقة فعلياً على اللايف' };
}

export const LOST_PHONES_FEATURE_FLAGS = [
  { flagId: 'lost_phones_public_listing', label: 'القائمة العامة للبلاغات' },
  { flagId: 'lost_phones_report_submission', label: 'تسجيل بلاغ جديد' },
  { flagId: 'lost_phones_imei_lookup', label: 'التحقق من IMEI' },
  { flagId: 'lost_phones_ownership_verification', label: 'إثبات الملكية' },
  { flagId: 'lost_phones_claims', label: 'طلبات الاستعادة (Claims)' },
  { flagId: 'lost_phones_secure_contact', label: 'التواصل الآمن' },
  { flagId: 'lost_phones_shop_mode', label: 'وضع المحلات' },
  { flagId: 'lost_phones_recovery_workflow', label: 'سير عمل الاستعادة' },
];

export function defaultFeatureFlag(flagId) {
  return { flagId, serviceId: 'lostphones', kind: 'feature', stage: 'internal', rolloutPct: 0, enabled: true, killSwitch: false, allowList: [], denyList: [], groups: [], startsAt: null, endsAt: null, updatedBy: 'system', updatedAt: Date.now(), reason: 'إعداد افتراضي آمن: اختبار داخلي فقط' };
}

function mapServerFlagRow(r) {
  if (!r || !r.flag_id) return null;
  return {
    flagId: String(r.flag_id),
    serviceId: String(r.service_id || ''),
    kind: String(r.kind || 'service'),
    stage: String(r.stage || 'internal'),
    rolloutPct: Number(r.rollout_pct ?? 0),
    enabled: r.enabled !== false,
    killSwitch: Boolean(r.kill_switch),
    allowList: Array.isArray(r.allow_list) ? r.allow_list : [],
    denyList: Array.isArray(r.deny_list) ? r.deny_list : [],
    groups: Array.isArray(r.groups_list) ? r.groups_list : [],
    startsAt: r.starts_at ? Date.parse(r.starts_at) : null,
    endsAt: r.ends_at ? Date.parse(r.ends_at) : null,
    updatedBy: r.updated_by || 'server',
    updatedAt: r.updated_at ? Date.parse(r.updated_at) : Date.now(),
    reason: r.reason || '',
  };
}

export function loadFlags() {
  let stored = {};
  try {
    const raw = localStorage.getItem(LS_FLAGS);
    if (raw) stored = JSON.parse(raw) || {};
  } catch {
    // ignore
  }
  const flags = {};
  for (const s of KROMBO_SERVICE_REGISTRY) flags['svc_' + s.id] = { ...defaultFlagFor(s.id), ...(stored['svc_' + s.id] || {}) };
  for (const f of LOST_PHONES_FEATURE_FLAGS) flags[f.flagId] = { ...defaultFeatureFlag(f.flagId), ...(stored[f.flagId] || {}) };
  for (const [k, v] of Object.entries(stored)) if (!flags[k]) flags[k] = v;
  return flags;
}

export function saveFlag(flag) {
  let stored = {};
  try {
    stored = JSON.parse(localStorage.getItem(LS_FLAGS) || '{}') || {};
  } catch {
    // ignore
  }
  stored[flag.flagId] = flag;
  try {
    localStorage.setItem(LS_FLAGS, JSON.stringify(stored));
  } catch {
    // ignore
  }
  return flag;
}

/**
 * Server-first hydration for Krombo feature flags.
 * Admins read full `krombo_feature_flags` (with allow/deny lists); visitors read `krombo_flags_public`.
 * Server values ALWAYS overwrite stale local cache.
 */
let _flagsFetchTs = 0;
export async function hydrateFlagsFromServer(sbUrl, sbKey, authHeader = '', force = false) {
  if (!sbUrl || !sbKey) return { ok: false, flags: loadFlags(), source: 'local' };
  const now = Date.now();
  if (!force && now - _flagsFetchTs < 30 * 1000) {
    return { ok: true, flags: loadFlags(), source: 'cache' };
  }

  const base = String(sbUrl).trim().replace(/\/+$/, '');
  const isAdminAuth = Boolean(authHeader && authHeader !== `Bearer ${sbKey}`);
  const endpoint = isAdminAuth
    ? `${base}/rest/v1/krombo_feature_flags?select=flag_id,service_id,kind,stage,rollout_pct,enabled,kill_switch,allow_list,deny_list,groups_list,starts_at,ends_at,updated_by,reason,updated_at&limit=100`
    : `${base}/rest/v1/krombo_flags_public?select=flag_id,service_id,kind,stage,rollout_pct,enabled,kill_switch,starts_at,ends_at,updated_at&limit=100`;

  try {
    const res = await fetch(endpoint, {
      headers: {
        apikey: sbKey,
        Authorization: authHeader || `Bearer ${sbKey}`,
        'Cache-Control': 'no-cache',
      },
    });
    if (!res.ok) return { ok: false, status: res.status, flags: loadFlags(), source: 'fallback' };
    const rows = await res.json();
    if (!Array.isArray(rows)) return { ok: false, flags: loadFlags(), source: 'fallback' };

    const nextStored = {};
    for (const r of rows) {
      const mapped = mapServerFlagRow(r);
      if (mapped) nextStored[mapped.flagId] = mapped;
    }
    try {
      localStorage.setItem(LS_FLAGS, JSON.stringify(nextStored));
    } catch {
      // ignore
    }
    _flagsFetchTs = Date.now();
    return { ok: true, flags: loadFlags(), source: 'server', count: rows.length };
  } catch {
    return { ok: false, flags: loadFlags(), source: 'offline' };
  }
}

export function rolloutBucket(flagId, userKey) {
  const str = flagId + '::' + (userKey || 'anon');
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h % 100;
}

export function resolveAccess(flag, user) {
  if (!flag) return { allowed: false, reason: 'no_flag' };
  if (flag.killSwitch) return { allowed: false, reason: 'kill_switch' };
  if (flag.enabled === false) return { allowed: false, reason: 'disabled' };
  const uid = user && user.id;
  if (uid && Array.isArray(flag.denyList) && flag.denyList.includes(uid)) return { allowed: false, reason: 'deny_list' };
  if (user && user.isAdmin) return { allowed: true, reason: 'admin' };
  if (uid && Array.isArray(flag.allowList) && flag.allowList.includes(uid)) return { allowed: true, reason: 'allow_list' };
  const now = Date.now();
  if (flag.startsAt && now < flag.startsAt) return { allowed: false, reason: 'not_started' };
  if (flag.endsAt && now > flag.endsAt) return { allowed: false, reason: 'ended' };
  switch (flag.stage) {
    case 'public': return { allowed: true, reason: 'public' };
    case 'open_beta': return { allowed: true, reason: 'open_beta' };
    case 'gradual': {
      const key = uid || getAnonId();
      return rolloutBucket(flag.flagId, key) < (flag.rolloutPct || 0)
        ? { allowed: true, reason: 'rollout_in' }
        : { allowed: false, reason: 'rollout_out' };
    }
    case 'closed_beta': {
      const groups = (user && user.groups) || [];
      const inGroup = Array.isArray(flag.groups) && flag.groups.some((g) => groups.includes(g));
      return inGroup ? { allowed: true, reason: 'beta_group' } : { allowed: false, reason: 'beta_only' };
    }
    case 'maintenance': return { allowed: false, reason: 'maintenance' };
    case 'suspended': return { allowed: false, reason: 'suspended' };
    case 'internal': return { allowed: false, reason: 'internal_only' };
    case 'draft': return { allowed: false, reason: 'draft' };
    case 'development': return { allowed: false, reason: 'development' };
    default: return { allowed: false, reason: 'unknown_stage' };
  }
}

export function getServiceAccess(serviceId, user, flags) {
  const all = flags || loadFlags();
  return resolveAccess(all['svc_' + serviceId], user);
}

export function getFeatureAccess(flagId, user, flags) {
  const all = flags || loadFlags();
  const svc = resolveAccess(all['svc_lostphones'], user);
  if (!svc.allowed) return svc;
  return resolveAccess(all[flagId], user);
}

// ---------------------------------------------------------------------------
// 5) HEALTH + FRESHNESS (computed from real execution logs only)
// ---------------------------------------------------------------------------
export function freshnessState(service, lastSuccessTs) {
  if (!lastSuccessTs) return { state: 'Unknown', label: 'غير معروف', ageMin: null };
  const ageMin = Math.max(0, Math.round((Date.now() - lastSuccessTs) / 60000));
  const t = service.freshnessMin || 1440;
  if (ageMin <= t) return { state: 'Fresh', label: 'حديثة', ageMin };
  if (ageMin <= t * 2) return { state: 'Aging', label: 'تتقادم', ageMin };
  return { state: 'Stale', label: 'قديمة', ageMin };
}

export function computeServiceHealth(serviceId, logs, flags) {
  const all = flags || loadFlags();
  const flag = all['svc_' + serviceId];
  const svc = serviceById(serviceId);
  const real = (logs || []).filter((l) => l.serviceId === serviceId && !l.isTest);
  const tests = (logs || []).filter((l) => l.serviceId === serviceId && l.isTest);
  const last = real[0] || null;
  const lastOk = real.find((l) => l.ok) || null;
  const lastFail = real.find((l) => !l.ok) || null;
  const window20 = real.slice(0, 20);
  const runs = real.length;
  const okCount = real.filter((l) => l.ok).length;
  const successRate = window20.length ? Math.round((window20.filter((l) => l.ok).length / window20.length) * 100) : null;
  const durations = window20.map((l) => l.durationMs || 0);
  const avgMs = durations.length ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : null;
  const maxMs = durations.length ? Math.max(...durations) : null;
  const retries = real.reduce((a, l) => a + (l.retries || 0), 0);
  const fallbacks = real.filter((l) => l.usedFallback).length;
  const fresh = svc ? freshnessState(svc, lastOk ? lastOk.ts : null) : { state: 'Unknown', label: 'غير معروف', ageMin: null };

  let status = 'Unknown';
  if (flag && (flag.killSwitch || flag.enabled === false)) status = 'Disabled';
  else if (flag && flag.stage === 'maintenance') status = 'Maintenance';
  else if (flag && flag.stage === 'suspended') status = 'Offline';
  else if (!real.length) status = 'Unknown';
  else if (successRate !== null && successRate < 50) status = 'Failing';
  else if (successRate !== null && successRate < 90) status = 'Degraded';
  else if (fresh.state === 'Stale') status = 'Degraded';
  else if (last && !last.ok && successRate !== null && successRate >= 90) status = 'Degraded';
  else status = 'Healthy';

  return {
    serviceId, status, runs, okCount, failCount: runs - okCount, successRate,
    avgMs, maxMs, retries, fallbacks,
    lastRun: last ? last.ts : null,
    lastSuccess: lastOk ? lastOk.ts : null,
    lastFailure: lastFail ? lastFail.ts : null,
    lastError: lastFail ? lastFail.errorType : null,
    lastErrorDetail: lastFail ? lastFail.detail : '',
    freshness: fresh,
    lastTest: tests[0] || null,
  };
}

// ---------------------------------------------------------------------------
// 6) RESILIENT FETCH — timeout, classified errors, bounded retry, execution log
// ---------------------------------------------------------------------------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function fetchResilient(url, opts = {}) {
  const {
    serviceId = 'unknown', sourceId = null, isTest = false,
    timeoutMs = 12000, retries = 2, retryDelayMs = 600,
    fetchInit = {}, expectJson = true, validate = null,
  } = opts;
  const started = Date.now();
  let attempt = 0;
  let lastErr = null;
  let lastStatus = null;
  while (attempt <= retries) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...fetchInit, signal: ctrl.signal });
      clearTimeout(timer);
      lastStatus = res.status;
      if (res.status === 429 || res.status >= 500) throw Object.assign(new Error('HTTP ' + res.status), { status: res.status });
      if (!res.ok) throw Object.assign(new Error('HTTP ' + res.status), { status: res.status });
      const data = expectJson ? await res.json() : await res.text();
      if (validate && !validate(data)) throw new Error('Validation failed: unexpected response shape');
      logExecution({
        serviceId, sourceId, ok: true, isTest,
        durationMs: Date.now() - started, retries: attempt,
        extracted: Array.isArray(data) ? data.length : undefined,
      });
      return data;
    } catch (err) {
      clearTimeout(timer);
      lastErr = err;
      const type = classifyError(err, err.status || lastStatus);
      const retryable = !(err.status && err.status >= 400 && err.status < 500 && err.status !== 429);
      if (attempt < retries && retryable) {
        attempt++;
        await sleep(retryDelayMs * attempt);
        continue;
      }
      logExecution({
        serviceId, sourceId, ok: false, isTest,
        durationMs: Date.now() - started, retries: attempt,
        errorType: type, detail: String(err.message || err).slice(0, 200),
      });
      throw err;
    }
  }
  throw lastErr || new Error('fetch failed');
}


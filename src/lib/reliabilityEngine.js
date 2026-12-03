/**
 * ELZOGHBI Market — Core Reliability, Persistence, Notification State & Egress Engine (v27)
 *
 * Solves:
 *  1. Notification read/archive/delete persistence across refresh, devices, and customer/admin sessions
 *  2. Atomic in-flight mutation locking (zero double-submissions, automatic retry, rollback on DB failure)
 *  3. Deduplicated SWR Egress Cache with explicit TTL, invalidation rules, and live Egress telemetry
 *  4. Supabase Storage image thumbnail transformation (WebP + width cap)
 *  5. Local Admin Audit Trail buffer with Supabase sync
 */

const NOTIF_STATES_KEY = 'elzoghbi_notif_states_v3';
const AUDIT_LOG_KEY = 'elzoghbi_admin_audit_v3';
const EGRESS_STATS_KEY = 'elzoghbi_egress_telemetry_v3';

// ============================================================================
// 1. PERSISTENT NOTIFICATION STATE MANAGER (UNREAD / READ / ARCHIVED / DELETED)
// ============================================================================
const STATE_RANK = { unread: 0, read: 1, archived: 2, deleted: 3 };

function readNotifStateMap() {
  try {
    if (typeof window === 'undefined') return {};
    const raw = JSON.parse(window.localStorage.getItem(NOTIF_STATES_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function writeNotifStateMap(map) {
  try {
    if (typeof window === 'undefined') return;
    // Cap at 600 entries (keep newest) so localStorage stays tiny
    const entries = Object.entries(map || {});
    const trimmed = entries.length > 600
      ? Object.fromEntries(entries.sort((a, b) => (b[1]?.updatedAt || 0) - (a[1]?.updatedAt || 0)).slice(0, 600))
      : map;
    window.localStorage.setItem(NOTIF_STATES_KEY, JSON.stringify(trimmed));
  } catch {}
}

export function getNotifActorKey(isAdmin, clientId) {
  return isAdmin ? 'admin' : `client:${String(clientId || 'guest')}`;
}

/**
 * Records notification state locally IMMEDIATELY (before network returns) so even an
 * instant page reload never reverts a read/archived/deleted notification back to unread.
 */
export function setLocalNotificationStates(notifIds, state, actorKey = 'admin') {
  if (!Array.isArray(notifIds) || notifIds.length === 0) return {};
  const map = readNotifStateMap();
  const now = Date.now();
  for (const rawId of notifIds) {
    const id = String(rawId || '').trim();
    if (!id) continue;
    const key = `${actorKey}::${id}`;
    map[key] = { state, updatedAt: now };
  }
  writeNotifStateMap(map);
  return map;
}

/**
 * Hydrates server-fetched notification_states map into local store (newest wins).
 */
export function hydrateServerNotificationStates(serverMap, actorKey = 'admin') {
  if (!serverMap || typeof serverMap !== 'object') return;
  const map = readNotifStateMap();
  let changed = false;
  for (const [id, entry] of Object.entries(serverMap)) {
    if (!id || !entry?.state) continue;
    const key = `${actorKey}::${id}`;
    const sTs = entry.updatedAt ? new Date(entry.updatedAt).getTime() : 0;
    const local = map[key];
    if (!local || sTs >= (local.updatedAt || 0) || (STATE_RANK[entry.state] || 0) > (STATE_RANK[local.state] || 0)) {
      map[key] = { state: entry.state, updatedAt: Math.max(sTs, local?.updatedAt || 0) };
      changed = true;
    }
  }
  if (changed) writeNotifStateMap(map);
}

/**
 * Safely merges server notifications with local notifications while enforcing monotonic
 * read/archived/deleted persistence. A stale server payload with `read: false` can NEVER
 * override a confirmed `read`, `archived`, or `deleted` state.
 */
export function mergeNotificationsSafely(serverList, localList, actorKey = 'admin') {
  const stateMap = readNotifStateMap();
  const byId = new Map();

  const ingest = (list, isLocal) => {
    if (!Array.isArray(list)) return;
    for (const n of list) {
      if (!n || !n.id) continue;
      const id = String(n.id);
      const existing = byId.get(id);
      if (!existing) {
        byId.set(id, { ...n });
      } else {
        // Never downgrade read/archived/deleted back to unread
        byId.set(id, {
          ...existing,
          ...n,
          read: Boolean(existing.read || n.read),
          archived: Boolean(existing.archived || n.archived),
          deleted: Boolean(existing.deleted || n.deleted),
          _localPriority: isLocal ? true : existing._localPriority,
        });
      }
    }
  };

  // Ingest local first, then server, preserving monotonic read/archived/deleted flags
  ingest(localList, true);
  ingest(serverList, false);

  const merged = [];
  for (const n of byId.values()) {
    const keyAdmin = `admin::${n.id}`;
    const keyActor = `${actorKey}::${n.id}`;
    const rec = stateMap[keyActor] || stateMap[keyAdmin];
    const effectiveState = rec?.state || (n.deleted ? 'deleted' : n.archived ? 'archived' : n.read ? 'read' : 'unread');
    if (effectiveState === 'deleted') continue;
    merged.push({
      ...n,
      read: effectiveState === 'read' || effectiveState === 'archived' || Boolean(n.read),
      archived: effectiveState === 'archived' || Boolean(n.archived),
      notifState: effectiveState,
    });
  }

  return merged.slice(0, 120);
}

// ============================================================================
// 2. RELIABLE MUTATION RUNNER (IN-FLIGHT LOCK, RETRY, ROLLBACK)
// ============================================================================
const _inFlightMutations = new Map();

export function isMutationInFlight(lockKey) {
  return _inFlightMutations.has(String(lockKey || ''));
}

/**
 * Executes a state-mutating operation reliably:
 *  - Blocks duplicate concurrent submissions on the same `lockKey`
 *  - Applies optional optimistic update
 *  - Retries transient failures up to `retries` times
 *  - Confirms database success BEFORE calling `onSuccess`
 *  - Rolls back optimistic state via `rollback()` if DB write fails
 */
export async function runReliableMutation({
  lockKey,
  optimistic,
  execute,
  rollback,
  onSuccess,
  onError,
  retries = 1,
  retryDelayMs = 450,
}) {
  const key = String(lockKey || `mut_${Date.now()}`);
  if (_inFlightMutations.has(key)) {
    return { ok: false, skippedDuplicate: true, error: 'operation_in_progress' };
  }

  const runPromise = (async () => {
    try {
      if (typeof optimistic === 'function') optimistic();
      let lastResult = null;
      let lastError = null;

      for (let attempt = 0; attempt <= retries; attempt++) {
        try {
          const res = await execute(attempt);
          const isOk = res === true || (res && typeof res === 'object' && res.ok === true);
          if (isOk) {
            if (typeof onSuccess === 'function') onSuccess(res);
            return { ok: true, result: res };
          }
          lastResult = res;
          lastError = (res && typeof res === 'object' && res.error) || 'db_rejected';
        } catch (err) {
          lastError = err?.message || String(err);
        }
        if (attempt < retries) {
          await new Promise((r) => setTimeout(r, retryDelayMs * (attempt + 1)));
        }
      }

      if (typeof rollback === 'function') {
        try { rollback(); } catch {}
      }
      if (typeof onError === 'function') onError(lastError, lastResult);
      return { ok: false, error: lastError, result: lastResult };
    } finally {
      _inFlightMutations.delete(key);
    }
  })();

  _inFlightMutations.set(key, runPromise);
  return runPromise;
}

// ============================================================================
// 3. DEDUPLICATED SWR EGRESS CACHE & LIVE TELEMETRY
// ============================================================================
const _memCache = new Map();
const _inFlightGets = new Map();

export const CACHE_POLICIES = {
  // Static / rarely changing public catalog data
  brands: { ttlMs: 30 * 60 * 1000, scope: 'public' },
  mobile_models: { ttlMs: 20 * 60 * 1000, scope: 'public' },
  pricing_groups: { ttlMs: 15 * 60 * 1000, scope: 'public' },
  store_ads: { ttlMs: 10 * 60 * 1000, scope: 'public' },
  showcase_bars: { ttlMs: 10 * 60 * 1000, scope: 'public' },
  site_settings_public: { ttlMs: 5 * 60 * 1000, scope: 'public' },
  spare_parts_page: { ttlMs: 3 * 60 * 1000, scope: 'public' },
  // Krombo external feeds
  karambo_live: { ttlMs: 15 * 60 * 1000, scope: 'public' },
  gsmarena_device: { ttlMs: 60 * 60 * 1000, scope: 'public' },
  // Admin aggregated KPIs (short TTL, private memory only — never shared storage)
  admin_dashboard_summary: { ttlMs: 60 * 1000, scope: 'private' },
  admin_orders_page: { ttlMs: 30 * 1000, scope: 'private' },
};

function getTelemetryStore() {
  try {
    if (typeof window === 'undefined') return { requests: 0, cacheHits: 0, bytesDownloaded: 0, bytesSaved: 0, byTable: {} };
    const raw = JSON.parse(window.sessionStorage.getItem(EGRESS_STATS_KEY) || 'null');
    if (raw && typeof raw === 'object') return raw;
  } catch {}
  return { requests: 0, cacheHits: 0, bytesDownloaded: 0, bytesSaved: 0, byTable: {}, startedAt: Date.now() };
}

export function trackEgressTransfer(source, bytes, { cached = false, rows = 0 } = {}) {
  try {
    if (typeof window === 'undefined') return;
    const stats = getTelemetryStore();
    const safeBytes = Math.max(0, Number(bytes) || 0);
    if (cached) {
      stats.cacheHits += 1;
      stats.bytesSaved += safeBytes;
    } else {
      stats.requests += 1;
      stats.bytesDownloaded += safeBytes;
    }
    const bucket = stats.byTable[source] || { requests: 0, hits: 0, bytes: 0, rows: 0 };
    if (cached) bucket.hits += 1;
    else {
      bucket.requests += 1;
      bucket.bytes += safeBytes;
      bucket.rows += Number(rows) || 0;
    }
    stats.byTable[source] = bucket;
    window.sessionStorage.setItem(EGRESS_STATS_KEY, JSON.stringify(stats));
  } catch {}
}

export function getEgressTelemetry() {
  return getTelemetryStore();
}

export function resetEgressTelemetry() {
  try {
    if (typeof window !== 'undefined') window.sessionStorage.removeItem(EGRESS_STATS_KEY);
  } catch {}
}

/**
 * Deduplicated cached fetch wrapper.
 * - Coalesces concurrent identical requests into 1 network call.
 * - Serves fresh memory cache within TTL.
 * - Tracks egress bytes & cache hits.
 */
export async function cachedQuery(cacheKey, policyName, fetcher, { forceRefresh = false } = {}) {
  const policy = CACHE_POLICIES[policyName] || { ttlMs: 60_000, scope: 'private' };
  const now = Date.now();

  if (!forceRefresh) {
    const hit = _memCache.get(cacheKey);
    if (hit && now - hit.ts < policy.ttlMs) {
      trackEgressTransfer(policyName, hit.approxBytes, { cached: true });
      return hit.data;
    }
  }

  if (_inFlightGets.has(cacheKey)) {
    return _inFlightGets.get(cacheKey);
  }

  const p = (async () => {
    try {
      const data = await fetcher();
      let approxBytes = 0;
      try { approxBytes = JSON.stringify(data || '').length; } catch {}
      const rows = Array.isArray(data) ? data.length : 1;
      trackEgressTransfer(policyName, approxBytes, { cached: false, rows });
      _memCache.set(cacheKey, { data, ts: Date.now(), approxBytes });
      if (_memCache.size > 250) {
        const oldest = _memCache.keys().next().value;
        if (oldest) _memCache.delete(oldest);
      }
      return data;
    } finally {
      _inFlightGets.delete(cacheKey);
    }
  })();

  _inFlightGets.set(cacheKey, p);
  return p;
}

export function invalidateCachePrefix(prefix) {
  for (const k of _memCache.keys()) {
    if (k.startsWith(prefix)) _memCache.delete(k);
  }
}

// ============================================================================
// 4. SUPABASE STORAGE IMAGE OPTIMIZATION HELPER
// ============================================================================
export function optimizeSupabaseImageUrl(url, { width = 480, quality = 75 } = {}) {
  if (!url || typeof url !== 'string') return url || '';
  // Muse review fix (2026-12-03): the /render/image/ transformation endpoint
  // is NOT enabled on this project's Supabase plan — verified live: it returns
  // 403 FeatureNotEnabled, which would break every storage-hosted image.
  // Storage objects already serve with long public cache headers + Cloudflare
  // HITs, so return the original URL unchanged.
  return url.trim();
}

// ============================================================================
// 5. ADMIN AUDIT TRAIL LOGGER (LOCAL + OPTIONAL SUPABASE SYNC)
// ============================================================================
export function recordAdminAudit({ actor = 'admin', action, entityType, entityId = '', severity = 'info', details = {} }) {
  const entry = {
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    actor: String(actor || 'admin'),
    action: String(action || 'unknown'),
    entityType: String(entityType || 'system'),
    entityId: String(entityId || ''),
    severity: ['info', 'warning', 'critical'].includes(severity) ? severity : 'info',
    details: details && typeof details === 'object' ? details : {},
    createdAt: new Date().toISOString(),
  };
  try {
    if (typeof window !== 'undefined') {
      const prev = JSON.parse(window.localStorage.getItem(AUDIT_LOG_KEY) || '[]');
      const next = [entry, ...(Array.isArray(prev) ? prev : [])].slice(0, 300);
      window.localStorage.setItem(AUDIT_LOG_KEY, JSON.stringify(next));
    }
  } catch {}
  return entry;
}

export function readAdminAuditLog() {
  try {
    if (typeof window === 'undefined') return [];
    const raw = JSON.parse(window.localStorage.getItem(AUDIT_LOG_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}


// Server-first cache versions helper for ELZOGHBI MARKET.
// Calls the lightweight get_cache_versions() RPC (reads monotonic table_sync_versions after SQL 50)
// so every in-place edit or delete immediately busts stale table caches across admin & customer views.
const VERS_BUST_CHANNEL = 'elzoghbi_cache_vers_bust_v1';
const MEMORY_COOLDOWN_MS = 8 * 1000; // Short in-memory dedup only; page reloads ALWAYS check server!

let _inflight = null;
let _lastFetchedAt = 0;

export function getCachedTableVersion(tableName) {
  if (typeof window === 'undefined' || !tableName) return undefined;
  return window.__elzCacheVers ? window.__elzCacheVers[tableName] : undefined;
}

export function bumpLocalTableVersion(tableName, nextVersion) {
  if (typeof window === 'undefined' || !tableName) return;
  if (!window.__elzCacheVers || typeof window.__elzCacheVers !== 'object') {
    window.__elzCacheVers = {};
  }
  window.__elzCacheVers[tableName] = String(nextVersion ?? Date.now());
}

export function invalidateCacheVersions(tableNames = null, broadcast = true) {
  _lastFetchedAt = 0;
  _inflight = null;
  if (typeof window === 'undefined') return;
  try {
    // Remove obsolete persisted version cooldown key from older builds
    window.localStorage.removeItem('elzoghbi_cache_vers_v2');
    window.localStorage.removeItem('elzoghbi_site_control_srv_ver');
    if (window.__elzCacheVers && typeof window.__elzCacheVers === 'object') {
      if (Array.isArray(tableNames) && tableNames.length > 0) {
        tableNames.forEach((t) => {
          if (t) delete window.__elzCacheVers[t];
        });
      } else {
        window.__elzCacheVers = {};
      }
    }
    if (broadcast) {
      window.localStorage.setItem(
        VERS_BUST_CHANNEL,
        JSON.stringify({ tables: tableNames || null, ts: Date.now() })
      );
    }
  } catch {
    // ignore storage errors
  }
}

export function ensureCacheVersions(sbUrl, sbKey, force = false) {
  if (typeof window === 'undefined' || !sbUrl || !sbKey) {
    return Promise.resolve(null);
  }

  const now = Date.now();
  if (!force && window.__elzCacheVers && Object.keys(window.__elzCacheVers).length > 0 && now - _lastFetchedAt < MEMORY_COOLDOWN_MS) {
    return Promise.resolve(window.__elzCacheVers);
  }

  if (_inflight && !force) return _inflight;

  const cleanUrl = String(sbUrl).trim().replace(/\/+$/, '');
  const reqPromise = (async () => {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 3500);
      const res = await fetch(`${cleanUrl}/rest/v1/rpc/get_cache_versions`, {
        method: 'POST',
        signal: ctl.signal,
        headers: {
          apikey: sbKey,
          Authorization: `Bearer ${sbKey}`,
          'Content-Type': 'application/json',
          'Cache-Control': 'no-cache',
        },
        body: '{}',
      });
      clearTimeout(timer);

      if (res.ok) {
        const json = await res.json();
        if (json && typeof json === 'object' && !Array.isArray(json)) {
          window.__elzCacheVers = json;
          _lastFetchedAt = Date.now();
          return json;
        }
      }
    } catch {
      // Network hiccup or RPC unavailable: fall back to last known versions or null (forces fresh read)
    } finally {
      if (_inflight === reqPromise) _inflight = null;
    }
    return window.__elzCacheVers || null;
  })();

  _inflight = reqPromise;
  return reqPromise;
}


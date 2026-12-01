// Cache versions: one tiny RPC (get_cache_versions) tells us which public tables changed since we cached them.
// Unchanged tables keep their 24h localStorage cache → repeat visits download (almost) nothing.
const VERS_STORAGE_KEY = 'elzoghbi_cache_vers_v2';
const VERS_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes cooldown across page reloads
let _p = null;

export function ensureCacheVersions(sbUrl, sbKey, force = false) {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if (!force) {
    try {
      const raw = window.localStorage.getItem(VERS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.vers && typeof parsed.vers === 'object' && (Date.now() - (parsed.ts || 0) < VERS_COOLDOWN_MS)) {
          window.__elzCacheVers = parsed.vers;
          return Promise.resolve(parsed.vers);
        }
      }
    } catch (e) {}
  }
  if (_p && !force) return _p;
  _p = (async () => {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 2500);
      const r = await fetch(`${sbUrl}/rest/v1/rpc/get_cache_versions`, { method: 'POST', signal: ctl.signal, headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}`, 'Content-Type': 'application/json' }, body: '{}' });
      clearTimeout(t);
      if (r.ok) {
        const j = await r.json();
        if (j && typeof j === 'object') {
          window.__elzCacheVers = j;
          try { window.localStorage.setItem(VERS_STORAGE_KEY, JSON.stringify({ vers: j, ts: Date.now() })); } catch (e) {}
        }
      }
    } catch (e) { /* offline / RPC not installed yet → TTL-only caching */ }
    setTimeout(() => { _p = null; }, VERS_COOLDOWN_MS);
    return window.__elzCacheVers || null;
  })();
  return _p;
}

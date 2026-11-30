// Client wrapper for /api/store-reviews-live with session caching
import { logExecution, classifyError } from '../lib/kromboPlatform.js';

// Krombo Platform: records every real execution for the Health Center / Logs.
async function timedFetch(url, init, serviceId, sourceId) {
  const t0 = Date.now();
  try {
    const res = await fetch(url, init);
    logExecution({ serviceId, sourceId, ok: res.ok, durationMs: Date.now() - t0, errorType: res.ok ? null : classifyError(new Error('HTTP ' + res.status), res.status), detail: res.ok ? '' : 'HTTP ' + res.status });
    return res;
  } catch (e) {
    logExecution({ serviceId, sourceId, ok: false, durationMs: Date.now() - t0, errorType: classifyError(e), detail: String(e.message || e).slice(0, 200) });
    throw e;
  }
}

const SESSION_CACHE = new Map();

function buildHeaders(apiKey) {
  const h = { Accept: 'application/json' };
  if (apiKey && String(apiKey).trim()) {
    h['x-google-places-key'] = String(apiKey).trim();
  }
  return h;
}

export async function checkLiveStoreReviewsStatus(apiKey = '') {
  try {
    const res = await timedFetch('/api/store-reviews-live?action=status', { headers: buildHeaders(apiKey) }, 'reviews', 'google_places');
    if (!res.ok) return { ok: false, googlePlacesConnected: false };
    return await res.json();
  } catch {
    return { ok: false, googlePlacesConnected: false };
  }
}

export async function searchLiveExternalStores({ q = '', gov = 'الكل', apiKey = '' } = {}) {
  const key = `search:${q.trim().toLowerCase()}:${gov}:${apiKey ? '1' : '0'}`;
  if (SESSION_CACHE.has(key)) return SESSION_CACHE.get(key);
  try {
    const params = new URLSearchParams({ action: 'search', q: q.trim(), gov });
    const res = await timedFetch(`/api/store-reviews-live?${params.toString()}`, { headers: buildHeaders(apiKey) }, 'reviews', 'google_places');
    if (!res.ok) return { ok: false, stores: [], googlePlacesConnected: false };
    const data = await res.json();
    if (data && data.ok) SESSION_CACHE.set(key, data);
    return data;
  } catch {
    return { ok: false, stores: [], googlePlacesConnected: false };
  }
}

export async function fetchLiveStoreDetails({ placeId = '', domain = '', name = '', gov = '', apiKey = '' } = {}) {
  const key = `details:${placeId}:${domain}:${name.trim().toLowerCase()}:${apiKey ? '1' : '0'}`;
  if (SESSION_CACHE.has(key)) return SESSION_CACHE.get(key);
  try {
    const params = new URLSearchParams({
      action: 'details',
      ...(placeId ? { placeId } : {}),
      ...(domain ? { domain } : {}),
      ...(name ? { name } : {}),
      ...(gov ? { gov } : {})
    });
    const res = await timedFetch(`/api/store-reviews-live?${params.toString()}`, { headers: buildHeaders(apiKey) }, 'reviews', 'google_places');
    if (!res.ok) return { ok: false, externalReviews: [] };
    const data = await res.json();
    if (data && data.ok) SESSION_CACHE.set(key, data);
    return data;
  } catch {
    return { ok: false, externalReviews: [] };
  }
}

export async function runLiveScamCheck(q) {
  const clean = String(q || '').trim();
  if (clean.length < 3) return { ok: false, riskLevel: 'unknown' };
  const key = `scam:${clean.toLowerCase()}`;
  if (SESSION_CACHE.has(key)) return SESSION_CACHE.get(key);
  try {
    const res = await timedFetch(`/api/store-reviews-live?action=scam_check&q=${encodeURIComponent(clean)}`, undefined, 'trust', 'trust_live');
    if (!res.ok) return { ok: false, riskLevel: 'unknown' };
    const data = await res.json();
    if (data && data.ok) SESSION_CACHE.set(key, data);
    return data;
  } catch {
    return { ok: false, riskLevel: 'unknown' };
  }
}

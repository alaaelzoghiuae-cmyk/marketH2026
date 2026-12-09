// Live Supabase Egress & Cache Telemetry Tracker (Feature #18)
// Tracks real in-session REST/RPC fetches, estimated payload bytes, and cache hits/misses.

const state = {
  startedAt: Date.now(),
  networkRequests: 0,
  cacheHits: 0,
  dedupHits: 0,
  bytesTransferred: 0,
  byTable: {}, // { [table]: { requests, cacheHits, bytes, lastAt } }
  listeners: new Set(),
};

function notify() {
  for (const fn of state.listeners) {
    try { fn(getEgressSnapshot()); } catch {}
  }
}

function ensureTable(table) {
  const key = String(table || 'other').trim() || 'other';
  if (!state.byTable[key]) {
    state.byTable[key] = { requests: 0, cacheHits: 0, bytes: 0, lastAt: 0 };
  }
  return state.byTable[key];
}

export function recordNetworkEgress(table, bytes = 0) {
  const b = Math.max(0, Number(bytes) || 0);
  state.networkRequests += 1;
  state.bytesTransferred += b;
  const t = ensureTable(table);
  t.requests += 1;
  t.bytes += b;
  t.lastAt = Date.now();
  notify();
}

export function recordCacheHit(table, kind = 'cache') {
  if (kind === 'dedup') state.dedupHits += 1;
  else state.cacheHits += 1;
  const t = ensureTable(table);
  t.cacheHits += 1;
  t.lastAt = Date.now();
  notify();
}

export function estimateJsonBytes(data) {
  try {
    if (typeof data === 'string') return data.length * 2;
    return JSON.stringify(data || '').length;
  } catch {
    return 0;
  }
}

export function getEgressSnapshot() {
  const totalLookups = state.networkRequests + state.cacheHits + state.dedupHits;
  const hitRatioPct = totalLookups > 0
    ? Math.round(((state.cacheHits + state.dedupHits) / totalLookups) * 100)
    : 0;
  return {
    startedAt: state.startedAt,
    networkRequests: state.networkRequests,
    cacheHits: state.cacheHits,
    dedupHits: state.dedupHits,
    totalLookups,
    hitRatioPct,
    bytesTransferred: state.bytesTransferred,
    kbTransferred: Number((state.bytesTransferred / 1024).toFixed(2)),
    byTable: Object.entries(state.byTable)
      .map(([table, stats]) => ({ table, ...stats, kb: Number((stats.bytes / 1024).toFixed(2)) }))
      .sort((a, b) => b.bytes - a.bytes),
  };
}

export function resetEgressTelemetry() {
  state.startedAt = Date.now();
  state.networkRequests = 0;
  state.cacheHits = 0;
  state.dedupHits = 0;
  state.bytesTransferred = 0;
  state.byTable = {};
  notify();
}

export function subscribeEgressTelemetry(fn) {
  state.listeners.add(fn);
  return () => state.listeners.delete(fn);
}

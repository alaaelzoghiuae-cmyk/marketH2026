/**
 * Centralized CORS allowlist, Origin verification & Rate Limiter for ELZOGHBI Market APIs.
 * Allows:
 *  - https://elzoghbi.market-h.com (and www)
 *  - Own project Vercel preview & production deployments (never arbitrary third-party *.vercel.app)
 *  - localhost / 127.0.0.1 for local development
 *  - Any extra origins configured in ALLOWED_ORIGINS env var (comma-separated)
 */

const STATIC_ALLOWED = new Set([
  'https://elzoghbi.market-h.com',
  'https://www.elzoghbi.market-h.com',
]);

function isAllowedVercelHost(host) {
  if (!host.endsWith('.vercel.app')) return false;
  const envHost = String(process.env.VERCEL_URL || '').trim().toLowerCase();
  if (envHost && host === envHost) return true;
  const envBranchHost = String(process.env.VERCEL_BRANCH_URL || '').trim().toLowerCase();
  if (envBranchHost && host === envBranchHost) return true;
  // No substring matching: a look-alike host such as
  // "attacker-marketh2026.vercel.app" (a different Vercel project) must not
  // be trusted. Only this deployment's own env-provided hosts qualify;
  // extra preview origins can be allowlisted via ALLOWED_ORIGINS.
  return false;
}

export function isTrustedOriginString(origin) {
  if (!origin || typeof origin !== 'string') return false;
  const clean = origin.trim().replace(/\/+$/, '');
  if (STATIC_ALLOWED.has(clean)) return true;

  const extra = String(process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  if (extra.includes(clean)) return true;

  try {
    const u = new URL(clean);
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') return true;
    if (u.protocol === 'https:' && (host === 'elzoghbi.market-h.com' || host.endsWith('.elzoghbi.market-h.com') || isAllowedVercelHost(host))) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function resolveAllowedOrigin(origin) {
  if (!origin || typeof origin !== 'string') return 'https://elzoghbi.market-h.com';
  const clean = origin.trim().replace(/\/+$/, '');
  return isTrustedOriginString(clean) ? clean : 'https://elzoghbi.market-h.com';
}

export function isSameOrAllowedOrigin(req) {
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').toLowerCase();
  const origin = String(req?.headers?.origin || '').trim();
  const referer = String(req?.headers?.referer || '').trim();

  if (origin) {
    if (isTrustedOriginString(origin)) return true;
    try {
      if (host && new URL(origin).host.toLowerCase() === host) return true;
    } catch {}
    return false;
  }

  if (referer) {
    try {
      const refUrl = new URL(referer);
      if (isTrustedOriginString(refUrl.origin)) return true;
      if (host && refUrl.host.toLowerCase() === host) return true;
    } catch {}
    return false;
  }

  // Same-origin browser navigation / server-side internal calls on localhost
  if (host.startsWith('localhost:') || host.startsWith('127.0.0.1:')) return true;
  return false;
}

export function applyCors(req, res, methods = 'GET, POST, OPTIONS', headers = 'Content-Type') {
  const origin = req?.headers?.origin || '';
  const allowed = resolveAllowedOrigin(origin);
  res.setHeader('Access-Control-Allow-Origin', allowed);
  res.setHeader('Vary', 'Origin');
  res.setHeader('Access-Control-Allow-Methods', methods);
  res.setHeader('Access-Control-Allow-Headers', headers);
}

export function createRateLimiter(maxReq = 45, windowMs = 60_000) {
  const store = new Map();
  return function checkLimit(req) {
    const ip = String(req?.headers?.['x-forwarded-for'] || req?.socket?.remoteAddress || 'unknown')
      .split(',')[0]
      .trim();
    const now = Date.now();
    const bucket = (store.get(ip) || []).filter((ts) => now - ts < windowMs);
    if (bucket.length >= maxReq) return false;
    bucket.push(now);
    store.set(ip, bucket);
    if (store.size > 4000) {
      const oldest = store.keys().next().value;
      if (oldest) store.delete(oldest);
    }
    return true;
  };
}

const _limiters = new Map();
export function enforceRateLimit(req, res, { key = 'default', limit = 30, windowMs = 60000 } = {}) {
  if (!_limiters.has(key)) _limiters.set(key, createRateLimiter(limit, windowMs));
  if (_limiters.get(key)(req)) return true;
  res.setHeader('Retry-After', String(Math.ceil(windowMs / 1000)));
  res.status(429).json({ ok: false, error: 'rate_limited' });
  return false;
}

// Section 6.3: Optional server-side cron health endpoint for ELZOGHBI MARKET.
// Disabled by default until CRON_SECRET is set in Vercel Environment Variables.
// Never requires manual memory when enabled via vercel.json crons.

import { applyCors, enforceRateLimit } from './_lib/cors.js';

export default async function handler(req, res) {
  applyCors(req, res, 'GET, POST, OPTIONS', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!enforceRateLimit(req, res, { key: 'cron-health', limit: 20, windowMs: 60000 })) return;

  const cronSecret = String(process.env.CRON_SECRET || '').trim();
  const authHeader = String(req.headers['authorization'] || req.headers['x-cron-secret'] || '').trim();

  if (!cronSecret) {
    return res.status(200).json({
      ok: false,
      enabled: false,
      message: 'Server cron is disabled until CRON_SECRET is configured in Vercel environment variables.',
      checkedAt: new Date().toISOString()
    });
  }

  if (cronSecret && authHeader !== `Bearer ${cronSecret}` && authHeader !== cronSecret) {
    return res.status(401).json({ ok: false, error: 'Unauthorized cron invocation' });
  }

  const host = 'https://elzoghbi.market-h.com';
  const probes = [
    { id: 'karambo_live', url: `${host}/api/karambo-live?action=health` },
    { id: 'gsmarena', url: `${host}/api/gsmarena?action=popular` },
    { id: 'store_reviews', url: `${host}/api/store-reviews-live?action=status` }
  ];

  const results = await Promise.all(
    probes.map(async (p) => {
      const t0 = Date.now();
      try {
        const ctl = new AbortController();
        const timer = setTimeout(() => ctl.abort(), 5000);
        const r = await fetch(p.url, { signal: ctl.signal });
        clearTimeout(timer);
        return {
          id: p.id,
          ok: r.ok,
          status: r.status,
          latencyMs: Date.now() - t0
        };
      } catch (err) {
        return {
          id: p.id,
          ok: false,
          status: 0,
          latencyMs: Date.now() - t0,
          error: err?.message || 'timeout'
        };
      }
    })
  );

  const allOk = results.every((r) => r.ok);
  return res.status(200).json({
    ok: allOk,
    enabled: Boolean(cronSecret),
    checkedAt: new Date().toISOString(),
    checks: results
  });
}

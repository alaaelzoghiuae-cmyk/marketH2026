// Section 8.14: Web Push subscription endpoint (VAPID-based).
// Gracefully disabled until VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY are configured.

import { applyCors, enforceRateLimit } from './_lib/cors.js';

export default async function handler(req, res) {
  applyCors(req, res, 'GET, POST, OPTIONS', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!enforceRateLimit(req, res, { key: 'push-subscribe', limit: 30, windowMs: 60000 })) return;

  const vapidPublic = String(process.env.VAPID_PUBLIC_KEY || process.env.VITE_VAPID_PUBLIC_KEY || '').trim();
  const vapidPrivate = String(process.env.VAPID_PRIVATE_KEY || '').trim();
  const configured = Boolean(vapidPublic && vapidPrivate);

  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      configured,
      hasPublicKey: Boolean(vapidPublic),
      supportedTopics: ['price_drop', 'order_status']
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  if (!configured) return res.status(503).json({ ok: false, configured: false, error: 'PUSH_NOT_CONFIGURED' });
  let body; try { body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); } catch { return res.status(400).json({ ok: false, error: 'Invalid JSON' }); }
  const { subscription, topics = ['price_drop', 'order_status'], clientId = null, clientPhone = '' } = body;

  if (!subscription || !subscription.endpoint || !subscription.keys?.p256dh || !subscription.keys?.auth) {
    return res.status(400).json({ ok: false, error: 'Invalid Web Push subscription payload' });
  }

  try { const eu = new URL(subscription.endpoint); const okHosts = ['fcm.googleapis.com','updates.push.services.mozilla.com','web.push.apple.com']; if (eu.protocol !== 'https:' || !okHosts.some(h => eu.hostname === h || eu.hostname.endsWith('.' + h))) return res.status(400).json({ ok: false, error: 'Invalid push endpoint' }); } catch { return res.status(400).json({ ok: false, error: 'Invalid push endpoint' }); }
  const allowedTopics = new Set(['price_drop', 'order_status']);
  const cleanTopics = (Array.isArray(topics) ? topics : []).filter((t) => allowedTopics.has(t));
  if (!cleanTopics.length) cleanTopics.push('price_drop', 'order_status');

  const sbUrl = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const sbServiceKey = String(process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (sbUrl && sbServiceKey) {
    try {
      const r = await fetch(`${sbUrl}/rest/v1/web_push_subscriptions?on_conflict=endpoint`, {
        method: 'POST',
        headers: {
          apikey: sbServiceKey,
          Authorization: `Bearer ${sbServiceKey}`,
          'Content-Type': 'application/json',
          Prefer: 'resolution=merge-duplicates,return=minimal'
        },
        body: JSON.stringify([{
          endpoint: String(subscription.endpoint).slice(0, 1000),
          p256dh: String(subscription.keys.p256dh).slice(0, 300),
          auth: String(subscription.keys.auth).slice(0, 300),
          topics: cleanTopics,
          client_id: null,
          client_phone: '',
          updated_at: new Date().toISOString()
        }])
      });
      if (r.ok) {
        return res.status(200).json({ ok: true, persisted: true, configured, topics: cleanTopics });
      }
    } catch {
      // fall through to soft ack
    }
  }

  return res.status(200).json({
    ok: true,
    persisted: false,
    configured,
    topics: cleanTopics,
    note: configured
      ? 'Subscription accepted; set SUPABASE_SERVICE_ROLE_KEY to persist server-side.'
      : 'Web Push VAPID keys are not configured on the server yet.'
  });
}

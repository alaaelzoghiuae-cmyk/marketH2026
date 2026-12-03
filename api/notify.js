// =============================================================================
// /api/notify — Server-side Telegram & ntfy Push (keeps secrets OFF the client).
//
// Configure in Vercel / .env.local:
//   TELEGRAM_BOT_TOKEN   (from @BotFather)
//   TELEGRAM_CHAT_ID     (admin chat / group id)
//   NTFY_TOPIC           (optional private ntfy.sh channel topic)
// =============================================================================

import crypto from 'node:crypto';
import { applyCors, isSameOrAllowedOrigin, createRateLimiter } from './_lib/cors.js';

const checkLimit = createRateLimiter(20, 60_000);

export default async function handler(req, res) {
  applyCors(req, res, 'POST, OPTIONS', 'Content-Type, X-Notify-Key, Authorization');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'POST only' });
  if (!isSameOrAllowedOrigin(req)) return res.status(403).json({ ok: false, error: 'forbidden origin' });
  if (!checkLimit(req)) return res.status(429).json({ ok: false, error: 'rate limited' });

  // Server-side authorization: if NOTIFY_API_KEY is configured in Vercel env, require matching X-Notify-Key.
  // Security audit fix: constant-time comparison (prevents timing side-channel on the key).
  const requiredKey = String(process.env.NOTIFY_API_KEY || '').trim();
  if (requiredKey) {
    const providedKey = String(req.headers['x-notify-key'] || '').trim();
    const a = Buffer.from(providedKey);
    const b = Buffer.from(requiredKey);
    if (!providedKey || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return res.status(401).json({ ok: false, error: 'unauthorized_notify_key' });
    }
  }

  let payload = req.body;
  if (typeof payload === 'string') {
    try { payload = JSON.parse(payload); } catch { payload = {}; }
  }

  const title = String(payload?.title || '').slice(0, 200);
  const body = String(payload?.body || '').slice(0, 1500);
  // Security audit fix: only allow http(s) links inside notifications
  // (prevents pushing javascript:/file:/data: click-targets to Telegram/ntfy).
  let link = String(payload?.link || payload?.clickUrl || '').trim().slice(0, 300);
  if (link && !/^https?:\/\//i.test(link)) link = '';
  const eventType = String(payload?.eventType || 'order').slice(0, 32);
  if (!title && !body) return res.status(400).json({ ok: false, error: 'empty message' });

  const token = String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = String(process.env.TELEGRAM_CHAT_ID || '').trim();
  const ntfyTopic = String(process.env.NTFY_TOPIC || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_');

  if (!token && !ntfyTopic) {
    return res.status(200).json({ ok: true, sent: false, reason: 'not_configured' });
  }

  const tasks = [];

  if (token && chatId) {
    const text = `${title}\n━━━━━━━━━━━━━━\n${body}${link ? `\n\n🔗 ${link}` : ''}`;
    tasks.push(
      fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
        signal: AbortSignal.timeout(5000),
      }).then((r) => Boolean(r.ok)).catch(() => false)
    );
  }

  if (ntfyTopic && ntfyTopic.length >= 4) {
    tasks.push(
      fetch('https://ntfy.sh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: ntfyTopic,
          title: title || '🔔 إشعار جديد — متجر الزغبي ELZOGHBI',
          message: body || 'وصل طلب جديد على المتجر الآن.',
          priority: 5,
          tags: eventType === 'order' ? ['shopping_cart', 'moneybag'] : ['bell'],
          click: link || undefined,
        }),
        signal: AbortSignal.timeout(5000),
      }).then((r) => Boolean(r.ok)).catch(() => false)
    );
  }

  const results = await Promise.all(tasks);
  return res.status(200).json({ ok: true, sent: results.some(Boolean) });
}

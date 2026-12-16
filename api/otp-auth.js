// Section 8.15: Provider-agnostic Phone OTP Login architecture.
// Disabled gracefully until OTP_PROVIDER + provider keys are configured in server env.
// Existing password login remains 100% untouched.

import crypto from 'crypto';
import { applyCors, enforceRateLimit } from './_lib/cors.js';

const otpStore = new Map(); // in-memory short-lived fallback store (5 min TTL)
const OTP_TTL_MS = 5 * 60 * 1000;

function normalizePhone(raw) {
  const d = String(raw || '').replace(/[^0-9]/g, '');
  if (d.startsWith('01') && d.length === 11) return `20${d.slice(1)}`;
  return d;
}

function getOtpConfig() {
  const provider = String(process.env.OTP_PROVIDER || '').trim().toLowerCase(); // twilio | vonage | unifonic | webhook
  const webhookUrl = String(process.env.OTP_WEBHOOK_URL || '').trim();
  const apiKey = String(process.env.OTP_API_KEY || process.env.TWILIO_AUTH_TOKEN || '').trim();
  const enabled = Boolean(provider === 'webhook' && webhookUrl.startsWith('https://'));
  return { provider, webhookUrl, apiKey, enabled };
}

export default async function handler(req, res) {
  applyCors(req, res, 'GET, POST, OPTIONS', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (!enforceRateLimit(req, res, { key: 'otp-auth', limit: 10, windowMs: 60000 })) return;

  const cfg = getOtpConfig();

  if (req.method === 'GET') {
    return res.status(200).json({
      ok: true,
      configured: cfg.enabled,
      provider: cfg.enabled ? cfg.provider : null
    });
  }

  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  if (!cfg.enabled) {
    return res.status(503).json({
      ok: false,
      configured: false,
      error: 'OTP_NOT_CONFIGURED',
      message: 'تسجيل الدخول بكود OTP غير مفعّل حالياً على السيرفر. يمكنك استخدام تسجيل الدخول بكلمة المرور.'
    });
  }

  let body; try { body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}); } catch { return res.status(400).json({ ok: false, error: 'Invalid JSON' }); }
  const action = String(body.action || 'send').toLowerCase();
  const phone = normalizePhone(body.phone);
  if (!/^201[0125]\d{8}$/.test(phone)) {
    return res.status(400).json({ ok: false, error: 'رقم موبايل غير صالح' });
  }

  if (action === 'send') {
    const prev = otpStore.get(phone);
    if (prev && Date.now() - (prev.sentAt || 0) < 60000) return res.status(429).json({ ok: false, error: 'انتظر دقيقة قبل طلب كود جديد' });
    const code = String(crypto.randomInt(100000, 999999));
    const codeHash = crypto.createHmac('sha256', cfg.apiKey || cfg.webhookUrl).update(`${phone}:${code}`).digest('hex');
    otpStore.set(phone, { codeHash, exp: Date.now() + OTP_TTL_MS, attempts: 0, sentAt: Date.now() });

    if (cfg.provider === 'webhook' && cfg.webhookUrl.startsWith('https://')) {
      try {
        const r = await fetch(cfg.webhookUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(cfg.apiKey ? { Authorization: `Bearer ${cfg.apiKey}` } : {})
          },
          body: JSON.stringify({ phone, code, brand: 'ELZOGHBI MARKET' })
        });
        if (!r.ok) return res.status(502).json({ ok: false, error: 'OTP_PROVIDER_ERROR' });
      } catch {
        return res.status(502).json({ ok: false, error: 'OTP_PROVIDER_UNREACHABLE' });
      }
    }

    return res.status(200).json({
      ok: true,
      sent: true,
      expiresInSec: Math.round(OTP_TTL_MS / 1000)
    });
  }

  if (action === 'verify') {
    const code = String(body.code || '').replace(/[^0-9]/g, '');
    const rec = otpStore.get(phone);
    if (!rec || Date.now() > rec.exp) {
      otpStore.delete(phone);
      return res.status(400).json({ ok: false, error: 'انتهت صلاحية الكود — اطلب كوداً جديداً' });
    }
    rec.attempts += 1;
    if (rec.attempts > 5) {
      otpStore.delete(phone);
      return res.status(429).json({ ok: false, error: 'تم تجاوز عدد المحاولات المسموح بها' });
    }
    const candidateHash = crypto.createHmac('sha256', cfg.apiKey || cfg.webhookUrl).update(`${phone}:${code}`).digest('hex');
    if (!crypto.timingSafeEqual(Buffer.from(candidateHash), Buffer.from(rec.codeHash))) {
      return res.status(400).json({ ok: false, error: 'الكود غير صحيح' });
    }
    otpStore.delete(phone);
    return res.status(200).json({ ok: true, verified: true, phone });
  }

  return res.status(400).json({ ok: false, error: 'Unknown action' });
}

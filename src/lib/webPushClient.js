// Section 8.14: Web Push Notifications client architecture.
// Uses VAPID public key from dashboard settings or VITE_VAPID_PUBLIC_KEY env.
// Gracefully disabled until configured; supports price_drop & order_status topics.

export function getVapidPublicKey(siteSettings = {}) {
  const fromSettings = String(siteSettings?.webPushConfig?.vapidPublicKey || '').trim();
  const fromEnv =
    typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_VAPID_PUBLIC_KEY
      ? String(import.meta.env.VITE_VAPID_PUBLIC_KEY).trim()
      : '';
  return fromSettings || fromEnv;
}

export function isWebPushConfigured(siteSettings = {}) {
  const cfg = siteSettings?.webPushConfig || {};
  return Boolean(cfg.enabled && getVapidPublicKey(siteSettings).length >= 20);
}

export function isWebPushSupported() {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function subscribeToWebPush({
  siteSettings = {},
  topics = ['price_drop', 'order_status'],
  clientId = null,
  clientPhone = ''
} = {}) {
  if (!isWebPushSupported()) {
    return { ok: false, reason: 'unsupported' };
  }
  const vapidPublicKey = getVapidPublicKey(siteSettings);
  if (!vapidPublicKey) {
    return { ok: false, reason: 'not_configured' };
  }
  const permission = await window.Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, reason: 'permission_denied' };
  }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidPublicKey)
    });
  }
  const res = await fetch('/api/push-subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subscription: sub.toJSON(),
      topics: Array.isArray(topics) && topics.length ? topics : ['price_drop', 'order_status'],
      clientId,
      clientPhone
    })
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok && data.ok !== false, subscription: sub.toJSON(), data };
}

// Notification timestamps: stored `time` strings like «الآن» never age, so
// derive the label from a real timestamp (notification createdAt, or the
// linked order's createdAt for legacy notifications saved before createdAt).
export function parseNotifTs(value) {
  if (!value) return NaN;
  const s = String(value).trim();
  const iso = s.includes('T') ? s : s.replace(' ', 'T');
  // Order stamps are UTC slices without a timezone marker.
  return Date.parse(/(Z|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`);
}

export function formatNotificationTime(n, orders = [], nowMs = Date.now()) {
  let ts = parseNotifTs(n?.createdAt || n?.ts || n?.at);
  if (Number.isNaN(ts) && n?.orderId && Array.isArray(orders)) {
    const ord = orders.find(o => String(o?.id) === String(n.orderId));
    ts = parseNotifTs(ord?.createdAt);
  }
  if (Number.isNaN(ts)) {
    // Legacy static labels («الآن», «منذ 10 دقائق») are frozen lies; hide them.
    const stored = String(n?.time || '').trim();
    return /^(الآن|منذ \d+ (دقائق|دقيقة))$/.test(stored) ? '' : stored;
  }
  const mins = Math.max(0, Math.floor((nowMs - ts) / 60000));
  if (mins < 1) return 'الآن';
  if (mins < 60) return `منذ ${mins} دقيقة`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `منذ ${hours} ساعة`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `منذ ${days} يوم`;
  const months = Math.floor(days / 30);
  return months === 1 ? 'منذ شهر' : `منذ ${months} شهور`;
}

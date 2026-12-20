// Karambo store-review moderation helpers (Ala 2026-12-20).
// A submitted review said "sent for review" but no admin notification or
// badge existed, and the tables were missing server-side. Pending reviews
// are DERIVED from the entries themselves (like pending account requests),
// so every pending review surfaces in the dashboard exactly once —
// including ones submitted before this fix — with no separate notification
// row to lose or duplicate.

export const STORE_REVIEW_TABLES = [
  'store_review_entities',
  'store_review_entries',
  'store_review_questions'
];

export function pendingStoreReviews(entries) {
  if (!Array.isArray(entries)) return [];
  const seen = new Set();
  return entries.filter(r => {
    if (!r || !r.id || r.status !== 'pending') return false;
    const key = String(r.id);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function pendingStoreReviewCount(entries) {
  return pendingStoreReviews(entries).length;
}

// One derived admin notification per pending review, deduped by review id
// and skipped if a persisted notification for the same review already
// exists (so the bell never double-counts).
export function deriveStoreReviewNotifications(entries, entities, existingNotifications) {
  const existingIds = new Set(
    (Array.isArray(existingNotifications) ? existingNotifications : [])
      .map(n => n && (n.storeReviewId || (String(n.id || '').startsWith('store_review_') ? String(n.id).slice('store_review_'.length) : null)))
      .filter(Boolean)
      .map(String)
  );
  const entityName = (id) => {
    const ent = (Array.isArray(entities) ? entities : []).find(e => e && String(e.id) === String(id));
    return ent ? ent.name : (id || 'محل');
  };
  return pendingStoreReviews(entries)
    .filter(r => !existingIds.has(String(r.id)))
    .map(r => ({
      id: `store_review_${r.id}`,
      target: 'admin',
      type: 'store_review',
      storeReviewId: r.id,
      entityId: r.entityId || null,
      title: `تقييم محل بانتظار المراجعة: ${entityName(r.entityId)}`,
      msg: `${r.authorName || 'عميل'} كتب تقييماً في كرومبو الشغلانة — اضغط للمراجعة والموافقة أو الرفض.`,
      createdAt: r.createdAt || r.date || null,
      read: false,
      derived: true
    }));
}

// Where an admin notification click goes. Store reviews are their own type
// so they never land in the product-review engagement hub; plain 'review'
// (product reviews) keeps its existing route.
export function adminNotificationRoute(type) {
  const t = String(type || '').toLowerCase();
  if (t === 'store_review') return { tab: 'karambo', karamboSubTab: 'reviews_mgr' };
  if (t === 'review' || t === 'price_drop' || t === 'question' || t === 'bundle') return { tab: 'engagement_hub' };
  return null;
}

// Merge server rows over local copies by id: the server copy wins for rows
// it knows (moderation done on another device sticks), local-only rows
// (submitted before SQL 58, or seed rows) are kept so nothing vanishes.
export function mergeStoreReviewRows(localRows, serverRows) {
  const local = Array.isArray(localRows) ? localRows : [];
  const server = Array.isArray(serverRows) ? serverRows : [];
  if (!server.length) return local;
  const serverIds = new Set(server.map(r => String(r && r.id)));
  return [...server, ...local.filter(r => r && !serverIds.has(String(r.id)))];
}

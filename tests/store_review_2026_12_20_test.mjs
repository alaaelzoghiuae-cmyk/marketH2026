import assert from 'node:assert';
import fs from 'node:fs';
import {
  pendingStoreReviews,
  pendingStoreReviewCount,
  deriveStoreReviewNotifications,
  adminNotificationRoute,
  mergeStoreReviewRows
} from '../src/lib/storeReviews.js';

// Ala 2026-12-20: submitted a Karambo store review, toast said pending
// review, dashboard had no notification and no findable moderation place.
// Root causes: tables missing (sql/58), submit swallowed server failure,
// no column whitelist, no server pull, no badge/notification/deep link.

const entries = [
  { id: 'r1', entityId: 'ent_a', status: 'pending', authorName: 'Ala' },
  { id: 'r1', entityId: 'ent_a', status: 'pending', authorName: 'Ala' }, // dupe
  { id: 'r2', entityId: 'ent_b', status: 'approved', authorName: 'X' },
  { id: 'r3', entityId: 'ent_b', status: 'pending', authorName: 'Y' },
  { id: 'r4', entityId: 'ent_b', status: 'rejected', authorName: 'Z' },
  null, { status: 'pending' }
];
const entities = [{ id: 'ent_a', name: 'محل أ' }, { id: 'ent_b', name: 'محل ب' }];

// Pending derivation dedupes by review id, ignores non-pending.
assert.deepEqual(pendingStoreReviews(entries).map(r => r.id), ['r1', 'r3']);
assert.equal(pendingStoreReviewCount(entries), 2);
assert.equal(pendingStoreReviewCount(null), 0);

// Derived notifications: one per pending review, distinct type, entity name.
const notifs = deriveStoreReviewNotifications(entries, entities, []);
assert.equal(notifs.length, 2);
assert.equal(notifs[0].id, 'store_review_r1');
assert.equal(notifs[0].type, 'store_review');
assert.equal(notifs[0].target, 'admin');
assert.ok(notifs[0].title.includes('محل أ'));
// Already-persisted notification for same review -> not derived again.
assert.equal(deriveStoreReviewNotifications(entries, entities, [{ id: 'store_review_r1' }]).length, 1);
assert.equal(deriveStoreReviewNotifications(entries, entities, [{ storeReviewId: 'r3' }]).length, 1);

// Routing: store_review -> karambo reviews_mgr; product review unchanged.
assert.deepEqual(adminNotificationRoute('store_review'), { tab: 'karambo', karamboSubTab: 'reviews_mgr' });
assert.deepEqual(adminNotificationRoute('review'), { tab: 'engagement_hub' });
assert.equal(adminNotificationRoute('order'), null);

// Merge: server wins by id, local-only kept, empty server keeps local.
const merged = mergeStoreReviewRows(
  [{ id: 'r1', status: 'pending' }, { id: 'local1', status: 'pending' }],
  [{ id: 'r1', status: 'approved' }, { id: 'r9', status: 'pending' }]
);
assert.equal(merged.find(r => r.id === 'r1').status, 'approved');
assert.ok(merged.some(r => r.id === 'local1'));
assert.equal(mergeStoreReviewRows([{ id: 'a' }], []).length, 1);

// Wiring: submit checks server result and never claims success on failure.
const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
assert.ok(app.includes("store_review_entries: ['id', 'data', 'created_at', 'updated_at']"), 'column whitelist id+data');
assert.ok(app.includes("ok = await sbUpsert('store_review_entries', enriched)"), 'submit captures result');
assert.ok(app.includes('if (!ok) { storeReviewServerError(); return false; }'), 'failure is not success');
assert.ok(!app.includes("try { await sbUpsert('store_review_entries', enriched); } catch (e) {}"), 'old swallow gone');
assert.ok(app.includes("sbFetchTable('store_review_entries', cols, null, true)"), 'server pull wired');
assert.ok(app.includes('mergeStoreReviewRows(prev, mapRows(entries))'), 'pull merges, keeps local-only');

const admin = fs.readFileSync(new URL('../src/sections/AdminMain.jsx', import.meta.url), 'utf8');
assert.ok(admin.includes('pendingReqCount + pendingStoreReviewCount'), 'bell badge includes pending store reviews');
assert.ok(admin.includes('deriveStoreReviewNotifications(storeReviewEntries'), 'derived notifications in panel');
assert.ok(admin.includes('تقييم معلق'), 'sidebar karambo badge');
assert.ok(admin.includes("adminNotificationRoute(nType)?.karamboSubTab"), 'store_review click routing');

const kadmin = fs.readFileSync(new URL('../src/sections/KaramboAdmin.jsx', import.meta.url), 'utf8');
// Sub-view links (2026-12-20): reviews_mgr lives in the URL
// (#/AlaaDB/karambo/reviews_mgr) instead of sessionStorage.
assert.ok(kadmin.includes('useAdminSubTab'), 'reviews_mgr URL subtab');
assert.ok(admin.includes("ctx.setAdminSubTab('reviews_mgr')"), 'notification jump sets URL subtab');

const sql = fs.readFileSync(new URL('../sql/58_karambo_store_reviews_tables_2026_12_20.sql', import.meta.url), 'utf8');
for (const t of ['store_review_entities', 'store_review_entries', 'store_review_questions']) {
  assert.ok(sql.includes(`CREATE TABLE IF NOT EXISTS public.${t}`), `${t} created idempotently`);
  assert.ok(sql.includes(`ALTER TABLE public.${t}`) && sql.includes('ENABLE ROW LEVEL SECURITY'), `${t} RLS`);
  assert.ok(new RegExp(`GRANT SELECT, INSERT, UPDATE, DELETE ON public\\.${t}\\s+TO anon, authenticated`).test(sql), `${t} grants`);
}
console.log('store_review_2026_12_20_test: OK');

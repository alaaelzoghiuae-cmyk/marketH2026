import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  mergeNotificationsSafely,
  setLocalNotificationStates,
  runReliableMutation,
  cachedQuery,
  invalidateCachePrefix,
  optimizeSupabaseImageUrl,
  recordAdminAudit,
} from '../src/lib/reliabilityEngine.js';
import notifyHandler from '../api/notify.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

// Minimal localStorage/sessionStorage polyfill for Node test environment
const memLS = new Map();
const memSS = new Map();
globalThis.window = {
  localStorage: {
    getItem: (k) => (memLS.has(k) ? memLS.get(k) : null),
    setItem: (k, v) => memLS.set(k, String(v)),
    removeItem: (k) => memLS.delete(k),
  },
  sessionStorage: {
    getItem: (k) => (memSS.has(k) ? memSS.get(k) : null),
    setItem: (k, v) => memSS.set(k, String(v)),
    removeItem: (k) => memSS.delete(k),
  },
};

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

function mockRes() {
  const headers = {};
  return {
    statusCode: 200,
    body: null,
    headers,
    setHeader(k, v) { headers[k.toLowerCase()] = v; },
    getHeader(k) { return headers[k.toLowerCase()]; },
    status(code) { this.statusCode = code; return this; },
    json(obj) { this.body = obj; return this; },
    end() { return this; },
  };
}

console.log('=== ELZOGHBI MARKET v27 — PERSISTENCE, SECURITY, EGRESS & FEATURES TEST SUITE ===');

await test('Bug B Fix: read/archived/deleted notifications NEVER revert to unread when stale server data arrives', async () => {
  setLocalNotificationStates(['n1'], 'read', 'admin');
  setLocalNotificationStates(['n2'], 'archived', 'admin');
  setLocalNotificationStates(['n3'], 'deleted', 'admin');

  const staleServer = [
    { id: 'n1', title: 'Order 1', read: false },
    { id: 'n2', title: 'Order 2', read: false },
    { id: 'n3', title: 'Order 3', read: false },
    { id: 'n4', title: 'New Order 4', read: false },
  ];

  const merged = mergeNotificationsSafely(staleServer, [], 'admin');
  const byId = Object.fromEntries(merged.map((x) => [x.id, x]));
  assert.equal(byId.n1.read, true, 'n1 must stay read');
  assert.equal(byId.n2.archived, true, 'n2 must stay archived');
  assert.equal(byId.n2.read, true, 'n2 archived implies read');
  assert.equal(byId.n3, undefined, 'n3 deleted must not reappear');
  assert.equal(byId.n4.read, false, 'brand-new n4 stays unread');
});

await test('Bug C Fix: runReliableMutation prevents concurrent double-submissions', async () => {
  let execCount = 0;
  const p1 = runReliableMutation({
    lockKey: 'save_part_99',
    execute: async () => {
      execCount++;
      await new Promise((r) => setTimeout(r, 40));
      return { ok: true };
    },
  });
  const p2 = runReliableMutation({
    lockKey: 'save_part_99',
    execute: async () => {
      execCount++;
      return { ok: true };
    },
  });
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1.ok, true);
  assert.equal(r2.skippedDuplicate, true);
  assert.equal(execCount, 1, 'Duplicate concurrent submission must be blocked');
});

await test('Bug A & C Fix: runReliableMutation rolls back optimistic state when DB rejects update', async () => {
  let state = 'pending';
  let errorCalled = false;
  let successCalled = false;

  const res = await runReliableMutation({
    lockKey: 'reject_shop_55',
    retries: 0,
    optimistic: () => { state = 'rejected'; },
    execute: async () => ({ ok: false, error: 'rls_denied' }),
    rollback: () => { state = 'pending'; },
    onSuccess: () => { successCalled = true; },
    onError: () => { errorCalled = true; },
  });

  assert.equal(res.ok, false);
  assert.equal(state, 'pending', 'State must roll back on DB failure');
  assert.equal(successCalled, false, 'Must NEVER report success when DB fails');
  assert.equal(errorCalled, true);
});

await test('Egress Optimization: cachedQuery deduplicates concurrent calls and serves fresh cache', async () => {
  invalidateCachePrefix('test_egress_');
  let fetches = 0;
  const fetcher = async () => {
    fetches++;
    await new Promise((r) => setTimeout(r, 20));
    return [{ id: 1 }, { id: 2 }];
  };

  const [a, b] = await Promise.all([
    cachedQuery('test_egress_brands', 'brands', fetcher),
    cachedQuery('test_egress_brands', 'brands', fetcher),
  ]);
  assert.equal(fetches, 1, 'Concurrent identical requests must deduplicate into 1 fetch');
  assert.equal(a.length, 2);
  assert.equal(b.length, 2);

  const c = await cachedQuery('test_egress_brands', 'brands', fetcher);
  assert.equal(fetches, 1, 'Subsequent call within TTL must hit cache');
  assert.equal(c.length, 2);
});

await test('Egress Optimization: optimizeSupabaseImageUrl converts Supabase storage URLs to WebP thumbnails', async () => {
  const sbImg = 'https://pomuumsgsujcgvamaxmr.supabase.co/storage/v1/object/public/parts/screen.png';
  const out = optimizeSupabaseImageUrl(sbImg, { width: 320, quality: 75 });
  assert.ok(out.includes('/storage/v1/render/image/public/'));
  assert.ok(out.includes('width=320'));
  assert.ok(out.includes('format=webp'));

  const extImg = 'https://cdn.example.com/phone.jpg';
  assert.equal(optimizeSupabaseImageUrl(extImg), extImg, 'External CDN URLs remain untouched');
});

await test('Security Hardening: /api/notify enforces NOTIFY_API_KEY when configured', async () => {
  const prevKey = process.env.NOTIFY_API_KEY;
  process.env.NOTIFY_API_KEY = 'super-secret-test-key-2026';
  try {
    const resFail = mockRes();
    await notifyHandler(
      {
        method: 'POST',
        headers: { host: 'elzoghbi.market-h.com', origin: 'https://elzoghbi.market-h.com' },
        body: { title: 'Test', body: 'Hello' },
      },
      resFail
    );
    assert.equal(resFail.statusCode, 401, 'Missing X-Notify-Key must return 401');

    const resOk = mockRes();
    await notifyHandler(
      {
        method: 'POST',
        headers: {
          host: 'elzoghbi.market-h.com',
          origin: 'https://elzoghbi.market-h.com',
          'x-notify-key': 'super-secret-test-key-2026',
        },
        body: { title: 'Test', body: 'Hello' },
      },
      resOk
    );
    assert.equal(resOk.statusCode, 200, 'Valid X-Notify-Key must pass');
  } finally {
    if (prevKey === undefined) delete process.env.NOTIFY_API_KEY;
    else process.env.NOTIFY_API_KEY = prevKey;
  }
});

await test('Static Integrity: AdminLostPhones uses return=representation, SQL 27 defines RPCs, App.jsx preserves ctxBag', async () => {
  const alp = fs.readFileSync(path.join(rootDir, 'src/sections/AdminLostPhones.jsx'), 'utf8');
  assert.ok(alp.includes("Prefer: 'return=representation'"), 'AdminLostPhones must use return=representation');
  assert.ok(alp.includes('admin_update_lost_phone_shop_status'), 'AdminLostPhones must call authoritative shop RPC');

  const sql27 = fs.readFileSync(path.join(rootDir, 'sql/27_persistence_notifications_security_egress_2026.sql'), 'utf8');
  assert.ok(sql27.includes('admin_update_account_request_status'));
  assert.ok(sql27.includes('mark_notifications_state'));
  assert.ok(sql27.includes('get_admin_dashboard_summary'));
  assert.ok(sql27.includes('SET search_path = public, pg_temp'));

  const app = fs.readFileSync(path.join(rootDir, 'src/App.jsx'), 'utf8');
  assert.ok(app.includes('let ctxBag = {};'), 'App.jsx must preserve empty let ctxBag = {}; at top');
  assert.ok(app.includes('markNotificationsState'));
  assert.ok(app.includes('rejectAccountRequest'));

  const vercel = JSON.parse(fs.readFileSync(path.join(rootDir, 'vercel.json'), 'utf8'));
  const allHeaders = vercel.headers.flatMap((h) => h.headers.map((x) => x.key.toLowerCase()));
  assert.ok(allHeaders.includes('strict-transport-security'), 'vercel.json must enforce HSTS');

  const audit = recordAdminAudit({ action: 'test_run', entityType: 'suite' });
  assert.ok(audit.id.startsWith('aud_'));
});

console.log(`\nALL ${passed} v27 AUDIT TESTS PASSED SUCCESSFULLY!`);

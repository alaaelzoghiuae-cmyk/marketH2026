import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isTrustedOriginString, isSameOrAllowedOrigin, createRateLimiter } from '../api/_lib/cors.js';
import notifyHandler from '../api/notify.js';
import aiSourcingHandler from '../api/ai-sourcing.js';
import { normalizePartCategory, stripOrPrefix, mergeOrBrandsList } from '../src/lib/catalogUtils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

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
    end() { return this; }
  };
}

console.log('=== ELZOGHBI 2026 — SECURITY, PERSISTENCE & EGRESS AUDIT TEST SUITE ===');

await test('CORS & Origin Security: blocks third-party *.vercel.app, allows official domain & localhost', async () => {
  assert.equal(isTrustedOriginString('https://elzoghbi.market-h.com'), true);
  assert.equal(isTrustedOriginString('http://localhost:5173'), true);
  assert.equal(isTrustedOriginString('http://127.0.0.1:4173'), true);
  assert.equal(isTrustedOriginString('https://marketh2026-preview.vercel.app'), true);
  assert.equal(isTrustedOriginString('https://evil-attacker.vercel.app'), false);
  assert.equal(isTrustedOriginString('https://phishing-site.com'), false);

  assert.equal(
    isSameOrAllowedOrigin({ headers: { host: 'elzoghbi.market-h.com', origin: 'https://evil-attacker.vercel.app' } }),
    false
  );
  assert.equal(
    isSameOrAllowedOrigin({ headers: { host: 'localhost:4173', origin: 'http://localhost:4173' } }),
    true
  );
});

await test('Rate Limiter: enforces sliding window cap per IP', async () => {
  const limit3 = createRateLimiter(3, 60_000);
  const req = { headers: { 'x-forwarded-for': '203.0.113.55' } };
  assert.equal(limit3(req), true);
  assert.equal(limit3(req), true);
  assert.equal(limit3(req), true);
  assert.equal(limit3(req), false, '4th request in window must be rate-limited');
});

await test('/api/notify & /api/ai-sourcing: reject cross-origin abuse with HTTP 403', async () => {
  const evilReqNotify = {
    method: 'POST',
    headers: { host: 'elzoghbi.market-h.com', origin: 'https://evil.example.com' },
    body: { title: 'Spam', body: 'Test' }
  };
  const res1 = mockRes();
  await notifyHandler(evilReqNotify, res1);
  assert.equal(res1.statusCode, 403);

  const evilReqSourcing = {
    method: 'POST',
    headers: { host: 'elzoghbi.market-h.com', origin: 'https://evil.example.com' },
    query: { action: 'discover' },
    body: { url: 'https://example.com' }
  };
  const res2 = mockRes();
  await aiSourcingHandler(evilReqSourcing, res2);
  assert.equal(res2.statusCode, 403);
});

await test('Client-side Secret & CSP Hardening: zero browser Telegram token calls & no unsafe-eval in CSP', async () => {
  const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.jsx'), 'utf8');
  assert.equal(appSrc.includes('api.telegram.org/bot'), false, 'Browser must never call api.telegram.org/bot directly');
  assert.equal(appSrc.includes("fetch('/api/notify'"), true, 'App.jsx must route push alerts via /api/notify');

  const vercelJson = fs.readFileSync(path.join(rootDir, 'vercel.json'), 'utf8');
  assert.equal(vercelJson.includes("'unsafe-eval'"), false, 'CSP must not include unsafe-eval');
});

await test('Persistence & Egress Guards in Source: representation check, quota-safe sync, last-page wave guard, Realtime admin gate', async () => {
  const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.jsx'), 'utf8');
  const storeSrc = fs.readFileSync(path.join(rootDir, 'src/sections/Storefront.jsx'), 'utf8');
  const adminMainSrc = fs.readFileSync(path.join(rootDir, 'src/sections/AdminMain.jsx'), 'utf8');

  assert.equal(appSrc.includes('resolution=merge-duplicates,return=representation'), true, 'sbUpsert must verify row representation');
  assert.equal(appSrc.includes('elzoghbi_v2_sync_ping'), true, 'Cross-tab sync must use lightweight ping instead of multi-MB master bundle');
  assert.equal(appSrc.includes("if (appPortal !== 'admin' || !adminAuthenticated)"), true, 'Realtime WebSocket must be restricted to authenticated Admin');
  assert.equal(storeSrc.includes('!hasActiveFilters && catalogHasMore && safePage >= totalPages'), true, 'Catalog wave sentinel must only mount on last page');
  assert.equal(adminMainSrc.includes('else scrollAdminTop();'), false, 'Infinite recursion in scrollAdminTop must be removed');
});

await test('SQL 24 Migration Integrity: contains all hardened RPCs, public view scrub, and composite indexes', async () => {
  const sql24 = fs.readFileSync(path.join(rootDir, 'sql/24_security_persistence_egress_audit_2026.sql'), 'utf8');
  for (const token of [
    "- 'mobilePushConfig'",
    "- 'restockWaitlist'",
    'register_client_account',
    'submit_account_request',
    'admin_publish_site_config',
    'client_update_profile',
    'client_change_password',
    'client_request_password_reset',
    'place_customer_order',
    'fetch_my_client_orders',
    'idx_spare_parts_model_id',
    'idx_orders_client_created'
  ]) {
    assert.equal(sql24.includes(token), true, `Missing expected SQL token: ${token}`);
  }
});

await test('Catalog & Tombstone Utilities: strips OR prefix and respects deleted brand tombstones', async () => {
  assert.equal(stripOrPrefix('OR - شاشة iPhone 15 Pro'), 'شاشة iPhone 15 Pro');
  const mergedBrands = mergeOrBrandsList(['Apple', 'Samsung', 'Xiaomi'], { Xiaomi: true }, true);
  assert.equal(mergedBrands.includes('Apple'), true);
  assert.equal(mergedBrands.includes('Xiaomi'), false);
  assert.ok(normalizePartCategory('شاشات', 'شاشة iPhone 14'));
});

console.log(`\nALL ${passed} AUDIT VERIFICATION TESTS PASSED ✓`);

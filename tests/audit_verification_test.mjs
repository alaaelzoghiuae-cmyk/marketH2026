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
  process.env.VERCEL_URL = 'marketh2026-preview.vercel.app';
  assert.equal(isTrustedOriginString('https://marketh2026-preview.vercel.app'), true);
  delete process.env.VERCEL_URL;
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
  const storeSrc = fs.readFileSync(path.join(rootDir, 'src/sections/Storefront.jsx'), 'utf8')
    + fs.readFileSync(path.join(rootDir, 'src/sections/StoreCatalog.jsx'), 'utf8');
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

await test('Dashboard Auth Race, CRUD Persistence & Egress Guards (SQL 26 + Frontend)', async () => {
  const sbAuthSrc = fs.readFileSync(path.join(rootDir, 'src/lib/sbAuth.js'), 'utf8');
  const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.jsx'), 'utf8');
  const adminMainSrc = fs.readFileSync(path.join(rootDir, 'src/sections/AdminMain.jsx'), 'utf8');
  // Review note (2026-12-02): only the SAFE subset of the audit package's sql/26
  // is shipped (storage cache backfill + complaint-reply RPC). Its sections 2
  // (place_customer_order) and 4 (get_cache_versions) were rejected in review:
  // §2 downgraded checkout security, §4 breaks on the live schema.
  const sql26 = fs.readFileSync(path.join(rootDir, 'sql/26_safe_storage_cache_and_complaint_reply.sql'), 'utf8');

  assert.equal(sbAuthSrc.includes('_inflightRefresh'), true, 'sbAuth must deduplicate concurrent refreshAdminSession calls');
  assert.equal(sbAuthSrc.includes('onAdminAuthStateChange'), true, 'sbAuth must expose auth state change listener');
  assert.equal(adminMainSrc.includes('adminAuthChecking'), true, 'AdminMain must guard dashboard render until auth verification completes');
  assert.equal(appSrc.includes("'cache-control': '31536000'"), true, 'Storage uploads must send numeric cache-control seconds');
  const saveSettingsIdx = appSrc.indexOf('const saveSiteSettingsImmediate =');
  const saveSettingsSlice = appSrc.slice(saveSettingsIdx, saveSettingsIdx + 1800);
  assert.equal(saveSettingsSlice.includes("invalidateSessionTableCache('site_settings')"), true, 'saveSiteSettingsImmediate must only invalidate site_settings');
  assert.equal(saveSettingsSlice.includes('elzoghbi_cache_bust_ts'), false, 'saveSiteSettingsImmediate must not wipe 24h catalog caches');
  assert.equal(appSrc.includes('normalized.password = rawSnake.password;'), true, 'toSnakeCaseRow must preserve non-empty client password on create/approve/reset');
  assert.equal(appSrc.includes("mergeServerWithLocal('orders', prev, ordersRows, true)"), true, 'pullFromSupabaseCloud must honor legitimately empty admin tables');

  // Verify zero select=* queries remain in src/ and api/
  const checkDirs = ['src', 'api'];
  for (const dir of checkDirs) {
    const walk = (p) => {
      for (const entry of fs.readdirSync(p, { withFileTypes: true })) {
        const full = path.join(p, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(js|jsx)$/.test(entry.name)) {
          const content = fs.readFileSync(full, 'utf8');
          assert.equal(/select=\*(?![a-zA-Z0-9_])/.test(content), false, `Found unbounded select=* in ${full}`);
          assert.equal(content.includes("sbFetchTable('guide_phones', '*'"), false, `Found wildcard guide_phones fetch in ${full}`);
        }
      }
    };
    walk(path.join(rootDir, dir));
  }

  for (const token of ['cacheControl', 'client_append_complaint_reply']) {
    assert.equal(sql26.includes(token), true, `Missing expected safe SQL 26 token: ${token}`);
  }
  // Regression guard for the review decision: the shipped SQL must NOT redefine
  // the hardened live checkout / cache-version functions from sql/24.
  assert.equal(sql26.includes('create or replace function public.place_customer_order'), false, 'Safe SQL 26 must not replace place_customer_order (rejected §2)');
  assert.equal(sql26.includes('create or replace function public.get_cache_versions'), false, 'Safe SQL 26 must not replace get_cache_versions (rejected §4)');
});

console.log(`\nALL ${passed} AUDIT VERIFICATION TESTS PASSED ✓`);

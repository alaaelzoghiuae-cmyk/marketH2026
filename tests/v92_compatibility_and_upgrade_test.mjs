import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  DEFAULT_COMPAT_PART_TYPES,
  DEMO_COMPAT_ENTRIES,
  normalizeCompatQuery,
  entryHasCrossBrand,
  filterCompatEntries,
  computeBrandCounts,
  buildCompatDeepLink,
  parseCompatDeepLink,
  parseCompatCsv,
  parseCompatJson,
} from '../src/lib/compatibilityEngine.js';
import {
  recordNetworkEgress,
  recordCacheHit,
  getEgressSnapshot,
  resetEgressTelemetry,
} from '../src/lib/egressTelemetry.js';

function test(name, fn) {
  fn();
  console.log(`  ✓ ${name}`);
}

console.log('=== ELZOGHBI MARKET v9.2 — COMPATIBILITY, 20 FEATURES, SECURITY & EGRESS TEST SUITE ===');

test('Compatibility Engine: 12 default part types & case/space-insensitive search (SPARK10 === SPARK 10)', () => {
  assert.equal(DEFAULT_COMPAT_PART_TYPES.length, 12);
  assert.equal(normalizeCompatQuery('SPARK 10'), normalizeCompatQuery('spark10'));
  assert.equal(normalizeCompatQuery('A-30'), normalizeCompatQuery('a 30'));

  const res1 = filterCompatEntries(DEMO_COMPAT_ENTRIES, { query: 'SPARK10', globalSearch: true });
  assert.equal(res1.length, 1);
  assert.equal(entryHasCrossBrand(res1[0]), true);

  // Global search finds A30 even when partTypeId is batteries
  const resGlobal = filterCompatEntries(DEMO_COMPAT_ENTRIES, { query: 'a30', partTypeId: 'batteries', globalSearch: true });
  assert.equal(resGlobal.length, 1);
  assert.equal(resGlobal[0].part_type_id, 'screens');

  // Battery code search (BL-49FT & BN57)
  const resBat = filterCompatEntries(DEMO_COMPAT_ENTRIES, { query: 'bl49ft', globalSearch: true });
  assert.equal(resBat.length, 1);

  const brandCounts = computeBrandCounts(DEMO_COMPAT_ENTRIES, 'screens');
  const tecno = brandCounts.find((b) => b.brand === 'Tecno');
  const infinix = brandCounts.find((b) => b.brand === 'Infinix');
  assert.ok(tecno && tecno.count >= 1);
  assert.ok(infinix && infinix.count >= 1);
});

test('Compatibility Engine: CSV/JSON bulk importers & Deep Link parser', () => {
  const validIds = new Set(DEFAULT_COMPAT_PART_TYPES.map((t) => t.id));
  const csv = [
    'part_type_id,title,compatible_models,part_codes,quality_notes,notes',
    'screens,"شاشة كاملة","Tecno:Spark 10 | Infinix:Hot 10 Play | Itel:A70","LCD-SP10","درجة أولى",""',
  ].join('\n');
  const parsedCsv = parseCompatCsv(csv, validIds);
  assert.equal(parsedCsv.errors.length, 0);
  assert.equal(parsedCsv.rows.length, 1);
  assert.equal(parsedCsv.rows[0].compatible_models.length, 3);

  const parsedJson = parseCompatJson(JSON.stringify([
    { part_type_id: 'batteries', title: 'بطارية BN57', compatible_models: [{ brand: 'Xiaomi', model: 'Redmi Note 10' }], part_codes: ['BN57'] }
  ]), validIds);
  assert.equal(parsedJson.errors.length, 0);
  assert.equal(parsedJson.rows.length, 1);

  const link = buildCompatDeepLink({ partTypeId: 'screens', brand: 'Tecno', query: 'Spark 10', itemId: 'abc' });
  assert.ok(link.includes('#/compatibility?'));
  const back = parseCompatDeepLink(link.slice(link.indexOf('#')), '');
  assert.equal(back.partTypeId, 'screens');
  assert.equal(back.brand, 'Tecno');
  assert.equal(back.query, 'Spark 10');
  assert.equal(back.itemId, 'abc');
});

test('Compatibility UI: strictly information-only (no cart, no buy, no selling prices)', () => {
  const uiSrc = fs.readFileSync('src/components/CompatibilityServiceView.jsx', 'utf8');
  assert.ok(!uiSrc.includes('addToCart'), 'Compatibility UI must never include addToCart');
  assert.ok(!uiSrc.includes('أضف للسلة'), 'Compatibility UI must never include Add to Cart button');
  assert.ok(!uiSrc.includes('basePrice'), 'Compatibility UI must never display selling prices');
  assert.ok(uiSrc.includes('تركّب على'), 'Compatibility detail view must show «تركّب على»');
});

test('SQL 46 & SQL 47 Integrity: valid RLS, no is_admin() redefinition, rate-limits & rollback', () => {
  const sql46 = fs.readFileSync('sql/46_parts_compatibility_service.sql', 'utf8');
  const sql47 = fs.readFileSync('sql/47_twenty_features_and_egress.sql', 'utf8');
  for (const [name, sql] of [['sql/46', sql46], ['sql/47', sql47]]) {
    assert.ok(!/CREATE\s+OR\s+REPLACE\s+FUNCTION\s+public\.is_admin/i.test(sql), `${name} must NOT redefine is_admin()`);
    assert.ok(sql.includes('ENABLE ROW LEVEL SECURITY'), `${name} must enable RLS`);
    assert.ok(sql.includes('Rollback'), `${name} must include Rollback section`);
  }
  assert.ok(sql46.includes('compatibility_part_types') && sql46.includes('compatibility_entries'));
  assert.ok(sql47.includes('client_devices') && sql47.includes('client_wishlists') && sql47.includes('shared_carts'));
  assert.ok(sql47.includes('product_reviews') && sql47.includes('product_questions') && sql47.includes('product_bundles'));
});

test('Server-First Write-Path Fixes & Notification Routing & Karambo Installment Honesty', () => {
  const kromboAdmin = fs.readFileSync('src/sections/AdminKromboPlatform.jsx', 'utf8');
  assert.ok(kromboAdmin.includes('return=representation'), 'AdminKromboPlatform must verify server representation');
  assert.ok(kromboAdmin.includes('if (!serverRes.ok)'), 'AdminKromboPlatform must block fake success on failure');

  const siteCtrl = fs.readFileSync('src/components/AdminSiteControl.jsx', 'utf8');
  assert.ok(siteCtrl.includes('pushSiteConfigToServer(v.snapshot'), 'AdminSiteControl rollback must persist to server');
  assert.ok(siteCtrl.includes('pushSiteConfigToServer(DEFAULT_SITE_CONFIG'), 'AdminSiteControl reset must persist to server');

  const prodModals = fs.readFileSync('src/sections/ProductModals.jsx', 'utf8');
  assert.ok(prodModals.includes("const ok = await sbUpsert('brands'"), 'handleSaveBrandImage must await sbUpsert');

  const adminMain = fs.readFileSync('src/sections/AdminMain.jsx', 'utf8');
  assert.ok(adminMain.includes("setAdminTab('parts_compat')"), 'AdminMain must route compatibility notifications & tab');
  assert.ok(adminMain.includes("setAdminTab('engagement_hub')"), 'AdminMain must route engagement notifications & tab');

  const kCfg = fs.readFileSync('src/data/karamboConfig.js', 'utf8');
  assert.ok(!kCfg.includes('valU'), 'karamboConfig must not contain fabricated valU plan');
  assert.ok(kCfg.includes('تقديري'), 'karamboConfig installment plan must be labeled تقديري');
});

test('Egress Telemetry & Public Boot Cap Verification', () => {
  resetEgressTelemetry();
  recordNetworkEgress('spare_parts', 4096);
  recordCacheHit('spare_parts', 'cache');
  recordCacheHit('brands', 'dedup');
  const snap = getEgressSnapshot();
  assert.equal(snap.networkRequests, 1);
  assert.equal(snap.cacheHits, 1);
  assert.equal(snap.dedupHits, 1);
  assert.equal(snap.hitRatioPct, 67);
  assert.equal(snap.kbTransferred, 4);

  const appSrc = fs.readFileSync('src/App.jsx', 'utf8');
  assert.ok(appSrc.includes('&active=eq.true&limit=15') || appSrc.includes("isAdmin ? sbFetchTable('promo_codes'"), 'Public boot promo_codes should be capped to active 15 or admin-only');
  assert.ok(appSrc.includes('limit=60&offset=48'), 'Public boot spare_parts wave 2 should be capped to 60');
});

test('Post-Audit Hardening: PII column grant, wishlist subquery LIMIT, 16KB cart guard, RLS representation & hash cleanup', () => {
  const sql47 = fs.readFileSync('sql/47_twenty_features_and_egress.sql', 'utf8');
  assert.ok(sql47.includes('GRANT SELECT (id, part_id, part_name, reviewer_name, rating, comment'), 'anon must only get non-PII columns on product_reviews');
  assert.ok(!/GRANT SELECT ON TABLE public\.product_reviews TO anon/i.test(sql47), 'anon must NOT have table-level SELECT on product_reviews (reviewer_phone PII)');
  assert.ok(sql47.includes(') AS sub;'), 'client_sync_wishlist must apply LIMIT 150 inside a subquery');
  assert.ok(sql47.includes('octet_length(p_items::text) > 16384'), 'create_shared_cart must cap payload size at 16KB');

  const engHub = fs.readFileSync('src/components/AdminEngagementAndOpsHub.jsx', 'utf8');
  assert.ok(engHub.includes('verifyMutationOk'), 'AdminEngagementAndOpsHub must verify non-empty representation array on mutations');
  assert.ok(engHub.includes('loadError'), 'AdminEngagementAndOpsHub must display honest load errors');

  const compatMgr = fs.readFileSync('src/components/AdminCompatibilityManager.jsx', 'utf8');
  assert.ok(compatMgr.includes('deletedRows.length === 0'), 'AdminCompatibilityManager must verify non-empty representation array on DELETE');

  const appSrc = fs.readFileSync('src/App.jsx', 'utf8');
  assert.ok(appSrc.includes("h.startsWith('#/compatibility')"), 'App.jsx must clear #/compatibility hash when navigating away');

  const suiteSrc = fs.readFileSync('src/components/StorefrontFeaturesSuite.jsx', 'utf8');
  assert.ok(suiteSrc.includes('_bundlesMemCache'), 'StorefrontBundlesShelf must use 5-min SWR cache to avoid repeat egress');
});

console.log('\nALL 7 v9.2 UPGRADE & COMPATIBILITY TESTS PASSED ✓');

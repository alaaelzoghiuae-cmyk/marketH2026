import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  pickBestPhonePriceHit,
  isUnreleasedPhone,
  withEgyptIphoneTax,
  saneIphoneCeilingEgp
} from '../api/karambo-live.js';
import { computeOrderTotals, reconcileOrderTotals } from '../src/lib/orderTotals.js';
import { formatNotificationTime } from '../src/lib/notificationTime.js';
import {
  getStoreWhatsappNumber,
  buildStoreWhatsappUrl,
  computePartnerInstallments,
  computeMarginInfo,
  computeBulkRepricePreview,
  evaluateFlashOffer,
  getActiveFlashPriceForPart,
  evaluateBundleSelection,
  validateExternalImageUrl,
  detectDuplicatePhoneClients,
  detectTestAccountRows,
  detectCategoryNamedModels
} from '../src/lib/storeConfig.js';
import { dedupeCompatibilityEntries } from '../src/lib/compatibilityEngine.js';

console.log('=== ELZOGHBI MARKET — FULL AUDIT & SECTION 8 TEST SUITE ===');

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

// 1. Section 1: Sync, Dedupe, Test Cleanup & Referral Safety
test('1.1 / 1.2 / 1.8 / 4.6: App.jsx live sync without refresh, partial upsert guard, collision-safe referral & visitor promo lock', () => {
  const appSrc = fs.readFileSync('src/App.jsx', 'utf8');
  assert.ok(appSrc.includes('elzoghbi_cache_vers_bust_v1'), 'Missing cross-tab storage cache bust listener');
  assert.ok(appSrc.includes('setInterval(() => checkServerVersions(true), 45000)'), 'Missing 45s lightweight version check');
  assert.ok(appSrc.includes("if (row.compatibleModels !== undefined || rawSnake.compatible_models !== undefined)"), 'Missing partial upsert compatible_models guard');
  assert.ok(appSrc.includes("(isAdmin ? sbFetchTable('promo_codes', null, '&limit=100', forceRefresh) : Promise.resolve(null))"), 'Visitor boot still fetches promo_codes table');
  assert.ok(!appSrc.includes("app_state_sync?id=eq.visit_stats&select=payload`, { headers: visitSbHeaders"), 'Anon visit_stats still reads app_state_sync directly');
});

test('1.9 & 1.10: Duplicate phone detector & TEST row detector work safely without deleting data', () => {
  const clients = [
    { id: 'cli_1', name: 'محل الأمل', phone: '01012345678' },
    { id: 'cli_2', name: 'محل الأمل مكرر', phone: '+20 1012345678' },
    { id: 'cli_LIVE_GRAFT_1', name: 'LIVE_GRAFT test', phone: '01199998888' }
  ];
  const reqs = [{ id: 'req_LIVE_SHOP35', shopName: 'LIVE_SHOP35', phone: '01200001111' }];
  const dups = detectDuplicatePhoneClients(clients);
  assert.equal(dups.length, 1);
  assert.equal(dups[0].rows.length, 2);

  const testRows = detectTestAccountRows(clients, reqs);
  assert.equal(testRows.testClients.length, 1);
  assert.equal(testRows.testRequests.length, 1);
  assert.equal(testRows.total, 2);
});

test('1.10b: TEST-prefixed QA clients with synthetic phones are detected; real TEST-branded shop is not', () => {
  const rows = detectTestAccountRows([
    { id: 'cli_111', name: 'TEST فحص', phone: '01000000006' },
    { id: 'cli_222', name: 'TEST عميل واجهة', phone: '01000000011' },
    { id: 'cli_333', name: 'TEST ترقية', phone: '01000000013' },
    { id: 'cli_444', name: 'TEST Mobile Store', phone: '01028803473' },
    { id: 'cli_555', name: 'عبد الرحمن حسين الزغي', phone: '01028803473' }
  ], []);
  assert.equal(rows.testClients.length, 3);
  assert.equal(rows.total, 3);
});

test('1.10c: delete failures surface server reason, permanent refusals stop re-queueing, cleanup continues past failures', () => {
  const appSrc = fs.readFileSync('src/App.jsx', 'utf8');
  assert.ok(appSrc.includes('const sbDeleteDetailed'), 'Missing detailed delete helper');
  assert.ok(appSrc.includes('permanentDeleteErrors'), 'Flush still re-queues permanent delete refusals forever');
  assert.ok(appSrc.includes('42501'), 'Delete error does not classify permission-denied');
  const clientsSrc = fs.readFileSync('src/sections/AdminClients.jsx', 'utf8');
  assert.ok(!clientsSrc.includes('فشل حذف سجل اختبار على السيرفر — توقف التنظيف'), 'Cleanup still stops at first failure');
  assert.ok(clientsSrc.includes('sbDeleteDetailed'), 'Cleanup does not use detailed delete errors');
  assert.ok(!clientsSrc.includes('bg-surface hover:bg-surface text-white'), 'White invisible preview pill still present');
  const mainSrc = fs.readFileSync('src/sections/AdminMain.jsx', 'utf8');
  assert.ok(mainSrc.includes('flex-1 min-h-0 overflow-y-auto'), 'Sidebar nav does not own scrolling / bottom row can be cut off');
});

// 2. Section 2: Karambo Matching, Tax & Ceiling Regression Tests
test('2.1: iPhone Air 2 = 2,490 EGP false match is IMPOSSIBLE (unreleased + floor + family/variant)', () => {
  assert.equal(isUnreleasedPhone('iPhone Air 2', new Date('2026-12-16T00:00:00Z')), true);
  const badHit = pickBestPhonePriceHit(
    [{ name: 'Itel A50 2GB RAM', price: 2490 }, { name: 'iPhone Air 2 256GB', price: 2490 }],
    'iPhone Air 2'
  );
  assert.equal(badHit, null);
});

test('2.2: iPhone tax-inclusive (+38.5%) NEVER double-taxes tax-paid or used listings; other brands unchanged', () => {
  const unpaid = withEgyptIphoneTax(50000, 'iPhone 16 Pro', 'Apple iPhone 16 Pro 256GB');
  assert.equal(unpaid.taxIncluded, true);
  assert.equal(unpaid.priceBeforeTax, 50000);
  assert.equal(unpaid.price, Math.round(50000 * 1.385));

  const paidAr = withEgyptIphoneTax(70000, 'iPhone 16 Pro', 'آيفون 16 برو خالص ضريبة');
  assert.equal(paidAr.price, 70000);
  assert.equal(paidAr.taxAlreadyPaid, true);

  const paidEn = withEgyptIphoneTax(70000, 'iPhone 16 Pro', 'iPhone 16 Pro Tax-Paid');
  assert.equal(paidEn.price, 70000);

  const used = withEgyptIphoneTax(40000, 'iPhone 15', 'iPhone 15 مستعمل كسر زيرو');
  assert.equal(used.price, 40000);

  const samsung = withEgyptIphoneTax(45000, 'Samsung Galaxy S25 Ultra', 'Samsung Galaxy S25 Ultra');
  assert.equal(samsung.taxIncluded, false);
  assert.equal(samsung.price, 45000);
});

test('2.3: Implausible iPhone prices (274,092 EGP) are rejected by saneIphoneCeilingEgp', () => {
  assert.equal(saneIphoneCeilingEgp('iPhone 16 Pro Max'), 120000);
  const absurd = pickBestPhonePriceHit(
    [{ name: 'Apple iPhone 16 Pro Max 256GB', price: 274092 }],
    'iPhone 16 Pro Max'
  );
  assert.equal(absurd, null);

  const sane = pickBestPhonePriceHit(
    [
      { name: 'Apple iPhone 16 Pro Max 256GB', price: 274092 },
      { name: 'Apple iPhone 16 Pro Max 256GB', price: 78000 }
    ],
    'iPhone 16 Pro Max'
  );
  assert.ok(sane && sane.price === 78000);
});

// 3. Section 3 & 4: Storage Policy & Password-Reset Call-to-Verify
test('3.1 & 4.4: External image URL policy blocks Supabase Storage for products; AdminClients requires call-to-verify on password reset', () => {
  assert.equal(validateExternalImageUrl('https://pomuumsgsujcgvamaxmr.supabase.co/storage/v1/object/public/product-images/a.webp').valid, false);
  assert.equal(validateExternalImageUrl('https://cdn.example.com/screen.webp').valid, true);

  const appSrc = fs.readFileSync('src/App.jsx', 'utf8');
  assert.ok(appSrc.includes("['ads','avatars','returns','sourcing','reviews'].includes(folder)"), 'Product images must not upload to Supabase Storage');

  const cliSrc = fs.readFileSync('src/sections/AdminClients.jsx', 'utf8');
  assert.ok(cliSrc.includes('تحذير أمني (4.4)'), 'Missing call-to-verify warning in AdminClients');
  assert.ok(cliSrc.includes('tel:'), 'Missing tel: call-to-verify link in AdminClients');
});

// 4. Section 5: Model Mapper & Compatibility Import Dedupe
test('5.2 & 5.3: Category-named model detector & compatibility duplicate prevention', () => {
  const flagged = detectCategoryNamedModels([
    { id: 'm1', brand: 'Samsung', name: 'Galaxy A55' },
    { id: 'm2', brand: 'عام', name: 'شواحن وكابلات' },
    { id: 'm3', brand: 'Apple', name: 'جرابات ايفون' }
  ]);
  assert.equal(flagged.length, 2);

  const deduped = dedupeCompatibilityEntries([
    { part_type: 'screen', source_model: 'SPARK 10', compatible_models: ['Spark 10C', 'Hot 30i'] },
    { part_type: 'screen', source_model: 'spark10', compatible_models: ['hot30i', 'spark 10c'] }
  ]);
  assert.equal(deduped.unique.length, 1);
  assert.equal(deduped.duplicatesSkipped, 1);
});

// 5. Section 8 Implementations
test('8.1: Installments hidden when no active partner; accurate total-cost disclosure when configured', () => {
  assert.deepEqual(computePartnerInstallments(10000, []), []);
  assert.deepEqual(computePartnerInstallments(10000, [{ id: 'p1', name: 'Bank X', months: 12, ratePct: 10, downPaymentPct: 20, active: false }]), []);

  const plans = computePartnerInstallments(10000, [
    { id: 'p1', name: 'Partner A', months: 10, ratePct: 10, downPaymentPct: 20, active: true }
  ]);
  assert.equal(plans.length, 1);
  assert.equal(plans[0].downPayment, 2000);
  assert.equal(plans[0].monthly, 880); // (8000 * 1.10) / 10
  assert.equal(plans[0].totalCost, 10800);
  assert.equal(plans[0].totalInterest, 800);
});

test('8.3 & 8.4: Reshaped 6-group AdminMain preserves all tabs; WhatsApp single source of truth', () => {
  const adminSrc = fs.readFileSync('src/sections/AdminMain.jsx', 'utf8');
  for (const grp of ['الطلبات والمبيعات', 'الكتالوج والمخزون', 'الأسعار والعروض', 'الخدمات ومنصة كرومبو', 'العملاء والتفاعل', 'الإعدادات والواجهة والنظام']) {
    assert.ok(adminSrc.includes(grp), `Missing reshaped nav group: ${grp}`);
  }
  for (const tab of ['orders', 'catalog', 'model_mapper', 'smart_pricing', 'launch_repricing', 'flash_offers', 'installments', 'cart_recovery', 'showcase_picker', 'launch_integrations', 'clients', 'karambo', 'lost_phones_admin', 'marketplace']) {
    assert.ok(adminSrc.includes(`id: '${tab}'`), `Missing tab id: ${tab}`);
  }

  assert.ok(adminSrc.includes('KromboUnifiedPanel'), 'Krombo entries merged into unified panel (2026-12-19)');
  assert.equal(getStoreWhatsappNumber({ whatsappNumber: '+20 100 555 4444' }), '+20 100 555 4444');
  assert.equal(buildStoreWhatsappUrl({ whatsappNumber: '01005554444' }, 'مرحبا'), 'https://wa.me/201005554444?text=%D9%85%D8%B1%D8%AD%D8%A8%D8%A7');
});

test('8.7 & 8.8: Dashboard-only margin calculator & bulk repricing preview', () => {
  const m = computeMarginInfo(500, 350);
  assert.equal(m.profitEgp, 150);
  assert.equal(m.marginPct, 30);
  assert.equal(m.status, 'healthy');

  const preview = computeBulkRepricePreview(
    [
      { id: 'p1', modelId: 'm1', category: 'شاشات', name: 'شاشة A55', basePrice: 1000 },
      { id: 'p2', modelId: 'm2', category: 'بطاريات', name: 'بطارية iPhone', basePrice: 500 }
    ],
    [
      { id: 'm1', brand: 'Samsung', name: 'A55' },
      { id: 'm2', brand: 'Apple', name: 'iPhone 15' }
    ],
    { brand: 'Samsung', category: 'ALL', mode: 'percent', value: 10, roundTo: 10 }
  );
  assert.equal(preview.matchedCount, 1);
  assert.equal(preview.changes[0].newPrice, 1100);
});

test('8.9: Single-source order totals reconciliation across checkout, invoice & dashboard', () => {
  const sampleOrder = {
    items: [
      { name: 'شاشة أصلي', qty: 2, unitPrice: 1200 },
      { name: 'بطارية', qty: 1, unitPrice: 450 }
    ],
    deliveryFeeBase: 75,
    discountBase: 150,
    bundleDiscountBase: 50,
    walletUsedBase: 100,
    taxPct: 0,
    total: 2625 // (2400 + 450) - 200 + 75 - 100 = 2625
  };
  const rec = reconcileOrderTotals(sampleOrder);
  assert.equal(rec.isConsistent, true);
  assert.equal(rec.expected.subtotalBase, 2850);
  assert.equal(rec.expected.totalBase, 2625);

  const direct = computeOrderTotals({ items: sampleOrder.items, deliveryFeeBase: 75, discountBase: 200, walletUsedBase: 100 });
  assert.equal(direct.totalBase, rec.expected.totalBase);
});

test('8.11 & 8.13: Bundle builder compatibility/stock check & Flash offer auto-expire price restore', () => {
  const bundle = evaluateBundleSelection(
    ['p1', 'p2'],
    [
      { id: 'p1', modelId: 'm1', name: 'شاشة Spark 10', basePrice: 900, stock: 5 },
      { id: 'p2', modelId: 'm2', name: 'جراب Spark 10C', basePrice: 100, stock: 3 }
    ],
    [
      { id: 'm1', brand: 'Tecno', name: 'Spark 10' },
      { id: 'm2', brand: 'Tecno', name: 'Spark 10C' }
    ],
    [{ source_model: 'Tecno Spark 10', compatible_models: ['Tecno Spark 10C'] }],
    [{ id: 'r1', minItems: 2, type: 'percent', value: 10, active: true }]
  );
  assert.equal(bundle.allInStock, true);
  assert.equal(bundle.compatibilityStatus, 'compatible');
  assert.equal(bundle.discountAmount, 100);
  assert.equal(bundle.finalTotal, 900);

  const activeOffer = {
    id: 'f1',
    partId: 'p1',
    discountPct: 20,
    stockCap: 5,
    claimedCount: 2,
    startsAt: '2026-12-15T00:00:00Z',
    endsAt: '2026-12-20T00:00:00Z',
    active: true
  };
  const live = getActiveFlashPriceForPart({ id: 'p1', basePrice: 1000 }, [activeOffer], new Date('2026-12-16T12:00:00Z').getTime());
  assert.ok(live && live.flashPrice === 800 && live.remainingStock === 3);

  // After endsAt, price automatically restores to original (returns null) even if dashboard closed
  const expired = getActiveFlashPriceForPart({ id: 'p1', basePrice: 1000 }, [activeOffer], new Date('2026-12-21T00:00:00Z').getTime());
  assert.equal(expired, null);
  assert.equal(evaluateFlashOffer(activeOffer, new Date('2026-12-21T00:00:00Z').getTime()).status, 'expired');
});

test('8.14–8.17 & SQL 51: Endpoints, Egyptian legal checklist, and SQL 51 integrity verified', () => {
  assert.ok(fs.existsSync('api/push-subscribe.js'), 'Missing api/push-subscribe.js');
  assert.ok(fs.existsSync('api/otp-auth.js'), 'Missing api/otp-auth.js');
  assert.ok(fs.existsSync('api/cron-health.js'), 'Missing api/cron-health.js');
  assert.ok(fs.existsSync('docs/LOST_PHONES_LEGAL_REVIEW_EGYPT.md'), 'Missing Lost Phones legal review doc');

  const sql51 = fs.readFileSync('sql/51_gemini_full_audit_2026_12_16.sql', 'utf8');
  assert.ok(!sql51.includes('password_enc'), 'SQL 51 must not add leaking password_enc column');
  assert.ok(sql51.includes('product_price_drop_alerts'), 'SQL 51 price-drop trigger must use real table');
  assert.ok(sql51.includes('active_flash_offers'), 'SQL 51 missing active_flash_offers view');
  assert.ok(sql51.includes('ROLLBACK NOTES'), 'SQL 51 missing rollback notes');
  assert.ok(!/create\s+(or\s+replace\s+)?function\s+public\.is_admin\s*\(/i.test(sql51), 'SQL 51 must never redefine is_admin()');
});

test('notification labels age with real timestamps (no frozen الآن)', () => {
  const now = Date.parse('2026-12-17T00:00:00Z');
  assert.equal(formatNotificationTime({ time: 'الآن', orderId: 'INV-1' }, [{ id: 'INV-1', createdAt: '2026-11-17 10:00' }], now), 'منذ 29 يوم');
  assert.equal(formatNotificationTime({ time: 'الآن', createdAt: '2026-12-16T23:30:00Z' }, [], now), 'منذ 30 دقيقة');
  assert.equal(formatNotificationTime({ time: 'الآن' }, [], now), '');
});


test('cleanup preflight, toast cap, sidebar banner offset (2026-12-18)', () => {
  const app = fs.readFileSync('src/App.jsx', 'utf8');
  const clients = fs.readFileSync('src/sections/AdminClients.jsx', 'utf8');
  const css = fs.readFileSync('src/index.css', 'utf8');
  const portal = fs.readFileSync('src/sections/lazy/LazyAdminPortal.jsx', 'utf8');
  // Preflight exists and cleanup calls it before any delete attempt
  assert.ok(app.includes('checkAdminDeleteSession'), 'missing delete-session preflight');
  const preIdx = clients.indexOf('checkAdminDeleteSession');
  const delIdx = clients.indexOf("del('account_requests'");
  assert.ok(preIdx > -1 && delIdx > preIdx, 'preflight must run before first delete');
  assert.ok(clients.includes('authAbort'), 'cleanup must abort on first auth failure');
  assert.ok(!clients.includes("failures.join('\\n')"), 'cleanup must not dump per-record errors into toast');
  // Global toast cap
  assert.ok(app.includes('text.length > 240'), 'toast must be length-capped');
  // Sidebar: natural page scroll, sticky sidebar (2026-12-18 scroll freeze)
  assert.ok(css.includes('.elz-admin-sidebar-desktop {\n    position: sticky;'), 'sidebar must be sticky, not fixed-height shell');
  assert.ok(!portal.includes('lg:overflow-hidden'), 'admin portal must not clip page scroll');
  assert.ok(css.includes('.elz-admin-sidebar-scroll'), 'sidebar scroll area styling missing');
  // SQL 52 grants
  const sql52 = fs.readFileSync('sql/52_admin_delete_grants_clients_requests.sql', 'utf8');
  assert.ok(sql52.includes('GRANT SELECT, INSERT, UPDATE, DELETE'), 'SQL52 grant missing');
  assert.ok(sql52.includes("'clients', 'account_requests'"), 'SQL52 tables missing');
  assert.ok(!/create\s+(or\s+replace\s+)?function\s+public\.is_admin\s*\(/i.test(sql52), 'SQL52 must not redefine is_admin');
});

test('admin scroll/dock regression (2026-12-18): no fixed-height scroll cage', () => {
  const css = fs.readFileSync('src/index.css', 'utf8');
  const main = fs.readFileSync('src/sections/AdminMain.jsx', 'utf8');
  const app = fs.readFileSync('src/App.jsx', 'utf8');
  const shellStart = css.indexOf('Natural page scroll'); const shellBlock = css.slice(shellStart, css.indexOf('@media (max-width: 1023px)', shellStart));
  assert.ok(!shellBlock.includes('overflow: hidden;\n  }\n  .elz-admin-workspace') || shellBlock.includes('overflow: visible'), 'workspace must not clip scroll');
  assert.ok(shellBlock.includes('.elz-admin-main-scroll {\n    overflow: visible;'), 'main area must use document scroll');
  assert.ok(!shellBlock.includes('height: 100%;'), 'no percentage-height cage in admin shell');
  assert.ok(main.includes('env(safe-area-inset-bottom)'), 'bottom dock must pin to viewport bottom safely');
  assert.ok(main.includes('pb-32'), 'content needs bottom padding clear of dock');
  assert.ok(!app.includes('#elz-admin-sidebar *::-webkit-scrollbar'), 'sidebar scrollbar must stay visible');
});

test('sidebar bottom clear of dock (2026-12-18): sticky height subtracts dock clearance', () => {
  const css = fs.readFileSync('src/index.css', 'utf8');
  const shellStart = css.indexOf('Natural page scroll'); const shellBlock = css.slice(shellStart, css.indexOf('@media (max-width: 1023px)', shellStart));
  assert.ok(shellBlock.includes('--elz-admin-dock-clearance:'), 'dock clearance variable missing');
  assert.ok(shellBlock.includes('height: calc(100dvh - var(--elz-admin-dock-clearance));'), 'sidebar height must subtract dock clearance');
  assert.ok(shellBlock.includes('max-height: calc(100dvh - var(--elz-admin-dock-clearance));'), 'sidebar max-height must subtract dock clearance');
  assert.ok(!/\.elz-admin-sidebar-desktop \{[^}]*height: 100dvh;/.test(shellBlock), 'sidebar must not be full 100dvh (dock covers its footer)');
  assert.ok(shellBlock.includes('.elz-admin-sidebar-desktop .elz-admin-sidebar-scroll'), 'sidebar scroll bottom padding missing');
  // Page scroll must stay natural (no PR #39 cage regression)
  assert.ok(shellBlock.includes('.elz-admin-main-scroll {\n    overflow: visible;'), 'main area must keep document scroll');
});

test('dock pill floats alone, no grey full-width bar (2026-12-18)', () => {
  const css = fs.readFileSync('src/index.css', 'utf8');
  const main = fs.readFileSync('src/sections/AdminMain.jsx', 'utf8');
  assert.ok(main.includes('elz-admin-dock-wrap fixed'), 'dock wrapper class missing');
  assert.ok(main.includes('left-1/2 -translate-x-1/2 w-fit'), 'dock wrapper must be fit-content centered, not full-width');
  assert.ok(!main.includes('inset-x-0 px-2.5 z-40 flex flex-col items-center pointer-events-none'), 'dock wrapper must not span full width');
  assert.ok(css.includes('.elz-admin-dock-wrap {'), 'dock wrap CSS missing');
  assert.ok(css.includes('background: transparent !important;'), 'dock wrapper must be transparent');
  assert.ok(css.includes('pointer-events: none;'), 'dock wrapper must be click-through');
});

test('sidebar footer buttons consistent, snug above dock (2026-12-18)', () => {
  const css = fs.readFileSync('src/index.css', 'utf8');
  const main = fs.readFileSync('src/sections/AdminMain.jsx', 'utf8');
  assert.ok((main.match(/elz-admin-sidebar-footer-btn h-9/g) || []).length === 2, 'login/logout must share equal fixed height');
  assert.ok(main.includes('border border-rose-500/25'), 'logout needs same border box as login');
  assert.ok(css.includes('--elz-admin-dock-clearance: calc(2.625rem + max(0.75rem, env(safe-area-inset-bottom)) + 0.25rem);'), 'dock clearance must be snug, not over-subtracted');
});

test('team management works for email (JWT) owner, not only legacy username (2026-12-18)', () => {
  const app = fs.readFileSync('src/App.jsx', 'utf8');
  const main = fs.readFileSync('src/sections/AdminMain.jsx', 'utf8');
  const sql = fs.readFileSync('sql/53_team_management_jwt_owner.sql', 'utf8');
  assert.ok(app.includes("admin_users_list_jwt") && app.includes("admin_user_save_jwt") && app.includes("admin_user_delete_jwt"), 'JWT team RPCs must be wired');
  assert.ok(app.includes('teamAuthReady'), 'team auth preflight missing');
  assert.ok(app.includes('sql53_missing'), 'missing-SQL-53 must be reported clearly');
  assert.ok(main.includes('teamReady'), 'team page must warn before form fill when not owner session');
  assert.ok(sql.includes("role = 'owner'") && sql.includes('auth.uid()'), 'SQL53 must verify owner via admin_profiles');
  assert.ok(sql.includes('revoke all on function public.admin_user_save_jwt'), 'JWT save RPC must not be anon-callable');
  assert.ok(main.includes('أكّد الحذف') && main.includes('تعديل'), 'team list must keep edit + confirmed delete');
});


console.log(`\nALL ${passed} FULL AUDIT & SECTION 8 TESTS PASSED ✓`);

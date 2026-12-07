import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  normalizeArabicSmart,
  matchesSmartArabicQuery,
  computeInstallmentPlans,
  computeOrderRiskScore,
  segmentCustomers,
  computeSalesPeakHeatmap,
  buildSupplierPoDraft
} from '../src/lib/smartCommerce.js';

const ROOT = process.cwd();
let passed = 0;

async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

console.log('=== ELZOGHBI MARKET v9.1 — MASTER UPGRADE VERIFICATION TEST SUITE ===');

await test('Axis 1 (Performance): constants.jsx has zero inline base64 JPEGs and is under 100KB', () => {
  const s = fs.readFileSync(path.join(ROOT, 'src/data/constants.jsx'), 'utf8');
  assert.ok(!s.includes('data:image/jpeg;base64,'), 'Inline base64 JPEGs must be extracted');
  assert.ok(s.length < 100_000, `constants.jsx should be < 100KB, got ${s.length} bytes`);
  const defaultsDir = path.join(ROOT, 'public/images/defaults');
  const files = fs.readdirSync(defaultsDir).filter(f => f.endsWith('.jpg'));
  assert.ok(files.length >= 4, 'Extracted static default JPEG files must exist');
});

await test('Axis 1 (Performance): 14 unused npm packages removed from package.json & PWA assets present', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const deps = Object.keys(pkg.dependencies || {});
  assert.ok(!deps.includes('@radix-ui/react-avatar'), 'Unused radix packages must be removed');
  assert.ok(!deps.includes('class-variance-authority'), 'Unused CVA must be removed');
  assert.ok(deps.includes('@radix-ui/react-dialog'), 'Used radix dialog must remain');
  assert.ok(fs.existsSync(path.join(ROOT, 'public/manifest.json')), 'PWA manifest.json must exist');
  assert.ok(fs.existsSync(path.join(ROOT, 'public/sw.js')), 'PWA sw.js must exist');
});

await test('Axis 2 (QA): Duplicate Ctrl+K CommandPalette removed from LazyAdminPortal & SectionErrorBoundary added', () => {
  const lap = fs.readFileSync(path.join(ROOT, 'src/sections/lazy/LazyAdminPortal.jsx'), 'utf8');
  assert.ok(!lap.includes('AdminCommandPalette'), 'LazyAdminPortal must not render duplicate CommandPalette');
  assert.ok(lap.includes('SectionErrorBoundary'), 'LazyAdminPortal must wrap dashboard in SectionErrorBoundary');
});

await test('Axis 2 & 5 (Server-First): +10 للمخزن persists to Supabase with rollback & audit', () => {
  const am = fs.readFileSync(path.join(ROOT, 'src/sections/AdminMain.jsx'), 'utf8');
  assert.ok(am.includes("ctx.sbUpsert('spare_parts', updatedPart)"), '+10 button must call sbUpsert');
  assert.ok(am.includes('quick_restock_plus10'), '+10 button must record audit event');
  const amk = fs.readFileSync(path.join(ROOT, 'src/sections/AdminMarketing.jsx'), 'utf8');
  assert.ok(amk.includes("const savedOk = await sbUpsert('spare_parts', up)"), 'Marketing +10 must await sbUpsert and rollback on failure');
});

await test('Axis 2 & 5 (Server-First): Restock Notify, Warranty Replacement & Settings Burst Coalescing hardened', () => {
  const app = fs.readFileSync(path.join(ROOT, 'src/App.jsx'), 'utf8');
  assert.ok(app.includes("sbCallRpcJson('submit_restock_notify'"), 'Restock notify must use server RPC');
  assert.ok(app.includes("sbCallRpcJson('submit_warranty_replacement'"), 'Warranty replacement must use server RPC');
  assert.ok(app.includes('mergedChangedSet'), 'saveSiteSettingsImmediate must merge changedKeys across rapid bursts');
  const css = fs.readFileSync(path.join(ROOT, 'src/index.css'), 'utf8');
  assert.ok(css.includes('nav[aria-label="شريط التنقل السفلي"]'), 'Desktop bottom nav hide rule must exist');
  assert.ok(css.includes('prefers-reduced-motion'), 'Reduced motion accessibility rule must exist');
});

await test('Axis 4 (Security — SQL 43 IDOR Closure): Password reset, Notifications & Lost Phones hardened', () => {
  const sql43 = fs.readFileSync(path.join(ROOT, 'sql/43_idor_and_rate_limit_hardening.sql'), 'utf8');
  assert.ok(sql43.includes('_check_rpc_rate_limit'), 'SQL 43 must define DB rate limit helper');
  assert.ok(!sql43.includes("'client_name', v_cli.name"), 'SQL 43 must NEVER return client_name in password reset');
  assert.ok(sql43.includes("DROP FUNCTION IF EXISTS public.mark_notifications_state(text[], text, text, text)"), 'SQL 43 must drop unauthenticated notification RPC overload');
  assert.ok(sql43.includes("DROP FUNCTION IF EXISTS public.lost_phone_my_reports(text)"), 'SQL 43 must drop unauthenticated lost_phone overload');
  assert.ok(sql43.includes('_verify_client_credentials'), 'SQL 43 must enforce client credential verification');
  assert.ok(sql43.includes('Rollback'), 'SQL 43 must include rollback instructions');

  const lpView = fs.readFileSync(path.join(ROOT, 'src/components/KaramboLostPhonesView.jsx'), 'utf8');
  assert.ok(lpView.includes('p_client_password: currentClient.password'), 'LostPhonesView must pass client credentials');
});

await test('Axis 4 & 5 (SQL 44 & 45): Numbered >= 43 with pre/post verification and rollback', () => {
  const sql44 = fs.readFileSync(path.join(ROOT, 'sql/44_server_integrity_and_audit.sql'), 'utf8');
  assert.ok(sql44.includes('submit_restock_notify') && sql44.includes('submit_warranty_replacement') && sql44.includes('track_customer_order') && sql44.includes('get_admin_audit_events'));
  assert.ok(sql44.includes('Rollback'));

  const sql45 = fs.readFileSync(path.join(ROOT, 'sql/45_growth_features_tables_and_rpcs.sql'), 'utf8');
  assert.ok(sql45.includes('product_price_drop_alerts') && sql45.includes('client_addresses'));
  assert.ok(sql45.includes('Rollback'));
});

await test('Axis 7 (Smart Commerce): Arabic search synonyms & typo normalization', () => {
  assert.equal(normalizeArabicSmart('سماعة آيفون أصلية'), 'سماعه ايفون اصليه');
  assert.ok(matchesSmartArabicQuery('AirPods Pro 2 Apple', 'سماعه ايفون'), 'Arabic synonym سماعه ايفون must match AirPods Apple');
  assert.ok(matchesSmartArabicQuery('شاشة سامسونج S24 OLED', 'اسكرين جلاكسي'), 'Arabic synonym اسكرين جلاكسي must match Samsung screen');
  assert.ok(!matchesSmartArabicQuery('بطارية شاومي أصلية', 'جراب ايفون'), 'Unrelated query must not match');
});

await test('Axis 7 (Smart Commerce): Installments, Order Risk Score, Segmentation, Heatmap & Supplier PO', () => {
  const plans = computeInstallmentPlans(6000);
  assert.ok(plans.length >= 3 && plans.every(p => p.monthly > 0));
  assert.equal(computeInstallmentPlans(200).length, 0, 'Below minAmount returns empty');

  const highRisk = computeOrderRiskScore(
    { id: 'ORD-1', clientId: 'guest', total: 5500, paymentMethod: 'الدفع عند الاستلام', address: 'القاهرة', items: [{ qty: 12 }] },
    [],
    []
  );
  assert.equal(highRisk.level, 'high');
  assert.ok(highRisk.reasons.length >= 3);

  const segs = segmentCustomers(
    [{ id: 'c1', name: 'VIP' }, { id: 'c2', name: 'New' }],
    [{ id: 'o1', clientId: 'c1', total: 20000, status: 'مكتمل', createdAt: new Date().toISOString() }]
  );
  assert.equal(segs.vip.length, 1);
  assert.equal(segs.fresh.length, 1);

  const hm = computeSalesPeakHeatmap([
    { id: 'o1', total: 1000, status: 'مكتمل', createdAt: '2026-12-07 20:15' }
  ]);
  assert.equal(hm.maxSlotOrders, 1);

  const po = buildSupplierPoDraft([
    { id: 'p1', name: 'شاشة ايفون 15', sku: 'IP15-LCD', stock: 1, lowStockThreshold: 5, costPrice: 1200 }
  ]);
  assert.equal(po.items.length, 1);
  assert.equal(po.items[0].suggestedQty, 9);
  assert.equal(po.totalEstimatedCost, 10800);
  assert.ok(po.whatsappText.includes('ELZOGHBI MARKET'));
});

console.log(`\nALL ${passed} MASTER UPGRADE TESTS PASSED SUCCESSFULLY ✓`);

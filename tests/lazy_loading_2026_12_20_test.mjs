// Regression: Ala 2026-12-20 — «كل صفحة تتحمل لما تتفتح مش الموقع كله مرة واحدة».
// Home must ship only the shell (header/nav/home/footer + core/vendors);
// catalog/cart, modals, product modals, sourcing, growth widgets, admin,
// karambo, marketplace, checkout and account download on first open.
// Root cause fixed here: unassigned modules shared by the entry and a lazy
// chunk (GrowthWidgets, StorefrontFeaturesSuite, StorefrontLaunchWidgets)
// plus kromboPlatform assigned to chunk-karambo made index.html preload
// admin/karambo/marketplace/checkout chunks on the home page.
import assert from 'node:assert';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const app = read('../src/App.jsx');
const vite = read('../vite.config.js');

// 1) App.jsx must not eagerly import the split sections.
for (const eager of [
  "from './sections/Modals.jsx'",
  "from './sections/ProductModals.jsx'",
  "from './sections/Sourcing.jsx'",
  "from './sections/StoreCatalog.jsx'",
  "from './components/GrowthWidgets.jsx'",
  "from './components/StorefrontFeaturesSuite.jsx'",
  "from './lib/adminControlCenter.js'",
]) {
  assert.ok(!app.includes(eager), `App.jsx must not eagerly import ${eager}`);
}
// Storefront import is home-shell only (no catalog/cart/filter renders).
const storefrontImport = app.match(/import \{[^}]*\} from '\.\/sections\/Storefront\.jsx';/)?.[0] || '';
for (const fn of ['renderStorefront', 'renderCartDrawer', 'renderFilterSheet', 'renderVipRouteView']) {
  assert.ok(!storefrontImport.includes(fn), `home shell import must not include ${fn}`);
}
assert.ok(storefrontImport.includes('renderHomeView'), 'home view stays eager');
assert.ok(storefrontImport.includes('renderClientHeader'), 'header stays eager');

// 2) Lazy wrappers exist and App gates mounts on open state / active tab.
for (const w of ['LazyStoreCatalog', 'LazyModals', 'LazyProductModals', 'LazySourcing', 'LazyHomeShelves']) {
  assert.ok(existsSync(new URL(`../src/sections/lazy/${w}.jsx`, import.meta.url)), `${w} wrapper exists`);
}
for (const gate of [
  'cartDrawerOpen && renderCartDrawer()',
  'loginModalOpen && renderLoginModal()',
  'selectedDetailItem && renderProductOrAdDetailModal()',
  'sourcingFormOpen && renderSourcingFormModal()',
  'orderTrackingOpen && (',
  "lazy(() => import('./sections/lazy/LazyStoreCatalog.jsx'))",
  "lazy(() => import('./sections/lazy/LazyModals.jsx'))",
  "lazy(() => import('./sections/lazy/LazyProductModals.jsx'))",
  "lazy(() => import('./sections/lazy/LazySourcing.jsx'))",
]) {
  assert.ok(app.includes(gate), `App.jsx gate/lazy missing: ${gate}`);
}
// Ambient home triggers stay eager so spin/social-proof work from first paint.
assert.ok(app.includes("from './sections/ModalsAmbient.jsx'"), 'ambient triggers eager');
assert.ok(app.includes("from './lib/wishlistSharedCart.js'"), 'wishlist/shared-cart helpers eager, suite lazy');

// 3) manualChunks assigns every lazy section + shared lazy module explicitly.
for (const chunk of ['chunk-catalog', 'chunk-modals', 'chunk-product-modals', 'chunk-sourcing', 'chunk-growth', 'chunk-features', 'chunk-admin-control', 'chunk-lazy-shared']) {
  assert.ok(vite.includes(`'${chunk}'`), `manualChunks assigns ${chunk}`);
}

// 4) Real build: home preloads only shell chunks; lazy markers absent from
//    initial chunks and present in their own lazy chunk.
const outDir = path.join(tmpdir(), 'elz-lazy-test-dist');
execSync(`npx vite build --outDir ${outDir} --emptyOutDir`, { stdio: 'pipe' });
const html = readFileSync(path.join(outDir, 'index.html'), 'utf8');
const preloaded = [...html.matchAll(/assets\/([A-Za-z0-9_-]+)-[A-Za-z0-9_-]+\.js/g)].map((m) => m[1]);
for (const lazyChunk of ['chunk-admin-main', 'chunk-admin-ops', 'chunk-admin-cms', 'chunk-admin-ai', 'chunk-admin-catalog', 'chunk-karambo', 'chunk-marketplace', 'chunk-checkout', 'chunk-account', 'chunk-catalog', 'chunk-modals', 'chunk-product-modals', 'chunk-sourcing', 'chunk-growth', 'chunk-features']) {
  assert.ok(!preloaded.includes(lazyChunk), `home must not preload ${lazyChunk} (preloaded: ${preloaded.join(', ')})`);
}
const assetsDir = path.join(outDir, 'assets');
const files = readdirSync(assetsDir).filter((f) => f.endsWith('.js'));
const initialFiles = files.filter((f) => preloaded.some((p) => f.startsWith(p + '-')));
const initialJs = initialFiles.map((f) => readFileSync(path.join(assetsDir, f), 'utf8')).join('\n');
const markers = [
  ['فريق العمل والصلاحيات', 'chunk-admin-main'],
  ['إدارة الماركات', 'chunk-product-modals'],
  ['تتبع طلبك', 'chunk-growth'],
  ['أقوى العروض والخصومات الحصرية', 'chunk-catalog'],
  ['أكّد عشان تكمّل، الإجراء ده نهائي', 'chunk-modals'],
  ['مفيش رسائل لسه', 'chunk-sourcing'],
];
for (const [marker, chunk] of markers) {
  assert.ok(!initialJs.includes(marker), `initial chunks must not contain lazy marker «${marker}»`);
  const owner = files.find((f) => f.startsWith(chunk + '-'));
  assert.ok(owner, `${chunk} chunk exists`);
  assert.ok(readFileSync(path.join(assetsDir, owner), 'utf8').includes(marker), `${chunk} contains its marker «${marker}»`);
}

console.log('lazy loading tests passed');

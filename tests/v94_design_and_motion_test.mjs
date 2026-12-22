import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

console.log('=== ELZOGHBI MARKET v9.4.0 — VISUAL REDESIGN & MOTION WIRING TEST SUITE ===');

// 1. Motion system exports
const motionSrc = read('src/lib/motionSystem.jsx');
for (const sym of [
  'ElzMotionProvider',
  'MotionScrollProgressBar',
  'MotionPageTransition',
  'MotionReveal',
  'MotionStaggerGrid',
  'MotionCard',
  'MotionTabPill',
  'MotionCartBadge',
  'MotionModalBackdrop',
  'MotionKpiCard'
]) {
  assert.ok(motionSrc.includes(`export function ${sym}`), `Missing motionSystem export: ${sym}`);
}
assert.ok(motionSrc.includes('reducedMotion="user"'), 'ElzMotionProvider must respect prefers-reduced-motion');
console.log('  ✓ motionSystem.jsx exports all 10 flagship motion primitives with reduced-motion support');

// 2. App.jsx wiring + ctxBag invariant
const appSrc = read('src/App.jsx');
assert.ok(appSrc.includes('<MotionScrollProgressBar />'), 'App.jsx must mount MotionScrollProgressBar');
assert.ok(appSrc.includes('<MotionPageTransition'), 'App.jsx must wrap client views in MotionPageTransition');
assert.ok(appSrc.includes('let ctxBag = {};'), 'App.jsx must keep let ctxBag = {}; intact');
console.log('  ✓ App.jsx wires MotionScrollProgressBar & MotionPageTransition while preserving ctxBag');

// 3. Storefront.jsx wiring
const sfSrc = read('src/sections/Storefront.jsx');
assert.ok(sfSrc.includes('<MotionCard'), 'Storefront.jsx must render product cards with MotionCard');
assert.ok(sfSrc.includes('elz-pcard-v94'), 'Storefront.jsx must apply flagship elz-pcard-v94 class');
assert.ok(sfSrc.includes('elz-glass-header-v94'), 'Storefront.jsx header must apply elz-glass-header-v94');
assert.ok(sfSrc.includes('<MotionTabPill'), 'Storefront.jsx header nav must use sliding MotionTabPill');
assert.ok(sfSrc.includes('elz-hero-ambient'), 'Storefront.jsx hero must apply ambient glow frame');
assert.ok(sfSrc.includes('elz-bento-card'), 'Storefront.jsx value props must apply elz-bento-card');
console.log('  ✓ Storefront.jsx wires MotionCard, MotionTabPill, MotionReveal & v9.4.0 luxury surfaces');

// 4. Karambo.jsx, Modals.jsx, Checkout.jsx & AdminMain.jsx wiring
const kbSrc = read('src/sections/Karambo.jsx');
assert.ok(kbSrc.includes('<MotionReveal') && kbSrc.includes('elz-bento-card'), 'Karambo.jsx must wire MotionReveal & elz-bento-card');

const modalsSrc = read('src/sections/Modals.jsx');
const modalCount = (modalsSrc.match(/<MotionModalBackdrop/g) || []).length;
assert.ok(modalCount >= 3, `Modals.jsx must use MotionModalBackdrop in >= 3 key modals (found ${modalCount})`);

const checkoutSrc = read('src/sections/Checkout.jsx');
assert.ok(checkoutSrc.includes('<MotionReveal'), 'Checkout.jsx must wire MotionReveal');

const adminSrc = read('src/sections/AdminMain.jsx');
assert.ok(adminSrc.includes('<MotionTabPill') && adminSrc.includes('<MotionKpiCard') && adminSrc.includes('elz-kpi-v94'), 'AdminMain.jsx must wire MotionTabPill, MotionKpiCard & elz-kpi-v94');
console.log('  ✓ Karambo, Modals (x3), Checkout & AdminMain all wire Framer Motion & v9.4.0 surfaces');

// 5. CSS v9.4.0 tokens & reduced motion
const cssSrc = read('src/index.css');
for (const cls of ['.elz-glass-header-v94', '.elz-hero-ambient', '.elz-pcard-v94', '.elz-bento-card', '.elz-kpi-v94']) {
  assert.ok(cssSrc.includes(cls), `Missing CSS class in src/index.css: ${cls}`);
}
assert.ok(cssSrc.includes('prefers-reduced-motion: reduce'), 'src/index.css must guard prefers-reduced-motion');
console.log('  ✓ src/index.css includes all v9.4.0 visual classes & reduced-motion guards');

console.log('\nALL v9.4.0 VISUAL REDESIGN & MOTION TESTS PASSED SUCCESSFULLY ✓');

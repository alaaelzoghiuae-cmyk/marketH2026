import assert from 'node:assert';
import fs from 'node:fs';
import { isSellHash, sellDetailHash, sellListHash, sellRouteDecision } from '../src/lib/marketplaceRoute.js';

// Ala 2026-12-19: listing visible, clicking it exited the marketplace;
// re-entering / refresh / opening details repeated the loop.

// Admin preview: detail navigation must keep ?preview=1, and even a hash
// without it must stay in the preview session instead of kicking home.
assert.equal(sellDetailHash(8, '#/sell?preview=1'), '#/sell/8?preview=1');
assert.equal(sellListHash('#/sell/8?preview=1'), '#/sell?preview=1');
assert.equal(sellDetailHash(8, '#/sell'), '#/sell/8');
assert.equal(sellListHash('#/sell/8'), '#/sell');
assert.equal(sellRouteDecision({ hash: '#/sell/8', enableMarketplace: false, adminAuthenticated: true, sellAdminPreview: true, settingsSettled: true }), 'sell', 'preview session survives detail hash without preview param');
assert.equal(sellRouteDecision({ hash: '#/sell/8?preview=1', enableMarketplace: false, adminAuthenticated: true, sellAdminPreview: false, settingsSettled: true }), 'sell');

// Fresh visitor deep link before settings load: wait, never kick home.
assert.equal(sellRouteDecision({ hash: '#/sell/8', enableMarketplace: undefined, adminAuthenticated: false, sellAdminPreview: false, settingsSettled: false }), 'wait');
assert.equal(sellRouteDecision({ hash: '#/sell', enableMarketplace: false, adminAuthenticated: false, sellAdminPreview: false, settingsSettled: false }), 'wait', 'stale persisted false must not kick before server settings settle');

// Public marketplace: detail opens for everyone, no session needed.
assert.equal(sellRouteDecision({ hash: '#/sell/8', enableMarketplace: true, adminAuthenticated: false, sellAdminPreview: false, settingsSettled: true }), 'sell');
assert.equal(sellRouteDecision({ hash: '#/sell/8', enableMarketplace: true, adminAuthenticated: false, sellAdminPreview: false, settingsSettled: false }), 'sell');

// Genuinely hidden + settled + no preview: home (PR #33 behaviour kept).
assert.equal(sellRouteDecision({ hash: '#/sell/8', enableMarketplace: false, adminAuthenticated: false, sellAdminPreview: false, settingsSettled: true }), 'home');
assert.equal(sellRouteDecision({ hash: '#/sell/8?preview=1', enableMarketplace: false, adminAuthenticated: false, sellAdminPreview: false, settingsSettled: true }), 'home', 'preview param alone does not grant non-admin access');
assert.equal(sellRouteDecision({ hash: '#/', enableMarketplace: true, adminAuthenticated: false, sellAdminPreview: false, settingsSettled: true }), 'ignore');
assert.ok(isSellHash('#/sell/8') && !isSellHash('#/store'));

// Wiring: App initialises sell tab/preview from hash and uses the guard;
// Marketplace preserves preview across open/back.
const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
const mp = fs.readFileSync(new URL('../src/sections/Marketplace.jsx', import.meta.url), 'utf8');
assert.ok(app.includes("isSellHash(window.location.hash) ? 'sell' : 'home'"), 'deep link starts on sell tab');
assert.ok(app.includes('sellRouteDecision({'), 'guard uses shared decision');
assert.ok(app.includes('setSellSettingsSettled(true)'), 'settings settle flag wired');
assert.ok(mp.includes('sellDetailHash(l.public_id, window.location.hash)'), 'detail open preserves preview');
assert.ok(mp.includes('sellListHash(window.location.hash)'), 'back preserves preview');

console.log('marketplace_detail_loop_2026_12_19_test: OK');

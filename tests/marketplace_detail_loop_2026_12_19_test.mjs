import assert from 'node:assert';
import fs from 'node:fs';
import { backSentinelDecision, isHashRoutedTabHash, isSellHash, sellDetailHash, sellListHash, sellRouteDecision } from '../src/lib/marketplaceRoute.js';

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
assert.ok(app.includes('navSnapshotFromHash(window.location.hash).tab'), 'deep link starts on hash tab (sell included)');
assert.ok(app.includes('sellRouteDecision({'), 'guard uses shared decision');
assert.ok(app.includes('setSellSettingsSettled(true)'), 'settings settle flag wired');
assert.ok(mp.includes('sellDetailHash(l.public_id, window.location.hash)'), 'detail open preserves preview');
assert.ok(mp.includes('sellListHash(window.location.hash)'), 'back preserves preview');


// Ala again after PR #50: list rendered, «عرض التفاصيل» still exited.
// Root cause: site_settings was in the 24h local table cache, so a stale
// enableMarketplace=false copy could settle the guard and kick on the
// detail hashchange. Fixes: settings never cached, guard settles only on a
// real server settings row, and an already-open marketplace session never
// exits on a detail click.
assert.equal(sellRouteDecision({ hash: '#/sell/8', enableMarketplace: false, adminAuthenticated: false, sellAdminPreview: false, settingsSettled: true, sellSessionOpen: true }), 'sell', 'open session detail click never exits on stale false');
assert.equal(sellRouteDecision({ hash: '#/sell/8', enableMarketplace: false, adminAuthenticated: true, sellAdminPreview: false, settingsSettled: true, sellSessionOpen: true }), 'sell', 'admin/customer open session stays');
assert.ok(!app.includes("'auto_templates', 'site_settings'"), 'site_settings removed from 24h static cache');
assert.ok(app.includes('only a real server settings row settles the sell guard'), 'settled only on server settings row');
assert.ok(app.includes('sellSessionOpen'), 'session-open guard wired');
assert.ok(mp.includes('Number(x.public_id) === detailId'), 'detail id compare type-safe');


// Ala third report, after PR #51, with screen recording: list renders,
// «عرض التفاصيل» instantly kicked home; re-entering flashed then home.
// Proven by instrumented local run (headless Chromium, fixture server):
// fragment navigation #/sell -> #/sell/8 fires popstate in Chrome, and the
// back-button sentinel treated ANY popstate as Back, running its fallback
// action setClientTab('home') because tab 'sell' is not home/store. The
// route guard never even ran. Fix: sentinel ignores popstates landing on
// hash-routed tabs; Back to the home hash syncs the tab once.
assert.equal(backSentinelDecision({ hash: '#/sell/8', sentinelArmed: true }), 'ignore', 'detail fragment nav is not Back');
assert.equal(backSentinelDecision({ hash: '#/sell', sentinelArmed: true }), 'ignore', 'back to list stays in marketplace');
assert.equal(backSentinelDecision({ hash: '#/sell/8?preview=1', sentinelArmed: true }), 'ignore');
assert.equal(backSentinelDecision({ hash: '#/karambo?page=guide', sentinelArmed: true }), 'ignore');
assert.equal(backSentinelDecision({ hash: '#/compatibility', sentinelArmed: true }), 'ignore');
assert.equal(backSentinelDecision({ hash: '#/', sentinelArmed: false }), 'sync-home', 'back past list syncs tab home');
assert.equal(backSentinelDecision({ hash: '', sentinelArmed: false }), 'sync-home');
assert.equal(backSentinelDecision({ hash: '#/store', sentinelArmed: true }), 'action', 'genuine Back still runs back action');
assert.equal(backSentinelDecision({ hash: '#/store', sentinelArmed: false }), 'pass');
assert.ok(isHashRoutedTabHash('#/sell/8') && !isHashRoutedTabHash('#/'));
assert.ok(app.includes('decidePopstate({'), 'popstate uses nav-history decision (hash entries never kick home)');
assert.ok(/CACHE_VERSION = 'v([4-9]|\d{2,})'/.test(fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')), 'SW cache bumped so fix reaches devices');

console.log('marketplace_detail_loop_2026_12_19_test: OK');

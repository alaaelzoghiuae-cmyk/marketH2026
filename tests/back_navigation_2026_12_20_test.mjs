import assert from 'node:assert';
import fs from 'node:fs';
import {
  navSnapshot, navSnapshotKey, navSnapshotFromHash, hashForNavSnapshot,
  decideNavPush, decidePopstate, decideSentinelSkip, isNavHash,
} from '../src/lib/navHistory.js';
import { backSentinelDecision } from '../src/lib/marketplaceRoute.js';

// Ala 2026-12-20: Back / edge-swipe exited the site instead of returning
// to the previous in-app page. Root cause: tab/page changes were state
// only (no history entries), sentinel excluded store/karambo and jumped
// home for other tabs. Fix: every navigation snapshot is a history entry.

// --- Mini history simulator using the same decisions as App.jsx ---
function makeSim(initialHash = '#/') {
  const entries = [{ state: null, hash: initialHash }];
  let pos = 0, idx = 0, initialized = false, prev = null, restoringKey = '', modal = false;
  const sim = {
    get pos() { return pos; },
    get length() { return entries.length; },
    get current() { return entries[pos]; },
    get snap() { return prev; },
    navigate(snap) {
      const decision = decideNavPush({
        prev, next: snap, restoringKey, initialized,
        currentHash: entries[pos].hash,
        currentStateHasNav: !!entries[pos].state?.elzNav,
      });
      if (decision === 'skip') {
        if (restoringKey === navSnapshotKey(snap)) restoringKey = '';
        prev = snap; return decision;
      }
      const hash = hashForNavSnapshot(snap, entries[pos].hash);
      if (decision === 'replace') {
        const ex = entries[pos].state?.elzNav?.idx;
        if (typeof ex === 'number') idx = ex;
        entries[pos] = { state: { elzNav: { idx, snap } }, hash: hash === null ? entries[pos].hash : hash };
      } else {
        idx += 1;
        entries.splice(pos + 1);
        entries.push({ state: { elzNav: { idx, snap } }, hash: hash === null ? entries[pos].hash : hash });
        pos += 1;
      }
      initialized = true; prev = snap; return decision;
    },
    hashNav(hash) { // location.hash = ... (hash router entry, no state)
      entries.splice(pos + 1); entries.push({ state: null, hash }); pos += 1;
      return sim.popstate();
    },
    openModal() {
      modal = true;
      entries.splice(pos + 1);
      entries.push({ state: { hmSentinel: true, hmIdx: idx + 0.5 }, hash: entries[pos].hash });
      pos += 1;
    },
    closeModalUi() { // UI close consumes sentinel via history.back (suppressed)
      modal = false;
      if (entries[pos].state?.hmSentinel) pos -= 1;
    },
    popstate() {
      const e = entries[pos];
      const d = decidePopstate({ state: e.state, hash: e.hash, currentSnap: prev, modalOpen: modal });
      if (d.kind === 'modal') { modal = false; return d; }
      if (d.kind === 'restore') { idx = d.idx; restoringKey = navSnapshotKey(d.snap); sim.navigate(d.snap); return d; }
      if (d.kind === 'hash') {
        if (navSnapshotKey(d.snap) !== navSnapshotKey(prev)) { restoringKey = navSnapshotKey(d.snap); sim.navigate(d.snap); }
        return d;
      }
      if (d.kind === 'home') { restoringKey = navSnapshotKey(d.snap); sim.navigate(d.snap); return d; }
      if (e.state?.hmSentinel) {
        const skip = decideSentinelSkip({ sentinelIdx: e.state.hmIdx, lastIdx: idx });
        if (skip === 'back') return sim.back();
        if (skip === 'forward') return sim.forward();
      }
      return d;
    },
    back() { if (pos === 0) return { kind: 'exit' }; pos -= 1; return sim.popstate(); },
    forward() { if (pos >= entries.length - 1) return { kind: 'none' }; pos += 1; return sim.popstate(); },
    get modalOpen() { return modal; },
  };
  return sim;
}
const S = (o) => navSnapshot(o);

// Sequence 1: home -> store -> karambo service -> modal -> Back x3
{
  const sim = makeSim();
  assert.equal(sim.navigate(S({ tab: 'home' })), 'replace', 'initial stamps current entry');
  assert.equal(sim.navigate(S({ tab: 'store' })), 'push', 'store gets entry (was excluded -> exit)');
  assert.equal(sim.navigate(S({ tab: 'karambo', karamboPage: 'guide' })), 'push');
  assert.equal(sim.current.hash, '#/karambo?page=guide');
  assert.equal(sim.navigate(S({ tab: 'karambo', karamboPage: 'compare' })), 'push', 'service switch steps');
  sim.openModal();
  let d = sim.back();
  assert.equal(d.kind, 'modal', 'Back closes modal first');
  assert.equal(sim.snap.karamboPage, 'compare', 'still on same service');
  d = sim.back(); assert.equal(d.kind, 'restore'); assert.equal(sim.snap.karamboPage, 'guide', 'Back to previous service');
  d = sim.back(); assert.equal(sim.snap.tab, 'search', 'Back to store/search, not exit');
  d = sim.back(); assert.equal(sim.snap.tab, 'home', 'Back home');
  d = sim.back(); assert.equal(d.kind, 'exit', 'only root Back exits');
  // Forward retraces without breaking
  sim.forward(); assert.equal(sim.snap.tab, 'search', 'forward to store');
  sim.forward(); assert.equal(sim.snap.karamboPage, 'guide', 'forward to service');
  // New navigation after Back truncates forward entries, no duplicates
  sim.back(); assert.equal(sim.snap.tab, 'search');
  const len = sim.length;
  assert.equal(sim.navigate(S({ tab: 'search' })), 'skip', 're-render same snapshot: no duplicate entry');
  assert.equal(sim.length, len);
  sim.navigate(S({ tab: 'account', accountSubTab: 'profile' }));
  sim.navigate(S({ tab: 'account', accountSubTab: 'orders' }));
  sim.back(); assert.equal(sim.snap.accountSubTab, 'profile', 'account sub-tab steps back');
  sim.back(); assert.equal(sim.snap.tab, 'search');
}

// Sequence 2: marketplace list -> detail -> Back (PR #52 regression)
{
  const sim = makeSim();
  sim.navigate(S({ tab: 'home' }));
  sim.hashNav('#/sell'); // «بيع عندنا» click sets hash, then tab
  assert.equal(sim.snap.tab, 'sell', 'hash popstate syncs sell tab');
  assert.equal(sim.navigate(S({ tab: 'sell' })), 'skip', 'no duplicate entry for hash navigation');
  const lenAfterList = sim.length;
  const dOpen = sim.hashNav('#/sell/8'); // «عرض التفاصيل»
  assert.equal(dOpen.kind, 'hash', 'detail fragment nav is not Back');
  assert.equal(sim.snap.tab, 'sell', 'detail stays in marketplace');
  assert.equal(sim.length, lenAfterList + 1);
  let d = sim.back();
  assert.equal(sim.current.hash, '#/sell', 'Back returns to list');
  assert.equal(sim.snap.tab, 'sell', 'still marketplace after Back from detail');
  d = sim.back();
  assert.equal(sim.snap.tab, 'home', 'Back past list goes home, not exit');
  sim.forward(); assert.equal(sim.snap.tab, 'sell', 'forward re-enters marketplace');
  sim.forward(); assert.equal(sim.current.hash, '#/sell/8', 'forward re-opens detail');
  assert.equal(sim.snap.tab, 'sell');
  // PR #52 decision helper unchanged
  assert.equal(backSentinelDecision({ hash: '#/sell/8', sentinelArmed: true }), 'ignore');
}

// Sequence 3: deep links stamp initial entry; Back exits (no phantom home)
{
  const sim = makeSim('#/sell/8');
  assert.equal(sim.navigate(navSnapshotFromHash('#/sell/8')), 'replace');
  assert.equal(sim.snap.tab, 'sell');
  assert.equal(sim.back().kind, 'exit', 'deep link root Back may exit');
  const sim2 = makeSim('#/karambo?page=radar');
  sim2.navigate(navSnapshotFromHash('#/karambo?page=radar'));
  assert.equal(sim2.snap.karamboPage, 'radar');
  assert.equal(sim2.back().kind, 'exit');
  assert.equal(navSnapshotFromHash('#/compatibility').karamboPage, 'parts_compat');
  assert.equal(navSnapshotFromHash('#/page/about').cmsSlug, 'about');
  assert.equal(navSnapshotFromHash('#/AlaaDB').portal, 'admin');
}

// Sequence 4: admin tabs step back, portal switch steps back
{
  const sim = makeSim();
  sim.navigate(S({ tab: 'home' }));
  sim.navigate(S({ portal: 'admin', adminTab: 'overview' }));
  assert.equal(sim.current.hash, '#/AlaaDB');
  sim.navigate(S({ portal: 'admin', adminTab: 'karambo' }));
  sim.navigate(S({ portal: 'admin', adminTab: 'clients' }));
  sim.back(); assert.equal(sim.snap.adminTab, 'karambo', 'admin tab steps back (not overview jump)');
  sim.back(); assert.equal(sim.snap.adminTab, 'overview');
  sim.back(); assert.equal(sim.snap.portal, 'storefront', 'Back leaves dashboard to storefront');
  assert.equal(sim.snap.tab, 'home');
}

// Sequence 5: modal closed via UI leaves no dead Back press
{
  const sim = makeSim();
  sim.navigate(S({ tab: 'home' }));
  sim.navigate(S({ tab: 'store' }));
  sim.openModal();
  sim.closeModalUi();
  const d = sim.back();
  assert.equal(d.kind, 'restore');
  assert.equal(sim.snap.tab, 'home', 'one Back after UI-closed modal goes home');
}

// Sequence 6: restoring never pushes (no loop), sentinel skip direction
{
  assert.equal(decideNavPush({ prev: S({ tab: 'search' }), next: S({ tab: 'home' }), restoringKey: navSnapshotKey(S({ tab: 'home' })), initialized: true, currentHash: '#/', currentStateHasNav: true }), 'skip');
  assert.equal(decideSentinelSkip({ sentinelIdx: 0.5, lastIdx: 1 }), 'back');
  assert.equal(decideSentinelSkip({ sentinelIdx: 0.5, lastIdx: 0 }), 'forward');
  assert.equal(hashForNavSnapshot(S({ tab: 'sell' }), '#/sell/8'), null, 'detail hash owned by marketplace');
  assert.equal(hashForNavSnapshot(S({ tab: 'karambo', karamboPage: 'parts_compat' }), '#/compatibility'), null);
}

// Wiring in App.jsx
const app = fs.readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');
assert.ok(app.includes("from './lib/navHistory.js'"), 'nav history lib wired');
assert.ok(app.includes('decideNavPush({') && app.includes('decidePopstate({'), 'push/pop decisions wired');
assert.ok(app.includes('elzNav: { idx: navIndexRef.current, snap: navSnap }'), 'snapshot pushed to history.state');
assert.ok(!app.includes("clientTab !== 'store' && clientTab !== 'sell'"), 'old sentinel exclusion removed');
assert.ok(!app.includes('backSentinelDecision({'), 'old sentinel decision no longer drives popstate');
assert.ok(app.includes('hmSentinel: true, hmIdx: navIndexRef.current + 0.5'), 'modal sentinel kept');
assert.ok(!app.includes("window.history.replaceState(null,"), 'no replaceState wiping elzNav state');
const sw = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
assert.ok(/CACHE_VERSION = 'v([7-9]|\d{2,})'/.test(sw), 'SW cache bumped v7+');
const main = fs.readFileSync(new URL('../src/main.jsx', import.meta.url), 'utf8');
assert.ok(/__ELZ_BUILD__ = '2026-12-[0-9]{2}-[a-z0-9.-]+'/.test(main), 'build marker updated');

// --- URL per page (Ala 2026-12-20 follow-up: address bar never changed) ---
// PR #54 pushed entries, but store/search/account/checkout/vip and every
// admin tab mapped to '#/' / '#/AlaaDB'. Every snapshot now has its own
// shareable hash, parsed back by navSnapshotFromHash (round-trip).
{
  const routes = [
    [S({ tab: 'home' }), '#/'],
    [S({ tab: 'search' }), '#/search'],
    [S({ tab: 'vip' }), '#/vip'],
    [S({ tab: 'checkout' }), '#/checkout'],
    [S({ tab: 'account', accountSubTab: 'profile' }), '#/account/profile'],
    [S({ tab: 'account', accountSubTab: 'orders' }), '#/account/orders'],
    [S({ tab: 'karambo', karamboPage: 'radar' }), '#/karambo?page=radar'],
    [S({ tab: 'sell' }), '#/sell'],
    [S({ tab: 'cms_page', cmsSlug: 'about' }), '#/page/about'],
    [S({ portal: 'admin', adminTab: 'overview' }), '#/AlaaDB'],
    [S({ portal: 'admin', adminTab: 'clients' }), '#/AlaaDB/clients'],
    [S({ portal: 'admin', adminTab: 'karambo' }), '#/AlaaDB/karambo'],
  ];
  const seen = new Set();
  for (const [snap, hash] of routes) {
    assert.equal(hashForNavSnapshot(snap, ''), hash, `URL for ${navSnapshotKey(snap)}`);
    assert.ok(!seen.has(hash), `URL unique: ${hash}`); seen.add(hash);
    assert.equal(navSnapshotKey(navSnapshotFromHash(hash)), navSnapshotKey(snap), `deep link round-trip ${hash}`);
    assert.ok(isNavHash(hash), `known nav hash ${hash}`);
  }
  assert.equal(navSnapshotFromHash('#/account').accountSubTab, 'profile', 'bare account deep link');
  assert.equal(navSnapshotFromHash('#store').tab, 'search', 'legacy #store alias deep link');
  assert.equal(hashForNavSnapshot(S({ tab: 'sell' }), '#/sell/8'), null, 'detail URL preserved');
  assert.ok(!isNavHash('#section-anchor'), 'unknown anchors not nav routes');

  // URL sequence through navigation + Back/Forward (address bar steps too)
  const sim = makeSim();
  sim.navigate(S({ tab: 'home' })); assert.equal(sim.current.hash, '#/');
  sim.navigate(S({ tab: 'store' })); assert.equal(sim.current.hash, '#/search', 'store alias canonicalizes');
  sim.navigate(S({ tab: 'account', accountSubTab: 'orders' })); assert.equal(sim.current.hash, '#/account/orders');
  sim.navigate(S({ tab: 'checkout' })); assert.equal(sim.current.hash, '#/checkout');
  sim.back(); assert.equal(sim.current.hash, '#/account/orders', 'Back URL steps');
  sim.back(); assert.equal(sim.current.hash, '#/search');
  sim.forward(); assert.equal(sim.current.hash, '#/account/orders', 'Forward URL steps');
  assert.equal(sim.snap.accountSubTab, 'orders');

  // Admin tab URLs step too
  const simA = makeSim();
  simA.navigate(S({ tab: 'home' }));
  simA.navigate(S({ portal: 'admin', adminTab: 'overview' })); assert.equal(simA.current.hash, '#/AlaaDB');
  simA.navigate(S({ portal: 'admin', adminTab: 'clients' })); assert.equal(simA.current.hash, '#/AlaaDB/clients');
  simA.back(); assert.equal(simA.current.hash, '#/AlaaDB', 'admin Back URL steps');
  simA.back(); assert.equal(simA.current.hash, '#/', 'Back leaves dashboard URL home');

  // Hash assignment to a new route: stamped, not duplicated
  const simH = makeSim();
  simH.navigate(S({ tab: 'home' }));
  const d = simH.hashNav('#/store');
  assert.equal(d.kind, 'hash'); assert.equal(simH.snap.tab, 'search', 'hash assignment syncs store alias');
  const len = simH.length;
  assert.equal(simH.navigate(S({ tab: 'search' })), 'skip', 'no duplicate after hash nav');
  assert.equal(simH.length, len);
  simH.back(); assert.equal(simH.snap.tab, 'home');
  assert.equal(simH.current.hash, '#/');

  // Deep-link initial entry keeps its URL
  const simD = makeSim('#/account/orders');
  simD.navigate(navSnapshotFromHash('#/account/orders'));
  assert.equal(simD.current.hash, '#/account/orders');
  assert.equal(simD.snap.accountSubTab, 'orders');
}


// --- Refresh / direct-load audit (Ala 2026-12-20, after PR #57) ---
// Verified live failures: #/store showed HOME under a #/store hash, and
// #/karambo?page=news rewrote to ?page=guide (karamboUi initial state was
// hard-coded 'guide', ignoring the URL). Every route below simulates a
// fresh load + refresh: parse hash -> initial snapshot -> stamp entry;
// the page and canonical URL must survive, with no extra history entry.
{
  const { KARAMBO_SERVICES } = await import('../src/data/karamboConfig.js');
  const routes = [
    '#/', '#/store', '#store', '#/search', '#/vip', '#/checkout',
    ...['profile', 'orders', 'ledger', 'returns', 'complaints', 'sourcing'].map(x => `#/account/${x}`),
    '#/karambo', ...KARAMBO_SERVICES.map(svc => `#/karambo?page=${svc.id}`),
    '#/compatibility', '#/sell', '#/sell/8', '#/page/about', '#/AlaaDB',
    ...['overview', 'orders', 'catalog', 'clients', 'karambo', 'marketplace', 'storefront_cms', 'site_settings', 'quick_stock', 'returns', 'sourcing', 'groups', 'promos', 'reports', 'schema'].map(x => `#/AlaaDB/${x}`),
  ];
  for (const hash of routes) {
    const sim = makeSim(hash);
    const snap = navSnapshotFromHash(hash);
    assert.equal(sim.navigate(snap), 'replace', `fresh load stamps, no duplicate: ${hash}`);
    assert.equal(sim.length, 1, `no extra entry on load: ${hash}`);
    assert.equal(navSnapshotKey(sim.snap), navSnapshotKey(snap), `page survives load: ${hash}`);
    const canonical = hashForNavSnapshot(snap, hash);
    assert.equal(sim.current.hash, canonical === null ? hash : canonical, `URL survives/canonicalizes: ${hash}`);
    // Refresh = parse the surviving URL again -> same page.
    assert.equal(navSnapshotKey(navSnapshotFromHash(sim.current.hash)), navSnapshotKey(snap), `refresh stays: ${hash} -> ${sim.current.hash}`);
  }
  // The two reported failures, explicitly:
  assert.equal(navSnapshotFromHash('#/store').tab, 'search', '#/store lands on store page, not home');
  assert.equal(hashForNavSnapshot(navSnapshotFromHash('#/store'), '#/store'), '#/search', '#/store canonicalizes to #/search');
  for (const svc of KARAMBO_SERVICES) {
    assert.equal(navSnapshotFromHash(`#/karambo?page=${svc.id}`).karamboPage, svc.id, `karambo service from URL: ${svc.id}`);
  }
  assert.equal(navSnapshotFromHash('#/karambo?page=news').karamboPage, 'news', 'news refresh stays news');
  assert.equal(navSnapshotFromHash('#/karambo?page=bogus').karamboPage, 'guide', 'invalid karambo page falls back to guide');
  assert.equal(navSnapshotFromHash('#/karambo').karamboPage, 'hub', 'bare karambo is hub');
  // In-app navigation then refresh: navigate to news, URL carries it.
  const simN = makeSim();
  simN.navigate(S({ tab: 'home' }));
  simN.navigate(S({ tab: 'karambo', karamboPage: 'news' }));
  assert.equal(simN.current.hash, '#/karambo?page=news');
  assert.equal(navSnapshotFromHash(simN.current.hash).karamboPage, 'news', 'refresh after in-app nav stays news');
  simN.back(); assert.equal(simN.current.hash, '#/', 'Back from news goes home URL');
  simN.forward(); assert.equal(simN.snap.karamboPage, 'news', 'Forward returns to news');
  // Wiring: initial karamboUi reads the URL; no setClientTab('store') left.
  assert.ok(app.includes('snap.tab === \'karambo\' && snap.karamboPage ? snap.karamboPage'), 'karamboUi initial page from URL');
  assert.ok(!app.includes("setClientTab('store')"), 'store alias call sites canonicalized');
}

console.log('back_navigation_2026_12_20_test: OK');

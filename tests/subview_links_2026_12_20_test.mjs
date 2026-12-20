import assert from 'node:assert';
import fs from 'node:fs';
import {
  navSnapshot, navSnapshotKey, navSnapshotFromHash, hashForNavSnapshot,
  decideNavPush, pickNavParams, cleanNavParams,
} from '../src/lib/navHistory.js';

// Ala 2026-12-20 «صلح كل حاجة»: every sub-view gets a URL — refresh stays,
// Back steps back, links are shareable.

const rt = (hash) => {
  const snap = navSnapshotFromHash(hash);
  const back = hashForNavSnapshot(snap, '#/');
  return { snap, back };
};

// --- Store filters + product detail ---
{
  const { snap, back } = rt('#/search?brand=Samsung&cat=screens&q=note&sort=price_asc&pg=3&part=p123');
  assert.equal(snap.tab, 'search');
  assert.equal(snap.params.brand, 'Samsung');
  assert.equal(snap.params.part, 'p123');
  assert.ok(back.includes('brand=Samsung') && back.includes('part=p123') && back.includes('pg=3'), back);
  // #/product/<id> alias opens store with that product
  const alias = rt('#/product/p123');
  assert.equal(alias.snap.tab, 'search');
  assert.equal(alias.snap.params.part, 'p123');
}
// Filter-only change = replace (no history spam); page change = push.
{
  const a = navSnapshot({ tab: 'search', params: { q: 'a' } });
  const b = navSnapshot({ tab: 'search', params: { q: 'ab' } });
  assert.equal(decideNavPush({ prev: a, next: b, initialized: true, currentHash: '#/search?q=a', currentStateHasNav: true }), 'replace');
  const c = navSnapshot({ tab: 'karambo', karamboPage: 'news' });
  assert.equal(decideNavPush({ prev: b, next: c, initialized: true, currentHash: '#/search?q=ab', currentStateHasNav: true }), 'push');
  // Sub-tab change = push (Back returns to previous sub-tab)
  const d1 = navSnapshot({ portal: 'admin', adminTab: 'karambo', sub: 'bar' });
  const d2 = navSnapshot({ portal: 'admin', adminTab: 'karambo', sub: 'reviews_mgr' });
  assert.equal(decideNavPush({ prev: d1, next: d2, initialized: true, currentHash: '#/AlaaDB/karambo/bar', currentStateHasNav: true }), 'push');
  assert.notEqual(navSnapshotKey(d1), navSnapshotKey(d2));
}
// --- QuickServices on home ---
{
  const { snap, back } = rt('#/?qs=parts_compat');
  assert.equal(snap.tab, 'home');
  assert.equal(snap.params.qs, 'parts_compat');
  assert.ok(back.includes('qs=parts_compat'), back);
}
// --- Karambo phone detail / reviews / lost / radar / guide / compare ---
{
  const phone = rt('#/karambo?page=phone&id=ph9');
  assert.equal(phone.snap.karamboPage, 'phone');
  assert.equal(phone.snap.params.id, 'ph9');
  assert.ok(phone.back.includes('page=phone') && phone.back.includes('id=ph9'), phone.back);
  const rev = rt('#/karambo?page=store_reviews&rsub=detail&store=ent1');
  assert.equal(rev.snap.params.rsub, 'detail');
  assert.equal(rev.snap.params.store, 'ent1');
  assert.ok(rev.back.includes('rsub=detail') && rev.back.includes('store=ent1'), rev.back);
  for (const sub of ['directory', 'honor', 'warning', 'compare', 'checker']) {
    assert.equal(rt(`#/karambo?page=store_reviews&rsub=${sub}`).snap.params.rsub, sub);
  }
  for (const sub of ['home', 'listings', 'report', 'check', 'mine', 'shop']) {
    assert.equal(rt(`#/karambo?page=lostphones&lsub=${sub}`).snap.params.lsub, sub);
  }
  assert.equal(rt('#/karambo?page=radar&radar=down').snap.params.radar, 'down');
  const guide = rt('#/karambo?page=guide&gtab=local&gbrand=Apple&gpage=2');
  assert.equal(guide.snap.params.gtab, 'local');
  assert.equal(guide.snap.params.gpage, '2');
  assert.equal(rt('#/karambo?page=compare&cmp=a,b').snap.params.cmp, 'a,b');
  // Compatibility service params ride along (type/brand/q/item)
  const compat = rt('#/karambo?page=parts_compat&type=screens&brand=Samsung');
  assert.equal(compat.snap.karamboPage, 'parts_compat');
  assert.equal(compat.snap.params.type, 'screens');
  assert.equal(rt('#/compatibility').snap.karamboPage, 'parts_compat');
}
// --- Marketplace filters / my listings / sell form ---
{
  const m = rt('#/sell?mq=iphone&mbrand=Apple&mcity=Cairo&msort=price_asc');
  assert.equal(m.snap.tab, 'sell');
  assert.equal(m.snap.params.mq, 'iphone');
  assert.ok(m.back.includes('mq=iphone'), m.back);
  assert.equal(rt('#/account/myads?mine=pending_review').snap.params.mine, 'pending_review');
  assert.equal(rt('#/sell?form=sell').snap.params.form, 'sell');
  assert.equal(rt('#/sell/8').snap.tab, 'sell'); // detail id handled by marketplace sentinel route (PR52)
}
// --- Admin subtabs (path segment) ---
{
  for (const [tab, sub] of [
    ['karambo', 'reviews_mgr'], ['karambo', 'phones'], ['cms', 'pages'],
    ['flags', 'x'], ['settings', 'y'], ['returns', 'z'], ['sourcing', 'w'],
    ['krombo_platform', 'logs'], ['lostphones_admin', 'reports'],
    ['marketplace_admin', 'reports'], ['engagement', 'bundles'],
    ['enterprise', 'audit'], ['compatibility', 'import'],
    ['page_builder', 'controls'], ['ai_sourcing', 'history'],
  ]) {
    const { snap, back } = rt(`#/AlaaDB/${tab}/${sub}`);
    assert.equal(snap.portal, 'admin', tab);
    assert.equal(snap.adminTab, tab, tab);
    assert.equal(snap.sub, sub, `${tab}/${sub}`);
    assert.equal(back, `#/AlaaDB/${tab}/${sub}`, back);
  }
  // Client dossier params
  const dos = rt('#/AlaaDB/clients?client=c1&dossier=orders');
  assert.equal(dos.snap.params.client, 'c1');
  assert.equal(dos.snap.params.dossier, 'orders');
  // Unknown future admin tab round-trips instead of dumping to home
  const unk = rt('#/AlaaDB/future_tab/sub1');
  assert.equal(unk.snap.portal, 'admin');
  assert.equal(unk.snap.adminTab, 'future_tab');
  assert.equal(unk.back, '#/AlaaDB/future_tab/sub1');
}
// --- Param ownership: params do not leak across pages ---
{
  assert.deepEqual(pickNavParams({ tab: 'search' }, { brand: 'X', rsub: 'detail', qs: 'a' }), { brand: 'X' });
  assert.deepEqual(pickNavParams({ tab: 'home' }, { qs: 'a', brand: 'X' }), { qs: 'a' });
  assert.deepEqual(cleanNavParams({ a: '', b: null, c: 'v' }), { c: 'v' });
}
// --- Source wiring: hooks actually used in each sub-view ---
{
  const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const checks = [
    ['src/components/QuickServices.jsx', "useSubParam('qs'"],
    ['src/components/KaramboStoreReviewsView.jsx', "useSubParam('rsub'"],
    ['src/components/KaramboStoreReviewsView.jsx', "useSubParam('store'"],
    ['src/components/KaramboLostPhonesView.jsx', "useSubParam('lsub'"],
    ['src/components/KaramboLiveMarketViews.jsx', "useSubParam('radar'"],
    ['src/components/KaramboLiveGuideView.jsx', "useSubParam('gtab'"],
    ['src/sections/Marketplace.jsx', "useSubParam('mq'"],
    ['src/sections/Marketplace.jsx', "useSubParam('mine'"],
    ['src/sections/KaramboAdmin.jsx', 'useAdminSubTab'],
    ['src/sections/AdminKromboPlatform.jsx', 'useAdminSubTab'],
    ['src/sections/AdminLostPhones.jsx', 'useAdminSubTab'],
    ['src/sections/AdminMarketplace.jsx', 'useAdminSubTab'],
    ['src/components/AdminEngagementAndOpsHub.jsx', 'useAdminSubTab'],
    ['src/components/AdminEnterpriseSuite.jsx', 'useAdminSubTab'],
    ['src/components/AdminCompatibilityManager.jsx', 'useAdminSubTab'],
    ['src/components/AdminPageSectionBuilder.jsx', 'useAdminSubTab'],
    ['src/components/AiProductSourcingAgent.jsx', 'useAdminSubTab'],
    ['src/App.jsx', "setSubParam('id'"],
    ['src/App.jsx', "setSubParam('part'"],
  ];
  for (const [f, needle] of checks) assert.ok(read(f).includes(needle), `${f} missing ${needle}`);
  // Notification jump uses the URL sub-tab, not sessionStorage
  assert.ok(!read('src/sections/AdminMain.jsx').includes('elz_karambo_subtab'));
}
console.log('subview_links_2026_12_20_test: OK');

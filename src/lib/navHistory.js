// In-app history for Back / edge-swipe (Ala, 2026-12-20).
//
// Root cause: clientTab / karambo page / admin tab changes were React state
// only — no history entry was ever pushed for them (hash only changed for
// sell/karambo/compatibility deep links, and the old sentinel explicitly
// excluded 'store' and 'karambo' and jumped straight home for other tabs).
// So the browser had nothing in-app to go back to and Back / edge-swipe
// exited the site.
//
// Model: every meaningful navigation snapshot is pushed as a real history
// entry carrying { elzNav: { idx, snap } } in history.state. popstate
// restores the snapshot of the entry landed on (Back and Forward alike).
// Hash-routed sub-navigation that already creates its own entries
// (#/sell -> #/sell/8 listing detail) is left to the hash router: those
// entries carry no elzNav state, and restoring must not fight them.
// Modals keep a sentinel entry on top of the current snapshot so Back
// closes the modal first, then steps through pages.

// All Karambo services (src/data/karamboConfig.js KARAMBO_SERVICES) plus
// the hub and phone-detail views. A ?page= outside this list is not a real
// service: fall back to the guide honestly instead of rendering blank.
export const KARAMBO_PAGE_IDS = [
  'hub', 'phone', 'parts_compat', 'guide', 'compare', 'reviews', 'trust',
  'news', 'wearables', 'choose', 'radar', 'gulf', 'tradein',
  'compatibility', 'budget', 'installment', 'lostphones',
];
export function validKaramboPage(page, fallback = 'hub') {
  return KARAMBO_PAGE_IDS.includes(page) ? page : fallback;
}

export function cleanNavParams(params) {
  const out = {};
  if (!params || typeof params !== 'object') return out;
  for (const [k, v] of Object.entries(params)) {
    if (v === null || v === undefined || v === '' || v === false) continue;
    out[String(k)] = String(v);
  }
  return out;
}
export function navParamsKey(params) {
  const c = cleanNavParams(params);
  return Object.keys(c).sort().map(k => `${k}=${c[k]}`).join('&');
}
// Filter/search params: typing must not spam history — replace, don't push.
export const FILTER_PARAM_KEYS = new Set(['q','brand','cat','model','sort','stock','quality','price','pg','mq','mmodel','mbrand','mcity','mcond','mmin','mmax','msort','gbrand','gq','gsort','rq','rtype','rgov','rsort','lq','lbrand','larea','lpage']);
export function navSnapshot({ portal, tab, karamboPage, adminTab, accountSubTab, cmsSlug, sub, params } = {}) {
  const p = portal === 'admin' ? 'admin' : 'storefront';
  if (p === 'admin') {
    return { portal: p, tab: 'home', karamboPage: '', adminTab: adminTab || 'overview', accountSubTab: '', cmsSlug: '', sub: sub || '', params: cleanNavParams(params) };
  }
  // 'store' was never a rendered page: homeActiveNow treated it as home, so
  // #/store direct-load/refresh showed HOME under a #/store hash. The real
  // store/catalog page is the 'search' tab — 'store' is its alias and
  // canonicalizes to #/search everywhere (snapshot, URL, initial state).
  const t = tab === 'store' ? 'search' : (tab || 'home');
  return {
    portal: p,
    tab: t,
    karamboPage: t === 'karambo' ? validKaramboPage(karamboPage || 'hub', 'guide') : '',
    adminTab: '',
    accountSubTab: t === 'account' ? (accountSubTab || 'profile') : '',
    cmsSlug: t === 'cms_page' ? (cmsSlug || '') : '',
    sub: sub || '',
    params: cleanNavParams(params),
  };
}

// Which sub-view params belong to which page: switching pages drops the
// previous page's params from the URL instead of leaking them across.
export const NAV_PARAM_OWNERSHIP = {
  home: ['qs', 'part'],
  search: ['part', 'brand', 'cat', 'model', 'q', 'sort', 'stock', 'quality', 'price', 'pg'],
  vip: ['part'], checkout: [], cms_page: ['part'],
  karambo: ['id', 'cmp', 'store', 'rsub', 'lsub', 'radar', 'gtab', 'gbrand', 'gpage', 'gsort', 'gq', 'type', 'brand', 'q', 'item', 'rq', 'rtype', 'rgov', 'rsort', 'ca', 'cb', 'lq', 'lbrand', 'larea', 'lpage'],
  sell: ['mq', 'mbrand', 'mcity', 'mcond', 'mmodel', 'mmin', 'mmax', 'msort', 'form', 'preview'],
  account: ['mine', 'form'],
  admin: ['client', 'dossier'],
};
export function pickNavParams(snap, params) {
  const keys = snap && snap.portal === 'admin' ? NAV_PARAM_OWNERSHIP.admin : (NAV_PARAM_OWNERSHIP[snap && snap.tab] || []);
  const out = {};
  for (const k of keys) if (params && params[k] !== undefined && params[k] !== '') out[k] = String(params[k]);
  return out;
}
export function navSnapshotKey(snap) {
  if (!snap) return '';
  return [snap.portal, snap.tab, snap.karamboPage, snap.adminTab, snap.accountSubTab, snap.cmsSlug, snap.sub || '', navParamsKey(snap.params)].join('|');
}

export function navSnapshotsEqual(a, b) {
  return !!a && !!b && navSnapshotKey(a) === navSnapshotKey(b);
}

// Hash that represents a snapshot — EVERY page carries its own URL so the
// address bar visibly changes per navigation (Ala, 2026-12-20: PR #54
// pushed entries but store/search/account/checkout/vip and every admin tab
// all mapped to '#/' / '#/AlaaDB', so the URL never changed). Returns null
// only when another router owns the hash (marketplace detail, compatibility
// deep link) and history must not rewrite it.
//
// Route table (shareable/bookmarkable, parsed back by navSnapshotFromHash):
//   home #/ · store/search #/search (#/store alias) · vip #/vip
//   checkout #/checkout · account #/account/<subtab>
//   karambo #/karambo?page=<service> · sell #/sell (detail #/sell/<id>)
//   cms #/page/<slug> · admin #/AlaaDB (overview) · #/AlaaDB/<tab>
const TAB_HASHES = { home: '#/', search: '#/search', vip: '#/vip', checkout: '#/checkout' };
function withParams(base, params) {
  const c = cleanNavParams(params);
  const keys = Object.keys(c).sort();
  if (!keys.length) return base;
  const qs = keys.map(k => `${encodeURIComponent(k)}=${encodeURIComponent(c[k])}`).join('&');
  return base + (base.includes('?') ? '&' : '?') + qs;
}
export function hashForNavSnapshot(snap, currentHash = '') {
  if (!snap) return '#/';
  if (snap.portal === 'admin') {
    const base = !snap.adminTab || snap.adminTab === 'overview'
      ? '#/AlaaDB'
      : `#/AlaaDB/${encodeURIComponent(snap.adminTab)}${snap.sub ? '/' + String(snap.sub).split('/').map(encodeURIComponent).join('/') : ''}`;
    return withParams(base, snap.params);
  }
  const h = String(currentHash || '');
  if (snap.tab === 'sell') {
    if (/^#\/sell\/\d+/.test(h.toLowerCase())) return null; // listing detail owned by hash router
    return withParams('#/sell', snap.params);
  }
  if (snap.tab === 'karambo') {
    if (h.toLowerCase().startsWith('#/compatibility')) return null;
    return withParams(`#/karambo?page=${encodeURIComponent(snap.karamboPage || 'hub')}`, snap.params);
  }
  if (snap.tab === 'cms_page' && snap.cmsSlug) return withParams(`#/page/${encodeURIComponent(snap.cmsSlug)}`, snap.params);
  if (snap.tab === 'account') return withParams(`#/account/${encodeURIComponent(snap.accountSubTab || 'profile')}`, snap.params);
  if (TAB_HASHES[snap.tab]) return withParams(TAB_HASHES[snap.tab], snap.params);
  return withParams(`#/${encodeURIComponent(snap.tab || 'home')}`, snap.params);
}

const NAV_HASH_PREFIXES = ['#/store', '#/search', '#/product', '#/vip', '#/checkout', '#/account', '#/sell', '#/karambo', '#/compatibility', '#/page', '#/alaadb', '#/admin'];
export function isNavHash(hash) {
  const h = String(hash || '').toLowerCase();
  if (h === '' || h === '#' || h === '#/' || h === '#store') return true;
  return NAV_HASH_PREFIXES.some(p => h === p || h.startsWith(p + '/') || h.startsWith(p + '?'));
}

function hashSegment(hash, prefixLen) {
  let seg = String(hash || '').slice(prefixLen).split(/[/?]/)[0];
  try { seg = decodeURIComponent(seg); } catch (e) {}
  return seg.trim();
}

export function hashQueryParams(hash) {
  const h = String(hash || '');
  const q = h.indexOf('?');
  if (q < 0) return {};
  const out = {};
  new URLSearchParams(h.slice(q + 1)).forEach((v, k) => { if (k !== 'page') out[k] = v; });
  return cleanNavParams(out);
}
// Snapshot implied by a hash alone (deep link / entry without elzNav state).
export function navSnapshotFromHash(hash) {
  const h = String(hash || '');
  const lower = h.toLowerCase();
  const params = hashQueryParams(h);
  if (lower.includes('alaadb') || lower.startsWith('#/admin')) {
    const path = h.split('?')[0];
    const segs = path.replace(/^#\/(alaadb|admin)\/?/i, '').split('/').filter(Boolean).map(x => { try { return decodeURIComponent(x); } catch { return x; } });
    return navSnapshot({ portal: 'admin', adminTab: segs[0] || 'overview', sub: segs.slice(1).join('/'), params });
  }
  if (lower.startsWith('#/product/')) return navSnapshot({ tab: 'search', params: { ...params, part: hashSegment(h, 10) } });
  if (lower.startsWith('#/sell')) return navSnapshot({ tab: 'sell', params });
  if (lower.startsWith('#/karambo')) {
    const q = h.indexOf('?');
    const rawPage = q >= 0 ? new URLSearchParams(h.slice(q + 1)).get('page') : null;
    const page = rawPage ? validKaramboPage(rawPage, 'guide') : 'hub';
    return navSnapshot({ tab: 'karambo', karamboPage: page, params });
  }
  // #/compatibility is the parts-compatibility service deep link (its own
  // query params type/brand/q/item ride along in params).
  if (lower.startsWith('#/compatibility')) return navSnapshot({ tab: 'karambo', karamboPage: 'parts_compat', params });
  if (lower.startsWith('#/page/')) return navSnapshot({ tab: 'cms_page', cmsSlug: hashSegment(h, 7), params });
  if (lower.startsWith('#/account')) {
    const sub = lower.startsWith('#/account/') ? hashSegment(h, 10) : '';
    return navSnapshot({ tab: 'account', accountSubTab: sub || 'profile', params });
  }
  if (lower === '#store' || lower.startsWith('#/store')) return navSnapshot({ tab: 'search', params });
  if (lower.startsWith('#/search')) return navSnapshot({ tab: 'search', params });
  if (lower.startsWith('#/vip')) return navSnapshot({ tab: 'vip', params });
  if (lower.startsWith('#/checkout')) return navSnapshot({ tab: 'checkout', params });
  if (lower === '' || lower === '#' || lower === '#/' || lower.startsWith('#/?')) return navSnapshot({ tab: 'home', params });
  // Unknown/future tab: parse it back instead of dropping to home, so
  // hashForNavSnapshot's #/<tab> fallback round-trips.
  const seg = hashSegment(h, 2);
  if (seg) return navSnapshot({ tab: seg, params });
  return navSnapshot({ tab: 'home', params });
}

// Decide what a snapshot change should do to history.
// 'push'    — new in-app page: create a history entry Back can return from.
// 'replace' — first snapshot of the session: stamp it on the current entry
//             (deep links keep their URL; Back from here may exit, correct).
// 'skip'    — restoring from popstate, or no real change (re-render/dup).
export function hashMatchesNavSnapshot(snap, hash) {
  const target = hashForNavSnapshot(snap, hash);
  if (target === null) return true; // hash router already created the entry
  if (String(hash || '') === target) return true;
  // Equivalent spellings of the same page (#/account, #store, #/AlaaDB)
  // already created the entry via hash assignment — stamp, don't duplicate.
  return isNavHash(hash) && navSnapshotsEqual(navSnapshotFromHash(hash), snap);
}

export function decideNavPush({ prev, next, restoringKey, initialized, currentHash, currentStateHasNav }) {
  if (!next) return 'skip';
  if (restoringKey && restoringKey === navSnapshotKey(next)) return 'skip';
  if (!initialized) return 'replace';
  if (prev && navSnapshotsEqual(prev, next)) return 'skip';
  // Only filter/search params changed: replace the current entry so typing
  // in a filter never spams Back with one step per keystroke.
  if (prev && initialized) {
    const base = (x) => navSnapshotKey({ ...x, params: {} });
    if (base(prev) === base(next)) {
      const keys = new Set([...Object.keys(cleanNavParams(prev.params)), ...Object.keys(cleanNavParams(next.params))]);
      if ([...keys].every(k => FILTER_PARAM_KEYS.has(k))) return 'replace';
    }
  }
  // Navigation arrived via a hash assignment/link (#/sell, #/karambo?page=,
  // #/compatibility, #/page/x): that already pushed a history entry, so
  // stamp the snapshot onto it instead of pushing a duplicate dead entry.
  if (!currentStateHasNav && hashMatchesNavSnapshot(next, currentHash)) return 'replace';
  return 'push';
}

// A consumed modal sentinel left under a later navigation entry would be a
// dead Back press; skip over it in whichever direction the user is moving.
export function decideSentinelSkip({ sentinelIdx, lastIdx }) {
  if (typeof sentinelIdx !== 'number' || typeof lastIdx !== 'number') return 'pass';
  if (sentinelIdx < lastIdx) return 'back';
  if (sentinelIdx > lastIdx) return 'forward';
  return 'pass';
}

// Decide what a popstate means.
// 'modal'   — sentinel entry consumed: close top modal, stay on page.
// 'restore' — landed on an elzNav entry: restore its snapshot (Back/Fwd).
// 'hash'    — landed on a hash-router entry (#/sell/8 etc): hash router
//             owns it; only sync the tab, never kick home (PR #52).
// 'home'    — landed on a bare entry (initial load / external): sync home
//             unless already there, in which case Back may exit ('pass').
export function decidePopstate({ state, hash, currentSnap, modalOpen }) {
  if (modalOpen) return { kind: 'modal' };
  // Forward onto a consumed modal sentinel: nothing to do.
  if (state && typeof state === 'object' && state.hmSentinel) return { kind: 'pass', snap: currentSnap };
  const nav = state && typeof state === 'object' ? state.elzNav : null;
  if (nav && nav.snap) {
    return navSnapshotsEqual(nav.snap, currentSnap)
      ? { kind: 'pass', snap: nav.snap, idx: nav.idx }
      : { kind: 'restore', snap: nav.snap, idx: nav.idx };
  }
  if (isNavHash(hash) && String(hash || '') !== '' && String(hash || '') !== '#' && String(hash || '') !== '#/') {
    return { kind: 'hash', snap: navSnapshotFromHash(hash) };
  }
  if (currentSnap && (currentSnap.tab !== 'home' || currentSnap.portal === 'admin')) {
    return { kind: 'home', snap: navSnapshot({ tab: 'home' }) };
  }
  return { kind: 'pass', snap: navSnapshot({ tab: 'home' }) };
}

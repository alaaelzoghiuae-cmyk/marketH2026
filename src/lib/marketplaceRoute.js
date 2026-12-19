// Marketplace («بيع عندنا») hash routing helpers.
//
// Bug fixed 2026-12-19: opening a listing detail exited the marketplace.
// Two deterministic paths caused it:
//  1. Admin preview entered via #/sell?preview=1, but clicking a listing
//     rewrote the hash to #/sell/<id> (dropping ?preview=1), so the route
//     guard no longer recognised the preview and kicked the user home.
//  2. A fresh visitor deep-linking to #/sell/<id> was kicked home before
//     site settings finished loading (enableMarketplace still unknown),
//     and the hash was cleared so it never recovered after settings arrived.

export function isSellHash(hash) {
  return String(hash || '').toLowerCase().startsWith('#/sell');
}

// Hash-routed tabs navigate by fragment (#/sell -> #/sell/8). Chrome fires
// popstate for fragment navigation too, so the back-button sentinel must
// never treat a popstate landing on one of these hashes as a Back press:
// doing so ran setClientTab('home') on every listing-detail click
// (Ala, 2026-12-19, third report — proven by instrumented local run).
export function isHashRoutedTabHash(hash) {
  const h = String(hash || '').toLowerCase();
  return h.startsWith('#/sell') || h.startsWith('#/karambo') || h.startsWith('#/compatibility');
}

// Decide what the back-button sentinel should do on popstate.
// 'ignore'    — fragment navigation inside a hash-routed tab; router owns it.
// 'sync-home' — Back landed on the home hash while a hash-routed tab is
//               still active; run the back action once to sync the tab.
// 'action'    — genuine Back press against an armed sentinel.
// 'pass'      — nothing armed, nothing to sync; let history proceed.
export function backSentinelDecision({ hash, sentinelArmed }) {
  if (isHashRoutedTabHash(hash)) return 'ignore';
  const h = String(hash || '');
  if (!sentinelArmed) return (h === '' || h === '#' || h === '#/') ? 'sync-home' : 'pass';
  return 'action';
}

export function sellHashHasPreview(hash) {
  return /[?&]preview=1/.test(String(hash || ''));
}

// Preserve the admin-preview flag across in-marketplace navigation
// (list -> detail -> back) so the guard never loses the preview session.
export function sellDetailHash(publicId, currentHash) {
  const base = `#/sell/${publicId}`;
  return sellHashHasPreview(currentHash) ? `${base}?preview=1` : base;
}

export function sellListHash(currentHash) {
  return sellHashHasPreview(currentHash) ? '#/sell?preview=1' : '#/sell';
}

// Decide what the route guard should do for a #/sell* hash.
// Returns 'sell' (stay/open marketplace), 'wait' (settings not loaded yet —
// do not kick the visitor out), or 'home' (marketplace genuinely hidden).
export function sellRouteDecision({ hash, enableMarketplace, adminAuthenticated, sellAdminPreview, settingsSettled, sellSessionOpen }) {
  if (!isSellHash(hash)) return 'ignore';
  if (enableMarketplace) return 'sell';
  // Already inside the marketplace this session (list was rendered): a
  // detail click must never exit, even if a stale settings copy flips
  // enableMarketplace to false mid-session (Ala, 2026-12-19, after PR #50).
  if (sellSessionOpen) return 'sell';
  if (adminAuthenticated && (sellHashHasPreview(hash) || sellAdminPreview)) return 'sell';
  // Settings have not arrived from the server yet: enableMarketplace may
  // still turn out true. Never bounce a fresh visitor home in this window.
  if (!settingsSettled) return 'wait';
  return 'home';
}

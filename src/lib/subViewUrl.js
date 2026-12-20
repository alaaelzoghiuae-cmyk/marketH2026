import { useEffect, useRef, useState } from 'react';
import { cleanNavParams, hashForNavSnapshot, hashQueryParams, navSnapshotFromHash } from './navHistory.js';

// Sub-view URL state (Ala, 2026-12-20 «صلح كل حاجة»): every sub-page —
// product/phone/store detail, sub-tabs, filters — carries its state in the
// hash query (or admin path segment), so refresh/share stays put and
// Back/Forward step through sub-views like pages.
//
// Writes go through history directly (push for page-like changes, replace
// for filter typing) and stamp the elzNav snapshot params/sub so App's
// popstate restore and nav-push effect stay in agreement — no duplicate
// entries, no loops. External changes (Back/Forward, hash link, App
// restore) arrive via popstate/hashchange/'elz:subview' and sync state.

export function currentSubParams() {
  try { return hashQueryParams(window.location.hash || ''); } catch { return {}; }
}

function writeHash(newHash, { push = true, sub } = {}) {
  try {
    const cur = window.location.hash || '';
    if (cur === newHash) return false;
    const state = window.history.state || {};
    const nav = state.elzNav;
    let nextState = state;
    if (nav && nav.snap) {
      const snap = { ...nav.snap, params: hashQueryParams(newHash) };
      if (sub !== undefined) snap.sub = sub;
      nextState = { ...state, elzNav: { ...nav, snap } };
    }
    const url = window.location.pathname + window.location.search + newHash;
    if (push) window.history.pushState(nextState, '', url);
    else window.history.replaceState(nextState, '', url);
    window.dispatchEvent(new CustomEvent('elz:subview', { detail: { hash: newHash } }));
    return true;
  } catch { return false; }
}

// Set/remove one query param in the current hash, preserving the route.
export function setSubParam(key, value, { push = true } = {}) {
  try {
    const snap = navSnapshotFromHash(window.location.hash || '');
    const params = { ...snap.params };
    if (value === null || value === undefined || value === '' || value === false) delete params[key];
    else params[key] = String(value);
    const nextSnap = { ...snap, params: cleanNavParams(params) };
    let hash = hashForNavSnapshot(nextSnap, window.location.hash || '');
    if (hash === null) {
      // Hash-router-owned route (#/sell/<id>, #/compatibility): edit query in place.
      const cur = window.location.hash || '';
      const base = cur.split('?')[0];
      const qs = new URLSearchParams(cur.split('?')[1] || '');
      if (params[key]) qs.set(key, params[key]); else qs.delete(key);
      hash = base + (qs.toString() ? `?${qs.toString()}` : '');
    }
    return writeHash(hash, { push });
  } catch { return false; }
}

export function setSubParams(patch, { push = false } = {}) {
  try {
    const snap = navSnapshotFromHash(window.location.hash || '');
    const params = { ...snap.params };
    for (const [k, v] of Object.entries(patch || {})) {
      if (v === null || v === undefined || v === '' || v === false) delete params[k];
      else params[k] = String(v);
    }
    const hash = hashForNavSnapshot({ ...snap, params: cleanNavParams(params) }, window.location.hash || '');
    if (hash === null) return false;
    return writeHash(hash, { push });
  } catch { return false; }
}

// Admin sub-tab as path segment: #/AlaaDB/<tab>/<sub>[/<sub2>]
export function currentAdminSub() {
  try { return navSnapshotFromHash(window.location.hash || '').sub || ''; } catch { return ''; }
}
export function setAdminSub(sub, { push = true } = {}) {
  try {
    const snap = navSnapshotFromHash(window.location.hash || '');
    if (snap.portal !== 'admin') return false;
    const hash = hashForNavSnapshot({ ...snap, sub: sub || '' }, window.location.hash || '');
    return writeHash(hash, { push, sub: sub || '' });
  } catch { return false; }
}

function useExternalSync(read, apply) {
  const readRef = useRef(read); readRef.current = read;
  const applyRef = useRef(apply); applyRef.current = apply;
  useEffect(() => {
    const on = () => applyRef.current(readRef.current());
    window.addEventListener('popstate', on);
    window.addEventListener('hashchange', on);
    window.addEventListener('elz:subview', on);
    return () => {
      window.removeEventListener('popstate', on);
      window.removeEventListener('hashchange', on);
      window.removeEventListener('elz:subview', on);
    };
  }, []);
}

// [value, setValue] bound to ?key= in the hash. defaultValue = absent param.
// valid: optional array; invalid URL values fall back to default honestly.
export function useSubParam(key, defaultValue = '', { valid = null, push = true } = {}) {
  const read = () => {
    const v = currentSubParams()[key];
    if (v === undefined) return defaultValue;
    if (valid && !valid.includes(v)) return defaultValue;
    return v;
  };
  const [value, setValueState] = useState(read);
  const valueRef = useRef(value); valueRef.current = value;
  useExternalSync(read, (v) => { if (v !== valueRef.current) setValueState(v); });
  const setValue = (v) => {
    const next = typeof v === 'function' ? v(valueRef.current) : v;
    setValueState(next);
    setSubParam(key, next === defaultValue ? '' : next, { push });
  };
  return [value, setValue];
}

// Admin sub-tab bound to the path segment after the admin tab.
export function useAdminSubTab(defaultValue, { valid = null } = {}) {
  const read = () => {
    const v = currentAdminSub().split('/')[0] || '';
    if (!v) return defaultValue;
    if (valid && !valid.includes(v)) return defaultValue;
    return v;
  };
  const [value, setValueState] = useState(read);
  const valueRef = useRef(value); valueRef.current = value;
  useExternalSync(read, (v) => { if (v !== valueRef.current) setValueState(v); });
  const setValue = (v) => {
    const next = typeof v === 'function' ? v(valueRef.current) : v;
    setValueState(next);
    setAdminSub(next === defaultValue ? '' : next, { push: true });
  };
  return [value, setValue];
}


// Server-issued customer session token store for ELZOGHBI MARKET.
// Keeps customer passwords out of localStorage while letting every customer
// server RPC (orders, profile, wishlist, addresses, devices, returns, sourcing)
// authenticate reliably under strict Supabase RLS.

const SESSION_KEY = 'elzoghbi_client_session_v1';
const _listeners = new Set();

function emit(session) {
  _listeners.forEach((fn) => {
    try {
      fn(session);
    } catch {
      // ignore listener errors
    }
  });
}

export function readClientSession() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.clientId && parsed.token) {
      return parsed;
    }
  } catch {
    // ignore parse error
  }
  return null;
}

export function saveClientSession({ clientId, token, phone = '' }) {
  if (typeof window === 'undefined' || !clientId || !token) return null;
  const session = {
    clientId: String(clientId),
    token: String(token),
    phone: String(phone || ''),
    savedAt: Date.now(),
  };
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage quota errors
  }
  emit(session);
  return session;
}

export function clearClientSession() {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
  emit(null);
}

/**
 * Returns the server-issued session token for `clientObj`, with a graceful
 * fallback to `clientObj.password` only if SQL 50 has not been run yet.
 */
export function getClientAuthSecret(clientObj) {
  const s = readClientSession();
  if (s && s.token) {
    if (!clientObj || !clientObj.id || String(s.clientId) === String(clientObj.id)) {
      return s.token;
    }
  }
  return String(clientObj?.password || '');
}

export function onClientSessionChange(callback) {
  if (typeof callback !== 'function') return () => {};
  _listeners.add(callback);
  const onStorage = (ev) => {
    if (ev.key === SESSION_KEY) {
      callback(readClientSession());
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }
  return () => {
    _listeners.delete(callback);
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}


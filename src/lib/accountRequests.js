// Single source of truth for account-request pending state + approval
// password. Ala's rules (2026-12-19): normal customers register and log
// in immediately with NO admin review; review/approval is shops only.
// The password a trader set at signup is preserved exactly on approval.
export const normalizePhoneKey = (p) =>
  String(p || '').replace(/[^0-9]/g, '').replace(/^20(?=1[0-9]{9}$)/, '').replace(/^0(?=1[0-9]{9}$)/, '');

// A request is genuinely pending only while status='pending' AND no
// active client account already exists for its phone. The second half
// kills the stale badge Ala saw: account approved + visible in the
// directory while the pending banner/sidebar/dock still counted it
// (stale local copy / data-json status lagging the status column).
export function isPendingAccountRequest(req, clients = []) {
  if (!req || req.status !== 'pending') return false;
  if (req.accountCategory === 'password_reset') return false;
  const phone = normalizePhoneKey(req.phone);
  if (phone && (clients || []).some((c) => c && normalizePhoneKey(c.phone) === phone)) return false;
  return true;
}

export function pendingAccountRequests(requests = [], clients = []) {
  return (requests || []).filter((r) => isPendingAccountRequest(r, clients));
}

export function pendingAccountRequestCount(requests = [], clients = []) {
  return pendingAccountRequests(requests, clients).length;
}

// Password used when approving: exactly what the trader typed at
// signup (requestedPassword). A generated fallback is only for legacy
// requests that carry no password at all.
export function approvalPasswordForRequest(req, fallback = '') {
  const own = String(req?.requestedPassword || req?.requested_password || req?.password || '');
  return own || fallback;
}

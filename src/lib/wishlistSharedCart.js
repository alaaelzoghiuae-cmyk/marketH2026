// Wishlist + shared-cart RPC helpers — tiny and eager (used at boot for
// shared-cart deep links and on login for wishlist sync) so App never has
// to pull the whole StorefrontFeaturesSuite chunk for three RPC calls.
import { recordNetworkEgress, estimateJsonBytes } from './egressTelemetry.js';

async function callSbRpc(sbUrl, sbKey, fnName, payload) {
  const base = String(sbUrl || '').replace(/\/+$/, '');
  if (!base || !sbKey) return { ok: false, error: 'Supabase غير مهيأ' };
  const res = await fetch(`${base}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: {
      apikey: sbKey,
      Authorization: `Bearer ${sbKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload || {}),
  });
  const data = await res.json().catch(() => null);
  recordNetworkEgress(`rpc:${fnName}`, estimateJsonBytes(data));
  if (!res.ok) return { ok: false, error: data?.message || `HTTP ${res.status}` };
  return data || { ok: true };
}

// Cloud Wishlist Sync helper (Feature #6)
export async function syncClientWishlistToServer(sbUrl, sbKey, client, partIds) {
  if (!client?.id) return { ok: false };
  return callSbRpc(sbUrl, sbKey, 'client_sync_wishlist', {
    p_client_id: String(client.id),
    p_part_ids: Array.isArray(partIds) ? partIds.map(String) : [],
    p_client_phone: client.phone || '',
    p_client_password: client.password || '',
  });
}

export async function fetchClientWishlistFromServer(sbUrl, sbKey, client) {
  if (!client?.id) return { ok: false, part_ids: [] };
  return callSbRpc(sbUrl, sbKey, 'client_get_wishlist', {
    p_client_id: String(client.id),
    p_client_phone: client.phone || '',
    p_client_password: client.password || '',
  });
}

export async function fetchSharedCartByCode(sbUrl, sbKey, code) {
  return callSbRpc(sbUrl, sbKey, 'get_shared_cart', { p_code: String(code || '').trim() });
}

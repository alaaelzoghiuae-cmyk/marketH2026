import assert from 'node:assert';
import fs from 'node:fs';

const api = fs.readFileSync(new URL('../api/marketplace.js', import.meta.url), 'utf8');
const sql = fs.readFileSync(new URL('../sql/55_marketplace_no_service_key.sql', import.meta.url), 'utf8');

// No service-role dependency and no internal env names leaked to customers
assert.ok(!api.includes('SERVICE_ROLE'), 'api must not require service role key');
assert.ok(!/error:\s*'[^']*(SUPABASE_|_KEY|env)/.test(api), 'no internal names in customer errors');
assert.ok(api.includes('خدمة إعلانات البيع بتتجهز'), 'friendly not-ready message');

// Submission goes through the v2 RPC with validated image
assert.ok(api.includes("rpc('mp_submit_listing_v2'"));
assert.ok(api.includes('validateImageDataUrl(body.image)'));

// SQL: pending forced server-side, identity verified, no anon table writes
assert.ok(sql.includes("'pending_review'"), 'status forced pending_review');
assert.ok(sql.includes('_mp_client_by_credentials'), 'password verified server-side');
assert.ok(sql.includes('mp_seller_sessions'), 'hashed seller sessions');
assert.ok(sql.includes('too_many_pending') && sql.includes('duplicate_listing'));
assert.ok(sql.includes('marketplace_public_listings'), 'public view created');
assert.ok(!/GRANT\s+(INSERT|UPDATE|DELETE)[^;]*marketplace_listings[^;]*TO\s+anon/i.test(sql),
  'anon must not write listings directly');
assert.ok(sql.includes("status='published'"), 'public view published only');

console.log('marketplace_submit_2026_12_19_test: OK');

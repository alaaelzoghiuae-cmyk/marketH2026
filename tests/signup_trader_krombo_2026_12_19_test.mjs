// Regression tests for Ala's 2026-12-19 reports:
// 1) customer signup failed (pgcrypto search_path — SQL 54),
// 2) trader password changed on approval,
// 3) pending-request badge stayed after approval,
// 4) two Krombo sidebar entries duplicated.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { isPendingAccountRequest, pendingAccountRequestCount, approvalPasswordForRequest } from '../src/lib/accountRequests.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

// 3) Pending only while truly pending and no account exists for phone.
const req = { id: 'req_1', status: 'pending', phone: '01223336699', accountCategory: 'shop' };
assert.equal(isPendingAccountRequest(req, []), true);
assert.equal(isPendingAccountRequest(req, [{ phone: '01223336699' }]), false, 'approved account exists -> not pending');
assert.equal(isPendingAccountRequest(req, [{ phone: '+201223336699' }]), false, 'country-code variant matches');
assert.equal(isPendingAccountRequest({ ...req, status: 'approved' }, []), false);
assert.equal(isPendingAccountRequest({ ...req, accountCategory: 'password_reset' }, []), false);
assert.equal(pendingAccountRequestCount([req, { ...req, id: 'req_2', phone: '01000000001' }], [{ phone: '01223336699' }]), 1);

// 2) Trader's own password wins over any generated fallback.
assert.equal(approvalPasswordForRequest({ requestedPassword: 'myOwnPass9' }, 'ELZ1234'), 'myOwnPass9');
assert.equal(approvalPasswordForRequest({ requested_password: 'snakePass9' }, 'ELZ1234'), 'snakePass9');
assert.equal(approvalPasswordForRequest({}, 'ELZ1234'), 'ELZ1234', 'fallback only when none set');
const adminClients = read('../src/sections/AdminClients.jsx');
assert.ok(adminClients.includes('approvalPasswordForRequest(req,'), 'approval modal seeds trader password');
assert.ok(adminClients.includes('pendingAccountRequests(accountRequests, clients)'), 'banner uses shared pending logic');

// 4) One Krombo sidebar entry, unified panel, both panels preserved.
const adminMain = read('../src/sections/AdminMain.jsx');
assert.ok(!adminMain.includes("id: 'krombo_platform',"), 'no second Krombo sidebar entry');
assert.ok(adminMain.includes('KromboUnifiedPanel'), 'unified Krombo panel exists');
assert.ok(adminMain.includes('renderTools') && adminMain.includes('renderPlatform'), 'both Krombo panels preserved');
assert.ok(adminMain.includes('pendingAccountRequestCount(accountRequests, clients)'), 'badges use shared pending logic');

// 1) SQL 54 fixes pgcrypto search_path for the three token functions.
const sql54 = read('../sql/54_fix_customer_signup_pgcrypto_search_path.sql');
for (const fn of ['register_client_account', 'client_login_v2', 'client_change_password']) {
  assert.ok(sql54.includes(fn), `SQL 54 covers ${fn}`);
}
assert.ok(sql54.includes('search_path = public, extensions, pg_temp'), 'SQL 54 adds extensions to search_path');

console.log('signup_trader_krombo_2026_12_19_test: all passed');

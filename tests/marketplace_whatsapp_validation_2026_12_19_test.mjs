import assert from 'node:assert';
import { normalizePhone, validateListingPayload, buildWhatsAppUrl } from '../api/_lib/marketplaceValidate.js';

const EG = '201012345678';
const AE = '971503051127';

// Egyptian formats
for (const [s, expected] of [['01012345678', EG], ['01112345678', '201112345678'],
  ['01212345678', '201212345678'], ['01512345678', '201512345678'],
  ['+201012345678', EG], ['+20 101 234 5678', EG], ['+20-101-234-5678', EG],
  ['00201012345678', EG], ['0020 101 234 5678', EG], ['+20 0101 234 5678', EG],
  ['(010) 1234 5678', EG], ['٠١٠١٢٣٤٥٦٧٨', EG], ['۰۱۰۱۲۳۴۵۶۷۸', EG]]) {
  assert.equal(normalizePhone(s), expected, `EG format: ${s}`);
}

// UAE / international formats (Ala's own WhatsApp is +971)
for (const s of ['+971503051127', '+971 50 305 1127', '+971-50-305-1127',
  '00971503051127', '00971 50 305 1127', '971503051127', '0503051127',
  '050 305 1127', '+971 050 305 1127', '+٩٧١٥٠٣٠٥١١٢٧']) {
  assert.equal(normalizePhone(s), AE, `UAE format: ${s}`);
}
assert.equal(normalizePhone('+44 7412 835581'), '447412835581', 'UK intl');
assert.equal(normalizePhone('+966 55 123 4567'), '966551234567', 'Saudi intl');
assert.equal(normalizePhone('00966 055 123 4567'), '966551234567', 'Saudi trunk 0');

// Clearly invalid numbers stay rejected
for (const s of ['', '123', '010123', 'abcdefghij', '0101234567a',
  '1111111111', '+20 131 234 5678', '01312345678', '+971 50 305',
  '++971503051127', '+', '010123456789']) {
  assert.equal(normalizePhone(s), null, `invalid rejected: ${s}`);
}

// Ala's rule: submission is NEVER blocked on number format — imperfect
// numbers are accepted as entered for admin to fix before approving.
const imperfect = validateListingPayload({ contact_phone: '123' }, { partial: true });
assert.equal(imperfect.ok, true, 'imperfect number does not block submission');
assert.equal(imperfect.value.contact_phone, '123', 'kept as entered for admin fix');
const empty = validateListingPayload({ contact_phone: '   ' }, { partial: true });
assert.equal(empty.ok, false, 'empty number still required');
const good = validateListingPayload({ contact_phone: '+971 50 305 1127' }, { partial: true });
assert.equal(good.ok, true);
assert.equal(good.value.contact_phone, AE, 'stored normalized when possible');

// Admin can edit phone/brand/model in dashboard, persisted server-first
import fs from 'node:fs';
const adminUi = fs.readFileSync(new URL('../src/sections/AdminMarketplace.jsx', import.meta.url), 'utf8');
const api = fs.readFileSync(new URL('../api/marketplace.js', import.meta.url), 'utf8');
const sql56 = fs.readFileSync(new URL('../sql/56_marketplace_edit_contact_phone.sql', import.meta.url), 'utf8');
assert.ok(adminUi.includes('contact_phone: r.contact_phone'), 'admin edit form loads phone');
assert.ok(adminUi.includes("['brand', 'الماركة']") && adminUi.includes("['model', 'الموديل']"), 'admin edits brand/model');
assert.ok(api.includes('updates.contact_phone = normalizePhone(rawPhone) || rawPhone'), 'JWT admin edit persists phone');
assert.ok((sql56.match(/contact_phone=CASE/g) || []).length === 2, 'SQL56 seller+admin RPCs persist phone');
const url = buildWhatsAppUrl({ phone: '0503051127', title: 'iPhone 13', publicId: 1, price: 20000 });
assert.ok(url.startsWith(`https://wa.me/${AE}?text=`), 'wa.me link normalized');

console.log('marketplace_whatsapp_validation_2026_12_19_test: OK');

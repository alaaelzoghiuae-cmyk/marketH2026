import assert from 'node:assert';
import fs from 'node:fs';
const api = fs.readFileSync(new URL('../api/marketplace.js', import.meta.url), 'utf8');
const sql = fs.readFileSync(new URL('../sql/57_marketplace_optional_fields_nullable.sql', import.meta.url), 'utf8');
// Optional fields blank must not reach RPC as null (live 23502 root cause)
assert.ok(api.includes("v.value.defects = v.value.defects ||"), 'defects default filled');
assert.ok(api.includes("v.value.description = v.value.description ||"), 'description default filled');
assert.ok(api.includes("v.value.area = v.value.area ||"), 'area default filled');
// PG constraint errors map to specific friendly message, not generic
assert.ok(api.includes("'23502'"), '23502 mapped');
assert.ok(sql.includes('DROP NOT NULL'), 'sql57 relaxes columns');
console.log('marketplace_submit_notnull_2026_12_19_test: OK');

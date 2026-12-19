// Regression: Ala 2026-12-19 — marketplace («إعلانات بيع الموبايلات (السوق)»)
// showed badge «مخفي» but he could not control visibility from that section
// nor find where customers see it. Toggle + preview live in the section,
// customer entry point appears only when enabled, admin preview while hidden.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');

const adminMp = read('../src/sections/AdminMarketplace.jsx');
assert.ok(adminMp.includes('saveSiteSettingsImmediate((prev) => ({ ...prev, enableMarketplace: nextVisible }))'), 'toggle persists server-first via settings saver');
assert.ok(adminMp.includes("mpVisible ? 'ظاهر' : 'مخفي'"), 'state label matches sidebar badge wording');
assert.ok(adminMp.includes('/#/sell?preview=1'), 'admin preview link while hidden');
assert.ok(adminMp.includes('شريط خدمات كرومبو'), 'explains where customers see it');

const adminMain = read('../src/sections/AdminMain.jsx');
assert.ok(adminMain.includes("badge: siteSettings?.enableMarketplace ? 'ظاهر' : 'مخفي'"), 'sidebar badge syncs ظاهر/مخفي');
assert.ok(adminMain.includes('siteSettings={siteSettings} saveSiteSettingsImmediate={saveSiteSettingsImmediate}'), 'section receives settings + saver');

const storefront = read('../src/sections/Storefront.jsx');
assert.ok(storefront.includes("ctx.siteSettings?.enableMarketplace && ("), 'Krombo bar sell chip gated on enableMarketplace');
assert.ok(storefront.includes('بيع عندنا'), 'customer entry label present');

const app = read('../src/App.jsx');
assert.ok(app.includes('adminAuthenticated && sellAdminPreview'), 'hidden marketplace renders only for admin preview');
assert.ok(app.includes("setClientTab('home')"), 'customers still redirected home when hidden (PR #33)');

console.log('marketplace visibility tests passed');

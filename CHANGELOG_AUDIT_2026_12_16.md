# ELZOGHBI MARKET — Audit & Section 8 Implementation Changelog (2026-12-16)

Base commit: `807eabe` (merge of PR #31)  
Build result: `vite build` passed (9.45s) · Test suite: **62/62 passed** across 7 suites.

## Section 1 — Sync & Dashboard
- `src/App.jsx` (**1.1**): Added live customer-tab server-version sync (`storage` listener for `elzoghbi_cache_vers_bust_v1`, `visibilitychange` refresh, and lightweight 45s `get_cache_versions()` poll) so price/stock/settings edits reach open customer tabs without manual refresh.
- `src/App.jsx` (**1.2**): Guarded `spare_parts.compatible_models` in `toSnakeCaseRow` so partial `sbUpsert` payloads never overwrite un-fetched `compatible_models` with `[]`.
- `src/App.jsx` (**1.8**): Added collision-safe 3-char random suffix to `referralCode` (`REF-${cleanPhone.slice(-5)}-${rand3}`) to eliminate duplicate-code collisions across users sharing last 5 phone digits.
- `src/lib/storeConfig.js` & `src/sections/AdminClients.jsx` (**1.9, 1.10**): Added `detectDuplicatePhoneClients()` and `detectTestAccountRows()` + safe Admin Data Hygiene banner in `AdminClients.jsx` (merge duplicate phones preserving wallet balance; clean `cli_LIVE_*` / `req_LIVE_*` / `TEST_*` rows with explicit confirmation — zero silent deletes).

## Section 2 — Prices & Karambo
- `api/karambo-live.js` (**2.1**): Extended `isUnreleasedPhone()` to reject unreleased `iPhone Air 2+` generations; verified family token, exact bidirectional variant matching, and category floors (`iPhone Air 2 = 2,490 EGP` impossible; covered by regression test).
- `api/karambo-live.js`, `src/components/KaramboLiveMarketViews.jsx`, `src/components/KaramboLiveGuideView.jsx` (**2.2**): Preserved `taxIncluded`/`priceBeforeTax`/`taxPct` when `fetchPriceMulti` falls back to `cheapest` offer; added double-tax guards in Radar & Live Guide views checking `taxIncluded`, `isUsed`, and `TAX_PAID_RE`.
- `api/karambo-live.js` (**2.3**): Enforced `saneIphoneCeilingEgp(query)` directly inside `pickBestPhonePriceHit()` so implausible iPhone prices (e.g., `274,092 EGP`) are rejected before rendering in detail, radar, or advisor.
- `api/karambo-live.js`, `src/components/EgyptPriceReveal.jsx` (**2.4**): Replaced unbounded Stage-2 `Promise.allSettled` (3.8s) with a 2.2s hard `Promise.race` budget + 2.1s per-probe timeouts for faster Egypt price lookup.

## Section 3 — Images & Storage
- `src/App.jsx`, `src/lib/storeConfig.js` (**3.1**): Updated `processAndUploadImage()` so `folder === 'ads'` retains existing behavior (Hard Rule 7) while product/model/brand/avatar images NEVER upload to Supabase Storage `product-images` bucket — routing to configured external photo host or external `https://` URLs only. Added `validateExternalImageUrl()` blocking `supabase.co/storage` URLs.

## Section 4 — Security & Accounts
- `sql/51_gemini_full_audit_2026_12_16.sql` (**4.2**): Added `pgcrypto` symmetric encryption at rest (`clients.password_enc` + `private_app_keys` inaccessible to `anon`/`authenticated`) while preserving full admin password visibility/control (Hard Rule 4).
- `src/sections/AdminClients.jsx` (**4.4**): Replaced blind one-tap password-reset approval with a prominent call-to-verify security warning, direct `tel:` verification link next to the customer's registered phone, and mandatory confirmation gate before approving any caller-chosen password.
- `src/App.jsx`, `sql/51_gemini_full_audit_2026_12_16.sql`, `tests/v92_compatibility_and_upgrade_test.mjs` (**4.6**): Stopped visitor boot fetches of `promo_codes` table (admin-only; visitors validate exclusively via `validate_promo_code` RPC), removed anon direct `app_state_sync` reads/writes for `visit_stats` (RPC-only), and paired with SQL 51 RLS policy drops.

## Section 5 — Catalog & Compatibility
- `src/components/AdminModelMapper.jsx`, `src/lib/storeConfig.js`, `src/sections/AdminMain.jsx` (**5.2**): Built the Model Mapping Tool (`model_mapper` tab) detecting category-named models (`detectCategoryNamedModels`), supporting single/bulk brand & type assignment, diff preview, and server-first save without guessing.
- `src/lib/compatibilityEngine.js` (**5.3**): Exported `normalizeModelKey()` and added `dedupeCompatibilityEntries()` to prevent duplicate entries on future CSV/JSON imports (compatible before and after SQL 49).

## Section 6 — Services & Krombo Platform
- `src/components/AdminLaunchControlSuite.jsx` (**6.2**): Added `enableBudgetService` dashboard toggle (default OFF) for «على قد ميزانيتك».
- `api/cron-health.js`, `src/components/AdminLaunchControlSuite.jsx` (**6.3**): Added optional server cron endpoint (disabled until `CRON_SECRET` is configured) and dashboard-triggered live Health Check panel.

## Section 8 — Pending Decisions Implemented
- **8.1 Installments**: `src/lib/storeConfig.js` (`computePartnerInstallments`), `src/components/GrowthWidgets.jsx` (`InstallmentPreviewBox`), `src/sections/ProductModals.jsx`, `src/components/AdminLaunchControlSuite.jsx` (`AdminInstallmentPartnersPanel`). Hidden until ≥1 active partner exists; full total-cost disclosure.
- **8.2 Price-Drop Notifications**: `sql/51_gemini_full_audit_2026_12_16.sql` (`trg_spare_parts_price_drop` trigger firing strictly on `NEW.base_price < OLD.base_price`) + `GrowthWidgets.jsx` (`PriceDropAlertBox`) + `AdminEngagementAndOpsHub.jsx` manual `wa.me` queue.
- **8.3 Dashboard Reshape**: `src/sections/AdminMain.jsx` reorganized into 6 job-based groups (every existing tab preserved, ≤2 clicks):
  1. **الطلبات والمبيعات**: `overview` (moved from top), `orders`, `cart_recovery` (new), `sourcing`, `returns`, `ops_intelligence` (moved from top), `reports` (moved from top)
  2. **الكتالوج والمخزون**: `catalog`, `model_mapper` (new), `parts_compat`, `quick_stock`, `ai_product_sourcing`, `restock_alerts`
  3. **الأسعار والعروض**: `smart_pricing` (moved from Catalog), `launch_repricing` (new), `flash_offers` (new), `installments` (new), `promos` (moved from Marketing), `groups` (moved from Settings)
  4. **الخدمات ومنصة كرومبو**: `karambo`, `krombo_platform`, `lost_phones_admin`, `marketplace`
  5. **العملاء والتفاعل**: `clients` (moved from Settings), `engagement_hub` (moved from Marketing)
  6. **الإعدادات والواجهة والنظام**: `storefront_cms`, `showcase_picker` (new), `site_control`, `feature_flags`, `site_settings`, `launch_integrations` (new), `version_history`, `schema`, `team`
- **8.4 Single-Source WhatsApp**: `src/lib/storeConfig.js` (`getStoreWhatsappNumber`, `buildStoreWhatsappUrl`), `src/sections/Modals.jsx`, `src/components/AdminLaunchControlSuite.jsx` (syncs `whatsappNumber`, `contactWhatsapp`, `storeWhatsapp`, and `footerConfig.whatsappUrl` server-first).
- **8.5 Marketplace**: Gated behind `siteSettings.enableMarketplace` (default `false` / HIDDEN) in `AdminIntegrationsAndLaunchPanel` + status badge in `AdminMain.jsx`.
- **8.6 Showcase Picker**: `AdminShowcasePickerPanel` with product search, drag-and-drop + arrow reorder, dark/light live preview, and server-first save.
- **8.7 Product Costs & Margins**: `computeMarginInfo()` in `src/lib/storeConfig.js` + `SmartPricingEngine.jsx` (dashboard-only, `cost_price` excluded from `TABLE_LIGHT_COLUMNS`).
- **8.8 Demo Banners & Bulk Repricing**: `AdminLaunchBannersAndRepricingPanel` + `computeBulkRepricePreview()` with brand/category filters, % or fixed EGP, rounding, preview diff, confirmation, and audit log.
- **8.9 Order Totals Consistency**: `src/lib/orderTotals.js` (`computeOrderTotals`, `reconcileOrderTotals`) + automated reconciliation test.
- **8.10 WhatsApp Cart Recovery**: `AdminCartRecoveryPanel` + `sql/51` `abandoned_carts` table (manual `wa.me` with cart summary, mark contacted/recovered).
- **8.11 Bundle Builder**: `CustomerBundleBuilderModal` (`src/components/StorefrontLaunchWidgets.jsx`) + `evaluateBundleSelection()` (`src/lib/storeConfig.js`) with Section 5 compatibility check, per-item stock check, and bundle discount rules.
- **8.12 Photo Reviews**: `isExternalPhotoHostConfigured()`, `validateExternalImageUrl()`, and `AdminIntegrationsAndLaunchPanel` external photo host settings (disabled until configured, zero Supabase Storage).
- **8.13 Flash Offers**: `AdminFlashOffersPanel`, `FlashOfferBadgeAndTimer`, `evaluateFlashOffer()`, `getActiveFlashPriceForPart()`, and `sql/51` `flash_offers` + `active_flash_offers` server-side auto-expire view.
- **8.14 Push Notifications**: `src/lib/webPushClient.js`, `api/push-subscribe.js`, `public/sw.js` push listener, `WebPushOptInBanner`, `AdminIntegrationsAndLaunchPanel`, and `sql/51` `web_push_subscriptions`.
- **8.15 OTP Login**: `api/otp-auth.js` (provider-agnostic: Twilio/Vonage/Unifonic/Webhook, disabled until configured) + `AdminIntegrationsAndLaunchPanel` settings (existing password login untouched).
- **8.16 Lost Phones Launch Readiness**: Kept behind `INTERNAL` gate + authored `docs/LOST_PHONES_LEGAL_REVIEW_EGYPT.md` covering Egyptian Law No. 151/2020, Law No. 175/2018, Penal Code, and NTRA/police boundaries.
- **8.17 Google Places Connection Readiness**: Server-side proxy (`api/store-reviews-live.js` reading `GOOGLE_PLACES_API_KEY` env) + live status check in `AdminIntegrationsAndLaunchPanel`; `zeroKeyMode` fallbacks remain active until key is added.

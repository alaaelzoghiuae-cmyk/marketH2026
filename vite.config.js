import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
import gsmarenaHandler from './api/gsmarena.js'
import aiSourcingHandler from './api/ai-sourcing.js'
import karamboLiveHandler from './api/karambo-live.js'
import storeReviewsLiveHandler from './api/store-reviews-live.js'
import wearablesHandler from './api/wearables.js'
import trustCheckHandler from './api/trust-check.js'
import notifyHandler from './api/notify.js'
import marketplaceHandler from './api/marketplace.js'

/**
 * Local Dev API Middleware so all Vercel /api/* endpoints work LIVE
 * directly inside `npm run dev` and `npm run preview`.
 */
function localVercelApiPlugin() {
  const attach = (middlewares) => {
    const routes = {
      '/api/gsmarena': gsmarenaHandler,
      '/api/karambo-live': karamboLiveHandler,
      '/api/store-reviews-live': storeReviewsLiveHandler,
      '/api/wearables': wearablesHandler,
      '/api/trust-check': trustCheckHandler,
      '/api/ai-sourcing': aiSourcingHandler,
      '/api/notify': notifyHandler,
      '/api/marketplace': marketplaceHandler
    };
    middlewares.use(async (req, res, next) => {
      const parsed = new URL(req.url || '/', 'http://localhost');
      const handler = routes[parsed.pathname];
      if (!handler) return next();

      req.query = Object.fromEntries(parsed.searchParams.entries());
      if (req.method === 'POST' || req.method === 'PUT') {
        const chunks = [];
        let size = 0;
        let tooBig = false;
        for await (const ch of req) {
          size += ch.length;
          if (size > 15 * 1024 * 1024) { tooBig = true; break; }
          chunks.push(ch);
        }
        if (tooBig) {
          res.statusCode = 413;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: false, error: 'payload too large' }));
          return;
        }
        const raw = Buffer.concat(chunks).toString('utf8');
        try { req.body = raw ? JSON.parse(raw) : {}; } catch { req.body = {}; }
      } else {
        req.body = {};
      }
      res.status = (code) => { res.statusCode = code; return res; };
      res.json = (obj) => {
        if (!res.getHeader('Content-Type')) res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify(obj));
        return res;
      };
      try {
        await handler(req, res);
      } catch (err) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, error: err?.message || 'Local API error' }));
      }
    });
  };
  return {
    name: 'local-vercel-api',
    configureServer(server) { attach(server.middlewares); },
    configurePreviewServer(server) { attach(server.middlewares); }
  };
}

export default defineConfig({
  plugins: [react(), localVercelApiPlugin()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  build: {
    target: 'es2020',
    cssCodeSplit: true,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(rawId) {
          const id = rawId.replace(/\\/g, '/');
          if (id.includes('node_modules')) {
            if (id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('@radix-ui')) return 'vendor-radix';
            if (id.includes('react-dom') || id.includes('/react/') || id.includes('scheduler')) return 'vendor-react';
            if (id.includes('html2canvas') || id.includes('jspdf') || id.includes('dompurify')) return 'vendor-pdf';
            return 'vendor-libs';
          }
          // Shared lightweight runtime/config/data/widgets in core
          if (
            id.includes('/src/data/karamboConfig') ||
            id.includes('/src/data/constants') ||
            id.includes('/src/orCatalogData') ||
            id.includes('/src/context/') ||
            id.includes('/src/i18n') ||
            id.includes('/src/components/widgets') ||
            id.includes('/src/components/QuickServices') ||
            id.includes('/src/components/AdsShowcase') ||
            id.includes('/src/components/AppleAds') ||
            id.includes('/src/components/AppleStore') ||
            (id.includes('/src/components/ui/') && !id.includes('/ui/dialog') && !id.includes('/ui/input')) ||
            id.includes('/src/components/ChunkErrorBoundary') ||
            id.includes('/src/components/SectionErrorBoundary') ||
            // kromboPlatform hydrates feature flags at boot, so it is core —
            // assigning it to chunk-karambo forced every visitor to preload
            // the whole Karambo chunk on the home page.
            id.includes('/src/lib/kromboPlatform') ||
            // Lazy-only libs stay out of core (shared chunk among lazy
            // importers only); everything else in lib/ is boot code.
            (id.includes('/src/lib/') &&
              !id.includes('accessoryMatch') &&
              !id.includes('accountRequests') &&
              !id.includes('imageCompress') &&
              !id.includes('notificationTime') &&
              // adminControlCenter is admin-only now (boot theme/CMS code
              // lives in lib/themeTokens.js, which stays in core).
              !id.includes('adminControlCenter'))
          ) {
            return 'chunk-core';
          }
          // Split Admin Dashboard into parallel sub-chunks so visitors NEVER load admin
          // and admins load faster without >600kB monoliths.
          if (
            id.includes('/src/components/AiProductSourcingAgent') ||
            id.includes('/src/components/AiCommandCenter') ||
            id.includes('/src/services/aiSourcingEngine') ||
            id.includes('/src/components/BulkProductImporter') ||
            id.includes('/src/components/ExcelProductManager')
          ) {
            return 'chunk-admin-ai';
          }
          if (
            id.includes('/src/sections/AdminCms') ||
            id.includes('/src/components/AdminSiteControl') ||
            id.includes('/src/components/AdminThemeEditor') ||
            id.includes('/src/components/AdminVisualEditor') ||
            id.includes('/src/components/AdminPageSectionBuilder') ||
            id.includes('/src/components/AdminLookPanel') ||
            id.includes('/src/components/AdminDashboardCustomizer') ||
            id.includes('/src/components/AdminVersionAndRbac') ||
            id.includes('/src/components/AdsAdminPanels')
          ) {
            return 'chunk-admin-cms';
          }
          if (
            id.includes('/src/sections/AdminCatalog') ||
            id.includes('/src/sections/AdminMarketing') ||
            id.includes('/src/components/SmartPricingEngine') ||
            id.includes('/src/components/ProductQualityAndImages')
          ) {
            return 'chunk-admin-catalog';
          }
          if (
            id.includes('/src/sections/AdminClients') ||
            id.includes('/src/sections/AdminReports') ||
            id.includes('/src/sections/KaramboAdmin') ||
            id.includes('/src/sections/AdminKromboPlatform') ||
            id.includes('/src/sections/AdminLostPhones') ||
            id.includes('/src/components/AdminEnterpriseSuite')
          ) {
            return 'chunk-admin-ops';
          }
          if (
            id.includes('/src/sections/Admin') ||
            id.includes('/src/sections/lazy/LazyAdminPortal') ||
            id.includes('/src/components/Admin') ||
            id.includes('/src/components/OrderWorkflowAndBI')
          ) {
            return 'chunk-admin-main';
          }
          if (
            (id.includes('/src/sections/Karambo') && !id.includes('KaramboStrip')) ||
            id.includes('/src/sections/lazy/LazyKarambo') ||
            id.includes('/src/components/Karambo') ||
            id.includes('/src/components/Gsmarena') ||
            id.includes('/src/services/karamboLiveClient') ||
            id.includes('/src/services/gsmarenaClient') ||
            id.includes('/src/services/storeReviewsLiveClient') ||
            id.includes('/src/components/EgyptPriceReveal') ||
            id.includes('/src/components/AccessoryPreloader') ||
            id.includes('/src/components/KromboUnifiedBar') ||
            id.includes('/src/components/CompatibilityServiceView') ||
            id.includes('/src/components/TrustCheckerPanel') ||
            id.includes('/src/data/guidePhonesSeed') ||
            id.includes('/src/data/storeReviewsSeed')
          ) {
            return 'chunk-karambo';
          }
          if (id.includes('/src/sections/Marketplace') || id.includes('/src/sections/lazy/LazyMarketplace') || id.includes('/src/data/marketplaceTerms')) {
            return 'chunk-marketplace';
          }
          if (id.includes('/src/sections/Checkout') || id.includes('/src/sections/lazy/LazyCheckout')) {
            return 'chunk-checkout';
          }
          if (id.includes('/src/sections/Account') || id.includes('/src/sections/lazy/LazyAccount')) {
            return 'chunk-account';
          }
          // Lazy sections (2026-12-20): catalog/cart, modals, product
          // modals, sourcing, growth widgets and the features suite each
          // download only when opened. Explicit assignment matters: an
          // unassigned module shared by the entry and a lazy chunk gets
          // placed inside that lazy chunk, which then preloads on home.
          if (id.includes('/src/sections/StoreCatalog') || id.includes('/src/sections/lazy/LazyStoreCatalog')) {
            return 'chunk-catalog';
          }
          if (id.includes('/src/sections/Modals.jsx') || id.includes('/src/sections/lazy/LazyModals')) {
            return 'chunk-modals';
          }
          if (
            id.includes('/src/sections/ProductModals') ||
            id.includes('/src/sections/lazy/LazyProductModals') ||
            id.includes('/src/components/StorefrontLaunchWidgets')
          ) {
            return 'chunk-product-modals';
          }
          if (id.includes('/src/sections/Sourcing.jsx') || id.includes('/src/sections/lazy/LazySourcing')) {
            return 'chunk-sourcing';
          }
          if (id.includes('/src/components/GrowthWidgets')) {
            return 'chunk-growth';
          }
          // Shared lazy-only modules get their own chunk: leaving them
          // unassigned lets Rollup park them inside an admin sub-chunk,
          // which creates circular chunk imports between admin chunks.
          if (id.includes('/src/lib/adminControlCenter')) {
            return 'chunk-admin-control';
          }
          if (id.includes('/src/lib/accountRequests') || id.includes('/src/lib/notificationTime')) {
            return 'chunk-lazy-shared';
          }
          if (id.includes('/src/lib/accessoryMatch')) {
            return 'chunk-karambo';
          }
          if (id.includes('/src/lib/imageCompress')) {
            return 'chunk-marketplace';
          }
          if (id.includes('/src/components/ui/dialog') || id.includes('/src/components/ui/input')) {
            return 'chunk-admin-main';
          }
          if (
            id.includes('/src/components/StorefrontFeaturesSuite') ||
            id.includes('/src/sections/lazy/LazyHomeShelves')
          ) {
            return 'chunk-features';
          }
        }
      }
    }
  }
})

import React, { lazy, Suspense } from 'react';
import {
  Scale, Sparkles, Wallet, TrendingDown, Calculator, Globe, Smartphone, Shield,
  Cpu, Gauge, RotateCcw, Zap, Award, Package, Tag, Layers, Megaphone, Watch, Headphones
} from 'lucide-react';
import { mergeKaramboCfg, getOrderedKaramboServices } from '../data/karamboConfig.js';
import { QuickServicesBar } from '../components/QuickServices.jsx';
import { PageSkeleton } from '../components/ChunkErrorBoundary.jsx';

const LazyKarambo = lazy(() => import('./lazy/LazyKarambo.jsx'));

const ICONS = {
  Smartphone, Scale, Sparkles, Cpu, Wallet, TrendingDown, Calculator, Globe,
  RotateCcw, Zap, Award, Shield, Package, Tag, Layers, Gauge, Megaphone, Watch, Headphones
};

export function computeValueScore(p, cheapest, weights) {
  const w = weights || { camera: 30, battery: 25, screen: 20, ram: 25 };
  const wSum = Math.max(1, (Number(w.camera) || 0) + (Number(w.battery) || 0) + (Number(w.screen) || 0) + (Number(w.ram) || 0));
  const camN = Math.min((p.camera || 0) / 200, 1);
  const batN = Math.min(Math.max(((p.battery || 3000) - 3000) / 4000, 0), 1);
  const refN = Math.min(Math.max(((p.refresh || 60) - 60) / 84, 0), 1);
  const ramN = Math.min((p.ramMax || 0) / 24, 1);
  const s = ((Number(w.camera) || 0) * camN + (Number(w.battery) || 0) * batN + (Number(w.screen) || 0) * refN + (Number(w.ram) || 0) * ramN) / wSum;
  const vf = p.price ? Math.pow(Math.max(1, cheapest) / p.price, 0.5) : 0.5;
  return Math.max(5, Math.min(99, Math.round(s * 70 + 30 * vf)));
}

export function renderKaramboStrip(ctx) {
  const { karamboCfg, setClientTab, setKaramboUi } = ctx;
  const cfg = mergeKaramboCfg(karamboCfg);
  if (cfg.enabled === false) return null;
  const services = getOrderedKaramboServices(cfg).filter((s) => s.enabled && s.id !== 'lostphones');
  if (!services.length) return null;

  const go = (page) => {
    if (ctx.trackKaramboEvent) ctx.trackKaramboEvent('visit', page);
    setKaramboUi((p) => ({ ...p, page }));
    setClientTab('karambo');
    window.scrollTo({ top: 0 });
  };

  const rtlUi = !ctx.i18nActive;
  return (
    <section id="karambo-strip" aria-label={cfg.title} className="space-y-5">
      <div className="flex items-end justify-between gap-4">
        <button
          type="button"
          onClick={() => go('hub')}
          aria-label={`كل خدمات ${cfg.title}`}
          className="flex items-center gap-4 min-w-0 text-start cursor-pointer group"
        >
          {cfg.showMascot !== false && (
            <img
              src={cfg.mascotUrl || '/karambo-v2.png'}
              alt=""
              loading="lazy"
              decoding="async"
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-[20px] object-cover bg-surface border border-line shrink-0 shadow-xs"
            />
          )}
          <div className="min-w-0">
            {cfg.badgeText && (
              <div className="text-[12px] font-semibold text-[#0066CC] dark:text-[#2997FF]">{cfg.badgeText}</div>
            )}
            <h3 className="elz-h3 text-fg leading-tight">{cfg.title}</h3>
            {cfg.subtitle && (
              <p className="text-[13px] sm:text-[15px] text-muted mt-0.5 line-clamp-2">{cfg.subtitle}</p>
            )}
          </div>
        </button>
        <button
          type="button"
          onClick={() => go('hub')}
          className="shrink-0 text-[14px] font-medium text-[#0066CC] dark:text-[#2997FF] hover:underline"
        >
          {rtlUi ? 'كل الخدمات ›' : 'All services ›'}
        </button>
      </div>
      <div className="elz-rail-track flex gap-3 sm:gap-4 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-2 -mx-4 px-4 sm:mx-0 sm:px-0">
        {services.map((s) => {
          const Icon = ICONS[s.icon] || Sparkles;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => go(s.id)}
              className="group snap-start shrink-0 w-[220px] sm:w-[250px] min-h-[190px] rounded-[24px] bg-surface hover:bg-surface2 border border-line/70 hover:border-[#0071E3]/40 p-5 text-start flex flex-col transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_14px_36px_-14px_rgba(0,0,0,0.2)]"
            >
              <span className="flex items-start justify-between">
                <span className={`w-12 h-12 rounded-2xl ${s.color} flex items-center justify-center shadow-sm`}>
                  <Icon className="w-6 h-6 text-white" strokeWidth={1.75} />
                </span>
                {s.badge && (
                  <span className="px-2.5 py-0.5 rounded-full bg-[#FF9F0A]/15 text-[#b86e00] dark:text-[#ffb340] text-[11px] font-semibold">
                    {s.badge}
                  </span>
                )}
              </span>
              <span className="mt-4 block text-[16.5px] font-semibold text-fg leading-snug">{s.title}</span>
              <span className="mt-1 block text-[13px] text-muted leading-snug line-clamp-3">{s.desc}</span>
              <span className="mt-auto pt-3 text-[14px] font-medium text-[#0066CC] dark:text-[#2997FF] group-hover:underline">
                {rtlUi ? 'افتح ›' : 'Open ›'}
              </span>
            </button>
          );
        })}
      </div>
      {cfg.disclaimer && (
        <p className="flex items-center gap-2 text-[12px] text-muted">
          <Shield className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{cfg.disclaimer}</span>
        </p>
      )}
      <QuickServicesBar
        ctx={ctx}
        cfg={cfg}
        services={getOrderedKaramboServices(cfg).filter((s) => s.enabled && s.id !== 'lostphones')}
        icons={ICONS}
        renderEmbedded={(id, ui, setUi) => (
          <Suspense fallback={<PageSkeleton label="جاري تحميل الخدمة..." />}>
            <LazyKarambo ctx={{ ...ctx, karamboUi: ui, setKaramboUi: setUi, __embedded: true }} />
          </Suspense>
        )}
      />
    </section>
  );
}

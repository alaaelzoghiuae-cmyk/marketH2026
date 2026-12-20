// Sourcing banner shown inside the catalog view — tiny and eager so the
// catalog chunk never has to pull the whole Sourcing section for it.
import React from 'react';
import { getAdTheme, getSourcingBanner } from '../lib/utils.jsx';
import { AdContent } from '../components/widgets.jsx';

export function renderSourcingBanner(ctx) {
  const { i18nActive, openSourcing, siteSettings } = ctx;
    const b = getSourcingBanner(siteSettings);
    if (!b.active) return null;
    const th = getAdTheme(b);
    return (
      <div
        onClick={openSourcing}
        style={{ background: th.cssGrad }}
        className="relative rounded-[26px] overflow-hidden cursor-pointer border border-line shadow-lg hover:shadow-xl transition-all duration-300"
      >
        <AdContent ad={{ ...b, bannerHeight: b.bannerHeight || 'compact', linkedPartId: 'x' }} isPromoCard rtl={!i18nActive} />
      </div>
    );
  
}

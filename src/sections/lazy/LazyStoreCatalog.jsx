import React from 'react';
import {
  renderStorefront as renderStorefrontImpl,
  renderVipRouteView as renderVipRouteViewImpl,
  renderCartDrawer as renderCartDrawerImpl,
  renderFilterSheet as renderFilterSheetImpl,
  renderFreeShippingProgressBar as renderFreeShippingProgressBarImpl,
  renderSmartCrossSellBundles as renderSmartCrossSellBundlesImpl,
  renderCashierImpulseShelf as renderCashierImpulseShelfImpl,
} from '@/sections/StoreCatalog.jsx';

/**
 * Lazy catalog chunk: store/catalog grid, VIP route, cart drawer, filter
 * sheet and the cart/checkout shelves. The home shell stays eager; this
 * downloads on first catalog/cart/checkout-shelf open.
 */
export default function LazyStoreCatalog({ ctx, view }) {
  const c = { ...ctx };
  c.renderFreeShippingProgressBar = (...a) => renderFreeShippingProgressBarImpl(c, ...a);
  c.renderSmartCrossSellBundles = (...a) => renderSmartCrossSellBundlesImpl(c, ...a);
  c.renderCashierImpulseShelf = (...a) => renderCashierImpulseShelfImpl(c, ...a);
  c.renderCartDrawer = (...a) => renderCartDrawerImpl(c, ...a);
  c.renderFilterSheet = (...a) => renderFilterSheetImpl(c, ...a);
  c.renderVipRouteView = (...a) => renderVipRouteViewImpl(c, ...a);
  c.renderStorefront = (...a) => renderStorefrontImpl(c, ...a);
  switch (view) {
    case 'vip': return c.renderVipRouteView();
    case 'cart': return c.renderCartDrawer();
    case 'filter': return c.renderFilterSheet();
    case 'freeShipping': return c.renderFreeShippingProgressBar();
    case 'crossSell': return c.renderSmartCrossSellBundles();
    case 'cashier': return c.renderCashierImpulseShelf();
    default: return c.renderStorefront();
  }
}

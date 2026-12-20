import React from 'react';
import {
  StorefrontBundlesShelf,
  RecentlyViewedRail,
  ProductCompareModal,
} from '@/components/StorefrontFeaturesSuite.jsx';

/**
 * Lazy home shelves: bundles / recently-viewed / compare download after
 * the home shell paints instead of blocking it. The rest of
 * StorefrontFeaturesSuite (account/checkout/product panels) shares the
 * same chunk-features and loads with whichever section opens first.
 */
export function BundlesShelf(props) {
  return <StorefrontBundlesShelf {...props} />;
}
export function RecentlyViewed(props) {
  return <RecentlyViewedRail {...props} />;
}
export function CompareModal(props) {
  return <ProductCompareModal {...props} />;
}

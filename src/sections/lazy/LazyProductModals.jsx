import React from 'react';
import {
  renderPrintModal as renderPrintModalImpl,
  renderProductOrAdDetailModal as renderProductOrAdDetailModalImpl,
  renderPartGroupPricesModal as renderPartGroupPricesModalImpl,
  renderBrandManagerModal as renderBrandManagerModalImpl,
  renderTemplateManagerModal as renderTemplateManagerModalImpl,
  renderBrandImageModal as renderBrandImageModalImpl,
  renderAddPartToModelModal as renderAddPartToModelModalImpl,
  renderEditPartModal as renderEditPartModalImpl,
  renderEditModelModal as renderEditModelModalImpl,
} from '@/sections/ProductModals.jsx';

/**
 * Lazy product-modals chunk: product detail (customer, on tap) plus the
 * admin product/brand/model editors and print modal. Visitors who never
 * open a product — and never enter admin — never download this code.
 */
const VIEWS = {
  print: renderPrintModalImpl,
  detail: renderProductOrAdDetailModalImpl,
  groupPrices: renderPartGroupPricesModalImpl,
  brandManager: renderBrandManagerModalImpl,
  templateManager: renderTemplateManagerModalImpl,
  brandImage: renderBrandImageModalImpl,
  addPart: renderAddPartToModelModalImpl,
  editPart: renderEditPartModalImpl,
  editModel: renderEditModelModalImpl,
};

export default function LazyProductModals({ ctx, view }) {
  const impl = VIEWS[view];
  return impl ? impl(ctx) : null;
}

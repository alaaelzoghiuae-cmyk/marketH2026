import React from 'react';
import {
  renderConfirmDialogModal as renderConfirmDialogModalImpl,
  renderSpinToWinModal as renderSpinToWinModalImpl,
  renderExitIntentModal as renderExitIntentModalImpl,
  renderCustomerRestockNotifyModal as renderCustomerRestockNotifyModalImpl,
  renderAdminRestockWhatsappModal as renderAdminRestockWhatsappModalImpl,
  renderWarrantyLookupModal as renderWarrantyLookupModalImpl,
  renderFamilyDevicesModal as renderFamilyDevicesModalImpl,
  renderLoginModal as renderLoginModalImpl,
  renderReturnRequestModal as renderReturnRequestModalImpl,
} from '@/sections/Modals.jsx';

/**
 * Lazy modals chunk: login/register, spin, exit-intent, warranty, family
 * devices, returns, restock and confirm dialogs download on first open.
 * Ambient triggers (spin button, social-proof toast, confetti) stay eager
 * in ModalsAmbient.jsx so the home page keeps them from first paint.
 */
const VIEWS = {
  confirm: renderConfirmDialogModalImpl,
  spin: renderSpinToWinModalImpl,
  exitIntent: renderExitIntentModalImpl,
  restockNotify: renderCustomerRestockNotifyModalImpl,
  adminRestock: renderAdminRestockWhatsappModalImpl,
  warranty: renderWarrantyLookupModalImpl,
  family: renderFamilyDevicesModalImpl,
  login: renderLoginModalImpl,
  returnRequest: renderReturnRequestModalImpl,
};

export default function LazyModals({ ctx, view }) {
  const impl = VIEWS[view];
  return impl ? impl(ctx) : null;
}

import React from 'react';
import {
  renderSrcChat as renderSrcChatImpl,
  renderSourcingFormModal as renderSourcingFormModalImpl,
  renderClientSourcingSection as renderClientSourcingSectionImpl,
  renderAdminSourcing as renderAdminSourcingImpl,
} from '@/sections/Sourcing.jsx';

/**
 * Lazy sourcing chunk: request form, client sourcing section (account)
 * and admin sourcing download only when opened. The catalog banner is a
 * tiny eager component (SourcingBanner.jsx).
 */
export default function LazySourcing({ ctx, view }) {
  const c = { ...ctx };
  c.renderSrcChat = (...a) => renderSrcChatImpl(c, ...a);
  switch (view) {
    case 'client': return renderClientSourcingSectionImpl(c);
    case 'admin': return renderAdminSourcingImpl(c);
    default: return renderSourcingFormModalImpl(c);
  }
}

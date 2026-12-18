import React from 'react';
import { readAdminSession } from '@/lib/sbAuth.js';
import { AdminThemeGuard } from '@/components/AdminThemeGuard.jsx';
import { SectionErrorBoundary } from '@/components/SectionErrorBoundary.jsx';
import {
  renderAdminDashboard as renderAdminDashboardImpl,
  renderAdminSubTabBar as renderAdminSubTabBarImpl,
  renderAdminOverview as renderAdminOverviewImpl,
  renderVisitorStats as renderVisitorStatsImpl,
  renderAdminOrders as renderAdminOrdersImpl,
  renderAdminTeam as renderAdminTeamImpl,
} from '@/sections/AdminMain.jsx';
import {
  renderAdminCatalog as renderAdminCatalogImpl,
  renderAdminQuickStock as renderAdminQuickStockImpl,
  renderAdminGroups as renderAdminGroupsImpl,
  renderProfitProtectionShieldCard as renderProfitProtectionShieldCardImpl,
} from '@/sections/AdminCatalog.jsx';
import {
  renderAdminPromoCodes as renderAdminPromoCodesImpl,
  renderAdSeg as renderAdSegImpl,
  renderAdToggle as renderAdToggleImpl,
  renderAdminRestockAlertsView as renderAdminRestockAlertsViewImpl,
  renderAdminFeatureFlagsDashboard as renderAdminFeatureFlagsDashboardImpl,
} from '@/sections/AdminMarketing.jsx';
import {
  renderAdminSiteSettings as renderAdminSiteSettingsImpl,
  renderAdminStorefrontCms as renderAdminStorefrontCmsImpl,
  renderCmsAccordionHeader as renderCmsAccordionHeaderImpl,
  renderPrecisionImageControls as renderPrecisionImageControlsImpl,
} from '@/sections/AdminCms.jsx';
import {
  renderAdminClients as renderAdminClientsImpl,
  renderAdminReturnsAndComplaints as renderAdminReturnsAndComplaintsImpl,
  renderAdminApproveRequestModal as renderAdminApproveRequestModalImpl,
  renderAdminCreateClientModal as renderAdminCreateClientModalImpl,
  renderAdminSecurityModal as renderAdminSecurityModalImpl,
} from '@/sections/AdminClients.jsx';
import {
  renderGmReportDocumentContent as renderGmReportDocumentContentImpl,
  renderAdminExecutiveReportsView as renderAdminExecutiveReportsViewImpl,
  renderGmReportPrintModal as renderGmReportPrintModalImpl,
  renderAdminDatabaseSchema as renderAdminDatabaseSchemaImpl,
} from '@/sections/AdminReports.jsx';
import { renderAdminKarambo as renderAdminKaramboImpl } from '@/sections/KaramboAdmin.jsx';
import { renderAdminKromboPlatform as renderAdminKromboPlatformImpl } from '@/sections/AdminKromboPlatform.jsx';
import { renderAdminLostPhones as renderAdminLostPhonesImpl } from '@/sections/AdminLostPhones.jsx';

/**
 * Isolated lazy-loaded Admin Portal chunk.
 * Regular storefront visitors NEVER download any Admin dashboard code.
 */
export default function LazyAdminPortal({ ctx }) {
  const adminCtx = { ...ctx };
  adminCtx.renderAdminSubTabBar = (...a) => renderAdminSubTabBarImpl(adminCtx, ...a);
  adminCtx.renderAdminOverview = (...a) => renderAdminOverviewImpl(adminCtx, ...a);
  adminCtx.renderVisitorStats = (...a) => renderVisitorStatsImpl(adminCtx, ...a);
  adminCtx.renderAdminOrders = (...a) => renderAdminOrdersImpl(adminCtx, ...a);
  adminCtx.renderAdminTeam = (...a) => renderAdminTeamImpl(adminCtx, ...a);
  adminCtx.renderAdminCatalog = (...a) => renderAdminCatalogImpl(adminCtx, ...a);
  adminCtx.renderAdminQuickStock = (...a) => renderAdminQuickStockImpl(adminCtx, ...a);
  adminCtx.renderAdminGroups = (...a) => renderAdminGroupsImpl(adminCtx, ...a);
  adminCtx.renderProfitProtectionShieldCard = (...a) => renderProfitProtectionShieldCardImpl(adminCtx, ...a);
  adminCtx.renderAdminPromoCodes = (...a) => renderAdminPromoCodesImpl(adminCtx, ...a);
  adminCtx.renderAdSeg = (...a) => renderAdSegImpl(adminCtx, ...a);
  adminCtx.renderAdToggle = (...a) => renderAdToggleImpl(adminCtx, ...a);
  adminCtx.renderAdminRestockAlertsView = (...a) => renderAdminRestockAlertsViewImpl(adminCtx, ...a);
  adminCtx.renderAdminFeatureFlagsDashboard = (...a) => renderAdminFeatureFlagsDashboardImpl(adminCtx, ...a);
  adminCtx.renderAdminSiteSettings = (...a) => renderAdminSiteSettingsImpl(adminCtx, ...a);
  adminCtx.renderAdminStorefrontCms = (...a) => renderAdminStorefrontCmsImpl(adminCtx, ...a);
  adminCtx.renderCmsAccordionHeader = (...a) => renderCmsAccordionHeaderImpl(adminCtx, ...a);
  adminCtx.renderPrecisionImageControls = (...a) => renderPrecisionImageControlsImpl(adminCtx, ...a);
  adminCtx.renderAdminClients = (...a) => renderAdminClientsImpl(adminCtx, ...a);
  adminCtx.renderAdminReturnsAndComplaints = (...a) => renderAdminReturnsAndComplaintsImpl(adminCtx, ...a);
  adminCtx.renderAdminApproveRequestModal = (...a) => renderAdminApproveRequestModalImpl(adminCtx, ...a);
  adminCtx.renderAdminCreateClientModal = (...a) => renderAdminCreateClientModalImpl(adminCtx, ...a);
  adminCtx.renderAdminSecurityModal = (...a) => renderAdminSecurityModalImpl(adminCtx, ...a);
  adminCtx.renderGmReportDocumentContent = (...a) => renderGmReportDocumentContentImpl(adminCtx, ...a);
  adminCtx.renderAdminExecutiveReportsView = (...a) => renderAdminExecutiveReportsViewImpl(adminCtx, ...a);
  adminCtx.renderGmReportPrintModal = (...a) => renderGmReportPrintModalImpl(adminCtx, ...a);
  adminCtx.renderAdminDatabaseSchema = (...a) => renderAdminDatabaseSchemaImpl(adminCtx, ...a);
  adminCtx.renderAdminKarambo = (...a) => renderAdminKaramboImpl(adminCtx, ...a);
  adminCtx.renderAdminKromboPlatform = (...a) => renderAdminKromboPlatformImpl(adminCtx, ...a);
  adminCtx.renderAdminLostPhones = (...a) => renderAdminLostPhonesImpl(adminCtx, ...a);

  // The legacy username login carries NO Supabase Auth session, so every
  // write it makes to the locked tables is silently rejected by RLS and
  // vanishes on refresh. Say so loudly instead of letting approvals and
  // edits appear to save when they never reach the server.
  const sbSessionMissing = !!adminCtx.adminAuthenticated && !readAdminSession();

  return (
    <>
      <main className="flex-1 flex flex-col min-h-0 lg:h-[100dvh] lg:max-h-[100dvh] lg:overflow-hidden">
        <AdminThemeGuard />
        {sbSessionMissing && (
          <div dir="rtl" className="shrink-0 bg-rose-600 text-white px-4 py-3 text-center text-[13px] font-black leading-relaxed">
            ⚠️ تنبيه مهم: إنت داخل بلوحة التحكم من غير جلسة بريد إلكتروني مؤكدة — أي موافقة أو تعديل أو حذف هنا مش هيتحفظ على السيرفر وهيختفي أول ما تعمل تحديث للصفحة. سجّل خروج وادخل بالإيميل وكلمة المرور عشان شغلك يتحفظ فعلاً.
          </div>
        )}
        <SectionErrorBoundary sectionName="admin-dashboard" title="تعذّر تحميل هذا القسم من لوحة التحكم">
          {renderAdminDashboardImpl(adminCtx)}
        </SectionErrorBoundary>
      </main>
      {adminCtx.renderGmReportPrintModal()}
      {adminCtx.renderAdminApproveRequestModal()}
      {adminCtx.renderAdminCreateClientModal()}
      {adminCtx.renderAdminSecurityModal()}

    </>
  );
}

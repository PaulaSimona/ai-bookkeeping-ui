// v2 pricing flow
import { type FC, type PropsWithChildren } from 'react';
import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { type RootState } from '@/store/store';
import { useUser } from '@/api/user/useUser';
import { OrgProvider } from '@/context/OrgContext';
import { ProjectSettingsProvider } from '@/context/ProjectSettingsProvider';
import { SubscriptionStatusProvider } from '@/context/SubscriptionStatusProvider';
import { staffAwareHomePath } from '@/utils/activeOrg';
import { RedirectPage } from '@/components/Redirect';
import { PageLoader } from '@/components/Loader';
import { AppShell } from '@/components/Layout/AppShell';
import { Login } from '@/views/auth/Login';
import { Register } from '@/views/auth/Register';
import { CheckEmail } from '@/views/auth/CheckEmail';
import { VerifyEmail } from '@/views/auth/VerifyEmail';
import { ForgotPassword } from '@/views/auth/ForgotPassword';
import { ResetPassword } from '@/views/auth/ResetPassword';
import { StaffInviteAccept } from '@/views/auth/StaffInviteAccept';
import { InviteAccept } from '@/views/auth/InviteAccept';
import { Dashboard } from '@/views/dashboard';
import { Documents } from '@/views/documents';
import { Workbook } from '@/views/workbook';
import { Reports } from '@/views/reports';
import { Settings } from '@/views/settings';
import { Support } from '@/views/support';
import { Feedback } from '@/views/feedback';
import { Subscription, SubscriptionSuccess } from '@/views/subscription';
import { Pricing } from '@/views/pricing';
import { PrivacyPolicy } from '@/views/legal/PrivacyPolicy';
import { TermsOfService } from '@/views/legal/TermsOfService';
import { ReviewerDashboard } from '@/views/reviewer';
import { LandingPage } from '@/pages/LandingPage';
import { BankConnections } from '@/views/accounting/BankConnections';
import { DocumentsPage } from '@/views/accounting/DocumentsPage';
import { CardsPage } from '@/views/accounting/CardsPage';
import { AccountingDashboard } from '@/views/accounting/dashboard';
import { LedgerRegister } from '@/views/accounting/ledger';
import { Clients } from '@/views/accounting/Clients';
import { Suppliers } from '@/views/accounting/Suppliers';
import { InvoiceList } from '@/views/accounting/invoices/InvoiceList';
import { InvoiceForm } from '@/views/accounting/invoices/InvoiceForm';
import { InvoiceDetail } from '@/views/accounting/invoices/InvoiceDetail';
import { ProjectsPage } from '@/views/accounting/projects/ProjectsPage';
import { UnassignedPage } from '@/views/accounting/projects/UnassignedPage';
import { ProjectReportPage } from '@/views/accounting/projects/ProjectReportPage';
import { ProjectSummaryPage } from '@/views/accounting/projects/ProjectSummaryPage';
import { ConstructionSetupPage } from '@/views/accounting/construction/ConstructionSetupPage';
import { ConstructionStatusProvider } from '@/hooks/useConstructionStatus';
import { EstimatesGate } from '@/views/accounting/estimates/EstimatesGate';
import { EstimatesListPage } from '@/views/accounting/estimates/EstimatesListPage';
import { EstimatePage } from '@/views/accounting/estimates/EstimatePage';
import { ClientPage } from '@/views/accounting/estimates/ClientPage';
import { UploadQuestionsPage } from '@/views/accounting/estimates/UploadQuestionsPage';
import { SchedulePage } from '@/views/accounting/schedule/SchedulePage';
import { Reports as AccountingReports } from '@/views/accounting/Reports';
import { AccountLedgerPage } from '@/views/accounting/reports/AccountLedgerPage';
import { Taxes as AccountingTaxes } from '@/views/accounting/Taxes';
import { AccountantLedger } from '@/views/accountant/Ledger';
import { NewAdjustment } from '@/views/accountant/NewAdjustment';
import { AccountantReports } from '@/views/accountant/Reports';
import { PeriodClose } from '@/views/accountant/PeriodClose';
import { PlaidOauthCallback } from '@/views/accounting/PlaidOauthCallback';
import { TaxProfile } from '@/pages/accounting/TaxProfile';
import { AdvancedPlans } from '@/pages/accounting/AdvancedPlans';
import { AdvancedPlansSuccess } from '@/pages/accounting/AdvancedPlansSuccess';
import { Onboarding } from '@/pages/accounting/Onboarding';
import { OnboardingGate } from '@/components/accounting/OnboardingGate';
import { SubscriptionBanner } from '@/components/accounting/SubscriptionBanner';
import { SubscriptionRouteRedirect } from '@/components/accounting/SubscriptionRouteRedirect';
import { FAQ } from '@/views/faq';
import { NotFound } from '@/views/not-found';
import { AdsTagRoute } from '@/components/AdsTagRoute';
// Internal staff console (§15) — own shell + System B guards
// (GET /api/accounting/staff/me/), separate from the client surfaces.
import { InternalLayout } from '@/components/internal/InternalLayout';
import { RequireInternalStaff, RequireInternalSuper } from '@/components/internal/InternalGuards';
import { InternalQueue } from '@/views/internal/InternalQueue';
import { InternalBankRows } from '@/views/internal/InternalBankRows';
import { InternalClients } from '@/views/internal/InternalClients';
import { InternalClientEntries } from '@/views/internal/InternalClientEntries';
import { InternalClientCards } from '@/views/internal/InternalClientCards';
import { InternalClientNoDocumentAccounts } from '@/views/internal/InternalClientNoDocumentAccounts';
import { InternalClientAccountPurposes } from '@/views/internal/InternalClientAccountPurposes';
import { InternalTaxReview } from '@/views/internal/InternalTaxReview';
import { InternalTaxReviewFile } from '@/views/internal/InternalTaxReviewFile';
import { InternalClientReports } from '@/views/internal/InternalClientReports';
import { InternalClientAccountLedger } from '@/views/internal/InternalClientAccountLedger';
import { InternalStaff } from '@/views/internal/InternalStaff';
import { InternalAssignments } from '@/views/internal/InternalAssignments';

const PrivateLayout: FC = () => (
  <RedirectPage privatePath>
    <AppShell>
      {/* Onboarding soft-gate (§14 14A-2): banner + once-per-session redirect,
          tier-scoped inside the component — Tier 1 users pass through with
          zero cost. Mounted here (not in AppShell, which is Tier 1-shared). */}
      <OnboardingGate>
        {/* S98 G15 B6b: the Bookkeeping Service subscription banner — same
            two-layer, has_tier2-scoped shape as the gate above. */}
        <SubscriptionBanner>
          <Outlet />
        </SubscriptionBanner>
      </OnboardingGate>
    </AppShell>
  </RedirectPage>
);

// Unauthenticated → landing page; authenticated → Tier 2 owner lands on the
// Tier 2 dashboard, a Tier 2 accountant on the accountant Ledger, everyone else
// keeps today's /documents landing (D-14B-7; Session-25 Phase E accountant case).
//
// F-S78-8 / O-S79-1: "/" MUST first-render exactly what entry-server prerenders
// — the landing page — or React finds a mismatch, logs #418, and discards the
// entire prerendered #root to re-render from scratch (#423). A loader here is
// what caused that: it is never what was prerendered, so it guaranteed the
// mismatch on every single visit. Auth still resolves; it just resolves behind
// the page the visitor is already reading, and an authenticated visitor is
// redirected a moment later by the branch below rather than a moment earlier.
// Parity is enforced at build time by G9 in scripts/prerender.mjs. Do NOT
// reintroduce a loader here — G9 will fail the build, which is the point.
const HomeRedirect: FC = () => {
  const { user } = useSelector((s: RootState) => s.auth);
  if (user) return <Navigate to={staffAwareHomePath(user, '/documents')} replace />;
  return <LandingPage />;
};

// §21 Tier 2 entitlement gate (D-21-4, 2026-07-18) — user Tier 2 surfaces render
// iff the account has Tier 2 access (has_tier2: an active membership in an
// entitled org). Enforced at the route, so a Tier 1 user can't reach a Tier 2
// page by typing the URL: inProgress → loader, else redirect to /dashboard. It
// replaced the interim staff/superuser route guards, which are gone — the
// internal staff console has its own (components/internal/InternalGuards).
const RequireTier2: FC<PropsWithChildren> = ({ children }) => {
  const { user, inProgress } = useSelector((s: RootState) => s.auth);
  const hasTier2 = user?.user?.has_tier2 ?? user?.has_tier2 ?? false;
  if (inProgress) return <PageLoader />;
  if (!hasTier2) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
};

const App: FC = () => {
  const { getUser } = useUser(true);

  // O-S32-3: the GA4 route-change page_view was removed here, and the gtag
  // loader with it (index.html). The Privacy Policy states we use no analytics
  // services — that sentence is now true as written.

  return (
    <OrgProvider>
    {/* J1c-1: "Projects is on" for the Sidebar and the Projects screens. Reads
        projects/settings/ once for a has_tier2 user; no call for anyone else. */}
    <ProjectSettingsProvider>
    {/* CON-3U (Paula's ruling "Shared read"): the one construction settings
        read of the active business, for the Sidebar's "Estimates", the
        estimate screens and Settings; no call until a screen asks. */}
    <ConstructionStatusProvider>
    {/* S98 G15 B6b: the business's Bookkeeping Service status, read only when
        a screen asks (banner, plans page, upload zone, success page). */}
    <SubscriptionStatusProvider>
    <AdsTagRoute />
    <Routes>
      <Route path="/" element={<HomeRedirect />} />

      <Route path="/pricing"           element={<Pricing />} />
      <Route path="/login"             element={<RedirectPage><Login getUser={getUser} /></RedirectPage>} />
      <Route path="/register"          element={<RedirectPage><Register /></RedirectPage>} />
      <Route path="/check-email"       element={<CheckEmail />} />
      <Route path="/verify-email"      element={<VerifyEmail />} />
      <Route path="/forgot-password"   element={<ForgotPassword />} />
      <Route path="/reset-password"    element={<ResetPassword />} />
      <Route path="/staff-invite/accept" element={<StaffInviteAccept />} />
      {/* Public client-invite accept (§14 14-D). Bare axios inside; an authed
          visitor is a legal caller, so NOT wrapped in RedirectPage. */}
      <Route path="/invite/accept" element={<InviteAccept />} />
      <Route path="/privacy-policy"    element={<PrivacyPolicy />} />
      <Route path="/terms-of-service"  element={<TermsOfService />} />
      {/* /blog and /blog/:slug are served server-side by Django (O-S46-1);
          the React blog was retired in O-S46-11. Links to them are plain
          anchors, not react-router Links. */}
      <Route path="/faq"               element={<FAQ />} />

      <Route element={<PrivateLayout />}>
        <Route path="/dashboard"            element={<Dashboard />} />
        <Route path="/documents"            element={<Documents />} />
        <Route path="/workbook"             element={<Workbook />} />
        <Route path="/reports"              element={<Reports />} />
        <Route path="/settings"             element={<Settings />} />
        {/* Tier 2 user features — §21 Tier 2 entitlement gate (owner gating is
            also enforced inside each page via useOrgMe()). */}
        {/* §21 gate swap DONE (D-21-4, 2026-07-18) — was interim staff/superuser. */}
        <Route path="/accounting/dashboard" element={<RequireTier2><AccountingDashboard /></RequireTier2>} />
        <Route path="/accounting/ledger" element={<RequireTier2><LedgerRegister /></RequireTier2>} />
        <Route path="/accounting/clients" element={<RequireTier2><Clients /></RequireTier2>} />
        <Route path="/accounting/suppliers" element={<RequireTier2><Suppliers /></RequireTier2>} />
        {/* §INV (S41): sales invoices + credit notes. */}
        <Route path="/accounting/invoices" element={<RequireTier2><InvoiceList /></RequireTier2>} />
        <Route path="/accounting/invoices/new" element={<RequireTier2><InvoiceForm /></RequireTier2>} />
        <Route path="/accounting/invoices/:id/edit" element={<RequireTier2><InvoiceForm /></RequireTier2>} />
        <Route path="/accounting/invoices/:id" element={<RequireTier2><InvoiceDetail /></RequireTier2>} />
        {/* J1c-1 (D-J1C-1): the list of projects. */}
        <Route path="/accounting/projects" element={<RequireTier2><ProjectsPage /></RequireTier2>} />
        {/* J1c-2 (D-J1C-3, R-J1C-7): the lines with no project. */}
        <Route path="/accounting/projects/unassigned" element={<RequireTier2><UnassignedPage /></RequireTier2>} />
        {/* J1c-3a (R-J1C-6): the summary, and a project's own page with its report. */}
        <Route path="/accounting/projects/summary" element={<RequireTier2><ProjectSummaryPage /></RequireTier2>} />
        <Route path="/accounting/projects/:projectId" element={<RequireTier2><ProjectReportPage /></RequireTier2>} />
        {/* CON-1 screens (AM-453): construction setup, the owner's, only when available and on. */}
        <Route path="/accounting/construction/setup" element={<RequireTier2><ConstructionSetupPage /></RequireTier2>} />
        {/* CON-3U (AM-495 I): the estimates of a construction business, the owner's. */}
        <Route path="/accounting/estimates" element={<RequireTier2><EstimatesGate><EstimatesListPage /></EstimatesGate></RequireTier2>} />
        <Route path="/accounting/estimates/:estimateId" element={<RequireTier2><EstimatesGate><EstimatePage /></EstimatesGate></RequireTier2>} />
        <Route path="/accounting/estimates/:estimateId/client/:versionNo" element={<RequireTier2><EstimatesGate><ClientPage /></EstimatesGate></RequireTier2>} />
        <Route path="/accounting/estimates/uploads/:uploadId" element={<RequireTier2><EstimatesGate><UploadQuestionsPage /></EstimatesGate></RequireTier2>} />
        <Route path="/construction/schedule" element={<RequireTier2><SchedulePage /></RequireTier2>} />
        <Route path="/accounting/reports" element={<RequireTier2><AccountingReports /></RequireTier2>} />
        {/* S68 E3 (O-S68-30): report drill-down — one account's ledger over the
            same URL-backed period as the report row it was reached from. */}
        <Route path="/accounting/reports/account/:code" element={<RequireTier2><AccountLedgerPage /></RequireTier2>} />
        <Route path="/accounting/taxes" element={<RequireTier2><AccountingTaxes /></RequireTier2>} />
        <Route path="/accounting/tax-profile" element={<RequireTier2><TaxProfile /></RequireTier2>} />
        {/* S43 O-S43-2 v2: standalone Business Identity absorbed into the unified
            Settings → Business profile surface. Old route redirects. */}
        <Route path="/accounting/business-identity" element={<Navigate to="/settings" replace />} />
        <Route path="/accounting/bank-connections" element={<RequireTier2><BankConnections /></RequireTier2>} />
        <Route path="/accounting/documents" element={<RequireTier2><DocumentsPage /></RequireTier2>} />
        {/* MUST match the card-discovery email link verbatim — the backend
            builds it as `{FRONTEND_URL}/accounting/cards`
            (card_notifications.py:107). The email is already shipped, so this
            route follows the email; do not rename. */}
        <Route path="/accounting/cards" element={<RequireTier2><CardsPage /></RequireTier2>} />
        {/* Accountant surfaces (§14, Session-25 Phase E) — Tier 2 entitlement
            gated at the route; the accountant persona (active membership role)
            drives the sidebar + landing. Owner reaches these URLs only if
            entitled, but the pages read the active org's role server-side. */}
        <Route path="/accountant/ledger" element={<RequireTier2><AccountantLedger /></RequireTier2>} />
        <Route path="/accountant/adjustments/new" element={<RequireTier2><NewAdjustment /></RequireTier2>} />
        <Route path="/accountant/reports" element={<RequireTier2><AccountantReports /></RequireTier2>} />
        <Route path="/accountant/close" element={<RequireTier2><PeriodClose /></RequireTier2>} />
        {/* Onboarding wizard (§14 14A-2) — §21 gate swap DONE (D-21-4, 2026-07-18). */}
        <Route path="/onboarding" element={<RequireTier2><Onboarding /></RequireTier2>} />
        {/* MUST match the Plaid-registered redirect URI verbatim
            (https://ai-bookkeeping.ai/plaid/oauth-callback) — do not rename.
            Deliberately NOT under /accounting: the registered URI has no prefix. */}
        <Route path="/plaid/oauth-callback" element={<PlaidOauthCallback />} />
        <Route path="/support"              element={<Support />} />
        <Route path="/feedback"             element={<Feedback />} />
        {/* S98 G15 B6d (Paula's exception, AM-256 (1)): the owner of a business
            with Bookkeeping Service access goes to its plans page; everyone
            else sees Receipt Automation's page as today. */}
        <Route path="/subscription"         element={<SubscriptionRouteRedirect><Subscription /></SubscriptionRouteRedirect>} />
        <Route path="/subscription/success" element={<SubscriptionSuccess />} />
        {/* S45 §21 Chain C — Bookkeeping Service plans + checkout-success poll.
            Ungated (no RequireTier2): the plans page must render for a
            non-entitled owner; backend can_manage_org gates the checkout POST. */}
        <Route path="/accounting/subscription"         element={<AdvancedPlans />} />
        <Route path="/accounting/subscription/success" element={<AdvancedPlansSuccess />} />
        <Route path="/reviewer"             element={<ReviewerDashboard />} />
        {/* Retired legacy staff pages (O-S85-2, D-S85-9): each path redirects,
            with replace, to the surface that took it over. The targets carry
            their own guards. */}
        <Route path="/accounts"             element={<Navigate to="/settings?tab=chart" replace />} />
        <Route path="/reviewer-management"  element={<Navigate to="/internal/staff" replace />} />
        <Route path="/accounting-review"    element={<Navigate to="/internal/queue" replace />} />
      </Route>

      {/* Internal staff console (§15, s27/15-A) — sibling subtree with its own
          dark shell + System B guards (GET /api/accounting/staff/me/). Kept OUT
          of the client PrivateLayout on purpose; must precede the catch-all or
          it would be swallowed. Of the legacy staff pages, /accounts,
          /reviewer-management and /accounting-review are retired and redirect
          (above); the Tier 1 /reviewer page is untouched. */}
      <Route path="/internal" element={<Navigate to="/internal/queue" replace />} />
      <Route element={<InternalLayout />}>
        <Route path="/internal/queue"       element={<RequireInternalStaff><InternalQueue /></RequireInternalStaff>} />
        {/* S87 B2b (O-S87-8): the staff bank-rows screen. */}
        <Route path="/internal/bank-rows"   element={<RequireInternalStaff><InternalBankRows /></RequireInternalStaff>} />
        {/* S98 P1d (U1): bank rows waiting for a tax decision, and one row's
            tax-review file. Staff only — reviewers and super users. */}
        <Route path="/internal/tax-review"  element={<RequireInternalStaff><InternalTaxReview /></RequireInternalStaff>} />
        <Route path="/internal/tax-review/:rowId" element={<RequireInternalStaff><InternalTaxReviewFile /></RequireInternalStaff>} />
        <Route path="/internal/clients"     element={<RequireInternalStaff><InternalClients /></RequireInternalStaff>} />
        <Route path="/internal/clients/:orgId/entries" element={<RequireInternalStaff><InternalClientEntries /></RequireInternalStaff>} />
        {/* O-S31-1 C4: per-org drill-in, same shape as the s28 entries surface
            above — cards are org-scoped data, so they live in the org context
            rather than the cross-org global nav. */}
        <Route path="/internal/clients/:orgId/cards" element={<RequireInternalStaff><InternalClientCards /></RequireInternalStaff>} />
        {/* Release C2 U7 (O-S88-4): the org's "no document" accounts — a per-org
            drill-in like the cards above, for reviewers and super users. */}
        <Route path="/internal/clients/:orgId/no-document-accounts" element={<RequireInternalStaff><InternalClientNoDocumentAccounts /></RequireInternalStaff>} />
        {/* S98 P1d (U7): the org's account purposes — a per-org drill-in like
            the two above, for reviewers and super users. */}
        <Route path="/internal/clients/:orgId/account-purposes" element={<RequireInternalStaff><InternalClientAccountPurposes /></RequireInternalStaff>} />
        {/* S69 E5-UI / E8 (O-S69-16): a client's reports + account drill-down as
            seen by staff — read-only, org-addressed staff endpoints only. The
            router ranks by specificity, so declaration order is not relied on. */}
        <Route path="/internal/clients/:orgId/reports" element={<RequireInternalStaff><InternalClientReports /></RequireInternalStaff>} />
        <Route path="/internal/clients/:orgId/reports/account/:code" element={<RequireInternalStaff><InternalClientAccountLedger /></RequireInternalStaff>} />
        <Route path="/internal/staff"       element={<RequireInternalSuper><InternalStaff /></RequireInternalSuper>} />
        <Route path="/internal/assignments" element={<RequireInternalSuper><InternalAssignments /></RequireInternalSuper>} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
    </SubscriptionStatusProvider>
    </ConstructionStatusProvider>
    </ProjectSettingsProvider>
    </OrgProvider>
  );
};

export default App;

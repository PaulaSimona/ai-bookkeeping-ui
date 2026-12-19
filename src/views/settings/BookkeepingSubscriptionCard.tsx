// Settings → Subscription for a Bookkeeping Service business (S98 G49, AM-339 (3)).
//
// Reads ONLY the Tier 2 status (useSubscriptionStatus, the shared
// SubscriptionStatusProvider read of GET /api/accounting/stripe/subscription/);
// never Receipt Automation's /api/packages/user_package. Shares presentation
// only (Section, Spinner) with the Receipt Automation card (CLAUDE.md, Tier 2
// UI rule). No "Manage billing" and no "Upgrade plan": one link, "Manage
// subscription", to the plans page, for every member (that page is read-only
// for an accountant).
import { type FC } from 'react';
import { Link } from 'react-router-dom';
import { SETTINGS_PLAN_TEXT, useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { planNameOf } from '@/pages/accounting/AdvancedPlans';
import { Section, Spinner } from './ui';

interface PlanLine {
  text: string;
  // The usage bar's width in percent (presentation only), trial only.
  pct: number | null;
}

export const BookkeepingSubscriptionCard: FC = () => {
  const { phase, data } = useSubscriptionStatus();
  const s = phase === 'ready' ? data : null;

  let shown: PlanLine = { text: SETTINGS_PLAN_TEXT.fallback, pct: null };
  // AM-342 (LOW-3): access switched off by staff: T5, whatever the status.
  if (s?.has_access === false) {
    // T5.
  } else if (s?.complimentary) {
    shown = {
      text: SETTINGS_PLAN_TEXT.complimentary(s.plan_documents ?? SETTINGS_PLAN_TEXT.complimentaryDefaultDocuments),
      pct: null,
    };
  } else if (s?.status === 'trialing') {
    const days = s.trial?.days_left ?? null;
    const used = s.trial?.documents_used ?? null;
    const allowed = s.trial?.documents_allowed ?? null;
    // AM-342 (LOW-2): no allowance (null or <= 0): T5.
    if (days != null && used != null && allowed != null && allowed > 0) {
      shown = {
        text: SETTINGS_PLAN_TEXT.trial(days, used, allowed),
        pct: Math.max(0, Math.min(100, Math.round((used / allowed) * 100))),
      };
    }
  } else if (s?.status === 'active' || s?.status === 'past_due') {
    const name = planNameOf(s.plan);
    if (name && s.plan_documents != null) {
      shown = { text: SETTINGS_PLAN_TEXT.paid(name, s.plan_documents), pct: null };
    }
  }

  return (
    <Section title="Subscription" description="Your current plan and document quota.">
      {phase === 'loading' ? (
        <div className="flex h-16 items-center"><Spinner /></div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p data-testid="bookkeeping-plan-line" className="text-sm font-semibold text-gray-900">
              {shown.text}
            </p>
            <Link
              to="/accounting/subscription"
              className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-primary-hover)]"
            >
              {SETTINGS_PLAN_TEXT.manageSubscription}
            </Link>
          </div>
          {shown.pct != null && (
            <div data-testid="bookkeeping-usage-bar" className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
              <div className="h-full rounded-full bg-[var(--color-primary)] transition-all" style={{ width: `${shown.pct}%` }} />
            </div>
          )}
        </div>
      )}
    </Section>
  );
};

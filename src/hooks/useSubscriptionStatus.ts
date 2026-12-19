// useSubscriptionStatus (S98 G15 B6b, trace 5.2, 10.1) — the active business's
// Bookkeeping Service plan and status, read from
// GET /api/accounting/stripe/subscription/ by SubscriptionStatusProvider.
//
// Three phases, which every reader must tell apart:
//   - loading: nothing known yet;
//   - ready:   a 200 body with one of the eight known statuses;
//   - unknown: anything else (no answer, an error status, an unknown status
//              word, a body without a status). Unknown is NOT a state: it
//              shows no state sentence and no button (the B5-UI F-1 rule).
// The provider reads only when a component asks (this hook asks on mount).
// Without a provider the hook says "unknown" and calls nothing.
//
// Also here: the approved customer-facing words (G15_B6_TEXTS_APPROVED,
// items marked [B6] only), so each sentence has exactly one source, and the
// date rule (the UTC calendar date, as the e-mails write it).
import { createContext, useContext, useEffect } from 'react';

export const SUBSCRIPTION_STATUS_URL = '/api/accounting/stripe/subscription/';

export const KNOWN_STATUSES = [
  'none',
  'trialing',
  'active',
  'past_due',
  'paused',
  'unpaid',
  'incomplete',
  'ended',
] as const;
export type SubscriptionStatusWord = (typeof KNOWN_STATUSES)[number];

export type PlanKey = 'starter' | 'growth' | 'pro';

export interface TrialInfo {
  ends_at: string | null;
  days_left: number | null;
  documents_allowed: number | null;
  documents_used: number | null;
  documents_left: number | null;
}

// The route's body (stripe_t2_billing_views.py Tier2SubscriptionStatusView at
// fb03921), every nullable field typed nullable (trace 10.1). has_access
// comes with B6a: absent (undefined) means unknown, never true.
export interface SubscriptionStatus {
  status: SubscriptionStatusWord;
  plan: string | null;
  plan_documents: number | null;
  billed_plan: string | null;
  upgrade_pending: boolean;
  trial: TrialInfo | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  had_trial: boolean;
  can_start_checkout: boolean;
  has_billing_account: boolean;
  complimentary: boolean;
  can_manage: boolean;
  deletion_scheduled_for: string | null;
  has_access?: boolean;
}

export type SubscriptionPhase = 'loading' | 'ready' | 'unknown';

export interface RefetchOptions {
  // A failed re-read keeps the answer already held (the portal return's
  // bounded re-reads: a failure shows nothing new, trace 7.3).
  keepOnFailure?: boolean;
}

export interface SubscriptionStatusValue {
  phase: SubscriptionPhase;
  // Set only when phase is 'ready'.
  data: SubscriptionStatus | null;
  // Reads again; resolves to the new answer, or null when it is unknown.
  refetch: (options?: RefetchOptions) => Promise<SubscriptionStatus | null>;
  // Asks the provider to read (the hook calls it on mount).
  ask: () => void;
}

const isStr = (v: unknown): v is string => typeof v === 'string';
const strOrNull = (v: unknown): string | null => (isStr(v) && v !== '' ? v : null);
const numOrNull = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// A 200 body → the typed answer, or null (unknown) when the status is not one
// of the eight known words or the body is not an object.
export const parseSubscriptionStatus = (body: unknown): SubscriptionStatus | null => {
  if (body == null || typeof body !== 'object' || Array.isArray(body)) return null;
  const b = body as Record<string, unknown>;
  const status = b.status;
  if (!isStr(status) || !(KNOWN_STATUSES as readonly string[]).includes(status)) return null;
  const t = b.trial;
  const trial: TrialInfo | null =
    t != null && typeof t === 'object' && !Array.isArray(t)
      ? {
          ends_at: strOrNull((t as Record<string, unknown>).ends_at),
          days_left: numOrNull((t as Record<string, unknown>).days_left),
          documents_allowed: numOrNull((t as Record<string, unknown>).documents_allowed),
          documents_used: numOrNull((t as Record<string, unknown>).documents_used),
          documents_left: numOrNull((t as Record<string, unknown>).documents_left),
        }
      : null;
  const out: SubscriptionStatus = {
    status: status as SubscriptionStatusWord,
    plan: strOrNull(b.plan),
    plan_documents: numOrNull(b.plan_documents),
    billed_plan: strOrNull(b.billed_plan),
    upgrade_pending: b.upgrade_pending === true,
    trial,
    current_period_end: strOrNull(b.current_period_end),
    cancel_at_period_end: b.cancel_at_period_end === true,
    had_trial: b.had_trial === true,
    can_start_checkout: b.can_start_checkout === true,
    has_billing_account: b.has_billing_account === true,
    complimentary: b.complimentary === true,
    can_manage: b.can_manage === true,
    deletion_scheduled_for: strOrNull(b.deletion_scheduled_for),
  };
  // Only a real boolean counts; anything else stays absent (unknown).
  if (typeof b.has_access === 'boolean') out.has_access = b.has_access;
  return out;
};

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

// The UTC calendar date as the approved texts write it ("31 December 2026"),
// whatever the browser's zone (the B5-UI utcDate rule). A null or unreadable
// date gives null: the caller then shows no date at all.
export const utcDateOf = (iso: string | null | undefined): string | null => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
};

// The approved words ([B6] items of G15_B6_TEXTS_APPROVED_2026-12-16.md),
// character for character. Never edit one without the approved file.
// AM-267 (3): a live plan (trialing, active, past due) whose access is
// exactly false: the plans page shows only W21, the banner nothing.
// has_access absent: unknown, today's behaviour.
export const isLiveWithoutAccess = (s: SubscriptionStatus): boolean =>
  (s.status === 'trialing' || s.status === 'active' || s.status === 'past_due') && s.has_access === false;

export const SUB_TEXT = {
  // OD-1, verbatim; equal to the backend's accounting/quotas.py
  // TRIAL_ENDED_SENTENCE (fb03921 :98-100). W3, W18, W30.
  od1: 'Your trial has ended. Add a card to continue; your documents are kept.',
  w1: (date: string) => `Free trial: ends on ${date}. Your plan starts then if a card is on file.`,
  w2: (date: string) => `Free trial: ends on ${date}. The plan starts then if the owner has a card on file.`,
  w4: 'The free trial has ended. The documents are kept; the owner can add a card to continue.',
  w5: 'A payment did not go through, so new documents are not being processed. Your documents are kept. Update your card to continue.',
  w6: 'A payment did not go through, so new documents are not being processed. The documents are kept; the owner can update the card.',
  w7: 'Your last payment did not go through. The service is still running; please update your card.',
  w11: 'Your free trial has been used. Your plan starts today and is charged today.',
  w13Date: (date: string) => `Free trial ends on ${date}.`,
  w13NoDate: 'You are in your free trial.',
  w14: 'A smaller plan chosen during the trial starts when the trial ends.',
  w15: 'A larger plan starts as soon as its payment goes through. A smaller plan starts at your next billing date.',
  w16: (plan: string) => `Waiting for payment. Your ${plan} plan stays in place until the payment goes through.`,
  w17: (date: string) => `Your plan ends on ${date} and will not renew.`,
  w21: 'Your Bookkeeping Service is switched off. Please contact support and we will help you.',
  w21Link: 'contact support',
  w22: 'Your Bookkeeping Service access is provided by AI Bookkeeping. No plan is needed.',
  w23: 'Only the business owner can change the plan or billing.',
  // W24: the server's own sentence (stripe_t2_billing_views.py _deletion_pending).
  w24Server: 'Cancel the account deletion first.',
  w24Where: 'You can do this in Settings → Security.',
  w25: 'We could not load your plan.',
  w27: 'A change can take a minute to show here.',
  w28: 'Your plan could not be started right now. Reload the page to see your current plan.',
  w29: 'Your Receipt Automation plan will be set to end when your paid Bookkeeping Service plan starts. You can check it in Settings → Subscription → Manage billing.',
  w33: 'Kept. It will be processed once your plan is running.',
  w34: 'Setting up your Bookkeeping Service… This takes a few seconds.',
  w35: 'Your payment did not go through, so your plan has not started. Go to the plans page to update your card.',
  // Buttons and the plan card's mark.
  manageBilling: 'Manage billing',
  addCardResume: 'Add a card and resume',
  updateCard: 'Update card',
  changePlan: 'Change plan',
  currentPlan: 'Current plan',
  subscribe: 'Subscribe',
  tryAgain: 'Try again',
  checkAgain: 'Check again',
  goToPlans: 'Go to plans',
  // AM-339 (2): every card's button while the business is in its free trial.
  chooseThisPlan: 'Choose this plan',
} as const;

// AM-339 (3) (G49): Settings → Subscription for a Bookkeeping Service
// business. T1 is Paula's text; T3, T4, T5 and the 1-day / 0-day forms are the
// Manager's defaults. One source each.
export const SETTINGS_PLAN_TEXT = {
  // T1: N = trial.days_left, X = trial.documents_used, M = trial.documents_allowed.
  trial: (daysLeft: number, used: number, allowed: number): string => {
    const days = daysLeft <= 0 ? 'ends today' : daysLeft === 1 ? '1 day left' : `${daysLeft} days left`;
    return `Free trial · ${days} · ${used} of ${allowed} documents used`;
  },
  // T3: active or past_due, not complimentary.
  paid: (plan: string, documents: number): string => `${plan} · ${documents} documents per billing period`,
  // T4.
  complimentary: (documents: number): string => `Complimentary · ${documents} documents per calendar month`,
  // T4 when the status read gives no plan_documents.
  complimentaryDefaultDocuments: 150,
  // T5: any other or unknown status.
  fallback: 'Bookkeeping Service',
  manageSubscription: 'Manage subscription',
} as const;

// Paused, unpaid or incomplete: the service is stopped for this business and
// a card would restart it. Only when the business has access (has_access ===
// true; false = switched off by staff, absent = unknown: AM-260, AM-266 (3))
// and is not complimentary (access given by staff, no plan to pay: AM-266 (2)).
export const isStoppedWithCard = (s: SubscriptionStatus | null): boolean =>
  s != null &&
  s.has_access === true &&
  !s.complimentary &&
  (s.status === 'paused' || s.status === 'unpaid' || s.status === 'incomplete');

export const SubscriptionStatusContext = createContext<SubscriptionStatusValue>({
  phase: 'unknown',
  data: null,
  refetch: () => Promise.resolve(null),
  ask: () => {},
});

// Reads the shared value; asks the provider to read for the active business.
export const useSubscriptionStatus = (): SubscriptionStatusValue => {
  const value = useContext(SubscriptionStatusContext);
  const { ask } = value;
  useEffect(() => {
    ask();
  }, [ask]);
  return value;
};

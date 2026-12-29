// Bookkeeping Service plans page (S45 §21 Chain C, route /accounting/subscription).
//
// Deliberate inversion: this page renders for ANY authenticated user, including a
// NON-entitled org owner (that is who buys). It is therefore mounted WITHOUT the
// RequireTier2 wrapper (App.tsx), and it does NOT call useOrgMe/useAccounts —
// that endpoint is require_tier2-gated and 403s for the exact user this page
// targets. Auth comes from PrivateLayout; can_manage_org is enforced backend-side
// on the checkout POST. Page shell mirrors the TaxProfile precedent.
//
// Customer-facing name is "Bookkeeping Service"; the words "Advanced"/"Tier 2"
// appear in no user-facing string (O-S45-2).
//
// S98 G15 B6b (trace 3.1, 3.2, 7.3, 10): the page shows the business's real
// subscription state from the shared status read (useSubscriptionStatus).
// A button is drawn only from a ready answer with can_manage true; an
// accountant sees W23 and no button; loading shows the cards without buttons;
// a failed read shows W25 and "Try again" only. A checkout 409 re-reads the
// status; if that fails, the 409's code decides. On the return from the
// billing portal the page re-reads at most 5 times, 3 seconds apart.
// Words: G15_B6_TEXTS_APPROVED ([B6] items), through SUB_TEXT.
import { type FC, type ReactElement, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import api from '@/utils/api';
import {
  differsFromMarker,
  takePortalMarker,
  useTier2Billing,
  type PortalMarker,
} from '@/hooks/useTier2Billing';
import {
  SUB_TEXT,
  isLiveWithoutAccess,
  useSubscriptionStatus,
  utcDateOf,
  type SubscriptionStatus,
} from '@/hooks/useSubscriptionStatus';
import { useClearSignupChoice } from '@/hooks/useSignupChoice';
import * as signupChoice from '@/utils/signupChoice';
import { getActiveOrgId, userKeyOf } from '@/utils/activeOrg';
import { useOptionalOrgContext } from '@/context/OrgContext';
import { setUser } from '@/store/features/authSlice';
import { type RootState } from '@/store/store';
import { REVIEW_NOTE } from '@/constants/constructionSale';
import { CONSTRUCTION_FOR_SALE, ConstructionCard } from './ConstructionCard';

interface PlanDef {
  key: string;
  name: string;
  price: string;
  docs: string;
  note: string;
  tag: string | null;
  highlight: boolean;
  priceId?: string;
}

const T2_PLANS: PlanDef[] = [
  {
    key: 'starter',
    name: 'Starter',
    price: '$99 CAD/USD per month',
    docs: '150 documents',
    note: 'For owner-operated businesses with steady, modest volume.',
    tag: null,
    highlight: false,
    priceId: import.meta.env.VITE_STRIPE_T2_STARTER_PRICE_ID as string | undefined,
  },
  {
    key: 'growth',
    name: 'Growth',
    price: '$199 CAD/USD per month',
    docs: '250 documents',
    note: 'For growing businesses with suppliers, clients, and regular invoicing.',
    tag: 'Most chosen',
    highlight: true,
    priceId: import.meta.env.VITE_STRIPE_T2_GROWTH_PRICE_ID as string | undefined,
  },
  {
    key: 'pro',
    name: 'Pro',
    price: '$399 CAD/USD per month',
    docs: '500 documents',
    note: 'For higher-volume businesses that want everything maintained.',
    tag: null,
    highlight: false,
    priceId: import.meta.env.VITE_STRIPE_T2_PRO_PRICE_ID as string | undefined,
  },
];

// Feature comparison (extracted verbatim). Left column = Receipt Automation
// (Tier 1 product name), right = Bookkeeping Service.
const COMPARISON: Array<[string, string, string]> = [
  ['AI document processing', 'Included', 'Included'],
  ['Automatic categorization', 'Expense categories', 'Full accounting treatment'],
  ['GST/HST tracking', 'Input tax credits on receipts', 'Tax collected, credits, and filing periods'],
  ['Full double-entry books', 'Not included', 'Included'],
  ['Human review of uncertain entries', 'Not included', 'Trained reviewers on our staff'],
  ['Bank and credit-card connections', 'Not included', 'Included, via Plaid'],
  ['Reconciliation', 'Not included', 'Handled for you'],
  ['Financial statements', 'Expense and tax reports', 'Profit & Loss and Balance Sheet'],
  ['Receivables and payables', 'Not included', 'Client and supplier balances with aging'],
  ['Financial visibility dashboard', 'Expense summaries', 'Cash, profit, taxes, and cash flow'],
  ['Accountant access', 'Share exported files', 'Their own workspace, by invitation'],
  ['Tax-time reporting', 'Annual Excel workbook', 'Full report package, plus workspace access'],
];
// CON-14d (AM-527 B): while construction is for sale this promise carries a
// "*", with REVIEW_NOTE under the table. Not for sale: nothing changes.
const STARRED = 'Trained reviewers on our staff';


type Notice = { kind: 'info' | 'error'; text: string } | null;

// What a card's button does, if it has one.
type CardAction =
  | { kind: 'checkout'; label: string; below: string }
  | { kind: 'portal'; label: string }
  | null;

interface CardView {
  action: CardAction;
  current: boolean; // W9: this card is the plan in force
  waiting: string | null; // W16 on the billed plan's card
}

// A checkout 409 whose re-read failed: the 409's code decides (trace 3.2).
interface Refusal {
  code: string | null;
}

// Trace 7.3: on the return from the portal, at most 5 re-reads, 3 s apart.
export const PORTAL_REREADS = 5;
export const PORTAL_REREAD_MS = 3000;

// A first trial's button and the line under it, on the cards (the chosen
// plan's box has its own words since S98 G61).
const FIRST_TRIAL_LABEL = 'Start Free Trial';
const FIRST_TRIAL_BELOW = '15-day free trial · no card needed · cancel anytime';
// S98 G60 (AM-444): the chosen plan's card says so.
const CHOSEN_BADGE = 'Your choice';
// S98 G61 (AM-448): the box's words, approved by Paula. The name, the number
// of documents and the price come from T2_PLANS, never from the address.
const CHOSEN_BUTTON = 'Start my free trial';
const CHOSEN_BELOW = 'No card needed. Nothing is charged during the 15 days. Cancel anytime.';
export const chosenTerms = (plan: { docs: string; price: string }): string =>
  `${plan.docs} a month. ${plan.price} after your 15-day free trial.`;
// S98 G61 (R-2): once the answer is "go to Stripe" the button stays busy while
// the browser leaves. A page restored by Back (pageshow, persisted) is live
// again at once; a page that never leaves is live again after this long.
export const LEAVING_MS = 15000;
// S98 G65 (AM-484 (2) g): in the box, in place of the terms line, while the
// page opens Stripe's page by itself.
export const OPENING_WORDS = 'Taking you to the secure page to start your free trial…';

// Who pressed: the box or a card (only the pressed one says "Starting…").
type Busy = { key: string; from: 'box' | 'card' } | null;

const LIVE_STATUSES = ['trialing', 'active', 'past_due'];
const STOPPED_STATUSES = ['paused', 'unpaid', 'incomplete'];
const PLAN_KEYS = T2_PLANS.map((p) => p.key);
export const planNameOf = (key: string | null): string | null =>
  T2_PLANS.find((p) => p.key === key)?.name ?? null;

const PlanCard: FC<{
  plan: PlanDef;
  view: CardView;
  busy: boolean;
  startsOff: boolean;
  portalBusy: boolean;
  chosen: boolean;
  onCheckout: (p: PlanDef) => void;
  onPortal: () => void;
}> = ({ plan, view, busy, startsOff, portalBusy, chosen, onCheckout, onPortal }) => {
  const cardCls = plan.highlight
    ? 'bg-gray-900 text-white border border-gray-900'
    : 'bg-white text-gray-900 border border-gray-200';
  const muted = plan.highlight ? 'text-gray-400' : 'text-gray-500';
  const ctaCls = plan.highlight
    ? 'bg-[var(--color-primary)] text-white hover:bg-[var(--color-primary-hover)]'
    : 'bg-white text-gray-900 border border-gray-300 hover:bg-gray-50';
  const btnCls = `inline-flex h-11 items-center justify-center rounded-lg px-5 text-sm font-semibold transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${ctaCls}`;
  const { action } = view;
  // S98 G60 (AM-444): the chosen plan's card says so, in place of its own badge.
  const tag = chosen ? CHOSEN_BADGE : plan.tag;

  return (
    <div data-testid={`plan-card-${plan.key}`} className={`flex flex-col rounded-2xl p-6 shadow-sm ${cardCls}`}>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-lg font-semibold">{plan.name}</h3>
        {tag && (
          <span
            data-testid={`plan-badge-${plan.key}`}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              // S98 G61 (R-7): on a white card the darker blue reaches 4.5 : 1.
              plan.highlight ? 'bg-[var(--color-primary)]/20 text-blue-300' : 'bg-[var(--color-primary)]/10 text-[var(--color-primary-hover)]'
            }`}
          >
            {tag}
          </span>
        )}
      </div>
      <div className="mb-1 text-2xl font-bold">{plan.price}</div>
      <div className={`mb-4 text-sm ${muted}`}>{plan.docs}</div>
      <p className={`mb-6 flex-1 text-sm ${muted}`}>{plan.note}</p>
      {view.current && (
        <div className="inline-flex h-11 items-center justify-center rounded-lg border border-emerald-300 bg-emerald-50 px-5 text-sm font-semibold text-emerald-700">
          {SUB_TEXT.currentPlan}
        </div>
      )}
      {action?.kind === 'checkout' && (
        <>
          <button
            type="button"
            // S98 G61 (R-9): while any start is out, every start button is off.
            disabled={!plan.priceId || startsOff}
            onClick={() => onCheckout(plan)}
            className={btnCls}
          >
            {busy ? 'Starting…' : action.label}
          </button>
          <p className={`mt-2 text-center text-xs ${muted}`}>{action.below}</p>
        </>
      )}
      {action?.kind === 'portal' && (
        <button type="button" disabled={portalBusy} onClick={onPortal} className={btnCls}>
          {action.label}
        </button>
      )}
      {view.waiting && <p className={`mt-2 text-center text-xs ${muted}`}>{view.waiting}</p>}
    </div>
  );
};

// W21 with its link to support; the sentence stays one constant.
const SwitchedOff: FC = () => {
  const [before, after] = SUB_TEXT.w21.split(SUB_TEXT.w21Link);
  return (
    <p>
      {before}
      <Link to="/support" className="font-medium text-[var(--color-primary)] hover:underline">
        {SUB_TEXT.w21Link}
      </Link>
      {after}
    </p>
  );
};

// CON-14c: constructionForSale is the sale's state (CONSTRUCTION_FOR_SALE
// unless a test gives it); while it is false the page is today's.
export const AdvancedPlans: FC<{ constructionForSale?: boolean }> = ({ constructionForSale = CONSTRUCTION_FOR_SALE }) => {
  const { createCheckout, openPortal } = useTier2Billing();
  const { phase, data, refetch } = useSubscriptionStatus();
  useClearSignupChoice();
  // S98 G60 (AM-444): the size pressed on the website, as one of the three
  // constants; the plan shown is T2_PLANS's, never anything from the address.
  const [searchParams] = useSearchParams();
  // The account's data (the server's choice) and the business on screen.
  const account = useSelector((st: RootState) => st.auth.user);
  const accountRef = useRef(account);
  accountRef.current = account;
  const serverChoice = signupChoice.serverChoiceOf(account);
  const orgContext = useOptionalOrgContext();
  const renderedOrgId = orgContext?.activeOrgId ?? null;
  const orgRef = useRef(renderedOrgId);
  orgRef.current = renderedOrgId;
  // S98 G65 F-3 (AM-490 D2): a size in the address wins; without one (Stripe's
  // own arrow comes back to /accounting/subscription) the box takes the
  // server's choice, so every way back shows "You chose …".
  const addressSize = signupChoice.sizeOf(searchParams.get(signupChoice.SIZE_NAME));
  const chosenSize = addressSize ?? serverChoice?.size ?? null;
  const chosenPlanDef = chosenSize ? T2_PLANS.find((p) => p.key === chosenSize) ?? null : null;
  const checkoutInFlight = useRef(false);
  // S98 G65: once per page, the page opens Stripe by itself at most once;
  // any start on this page (by itself or by a press) ends that.
  const autoTried = useRef(false);
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;

  const [busy, setBusy] = useState<Busy>(null);
  const leaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const [manageHidden, setManageHidden] = useState(false);
  const [managing, setManaging] = useState(false);
  const [manageError, setManageError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [stateError, setStateError] = useState<string | null>(null);
  const [hasReceiptPlan, setHasReceiptPlan] = useState(false);
  const [stale, setStale] = useState(false);

  // Only a ready answer draws anything state-specific.
  const s: SubscriptionStatus | null = phase === 'ready' ? data : null;
  const owner = s?.can_manage === true;
  const deletion = s != null && s.deletion_scheduled_for != null;
  const mayPress = s != null && owner && !deletion && !s.complimentary && refusal === null;
  // AM-267 (3): a live plan without access: W21 only, no buttons, no portal.
  const switchedOffLive = s != null && isLiveWithoutAccess(s);
  // The one state in which the cards say "Start Free Trial": this owner may
  // start the business's first trial.
  const firstTrialPossible =
    s != null &&
    mayPress &&
    !switchedOffLive &&
    s.status === 'none' &&
    s.can_start_checkout === true &&
    !s.had_trial;
  // S98 G60 (AM-444): the box above the cards, ONLY in that state.
  // S98 G61 (R-4): and only with a price ID; without one the page is as
  // without a choice (no box, no badge).
  const chosenPlan = firstTrialPossible && chosenPlanDef?.priceId ? chosenPlanDef : null;

  // ── S98 G63 (AM-466 (4)): "Use the Document Organizer instead" ─────────────
  // Shown only when /me gave the server's choice AND this owner may start the
  // business's first trial. One press, one call, off while a start is out:
  // the POST (no body), then the browser's own flag removed, the choice taken
  // out of the account's data in the store, then /dashboard. A failed POST or
  // DISMISS_WAIT_MS without an answer leaves all the same (the next sign-in
  // asks again). Nothing else on the page changes, except (F-3, AM-479 A):
  // from the press until the page is left, every Start is off and
  // handleCheckout returns at once.
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const showDismiss = serverChoice !== null && firstTrialPossible;
  const dismissInFlight = useRef(false);
  const [dismissing, setDismissing] = useState(false);
  // CON-14a (AM-450 2): "Request setup" only from a ready status, for the
  // owner, with no deletion open (nor one the server named in a 409's code);
  // in every plan state, complimentary included.
  // Review F-6 (AM-484 3): and nothing of the card once the dismissal is pressed.
  const constructionRequest =
    s != null && owner && !deletion && refusal?.code !== 'account_deletion_pending' && !dismissing;
  // Review F-6: while a Construction request is out the dismissal is off
  // (a count, as requests for two businesses can be out at once); while the
  // dismissal is on its way the card may not start one.
  const requestsOut = useRef(0);
  const [requestOut, setRequestOut] = useState(false);
  const onRequestOut = (out: boolean): boolean => {
    if (out) {
      if (dismissInFlight.current) return false;
      requestsOut.current += 1;
    } else {
      requestsOut.current = Math.max(0, requestsOut.current - 1);
    }
    setRequestOut(requestsOut.current > 0);
    return true;
  };
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const handleDismiss = async () => {
    if (dismissInFlight.current || checkoutInFlight.current || busy !== null || requestsOut.current > 0) return;
    dismissInFlight.current = true;
    setDismissing(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        api.post(signupChoice.DISMISS_URL),
        new Promise((resolve) => {
          timer = setTimeout(resolve, signupChoice.DISMISS_WAIT_MS);
        }),
      ]);
    } catch {
      /* a failed POST leaves all the same */
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
    const latest = accountRef.current;
    signupChoice.remove(userKeyOf(latest));
    dispatch(setUser(signupChoice.withoutServerChoice(latest)));
    if (mounted.current) navigate(signupChoice.DISMISS_TARGET);
  };
  // At least 44 px high, 4.5 : 1 (gray-600 on white or gray-50), reachable by Tab.
  const dismissLink = (
    <button
      type="button"
      data-testid="plan-dismiss"
      onClick={() => void handleDismiss()}
      disabled={busy !== null || dismissing || requestOut}
      className="mt-1 inline-flex min-h-11 items-center text-left text-sm font-medium text-gray-600 underline underline-offset-2 hover:text-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)] disabled:cursor-not-allowed disabled:opacity-50"
    >
      {signupChoice.DISMISS_LABEL}
    </button>
  );

  // ── The portal return (trace 7.3) ──────────────────────────────────────────
  // The marker is taken (and removed) FIRST, once per mount; then at most 5
  // re-reads, 3 s apart, stopping at the first answer that differs from what
  // was read before leaving. A failed re-read counts and changes nothing.
  const markerRef = useRef<PortalMarker | null | undefined>(undefined);
  const pollStop = useRef(false);
  useEffect(() => {
    if (markerRef.current === undefined) markerRef.current = takePortalMarker();
    const marker = markerRef.current;
    if (!marker) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reads = 0;
    const tick = async () => {
      if (cancelled || pollStop.current) return;
      reads += 1;
      const answer = await refetchRef.current({ keepOnFailure: true });
      if (cancelled || pollStop.current) return;
      if (answer && differsFromMarker(answer, marker)) {
        pollStop.current = true;
        return;
      }
      if (reads >= PORTAL_REREADS) {
        setStale(true);
        return;
      }
      timer = setTimeout(tick, PORTAL_REREAD_MS);
    };
    timer = setTimeout(tick, PORTAL_REREAD_MS);
    return () => {
      cancelled = true;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, []);
  // The page load's own answer may already show the change: no re-read then.
  useEffect(() => {
    const marker = markerRef.current;
    if (marker && s && differsFromMarker(s, marker)) pollStop.current = true;
  }, [s]);
  // A start is over: the guard and the busy state are released.
  const releaseStart = () => {
    if (leaveTimer.current !== null) clearTimeout(leaveTimer.current);
    leaveTimer.current = null;
    checkoutInFlight.current = false;
    setBusy(null);
    setAutoOpening(false);
  };
  const releaseRef = useRef(releaseStart);
  releaseRef.current = releaseStart;
  useEffect(
    () => () => {
      if (leaveTimer.current !== null) clearTimeout(leaveTimer.current);
    },
    [],
  );
  // A return by the Back button can restore the page without a load (and,
  // after Stripe, as it was: "Starting…" and all; R-2).
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (!e.persisted) return;
      releaseRef.current();
      void refetchRef.current();
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);
  const marker = markerRef.current ?? null;
  const showCheckAgain = stale && s != null && marker != null && !differsFromMarker(s, marker);

  // ── W29: the owner pays for Receipt Automation (trialing or paused) ────────
  const wantsReceiptPlan =
    s != null &&
    owner &&
    !deletion &&
    !s.complimentary &&
    refusal === null &&
    !switchedOffLive &&
    (s.status === 'trialing' || (s.status === 'paused' && s.has_access === true));
  useEffect(() => {
    if (!wantsReceiptPlan) {
      setHasReceiptPlan(false);
      return;
    }
    let cancelled = false;
    api
      .get('/api/packages/user_package')
      .then((res) => {
        if (!cancelled) setHasReceiptPlan(res?.status === 200 && res.data?.has_subscription === true);
      })
      .catch(() => {
        if (!cancelled) setHasReceiptPlan(false);
      });
    return () => {
      cancelled = true;
    };
  }, [wantsReceiptPlan]);

  // ── Actions ────────────────────────────────────────────────────────────────
  const handleCheckout = async (plan: PlanDef, from: 'box' | 'card') => {
    // S98 G63 F-3 (AM-479 A): from the press of "Use the Document Organizer
    // instead" until the page is left, no start (the flag is never cleared).
    if (dismissInFlight.current) return;
    if (!plan.priceId || !mayPress) return;
    // S98 G60 (AM-444): one press, one call, even for two presses before a
    // render (the chosen plan's box and every card share this guard).
    if (checkoutInFlight.current) return;
    checkoutInFlight.current = true;
    autoTried.current = true;
    setNotice(null);
    setBusy({ key: plan.key, from });
    let leaving = false;
    // S98 G65 F-1 (AM-490 D1): Stripe opens only if, when the answer comes,
    // this page is still there with the same business and the same account
    // (not after Dashboard, Log out or a business switch), by itself or by a
    // press.
    const startOrg = orgRef.current;
    const startAccount = userKeyOf(accountRef.current);
    const stillHere = () =>
      mounted.current &&
      orgRef.current === startOrg &&
      getActiveOrgId() === startOrg &&
      userKeyOf(accountRef.current) === startAccount;
    try {
      const out = await createCheckout(plan.priceId, stillHere);
      if (out.kind === 'redirect') {
        // S98 G61 (R-2): the page is navigating to Stripe; stay busy, so a
        // second press cannot make a second Stripe page.
        leaving = true;
        leaveTimer.current = setTimeout(() => releaseRef.current(), LEAVING_MS);
      } else if (out.kind === 'refused') {
        // Read the status again and render that state; if the read fails,
        // the 409's code decides (never "already active" from the 409 alone).
        const again = await refetch({ keepOnFailure: true });
        setRefusal(again ? null : { code: out.code });
      } else if (out.kind === 'not_configured') {
        setNotice({ kind: 'info', text: 'Billing is not configured yet — please contact support.' });
      } else if (out.kind === 'error') {
        setNotice({ kind: 'error', text: out.message });
      }
      // out.kind === 'left': the page was left or shows another business or
      // account now; nothing to show, the start is released below.
    } finally {
      if (!leaving) releaseStart();
    }
  };

  // ── S98 G65 (AM-484 (2)): straight to Stripe, once ────────────────────────
  // A person whose choice the SERVER holds, with a size, lands here on that
  // size's address; the page then opens Stripe's page by itself through the
  // box's own start (handleCheckout, from 'box'), so every rule of the button
  // holds: chosenPlan stands only for an owner who may start the business's
  // first trial, with a price and no deletion. Never from the address or the
  // browser's flag alone (the size in the address must be the server's), once
  // per page (also under React's double effect), once per account and browser
  // (signupChoice.markOpened, written before the call; no storage: nothing),
  // never while the page is hidden, never on the return from the portal, never
  // after the business was switched on this page, never while the dismissal
  // or a start is out. Back from Stripe restores the page (pageshow) or loads
  // it again: the mark is there, nothing opens. A start that fails leaves the
  // page as after a press that fails.
  const [autoOpening, setAutoOpening] = useState(false);
  const [pageVisible, setPageVisible] = useState(() => document.visibilityState !== 'hidden');
  useEffect(() => {
    const onVisibility = () => setPageVisible(document.visibilityState !== 'hidden');
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  const firstOrgId = useRef(renderedOrgId);
  // AM-490 D2: the opening stays tied to the size IN THE ADDRESS (the box may
  // take the server's size; without ?size= nothing ever opens by itself).
  const autoPlan =
    chosenPlan && addressSize === chosenPlan.key && serverChoice?.size === chosenPlan.key ? chosenPlan : null;
  useEffect(() => {
    if (autoTried.current || !autoPlan || !pageVisible) return;
    if (markerRef.current) return; // the return from the billing portal
    if (dismissInFlight.current || checkoutInFlight.current || busy !== null) return;
    autoTried.current = true;
    // The business switched on this page (or in the second before): nothing.
    if (renderedOrgId !== firstOrgId.current || getActiveOrgId() !== renderedOrgId) return;
    if (!signupChoice.markOpened(userKeyOf(account), Date.now())) return;
    setAutoOpening(true);
    void handleCheckout(autoPlan, 'box');
    // handleCheckout is the page's own start; it reads the latest state itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlan, pageVisible, busy, renderedOrgId]);

  // The W26 block's button (today's behaviour: a 400 hides the block).
  const handlePortal = async () => {
    setManageError(null);
    setManaging(true);
    try {
      const out = await openPortal(s);
      if (out.kind === 'never_subscribed') {
        setManageHidden(true);
      } else if (out.kind === 'error') {
        setManageError(out.message);
      }
    } finally {
      setManaging(false);
    }
  };

  // "Change plan", "Add a card and resume", "Update card": the plain portal
  // (no deep link exists, AM-257 (1)).
  const handleStatePortal = async () => {
    setStateError(null);
    setOpening(true);
    try {
      const out = await openPortal(s);
      if (out.kind === 'error') setStateError(out.message);
    } finally {
      setOpening(false);
    }
  };

  // ── What each card shows (trace 3.1) ──────────────────────────────────────
  const cardViewOf = (plan: PlanDef): CardView => {
    if (!s || refusal || switchedOffLive) return { action: null, current: false, waiting: null };
    const live = LIVE_STATUSES.includes(s.status);
    const knownPlan = s.plan != null && PLAN_KEYS.includes(s.plan);
    const current = live && knownPlan && owner && s.plan === plan.key;
    const waiting =
      live &&
      owner &&
      !deletion &&
      knownPlan &&
      s.upgrade_pending &&
      s.billed_plan === plan.key &&
      s.billed_plan !== s.plan
        ? SUB_TEXT.w16(planNameOf(s.plan) as string)
        : null;
    // AM-339 (2): during the free trial no card is "Current plan"; an owner who
    // may press sees "Choose this plan" on all three (the same portal as
    // "Change plan"), a reader who may not press sees no button.
    if (s.status === 'trialing') {
      if (!mayPress) return { action: null, current: false, waiting };
      return { action: { kind: 'portal', label: SUB_TEXT.chooseThisPlan }, current: false, waiting };
    }
    if (!mayPress) return { action: null, current, waiting };
    if (firstTrialPossible) {
      return {
        action: { kind: 'checkout', label: FIRST_TRIAL_LABEL, below: FIRST_TRIAL_BELOW },
        current,
        waiting,
      };
    }
    if (s.status === 'ended' && s.can_start_checkout) {
      return { action: { kind: 'checkout', label: SUB_TEXT.subscribe, below: SUB_TEXT.w11 }, current, waiting };
    }
    if (live && !current) {
      return { action: { kind: 'portal', label: SUB_TEXT.changePlan }, current, waiting };
    }
    return { action: null, current, waiting };
  };

  // ── The state lines above the cards ───────────────────────────────────────
  const stateButton = (label: string) => (
    <button
      type="button"
      disabled={opening}
      onClick={handleStatePortal}
      className="mt-3 inline-flex h-10 items-center justify-center rounded-lg bg-[var(--color-primary)] px-4 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-primary-hover)] disabled:opacity-50"
    >
      {label}
    </button>
  );

  const alertBox = (text: string, button: string) => (
    <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
      <p>{text}</p>
      {stateButton(button)}
    </div>
  );

  const stateSection = () => {
    if (!s) return null;
    const lines: ReactElement[] = [];
    const line = (key: string, text: string) => lines.push(<p key={key}>{text}</p>);
    let alert: ReactElement | null = null;

    if (refusal) {
      if (refusal.code === 'account_deletion_pending') {
        line('w24a', SUB_TEXT.w24Server);
        line('w24b', SUB_TEXT.w24Where);
      } else {
        // No code, or a stopped plan's code (paused / unpaid / incomplete):
        // W28 claims nothing about access (AM-266 (4)); no button.
        line('w28', SUB_TEXT.w28);
      }
    } else if (!owner) {
      line('w23', SUB_TEXT.w23);
    } else if (deletion) {
      line('w24a', SUB_TEXT.w24Server);
      line('w24b', SUB_TEXT.w24Where);
    } else if (s.complimentary) {
      line('w22', SUB_TEXT.w22);
    } else if (switchedOffLive) {
      // AM-267 (3), AM-278 (4): in the status step's place, after W23, W24, W22.
      lines.push(<SwitchedOff key="w21" />);
    } else {
      const endsLine = () => {
        const end = s.cancel_at_period_end ? utcDateOf(s.current_period_end) : null;
        if (end) line('w17', SUB_TEXT.w17(end));
      };
      switch (s.status) {
        case 'trialing': {
          const date = utcDateOf(s.trial?.ends_at);
          line('w13', date ? SUB_TEXT.w13Date(date) : SUB_TEXT.w13NoDate);
          line('w14', SUB_TEXT.w14);
          endsLine();
          if (hasReceiptPlan) line('w29', SUB_TEXT.w29);
          break;
        }
        case 'active':
          line('w15', SUB_TEXT.w15);
          endsLine();
          break;
        case 'past_due':
          alert = alertBox(SUB_TEXT.w7, SUB_TEXT.updateCard);
          line('w15', SUB_TEXT.w15);
          endsLine();
          break;
        case 'paused':
        case 'unpaid':
        case 'incomplete':
          if (s.has_access === true) {
            alert =
              s.status === 'paused'
                ? alertBox(SUB_TEXT.od1, SUB_TEXT.addCardResume)
                : alertBox(SUB_TEXT.w5, SUB_TEXT.updateCard);
            if (s.status === 'paused' && hasReceiptPlan) line('w29', SUB_TEXT.w29);
          } else if (s.has_access === false) {
            lines.push(<SwitchedOff key="w21" />);
          }
          // has_access absent: unknown — no state card.
          break;
        default:
          // none, ended: the cards say it.
          break;
      }
    }

    if (!alert && lines.length === 0 && !stateError) return null;
    return (
      <div data-testid="plan-state" className="mb-6 space-y-3">
        {alert}
        {lines.length > 0 && (
          <div className="space-y-1 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
            {lines}
          </div>
        )}
        {stateError && <p className="text-sm text-red-600">{stateError}</p>}
      </div>
    );
  };

  // W26: only with a billing account, for the owner, with no deletion open,
  // and never for a stopped business whose access is not known to be on.
  const showManage =
    s != null &&
    mayPress &&
    s.has_billing_account &&
    !manageHidden &&
    !switchedOffLive &&
    !(STOPPED_STATUSES.includes(s.status) && s.has_access !== true);

  const ManageBlock = () => (
    <div className="mt-8 rounded-2xl border border-gray-200 bg-white p-6">
      <h3 className="text-base font-semibold text-gray-900">Manage subscription</h3>
      <p className="mt-1 text-sm text-gray-500">
        Update your payment method, view invoices, or cancel from the billing portal.
      </p>
      {manageError && <p className="mt-3 text-sm text-red-600">{manageError}</p>}
      <button
        type="button"
        disabled={managing}
        onClick={handlePortal}
        className="mt-4 inline-flex h-11 items-center justify-center rounded-lg border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-900 transition-colors hover:bg-gray-50 disabled:opacity-50"
      >
        {managing ? 'Opening…' : 'Open billing portal'}
      </button>
    </div>
  );

  return (
    <div className="min-h-full bg-gray-50 text-gray-900">
      <div className="mx-auto max-w-5xl px-6 py-8">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-gray-900">Bookkeeping Service</h1>
          <p className="mt-1 text-sm text-gray-500">
            Full double-entry books, human review, and tax-ready reports — kept current for you.
          </p>
          {showDismiss && !chosenPlan && dismissLink}
        </div>

        {phase === 'unknown' && (
          <div data-testid="plan-unknown" className="mb-6 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
            <p>{SUB_TEXT.w25}</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-3 inline-flex h-10 items-center justify-center rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-900 transition-colors hover:bg-gray-50"
            >
              {SUB_TEXT.tryAgain}
            </button>
          </div>
        )}

        {stateSection()}

        {showCheckAgain && (
          <div data-testid="plan-check-again" className="mb-6 rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-700">
            <p>{SUB_TEXT.w27}</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-3 inline-flex h-10 items-center justify-center rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-900 transition-colors hover:bg-gray-50"
            >
              {SUB_TEXT.checkAgain}
            </button>
          </div>
        )}

        {notice && (
          <div
            role={notice.kind === 'error' ? 'alert' : undefined}
            className={`mb-6 rounded-xl border px-4 py-3 text-sm ${
              notice.kind === 'error'
                ? 'border-red-200 bg-red-50 text-red-700'
                : 'border-gray-200 bg-white text-gray-700'
            }`}
          >
            {notice.text}
          </div>
        )}

        {chosenPlan && (
          <div
            data-testid="plan-chosen"
            className="mb-6 rounded-2xl border-2 border-[var(--color-primary)] bg-white p-6 shadow-sm"
          >
            <h2 className="text-lg font-semibold text-gray-900">You chose {chosenPlan.name}</h2>
            {/* S98 G65 (AM-484 (2) g): announced while the page opens Stripe's page by itself. */}
            <div role="status">
              <p className="mt-1 text-sm text-gray-600">
                {autoOpening && busy?.from === 'box' ? OPENING_WORDS : chosenTerms(chosenPlan)}
              </p>
            </div>
            {/* On a phone the button has the full width of the box. */}
            <button
              type="button"
              disabled={busy !== null || dismissing}
              onClick={() => void handleCheckout(chosenPlan, 'box')}
              className="mt-4 inline-flex h-11 items-center justify-center rounded-lg bg-[var(--color-primary)] px-5 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-primary-hover)] disabled:cursor-not-allowed disabled:opacity-50 max-md:w-full"
            >
              {busy?.from === 'box' ? 'Starting…' : CHOSEN_BUTTON}
            </button>
            <p className="mt-2 text-xs text-gray-500">{CHOSEN_BELOW}</p>
            {showDismiss && <div>{dismissLink}</div>}
          </div>
        )}

        <div data-testid="plan-cards" className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {T2_PLANS.map((plan) => (
            <PlanCard
              key={plan.key}
              plan={plan}
              view={cardViewOf(plan)}
              busy={busy?.from === 'card' && busy.key === plan.key}
              startsOff={busy !== null || dismissing}
              portalBusy={opening}
              chosen={chosenPlan?.key === plan.key}
              onCheckout={(p) => void handleCheckout(p, 'card')}
              onPortal={handleStatePortal}
            />
          ))}
        </div>

        <ConstructionCard forSale={constructionForSale} canRequest={constructionRequest} onRequestOut={onRequestOut} />

        {showManage && ManageBlock()}

        {/* Feature comparison */}
        <div className="mt-12 overflow-x-auto rounded-2xl border border-gray-200 bg-white">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-left text-gray-500">
                <th className="px-5 py-3 font-medium">What you get</th>
                <th className="px-5 py-3 font-medium">Receipt Automation</th>
                <th className="px-5 py-3 font-medium text-gray-900">Bookkeeping Service</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON.map(([label, a, b]) => (
                <tr key={label} className="border-b border-gray-100 last:border-0">
                  <td className="px-5 py-3 text-gray-700">{label}</td>
                  <td className="px-5 py-3 text-gray-500">{a}</td>
                  <td className="px-5 py-3 font-medium text-gray-900">{b}{constructionForSale && b === STARRED ? '*' : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {constructionForSale && <p className="mt-3 text-xs text-gray-600">{REVIEW_NOTE}</p>}

        <p className="mt-6 text-center text-xs text-gray-400">
          Questions? <Link to="/support" className="font-medium text-[var(--color-primary)] hover:underline">Contact support</Link>
        </p>
      </div>
    </div>
  );
};

// The Bookkeeping Service plans page per subscription state (S98 G15 B6b,
// trace 3.1, 3.2, 7.3, 10, 11.2). DENY first: an accountant sees no button; a
// failed read shows no state; a stopped business is never offered a trial;
// then the states, the 409, the portal return, the nulls and the dates.
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { SUB_TEXT } from '@/hooks/useSubscriptionStatus';
import { PORTAL_MARKER_KEY } from '@/hooks/useTier2Billing';
import {
  ALL_STATUSES,
  body,
  CHECKOUT_URL,
  ok,
  PACKAGE_URL,
  PORTAL_URL,
  renderWithStatus,
  serveGet,
  STATE,
  STATUS_URL,
  statusCalls,
  without,
} from '@/test/subscriptionFixtures';
import { AdvancedPlans } from './AdvancedPlans';

// The cards read their price ids when the module loads: fixed here, before
// the import, so the run does not depend on any local .env.
vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;

const STATE_BUTTONS = [
  'Start Free Trial',
  SUB_TEXT.subscribe,
  SUB_TEXT.changePlan,
  SUB_TEXT.addCardResume,
  SUB_TEXT.updateCard,
  SUB_TEXT.manageBilling,
  'Open billing portal',
];
const PAYMENT_WORDS = [SUB_TEXT.od1, SUB_TEXT.w5, SUB_TEXT.w7];

const text = () => document.body.textContent ?? '';
const buttonNames = () => screen.queryAllByRole('button').map((b) => b.textContent);

const renderPlans = async (status: unknown, extra: Record<string, unknown> = {}) => {
  serveGet(get, { [STATUS_URL]: status, ...extra });
  const out = renderWithStatus(<AdvancedPlans />, { path: '/accounting/subscription' });
  await waitFor(() => expect(statusCalls(get)).toBe(1));
  // Let the answer land.
  await act(async () => {});
  return out;
};

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  post.mockResolvedValue({ status: 500, data: {} });
  sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

// ── DENY ────────────────────────────────────────────────────────────────────
describe('DENY 1: an accountant sees no button', () => {
  it.each(ALL_STATUSES)('%s: W23 only, no button, no checkout or portal call', async (status) => {
    await renderPlans(ok({ ...STATE[status], can_manage: false }));
    expect(await screen.findByText(SUB_TEXT.w23)).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByText(SUB_TEXT.currentPlan)).not.toBeInTheDocument();
    for (const w of PAYMENT_WORDS) expect(text()).not.toContain(w);
    expect(post).not.toHaveBeenCalled();
  });
});

describe('DENY 2: a failed status read shows no state', () => {
  const FAILURES: Array<[string, unknown]> = [
    ['no response (null)', null],
    ['a rejected call', new Error('network')],
    ['401', { status: 401, data: {} }],
    ['403', { status: 403, data: { detail: 'No active organization membership found.' } }],
    ['404', { status: 404, data: {} }],
    ['429', { status: 429, data: {} }],
    ['500', { status: 500, data: {} }],
    ['a 200 with an unknown status', ok(body({ status: 'something_new' }))],
    ['a 200 with no status', ok(without(body(), 'status'))],
  ];
  it.each(FAILURES)('%s: W25 and "Try again" only', async (_label, answer) => {
    await renderPlans(answer);
    expect(await screen.findByText(SUB_TEXT.w25)).toBeInTheDocument();
    expect(buttonNames()).toEqual([SUB_TEXT.tryAgain]);
    for (const b of STATE_BUTTONS) expect(text()).not.toContain(b);
    expect(text()).not.toContain(SUB_TEXT.currentPlan);
    expect(text()).not.toContain('15-day free trial');
    for (const w of PAYMENT_WORDS) expect(text()).not.toContain(w);
  });

  it('"Try again" reads again and shows the state it gets', async () => {
    const user = userEvent.setup();
    let n = 0;
    serveGet(get, { [STATUS_URL]: () => (++n === 1 ? { status: 500, data: {} } : ok(STATE.active)) });
    renderWithStatus(<AdvancedPlans />);
    await user.click(await screen.findByRole('button', { name: SUB_TEXT.tryAgain }));
    expect(await screen.findByText(SUB_TEXT.currentPlan)).toBeInTheDocument();
    expect(screen.queryByText(SUB_TEXT.w25)).not.toBeInTheDocument();
  });

  it('while loading: the cards without any button', async () => {
    get.mockImplementation(() => new Promise(() => {}));
    renderWithStatus(<AdvancedPlans />);
    expect(screen.getByText('Starter')).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByText(SUB_TEXT.w25)).not.toBeInTheDocument();
  });
});

describe('DENY 3: a paused, unpaid or incomplete business is never offered a trial', () => {
  it.each(['paused', 'unpaid', 'incomplete'].flatMap((s) => [
    [s, true], [s, false], [s, undefined],
  ]))('%s, has_access %s: no "Start Free Trial", no "Subscribe", no trial line', async (status, access) => {
    const b = access === undefined ? without(STATE[status], 'has_access') : { ...STATE[status], has_access: access };
    await renderPlans(ok(b));
    expect(text()).not.toContain('Start Free Trial');
    expect(text()).not.toContain(SUB_TEXT.subscribe);
    expect(text()).not.toContain('15-day free trial');
  });

  // AM-266 (4): a coded 409 with a failed re-read shows W28 (was: no sentence).
  it.each(['subscription_paused', 'subscription_unpaid', 'subscription_incomplete'])(
    'after a 409 %s whose re-read fails: W28, no button, no "already active"',
    async (code) => {
      const user = userEvent.setup();
      let n = 0;
      serveGet(get, { [STATUS_URL]: () => (++n === 1 ? ok(STATE.none) : { status: 500, data: {} }) });
      post.mockResolvedValue({ status: 409, data: { error: 'x', code } });
      renderWithStatus(<AdvancedPlans />);
      await user.click((await screen.findAllByRole('button', { name: 'Start Free Trial' }))[1]);
      await waitFor(() => expect(statusCalls(get)).toBe(2));
      await waitFor(() => expect(screen.queryByText('Start Free Trial')).not.toBeInTheDocument());
      expect(text()).not.toContain(SUB_TEXT.subscribe);
      expect(text()).not.toContain('You already have an active subscription');
      expect(screen.getByText(SUB_TEXT.w28)).toBeInTheDocument();
      expect(screen.queryAllByRole('button').filter((b) => !b.closest('[data-testid="plan-construction"]'))).toHaveLength(0);
      for (const w of [...PAYMENT_WORDS, SUB_TEXT.w21]) expect(text()).not.toContain(w);
    },
  );
});

describe('DENY 4: a subscribed business never sees "Start Free Trial"', () => {
  it.each(['trialing', 'active', 'past_due'])('%s', async (status) => {
    await renderPlans(ok(STATE[status]));
    // AM-339 (2): a trial shows "Choose this plan" on each card, no "Current plan".
    if (status === 'trialing') expect(await screen.findAllByRole('button', { name: SUB_TEXT.chooseThisPlan })).toHaveLength(3);
    else expect(await screen.findByText(SUB_TEXT.currentPlan)).toBeInTheDocument();
    expect(text()).not.toContain('Start Free Trial');
    expect(text()).not.toContain(SUB_TEXT.subscribe);
    expect(text()).not.toContain('15-day free trial');
  });
});

describe('DENY 5: a business that had its trial sees "Subscribe"', () => {
  it('ended: "Subscribe" on each card with W11 under it; no trial words', async () => {
    await renderPlans(ok(STATE.ended));
    expect(await screen.findAllByRole('button', { name: SUB_TEXT.subscribe })).toHaveLength(3);
    expect(screen.getAllByText(SUB_TEXT.w11)).toHaveLength(3);
    expect(text()).not.toContain('Start Free Trial');
    expect(text()).not.toContain('15-day free trial');
    // W26: the invoices are in the portal.
    expect(screen.getByRole('button', { name: 'Open billing portal' })).toBeInTheDocument();
  });
});

describe('DENY 6 and has_access: OD-1 only for a paused business with access', () => {
  it('paused, has_access true: W18 = OD-1 verbatim + "Add a card and resume"', async () => {
    await renderPlans(ok(STATE.paused));
    const state = await screen.findByTestId('plan-state');
    expect(within(state).getByText('Your trial has ended. Add a card to continue; your documents are kept.')).toBeInTheDocument();
    expect(within(state).getByRole('button', { name: 'Add a card and resume' })).toBeInTheDocument();
  });

  it('paused, has_access false: W21 with a link to support, no "Add a card"', async () => {
    await renderPlans(ok({ ...STATE.paused, has_access: false }));
    const state = await screen.findByTestId('plan-state');
    expect(state.textContent).toBe(SUB_TEXT.w21);
    expect(within(state).getByRole('link', { name: 'contact support' })).toHaveAttribute('href', '/support');
    expect(text()).not.toContain(SUB_TEXT.od1);
    expect(text()).not.toContain('Add a card');
    expect(screen.queryAllByRole('button').filter((b) => !b.closest('[data-testid="plan-construction"]'))).toHaveLength(0);
  });

  it.each(['paused', 'unpaid', 'incomplete'])('%s, has_access absent: no state card and no button', async (status) => {
    await renderPlans(ok(without(STATE[status], 'has_access')));
    expect(screen.queryByTestId('plan-state')).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button').filter((b) => !b.closest('[data-testid="plan-construction"]'))).toHaveLength(0);
    for (const w of [...PAYMENT_WORDS, SUB_TEXT.w21]) expect(text()).not.toContain(w);
  });

  it.each(['unpaid', 'incomplete'])('%s, has_access true: W19 = W5 + "Update card", not OD-1', async (status) => {
    await renderPlans(ok(STATE[status]));
    const state = await screen.findByTestId('plan-state');
    expect(within(state).getByText(SUB_TEXT.w5)).toBeInTheDocument();
    expect(within(state).getByRole('button', { name: SUB_TEXT.updateCard })).toBeInTheDocument();
    expect(text()).not.toContain(SUB_TEXT.od1);
  });

  it.each(['unpaid', 'incomplete'])('%s, has_access false: W21', async (status) => {
    await renderPlans(ok({ ...STATE[status], has_access: false }));
    expect((await screen.findByTestId('plan-state')).textContent).toBe(SUB_TEXT.w21);
    expect(screen.queryAllByRole('button').filter((b) => !b.closest('[data-testid="plan-construction"]'))).toHaveLength(0);
  });

  it.each(['none', 'trialing', 'active', 'past_due', 'ended'])('%s: no OD-1', async (status) => {
    await renderPlans(ok(STATE[status]));
    await screen.findAllByRole('button');
    expect(text()).not.toContain(SUB_TEXT.od1);
  });
});

describe('DENY 7: nothing in G18’s scope', () => {
  it('a trialing answer with its counts shows no number used or left', async () => {
    await renderPlans(ok(STATE.trialing));
    await screen.findAllByRole('button', { name: SUB_TEXT.chooseThisPlan });
    const t = text();
    expect(t).not.toMatch(/\b7\b/);
    expect(t).not.toContain('143');
    expect(t).not.toMatch(/\bused\b/i);
    expect(t).not.toMatch(/\bleft\b/i);
    expect(t).not.toMatch(/remaining/i);
    // The cards' fixed descriptions stay.
    expect(screen.getByText('150 documents')).toBeInTheDocument();
  });
});

describe('DENY 8: "Open billing portal" only with a billing account, for the owner', () => {
  it('none (no billing account): no portal block', async () => {
    await renderPlans(ok(STATE.none));
    await screen.findAllByRole('button', { name: 'Start Free Trial' });
    expect(screen.queryByText('Manage subscription')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Open billing portal' })).not.toBeInTheDocument();
  });
  it('active without a billing account: no portal block', async () => {
    await renderPlans(ok({ ...STATE.active, has_billing_account: false }));
    await screen.findByText(SUB_TEXT.currentPlan);
    expect(screen.queryByRole('button', { name: 'Open billing portal' })).not.toBeInTheDocument();
  });
  it('active with a billing account: W26 unchanged', async () => {
    await renderPlans(ok(STATE.active));
    expect(await screen.findByText('Manage subscription')).toBeInTheDocument();
    expect(screen.getByText('Update your payment method, view invoices, or cancel from the billing portal.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open billing portal' })).toBeInTheDocument();
  });
});

describe('DENY 9: a paying customer is never told they are paused or must pay', () => {
  it.each(['trialing', 'active'])('%s: no payment sentence and no OD-1', async (status) => {
    await renderPlans(ok(STATE[status]));
    if (status === 'trialing') await screen.findAllByRole('button', { name: SUB_TEXT.chooseThisPlan });
    else await screen.findByText(SUB_TEXT.currentPlan);
    for (const w of PAYMENT_WORDS) expect(text()).not.toContain(w);
    expect(text()).not.toContain(SUB_TEXT.updateCard);
  });
  it('past_due: W20 = W7 + "Update card", beside "Current plan"; not OD-1 or W5', async () => {
    await renderPlans(ok(STATE.past_due));
    const state = await screen.findByTestId('plan-state');
    expect(within(state).getByText(SUB_TEXT.w7)).toBeInTheDocument();
    expect(within(state).getByRole('button', { name: SUB_TEXT.updateCard })).toBeInTheDocument();
    expect(within(state).getByText(SUB_TEXT.w15)).toBeInTheDocument();
    expect(screen.getByText(SUB_TEXT.currentPlan)).toBeInTheDocument();
    expect(text()).not.toContain(SUB_TEXT.od1);
    expect(text()).not.toContain(SUB_TEXT.w5);
  });
});

describe('DENY 10: an account deletion in its 7 days', () => {
  it.each(ALL_STATUSES)('%s: W24, no checkout or portal button', async (status) => {
    await renderPlans(ok({ ...STATE[status], deletion_scheduled_for: '2026-12-23T18:00:00Z' }));
    expect(await screen.findByText('Cancel the account deletion first.')).toBeInTheDocument();
    expect(screen.getByText('You can do this in Settings → Security.')).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });
});

describe('DENY 11: the Receipt Automation sentence (W29, AM-162)', () => {
  it.each(['trialing', 'paused'])('%s owner with has_subscription true: W29', async (status) => {
    await renderPlans(ok(STATE[status]), { [PACKAGE_URL]: ok({ has_subscription: true }) });
    expect(await screen.findByText(SUB_TEXT.w29)).toBeInTheDocument();
  });
  it('has_subscription false: no W29', async () => {
    await renderPlans(ok(STATE.trialing), { [PACKAGE_URL]: ok({ has_subscription: false }) });
    await waitFor(() => expect(get.mock.calls.some(([u]) => u === PACKAGE_URL)).toBe(true));
    await act(async () => {});
    expect(text()).not.toContain(SUB_TEXT.w29);
  });
  it('the package read fails: no W29', async () => {
    await renderPlans(ok(STATE.trialing), { [PACKAGE_URL]: { status: 500, data: {} } });
    await waitFor(() => expect(get.mock.calls.some(([u]) => u === PACKAGE_URL)).toBe(true));
    await act(async () => {});
    expect(text()).not.toContain(SUB_TEXT.w29);
  });
  it.each(['active', 'past_due', 'none', 'ended'])('%s: no W29 and no package read', async (status) => {
    await renderPlans(ok(STATE[status]), { [PACKAGE_URL]: ok({ has_subscription: true }) });
    await screen.findAllByRole('button');
    expect(text()).not.toContain(SUB_TEXT.w29);
    expect(get.mock.calls.some(([u]) => u === PACKAGE_URL)).toBe(false);
  });
  it('an accountant: no W29 and no package read', async () => {
    await renderPlans(ok({ ...STATE.trialing, can_manage: false }), { [PACKAGE_URL]: ok({ has_subscription: true }) });
    await screen.findByText(SUB_TEXT.w23);
    expect(text()).not.toContain(SUB_TEXT.w29);
    expect(get.mock.calls.some(([u]) => u === PACKAGE_URL)).toBe(false);
  });
  it('the plan read fails: no W29', async () => {
    await renderPlans({ status: 500, data: {} }, { [PACKAGE_URL]: ok({ has_subscription: true }) });
    await screen.findByText(SUB_TEXT.w25);
    expect(text()).not.toContain(SUB_TEXT.w29);
  });
  it('paused with has_access absent: no W29', async () => {
    await renderPlans(ok(without(STATE.paused, 'has_access')), { [PACKAGE_URL]: ok({ has_subscription: true }) });
    await act(async () => {});
    expect(text()).not.toContain(SUB_TEXT.w29);
  });
});

// ── The states ─────────────────────────────────────────────────────────────
describe('the states (trace 3.1)', () => {
  it('none: today\'s "Start Free Trial" and trial line on each card', async () => {
    await renderPlans(ok(STATE.none));
    expect(await screen.findAllByRole('button', { name: 'Start Free Trial' })).toHaveLength(3);
    expect(screen.getAllByText('15-day free trial · no card needed · cancel anytime')).toHaveLength(3);
    expect(screen.queryByTestId('plan-state')).not.toBeInTheDocument();
  });

  it('trialing: "Choose this plan" on all three cards, no "Current plan" (AM-339), W13 with the date, W14', async () => {
    await renderPlans(ok(STATE.trialing));
    await screen.findByTestId('plan-card-starter');
    for (const key of ['starter', 'growth', 'pro']) {
      expect(within(screen.getByTestId(`plan-card-${key}`)).getByRole('button', { name: 'Choose this plan' })).toBeInTheDocument();
    }
    expect(screen.queryByText('Current plan')).not.toBeInTheDocument();
    expect(screen.getByText('Free trial ends on 31 December 2026.')).toBeInTheDocument();
    expect(screen.getByText('A smaller plan chosen during the trial starts when the trial ends.')).toBeInTheDocument();
    expect(text()).not.toContain(SUB_TEXT.w15);
  });

  it('active: W15; no trial words', async () => {
    await renderPlans(ok(STATE.active));
    expect(await screen.findByText('A larger plan starts as soon as its payment goes through. A smaller plan starts at your next billing date.')).toBeInTheDocument();
    expect(within(screen.getByTestId('plan-card-growth')).getByText('Current plan')).toBeInTheDocument();
    expect(text()).not.toContain(SUB_TEXT.w14);
  });

  it('upgrade pending: W16 on the billed plan\'s card, "Current plan" stays on the plan in force', async () => {
    await renderPlans(ok({ ...STATE.active, plan: 'starter', billed_plan: 'growth', upgrade_pending: true }));
    const growth = await screen.findByTestId('plan-card-growth');
    expect(within(growth).getByText('Waiting for payment. Your Starter plan stays in place until the payment goes through.')).toBeInTheDocument();
    expect(within(screen.getByTestId('plan-card-starter')).getByText('Current plan')).toBeInTheDocument();
  });

  it('complimentary: W22, no buttons', async () => {
    await renderPlans(ok({ ...STATE.none, complimentary: true }));
    expect(await screen.findByText('Your Bookkeeping Service access is provided by AI Bookkeeping. No plan is needed.')).toBeInTheDocument();
    expect(screen.queryAllByRole('button').filter((b) => !b.closest('[data-testid="plan-construction"]'))).toHaveLength(0);
  });

  it('an accountant reads W23 verbatim', async () => {
    await renderPlans(ok({ ...STATE.active, can_manage: false }));
    expect(await screen.findByText('Only the business owner can change the plan or billing.')).toBeInTheDocument();
  });

  it('a failed read reads W25 verbatim', async () => {
    await renderPlans({ status: 500, data: {} });
    expect(await screen.findByText('We could not load your plan.')).toBeInTheDocument();
  });
});

// ── 15, 16: the nulls and the end date ─────────────────────────────────────
describe('nulls (trace 10.1) and "ends on" (AM-260)', () => {
  it('trialing with no end date: W13\'s second form, no "Invalid Date", "NaN" or "0 days"', async () => {
    await renderPlans(ok({ ...STATE.trialing, current_period_end: null, trial: { ...(STATE.trialing.trial as object), ends_at: null, days_left: null } }));
    expect(await screen.findByText('You are in your free trial.')).toBeInTheDocument();
    expect(text()).not.toContain('Invalid Date');
    expect(text()).not.toContain('NaN');
    expect(text()).not.toContain('0 days');
    expect(text()).not.toContain('Free trial ends on');
  });

  it.each([null, 'legacy'])('plan %s on a live row: no card marked, "Change plan" on all three, no extra line', async (plan) => {
    await renderPlans(ok({ ...STATE.active, plan, billed_plan: plan }));
    expect(await screen.findAllByRole('button', { name: 'Change plan' })).toHaveLength(3);
    expect(screen.queryByText(SUB_TEXT.currentPlan)).not.toBeInTheDocument();
    expect(text()).not.toContain('null');
    expect(text()).not.toMatch(/legacy/i);
  });

  it('cancel_at_period_end true: W17 with the date', async () => {
    await renderPlans(ok({ ...STATE.active, cancel_at_period_end: true }));
    expect(await screen.findByText('Your plan ends on 31 January 2027 and will not renew.')).toBeInTheDocument();
  });

  it('cancel_at_period_end true but no period end: no W17', async () => {
    await renderPlans(ok({ ...STATE.active, cancel_at_period_end: true, current_period_end: null }));
    await screen.findByText(SUB_TEXT.currentPlan);
    expect(text()).not.toContain('Your plan ends on');
  });

  it('cancel_at_period_end false: no "ends on", never "renews on"', async () => {
    await renderPlans(ok(STATE.active));
    await screen.findByText(SUB_TEXT.currentPlan);
    expect(text()).not.toContain('Your plan ends on');
    expect(text()).not.toMatch(/renews/i);
  });
});

// ── 17: the dates, whatever the browser's zone ─────────────────────────────
describe('dates: the UTC calendar date in any zone (R10)', () => {
  const savedTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = savedTz;
  });

  it('Vancouver: 1 January 2027 03:00 UTC is still 31 December locally; the page says 1 January 2027', async () => {
    process.env.TZ = 'America/Vancouver';
    const iso = '2027-01-01T03:00:00Z';
    expect(new Date(iso).getDate()).toBe(31);
    await renderPlans(ok({ ...STATE.trialing, trial: { ...(STATE.trialing.trial as object), ends_at: iso } }));
    expect(await screen.findByText('Free trial ends on 1 January 2027.')).toBeInTheDocument();
  });

  it('Tokyo: 31 December 2026 20:00 UTC is already 1 January locally; the page says 31 December 2026', async () => {
    process.env.TZ = 'Asia/Tokyo';
    const iso = '2026-12-31T20:00:00Z';
    expect(new Date(iso).getDate()).toBe(1);
    await renderPlans(ok({ ...STATE.active, cancel_at_period_end: true, current_period_end: iso }));
    expect(await screen.findByText('Your plan ends on 31 December 2026 and will not renew.')).toBeInTheDocument();
  });
});

// ── 13: the checkout 409 ───────────────────────────────────────────────────
describe('a checkout 409 (trace 3.2)', () => {
  const press = async (first: Record<string, unknown>, reread: unknown, answer: unknown) => {
    const user = userEvent.setup();
    let n = 0;
    serveGet(get, { [STATUS_URL]: () => (++n === 1 ? ok(first) : reread) });
    post.mockResolvedValue(answer);
    renderWithStatus(<AdvancedPlans />);
    const label = first.status === 'ended' ? SUB_TEXT.subscribe : 'Start Free Trial';
    await user.click((await screen.findAllByRole('button', { name: label }))[0]);
    await waitFor(() => expect(statusCalls(get)).toBe(2));
    await act(async () => {});
  };

  it('re-reads the status and shows that state (paused with access → W18)', async () => {
    await press(STATE.none, ok(STATE.paused), { status: 409, data: { error: 'x', code: 'subscription_paused' } });
    expect(await screen.findByText(SUB_TEXT.od1)).toBeInTheDocument();
    expect(text()).not.toContain('Start Free Trial');
    expect(text()).not.toContain('You already have an active subscription');
  });

  it('a live row (no code) and a good re-read: the live state', async () => {
    await press(STATE.ended, ok(STATE.active), { status: 409, data: { error: 'Organization already has an active subscription.' } });
    expect(await screen.findByText(SUB_TEXT.currentPlan)).toBeInTheDocument();
    expect(text()).not.toContain(SUB_TEXT.w28);
  });

  it('no code and a failed re-read: W28, no button', async () => {
    await press(STATE.none, { status: 500, data: {} }, { status: 409, data: { error: 'Organization already has an active subscription.' } });
    expect(await screen.findByText('Your plan could not be started right now. Reload the page to see your current plan.')).toBeInTheDocument();
    expect(screen.queryAllByRole('button').filter((b) => !b.closest('[data-testid="plan-construction"]'))).toHaveLength(0);
    expect(text()).not.toContain('You already have an active subscription');
    expect(text()).not.toContain(SUB_TEXT.w25);
  });

  it('account_deletion_pending and a failed re-read: W24, no button', async () => {
    await press(STATE.none, null, { status: 409, data: { error: 'Cancel the account deletion first.', code: 'account_deletion_pending' } });
    expect(await screen.findByText(SUB_TEXT.w24Where)).toBeInTheDocument();
    expect(screen.getByText(SUB_TEXT.w24Server)).toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(text()).not.toContain(SUB_TEXT.w28);
  });

  it('a 403 shows the server\'s detail (useTier2Billing reads detail)', async () => {
    const user = userEvent.setup();
    serveGet(get, { [STATUS_URL]: ok(STATE.none) });
    post.mockResolvedValue({ status: 403, data: { detail: 'Only the organization owner can manage billing.' } });
    renderWithStatus(<AdvancedPlans />);
    await user.click((await screen.findAllByRole('button', { name: 'Start Free Trial' }))[0]);
    expect(await screen.findByText('Only the organization owner can manage billing.')).toBeInTheDocument();
    expect(text()).not.toContain('Could not start checkout');
  });
});

// ── 20: each button calls the right route ──────────────────────────────────
describe('the owner\'s buttons call the right route (item 20)', () => {
  const portalCalls = () => post.mock.calls.filter(([u]) => u === PORTAL_URL);
  const checkoutCalls = () => post.mock.calls.filter(([u]) => u === CHECKOUT_URL);

  it.each([
    ['Add a card and resume', STATE.paused],
    ['Update card', STATE.unpaid],
    ['Update card', STATE.past_due],
    ['Change plan', STATE.active],
    ['Open billing portal', STATE.active],
  ])('"%s" calls the portal route with no body, never the checkout', async (label, state) => {
    const user = userEvent.setup();
    await renderPlans(ok(state));
    await user.click((await screen.findAllByRole('button', { name: label }))[0]);
    await waitFor(() => expect(portalCalls()).toHaveLength(1));
    expect(portalCalls()[0]).toEqual([PORTAL_URL]);
    expect(checkoutCalls()).toHaveLength(0);
  });

  it.each([
    ['Start Free Trial', STATE.none],
    ['Subscribe', STATE.ended],
  ])('"%s" calls the checkout with the card\'s price, never the portal', async (label, state) => {
    const user = userEvent.setup();
    await renderPlans(ok(state));
    await user.click(within(await screen.findByTestId('plan-card-growth')).getByRole('button', { name: label }));
    await waitFor(() => expect(checkoutCalls()).toHaveLength(1));
    expect(checkoutCalls()[0]).toEqual([CHECKOUT_URL, { price_id: 'price_test_growth' }]);
    expect(portalCalls()).toHaveLength(0);
  });
});

// ── 14: the portal return (trace 7.3) ──────────────────────────────────────
describe('the return from the billing portal', () => {
  const marker = (o: Record<string, unknown> = {}) =>
    sessionStorage.setItem(
      PORTAL_MARKER_KEY,
      JSON.stringify({ at: Date.now(), status: 'paused', plan: null, cancel_at_period_end: false, ...o }),
    );
  const flush = async () => {
    await act(async () => {
      await Promise.resolve();
    });
  };
  const advance = async (ms: number) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  };

  it('without a marker: exactly one read', async () => {
    vi.useFakeTimers();
    serveGet(get, { [STATUS_URL]: ok(STATE.paused) });
    renderWithStatus(<AdvancedPlans />);
    await flush();
    await advance(60_000);
    expect(statusCalls(get)).toBe(1);
    expect(screen.queryByText(SUB_TEXT.w27)).not.toBeInTheDocument();
  });

  it('the marker is removed before the first read', async () => {
    marker();
    let seenAtRead: string | null = 'unset';
    get.mockImplementation((url: string) => {
      if (url === STATUS_URL && seenAtRead === 'unset') seenAtRead = sessionStorage.getItem(PORTAL_MARKER_KEY);
      return Promise.resolve(ok(STATE.paused));
    });
    renderWithStatus(<AdvancedPlans />);
    await waitFor(() => expect(statusCalls(get)).toBeGreaterThan(0));
    expect(seenAtRead).toBeNull();
    expect(sessionStorage.getItem(PORTAL_MARKER_KEY)).toBeNull();
  });

  it('nothing changes: at most 5 re-reads, 3 s apart, then W27 and "Check again"', async () => {
    vi.useFakeTimers();
    marker();
    serveGet(get, { [STATUS_URL]: ok(STATE.paused) });
    renderWithStatus(<AdvancedPlans />);
    await flush();
    expect(statusCalls(get)).toBe(1);
    await advance(2_999);
    expect(statusCalls(get)).toBe(1);
    await advance(1);
    expect(statusCalls(get)).toBe(2);
    for (let i = 0; i < 10; i += 1) await advance(3_000);
    expect(statusCalls(get)).toBe(6);
    expect(screen.getByText('A change can take a minute to show here.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check again' })).toBeInTheDocument();
  });

  it('stops at the first changed answer: no W27', async () => {
    vi.useFakeTimers();
    marker();
    let n = 0;
    serveGet(get, { [STATUS_URL]: () => (++n <= 2 ? ok(STATE.paused) : ok({ ...STATE.active, plan: 'starter' })) });
    renderWithStatus(<AdvancedPlans />);
    await flush();
    for (let i = 0; i < 10; i += 1) await advance(3_000);
    expect(statusCalls(get)).toBe(3);
    expect(screen.queryByText(SUB_TEXT.w27)).not.toBeInTheDocument();
    expect(screen.getByText(SUB_TEXT.currentPlan)).toBeInTheDocument();
  });

  it('the page load\'s own answer already differs: no re-read', async () => {
    vi.useFakeTimers();
    marker();
    serveGet(get, { [STATUS_URL]: ok(STATE.active) });
    renderWithStatus(<AdvancedPlans />);
    await flush();
    for (let i = 0; i < 10; i += 1) await advance(3_000);
    expect(statusCalls(get)).toBe(1);
  });

  it('a failed re-read counts and changes nothing on the page', async () => {
    vi.useFakeTimers();
    marker();
    let n = 0;
    serveGet(get, { [STATUS_URL]: () => (++n === 1 ? ok(STATE.paused) : { status: 500, data: {} }) });
    renderWithStatus(<AdvancedPlans />);
    await flush();
    for (let i = 0; i < 10; i += 1) await advance(3_000);
    expect(statusCalls(get)).toBe(6);
    expect(screen.queryByText(SUB_TEXT.w25)).not.toBeInTheDocument();
    expect(screen.getByText(SUB_TEXT.od1)).toBeInTheDocument();
  });

  it('no timer is left after unmount', async () => {
    vi.useFakeTimers();
    marker();
    serveGet(get, { [STATUS_URL]: ok(STATE.paused) });
    const { unmount } = renderWithStatus(<AdvancedPlans />);
    await flush();
    await advance(3_000);
    expect(statusCalls(get)).toBe(2);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    await advance(30_000);
    expect(statusCalls(get)).toBe(2);
  });

  it('an old marker (over 30 minutes) is removed and ignored', async () => {
    vi.useFakeTimers();
    marker({ at: Date.now() - 31 * 60 * 1000 });
    serveGet(get, { [STATUS_URL]: ok(STATE.paused) });
    renderWithStatus(<AdvancedPlans />);
    await flush();
    for (let i = 0; i < 10; i += 1) await advance(3_000);
    expect(statusCalls(get)).toBe(1);
    expect(sessionStorage.getItem(PORTAL_MARKER_KEY)).toBeNull();
  });

  it('a page restored by the Back button (pageshow, persisted) reads once more', async () => {
    serveGet(get, { [STATUS_URL]: ok(STATE.paused) });
    renderWithStatus(<AdvancedPlans />);
    await waitFor(() => expect(statusCalls(get)).toBe(1));
    const restored = new Event('pageshow') as PageTransitionEvent;
    Object.defineProperty(restored, 'persisted', { value: true });
    await act(async () => {
      window.dispatchEvent(restored);
    });
    await waitFor(() => expect(statusCalls(get)).toBe(2));
    const fresh = new Event('pageshow') as PageTransitionEvent;
    Object.defineProperty(fresh, 'persisted', { value: false });
    await act(async () => {
      window.dispatchEvent(fresh);
    });
    expect(statusCalls(get)).toBe(2);
  });

  it('openPortal writes the marker (time, status, plan, cancel flag) before leaving', async () => {
    const user = userEvent.setup();
    serveGet(get, { [STATUS_URL]: ok({ ...STATE.active, plan: 'pro', cancel_at_period_end: true }) });
    post.mockResolvedValue(ok({ url: `${window.location.origin}/#portal` }));
    renderWithStatus(<AdvancedPlans />);
    await user.click(await screen.findByRole('button', { name: 'Open billing portal' }));
    await waitFor(() => expect(sessionStorage.getItem(PORTAL_MARKER_KEY)).not.toBeNull());
    const m = JSON.parse(sessionStorage.getItem(PORTAL_MARKER_KEY) as string);
    expect(m).toEqual({ at: expect.any(Number), status: 'active', plan: 'pro', cancel_at_period_end: true });
  });
});

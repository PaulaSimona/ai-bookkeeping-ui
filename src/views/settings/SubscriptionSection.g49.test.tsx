// S98 G49 (AM-339 (3), E10): Settings → Subscription. DENY first: a
// Bookkeeping Service business (hasTier2) never reads Receipt Automation's
// /api/packages/user_package and never sees its counter, "Manage billing" or
// "Upgrade plan"; it sees its own plan from the Tier 2 status. A Receipt
// Automation-only user sees today's card exactly and no Tier 2 read.
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import {
  body,
  ok,
  PACKAGE_URL,
  renderWithStatus,
  serveGet,
  STATE,
  STATUS_URL,
  statusCalls,
} from '@/test/subscriptionFixtures';
import { Settings } from './index';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() },
}));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;

const PATH = '/settings?tab=subscription';
const RA_PORTAL_URL = '/api/stripe/create-portal-session/';
const packageCalls = () => get.mock.calls.filter(([u]) => u === PACKAGE_URL).length;
const text = () => document.body.textContent ?? '';

// The Subscription card (Section): its heading's card.
const subscriptionCard = (): HTMLElement =>
  screen.getByRole('heading', { name: 'Subscription' }).parentElement!.parentElement as HTMLElement;
const planLine = () => screen.getByTestId('bookkeeping-plan-line').textContent;
const manageLink = () => screen.getByRole('link', { name: 'Manage subscription' });

const trial = (o: Record<string, unknown>) =>
  body({
    ...STATE.trialing,
    trial: { ends_at: '2026-12-31T20:00:00Z', days_left: 13, documents_allowed: 150, documents_used: 1, documents_left: 149, ...o },
  });

// A Bookkeeping Service business: the Tier 2 status answers; the Tier 1
// endpoint answers too, so a stray read of it would show.
const RA_PACKAGE = { plan_name: 'Free Trial', number_of_documents_to_upload_total: 5, number_of_documents_uploaded: 0 };
const renderTier2 = async (statusAnswer: unknown, role = 'owner', packageAnswer: unknown = ok(RA_PACKAGE)) => {
  serveGet(get, {
    [STATUS_URL]: statusAnswer,
    [PACKAGE_URL]: packageAnswer,
  });
  renderWithStatus(<Settings />, { path: PATH, hasTier2: true, role });
  await waitFor(() => expect(statusCalls(get)).toBe(1));
  await act(async () => {});
  await act(async () => {});
};

const renderTier1 = async (packageAnswer: unknown) => {
  serveGet(get, { [PACKAGE_URL]: packageAnswer, [STATUS_URL]: ok(STATE.trialing) });
  renderWithStatus(<Settings />, { path: PATH, hasTier2: false });
  await waitFor(() => expect(packageCalls()).toBe(1));
  await act(async () => {});
  await act(async () => {});
};

beforeAll(() => {
  // jsdom has no layout: the tab bar's scrollIntoView does not exist there.
  Element.prototype.scrollIntoView = () => {};
});

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  post.mockResolvedValue({ status: 500, data: {} });
});

describe('G6 hasTier2, trialing 13 days, 1 of 150: its own plan, no Receipt Automation card', () => {
  it('the exact line, the bar, the link; user_package read for has_subscription only; no RA words or buttons', async () => {
    await renderTier2(ok(trial({})));
    expect(planLine()).toBe('Free trial · 13 days left · 1 of 150 documents used');
    const bar = screen.getByTestId('bookkeeping-usage-bar');
    expect((bar.firstElementChild as HTMLElement).style.width).toBe('1%');
    expect(manageLink()).toHaveAttribute('href', '/accounting/subscription');
    // AM-342 (F-1): one read of user_package, for has_subscription only; no Receipt Automation card.
    expect(packageCalls()).toBe(1);
    expect(screen.queryByRole('button', { name: 'Manage billing' })).not.toBeInTheDocument();
    const card = subscriptionCard().textContent ?? '';
    for (const w of ['Manage billing', 'Upgrade plan', 'documents remaining', 'Free Trial', 'No active plan', 'View plans']) {
      expect(card).not.toContain(w);
    }
    expect(screen.queryByRole('button', { name: 'Manage billing' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Upgrade plan' })).not.toBeInTheDocument();
  });

  it('M is documents_allowed, never documents_left; X is documents_used', async () => {
    await renderTier2(ok(trial({ days_left: 5, documents_allowed: 150, documents_used: 40, documents_left: 7 })));
    expect(planLine()).toBe('Free trial · 5 days left · 40 of 150 documents used');
    expect((screen.getByTestId('bookkeeping-usage-bar').firstElementChild as HTMLElement).style.width).toBe('27%');
  });

  it('the bar is capped at 100 %', async () => {
    await renderTier2(ok(trial({ documents_used: 180, documents_left: 0 })));
    expect(planLine()).toBe('Free trial · 13 days left · 180 of 150 documents used');
    expect((screen.getByTestId('bookkeeping-usage-bar').firstElementChild as HTMLElement).style.width).toBe('100%');
  });

  it('an accountant sees the same line and the same link', async () => {
    await renderTier2(ok({ ...trial({}), can_manage: false }), 'accountant');
    expect(planLine()).toBe('Free trial · 13 days left · 1 of 150 documents used');
    expect(manageLink()).toHaveAttribute('href', '/accounting/subscription');
    // AM-342 (F-1): one read of user_package, for has_subscription only; no Receipt Automation card.
    expect(packageCalls()).toBe(1);
    expect(screen.queryByRole('button', { name: 'Manage billing' })).not.toBeInTheDocument();
  });
});

describe('G7 the day forms', () => {
  it.each([
    [2, 'Free trial · 2 days left · 1 of 150 documents used'],
    [1, 'Free trial · 1 day left · 1 of 150 documents used'],
    [0, 'Free trial · ends today · 1 of 150 documents used'],
  ])('days_left %s', async (days, line) => {
    await renderTier2(ok(trial({ days_left: days })));
    expect(planLine()).toBe(line);
  });
});

describe('G8 paid and complimentary', () => {
  it.each([
    ['active Growth 250', body({ status: 'active', plan: 'growth', plan_documents: 250 }), 'Growth · 250 documents per billing period'],
    ['past_due Growth 250', body({ status: 'past_due', plan: 'growth', plan_documents: 250 }), 'Growth · 250 documents per billing period'],
    ['active Starter 150', body({ status: 'active', plan: 'starter', plan_documents: 150 }), 'Starter · 150 documents per billing period'],
    ['active Pro 500', body({ status: 'active', plan: 'pro', plan_documents: 500 }), 'Pro · 500 documents per billing period'],
  ])('%s: the plan line, no usage, no bar', async (_label, b, line) => {
    await renderTier2(ok(b));
    expect(planLine()).toBe(line);
    expect(screen.queryByTestId('bookkeeping-usage-bar')).not.toBeInTheDocument();
    expect(subscriptionCard().textContent).not.toMatch(/used|remaining/);
    expect(manageLink()).toHaveAttribute('href', '/accounting/subscription');
    // AM-342 (F-1): one read of user_package, for has_subscription only; no Receipt Automation card.
    expect(packageCalls()).toBe(1);
    expect(screen.queryByRole('button', { name: 'Manage billing' })).not.toBeInTheDocument();
  });

  it.each([
    ['no plan_documents', body({ status: 'active', complimentary: true, plan: null, plan_documents: null }), 'Complimentary · 150 documents per calendar month'],
    ['plan_documents 300', body({ status: 'active', complimentary: true, plan: null, plan_documents: 300 }), 'Complimentary · 300 documents per calendar month'],
  ])('complimentary, %s', async (_label, b, line) => {
    await renderTier2(ok(b));
    expect(planLine()).toBe(line);
    expect(screen.queryByTestId('bookkeeping-usage-bar')).not.toBeInTheDocument();
  });
});

describe('G9 any other status, unknown, a failed read, loading', () => {
  it.each([
    ['paused', ok(STATE.paused)],
    ['unpaid', ok(STATE.unpaid)],
    ['none', ok(STATE.none)],
    ['ended', ok(STATE.ended)],
    ['an unknown status word', ok(body({ status: 'something_new' }))],
    ['a failed status read', { status: 500, data: {} }],
    ['active with an unknown plan', ok(body({ status: 'active', plan: 'legacy', plan_documents: 250 }))],
    ['trialing without trial counts', ok(body({ ...STATE.trialing, trial: null }))],
  ])('%s: "Bookkeeping Service", no counter, the link', async (_label, answer) => {
    await renderTier2(answer);
    expect(planLine()).toBe('Bookkeeping Service');
    expect(screen.queryByTestId('bookkeeping-usage-bar')).not.toBeInTheDocument();
    expect(subscriptionCard().textContent).not.toMatch(/\d/);
    expect(manageLink()).toHaveAttribute('href', '/accounting/subscription');
    // AM-342 (F-1): one read of user_package, for has_subscription only; no Receipt Automation card.
    expect(packageCalls()).toBe(1);
    expect(screen.queryByRole('button', { name: 'Manage billing' })).not.toBeInTheDocument();
  });

  it('loading: the spinner only', async () => {
    serveGet(get, { [STATUS_URL]: () => new Promise(() => {}) });
    renderWithStatus(<Settings />, { path: PATH, hasTier2: true });
    await waitFor(() => expect(statusCalls(get)).toBe(1));
    expect(subscriptionCard().querySelector('.animate-spin')).not.toBeNull();
    expect(screen.queryByTestId('bookkeeping-plan-line')).not.toBeInTheDocument();
    // AM-342 (F-1): one read of user_package, for has_subscription only; no Receipt Automation card.
    expect(packageCalls()).toBe(1);
    expect(screen.queryByRole('button', { name: 'Manage billing' })).not.toBeInTheDocument();
  });
});

describe('G5 hasTier2 false: today\'s Receipt Automation card exactly', () => {
  it('reads user_package (no Tier 2 read); counter, "Manage billing", "Upgrade plan" as today', async () => {
    await renderTier1(ok({ plan_name: 'Free Trial', number_of_documents_to_upload_total: 5, number_of_documents_uploaded: 0 }));
    expect(statusCalls(get)).toBe(0);
    expect(subscriptionCard().textContent).toBe(
      'SubscriptionYour current plan and document quota.Free Trial5 documents remaining · 0 usedManage billingUpgrade plan',
    );
    expect(screen.getByRole('button', { name: 'Manage billing' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Upgrade plan' })).toHaveAttribute('href', '/subscription');
    expect(screen.queryByTestId('bookkeeping-plan-line')).not.toBeInTheDocument();
    expect(text()).not.toContain('Free trial ·');
  });

  it('one remaining: the singular, as today', async () => {
    await renderTier1(ok({ plan_name: 'Starter', number_of_documents_to_upload_total: 1, number_of_documents_uploaded: 9 }));
    expect(subscriptionCard().textContent).toBe(
      'SubscriptionYour current plan and document quota.Starter1 document remaining · 9 usedManage billingUpgrade plan',
    );
  });

  it('no package answer: "No active plan." and "View plans", as today', async () => {
    await renderTier1({ status: 404, data: null });
    expect(subscriptionCard().textContent).toBe('SubscriptionYour current plan and document quota.No active plan.View plans');
    expect(screen.getByRole('link', { name: 'View plans' })).toHaveAttribute('href', '/subscription');
    expect(statusCalls(get)).toBe(0);
  });

  it('"Manage billing" calls the Receipt Automation portal route, as today', async () => {
    const user = userEvent.setup();
    await renderTier1(ok({ plan_name: 'Free Trial', number_of_documents_to_upload_total: 5, number_of_documents_uploaded: 0 }));
    await user.click(screen.getByRole('button', { name: 'Manage billing' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0]).toEqual([RA_PORTAL_URL]);
  });
});

// ── AM-342 (review F-1, LOW-2, LOW-3) ──────────────────────────────────────
const RA_CARD_TEXT =
  'SubscriptionYour current plan and document quota.Free Trial5 documents remaining · 0 usedManage billingUpgrade plan';
const cardsOf = () =>
  screen
    .getAllByRole('heading', { name: 'Subscription' })
    .map((h) => (h.parentElement!.parentElement as HTMLElement).textContent);

describe('AM-342 F-1: a Bookkeeping Service business with a Receipt Automation plan', () => {
  it('has_subscription true: the Bookkeeping Service card, and below it today\'s Receipt Automation card', async () => {
    await renderTier2(ok(trial({})), 'owner', ok({ ...RA_PACKAGE, has_subscription: true }));
    await waitFor(() => expect(screen.getAllByRole('heading', { name: 'Subscription' })).toHaveLength(2));
    const cards = cardsOf();
    expect(cards[0]).toBe(
      'SubscriptionYour current plan and document quota.Free trial · 13 days left · 1 of 150 documents usedManage subscription',
    );
    expect(cards[1]).toBe(RA_CARD_TEXT);
    expect(screen.getByRole('link', { name: 'Upgrade plan' })).toHaveAttribute('href', '/subscription');
    expect(manageLink()).toHaveAttribute('href', '/accounting/subscription');
    // The gate's read and the Receipt Automation card's own read.
    expect(packageCalls()).toBe(2);
  });

  it('"Manage billing" posts to the Receipt Automation portal route', async () => {
    const user = userEvent.setup();
    await renderTier2(ok(body({ status: 'active', plan: 'growth', plan_documents: 250 })), 'owner', ok({ ...RA_PACKAGE, has_subscription: true }));
    await user.click(await screen.findByRole('button', { name: 'Manage billing' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0]).toEqual([RA_PORTAL_URL]);
  });

  it.each([
    ['has_subscription false', ok({ ...RA_PACKAGE, has_subscription: false })],
    ['has_subscription absent', ok(RA_PACKAGE)],
    ['has_subscription "true" (not a boolean)', ok({ ...RA_PACKAGE, has_subscription: 'true' })],
    ['a 200 with no body', ok(null)],
    ['a failed read (500 with has_subscription true)', { status: 500, data: { has_subscription: true } }],
    ['a rejected read', new Error('network')],
  ])('%s: only the Bookkeeping Service card', async (_label, answer) => {
    await renderTier2(ok(trial({})), 'owner', answer);
    expect(screen.getAllByRole('heading', { name: 'Subscription' })).toHaveLength(1);
    expect(planLine()).toBe('Free trial · 13 days left · 1 of 150 documents used');
    expect(text()).not.toContain('documents remaining');
    expect(screen.queryByRole('button', { name: 'Manage billing' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Upgrade plan' })).not.toBeInTheDocument();
    expect(packageCalls()).toBe(1);
  });

  it('hasTier2 false with has_subscription true: one Receipt Automation card, one read (unchanged)', async () => {
    await renderTier1(ok({ ...RA_PACKAGE, has_subscription: true }));
    expect(cardsOf()).toEqual([RA_CARD_TEXT]);
    expect(packageCalls()).toBe(1);
    expect(statusCalls(get)).toBe(0);
    expect(screen.queryByTestId('bookkeeping-plan-line')).not.toBeInTheDocument();
  });
});

describe('AM-342 LOW-2: no trial allowance → "Bookkeeping Service"', () => {
  it.each([
    ['documents_allowed 0', { documents_allowed: 0, documents_used: 0 }],
    ['documents_allowed null', { documents_allowed: null }],
    ['documents_allowed negative', { documents_allowed: -5 }],
  ])('%s: T5, no counter, no bar', async (_label, o) => {
    await renderTier2(ok(trial(o)));
    expect(planLine()).toBe('Bookkeeping Service');
    expect(screen.queryByTestId('bookkeeping-usage-bar')).not.toBeInTheDocument();
    expect(manageLink()).toHaveAttribute('href', '/accounting/subscription');
  });
});

describe('AM-342 LOW-3: access switched off (has_access false) → "Bookkeeping Service", whatever the status', () => {
  it.each([
    ['trialing', trial({})],
    ['active Growth', body({ status: 'active', plan: 'growth', plan_documents: 250 })],
    ['past_due Growth', body({ status: 'past_due', plan: 'growth', plan_documents: 250 })],
    ['complimentary', body({ status: 'active', complimentary: true, plan: null, plan_documents: 300 })],
  ])('%s with has_access false: T5, no counter, no bar', async (_label, b) => {
    await renderTier2(ok({ ...b, has_access: false }));
    expect(planLine()).toBe('Bookkeeping Service');
    expect(screen.queryByTestId('bookkeeping-usage-bar')).not.toBeInTheDocument();
    expect(manageLink()).toHaveAttribute('href', '/accounting/subscription');
  });

  it('has_access absent: the trial line as before (absent is unknown, not off)', async () => {
    const { has_access: _drop, ...rest } = trial({});
    void _drop;
    await renderTier2(ok(rest));
    expect(planLine()).toBe('Free trial · 13 days left · 1 of 150 documents used');
  });
});

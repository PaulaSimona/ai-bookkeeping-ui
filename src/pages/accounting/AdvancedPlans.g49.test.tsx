// S98 G49 (AM-339 (2)): the Bookkeeping Service plans page during the free
// trial. DENY first: a trialing business sees no "Current plan" mark and no
// "Change plan"; a reader who may not press sees no button. Then every other
// status keeps today's cards and lines.
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { SUB_TEXT } from '@/hooks/useSubscriptionStatus';
import {
  CHECKOUT_URL,
  ok,
  PACKAGE_URL,
  PORTAL_URL,
  renderWithStatus,
  serveGet,
  STATE,
  STATUS_URL,
  statusCalls,
} from '@/test/subscriptionFixtures';
import { AdvancedPlans } from './AdvancedPlans';

// The cards read their price ids when the module loads (no local .env).
vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;

const KEYS = ['starter', 'growth', 'pro'] as const;
const card = (key: string) => screen.getByTestId(`plan-card-${key}`);
const cardButtons = (key: string) => within(card(key)).queryAllByRole('button').map((b) => b.textContent);
const text = () => document.body.textContent ?? '';
const portalCalls = () => post.mock.calls.filter(([u]) => u === PORTAL_URL);
const checkoutCalls = () => post.mock.calls.filter(([u]) => u === CHECKOUT_URL);

const renderPlans = async (b: Record<string, unknown>, role = 'owner') => {
  serveGet(get, { [STATUS_URL]: ok(b), [PACKAGE_URL]: ok({ has_subscription: false }) });
  const out = renderWithStatus(<AdvancedPlans />, { path: '/accounting/subscription', role });
  await waitFor(() => expect(statusCalls(get)).toBe(1));
  await act(async () => {});
  await act(async () => {});
  return out;
};

// What the cards show: each card's buttons and whether it is marked.
const cards = () =>
  Object.fromEntries(
    KEYS.map((k) => [k, { buttons: cardButtons(k), current: within(card(k)).queryByText(SUB_TEXT.currentPlan) !== null }]),
  );

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  post.mockResolvedValue({ status: 500, data: {} });
  sessionStorage.clear();
});

describe('G1 trialing owner: "Choose this plan" on all three cards, no "Current plan"', () => {
  it('three cards, each with one button "Choose this plan", none marked', async () => {
    await renderPlans(STATE.trialing);
    expect(cards()).toEqual({
      starter: { buttons: ['Choose this plan'], current: false },
      growth: { buttons: ['Choose this plan'], current: false },
      pro: { buttons: ['Choose this plan'], current: false },
    });
    expect(screen.queryByText(SUB_TEXT.currentPlan)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: SUB_TEXT.changePlan })).not.toBeInTheDocument();
    expect(SUB_TEXT.chooseThisPlan).toBe('Choose this plan');
  });

  it.each(['starter', 'growth', 'pro'])('whatever the trial plan (%s), no card is marked', async (plan) => {
    await renderPlans({ ...STATE.trialing, plan, billed_plan: plan });
    for (const k of KEYS) expect(cardButtons(k)).toEqual(['Choose this plan']);
    expect(screen.queryByText(SUB_TEXT.currentPlan)).not.toBeInTheDocument();
  });

  it.each(KEYS)('the %s card\'s button calls the portal route, as "Change plan" does; never the checkout', async (key) => {
    const user = userEvent.setup();
    await renderPlans(STATE.trialing);
    await user.click(within(card(key)).getByRole('button', { name: 'Choose this plan' }));
    await waitFor(() => expect(portalCalls()).toHaveLength(1));
    expect(portalCalls()[0]).toEqual([PORTAL_URL]);
    expect(checkoutCalls()).toHaveLength(0);
  });

  it('the state lines above the cards are unchanged (W13 with the date, W14)', async () => {
    await renderPlans(STATE.trialing);
    expect(screen.getByTestId('plan-state').textContent).toBe(
      'Free trial ends on 31 December 2026.A smaller plan chosen during the trial starts when the trial ends.',
    );
  });

  it('an upgrade waiting during the trial keeps W16 on the billed card', async () => {
    await renderPlans({ ...STATE.trialing, billed_plan: 'growth', upgrade_pending: true });
    expect(within(card('growth')).getByText(SUB_TEXT.w16('Starter'))).toBeInTheDocument();
    expect(cardButtons('growth')).toEqual(['Choose this plan']);
    expect(screen.queryByText(SUB_TEXT.currentPlan)).not.toBeInTheDocument();
  });
});

describe('G2 trialing, a reader who may not press: no button, no "Current plan"', () => {
  it.each([
    ['an accountant (can_manage false)', { ...STATE.trialing, can_manage: false }, 'accountant'],
    ['an owner row with can_manage false', { ...STATE.trialing, can_manage: false }, 'owner'],
    ['an owner with an account deletion open', { ...STATE.trialing, deletion_scheduled_for: '2026-12-26T00:00:00Z' }, 'owner'],
    ['a complimentary business', { ...STATE.trialing, complimentary: true }, 'owner'],
  ])('%s', async (_label, b, role) => {
    await renderPlans(b, role);
    for (const k of KEYS) expect(cardButtons(k)).toEqual([]);
    expect(screen.queryByText(SUB_TEXT.currentPlan)).not.toBeInTheDocument();
    expect(text()).not.toContain('Choose this plan');
  });
});

describe('G3 active owner on Starter: today\'s cards', () => {
  it('Starter "Current plan" and no button; Growth and Pro "Change plan"', async () => {
    await renderPlans({ ...STATE.active, plan: 'starter', billed_plan: 'starter', plan_documents: 150 });
    expect(cards()).toEqual({
      starter: { buttons: [], current: true },
      growth: { buttons: ['Change plan'], current: false },
      pro: { buttons: ['Change plan'], current: false },
    });
    expect(text()).not.toContain('Choose this plan');
  });
});

describe('G4 every other status: today\'s cards and lines (measured at 744d947)', () => {
  const W11 = SUB_TEXT.w11;
  it.each([
    [
      'past_due',
      STATE.past_due,
      {
        starter: { buttons: ['Change plan'], current: false },
        growth: { buttons: [], current: true },
        pro: { buttons: ['Change plan'], current: false },
      },
      `${SUB_TEXT.w7}${SUB_TEXT.updateCard}${SUB_TEXT.w15}`,
    ],
    [
      'paused',
      STATE.paused,
      {
        starter: { buttons: [], current: false },
        growth: { buttons: [], current: false },
        pro: { buttons: [], current: false },
      },
      `${SUB_TEXT.od1}${SUB_TEXT.addCardResume}`,
    ],
    [
      'none',
      STATE.none,
      {
        starter: { buttons: ['Start Free Trial'], current: false },
        growth: { buttons: ['Start Free Trial'], current: false },
        pro: { buttons: ['Start Free Trial'], current: false },
      },
      null,
    ],
    [
      'ended',
      STATE.ended,
      {
        starter: { buttons: [SUB_TEXT.subscribe], current: false },
        growth: { buttons: [SUB_TEXT.subscribe], current: false },
        pro: { buttons: [SUB_TEXT.subscribe], current: false },
      },
      null,
    ],
  ])('%s', async (_status, b, expected, state) => {
    await renderPlans(b);
    expect(cards()).toEqual(expected);
    expect(screen.queryByTestId('plan-state')?.textContent ?? null).toBe(state);
    expect(text()).not.toContain('Choose this plan');
    if (_status === 'none') expect(screen.getAllByText('15-day free trial · no card needed · cancel anytime')).toHaveLength(3);
    if (_status === 'ended') expect(screen.getAllByText(W11)).toHaveLength(3);
  });
});

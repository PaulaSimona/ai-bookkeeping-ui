// S98 G46 (trace option (a); AM-263): the Bookkeeping Service plans page is
// where a visitor who chose the Bookkeeping Service lands once after the first
// sign-in. U6: for a brand-new user it must offer the trial (three "Start Free
// Trial" buttons, no state banner). U4: it removes the signed-in user's own
// flag when it renders, and nobody else's. Invented fixtures only.
import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import {
  ok,
  renderWithStatus,
  serveGet,
  STATE,
  STATUS_URL,
  statusCalls,
} from '@/test/subscriptionFixtures';
import { AdvancedPlans } from './AdvancedPlans';

vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;

// The session fixture's user is owner@example.test.
const NEW_USER = { ...STATE.none, can_manage: true, can_start_checkout: true, had_trial: false };

const renderBrandNewUser = async () => {
  serveGet(get, { [STATUS_URL]: ok(NEW_USER) });
  renderWithStatus(<AdvancedPlans />, { path: '/accounting/subscription', hasTier2: false });
  await waitFor(() => expect(statusCalls(get)).toBe(1));
  await act(async () => {});
};

beforeEach(() => {
  get.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

describe('U6: the plans page serves a brand-new user (has_tier2 false, owner, none)', () => {
  it('three "Start Free Trial" buttons and no banner', async () => {
    await renderBrandNewUser();
    expect(await screen.findAllByRole('button', { name: 'Start Free Trial' })).toHaveLength(3);
    expect(screen.getAllByText('15-day free trial · no card needed · cancel anytime')).toHaveLength(3);
    expect(screen.queryByTestId('plan-state')).not.toBeInTheDocument();
    expect(screen.queryByTestId('plan-unknown')).not.toBeInTheDocument();
    expect(screen.queryByTestId('plan-check-again')).not.toBeInTheDocument();
  });
});

describe('U4: the page removes the signed-in user\'s own flag when it renders', () => {
  it('the own key is gone after the page renders; another account\'s key stays', async () => {
    localStorage.setItem('t2.signupChoice.owner@example.test', String(Date.now()));
    localStorage.setItem('t2.signupChoice.someone.else@example.test', String(Date.now()));
    await renderBrandNewUser();
    expect(localStorage.getItem('t2.signupChoice.owner@example.test')).toBeNull();
    expect(localStorage.getItem('t2.signupChoice.someone.else@example.test')).not.toBeNull();
  });

  it('removed even while the status read has not answered', async () => {
    localStorage.setItem('t2.signupChoice.owner@example.test', String(Date.now()));
    serveGet(get, { [STATUS_URL]: () => new Promise(() => {}) });
    renderWithStatus(<AdvancedPlans />, { path: '/accounting/subscription', hasTier2: false });
    await act(async () => {});
    expect(localStorage.getItem('t2.signupChoice.owner@example.test')).toBeNull();
  });
});

// S98 G15 B6c: the [B7] words where they show, verbatim (the approved file
// G15_B6_TEXTS_APPROVED_2026-12-16.md), and today's words gone where they are
// replaced. The FAQ's W41, W42, W44 are in useSubscriptionStatus.test.tsx.
import { act, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { ok, renderWithStatus, serveGet, STATE, STATUS_URL, statusCalls } from '@/test/subscriptionFixtures';
import { AdvancedPlans } from '@/pages/accounting/AdvancedPlans';

// The cards read their price ids when the module loads: fixed here, before
// the import, so the run does not depend on any local .env.
vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;

// W12 [B7]
const W12 = '15-day free trial · no card needed · cancel anytime';
const W12_TODAY = '15-day free trial · cancel anytime';

beforeEach(() => {
  get.mockReset();
  sessionStorage.clear();
});

describe('W12: the plans page, no subscription yet', () => {
  it('each "Start Free Trial" card carries W12; today\'s line is gone', async () => {
    serveGet(get, { [STATUS_URL]: ok(STATE.none) });
    renderWithStatus(<AdvancedPlans />, { path: '/accounting/subscription' });
    await waitFor(() => expect(statusCalls(get)).toBe(1));
    await act(async () => {});
    expect(await screen.findAllByRole('button', { name: 'Start Free Trial' })).toHaveLength(3);
    expect(screen.getAllByText(W12)).toHaveLength(3);
    expect(screen.queryByText(W12_TODAY)).not.toBeInTheDocument();
    expect((document.body.textContent ?? '').split(W12).length - 1).toBe(3);
  });

  it.each(['trialing', 'active', 'past_due', 'paused', 'ended'])('%s: no W12 (not offered a trial)', async (status) => {
    serveGet(get, { [STATUS_URL]: ok(STATE[status]) });
    renderWithStatus(<AdvancedPlans />, { path: '/accounting/subscription' });
    await waitFor(() => expect(statusCalls(get)).toBe(1));
    await act(async () => {});
    expect(document.body.textContent ?? '').not.toContain('no card needed');
  });
});

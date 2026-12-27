// S98 G61 (R-4): a chosen plan whose price ID is missing in the build shows no
// box and no "Your choice" badge: the page is as without a choice. The price
// IDs are read when the page's module loads, so this file builds without
// Growth's.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { CHECKOUT_URL, ok, renderWithStatus, serveGet, STATE, STATUS_URL, statusCalls } from '@/test/subscriptionFixtures';
import { AdvancedPlans } from './AdvancedPlans';

vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', '');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;

const renderPlans = async (search: string) => {
  serveGet(get, { [STATUS_URL]: ok(STATE.none) });
  const out = renderWithStatus(<AdvancedPlans />, { path: `/accounting/subscription${search}` });
  await waitFor(() => expect(statusCalls(get)).toBe(1));
  await act(async () => {});
  await screen.findAllByTestId(/^plan-card-/);
  return out;
};
// The page without the location probe the harness adds.
const pageHtml = (container: HTMLElement) => {
  const copy = container.cloneNode(true) as HTMLElement;
  copy.querySelector('[data-testid="location"]')?.remove();
  return copy.innerHTML;
};

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  post.mockResolvedValue({ status: 500, data: {} });
  sessionStorage.clear();
});

describe('G61 R-4: no price ID for the chosen plan', () => {
  it('?size=growth without Growth\'s price ID: no box, no badge, the same page as without a size', async () => {
    const withSize = await renderPlans('?size=growth');
    expect(screen.queryByTestId('plan-chosen')).toBeNull();
    expect(screen.queryByText(/^You chose/)).toBeNull();
    expect(screen.queryByText('Your choice')).toBeNull();
    expect(screen.getByTestId('plan-badge-growth')).toHaveTextContent('Most chosen');
    const html = pageHtml(withSize.container);
    withSize.unmount();
    get.mockClear();

    const plain = await renderPlans('');

    expect(pageHtml(plain.container)).toBe(html);
    expect(post.mock.calls.filter(([u]) => u === CHECKOUT_URL)).toHaveLength(0);
  });

  it('a plan that has its price ID still gets its box (Starter)', async () => {
    await renderPlans('?size=starter');

    expect(screen.getByTestId('plan-chosen')).toHaveTextContent('You chose Starter');
    expect(screen.getByTestId('plan-badge-starter')).toHaveTextContent('Your choice');
  });

  it('the card without a price ID: its button is off and a press sends nothing (the others still start)', async () => {
    await renderPlans('');
    const growth = within(screen.getByTestId('plan-card-growth')).getByRole('button');

    expect(growth).toBeDisabled();
    await act(async () => {
      fireEvent.click(growth);
    });
    expect(post.mock.calls.filter(([u]) => u === CHECKOUT_URL)).toHaveLength(0);
    expect(within(screen.getByTestId('plan-card-pro')).getByRole('button')).toBeEnabled();
  });
});

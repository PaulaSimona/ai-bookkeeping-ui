// S98 G65 (AM-484 (2) a): the page opens Stripe by itself only when the chosen
// plan has a price. The price IDs are read when the page's module loads, so
// this file builds without Growth's. The server holds Growth, the address says
// growth, the browser never opened it: nothing opens, no mark is written.
import { act, render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { makeStore } from '@/store/store';
import { setInProgress, setUser } from '@/store/features/authSlice';
import { OrgProvider } from '@/context/OrgContext';
import { SubscriptionStatusProvider } from '@/context/SubscriptionStatusProvider';
import { CHECKOUT_URL, ok, STATE, STATUS_URL } from '@/test/subscriptionFixtures';
import { AdvancedPlans } from './AdvancedPlans';

vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', '');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;
const EMAIL = 'owner@example.test';

const openPage = async (size: string) => {
  const store = makeStore();
  store.dispatch(setUser({
    user: {
      email: EMAIL,
      first_name: 'Olive',
      has_tier2: false,
      memberships: [{ org_id: 'org-1', org_name: 'Business org-1', role: 'owner' }],
      signup_choice: { plan: 'bookkeeping', size },
    },
  }));
  store.dispatch(setInProgress(false));
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[`/accounting/subscription?size=${size}`]}>
        <OrgProvider>
          <SubscriptionStatusProvider>
            <AdvancedPlans />
          </SubscriptionStatusProvider>
        </OrgProvider>
      </MemoryRouter>
    </Provider>,
  );
  for (let i = 0; i < 4; i += 1) await act(async () => {});
};

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  get.mockImplementation((url: string) =>
    Promise.resolve(url === STATUS_URL ? ok({ ...STATE.none, can_manage: true, can_start_checkout: true, had_trial: false }) : { status: 404, data: {} }));
  post.mockResolvedValue({ status: 200, data: { url: 'https://checkout.stripe.test/c/pay/cs_test_1' } });
  localStorage.clear();
  sessionStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {}); // jsdom: "navigation not implemented"
});

describe('G65: no price for the chosen plan', () => {
  it('the server\'s Growth without Growth\'s price ID: nothing opens, no mark', async () => {
    await openPage('growth');
    expect(get.mock.calls.filter(([u]) => u === STATUS_URL).length).toBeGreaterThan(0);
    expect(post.mock.calls.filter(([u]) => u === CHECKOUT_URL)).toHaveLength(0);
    expect(localStorage.getItem('t2.signupChoiceOpened.owner@example.test')).toBeNull();
  });

  it('control, same file: the server\'s Pro (it has a price) opens once', async () => {
    await openPage('pro');
    expect(post.mock.calls.filter(([u]) => u === CHECKOUT_URL)).toEqual([[CHECKOUT_URL, { price_id: 'price_test_pro' }]]);
  });
});

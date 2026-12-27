// S98 G63 follow-ups on the plans page (AM-479 A; g63_review.md F-3, F-6).
// F-3: from the press of "Use the Document Organizer instead" until the page
// is left, no start: every Start button is off, and a press in the same tick
// (before the page re-renders) sends no checkout.
// F-6: the dismissal's three untested paths, through the REAL api client (a
// canned axios adapter answers): the page left while the POST is out; a POST
// that rejects (a 401 whose refresh is refused); a dropped connection, which
// the client RESOLVES to undefined. Invented fixtures only.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { API_DOMAIN } from '@/utils';
import { makeStore } from '@/store/store';
import { setInProgress, setUser } from '@/store/features/authSlice';
import { OrgProvider } from '@/context/OrgContext';
import { SubscriptionStatusProvider } from '@/context/SubscriptionStatusProvider';
import { CHECKOUT_URL, STATE, STATUS_URL } from '@/test/subscriptionFixtures';
import * as signupChoice from '@/utils/signupChoice';
import { AdvancedPlans } from './AdvancedPlans';

vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

const EMAIL = 'owner@example.test';
const LINK = 'Use the Document Organizer instead';
const REFRESH_PATH = '/api/auth/refresh/';
const NEW_OWNER = { ...STATE.none, can_manage: true, can_start_checkout: true, had_trial: false };

// ─── The canned server, at the axios adapter (both api and plain axios) ──────
type Out = [number, unknown] | 'hold' | 'drop' | 'deferred';
let dismissAnswer: Out = [204, {}];
let dismissCalls = 0;
let checkoutCalls = 0;
let refreshCalls = 0;
let releaseDismiss: (() => void) | null = null;

const respond = (config: InternalAxiosRequestConfig, out: Out) => {
  if (out === 'hold') return new Promise<never>(() => {});
  if (out === 'drop') return Promise.reject(new AxiosError('Network Error', 'ERR_NETWORK', config, {}, undefined));
  if (out === 'deferred') {
    return new Promise((resolve) => {
      releaseDismiss = () => resolve({ data: {}, status: 204, statusText: '', headers: {}, config });
    });
  }
  const [status, data] = out;
  const response = { data, status, statusText: '', headers: {}, config };
  if (status >= 200 && status < 300) return Promise.resolve(response);
  return Promise.reject(new AxiosError(`status ${status}`, 'ERR_BAD_REQUEST', config, {}, response as never));
};

const adapter = (config: InternalAxiosRequestConfig) => {
  const raw = (config.url ?? '').startsWith('http') ? config.url! : `${config.baseURL ?? ''}${config.url ?? ''}`;
  const path = new URL(raw.replace(API_DOMAIN, 'http://canned.test'), 'http://canned.test').pathname;
  const method = (config.method ?? 'get').toUpperCase();
  if (method === 'GET' && path === STATUS_URL) return respond(config, [200, NEW_OWNER]);
  if (method === 'POST' && path === signupChoice.DISMISS_URL) {
    dismissCalls += 1;
    return respond(config, dismissAnswer);
  }
  if (method === 'POST' && path === CHECKOUT_URL) {
    checkoutCalls += 1;
    return respond(config, 'hold');
  }
  if (method === 'POST' && path === REFRESH_PATH) {
    refreshCalls += 1;
    // The refresh token is refused: SimpleJWT's answer to a dead token.
    return respond(config, [401, { detail: 'Token is invalid or expired', code: 'token_not_valid' }]);
  }
  return respond(config, [404, {}]);
};

// ─── The page, inside routes, with a way to leave it ─────────────────────────
const Probe = () => {
  const l = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="location">{l.pathname}</output>
      <button type="button" data-testid="to-settings" onClick={() => navigate('/settings')} />
    </>
  );
};
const location = () => screen.getByTestId('location').textContent;

let store: ReturnType<typeof makeStore>;
const openPlans = async (size: string | null) => {
  localStorage.setItem(signupChoice.openedKeyFor(EMAIL), '1'); // G65: this browser already opened Stripe once
  store = makeStore();
  store.dispatch(
    setUser({
      user: {
        email: EMAIL,
        first_name: 'Olive',
        has_tier2: false,
        memberships: [{ org_id: 'org-1', org_name: 'Business org-1', role: 'owner' }],
        signup_choice: { plan: 'bookkeeping', size },
      },
    }),
  );
  store.dispatch(setInProgress(false));
  const path = size ? `/accounting/subscription?size=${size}` : '/accounting/subscription';
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <OrgProvider>
          <SubscriptionStatusProvider>
            <Routes>
              <Route path="/accounting/subscription" element={<AdvancedPlans />} />
              <Route path="/settings" element={<p>settings page</p>} />
              <Route path="/dashboard" element={<p>dashboard page</p>} />
            </Routes>
            <Probe />
          </SubscriptionStatusProvider>
        </OrgProvider>
      </MemoryRouter>
    </Provider>,
  );
  await screen.findByRole('button', { name: LINK });
};

const link = () => screen.getByRole('button', { name: LINK });
const startButtons = () => [
  ...screen.queryAllByRole('button', { name: 'Start Free Trial' }),
  ...screen.queryAllByRole('button', { name: 'Start my free trial' }),
];
const storedChoice = () => store.getState().auth.user?.user?.signup_choice;

beforeEach(() => {
  dismissAnswer = [204, {}];
  dismissCalls = 0;
  checkoutCalls = 0;
  refreshCalls = 0;
  releaseDismiss = null;
  localStorage.clear();
  sessionStorage.clear();
  localStorage.setItem('ai-bk-refresh', 'refresh-token-for-test');
  axios.defaults.adapter = adapter as never;
  api.defaults.adapter = adapter as never;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('F-3: no start while "Use the Document Organizer instead" is on its way', () => {
  it('the box and the three cards: every Start button is off from the press on', async () => {
    await openPlans('growth');
    dismissAnswer = 'hold';
    expect(startButtons()).toHaveLength(4);
    startButtons().forEach((b) => expect(b).toBeEnabled());
    await act(async () => {
      fireEvent.click(link());
    });
    expect(dismissCalls).toBe(1);
    const after = startButtons();
    expect(after).toHaveLength(4);
    after.forEach((b) => expect(b).toBeDisabled());
    expect(within(screen.getByTestId('plan-chosen')).getByRole('button', { name: 'Start my free trial' })).toBeDisabled();
  });

  it('no size (the link under the page\'s second line): the three cards are off', async () => {
    await openPlans(null);
    dismissAnswer = 'hold';
    await act(async () => {
      fireEvent.click(link());
    });
    const cards = screen.getAllByRole('button', { name: 'Start Free Trial' });
    expect(cards).toHaveLength(3);
    cards.forEach((b) => expect(b).toBeDisabled());
  });

  it('a Start pressed in the same tick as the link (before a render): no checkout', async () => {
    await openPlans('growth');
    dismissAnswer = 'hold';
    const growthStart = within(screen.getByTestId('plan-card-growth')).getByRole('button', { name: 'Start Free Trial' });
    const boxStart = within(screen.getByTestId('plan-chosen')).getByRole('button', { name: 'Start my free trial' });
    await act(async () => {
      fireEvent.click(link());
      fireEvent.click(growthStart);
      fireEvent.click(boxStart);
    });
    expect(dismissCalls).toBe(1);
    expect(checkoutCalls).toBe(0);
  });

  it('still off 4.9 s into the wait; the page then leaves for /dashboard', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      await openPlans('growth');
      dismissAnswer = 'hold';
      await act(async () => {
        fireEvent.click(link());
      });
      await act(async () => {
        vi.advanceTimersByTime(signupChoice.DISMISS_WAIT_MS - 100);
      });
      expect(location()).toBe('/accounting/subscription');
      startButtons().forEach((b) => expect(b).toBeDisabled());
      expect(checkoutCalls).toBe(0);
      await act(async () => {
        vi.advanceTimersByTime(200);
      });
      await waitFor(() => expect(location()).toBe('/dashboard'));
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('F-6: the dismissal\'s untested paths, through the real api client', () => {
  it('the page left while the POST is out: not pulled back to /dashboard; the choice is still cleared', async () => {
    await openPlans('growth');
    dismissAnswer = 'deferred';
    await act(async () => {
      fireEvent.click(link());
    });
    expect(dismissCalls).toBe(1);
    await act(async () => {
      fireEvent.click(screen.getByTestId('to-settings'));
    });
    expect(location()).toBe('/settings');
    await act(async () => {
      releaseDismiss!();
    });
    await waitFor(() => expect(storedChoice()).toBeNull());
    expect(location()).toBe('/settings');
    expect(screen.getByText('settings page')).toBeInTheDocument();
  });

  it('the client REJECTS a 401 whose refresh is refused (measured here, not assumed)', async () => {
    dismissAnswer = [401, { detail: 'Given token not valid for any token type', code: 'token_not_valid' }];
    await expect(api.post(signupChoice.DISMISS_URL)).rejects.toBeTruthy();
    expect(refreshCalls).toBe(1);
  });

  it('a POST that rejects (that 401): leaves for /dashboard all the same, the choice gone', async () => {
    await openPlans('growth');
    dismissAnswer = [401, { detail: 'Given token not valid for any token type', code: 'token_not_valid' }];
    await act(async () => {
      fireEvent.click(link());
    });
    await waitFor(() => expect(location()).toBe('/dashboard'));
    expect(refreshCalls).toBe(1);
    expect(dismissCalls).toBe(1);
    expect(storedChoice()).toBeNull();
  });

  it('the client RESOLVES a dropped connection to undefined (measured here, not assumed)', async () => {
    dismissAnswer = 'drop';
    await expect(api.post(signupChoice.DISMISS_URL)).resolves.toBeUndefined();
  });

  it('a dropped connection: leaves for /dashboard at once, the choice gone', async () => {
    await openPlans('growth');
    dismissAnswer = 'drop';
    await act(async () => {
      fireEvent.click(link());
    });
    await waitFor(() => expect(location()).toBe('/dashboard'));
    expect(dismissCalls).toBe(1);
    expect(storedChoice()).toBeNull();
  });
});

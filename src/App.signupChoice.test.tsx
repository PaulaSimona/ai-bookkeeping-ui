// S98 G46 (trace option (a); AM-263): the sign-up flag through the real route
// table. A brand-new user with a fresh flag lands once on the plans page at
// the first sign-in, then on today's landing; an explicit ?next= still wins
// (RedirectPage, Login). Exercises App.tsx's routes, the real plans page (it
// removes the flag) and the real Login; the Receipt Automation pages are
// stubbed. Invented fixtures only; the API is mocked.
import { act, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { makeStore } from '@/store/store';
import { setInProgress, setUser } from '@/store/features/authSlice';
import { ok, STATE, STATUS_URL } from '@/test/subscriptionFixtures';
import * as signupChoice from '@/utils/signupChoice';
import { Login } from '@/views/auth/Login';
import App from './App';

vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() },
  revokeRefreshToken: vi.fn(),
}));
vi.mock('@/api/user/useUser', () => ({ useUser: () => ({ getUser: vi.fn() }) }));
// Login's own sign-in call: the tests below say when it has succeeded.
const login = vi.hoisted(() => ({ success: false }));
vi.mock('@/api/auth/useLogin', () => ({
  useLogin: () => ({ login: vi.fn(), success: login.success, error: '', errorCode: '', inProgress: false }),
}));
vi.mock('@/views/dashboard', () => ({ Dashboard: () => <p>receipt automation dashboard</p> }));
vi.mock('@/views/documents', () => ({ Documents: () => <p>receipt automation documents</p> }));
vi.mock('@/views/settings', () => ({ Settings: () => <p>settings page</p> }));

const get = api.get as unknown as Mock;

const EMAIL = 'brand.new@example.test';
const NEW_USER = {
  user: {
    email: EMAIL,
    first_name: 'Bea',
    has_tier2: false,
    memberships: [{ org_id: 'org-1', org_name: 'Business org-1', role: 'owner' }],
  },
};

const LocationProbe = () => {
  const l = useLocation();
  return <output data-testid="location">{l.pathname + l.search}</output>;
};
const location = () => screen.getByTestId('location').textContent;

const renderApp = (path: string, user: unknown = null) => {
  const store = makeStore();
  store.dispatch(setUser(user));
  store.dispatch(setInProgress(false));
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <LocationProbe />
      </MemoryRouter>
    </Provider>,
  );
  return store;
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  login.success = false;
  get.mockReset();
  get.mockImplementation((url: string) =>
    Promise.resolve(url === STATUS_URL ? ok(STATE.none) : { status: 404, data: {} }),
  );
});

describe('8: used once — sign-in, sign-out, sign-in', () => {
  it('the plans page first, then today\'s /dashboard', async () => {
    signupChoice.store(EMAIL, Date.now());
    const store = renderApp('/login');

    // First sign-in: the auth flip on /login (RedirectPage's authed branch).
    act(() => {
      store.dispatch(setUser(NEW_USER));
    });
    await waitFor(() => expect(location()).toBe('/accounting/subscription'));
    expect(await screen.findAllByRole('button', { name: 'Start Free Trial' })).toHaveLength(3);
    // The plans page took the flag.
    expect(localStorage.getItem(signupChoice.keyFor(EMAIL))).toBeNull();

    // Sign-out (what the sidebar does) → the private page sends to /login.
    act(() => {
      store.dispatch(setUser(null));
    });
    await waitFor(() => expect(location()).toBe('/login'));

    // Second sign-in: today's landing.
    act(() => {
      store.dispatch(setUser(NEW_USER));
    });
    await waitFor(() => expect(location()).toBe('/dashboard'));
    expect(await screen.findByText('receipt automation dashboard')).toBeInTheDocument();
  });

  it('without a flag: the first sign-in lands on /dashboard, as today', async () => {
    const store = renderApp('/login');
    act(() => {
      store.dispatch(setUser(NEW_USER));
    });
    await waitFor(() => expect(location()).toBe('/dashboard'));
  });

  it('"/" for a signed-in user with a fresh flag → the plans page', async () => {
    signupChoice.store(EMAIL, Date.now());
    renderApp('/', NEW_USER);
    await waitFor(() => expect(location()).toBe('/accounting/subscription'));
  });

  it('"/" without a flag → /documents, as today', async () => {
    renderApp('/', NEW_USER);
    await waitFor(() => expect(location()).toBe('/documents'));
  });

  it('another account\'s flag: today\'s landing', async () => {
    signupChoice.store('a@example.test', Date.now());
    const store = renderApp('/login');
    act(() => {
      store.dispatch(setUser({ user: { ...NEW_USER.user, email: 'b@example.test' } }));
    });
    await waitFor(() => expect(location()).toBe('/dashboard'));
    expect(localStorage.getItem(signupChoice.keyFor('a@example.test'))).not.toBeNull();
  });
});

describe('11: an explicit ?next= still wins', () => {
  it('RedirectPage: /login?next=/settings with a fresh flag → /settings; the flag stays', async () => {
    signupChoice.store(EMAIL, Date.now());
    const store = renderApp('/login?next=%2Fsettings');
    act(() => {
      store.dispatch(setUser(NEW_USER));
    });
    await waitFor(() => expect(location()).toBe('/settings'));
    expect(localStorage.getItem(signupChoice.keyFor(EMAIL))).not.toBeNull();
  });

  const renderLogin = (path: string) => {
    login.success = true;
    const getUser = vi.fn().mockResolvedValue(NEW_USER);
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="*" element={<Login getUser={getUser} />} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>,
    );
    return getUser;
  };

  it('Login: ?next=/settings with a fresh flag → /settings', async () => {
    signupChoice.store(EMAIL, Date.now());
    const getUser = renderLogin('/login?next=%2Fsettings');
    await waitFor(() => expect(location()).toBe('/settings'));
    expect(getUser).toHaveBeenCalled();
  });

  it('Login: no ?next= with a fresh flag → the plans page', async () => {
    signupChoice.store(EMAIL, Date.now());
    renderLogin('/login');
    await waitFor(() => expect(location()).toBe('/accounting/subscription'));
  });

  it('Login: no ?next=, no flag → /dashboard, as today', async () => {
    renderLogin('/login');
    await waitFor(() => expect(location()).toBe('/dashboard'));
  });
});

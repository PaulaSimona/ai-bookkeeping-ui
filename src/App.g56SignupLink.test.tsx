// S98 G56 (AM-425, Tier 1 exception): the Bookkeeping Service choice survives
// another window, browser or device. /register sends plan 'bookkeeping' for a
// marker visitor, /check-email's resend sends it too, and the e-mail link's
// page (/verify-email?…&plan=bookkeeping) sends "Sign in →" to
// /login?next=/accounting/subscription (a constant, never read from the URL).
// When the e-mail was verified just now and another account is signed in in
// this browser, the page says so and "Sign in →" signs that one out first, as
// the sidebar does. Through the real route table (App.tsx), the real Register,
// CheckEmail, VerifyEmail, Login and plans page; the Receipt Automation pages
// are stubbed. Invented fixtures only; every call is mocked. DENY first.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api, { revokeRefreshToken } from '@/utils/api';
import { API_DOMAIN } from '@/utils';
import { makeStore } from '@/store/store';
import { setInProgress, setUser } from '@/store/features/authSlice';
import { ok, STATE, STATUS_URL } from '@/test/subscriptionFixtures';
import * as signupChoice from '@/utils/signupChoice';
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
vi.mock('@/api/auth/useLogin', () => ({
  useLogin: () => ({ login: vi.fn(), success: false, error: '', errorCode: '', inProgress: false }),
}));
vi.mock('@/views/dashboard', () => ({ Dashboard: () => <p>receipt automation dashboard</p> }));
vi.mock('@/views/documents', () => ({ Documents: () => <p>receipt automation documents</p> }));
vi.mock('@/views/settings', () => ({ Settings: () => <p>settings page</p> }));

const apiGet = api.get as unknown as Mock;
const revoke = revokeRefreshToken as unknown as Mock;

const REGISTER_URL = `${API_DOMAIN}/api/auth/register/`;
const RESEND_URL = `${API_DOMAIN}/api/auth/resend-verification/`;
const verifyUrl = (token: string) => `${API_DOMAIN}/api/auth/verify-email/?token=${token}`;

const NEW_SENTENCE = 'For freelancers and small businesses who want AI to handle their bookkeeping.';
const OTHER_SESSION =
  'You are signed in to another account in this browser. Signing in to your new account signs that one out.';
const SIGN_IN_WITH_CHOICE = '/login?next=%2Faccounting%2Fsubscription';

const EMAIL = 'brand.new@example.test';
const NEW_USER = {
  user: {
    email: EMAIL,
    first_name: 'Bea',
    has_tier2: false,
    memberships: [{ org_id: 'org-1', org_name: 'Business org-1', role: 'owner' }],
  },
};
const OTHER_USER = {
  user: {
    email: 'canary.owner@example.test',
    first_name: 'Cal',
    has_tier2: false,
    memberships: [{ org_id: 'org-9', org_name: 'Business org-9', role: 'owner' }],
  },
};

const LocationProbe = () => {
  const l = useLocation();
  return <output data-testid="location">{l.pathname + l.search}</output>;
};
const location = () => screen.getByTestId('location').textContent;

const renderApp = (path: string | { pathname: string; state: unknown }, user: unknown = null) => {
  const store = makeStore();
  store.dispatch(setUser(user));
  store.dispatch(setInProgress(false));
  const view = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <LocationProbe />
      </MemoryRouter>
    </Provider>,
  );
  return { store, ...view };
};

let post: ReturnType<typeof vi.spyOn>;
let get: ReturnType<typeof vi.spyOn>;
let verifyAnswer: { data: Record<string, unknown> };

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  apiGet.mockReset();
  apiGet.mockImplementation((url: string) =>
    Promise.resolve(url === STATUS_URL ? ok(STATE.none) : { status: 404, data: {} }),
  );
  revoke.mockReset();
  revoke.mockResolvedValue(undefined);
  verifyAnswer = { data: { message: 'Email verified successfully.', verified: true } };
  get = vi.spyOn(axios, 'get').mockImplementation((url: string) =>
    url.startsWith(`${API_DOMAIN}/api/auth/verify-email/`)
      ? Promise.resolve({ status: 200, ...verifyAnswer })
      : Promise.resolve({ status: 404, data: {} }),
  );
  post = vi.spyOn(axios, 'post').mockImplementation((url: string, body: any) =>
    url === REGISTER_URL
      ? Promise.resolve({ status: 201, data: { requires_verification: true, email: body.email } })
      : Promise.resolve({ status: 200, data: { message: 'If that email exists …' } }),
  );
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

// ─── /register and /check-email ────────────────────────────────────────────

const fillAndSubmit = async (email = EMAIL) => {
  fireEvent.change(screen.getByPlaceholderText('Jane'), { target: { value: 'Nadia' } });
  fireEvent.change(screen.getByPlaceholderText('Smith'), { target: { value: 'Owner' } });
  const [mail, confirmMail] = screen.getAllByPlaceholderText('you@company.com');
  fireEvent.change(mail, { target: { value: email } });
  fireEvent.change(confirmMail, { target: { value: email } });
  const [, region] = screen.getAllByRole('combobox');
  fireEvent.change(region, { target: { value: 'BC' } });
  fireEvent.change(screen.getByPlaceholderText('Min. 8 characters'), { target: { value: 'Str0ng!pass' } });
  fireEvent.change(screen.getByPlaceholderText('Repeat password'), { target: { value: 'Str0ng!pass' } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
  });
};

// Today's request body (647a5d0): the whole form object.
const TODAY_BODY = {
  first_name: 'Nadia',
  last_name: 'Owner',
  email: EMAIL,
  confirm_email: EMAIL,
  password: 'Str0ng!pass',
  confirm: 'Str0ng!pass',
  country: 'CA',
  province: 'BC',
};

const callsTo = (url: string) => (post.mock.calls as unknown[][]).filter(([u]) => u === url).map(([, body]) => body as object);
const exactly = (body: object) => [Object.keys(body).sort(), body];

describe('G56 /register: the choice is sent with the registration', () => {
  it('with the marker: the body is today\'s plus plan "bookkeeping"', async () => {
    renderApp('/register?plan=bookkeeping');
    await fillAndSubmit();
    await waitFor(() => expect(location()).toBe('/check-email'));
    const bodies = callsTo(REGISTER_URL);
    expect(bodies).toHaveLength(1);
    expect(exactly(bodies[0])).toEqual(exactly({ ...TODAY_BODY, plan: 'bookkeeping' }));
  });

  it('without the marker: exactly today\'s body (no plan key)', async () => {
    renderApp('/register');
    await fillAndSubmit();
    await waitFor(() => expect(location()).toBe('/check-email'));
    const bodies = callsTo(REGISTER_URL);
    expect(bodies).toHaveLength(1);
    expect(exactly(bodies[0])).toEqual(exactly(TODAY_BODY));
  });

  it.each(['Bookkeeping', 'evil', ''])('?plan=%s is no marker: exactly today\'s body', async (value) => {
    renderApp(`/register?plan=${value}`);
    await fillAndSubmit();
    await waitFor(() => expect(location()).toBe('/check-email'));
    expect(exactly(callsTo(REGISTER_URL)[0])).toEqual(exactly(TODAY_BODY));
  });

  it('the left panel sentence no longer claims "thousands"', () => {
    renderApp('/register');
    expect(screen.getByText(NEW_SENTENCE)).toBeInTheDocument();
    expect(screen.queryByText(/Join thousands/)).toBeNull();
  });
});

describe('G56 /check-email: the resend carries the choice', () => {
  const resend = async () => {
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Resend email' }));
    });
    await screen.findByText('Verification email resent!');
    return callsTo(RESEND_URL);
  };

  it('registered with the marker: "Resend email" sends { email, plan }', async () => {
    renderApp('/register?plan=bookkeeping');
    await fillAndSubmit();
    await waitFor(() => expect(location()).toBe('/check-email'));
    const bodies = await resend();
    expect(bodies).toHaveLength(1);
    expect(exactly(bodies[0])).toEqual(exactly({ email: EMAIL, plan: 'bookkeeping' }));
  });

  it('registered without the marker: "Resend email" sends exactly { email }', async () => {
    renderApp('/register');
    await fillAndSubmit();
    await waitFor(() => expect(location()).toBe('/check-email'));
    const bodies = await resend();
    expect(exactly(bodies[0])).toEqual(exactly({ email: EMAIL }));
  });

  it('/check-email opened directly (no state): exactly { email: "" }, as today', async () => {
    renderApp('/check-email');
    const bodies = await resend();
    expect(exactly(bodies[0])).toEqual(exactly({ email: '' }));
  });

  // S98 G60 (G56 F-4, V20): the resend sends the constant, never the state's text.
  it.each([['evil'], ['Bookkeeping'], [' bookkeeping'], ['bookkeeping&next=//evil.example']])(
    'a state plan of %j is not the choice: exactly { email }',
    async (plan) => {
      renderApp({ pathname: '/check-email', state: { email: EMAIL, plan } });
      const bodies = await resend();
      expect(exactly(bodies[0])).toEqual(exactly({ email: EMAIL }));
    },
  );
});

// ─── /verify-email: the link's page ────────────────────────────────────────

const signInLink = () => screen.findByRole('link', { name: 'Sign in →' });

const clickSignIn = async () => {
  const target = await screen.findByText('Sign in →');
  await act(async () => {
    fireEvent.click(target);
  });
};

describe('G56 /verify-email: the marker on the link sends sign-in to the plans page', () => {
  it('Paula\'s failure: link with the marker in a browser with EMPTY storage → sign in → /accounting/subscription', async () => {
    expect(localStorage.length).toBe(0);
    const { store } = renderApp('/verify-email?token=tok-1&plan=bookkeeping');
    await screen.findByText('Email verified!');
    // The verify call still sends only the token.
    expect((get.mock.calls as unknown[][]).map(([u]) => u)).toEqual([verifyUrl('tok-1')]);
    expect(await signInLink()).toHaveAttribute('href', SIGN_IN_WITH_CHOICE);
    await clickSignIn();
    await waitFor(() => expect(location()).toBe(SIGN_IN_WITH_CHOICE));
    expect(screen.getByText('Welcome back')).toBeInTheDocument();
    act(() => {
      store.dispatch(setUser(NEW_USER));
    });
    await waitFor(() => expect(location()).toBe('/accounting/subscription'));
    expect(await screen.findAllByRole('button', { name: 'Start Free Trial' })).toHaveLength(3);
  });

  it('link without the marker → /login → today\'s /dashboard', async () => {
    const { store } = renderApp('/verify-email?token=tok-2');
    await screen.findByText('Email verified!');
    expect(await signInLink()).toHaveAttribute('href', '/login');
    await clickSignIn();
    await waitFor(() => expect(location()).toBe('/login'));
    act(() => {
      store.dispatch(setUser(NEW_USER));
    });
    await waitFor(() => expect(location()).toBe('/dashboard'));
  });

  it.each(['evil', '%2F%2Fevil.example', 'Bookkeeping', '%20bookkeeping'])(
    'plan=%s is no marker → /login → /dashboard',
    async (value) => {
      const { store } = renderApp(`/verify-email?token=tok-3&plan=${value}`);
      await screen.findByText('Email verified!');
      expect(await signInLink()).toHaveAttribute('href', '/login');
      await clickSignIn();
      await waitFor(() => expect(location()).toBe('/login'));
      act(() => {
        store.dispatch(setUser(NEW_USER));
      });
      await waitFor(() => expect(location()).toBe('/dashboard'));
    },
  );

  // S98 G60 (G56 F-4, V10): only the first plan= of the link counts.
  it.each([
    ['plan=evil&plan=bookkeeping', '/login'],
    ['plan=bookkeeping&plan=evil', SIGN_IN_WITH_CHOICE],
  ])('a link with %s → %s', async (query, href) => {
    renderApp(`/verify-email?token=tok-3b&${query}`);
    await screen.findByText('Email verified!');
    expect(await signInLink()).toHaveAttribute('href', href);
  });

  it.each(['%2F%2Fevil.example', '%2Fsettings', 'https%3A%2F%2Fevil.example'])(
    'a next=%s on the link is never used: the destination is the constant',
    async (next) => {
      renderApp(`/verify-email?token=tok-4&plan=bookkeeping&next=${next}`);
      await screen.findByText('Email verified!');
      expect(await signInLink()).toHaveAttribute('href', SIGN_IN_WITH_CHOICE);
      expect((get.mock.calls as unknown[][]).map(([u]) => u)).toEqual([verifyUrl('tok-4')]);
    },
  );

  it('"already verified" with the marker → the same sign-in address', async () => {
    verifyAnswer = { data: { message: 'Email already verified.', already_verified: true } };
    renderApp('/verify-email?token=tok-5&plan=bookkeeping');
    await screen.findByText('Already verified');
    expect(await signInLink()).toHaveAttribute('href', SIGN_IN_WITH_CHOICE);
  });

  it('"already verified" without the marker → /login, as today', async () => {
    verifyAnswer = { data: { message: 'Email already verified.', already_verified: true } };
    renderApp('/verify-email?token=tok-6');
    await screen.findByText('Already verified');
    expect(await signInLink()).toHaveAttribute('href', '/login');
  });

  it('verified, no session in this browser: no sentence, nothing revoked', async () => {
    renderApp('/verify-email?token=tok-7&plan=bookkeeping');
    await screen.findByText('Email verified!');
    expect(screen.queryByText(OTHER_SESSION)).toBeNull();
    await clickSignIn();
    await waitFor(() => expect(location()).toBe(SIGN_IN_WITH_CHOICE));
    expect(revoke).not.toHaveBeenCalled();
  });
});

describe('G56 /verify-email: another account signed in in this browser', () => {
  const signedInAsOther = () => {
    localStorage.setItem('ai-bk-token', 'other-access');
    localStorage.setItem('ai-bk-refresh', 'other-refresh');
  };

  it('verified just now: the sentence; nothing signed out before the click; the click signs out, then the sign-in form', async () => {
    signedInAsOther();
    // S98 G60 (G56 F-3): the revoke is held open and a user load starts
    // meanwhile (inProgress true), so the click's own setInProgress(false)
    // is what the assertion below sees.
    let finishRevoke: () => void = () => {};
    revoke.mockImplementation(() => new Promise<void>((resolve) => { finishRevoke = resolve; }));
    const { store } = renderApp('/verify-email?token=tok-8&plan=bookkeeping', OTHER_USER);
    await screen.findByText('Email verified!');
    expect(screen.getByText(OTHER_SESSION)).toBeInTheDocument();
    // Before the click: still signed in.
    expect(revoke).not.toHaveBeenCalled();
    expect(localStorage.getItem('ai-bk-token')).toBe('other-access');
    expect(localStorage.getItem('ai-bk-refresh')).toBe('other-refresh');
    expect(store.getState().auth.user).toEqual(OTHER_USER);

    await clickSignIn();
    expect(revoke).toHaveBeenCalledTimes(1);
    act(() => {
      store.dispatch(setInProgress(true));
    });
    expect(store.getState().auth.inProgress).toBe(true);
    await act(async () => {
      finishRevoke();
    });
    await waitFor(() => expect(location()).toBe(SIGN_IN_WITH_CHOICE));
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('ai-bk-token')).toBeNull();
    expect(localStorage.getItem('ai-bk-refresh')).toBeNull();
    expect(store.getState().auth.user).toBeNull();
    expect(store.getState().auth.inProgress).toBe(false);
    expect(screen.getByText('Welcome back')).toBeInTheDocument();

    // The new account signs in and lands on the plans page.
    act(() => {
      store.dispatch(setUser(NEW_USER));
    });
    await waitFor(() => expect(location()).toBe('/accounting/subscription'));
  });

  it('a failing revoke: local sign-out still runs, then the sign-in form', async () => {
    signedInAsOther();
    revoke.mockRejectedValue(new Error('network down'));
    const { store } = renderApp('/verify-email?token=tok-9&plan=bookkeeping', OTHER_USER);
    await screen.findByText(OTHER_SESSION);
    await clickSignIn();
    await waitFor(() => expect(location()).toBe(SIGN_IN_WITH_CHOICE));
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('ai-bk-token')).toBeNull();
    expect(localStorage.getItem('ai-bk-refresh')).toBeNull();
    expect(store.getState().auth.user).toBeNull();
    expect(screen.getByText('Welcome back')).toBeInTheDocument();
  });

  it('without the marker: the sentence; the click signs out, then /login', async () => {
    signedInAsOther();
    const { store } = renderApp('/verify-email?token=tok-10', OTHER_USER);
    await screen.findByText(OTHER_SESSION);
    await clickSignIn();
    await waitFor(() => expect(location()).toBe('/login'));
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(store.getState().auth.user).toBeNull();
    expect(screen.getByText('Welcome back')).toBeInTheDocument();
  });

  it('a stored token only (user not loaded yet) counts as a session', async () => {
    signedInAsOther();
    renderApp('/verify-email?token=tok-11&plan=bookkeeping');
    await screen.findByText(OTHER_SESSION);
    await clickSignIn();
    await waitFor(() => expect(location()).toBe(SIGN_IN_WITH_CHOICE));
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('ai-bk-token')).toBeNull();
  });

  it('a loaded user only (no stored token) counts as a session', async () => {
    const { store } = renderApp('/verify-email?token=tok-12&plan=bookkeeping', OTHER_USER);
    await screen.findByText(OTHER_SESSION);
    await clickSignIn();
    await waitFor(() => expect(location()).toBe(SIGN_IN_WITH_CHOICE));
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(store.getState().auth.user).toBeNull();
  });

  it('"already verified": no sentence, no sign-out; the click behaves as today (the other account\'s home)', async () => {
    signedInAsOther();
    verifyAnswer = { data: { message: 'Email already verified.', already_verified: true } };
    const { store } = renderApp('/verify-email?token=tok-13', OTHER_USER);
    await screen.findByText('Already verified');
    expect(screen.queryByText(OTHER_SESSION)).toBeNull();
    await clickSignIn();
    await waitFor(() => expect(location()).toBe('/dashboard'));
    expect(revoke).not.toHaveBeenCalled();
    expect(localStorage.getItem('ai-bk-token')).toBe('other-access');
    expect(store.getState().auth.user).toEqual(OTHER_USER);
  });

  // S98 G60 (AM-435, G56 F-1): restated. "Sign in" goes to /login, never to
  // a plans page: the other account lands on its own home, as before G56.
  it('"already verified" with the marker: no sign-out; "Sign in" is /login, never the other account\'s plans page', async () => {
    signedInAsOther();
    verifyAnswer = { data: { message: 'Email already verified.', already_verified: true } };
    const { store } = renderApp('/verify-email?token=tok-14&plan=bookkeeping', OTHER_USER);
    await screen.findByText('Already verified');
    expect(screen.queryByText(OTHER_SESSION)).toBeNull();
    expect(await signInLink()).toHaveAttribute('href', '/login');
    await clickSignIn();
    await waitFor(() => expect(location()).toBe('/dashboard'));
    expect(revoke).not.toHaveBeenCalled();
    expect(localStorage.getItem('ai-bk-token')).toBe('other-access');
    expect(store.getState().auth.user).toEqual(OTHER_USER);
  });

  it.each([
    ['a stored token only', true, null],
    ['a loaded user only', false, OTHER_USER],
  ])('"already verified" with the marker and %s: "Sign in" is /login', async (_label, token, user) => {
    if (token) signedInAsOther();
    verifyAnswer = { data: { message: 'Email already verified.', already_verified: true } };
    renderApp('/verify-email?token=tok-14b&plan=bookkeeping', user);
    await screen.findByText('Already verified');
    expect(await signInLink()).toHaveAttribute('href', '/login');
  });

  it('a failed verification: no sentence, no sign-out', async () => {
    signedInAsOther();
    get.mockImplementation(() => Promise.reject({ response: { status: 400, data: { error: 'This verification link is invalid or has expired.' } } }));
    renderApp('/verify-email?token=tok-15&plan=bookkeeping', OTHER_USER);
    await screen.findByText('Verification failed');
    expect(screen.queryByText(OTHER_SESSION)).toBeNull();
    expect(revoke).not.toHaveBeenCalled();
    expect(localStorage.getItem('ai-bk-token')).toBe('other-access');
  });
});

describe('G56: the same-window journey still passes (the G46 browser flag stays)', () => {
  it('register with the marker → check e-mail → link in the same browser → sign in → the plans page', async () => {
    const first = renderApp('/register?plan=bookkeeping');
    await fillAndSubmit();
    await waitFor(() => expect(location()).toBe('/check-email'));
    expect(localStorage.getItem(signupChoice.keyFor(EMAIL))).not.toBeNull();
    first.unmount();

    const { store } = renderApp('/verify-email?token=tok-16&plan=bookkeeping');
    await screen.findByText('Email verified!');
    await clickSignIn();
    await waitFor(() => expect(location()).toBe(SIGN_IN_WITH_CHOICE));
    act(() => {
      store.dispatch(setUser(NEW_USER));
    });
    await waitFor(() => expect(location()).toBe('/accounting/subscription'));
  });

  it('an e-mail sent before G56 (no marker on the link), same browser → the flag still sends to the plans page', async () => {
    const first = renderApp('/register?plan=bookkeeping');
    await fillAndSubmit();
    await waitFor(() => expect(location()).toBe('/check-email'));
    first.unmount();

    const { store } = renderApp('/verify-email?token=tok-17');
    await screen.findByText('Email verified!');
    await clickSignIn();
    await waitFor(() => expect(location()).toBe('/login'));
    act(() => {
      store.dispatch(setUser(NEW_USER));
    });
    await waitFor(() => expect(location()).toBe('/accounting/subscription'));
  });
});

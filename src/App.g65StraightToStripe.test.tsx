// S98 G65 (AM-484 (2)): after the sign-up with a plan, the first sign-in opens
// Stripe's page by itself, once per account and browser, through the plans
// page's own start (the box's button). The whole way through the real route
// table (App.tsx), the real Register, Login, useLogin, useUser, api client and
// plans page; the canned server answers at the axios adapter (harness copied
// from App.g63RememberChoice.test.tsx, whose browsers here are new: nothing is
// marked). Nothing is sent to Stripe: the canned server answers the checkout.
// Invented fixtures only. DENY first.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { API_DOMAIN } from '@/utils';
import { makeStore } from '@/store/store';
import { body, CHECKOUT_URL, STATE, STATUS_URL } from '@/test/subscriptionFixtures';
import { commands, resetAdsTag, stubScriptElement } from '@/test/adsTagStub';
import * as signupChoice from '@/utils/signupChoice';
import App from './App';

vi.setConfig({ testTimeout: 30000 });

vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/views/dashboard', () => ({ Dashboard: () => <p>receipt automation dashboard</p> }));
vi.mock('@/views/documents', () => ({ Documents: () => <p>receipt automation documents</p> }));
vi.mock('@/views/settings', () => ({ Settings: () => <p>settings page</p> }));
vi.mock('@/views/accounting/dashboard', () => ({ AccountingDashboard: () => <p>bookkeeping service dashboard</p> }));
vi.mock('@/views/accountant/Ledger', () => ({ AccountantLedger: () => <p>accountant ledger</p> }));
vi.mock('@/views/internal/InternalQueue', () => ({ InternalQueue: () => <p>internal queue</p> }));

const PASSWORD = 'Str0ng!pass';
const LINK = 'Use the Document Organizer instead';
const BOX_BUTTON = 'Start my free trial';
const BOX_BELOW = 'No card needed. Nothing is charged during the 15 days. Cancel anytime.';
const SECOND_LINE = 'Full double-entry books, human review, and tax-ready reports — kept current for you.';
const DISMISS_URL = '/api/accounting/signup-choice/dismiss/';
const GROWTH_LINE = '250 documents a month. $199 CAD/USD per month after your 15-day free trial.';
const RA_DASHBOARD = 'receipt automation dashboard';

// ─── A server that answers as the backend's routes do ───────────────────────

type Body = Record<string, unknown>;
interface Account {
  password: string;
  verified: boolean;
  token: string;
  // accounting.SignupChoice: written by the registration, constants only.
  choice: { product: string; size: string } | null;
  dismissed: boolean;
  role: 'owner' | 'accountant';
  hasTier2: boolean;
  trialEver: boolean; // a Tier2Subscription row of any status on a business he owns
  deletionOpen: boolean;
  receiptSubscription: boolean; // UserPackageStatus.has_subscription
  staff: boolean;
}

const BACKEND_SIZES = ['starter', 'growth', 'pro'];
const constantSize = (value: unknown) => BACKEND_SIZES.find((s) => typeof value === 'string' && value === s);

class Server {
  accounts = new Map<string, Account>();
  mails: { to: string; link: string }[] = [];
  checkoutBodies: Body[] = [];
  dismissCalls = 0;
  dismissAnswer: number | 'hold' = 204;
  holdCheckout = false; // AM-490 D1
  releaseCheckout: () => void = () => {};
  status: Body = STATE.none;
  oldBackend = false; // /me without the key
  rawChoice: { value: unknown } | null = null; // /me answers this value verbatim
  private n = 0;

  addAccount(email: string, extra: Partial<Account> = {}) {
    this.n += 1;
    const account: Account = {
      password: PASSWORD, verified: true, token: `tok-${this.n}`, choice: null, dismissed: false,
      role: 'owner', hasTier2: false, trialEver: false, deletionOpen: false,
      receiptSubscription: false, staff: false, ...extra,
    };
    this.accounts.set(email, account);
    return account;
  }

  // accounting/signup_choice.for_me
  choiceOf(a: Account): unknown {
    if (a.hasTier2 || !a.choice || a.dismissed || a.role !== 'owner' || a.trialEver
      || a.deletionOpen || a.receiptSubscription) return null;
    return { plan: a.choice.product, size: a.choice.size || null };
  }

  lastLink(email: string) {
    const mine = this.mails.filter((m) => m.to === email);
    return mine[mine.length - 1].link;
  }

  answer(method: string, path: string, query: URLSearchParams, data: Body, authorization: string): [number, unknown] | 'hold' | 'held' {
    const email = authorization.replace('Bearer access:', '');
    if (method === 'POST' && path === '/api/auth/register/') {
      const address = String(data.email).toLowerCase();
      const chosen = typeof data.plan === 'string' && data.plan === 'bookkeeping';
      const size = chosen ? constantSize(data.size) : undefined;
      const account = this.addAccount(address, {
        verified: false,
        choice: chosen ? { product: 'bookkeeping', size: size ?? '' } : null,
      });
      this.mails.push({ to: address, link: `/verify-email?token=${account.token}${chosen ? '&plan=bookkeeping' : ''}${size ? `&size=${size}` : ''}` });
      return [201, { requires_verification: true, email: address }];
    }
    if (method === 'GET' && path === '/api/auth/verify-email/') {
      const entry = [...this.accounts.values()].find((a) => a.token === query.get('token'));
      if (!entry) return [400, { error: 'This verification link is invalid or has expired.' }];
      entry.verified = true;
      return [200, { message: 'Email verified successfully.', verified: true }];
    }
    if (method === 'POST' && path === '/api/auth/token/') {
      const account = this.accounts.get(String(data.email).toLowerCase());
      if (!account || !account.verified || account.password !== data.password) {
        return [401, { detail: 'No active account found with the given credentials' }];
      }
      return [200, { access: `access:${String(data.email).toLowerCase()}`, refresh: 'refresh-1' }];
    }
    if (method === 'POST' && path === '/api/auth/logout/') return [200, {}];
    if (method === 'GET' && path === '/api/user/me') {
      const a = this.accounts.get(email);
      if (!a) return [404, {}];
      const user: Body = {
        id: `id-${a.token}`, role: 'customer', email, first_name: 'Bea', last_name: 'Owner',
        is_staff: false, is_superuser: false, has_tier2: a.hasTier2,
        memberships: [{ org_id: 'org-1', org_name: 'Business org-1', role: a.role }],
      };
      if (!this.oldBackend) user.signup_choice = this.rawChoice ? this.rawChoice.value : this.choiceOf(a);
      return [200, { user }];
    }
    if (method === 'GET' && path === '/api/accounting/staff/me/') {
      const a = this.accounts.get(email);
      if (a?.staff) return [200, { is_staff_member: true, role_type: 'accountant', is_super_user: false }];
      return [404, {}];
    }
    if (method === 'POST' && path === DISMISS_URL) {
      this.dismissCalls += 1;
      if (this.dismissAnswer === 'hold') return 'hold';
      if (this.dismissAnswer !== 204) return [this.dismissAnswer, {}];
      const a = this.accounts.get(email);
      if (a && a.choice) a.dismissed = true;
      return [204, ''];
    }
    if (method === 'GET' && path === STATUS_URL) return [200, this.status];
    if (method === 'POST' && path === CHECKOUT_URL) {
      this.checkoutBodies.push(data);
      if (this.holdCheckout) return 'held';
      return [200, { url: 'https://checkout.stripe.test/c/pay/cs_test_1' }];
    }
    return [404, {}];
  }
}

let server: Server;

const adapter = (config: InternalAxiosRequestConfig) => {
  const raw = (config.url ?? '').startsWith('http') ? config.url! : `${config.baseURL ?? ''}${config.url ?? ''}`;
  const url = new URL(raw.replace(API_DOMAIN, 'http://canned.test'), 'http://canned.test');
  const data = typeof config.data === 'string' && config.data ? JSON.parse(config.data) : (config.data ?? {});
  const authorization = String((config.headers as Record<string, unknown> | undefined)?.Authorization ?? '');
  const out = server.answer((config.method ?? 'get').toUpperCase(), url.pathname, url.searchParams, data, authorization);
  if (out === 'hold') return new Promise<never>(() => {});
  // AM-490 D1: the checkout held until the test releases it with Stripe's
  // address (this page's own address with a hash, which jsdom navigates to).
  if (out === 'held') {
    return new Promise((resolve) => {
      server.releaseCheckout = () =>
        resolve({ data: { url: `${window.location.href.split('#')[0]}${STRIPE_HASH}` }, status: 200, statusText: '', headers: {}, config });
    });
  }
  const [status, payload] = out;
  const response = { data: payload, status, statusText: '', headers: {}, config };
  if (status >= 200 && status < 300) return Promise.resolve(response);
  return Promise.reject(new AxiosError(`status ${status}`, 'ERR_BAD_REQUEST', config, null, response as never));
};

// ─── The browser ────────────────────────────────────────────────────────────

const LocationProbe = () => {
  const l = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="location">{l.pathname + l.search}</output>
      <button type="button" data-testid="back" onClick={() => navigate(-1)} />
      <button type="button" data-testid="go-home" onClick={() => navigate('/')} />
    </>
  );
};
const location = () => screen.getByTestId('location').textContent;

let view: ReturnType<typeof render> | null = null;
let store: ReturnType<typeof makeStore>;
const open = (entries: string[], index?: number) => {
  view?.unmount();
  store = makeStore();
  view = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={entries} initialIndex={index ?? entries.length - 1}>
        <App />
        <LocationProbe />
      </MemoryRouter>
    </Provider>,
  );
};
const anotherBrowser = () => {
  view?.unmount();
  view = null;
  localStorage.clear();
  sessionStorage.clear();
};

let emailN = 0;
const freshEmail = () => {
  emailN += 1;
  return `g65.owner${emailN}@example.test`;
};

const fillAndSubmit = async (email: string) => {
  await screen.findByPlaceholderText('Jane');
  fireEvent.change(screen.getByPlaceholderText('Jane'), { target: { value: 'Nadia' } });
  fireEvent.change(screen.getByPlaceholderText('Smith'), { target: { value: 'Owner' } });
  const [mail, confirmMail] = screen.getAllByPlaceholderText('you@company.com');
  fireEvent.change(mail, { target: { value: email } });
  fireEvent.change(confirmMail, { target: { value: email } });
  const [, region] = screen.getAllByRole('combobox');
  fireEvent.change(region, { target: { value: 'BC' } });
  fireEvent.change(screen.getByPlaceholderText('Min. 8 characters'), { target: { value: PASSWORD } });
  fireEvent.change(screen.getByPlaceholderText('Repeat password'), { target: { value: PASSWORD } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
  });
  await waitFor(() => expect(location()).toBe('/check-email'));
};

const signInOnTheForm = async (email: string) => {
  await screen.findByText('Welcome back');
  fireEvent.change(screen.getByPlaceholderText('you@company.com'), { target: { value: email } });
  fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: PASSWORD } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  });
};

// A plain sign-in from /login (no link, nothing stored unless the test did).
const signIn = async (email: string, at = '/login') => {
  open([at]);
  await signInOnTheForm(email);
};

const signOut = async () => {
  await act(async () => {
    fireEvent.click(screen.getAllByRole('button', { name: 'Log out' })[0]);
  });
  const buttons = await screen.findAllByRole('button', { name: 'Log out' });
  await act(async () => {
    fireEvent.click(buttons[buttons.length - 1]);
  });
  await waitFor(() => expect(location()).toBe('/login'));
};

// Registered with the $199 button on the computer and confirmed there.
const registeredWithGrowth = async () => {
  const email = freshEmail();
  open(['/']);
  const cards = await screen.findAllByRole('link', { name: 'Start 15-day free trial' });
  await act(async () => {
    fireEvent.click(cards[1]);
  });
  await waitFor(() => expect(location()).toBe('/register?plan=bookkeeping&size=growth'));
  await fillAndSubmit(email);
  open([server.lastLink(email)]);
  await screen.findByText('Email verified!');
  return email;
};

const chosenBox = () => screen.queryByTestId('plan-chosen');
const dismissLink = () => screen.queryByRole('button', { name: LINK });

// The box with the link under its small line.
const expectTheBoxWithTheLink = async () => {
  const box = await screen.findByTestId('plan-chosen');
  const scope = within(box);
  expect(scope.getByRole('heading').textContent).toBe('You chose Growth');
  expect(scope.getByText(GROWTH_LINE)).toBeInTheDocument();
  expect(Array.from(box.children).map((el) => el.textContent)).toEqual([
    'You chose Growth', GROWTH_LINE, BOX_BUTTON, BOX_BELOW, LINK,
  ]);
  expect(scope.getByRole('button', { name: BOX_BUTTON })).toBeEnabled();
  expect(screen.getAllByRole('button', { name: LINK })).toHaveLength(1);
  expect(scope.getByRole('button', { name: LINK })).toBeEnabled();
};

const pressTheLink = async () => {
  await act(async () => {
    fireEvent.click(dismissLink()!);
  });
};

const pressTheBox = async () => {
  await act(async () => {
    fireEvent.click(within(chosenBox()!).getByRole('button', { name: BOX_BUTTON }));
  });
};

const storedChoice = () => store.getState().auth.user?.user?.signup_choice;

beforeEach(() => {
  server = new Server();
  localStorage.clear();
  sessionStorage.clear();
  axios.defaults.adapter = adapter as never;
  api.defaults.adapter = adapter as never;
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  view?.unmount();
  view = null;
  vi.restoreAllMocks();
});


const OPENING = 'Taking you to the secure page to start your free trial…';
const STRIPE_HASH = '#stripe-checkout-test';
const tookToStripe = () => window.location.hash === STRIPE_HASH;
const markOf = (email: string) => localStorage.getItem(signupChoice.openedKeyFor(email));

// ─── DENY ───────────────────────────────────────────────────────────────────

describe('G65 DENY: nothing opens by itself', () => {
  it('the browser\'s flag and ?size=growth, no server choice: the box, nothing opens', async () => {
    server.addAccount('flag65@example.test');
    localStorage.setItem(signupChoice.keyFor('flag65@example.test'), String(Date.now()));
    localStorage.setItem(signupChoice.sizeKeyFor('flag65@example.test'), 'growth');
    await signIn('flag65@example.test');
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await screen.findByTestId('plan-chosen');
    await act(async () => {});
    expect(server.checkoutBodies).toHaveLength(0);
    expect(markOf('flag65@example.test')).toBeNull();
  });

  it('a plain account typing /accounting/subscription?size=growth: nothing opens', async () => {
    server.addAccount('plain65@example.test');
    await signIn('plain65@example.test');
    await waitFor(() => expect(location()).not.toBe('/login'));
    open(['/accounting/subscription?size=growth']);
    await screen.findByTestId('plan-chosen');
    await act(async () => {});
    expect(server.checkoutBodies).toHaveLength(0);
  });

  it('a server choice without a size: the cards, nothing opens', async () => {
    server.addAccount('nosize65@example.test', { choice: { product: 'bookkeeping', size: '' } });
    await signIn('nosize65@example.test');
    await waitFor(() => expect(location()).toBe('/accounting/subscription'));
    await screen.findAllByTestId(/^plan-card-/);
    await act(async () => {});
    expect(server.checkoutBodies).toHaveLength(0);
  });

  it('a business that already had a trial: the cards, nothing opens', async () => {
    server.status = body({ ...STATE.none, had_trial: true, can_start_checkout: false });
    const email = await registeredWithGrowth();
    anotherBrowser();
    await signIn(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await screen.findAllByTestId(/^plan-card-/);
    await act(async () => {});
    expect(server.checkoutBodies).toHaveLength(0);
    expect(markOf(email)).toBeNull();
  });
});

// ─── The whole way ──────────────────────────────────────────────────────────

describe('G65: the whole way', () => {
  it('$199 button, confirmed, sign-in on another browser: one call with Growth\'s price; sign out, sign in: none', async () => {
    const email = await registeredWithGrowth();
    expect(server.checkoutBodies).toHaveLength(0);
    anotherBrowser();
    expect(markOf(email)).toBeNull();
    await signIn(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await waitFor(() => expect(server.checkoutBodies).toEqual([{ price_id: 'price_test_growth' }]));
    const box = screen.getByTestId('plan-chosen');
    expect(within(box).getByRole('status').textContent).toBe(OPENING);
    expect(within(box).getByRole('button', { name: 'Starting…' })).toBeDisabled();
    expect(markOf(email)).toMatch(/^\d+$/);
    expect(server.dismissCalls).toBe(0);

    await signOut();
    await signInOnTheForm(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await expectTheBoxWithTheLink();
    await act(async () => {});
    expect(server.checkoutBodies).toHaveLength(1);
    expect(server.dismissCalls).toBe(0);
  });

  it('another device opens it once more (accepted); that device\'s next sign-in: none', async () => {
    const email = await registeredWithGrowth();
    anotherBrowser();
    await signIn(email);
    await waitFor(() => expect(server.checkoutBodies).toHaveLength(1));
    anotherBrowser();
    await signIn(email);
    await waitFor(() => expect(server.checkoutBodies).toHaveLength(2));
    expect(server.checkoutBodies[1]).toEqual({ price_id: 'price_test_growth' });
    await signOut();
    await signInOnTheForm(email);
    await expectTheBoxWithTheLink();
    await act(async () => {});
    expect(server.checkoutBodies).toHaveLength(2);
  });

  it('confirmed and signed in on the same computer (the flag there too): opens once', async () => {
    const email = await registeredWithGrowth();
    await signIn(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await waitFor(() => expect(server.checkoutBodies).toEqual([{ price_id: 'price_test_growth' }]));
  });
});

// ─── AM-490 D1 (F-1): nobody is taken to Stripe after leaving or signing out ─

describe('AM-490 D1: the start is out, the person leaves', () => {
  const ready = async (marked: boolean) => {
    window.history.replaceState(null, '', window.location.pathname);
    server.holdCheckout = true;
    const email = await registeredWithGrowth();
    anotherBrowser();
    if (marked) localStorage.setItem(signupChoice.openedKeyFor(email), '1');
    await signIn(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    if (marked) {
      await expectTheBoxWithTheLink();
      await pressTheBox();
    }
    await waitFor(() => expect(server.checkoutBodies).toHaveLength(1));
    return email;
  };
  const release = async () => {
    await act(async () => server.releaseCheckout());
    await act(async () => {});
  };
  const pressDashboard = async () => {
    await act(async () => {
      fireEvent.click(screen.getAllByRole('link', { name: /^Dashboard$/ })[0]);
    });
    await waitFor(() => expect(location()).toBe('/dashboard'));
  };

  it('control: nothing pressed, the opening\'s answer arrives: Stripe opens as today', async () => {
    await ready(false);
    await release();
    expect(tookToStripe()).toBe(true);
  });

  it('the opening is out, Dashboard pressed: stays on /dashboard, no Stripe', async () => {
    await ready(false);
    await pressDashboard();
    await release();
    expect(location()).toBe('/dashboard');
    expect(tookToStripe()).toBe(false);
  });

  it('the opening is out, Log out pressed: stays on /login, no Stripe', async () => {
    await ready(false);
    await signOut();
    await release();
    expect(location()).toBe('/login');
    expect(tookToStripe()).toBe(false);
  });

  it('control: a press by hand, nothing else: Stripe opens as today', async () => {
    await ready(true);
    await release();
    expect(tookToStripe()).toBe(true);
  });

  it('a press by hand is out, Dashboard pressed: no Stripe', async () => {
    await ready(true);
    await pressDashboard();
    await release();
    expect(tookToStripe()).toBe(false);
  });

  it('a press by hand is out, Log out pressed: no Stripe', async () => {
    await ready(true);
    await signOut();
    await release();
    expect(location()).toBe('/login');
    expect(tookToStripe()).toBe(false);
  });
});

// ─── AM-490 D2 (F-3): Stripe's own arrow ────────────────────────────────────

describe('AM-490 D2: Stripe\'s own arrow comes back to the plans page without a size', () => {
  it('after the opening: "You chose Growth" with its button and the link; nothing opens', async () => {
    const email = await registeredWithGrowth();
    anotherBrowser();
    await signIn(email);
    await waitFor(() => expect(server.checkoutBodies).toHaveLength(1));
    open(['/accounting/subscription']);
    await expectTheBoxWithTheLink();
    await act(async () => {});
    expect(server.checkoutBodies).toHaveLength(1);
  });

  it('a new browser, no mark, the address without a size: the box, 0 calls', async () => {
    const email = await registeredWithGrowth();
    anotherBrowser();
    await signIn(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await waitFor(() => expect(server.checkoutBodies).toHaveLength(1));
    anotherBrowser();
    server.checkoutBodies = [];
    await signIn(email, '/login?next=%2Faccounting%2Fsubscription');
    await waitFor(() => expect(location()).toBe('/accounting/subscription'));
    await expectTheBoxWithTheLink();
    await act(async () => {});
    expect(server.checkoutBodies).toHaveLength(0);
  });
});

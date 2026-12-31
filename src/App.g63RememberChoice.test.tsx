// S98 G63 (AM-464 (4), AM-466 (4)): the server remembers the plan a person
// chose at sign-up. /api/user/me's user.signup_choice leads every sign-in, on
// any browser, to the plans page ("You chose Growth", one button) until the
// trial starts or the person presses "Use the Document Organizer instead".
// The trial still starts only by his own press.
//
// Through the real route table (App.tsx), the real Register, Login, useLogin,
// useUser, api client, Sidebar and plans page; the canned server answers at
// the axios adapter as the backend's routes answer (signup_choice computed as
// accounting/signup_choice.for_me does; the dismissal as
// signup_choice_views.py does). The Receipt Automation and Tier 2 pages are
// stubbed. Invented fixtures only. DENY first.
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

  answer(method: string, path: string, query: URLSearchParams, data: Body, authorization: string): [number, unknown] | 'hold' {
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
  return `g63.owner${emailN}@example.test`;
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
  localStorage.setItem(signupChoice.openedKeyFor(email), '1'); // G65: this browser already opened Stripe once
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

// ─── The journeys ───────────────────────────────────────────────────────────

describe('G63 journeys: where each person lands', () => {
  it('$199 on the computer, confirmed there; a plain sign-in on ANOTHER browser → "You chose Growth", Growth\'s price ID, nothing started', async () => {
    const email = await registeredWithGrowth();
    anotherBrowser();
    await signIn(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await expectTheBoxWithTheLink();
    expect(server.checkoutBodies).toHaveLength(0);
    expect(server.dismissCalls).toBe(0);
    await pressTheBox();
    expect(server.checkoutBodies).toEqual([{ price_id: 'price_test_growth' }]);
  });

  it('again after signing out, and on a third browser: the box again', async () => {
    const email = await registeredWithGrowth();
    anotherBrowser();
    await signIn(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await expectTheBoxWithTheLink();
    await signOut();
    await signInOnTheForm(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await expectTheBoxWithTheLink();
    anotherBrowser();
    await signIn(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    expect(server.checkoutBodies).toHaveLength(0);
  });

  it('after the link was pressed → /dashboard; "/" and the next sign-ins (any browser) → as today', async () => {
    const email = await registeredWithGrowth();
    anotherBrowser();
    await signIn(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    localStorage.setItem(signupChoice.keyFor(email), String(Date.now())); // a flag on this browser too
    await expectTheBoxWithTheLink();
    await pressTheLink();
    await waitFor(() => expect(location()).toBe('/dashboard'));
    expect(screen.getByText(RA_DASHBOARD)).toBeInTheDocument();
    expect(server.dismissCalls).toBe(1);
    expect(server.accounts.get(email)!.dismissed).toBe(true);
    // The store no longer holds the choice; every other key is kept.
    expect(storedChoice()).toBeNull();
    expect(store.getState().auth.user.user.email).toBe(email);
    expect(store.getState().auth.user.user.memberships).toHaveLength(1);
    // The browser's own flag is gone.
    expect(localStorage.getItem(signupChoice.keyFor(email))).toBeNull();
    // "/" in the same session: today's home, not the plans page.
    await act(async () => {
      fireEvent.click(screen.getByTestId('go-home'));
    });
    await waitFor(() => expect(location()).toBe('/documents'));
    await signOut();
    await signInOnTheForm(email);
    await waitFor(() => expect(location()).toBe('/dashboard'));
    anotherBrowser();
    await signIn(email);
    await waitFor(() => expect(location()).toBe('/dashboard'));
    expect(server.checkoutBodies).toHaveLength(0);
  });

  it('trial started → the Bookkeeping Service\'s dashboard', async () => {
    const email = await registeredWithGrowth();
    const account = server.accounts.get(email)!;
    account.trialEver = true;
    account.hasTier2 = true;
    anotherBrowser();
    await signIn(email);
    await waitFor(() => expect(location()).toBe('/accounting/dashboard'));
    expect(screen.getByText('bookkeeping service dashboard')).toBeInTheDocument();
  });

  it('has_tier2 wins even over an answer that carries a choice', async () => {
    server.addAccount('t2.owner@example.test', { hasTier2: true });
    server.rawChoice = { value: { plan: 'bookkeeping', size: 'growth' } };
    await signIn('t2.owner@example.test');
    await waitFor(() => expect(location()).toBe('/accounting/dashboard'));
  });

  it('no size → the plans page without a box, the link under the page\'s second line', async () => {
    server.addAccount('nosize@example.test', { choice: { product: 'bookkeeping', size: '' } });
    await signIn('nosize@example.test');
    await waitFor(() => expect(location()).toBe('/accounting/subscription'));
    await screen.findAllByTestId(/^plan-card-/);
    expect(chosenBox()).toBeNull();
    const second = screen.getByText(SECOND_LINE);
    const link = await screen.findByRole('button', { name: LINK });
    expect(second.nextElementSibling).toBe(link);
    expect(second.parentElement!.firstElementChild!.textContent).toBe('Bookkeeping Service');
    await pressTheLink();
    await waitFor(() => expect(location()).toBe('/dashboard'));
  });

  const hostile: [string, unknown][] = [
    ['plan as another word', { plan: 'Bookkeeping', size: 'growth' }],
    ['plan with a space', { plan: ' bookkeeping', size: 'growth' }],
    ['plan as a list', { plan: ['bookkeeping'], size: 'growth' }],
    ['plan as an object', { plan: { plan: 'bookkeeping' }, size: 'growth' }],
    ['size as another word', { plan: 'bookkeeping', size: 'Growth' }],
    ['size smuggling an address', { plan: 'bookkeeping', size: 'growth&next=//evil.example' }],
    ['size as a list', { plan: 'bookkeeping', size: ['growth'] }],
    ['size as an object', { plan: 'bookkeeping', size: { size: 'growth' } }],
    ['size as a number', { plan: 'bookkeeping', size: 2 }],
    ['the choice as a word', 'bookkeeping'],
    ['the choice as a list', ['bookkeeping', 'growth']],
    ['the choice as true', true],
  ];
  it.each(hostile)('an answer with %s → as today (/dashboard)', async (_label, value) => {
    server.addAccount('hostile@example.test');
    server.rawChoice = { value };
    await signIn('hostile@example.test');
    await waitFor(() => expect(location()).toBe('/dashboard'));
    expect(screen.getByText(RA_DASHBOARD)).toBeInTheDocument();
    expect(server.checkoutBodies).toHaveLength(0);
  });

  it('the old backend (no key) → as today (/dashboard)', async () => {
    server.oldBackend = true;
    server.addAccount('old@example.test', { choice: { product: 'bookkeeping', size: 'growth' } });
    await signIn('old@example.test');
    await waitFor(() => expect(location()).toBe('/dashboard'));
  });

  it('staff → the internal console, even with a choice in the answer', async () => {
    server.addAccount('staff@example.test', { staff: true });
    server.rawChoice = { value: { plan: 'bookkeeping', size: 'growth' } };
    await signIn('staff@example.test');
    await waitFor(() => expect(location()).toBe('/internal/queue'));
  });

  it('an accountant: the server answers null → as today; with Tier 2 → the ledger', async () => {
    server.addAccount('acct@example.test', { role: 'accountant', choice: { product: 'bookkeeping', size: 'growth' } });
    await signIn('acct@example.test');
    await waitFor(() => expect(location()).toBe('/dashboard'));
    server.addAccount('acct2@example.test', { role: 'accountant', hasTier2: true });
    anotherBrowser();
    await signIn('acct2@example.test');
    await waitFor(() => expect(location()).toBe('/accountant/ledger'));
  });

  it('a running Document Organizer subscription (server null) → as today', async () => {
    server.addAccount('ra@example.test', { receiptSubscription: true, choice: { product: 'bookkeeping', size: 'growth' } });
    await signIn('ra@example.test');
    await waitFor(() => expect(location()).toBe('/dashboard'));
  });

  it('?next= wins', async () => {
    server.addAccount('next@example.test', { choice: { product: 'bookkeeping', size: 'growth' } });
    await signIn('next@example.test', '/login?next=%2Fsettings');
    await waitFor(() => expect(location()).toBe('/settings'));
    expect(screen.getByText('settings page')).toBeInTheDocument();
  });
});

// ─── The link ───────────────────────────────────────────────────────────────

const signedInWithGrowth = async (extra: Partial<Account> = {}) => {
  server.addAccount('owner@example.test', { choice: { product: 'bookkeeping', size: 'growth' }, ...extra });
  await signIn('owner@example.test');
  await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
};

describe('G63 the link "Use the Document Organizer instead"', () => {
  it('its words, a button reachable by Tab, at least 44 px high, 4.5 : 1 gray on white', async () => {
    await signedInWithGrowth();
    await expectTheBoxWithTheLink();
    const link = dismissLink()!;
    expect(link.tagName).toBe('BUTTON');
    expect(link.getAttribute('type')).toBe('button');
    expect(link.tabIndex).toBe(0);
    expect(link.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-h-11', 'text-gray-600', 'inline-flex']));
    link.focus();
    expect(document.activeElement).toBe(link);
  });

  it('one press, one call', async () => {
    await signedInWithGrowth();
    await expectTheBoxWithTheLink();
    server.dismissAnswer = 'hold';
    const link = dismissLink()!;
    await act(async () => {
      fireEvent.click(link);
      fireEvent.click(link);
    });
    expect(server.dismissCalls).toBe(1);
    expect(link).toBeDisabled();
  });

  it('a failed POST → /dashboard all the same; the next sign-in asks again', async () => {
    await signedInWithGrowth();
    await expectTheBoxWithTheLink();
    server.dismissAnswer = 500;
    await pressTheLink();
    await waitFor(() => expect(location()).toBe('/dashboard'));
    expect(storedChoice()).toBeNull();
    anotherBrowser();
    await signIn('owner@example.test');
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
  });

  it('5 seconds without an answer → /dashboard, not before', async () => {
    await signedInWithGrowth();
    await expectTheBoxWithTheLink();
    server.dismissAnswer = 'hold';
    const started = performance.now(); // a real wait: "now" of the tests stands still (AM-576)
    await pressTheLink();
    await new Promise((r) => setTimeout(r, 4000));
    expect(location()).toBe('/accounting/subscription?size=growth');
    await waitFor(() => expect(location()).toBe('/dashboard'), { timeout: 4000 });
    expect(performance.now() - started).toBeGreaterThanOrEqual(4900);
  });

  it('off while a start is out: disabled, a press sends nothing', async () => {
    await signedInWithGrowth();
    await expectTheBoxWithTheLink();
    const real = server.answer.bind(server);
    server.answer = (method, path, ...rest) => {
      if (method === 'POST' && path === CHECKOUT_URL) {
        server.checkoutBodies.push(rest[1]);
        return 'hold';
      }
      return real(method, path, ...rest);
    };
    await pressTheBox();
    expect(dismissLink()).toBeDisabled();
    await act(async () => {
      fireEvent.click(dismissLink()!);
    });
    expect(server.dismissCalls).toBe(0);
    expect(location()).toBe('/accounting/subscription?size=growth');
  });

  it('a person without a server choice (the browser\'s flag only): the box, no link', async () => {
    server.addAccount('flag@example.test');
    localStorage.setItem(signupChoice.keyFor('flag@example.test'), String(Date.now()));
    localStorage.setItem(signupChoice.sizeKeyFor('flag@example.test'), 'growth');
    await signIn('flag@example.test');
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await screen.findByTestId('plan-chosen');
    expect(dismissLink()).toBeNull();
    expect(Array.from(chosenBox()!.children)).toHaveLength(4);
  });

  const states: [string, Body][] = [
    ['a business that already had a trial', body({ ...STATE.none, had_trial: true, can_start_checkout: false })],
    ['had a trial, checkout allowed', body({ ...STATE.none, had_trial: true })],
    ['trial running', STATE.trialing],
    ['active', STATE.active],
    ['ended', STATE.ended],
    ['cannot manage', body({ ...STATE.none, can_manage: false })],
    ['complimentary', body({ ...STATE.none, complimentary: true })],
    ['deletion scheduled', body({ ...STATE.none, deletion_scheduled_for: '2027-01-20T00:00:00Z' })],
  ];
  const pageHtml = () => screen.getByText('Bookkeeping Service', { selector: 'h1' }).closest('div.mx-auto')!.innerHTML;
  it.each(states)('%s: no link, the page exactly as without the server\'s choice', async (_label, status) => {
    server.status = status;
    server.addAccount('state@example.test');
    server.rawChoice = { value: { plan: 'bookkeeping', size: 'growth' } };
    await signIn('state@example.test', '/login?next=%2Faccounting%2Fsubscription%3Fsize%3Dgrowth');
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await screen.findAllByTestId(/^plan-card-/);
    await waitFor(() => expect(screen.queryByText(/loading/i)).toBeNull());
    expect(dismissLink()).toBeNull();
    const withChoice = pageHtml();
    server.rawChoice = { value: null };
    anotherBrowser();
    await signIn('state@example.test', '/login?next=%2Faccounting%2Fsubscription%3Fsize%3Dgrowth');
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await screen.findAllByTestId(/^plan-card-/);
    expect(pageHtml()).toBe(withChoice);
  });

  it('the choice goes to no tag: the dismissal adds no tag command', async () => {
    stubScriptElement();
    resetAdsTag();
    await signedInWithGrowth();
    await expectTheBoxWithTheLink();
    const before = JSON.stringify(commands());
    await pressTheLink();
    await waitFor(() => expect(location()).toBe('/dashboard'));
    expect(JSON.stringify(commands())).toBe(before);
    expect(before).not.toMatch(/signup|growth|Document Organizer|dismiss/i);
    resetAdsTag();
  });
});

// ─── Nothing starts by itself; no loop ──────────────────────────────────────

describe('G63 nothing starts by itself; no loop', () => {
  it('the landing, a reload and Back: the box again, 0 checkout calls, 0 dismissals', async () => {
    await signedInWithGrowth();
    await expectTheBoxWithTheLink();
    open(['/accounting/subscription?size=growth']); // a reload
    await expectTheBoxWithTheLink();
    open(['/accounting/subscription?size=growth', '/settings']);
    await screen.findByText('settings page');
    await act(async () => {
      fireEvent.click(screen.getByTestId('back'));
    });
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await expectTheBoxWithTheLink();
    expect(server.checkoutBodies).toHaveLength(0);
    expect(server.dismissCalls).toBe(0);
  });

  it('from the plans page every menu link works; /dashboard and /documents never send him back', async () => {
    await signedInWithGrowth();
    await expectTheBoxWithTheLink();
    const targets: [string, string][] = [
      ['Dashboard', '/dashboard'], ['Documents', '/documents'], ['Settings', '/settings'],
      ['Reports', '/reports'], ['Workbook', '/workbook'], ['Feedback', '/feedback'], ['Support', '/support'],
    ];
    for (const [name, path] of targets) {
      open(['/accounting/subscription?size=growth']);
      await expectTheBoxWithTheLink();
      const link = screen.getAllByRole('link', { name }).find((a) => a.getAttribute('href') === path)!;
      expect(link).toBeTruthy();
      await act(async () => {
        fireEvent.click(link);
      });
      await waitFor(() => expect(location()).toBe(path));
      await new Promise((r) => setTimeout(r, 50));
      expect(location()).toBe(path);
    }
    expect(server.checkoutBodies).toHaveLength(0);
  });

  it('the page\'s root is min-h-full (G61 R-5), not min-h-screen', async () => {
    await signedInWithGrowth();
    await expectTheBoxWithTheLink();
    const root = screen.getByText('Bookkeeping Service', { selector: 'h1' }).closest('div.mx-auto')!.parentElement!;
    expect(root.className.split(/\s+/)).toEqual(expect.arrayContaining(['min-h-full', 'bg-gray-50']));
    expect(root.className).not.toMatch(/min-h-screen/);
  });
});

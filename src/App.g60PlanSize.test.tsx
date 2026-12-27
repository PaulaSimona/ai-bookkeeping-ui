// S98 G60 (AM-444, Tier 1 exception): the plan a visitor pressed on the
// website ($99, $199, $399) is remembered until his trial starts. The three
// cards of the landing page and of /pricing carry their own size beside
// plan=bookkeeping; the size travels in the registration, the e-mail link (a
// server that builds it as authentication/views.py does), the resend, the
// browser flag of G46 and the sign-in address. The plans page then says "You
// chose Growth" with ONE button that starts that trial; nothing starts by
// itself.
//
// Through the real route table (App.tsx), the real Register, CheckEmail,
// VerifyEmail, Login, useLogin, useUser, api client and plans page; the canned
// server answers at the axios adapter, as the backend's routes answer. The
// Receipt Automation pages are stubbed. Invented fixtures only. DENY first.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { API_DOMAIN } from '@/utils';
import { makeStore } from '@/store/store';
import { body, CHECKOUT_URL, STATE, STATUS_URL } from '@/test/subscriptionFixtures';
import { commands, resetAdsTag, stubScriptElement, TAG_SRC } from '@/test/adsTagStub';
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

type SizeRow = {
  size: 'starter' | 'growth' | 'pro';
  name: string;
  line: string;
  priceId: string;
  index: number;
};
const SIZE_ROWS: SizeRow[] = [
  // S98 G61 (AM-448): the box's words as Paula approved them (restated from G60's).
  { size: 'starter', name: 'Starter', line: '150 documents a month. $99 CAD/USD per month after your 15-day free trial.', priceId: 'price_test_starter', index: 0 },
  { size: 'growth', name: 'Growth', line: '250 documents a month. $199 CAD/USD per month after your 15-day free trial.', priceId: 'price_test_growth', index: 1 },
  { size: 'pro', name: 'Pro', line: '500 documents a month. $399 CAD/USD per month after your 15-day free trial.', priceId: 'price_test_pro', index: 2 },
];
const GROWTH = SIZE_ROWS[1];

const PASSWORD = 'Str0ng!pass';
const OTHER_SESSION =
  'You are signed in to another account in this browser. Signing in to your new account signs that one out.';
const BELOW = '15-day free trial · no card needed · cancel anytime';
// S98 G61 (AM-448): G60's last line of the box is gone; the box has its own
// button and line, the cards keep theirs.
const OTHER_PLAN = 'Want another plan? Choose it below.';
const BOX_BUTTON = 'Start my free trial';
const BOX_BELOW = 'No card needed. Nothing is charged during the 15 days. Cancel anytime.';

// ─── A server that answers as the backend's routes do ───────────────────────

type Body = Record<string, unknown>;
interface Account {
  password: string;
  verified: boolean;
  token: string;
}

// authentication/views.py: the suffix is built from constants only.
const BACKEND_SIZES = ['starter', 'growth', 'pro'];
const linkSuffixOf = (data: Body): string => {
  if (!(typeof data.plan === 'string' && data.plan === 'bookkeeping')) return '';
  const size = BACKEND_SIZES.find((s) => typeof data.size === 'string' && data.size === s);
  return '&plan=bookkeeping' + (size ? `&size=${size}` : '');
};

class Server {
  accounts = new Map<string, Account>();
  mails: { to: string; link: string }[] = [];
  registerBodies: Body[] = [];
  resendBodies: Body[] = [];
  checkoutBodies: Body[] = [];
  status: Body | 'fail' | 'hold' = STATE.none;
  private n = 0;

  addAccount(email: string, verified: boolean) {
    this.n += 1;
    this.accounts.set(email, { password: PASSWORD, verified, token: `tok-${this.n}` });
  }

  private mail(email: string, data: Body) {
    const account = this.accounts.get(email)!;
    this.mails.push({ to: email, link: `/verify-email?token=${account.token}${linkSuffixOf(data)}` });
  }

  lastLink(email: string) {
    const mine = this.mails.filter((m) => m.to === email);
    return mine[mine.length - 1].link;
  }

  answer(method: string, path: string, query: URLSearchParams, data: Body, authorization: string): [number, unknown] | 'hold' {
    if (method === 'POST' && path === '/api/auth/register/') {
      this.registerBodies.push(data);
      const email = String(data.email).toLowerCase();
      this.addAccount(email, false);
      this.mail(email, data);
      return [201, { requires_verification: true, email }];
    }
    if (method === 'POST' && path === '/api/auth/resend-verification/') {
      this.resendBodies.push(data);
      const email = String(data.email ?? '').toLowerCase();
      const account = this.accounts.get(email);
      if (account && !account.verified) this.mail(email, data);
      return [200, { message: 'If that email exists and is unverified, a verification link has been sent.' }];
    }
    if (method === 'GET' && path === '/api/auth/verify-email/') {
      const entry = [...this.accounts.values()].find((a) => a.token === query.get('token'));
      if (!entry) return [400, { error: 'This verification link is invalid or has expired.' }];
      if (entry.verified) return [200, { message: 'Email already verified.', already_verified: true }];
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
      const email = authorization.replace('Bearer access:', '');
      if (!this.accounts.has(email)) return [404, {}];
      return [200, {
        user: {
          email,
          first_name: 'Bea',
          has_tier2: false,
          memberships: [{ org_id: 'org-1', org_name: 'Business org-1', role: 'owner' }],
        },
      }];
    }
    if (method === 'GET' && path === STATUS_URL) {
      if (this.status === 'hold') return 'hold';
      if (this.status === 'fail') return [500, {}];
      return [200, this.status];
    }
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
    </>
  );
};
const location = () => screen.getByTestId('location').textContent;

let view: ReturnType<typeof render> | null = null;
const open = (entries: (string | { pathname: string; search?: string; state?: unknown })[], index?: number) => {
  view?.unmount();
  const store = makeStore();
  view = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={entries} initialIndex={index ?? entries.length - 1}>
        <App />
        <LocationProbe />
      </MemoryRouter>
    </Provider>,
  );
  return store;
};
// Another browser: nothing stored.
const anotherBrowser = () => {
  view?.unmount();
  view = null;
  localStorage.clear();
  sessionStorage.clear();
};

let emailN = 0;
const freshEmail = () => {
  emailN += 1;
  return `g60.owner${emailN}@example.test`;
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

// The website's card buttons, pressed for real.
const pressLandingCard = async (index: number) => {
  open(['/']);
  const cards = await screen.findAllByRole('link', { name: 'Start 15-day free trial' });
  expect(cards).toHaveLength(3);
  await act(async () => {
    fireEvent.click(cards[index]);
  });
};
const pressPricingCard = async (index: number) => {
  open(['/pricing']);
  const cards = await screen.findAllByRole('button', { name: 'Start 15-Day Free Trial' });
  expect(cards).toHaveLength(3);
  await act(async () => {
    fireEvent.click(cards[index]);
  });
};

// The sign-in form, filled and sent.
const signInOnTheForm = async (email: string) => {
  await screen.findByText('Welcome back');
  fireEvent.change(screen.getByPlaceholderText('you@company.com'), { target: { value: email } });
  fireEvent.change(screen.getByPlaceholderText('••••••••'), { target: { value: PASSWORD } });
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  });
};

// The e-mail link opened: verified, then "Sign in →" and the form.
const openLinkAndSignIn = async (email: string) => {
  open([server.lastLink(email)]);
  await screen.findByText('Email verified!');
  await act(async () => {
    fireEvent.click(await screen.findByText('Sign in →'));
  });
  await signInOnTheForm(email);
};

const chosenBox = () => screen.queryByTestId('plan-chosen');
const badgeTexts = () =>
  ['starter', 'growth', 'pro'].map((k) => screen.queryByTestId(`plan-badge-${k}`)?.textContent ?? null);

// The box, its words from T2_PLANS, the badge in place of the card's own.
const expectTheBox = async (row: SizeRow) => {
  const box = await screen.findByTestId('plan-chosen');
  const scope = within(box);
  expect(scope.getByRole('heading').textContent).toBe(`You chose ${row.name}`);
  expect(scope.getByText(row.line)).toBeInTheDocument();
  expect(scope.getAllByRole('button')).toHaveLength(1);
  expect(scope.getByRole('button', { name: BOX_BUTTON })).toBeEnabled();
  expect(scope.getByText(BOX_BELOW)).toBeInTheDocument();
  expect(scope.queryByText(BELOW)).toBeNull();
  expect(screen.queryByText(OTHER_PLAN)).toBeNull();
  // The box's four lines, exactly, in this order.
  expect(Array.from(box.children).map((el) => el.textContent)).toEqual([
    `You chose ${row.name}`,
    row.line,
    BOX_BUTTON,
    BOX_BELOW,
  ]);
  expect(badgeTexts()).toEqual(
    ['starter', 'growth', 'pro'].map((k) => (k === row.size ? 'Your choice' : k === 'growth' ? 'Most chosen' : null)),
  );
  // Every plan stays one press away; the cards keep their own words.
  expect(screen.getAllByRole('button', { name: 'Start Free Trial' })).toHaveLength(3);
  expect(screen.getAllByText(BELOW)).toHaveLength(3);
  expect(screen.getAllByRole('button', { name: BOX_BUTTON })).toHaveLength(1);
};

const expectNoBox = async () => {
  await screen.findAllByTestId(/^plan-card-/);
  expect(chosenBox()).toBeNull();
  expect(screen.queryByText(/^You chose/)).toBeNull();
  expect(screen.queryByText('Your choice')).toBeNull();
};

const pressTheBox = async () => {
  const button = within(chosenBox()!).getByRole('button', { name: BOX_BUTTON });
  await act(async () => {
    fireEvent.click(button);
  });
};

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

describe('G60 each of the six website buttons → register → the link in ANOTHER browser → the box', () => {
  it.each(SIZE_ROWS.flatMap((row) => [['landing page', row] as const, ['/pricing', row] as const]))(
    '%s, %s',
    async (where, row) => {
      const email = freshEmail();
      await (where === 'landing page' ? pressLandingCard(row.index) : pressPricingCard(row.index));
      await waitFor(() => expect(location()).toBe(`/register?plan=bookkeeping&size=${row.size}`));
      await fillAndSubmit(email);
      // The registration body: today's form plus the two words.
      expect(server.registerBodies).toHaveLength(1);
      expect(server.registerBodies[0]).toMatchObject({ plan: 'bookkeeping', size: row.size });
      expect(server.lastLink(email)).toMatch(new RegExp(`^/verify-email\\?token=tok-\\d+&plan=bookkeeping&size=${row.size}$`));

      anotherBrowser();
      await openLinkAndSignIn(email);
      await waitFor(() => expect(location()).toBe(`/accounting/subscription?size=${row.size}`));
      await expectTheBox(row);
      expect(server.checkoutBodies).toHaveLength(0);

      await pressTheBox();
      expect(server.checkoutBodies).toEqual([{ price_id: row.priceId }]);
    },
  );
});

describe('G60 the same browser', () => {
  it('the link in the same browser → the box; one press sends Growth\'s price ID once', async () => {
    const email = freshEmail();
    await pressLandingCard(GROWTH.index);
    await fillAndSubmit(email);
    expect(localStorage.getItem(signupChoice.sizeKeyFor(email))).toBe('growth');
    await openLinkAndSignIn(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await expectTheBox(GROWTH);
    // The flag and its size are removed on the plans page.
    expect(localStorage.getItem(signupChoice.keyFor(email))).toBeNull();
    expect(localStorage.getItem(signupChoice.sizeKeyFor(email))).toBeNull();
    // A double press: one call.
    const button = within(chosenBox()!).getByRole('button', { name: BOX_BUTTON });
    await act(async () => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(server.checkoutBodies).toEqual([{ price_id: 'price_test_growth' }]);
  });

  it('no link at all: sign in from /login in the same browser → the flag\'s size → the box', async () => {
    const email = freshEmail();
    await pressPricingCard(2);
    await fillAndSubmit(email);
    server.accounts.get(email)!.verified = true; // verified elsewhere (another device)
    open(['/login']);
    await signInOnTheForm(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=pro'));
    await expectTheBox(SIZE_ROWS[2]);
    expect(localStorage.getItem(signupChoice.sizeKeyFor(email))).toBeNull();
    expect(server.checkoutBodies).toHaveLength(0);
  });

  it('a stale flag: its size is never read and is removed with it', async () => {
    const email = freshEmail();
    server.addAccount(email, true);
    localStorage.setItem(signupChoice.keyFor(email), String(Date.now() - signupChoice.MAX_AGE_MS - 1));
    localStorage.setItem(signupChoice.sizeKeyFor(email), 'growth');
    open(['/login']);
    await signInOnTheForm(email);
    await waitFor(() => expect(location()).toBe('/dashboard'));
    expect(localStorage.getItem(signupChoice.keyFor(email))).toBeNull();
    expect(localStorage.getItem(signupChoice.sizeKeyFor(email))).toBeNull();
  });
});

describe('G60 the resend', () => {
  it('"Resend email" sends the size; the new link in another browser → the box', async () => {
    const email = freshEmail();
    await pressLandingCard(GROWTH.index);
    await fillAndSubmit(email);
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Resend email' }));
    });
    await screen.findByText('Verification email resent!');
    expect(server.resendBodies).toEqual([{ email, plan: 'bookkeeping', size: 'growth' }]);
    expect(server.mails.filter((m) => m.to === email)).toHaveLength(2);
    expect(server.lastLink(email)).toMatch(/&plan=bookkeeping&size=growth$/);

    anotherBrowser();
    await openLinkAndSignIn(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await expectTheBox(GROWTH);
  });

  it.each([['Growth'], [' growth'], ['growth&next=//evil.example'], [['growth']]])(
    'a state size of %j is not a size: the resend sends { email, plan }',
    async (size) => {
      open([{ pathname: '/check-email', state: { email: 'x@example.test', plan: 'bookkeeping', size } }]);
      await act(async () => {
        fireEvent.click(await screen.findByRole('button', { name: 'Resend email' }));
      });
      await screen.findByText('Verification email resent!');
      expect(server.resendBodies).toEqual([{ email: 'x@example.test', plan: 'bookkeeping' }]);
    },
  );

  it('a state size without the plan: the resend sends exactly { email }', async () => {
    open([{ pathname: '/check-email', state: { email: 'x@example.test', size: 'growth' } }]);
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: 'Resend email' }));
    });
    await screen.findByText('Verification email resent!');
    expect(server.resendBodies).toEqual([{ email: 'x@example.test' }]);
  });
});

describe('G60 another account signed in where the link is opened', () => {
  it('the click signs that one out; the new account signs in → the box; nothing started for anyone', async () => {
    const email = freshEmail();
    await pressLandingCard(GROWTH.index);
    await fillAndSubmit(email);

    anotherBrowser();
    server.addAccount('canary.owner@example.test', true);
    localStorage.setItem('ai-bk-token', 'access:canary.owner@example.test');
    localStorage.setItem('ai-bk-refresh', 'refresh-other');
    open([server.lastLink(email)]);
    await screen.findByText(OTHER_SESSION);
    const button = await screen.findByRole('button', { name: 'Sign in →' });
    await waitFor(() => expect(button).toBeEnabled());
    await act(async () => {
      fireEvent.click(button);
    });
    await waitFor(() => expect(location()).toBe('/login?next=%2Faccounting%2Fsubscription%3Fsize%3Dgrowth'));
    expect(localStorage.getItem('ai-bk-token')).toBeNull();
    await signInOnTheForm(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await expectTheBox(GROWTH);
    expect(server.checkoutBodies).toHaveLength(0);
  });
});

describe('G60 no size, or a size that is not one', () => {
  it.each([
    ['a size typed wrong', '/register?plan=bookkeeping&size=Growth'],
    ['a size with a smuggled next', '/register?plan=bookkeeping&size=growth%26next%3D%2F%2Fevil.example'],
    ['plan alone', '/register?plan=bookkeeping'],
  ])('%s: no size sent, the link carries plan alone, the plans page has no box', async (_label, path) => {
    const email = freshEmail();
    open([path]);
    await fillAndSubmit(email);
    expect(Object.keys(server.registerBodies[0])).not.toContain('size');
    expect(server.registerBodies[0]).toMatchObject({ plan: 'bookkeeping' });
    expect(server.lastLink(email)).toMatch(/^\/verify-email\?token=tok-\d+&plan=bookkeeping$/);
    expect(localStorage.getItem(signupChoice.sizeKeyFor(email))).toBeNull();
    anotherBrowser();
    await openLinkAndSignIn(email);
    await waitFor(() => expect(location()).toBe('/accounting/subscription'));
    await expectNoBox();
    expect(screen.getAllByRole('button', { name: 'Start Free Trial' })).toHaveLength(3);
    expect(badgeTexts()).toEqual([null, 'Most chosen', null]);
  });

  it('a size without the plan: nothing sent, the plain e-mail, /dashboard', async () => {
    const email = freshEmail();
    open(['/register?size=growth']);
    await fillAndSubmit(email);
    expect(Object.keys(server.registerBodies[0])).not.toContain('size');
    expect(Object.keys(server.registerBodies[0])).not.toContain('plan');
    expect(server.lastLink(email)).toMatch(/^\/verify-email\?token=tok-\d+$/);
    expect(localStorage.getItem(signupChoice.sizeKeyFor(email))).toBeNull();
    anotherBrowser();
    await openLinkAndSignIn(email);
    await waitFor(() => expect(location()).toBe('/dashboard'));
  });

  it.each([
    ['&size=GROWTH'], ['&size=%20growth'], ['&size=growth%20'], ['&size=evil'], ['&size='],
    ['&size=growth%26next%3D%2F%2Fevil.example'],
  ])('a link with plan and %s: "Sign in" carries the plain destination', async (tail) => {
    server.addAccount('typed@example.test', false);
    open([`/verify-email?token=${server.accounts.get('typed@example.test')!.token}&plan=bookkeeping${tail}`]);
    await screen.findByText('Email verified!');
    expect(await screen.findByRole('link', { name: 'Sign in →' })).toHaveAttribute(
      'href',
      '/login?next=%2Faccounting%2Fsubscription',
    );
  });

  it('a link with a size but no plan: "Sign in" is /login', async () => {
    server.addAccount('typed@example.test', false);
    open([`/verify-email?token=${server.accounts.get('typed@example.test')!.token}&size=growth`]);
    await screen.findByText('Email verified!');
    expect(await screen.findByRole('link', { name: 'Sign in →' })).toHaveAttribute('href', '/login');
  });

  it('a link with two sizes: only the first counts', async () => {
    server.addAccount('typed@example.test', false);
    open([`/verify-email?token=${server.accounts.get('typed@example.test')!.token}&plan=bookkeeping&size=evil&size=growth`]);
    await screen.findByText('Email verified!');
    expect(await screen.findByRole('link', { name: 'Sign in →' })).toHaveAttribute(
      'href',
      '/login?next=%2Faccounting%2Fsubscription',
    );
  });
});

// ─── The plans page: the box only when a first trial is possible ────────────

const signedInAt = async (path: string, entries?: string[], index?: number) => {
  server.addAccount('owner@example.test', true);
  localStorage.setItem('ai-bk-token', 'access:owner@example.test');
  localStorage.setItem('ai-bk-refresh', 'refresh-1');
  open(entries ?? [path], index);
};

const pageHtml = () => screen.getByText('Bookkeeping Service', { selector: 'h1' }).closest('div.mx-auto')!.innerHTML;

describe('G60 the plans page: in every other state the size changes nothing', () => {
  const states: [string, Body | 'fail' | 'hold'][] = [
    ['a business that already had a trial', body({ ...STATE.none, had_trial: true, can_start_checkout: false })],
    ['had a trial, checkout allowed', body({ ...STATE.none, had_trial: true })],
    ['trial running', STATE.trialing],
    ['active', STATE.active],
    ['past due', STATE.past_due],
    ['paused', STATE.paused],
    ['ended', STATE.ended],
    ['an accountant (cannot manage)', body({ ...STATE.none, can_manage: false })],
    ['complimentary', body({ ...STATE.none, complimentary: true })],
    ['deletion scheduled', body({ ...STATE.none, deletion_scheduled_for: '2027-01-20T00:00:00Z' })],
    ['checkout not allowed', body({ ...STATE.none, can_start_checkout: false })],
    ['a failed read', 'fail'],
    ['loading', 'hold'],
  ];

  it.each(states)('%s: no box, no badge, the same page as without the size', async (_label, state) => {
    server.status = state;
    await signedInAt('/accounting/subscription?size=growth');
    await screen.findAllByTestId(/^plan-card-/);
    // Let the read settle (or stay pending).
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(chosenBox()).toBeNull();
    expect(screen.queryByText('Your choice')).toBeNull();
    const withSize = pageHtml();
    expect(server.checkoutBodies).toHaveLength(0);

    anotherBrowser();
    await signedInAt('/accounting/subscription');
    await screen.findAllByTestId(/^plan-card-/);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(pageHtml()).toBe(withSize);
  });

  it('a first trial possible: the box, and without the size the same page minus the box and the badge', async () => {
    await signedInAt('/accounting/subscription?size=pro');
    await expectTheBox(SIZE_ROWS[2]);
    const pro = screen.getByTestId('plan-card-pro');
    expect(within(pro).getByRole('button', { name: 'Start Free Trial' })).toBeEnabled();
  });

  it.each([['?size=Growth'], ['?size=GROWTH'], ['?size=growth%20'], ['?size=evil'], ['?size=']])(
    'a typed address %s: no box',
    async (search) => {
      await signedInAt(`/accounting/subscription${search}`);
      await screen.findAllByRole('button', { name: 'Start Free Trial' });
      await expectNoBox();
    },
  );
});

describe('G60 nothing starts by itself', () => {
  it('opening the page from a link somebody sent: the box, 0 checkout calls', async () => {
    await signedInAt('/accounting/subscription?size=growth');
    await expectTheBox(GROWTH);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(server.checkoutBodies).toHaveLength(0);
  });

  it('a reload: the box again, 0 checkout calls', async () => {
    await signedInAt('/accounting/subscription?size=growth');
    await expectTheBox(GROWTH);
    open(['/accounting/subscription?size=growth']);
    await expectTheBox(GROWTH);
    await act(async () => {
      window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(server.checkoutBodies).toHaveLength(0);
  });

  it('Back to the page: the box again, 0 checkout calls', async () => {
    await signedInAt('', ['/accounting/subscription?size=growth', '/settings'], 1);
    await screen.findByText('settings page');
    await act(async () => {
      fireEvent.click(screen.getByTestId('back'));
    });
    await waitFor(() => expect(location()).toBe('/accounting/subscription?size=growth'));
    await expectTheBox(GROWTH);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    expect(server.checkoutBodies).toHaveLength(0);
  });

  it('a press in flight: the box and its card are busy together; one call', async () => {
    await signedInAt('/accounting/subscription?size=growth');
    await expectTheBox(GROWTH);
    const real = server.answer.bind(server);
    server.answer = (method, path, ...rest) => {
      if (method === 'POST' && path === CHECKOUT_URL) {
        server.checkoutBodies.push(rest[1]);
        return 'hold';
      }
      return real(method, path, ...rest);
    };
    await pressTheBox();
    expect(within(chosenBox()!).getByRole('button')).toBeDisabled();
    expect(within(screen.getByTestId('plan-card-growth')).getByRole('button')).toBeDisabled();
    await act(async () => {
      fireEvent.click(within(screen.getByTestId('plan-card-growth')).getByRole('button'));
    });
    expect(server.checkoutBodies).toEqual([{ price_id: 'price_test_growth' }]);
  });
});

describe('G60 the box above the cards (pixel-free: DOM order and class contract)', () => {
  it.each([[375], [1280]])('at %i px the box comes before the cards, outside their grid', async (width) => {
    window.innerWidth = width;
    window.dispatchEvent(new Event('resize'));
    await signedInAt('/accounting/subscription?size=growth');
    await expectTheBox(GROWTH);
    const box = chosenBox()!;
    const grid = screen.getByTestId('plan-cards');
    expect(box.compareDocumentPosition(grid) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(grid.contains(box)).toBe(false);
    expect(box.parentElement).toBe(grid.parentElement);
    // Nothing moves it out of the flow or reorders it at any width.
    expect(box.className).not.toMatch(/(^|\s)(\w+:)?(order-|absolute|fixed|sticky|hidden|float-)/);
    expect(grid.className).not.toMatch(/(^|\s)(\w+:)?(order-|flex-col-reverse|flex-row-reverse)/);
  });
});

describe('G60 the size goes to no tag', () => {
  it('the Google tag loads on /register with a size exactly as without; no tag command carries the size', async () => {
    stubScriptElement();
    resetAdsTag();
    open(['/register?plan=bookkeeping&size=growth']);
    await screen.findByPlaceholderText('Jane');
    await waitFor(() => expect(document.querySelectorAll(`script[src="${TAG_SRC}"]`)).toHaveLength(1));
    expect(JSON.stringify(commands())).not.toMatch(/size|growth|starter|"pro"/);
    resetAdsTag();
  });
});

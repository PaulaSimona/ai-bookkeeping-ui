// S98 G65 (AM-484 (2)): after the sign-up with a plan, the plans page opens
// Stripe's page by itself, once, through the box's own start. DENY first:
// nothing opens from the browser's flag or the address alone, nor on a second
// visit, a reload, Back, a second tab, storage that throws or is full, a
// hidden page, the return from the portal, a link pressed in the second
// before, a business switched in that second; nothing for an accountant,
// staff, a deletion, complimentary, an earlier trial, a live plan. A start
// that fails leaves the page as after a press that fails, and nothing opens
// again by itself. Invented fixtures only.
import { StrictMode, type ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { makeStore } from '@/store/store';
import { setInProgress, setUser } from '@/store/features/authSlice';
import { OrgProvider, useOrgContext } from '@/context/OrgContext';
import { SubscriptionStatusProvider } from '@/context/SubscriptionStatusProvider';
import { PORTAL_MARKER_KEY } from '@/hooks/useTier2Billing';
import { CHECKOUT_URL, ok, STATE, STATUS_URL } from '@/test/subscriptionFixtures';
import { removeAuth } from '@/utils/auth';
import * as signupChoice from '@/utils/signupChoice';
import { AdvancedPlans, LEAVING_MS, OPENING_WORDS } from './AdvancedPlans';

vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;

const EMAIL = 'owner@example.test';
const MARK = 't2.signupChoiceOpened.owner@example.test';
const LINK = 'Use the Document Organizer instead';
const TERMS = '250 documents a month. $199 CAD/USD per month after your 15-day free trial.';
const NEW_OWNER = { ...STATE.none, can_manage: true, can_start_checkout: true, had_trial: false };
const REDIRECT = { status: 200, data: { url: 'https://checkout.stripe.test/c/pay/cs_test_1' } };

let checkoutAnswer: () => Promise<unknown> = () => Promise.resolve(REDIRECT);
let statusAnswer: () => Promise<unknown> = () => Promise.resolve(ok(NEW_OWNER));
let markAtCall: Array<string | null> = [];
const readMark = (): string | null => {
  try {
    return localStorage.getItem(MARK);
  } catch {
    return null; // storage that throws: the test reads nothing
  }
};

const checkoutCalls = () => post.mock.calls.filter(([u]) => u === CHECKOUT_URL);
const dismissCalls = () => post.mock.calls.filter(([u]) => u === signupChoice.DISMISS_URL);
const box = () => screen.queryByTestId('plan-chosen');
const boxButton = () => within(box()!).getByRole('button', { name: /Start my free trial|Starting…/ });

const Switch = () => {
  const { setActiveOrgId } = useOrgContext();
  return <button type="button" data-testid="to-org-2" onClick={() => setActiveOrgId('org-2')} />;
};

interface Options {
  path?: string;
  serverSize?: string | null; // 'absent': no server choice in the account's data
  role?: string;
  orgs?: string[];
  strict?: boolean;
  extraUser?: Record<string, unknown>;
}

let lastStore: ReturnType<typeof makeStore>;
const tree = ({ path = '/accounting/subscription?size=growth', serverSize = 'growth', role = 'owner', orgs = ['org-1'], strict = false, extraUser = {} }: Options = {}) => {
  const store = makeStore();
  lastStore = store;
  const user: Record<string, unknown> = {
    email: EMAIL,
    first_name: 'Olive',
    has_tier2: false,
    memberships: orgs.map((id) => ({ org_id: id, org_name: `Business ${id}`, role })),
    ...extraUser,
  };
  if (serverSize !== 'absent') user.signup_choice = { plan: 'bookkeeping', size: serverSize };
  store.dispatch(setUser({ user }));
  store.dispatch(setInProgress(false));
  const page: ReactNode = (
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <OrgProvider>
          <SubscriptionStatusProvider>
            <AdvancedPlans />
            <Switch />
          </SubscriptionStatusProvider>
        </OrgProvider>
      </MemoryRouter>
    </Provider>
  );
  return strict ? <StrictMode>{page}</StrictMode> : page;
};

const settle = async () => {
  for (let i = 0; i < 4; i += 1) await act(async () => {});
};

const openPage = async (o: Options = {}) => {
  render(tree(o));
  await settle();
};

let hidden = false;

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  checkoutAnswer = () => Promise.resolve(REDIRECT);
  statusAnswer = () => Promise.resolve(ok(NEW_OWNER));
  markAtCall = [];
  get.mockImplementation((url: string) => (url === STATUS_URL ? statusAnswer() : Promise.resolve({ status: 404, data: {} })));
  post.mockImplementation((url: string) => {
    if (url === CHECKOUT_URL) {
      markAtCall.push(readMark());
      return checkoutAnswer();
    }
    if (url === signupChoice.DISMISS_URL) return new Promise(() => {});
    return Promise.resolve({ status: 404, data: {} });
  });
  localStorage.clear();
  sessionStorage.clear();
  hidden = false;
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => (hidden ? 'hidden' : 'visible'));
  vi.spyOn(console, 'error').mockImplementation(() => {}); // jsdom: "navigation not implemented"
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// ── DENY: only the server's choice opens anything ───────────────────────────
describe('DENY: nothing opens without the server\'s choice for that size', () => {
  it('the browser\'s own flag alone (with ?size=growth): nothing', async () => {
    signupChoice.store(EMAIL, Date.now(), 'growth');
    await openPage({ serverSize: 'absent' });
    expect(box()).not.toBeNull();
    expect(checkoutCalls()).toHaveLength(0);
    expect(localStorage.getItem(MARK)).toBeNull();
  });

  it('?size=growth in the address alone: nothing', async () => {
    await openPage({ serverSize: 'absent' });
    expect(checkoutCalls()).toHaveLength(0);
  });

  it('the server\'s choice has no size (d): nothing, the cards as today', async () => {
    await openPage({ serverSize: null, path: '/accounting/subscription' });
    expect(box()).toBeNull();
    expect(checkoutCalls()).toHaveLength(0);
  });

  it('the server\'s choice without a size, ?size=growth in the address: nothing', async () => {
    await openPage({ serverSize: null });
    expect(checkoutCalls()).toHaveLength(0);
  });

  it('the address names another size than the server\'s: nothing', async () => {
    await openPage({ serverSize: 'growth', path: '/accounting/subscription?size=pro' });
    expect(box()).not.toBeNull();
    expect(checkoutCalls()).toHaveLength(0);
  });

  it('Stripe\'s cancel address (/accounting/subscription, no size): nothing', async () => {
    await openPage({ path: '/accounting/subscription' });
    expect(checkoutCalls()).toHaveLength(0);
  });
});

describe('DENY: once per account and browser, once per page', () => {
  it('a second visit (the mark is there): nothing; the box with its button and the link', async () => {
    localStorage.setItem(MARK, '1767225600000');
    await openPage();
    expect(checkoutCalls()).toHaveLength(0);
    expect(boxButton()).toBeEnabled();
    expect(screen.getByRole('button', { name: LINK })).toBeEnabled();
  });

  it('a reload after it opened: nothing more', async () => {
    await openPage();
    expect(checkoutCalls()).toHaveLength(1);
    cleanup();
    await openPage();
    expect(checkoutCalls()).toHaveLength(1);
    expect(within(box()!).getByText(TERMS)).toBeInTheDocument();
  });

  it('Back from Stripe (the page restored from the cache): live again, nothing opens', async () => {
    await openPage();
    expect(checkoutCalls()).toHaveLength(1);
    await act(async () => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    await settle();
    expect(checkoutCalls()).toHaveLength(1);
    expect(boxButton()).toBeEnabled();
    expect(boxButton().textContent).toBe('Start my free trial');
    expect(within(box()!).getByText(TERMS)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: LINK })).toBeEnabled();
  });

  it('React\'s double effect (StrictMode): one call', async () => {
    await openPage({ strict: true });
    expect(checkoutCalls()).toHaveLength(1);
  });

  it('two tabs at the same moment in one browser: one call between them', async () => {
    render(tree());
    render(tree());
    await settle();
    expect(screen.getAllByTestId('plan-chosen')).toHaveLength(2);
    expect(checkoutCalls()).toHaveLength(1);
  });

});

describe('DENY: no storage, nothing by itself', () => {
  it('storage that throws: nothing opens; the box works by hand', async () => {
    const real = Storage.prototype.getItem;
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
      if (this === window.localStorage) throw new DOMException('denied', 'SecurityError');
      return real.call(this, key);
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage) {
      throw new DOMException('denied', 'SecurityError');
    });
    await openPage();
    expect(checkoutCalls()).toHaveLength(0);
    await act(async () => {
      fireEvent.click(boxButton());
    });
    expect(checkoutCalls()).toHaveLength(1);
  });

  it('storage full (the write throws QuotaExceededError): nothing opens', async () => {
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key.startsWith(signupChoice.OPENED_KEY_PREFIX)) throw new DOMException('full', 'QuotaExceededError');
      return real.call(this, key, value);
    });
    await openPage();
    expect(checkoutCalls()).toHaveLength(0);
    expect(boxButton()).toBeEnabled();
  });

  it('a write that does not read back: nothing opens', async () => {
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key.startsWith(signupChoice.OPENED_KEY_PREFIX)) return undefined;
      return real.call(this, key, value);
    });
    await openPage();
    expect(checkoutCalls()).toHaveLength(0);
  });
});

describe('DENY: the moment', () => {
  it('a page hidden in the background: nothing; shown later: it opens then, once', async () => {
    hidden = true;
    await openPage();
    expect(box()).not.toBeNull();
    expect(checkoutCalls()).toHaveLength(0);
    expect(localStorage.getItem(MARK)).toBeNull();
    hidden = false;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await settle();
    expect(checkoutCalls()).toHaveLength(1);
  });

  it('the person presses the link in the second before it opens: no Stripe', async () => {
    hidden = true;
    await openPage();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: LINK }));
    });
    expect(dismissCalls()).toHaveLength(1);
    hidden = false;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await settle();
    expect(checkoutCalls()).toHaveLength(0);
    expect(localStorage.getItem(MARK)).toBeNull();
  });

  it('a start by hand on this page that failed (page in the background): nothing opens by itself afterwards', async () => {
    checkoutAnswer = () => Promise.resolve({ status: 500, data: {} });
    hidden = true;
    await openPage();
    await act(async () => {
      fireEvent.click(boxButton());
    });
    await settle();
    expect(checkoutCalls()).toHaveLength(1);
    hidden = false;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await settle();
    expect(checkoutCalls()).toHaveLength(1);
    expect(localStorage.getItem(MARK)).toBeNull();
  });

  it('the business switched in that second (page still in the background): nothing', async () => {
    localStorage.setItem('t2.activeOrg.owner@example.test', 'org-1');
    hidden = true;
    await openPage({ orgs: ['org-1', 'org-2'] });
    await act(async () => {
      fireEvent.click(screen.getByTestId('to-org-2'));
    });
    await settle();
    hidden = false;
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await settle();
    expect(box()).not.toBeNull();
    expect(checkoutCalls()).toHaveLength(0);
  });

  it('the business switched while the status was being read: nothing', async () => {
    localStorage.setItem('t2.activeOrg.owner@example.test', 'org-1');
    let n = 0;
    let releaseFirst: (v: unknown) => void = () => {};
    statusAnswer = () => {
      n += 1;
      return n === 1 ? new Promise((r) => { releaseFirst = r; }) : Promise.resolve(ok(NEW_OWNER));
    };
    render(tree({ orgs: ['org-1', 'org-2'] }));
    await settle();
    await act(async () => {
      fireEvent.click(screen.getByTestId('to-org-2'));
    });
    await act(async () => {
      releaseFirst(ok(NEW_OWNER));
    });
    await settle();
    expect(box()).not.toBeNull();
    expect(checkoutCalls()).toHaveLength(0);
  });

  it('the return from the billing portal: nothing', async () => {
    sessionStorage.setItem(PORTAL_MARKER_KEY, JSON.stringify({ at: Date.now(), status: 'none', plan: null, cancel_at_period_end: false }));
    await openPage();
    expect(checkoutCalls()).toHaveLength(0);
  });
});

describe('DENY: the page\'s own rules (nothing opens)', () => {
  const cases: Array<[string, Record<string, unknown>, Options]> = [
    ['an accountant', { ...NEW_OWNER, can_manage: false }, { role: 'accountant' }],
    ['staff', { ...NEW_OWNER, can_manage: false }, { extraUser: { is_staff: true, is_internal_staff: true } }],
    ['a business in deletion', { ...NEW_OWNER, deletion_scheduled_for: '2027-01-10T00:00:00Z' }, {}],
    ['complimentary', { ...NEW_OWNER, complimentary: true }, {}],
    ['an earlier trial', { ...NEW_OWNER, had_trial: true }, {}],
    ['a business that cannot start a checkout', { ...NEW_OWNER, can_start_checkout: false }, {}],
    ['a live plan (trialing)', STATE.trialing, {}],
    ['a live plan (active)', STATE.active, {}],
    ['a stopped plan (paused)', STATE.paused, {}],
    ['an ended plan', STATE.ended, {}],
  ];
  it.each(cases)('%s', async (_name, status, o) => {
    statusAnswer = () => Promise.resolve(ok(status));
    await openPage(o);
    expect(checkoutCalls()).toHaveLength(0);
    expect(localStorage.getItem(MARK)).toBeNull();
  });

  it('the status read failed: nothing', async () => {
    statusAnswer = () => Promise.resolve({ status: 500, data: {} });
    await openPage();
    expect(checkoutCalls()).toHaveLength(0);
  });
});

// ── A start that fails: the page as after a press that fails ────────────────
describe('a start that fails: the page as after a press, and nothing opens again by itself', () => {
  const answers: Array<[string, () => Promise<unknown>]> = [
    ['409', () => Promise.resolve({ status: 409, data: { error: 'Organization already has an active subscription.' } })],
    ['503', () => Promise.resolve({ status: 503, data: {} })],
    ['429', () => Promise.resolve({ status: 429, data: { detail: 'Request was throttled.' } })],
    ['500', () => Promise.resolve({ status: 500, data: {} })],
    ['a dropped connection (the client resolves undefined)', () => Promise.resolve(undefined)],
  ];
  const pageText = () => (screen.getByText('Bookkeeping Service', { selector: 'h1' }).closest('.min-h-full') as HTMLElement).textContent;

  it.each(answers)('%s', async (_name, answer) => {
    checkoutAnswer = answer;
    // By itself.
    await openPage();
    expect(checkoutCalls()).toHaveLength(1);
    const byItself = pageText();
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await act(async () => {
      vi.advanceTimersByTime(LEAVING_MS + 1000);
    });
    await settle();
    expect(checkoutCalls()).toHaveLength(1);
    expect(pageText()).toBe(byItself);
    vi.useRealTimers();
    cleanup();
    // By hand, on a browser that already opened it once.
    post.mockClear();
    await openPage();
    expect(checkoutCalls()).toHaveLength(0);
    await act(async () => {
      fireEvent.click(boxButton());
    });
    await settle();
    expect(checkoutCalls()).toHaveLength(1);
    expect(pageText()).toBe(byItself);
  });
});

// ── What it does ────────────────────────────────────────────────────────────
describe('what it does', () => {
  it('one call, with the chosen plan\'s price, through the box\'s start; the mark written before the call, a plain time', async () => {
    const t0 = Date.now();
    await openPage();
    expect(checkoutCalls()).toEqual([[CHECKOUT_URL, { price_id: 'price_test_growth' }]]);
    expect(markAtCall).toHaveLength(1);
    expect(markAtCall[0]).not.toBeNull();
    const at = Number(markAtCall[0]);
    expect(String(at)).toBe(markAtCall[0]);
    expect(at).toBeGreaterThanOrEqual(t0);
    expect(at).toBeLessThanOrEqual(Date.now());
    expect(Object.keys(localStorage).filter((k) => k.startsWith('t2.signupChoiceOpened.'))).toEqual([MARK]);
  });

  it('the words while it opens, announced; the box as after a press; every other start off; the link off', async () => {
    await openPage();
    const b = box()!;
    const line = within(b).getByText(OPENING_WORDS);
    expect(line.textContent).toBe('Taking you to the secure page to start your free trial…');
    expect(line.closest('[role="status"]')).not.toBeNull();
    expect(within(b).queryByText(TERMS)).not.toBeInTheDocument();
    expect(boxButton().textContent).toBe('Starting…');
    expect(boxButton()).toBeDisabled();
    const starts = screen.getAllByRole('button', { name: 'Start Free Trial' });
    expect(starts).toHaveLength(3);
    starts.forEach((s) => expect(s).toBeDisabled());
    expect(screen.getByRole('button', { name: LINK })).toBeDisabled();
  });

  it('after LEAVING_MS, as today: the terms line again, the box live, still one call', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await openPage();
    await act(async () => {
      vi.advanceTimersByTime(LEAVING_MS + 10);
    });
    await settle();
    expect(within(box()!).getByText(TERMS)).toBeInTheDocument();
    expect(within(box()!).queryByText(OPENING_WORDS)).not.toBeInTheDocument();
    expect(boxButton()).toBeEnabled();
    expect(checkoutCalls()).toHaveLength(1);
  });

  it('the terms line sits in the same live region when nothing opens (no change in what is shown)', async () => {
    localStorage.setItem(MARK, '1');
    await openPage();
    const line = within(box()!).getByText(TERMS);
    expect(line.tagName).toBe('P');
    expect(line.className).toBe('mt-1 text-sm text-gray-600');
    expect(line.parentElement!.getAttribute('role')).toBe('status');
  });

  it('the mark is cleared by nothing: not by the dismissal, nor by signing out', async () => {
    await openPage();
    const mark = localStorage.getItem(MARK);
    expect(mark).not.toBeNull();
    await act(async () => {
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    });
    await settle();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: LINK }));
    });
    signupChoice.remove(EMAIL);
    removeAuth();
    expect(localStorage.getItem(MARK)).toBe(mark);
  });
});

// ── The mark itself ─────────────────────────────────────────────────────────
describe('signupChoice.markOpened', () => {
  it('writes a plain time under its own key, once; the key is the account, lower-cased', () => {
    expect(signupChoice.openedKeyFor('Owner@Example.TEST')).toBe(MARK);
    expect(signupChoice.markOpened('Owner@Example.TEST', 1767225600000)).toBe(true);
    expect(localStorage.getItem(MARK)).toBe('1767225600000');
    expect(signupChoice.markOpened(EMAIL, 1767225699999)).toBe(false);
    expect(localStorage.getItem(MARK)).toBe('1767225600000');
  });
  it('no account: false, nothing written', () => {
    expect(signupChoice.markOpened(null, 1)).toBe(false);
    expect(localStorage.length).toBe(0);
  });
  it('its own prefix, beside the existing keys; the existing keys are not touched', () => {
    signupChoice.store(EMAIL, 5, 'growth');
    const before = Object.fromEntries(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]));
    signupChoice.markOpened(EMAIL, 6);
    for (const [k, v] of Object.entries(before)) expect(localStorage.getItem(k)).toBe(v);
    expect(signupChoice.OPENED_KEY_PREFIX).toBe('t2.signupChoiceOpened.');
    expect(Object.keys(before).some((k) => k.startsWith(signupChoice.OPENED_KEY_PREFIX))).toBe(false);
  });
});

// ── AM-490 D: the follow-ups of the G65 review ──────────────────────────────
// A redirect is counted where it lands: the test's Stripe address is this
// page's own address with a hash, which jsdom really navigates to (it does
// not navigate to other documents), so the code's location.href assignment is
// seen as location.hash.
const STRIPE_HASH = '#stripe-checkout-test';
const HASH_REDIRECT = () => ({ status: 200, data: { url: `${window.location.href.split('#')[0]}${STRIPE_HASH}` } });
const navigations = () => (window.location.hash === STRIPE_HASH ? 1 : 0);
const holdCheckout = () => {
  window.history.replaceState(null, '', window.location.pathname);
  let release: (v: unknown) => void = () => {};
  checkoutAnswer = () => new Promise((r) => { release = r; });
  return (v: unknown) => release(v);
};
const pressByHand = async () => {
  await act(async () => {
    fireEvent.click(boxButton());
  });
};

describe('AM-490 D1 (F-1): nobody is taken to Stripe after leaving the page, signing out or switching the business', () => {
  it('control: still there, the opening\'s answer arrives: Stripe opens as today (one navigation)', async () => {
    const answer = holdCheckout();
    await openPage();
    expect(checkoutCalls()).toHaveLength(1);
    await act(async () => answer(HASH_REDIRECT()));
    await settle();
    expect(navigations()).toBe(1);
  });

  it('control: still there under React\'s double effect: one call, one navigation', async () => {
    const answer = holdCheckout();
    await openPage({ strict: true });
    expect(checkoutCalls()).toHaveLength(1);
    await act(async () => answer(HASH_REDIRECT()));
    await settle();
    expect(navigations()).toBe(1);
  });

  it('control: still there, a press by hand: Stripe opens as today', async () => {
    localStorage.setItem(MARK, '1');
    const answer = holdCheckout();
    await openPage();
    await pressByHand();
    expect(checkoutCalls()).toHaveLength(1);
    await act(async () => answer(HASH_REDIRECT()));
    await settle();
    expect(navigations()).toBe(1);
  });

  it('the page left while the opening is out: no navigation', async () => {
    const answer = holdCheckout();
    await openPage();
    expect(checkoutCalls()).toHaveLength(1);
    cleanup();
    await act(async () => answer(HASH_REDIRECT()));
    await settle();
    expect(navigations()).toBe(0);
  });

  it('the page left while a press by hand is out: no navigation', async () => {
    localStorage.setItem(MARK, '1');
    const answer = holdCheckout();
    await openPage();
    await pressByHand();
    cleanup();
    await act(async () => answer(HASH_REDIRECT()));
    await settle();
    expect(navigations()).toBe(0);
  });

  it('the business switched while the opening is out: no navigation, no notice, the start released', async () => {
    localStorage.setItem('t2.activeOrg.owner@example.test', 'org-1');
    const answer = holdCheckout();
    await openPage({ orgs: ['org-1', 'org-2'] });
    expect(checkoutCalls()).toHaveLength(1);
    await act(async () => {
      fireEvent.click(screen.getByTestId('to-org-2'));
    });
    await settle();
    await act(async () => answer(HASH_REDIRECT()));
    await settle();
    expect(navigations()).toBe(0);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(boxButton()).toBeEnabled();
    expect(checkoutCalls()).toHaveLength(1);
  });

  it('the account changed on this page while the opening is out (signed out elsewhere): no navigation', async () => {
    const answer = holdCheckout();
    await openPage();
    expect(checkoutCalls()).toHaveLength(1);
    await act(async () => {
      lastStore.dispatch(setUser({ user: { email: 'someone.else@example.test', first_name: 'Sam', has_tier2: false,
        memberships: [{ org_id: 'org-1', org_name: 'Business org-1', role: 'owner' }] } }));
    });
    await settle();
    await act(async () => answer(HASH_REDIRECT()));
    await settle();
    expect(navigations()).toBe(0);
  });

  it('the business switched while a press by hand is out: no navigation', async () => {
    localStorage.setItem('t2.activeOrg.owner@example.test', 'org-1');
    localStorage.setItem(MARK, '1');
    const answer = holdCheckout();
    await openPage({ orgs: ['org-1', 'org-2'] });
    await pressByHand();
    await act(async () => {
      fireEvent.click(screen.getByTestId('to-org-2'));
    });
    await settle();
    await act(async () => answer(HASH_REDIRECT()));
    await settle();
    expect(navigations()).toBe(0);
  });
});

describe('AM-490 D2 (F-3): without a size in the address the box stands from the server\'s choice; the opening needs ?size=', () => {
  it('server choice Growth, no size, empty storage: the box "You chose Growth" with its button and the link, 0 calls', async () => {
    await openPage({ path: '/accounting/subscription' });
    const b = box()!;
    expect(b).not.toBeNull();
    expect(within(b).getByRole('heading').textContent).toBe('You chose Growth');
    expect(within(b).getByText(TERMS)).toBeInTheDocument();
    expect(within(b).getByRole('button', { name: 'Start my free trial' })).toBeEnabled();
    expect(within(b).getByRole('button', { name: LINK })).toBeEnabled();
    expect(screen.getAllByRole('button', { name: LINK })).toHaveLength(1);
    expect(checkoutCalls()).toHaveLength(0);
    expect(localStorage.getItem(MARK)).toBeNull();
  });

  it('Stripe\'s own arrow after the opening (/accounting/subscription): the box, live, still one call', async () => {
    await openPage();
    expect(checkoutCalls()).toHaveLength(1);
    cleanup();
    await openPage({ path: '/accounting/subscription' });
    expect(within(box()!).getByRole('heading').textContent).toBe('You chose Growth');
    expect(boxButton()).toBeEnabled();
    expect(checkoutCalls()).toHaveLength(1);
  });

  it('a size in the address wins over the server\'s: ?size=pro shows Pro, nothing opens', async () => {
    await openPage({ path: '/accounting/subscription?size=pro' });
    expect(within(box()!).getByRole('heading').textContent).toBe('You chose Pro');
    expect(checkoutCalls()).toHaveLength(0);
  });

  it('the server\'s choice without a size, no size in the address: the cards, no box', async () => {
    await openPage({ path: '/accounting/subscription', serverSize: null });
    expect(box()).toBeNull();
    expect(checkoutCalls()).toHaveLength(0);
  });

  it('no server choice, no size: the cards, no box', async () => {
    await openPage({ path: '/accounting/subscription', serverSize: 'absent' });
    expect(box()).toBeNull();
  });

  it('the box from the server\'s choice, pressed by hand: one call with Growth\'s price, the terms line', async () => {
    const answer = holdCheckout();
    await openPage({ path: '/accounting/subscription' });
    await pressByHand();
    expect(checkoutCalls()).toEqual([[CHECKOUT_URL, { price_id: 'price_test_growth' }]]);
    expect(within(box()!).getByRole('status').textContent).toBe(TERMS);
    await act(async () => answer(HASH_REDIRECT()));
    await settle();
    expect(navigations()).toBe(1);
  });
});

describe('AM-490 D3 (F-5): a press by hand keeps the terms line, never the opening words', () => {
  it('a press by hand on a marked page: "Starting…", the terms line', async () => {
    localStorage.setItem(MARK, '1');
    holdCheckout();
    await openPage();
    await pressByHand();
    expect(checkoutCalls()).toHaveLength(1);
    expect(boxButton().textContent).toBe('Starting…');
    expect(within(box()!).getByRole('status').textContent).toBe(TERMS);
    expect(screen.queryByText(OPENING_WORDS)).toBeNull();
  });

  it('a press by hand after a failed opening: "Starting…", the terms line', async () => {
    checkoutAnswer = () => Promise.resolve({ status: 500, data: {} });
    await openPage();
    expect(checkoutCalls()).toHaveLength(1);
    expect(boxButton()).toBeEnabled();
    holdCheckout();
    await pressByHand();
    expect(checkoutCalls()).toHaveLength(2);
    expect(boxButton().textContent).toBe('Starting…');
    expect(within(box()!).getByRole('status').textContent).toBe(TERMS);
    expect(screen.queryByText(OPENING_WORDS)).toBeNull();
  });
});

describe('AM-490 D4 (from F-2): the error notice is an alert', () => {
  it('a failed start: the error notice has role="alert", with the message', async () => {
    checkoutAnswer = () => Promise.resolve({ status: 500, data: {} });
    await openPage();
    const alert = screen.queryByRole('alert');
    expect(alert).not.toBeNull();
    expect(alert!.textContent).toBe('Could not start checkout. Please try again.');
    expect(alert!.className).toContain('text-red-700');
  });

  it('the information notice (503, billing not configured) is not an alert', async () => {
    checkoutAnswer = () => Promise.resolve({ status: 503, data: {} });
    await openPage();
    expect(screen.getByText('Billing is not configured yet — please contact support.')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

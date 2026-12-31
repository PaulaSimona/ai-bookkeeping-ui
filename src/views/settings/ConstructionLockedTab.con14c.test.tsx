// CON-14c (AM-507 C 1): the locked Construction tab. While construction is
// for sale, the OWNER of a business with the Bookkeeping Service whose
// construction settings answer says available: false sees "Construction"
// (right after Projects) with the Construction card: "Book a call" and
// "Request setup", no switch, no setup, no second construction call.
// available: true, the accountant, the reviewer, a Tier 1 user and a read that
// failed: as today. Not for sale: everything as today. DENY first. Every
// render says the sale's state (forSale), never the constant.
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { setInProgress } from '@/store/features/authSlice';
import { makeTestStore, renderSetup, wireApi, type ApiMock, type Wired } from '@/test/constructionHarness';
import { emptyOrg, seedCrew, seedPerson, seedPersonRate, type StubOrg } from '@/test/constructionStub';
import { STATE, STATUS_URL } from '@/test/subscriptionFixtures';
import { SUPPORT_URL } from '@/pages/accounting/ConstructionCard';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), put: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

const SETTINGS_READ = 'GET /settings/';
const TIER2_TABS = ['Business profile', 'Tax profile', 'Bank & integrations', 'Chart of accounts', 'Projects', 'Subscription', 'Security', 'Team & access'];
const OWNER_TABS = ['Business profile', 'Tax profile', 'Bank & integrations', 'Chart of accounts', 'Projects', 'Construction', 'Subscription', 'Security', 'Team & access'];
const TIER1_TABS = ['Business profile', 'Bank & integrations', 'Subscription', 'Security'];
const BOOK = 'Book a call (opens in a new window)';
// CON-14d (AM-527 D): the card's new price.
const PRICE = '$1,500 CAD/USD set-up, then $399 CAD/USD per month, plus applicable taxes';

let w: Wired;
let org: StubOrg;
let mock: ApiMock & { put: ReturnType<typeof vi.fn> };
// The subscription status answer (the locked tab's card reads it).
let statusAnswer: unknown;
const statusReads = () => mock.get.mock.calls.filter(([u]) => u === STATUS_URL).length;
const supportPosts = () => mock.post.mock.calls.filter(([u]) => u === SUPPORT_URL);

beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  mock = api as unknown as ApiMock & { put: ReturnType<typeof vi.fn> };
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireApi(mock, () => h.org.activeOrgId);
  org = emptyOrg();
  w.stub.orgs['org-1'] = org;
  const dana = seedPerson(org, { full_name: 'Dana Ruiz', phone: '+16045550101', email: 'dana@example.com' });
  seedPersonRate(org, dana.id, '68.37');
  seedCrew(org, 'Paving', [[dana, 'foreman']]);
  statusAnswer = { status: 200, data: STATE.active };
  const construction = mock.get.getMockImplementation()!;
  mock.get.mockImplementation((url: string, config?: unknown) =>
    url === STATUS_URL
      ? typeof statusAnswer === 'function'
        ? (statusAnswer as () => unknown)()
        : Promise.resolve(statusAnswer)
      : construction(url, config),
  );
  const constructionPost = mock.post.getMockImplementation()!;
  mock.post.mockImplementation((url: string, body?: Record<string, unknown>) =>
    url === SUPPORT_URL ? Promise.resolve({ status: 201, data: { ticket_number: `AIB-20270103-000${supportPosts().length}` } }) : constructionPost(url, body),
  );
});
afterEach(() => vi.restoreAllMocks());

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
const tabBar = () => screen.getByRole('navigation');
const tabs = () => within(tabBar()).getAllByRole('button').map((b) => b.textContent);
const tab = (name: string) => within(tabBar()).getByRole('button', { name });
const isActive = (name: string) => tab(name).className.includes('border-[var(--color-primary)]');
const card = () => document.querySelector('[data-testid="plan-construction"]');
const bookCall = () => screen.queryByRole('link', { name: BOOK });
const requestSetup = () => screen.queryByRole('button', { name: 'Request setup' });
const theSwitch = () => screen.queryByLabelText('Turn construction on');
// The page's words, without the router's address probe (it holds ?tab=construction).
const pageText = () => (document.body.textContent ?? '').replace(screen.getByTestId('location').textContent ?? '', '');

const open = async (o: { forSale: boolean; role?: string; tier2?: boolean; path?: string }) => {
  const role = o.role ?? 'owner';
  const store = makeTestStore(o.tier2 ?? true, role);
  store.dispatch(setInProgress(false));
  const view = renderSetup({ path: o.path ?? '/settings', store, forSale: o.forSale, withStatus: true });
  await settle();
  return view;
};
const unavailable = () => {
  org.settings = { ...org.settings!, available: false };
};

describe('DENY: not for sale, everything as today', () => {
  it('an owner whose business is not available: the eight tabs, one construction call, no card, no link, even by ?tab=construction', async () => {
    unavailable();
    await open({ forSale: false, path: '/settings?tab=construction' });
    await waitFor(() => expect(w.sent()).toEqual([SETTINGS_READ]));
    await settle();
    expect(tabs()).toEqual(TIER2_TABS);
    expect(isActive('Business profile')).toBe(true);
    expect(card()).toBeNull();
    expect(bookCall()).toBeNull();
    expect(pageText()).not.toContain(PRICE);
    expect(statusReads()).toBe(0);
  });

  it('an owner whose answer has no "available" key: no tab, no card', async () => {
    org.sendsAvailable = false;
    await open({ forSale: false });
    await settle();
    expect(tabs()).toEqual(TIER2_TABS);
    expect(card()).toBeNull();
  });

  it('an owner whose business is available: the tab with its switch, no card', async () => {
    await open({ forSale: false, path: '/settings?tab=construction' });
    expect(await screen.findByLabelText('Turn construction on')).toBeInTheDocument();
    expect(tabs()).toEqual(OWNER_TABS);
    expect(card()).toBeNull();
  });
});

describe('DENY: for sale, who never sees the locked tab', () => {
  for (const role of ['accountant', 'reviewer']) {
    it(`an ${role} of a business that is not available: the eight tabs, no construction call, no card`, async () => {
      unavailable();
      h.org.activeRole = role;
      org.role = role;
      await open({ forSale: true, role, path: '/settings?tab=construction' });
      expect(tabs()).toEqual(TIER2_TABS);
      expect(w.sent()).toEqual([]);
      expect(card()).toBeNull();
      expect(bookCall()).toBeNull();
      expect(statusReads()).toBe(0);
    });
  }

  it('a Tier 1 user: the four tabs, no construction call, no word of construction, even by ?tab=construction', async () => {
    h.org.activeOrgId = null;
    h.org.activeRole = null;
    org.tier2 = false;
    await open({ forSale: true, tier2: false, path: '/settings?tab=construction' });
    expect(tabs()).toEqual(TIER1_TABS);
    expect(w.sent()).toEqual([]);
    expect(pageText()).not.toMatch(/onstruction/);
    expect(bookCall()).toBeNull();
  });

  it('an owner whose read failed: no tab in the bar, no card (as today)', async () => {
    w.answerNext('GET', (u) => u.endsWith('/settings/'), { status: 500, data: '<html>Server Error</html>' });
    unavailable();
    await open({ forSale: true });
    await settle();
    expect(tabs()).toEqual(TIER2_TABS);
    expect(card()).toBeNull();
  });

  it('an owner whose read failed, asking for the tab: the words and Try again (as today), no card', async () => {
    w.answerNext('GET', (u) => u.endsWith('/settings/'), { status: 500, data: '<html>Server Error</html>' });
    unavailable();
    await open({ forSale: true, path: '/settings?tab=construction' });
    expect(await screen.findByText('Could not load the construction settings.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(card()).toBeNull();
    expect(bookCall()).toBeNull();
  });

  it('an owner whose business is available: as today (the switch), no card', async () => {
    await open({ forSale: true, path: '/settings?tab=construction' });
    expect(await screen.findByLabelText('Turn construction on')).toBeInTheDocument();
    expect(tabs()).toEqual(OWNER_TABS);
    expect(card()).toBeNull();
    expect(bookCall()).toBeNull();
  });
});

describe('DENY: for sale, the locked tab without its buttons', () => {
  it('the status not ready (its read failed): the card, no "Book a call", no "Request setup"', async () => {
    unavailable();
    statusAnswer = { status: 500, data: {} };
    await open({ forSale: true, path: '/settings?tab=construction' });
    await waitFor(() => expect(card()).not.toBeNull());
    await settle();
    expect(bookCall()).toBeNull();
    expect(requestSetup()).toBeNull();
  });

  it('the status still loading: the card, no buttons', async () => {
    unavailable();
    statusAnswer = () => new Promise(() => {});
    await open({ forSale: true, path: '/settings?tab=construction' });
    await waitFor(() => expect(card()).not.toBeNull());
    expect(bookCall()).toBeNull();
    expect(requestSetup()).toBeNull();
  });

  it('a deletion open: the card, no buttons', async () => {
    unavailable();
    statusAnswer = { status: 200, data: { ...STATE.active, deletion_scheduled_for: '2027-01-20' } };
    await open({ forSale: true, path: '/settings?tab=construction' });
    await waitFor(() => expect(card()).not.toBeNull());
    await settle();
    expect(bookCall()).toBeNull();
    expect(requestSetup()).toBeNull();
  });

  it('the status says this account cannot manage: the card, no buttons', async () => {
    unavailable();
    statusAnswer = { status: 200, data: { ...STATE.active, can_manage: false } };
    await open({ forSale: true, path: '/settings?tab=construction' });
    await waitFor(() => expect(card()).not.toBeNull());
    await settle();
    expect(bookCall()).toBeNull();
  });
});

describe('For sale: the owner of a business that is not available', () => {
  it('"Construction" stands right after "Projects"; the tab holds the card with both buttons, no switch, no setup', async () => {
    unavailable();
    const user = userEvent.setup();
    await open({ forSale: true });
    await waitFor(() => expect(tabs()).toEqual(OWNER_TABS));
    await user.click(tab('Construction'));
    expect(await screen.findByRole('link', { name: BOOK })).toBeInTheDocument();
    expect(requestSetup()).toBeInTheDocument();
    expect(card()).not.toBeNull();
    expect(pageText()).toContain(PRICE);
    expect(theSwitch()).toBeNull();
    expect(screen.queryByRole('heading', { name: 'People' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Crews' })).toBeNull();
    await settle();
    // No second construction call: the one settings read serves bar and tab.
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('opened straight by ?tab=construction: the card at once after the read', async () => {
    unavailable();
    await open({ forSale: true, path: '/settings?tab=construction' });
    expect(await screen.findByRole('link', { name: BOOK })).toBeInTheDocument();
    expect(isActive('Construction')).toBe(true);
    await settle();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an answer with no "available" key counts as not available: the locked tab', async () => {
    org.sendsAvailable = false;
    await open({ forSale: true, path: '/settings?tab=construction' });
    expect(await screen.findByRole('link', { name: BOOK })).toBeInTheDocument();
    expect(theSwitch()).toBeNull();
  });

  it('"Request setup" sends the card\'s one request; the thank-you stands in the tab', async () => {
    unavailable();
    const user = userEvent.setup();
    await open({ forSale: true, path: '/settings?tab=construction' });
    await user.click(await screen.findByRole('button', { name: 'Request setup' }));
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByTestId('construction-sent')).toHaveTextContent('Your ticket number is AIB-20270103-0001.');
    expect(supportPosts()).toHaveLength(1);
    expect(requestSetup()).toBeNull();
    expect(bookCall()).not.toBeNull();
  });

  it('sent twice (NOT asked to be known across pages): after leaving the tab and coming back, "Request setup" is there again and a second press is a second request', async () => {
    unavailable();
    const user = userEvent.setup();
    await open({ forSale: true, path: '/settings?tab=construction' });
    await user.click(await screen.findByRole('button', { name: 'Request setup' }));
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    await screen.findByTestId('construction-sent');
    await user.click(tab('Security'));
    await user.click(tab('Construction'));
    await user.click(await screen.findByRole('button', { name: 'Request setup' }));
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    expect(await screen.findByTestId('construction-sent')).toHaveTextContent('AIB-20270103-0002');
    expect(supportPosts()).toHaveLength(2);
  });
});

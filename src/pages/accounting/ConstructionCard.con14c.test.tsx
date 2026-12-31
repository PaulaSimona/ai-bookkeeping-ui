// CON-14c (AM-507, AM-518 C): the Construction card is not for sale until the
// release. DENY first: while not for sale (the parameter false) there is no
// card for anybody: no word, no node, no call. For sale: "Book a call" stands
// beside "Request setup", first, exactly where "Request setup" may stand (the
// owner, a ready status, no deletion open); it opens Paula's booking page in a
// new window, and nothing about the customer ever goes into its address.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { makeStore } from '@/store/store';
import { setInProgress, setUser } from '@/store/features/authSlice';
import { OrgProvider } from '@/context/OrgContext';
import { SubscriptionStatusProvider } from '@/context/SubscriptionStatusProvider';
import { ALL_STATUSES, ok, serveGet, STATE, STATUS_URL } from '@/test/subscriptionFixtures';
import { AdvancedPlans } from './AdvancedPlans';
import { BOOK_CALL_URL, CONSTRUCTION_FOR_SALE, CONSTRUCTION_TEXT, ConstructionCard, SUPPORT_URL } from './ConstructionCard';

vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;

// The approved address, typed again here: a change in the component must fail this file.
const BOOKING = 'https://cal.com/paula-ripanu-5zc5f3/construction-demo?source=In%20the%20platform';
// What the customer is, planted so that it can be searched for.
const PLANTED = { first: 'Quillonfirst', last: 'Zephyrlast', email: 'planted.owner@canary-mail.test', business: 'Plantedbiz Paving Ltd.' };

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

const openPage = async (
  status: unknown,
  { forSale, role = 'owner', path = '/accounting/subscription', settle = true }: { forSale: boolean; role?: string; path?: string; settle?: boolean },
) => {
  const store = makeStore();
  store.dispatch(
    setUser({
      user: {
        email: PLANTED.email,
        first_name: PLANTED.first,
        last_name: PLANTED.last,
        has_tier2: true,
        memberships: [{ org_id: 'org-1', org_name: PLANTED.business, role }],
      },
    }),
  );
  store.dispatch(setInProgress(false));
  serveGet(get, { [STATUS_URL]: status });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <OrgProvider>
          <SubscriptionStatusProvider>
            <AdvancedPlans constructionForSale={forSale} />
          </SubscriptionStatusProvider>
        </OrgProvider>
      </MemoryRouter>
    </Provider>,
  );
  if (settle) {
    await waitFor(() => expect(get.mock.calls.some(([u]) => u === STATUS_URL)).toBe(true));
    await act(async () => {});
    await act(async () => {});
  }
};

const cardNode = () => document.querySelector('[data-testid="plan-construction"]');
const bookCall = () => screen.queryByRole('link', { name: 'Book a call (opens in a new window)' });
const requestSetup = () => screen.queryByRole('button', { name: 'Request setup' });
const pageText = () => document.body.textContent ?? '';

describe('DENY: not for sale (the parameter false), there is no card for anybody', () => {
  const cases: [string, unknown, string][] = [
    ...ALL_STATUSES.map((s) => [`owner, ${s}`, ok(STATE[s]), 'owner'] as [string, unknown, string]),
    ...ALL_STATUSES.map((s) => [`accountant, ${s}`, ok({ ...STATE[s], can_manage: false }), 'accountant'] as [string, unknown, string]),
    ['owner, a deletion open', ok({ ...STATE.none, deletion_scheduled_for: '2027-01-20' }), 'owner'],
    ['owner, complimentary', ok({ ...STATE.active, complimentary: true }), 'owner'],
    ['the status read failed', { status: 500, data: {} }, 'owner'],
  ];
  it.each(cases)('%s: no node, no word, no link, no support call', async (_l, status, role) => {
    await openPage(status, { forSale: false, role });
    expect(cardNode()).toBeNull();
    expect(pageText()).not.toContain(CONSTRUCTION_TEXT.price);
    expect(pageText()).not.toContain(CONSTRUCTION_TEXT.bookCall);
    expect(pageText()).not.toContain(CONSTRUCTION_TEXT.button);
    expect(document.querySelector(`a[href="${BOOKING}"]`)).toBeNull();
    expect(post).not.toHaveBeenCalled();
  });

  it('while the status loads: nothing either', async () => {
    get.mockImplementation(() => new Promise(() => {}));
    await openPage(undefined, { forSale: false, settle: false });
    await act(async () => {});
    expect(cardNode()).toBeNull();
    expect(pageText()).not.toContain('Book a call');
  });

  it('the card itself draws nothing and asks nothing, even with canRequest', () => {
    const { container } = render(<ConstructionCard forSale={false} canRequest />);
    expect(container.innerHTML).toBe('');
    expect(get).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it('the switch is true since the release (AM-518 C, CON-REL)', () => {
    expect(CONSTRUCTION_FOR_SALE).toBe(true);
  });
});

describe('DENY: for sale, "Book a call" stands only where "Request setup" may stand', () => {
  const none: [string, unknown, string][] = [
    ...ALL_STATUSES.map((s) => [`accountant, ${s}`, ok({ ...STATE[s], can_manage: false }), 'accountant'] as [string, unknown, string]),
    ...ALL_STATUSES.map((s) => [`owner, deletion open, ${s}`, ok({ ...STATE[s], deletion_scheduled_for: '2027-01-20' }), 'owner'] as [string, unknown, string]),
    ['the status read failed', { status: 500, data: {} }, 'owner'],
    ['an unknown body', ok({ ...STATE.active, status: 'weird' }), 'owner'],
  ];
  it.each(none)('%s: the card, no "Book a call", no "Request setup"', async (_l, status, role) => {
    await openPage(status, { forSale: true, role });
    expect(cardNode()).not.toBeNull();
    expect(bookCall()).toBeNull();
    expect(requestSetup()).toBeNull();
    expect(document.querySelector(`a[href="${BOOKING}"]`)).toBeNull();
  });

  it('while the status loads: the card, no link', async () => {
    get.mockImplementation(() => new Promise(() => {}));
    await openPage(undefined, { forSale: true, settle: false });
    await act(async () => {});
    expect(cardNode()).not.toBeNull();
    expect(bookCall()).toBeNull();
  });

  const owner: [string, unknown][] = [
    ...ALL_STATUSES.map((s) => [`owner, ${s}`, ok(STATE[s])] as [string, unknown]),
    ...ALL_STATUSES.map((s) => [`owner, complimentary, ${s}`, ok({ ...STATE[s], complimentary: true })] as [string, unknown]),
  ];
  it.each(owner)('%s: "Book a call", then "Request setup"', async (_l, status) => {
    await openPage(status, { forSale: true });
    const link = bookCall();
    const button = requestSetup();
    expect(link).not.toBeNull();
    expect(button).not.toBeNull();
    // First in order: the link comes before the button.
    expect(link!.compareDocumentPosition(button!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(cardNode() as HTMLElement).getAllByRole('link')).toHaveLength(1);
  });
});

describe('"Book a call": the link', () => {
  it('the approved address, a new window, noopener noreferrer, and the words for a screen reader', async () => {
    await openPage(ok(STATE.active), { forSale: true });
    const link = bookCall()!;
    expect(BOOK_CALL_URL).toBe(BOOKING);
    expect(link.getAttribute('href')).toBe(BOOKING);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(link.textContent).toBe('Book a call (opens in a new window)');
    // The words "(opens in a new window)" are for a screen reader only.
    const hidden = link.querySelector('.sr-only');
    expect(hidden?.textContent).toBe(' (opens in a new window)');
    expect(link.getAttribute('aria-label')).toBeNull();
    // 44 px high, as the card's other button.
    expect(link.className).toContain('h-11');
  });

  it('stays while the form is open, and after "Thank you"', async () => {
    const user = userEvent.setup();
    post.mockResolvedValue({ status: 201, data: { ticket_number: 'AIB-20270103-0001' } });
    await openPage(ok(STATE.active), { forSale: true });
    await user.click(requestSetup()!);
    expect(screen.getByTestId('construction-form')).toBeInTheDocument();
    expect(bookCall()).not.toBeNull();
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    await screen.findByTestId('construction-sent');
    expect(requestSetup()).toBeNull();
    expect(bookCall()).not.toBeNull();
  });

  it('a press on it sends nothing (it is a plain link)', async () => {
    await openPage(ok(STATE.active), { forSale: true });
    const before = get.mock.calls.length;
    bookCall()!.addEventListener('click', (e) => e.preventDefault());
    await userEvent.setup().click(bookCall()!);
    expect(post).not.toHaveBeenCalled();
    expect(get.mock.calls.length).toBe(before);
  });
});

describe('No customer value in the booking address (a planted name, mail and business, searched in every link)', () => {
  const forms = (v: string) => [v, encodeURIComponent(v), v.replace(/ /g, '+'), v.toLowerCase(), encodeURIComponent(v.toLowerCase())];
  const NEEDLES = [PLANTED.first, PLANTED.last, PLANTED.email, PLANTED.business, 'Plantedbiz', 'canary-mail', 'org-1'].flatMap(forms);
  const sweep = () => {
    const links = Array.from(document.querySelectorAll('a'));
    expect(links.length).toBeGreaterThan(0);
    for (const a of links) {
      const href = a.getAttribute('href') ?? '';
      for (const n of NEEDLES) expect(href).not.toContain(n);
    }
    // Every address-like attribute on the page, not only links.
    for (const el of Array.from(document.querySelectorAll('*'))) {
      for (const name of ['href', 'src', 'action', 'formaction', 'data-href', 'ping']) {
        const v = el.getAttribute(name);
        if (v) for (const n of NEEDLES) expect(v).not.toContain(n);
      }
    }
    expect(bookCall()!.getAttribute('href')).toBe(BOOKING);
  };

  it('the planted values are on the page (positive control) but in no address', async () => {
    const user = userEvent.setup();
    post.mockResolvedValue({ status: 201, data: { ticket_number: 'AIB-20270103-0002' } });
    await openPage(ok(STATE.active), { forSale: true });
    sweep();
    await user.click(requestSetup()!);
    await user.type(screen.getByLabelText('Phone (optional)'), '604 555 0100');
    await user.type(screen.getByLabelText('Message (optional)'), `${PLANTED.business} three crews`);
    sweep();
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    await screen.findByTestId('construction-sent');
    sweep();
    // Positive control: the request itself carries the planted values.
    const [url, payload] = post.mock.calls[0];
    expect(url).toBe(SUPPORT_URL);
    expect(payload.email).toBe(PLANTED.email);
    expect(payload.name).toBe(`${PLANTED.first} ${PLANTED.last}`);
    expect(payload.message).toContain(`Business: ${PLANTED.business}`);
  });
});

// ── AM-520 B F-3 (M2) ────────────────────────────────────────────────────────
describe('AM-520 B F-3 (M2): after "Thank you", a request that may no longer be made', () => {
  it('"Book a call" goes away once canRequest is lost (e.g. a deletion opened); the thank-you stays', async () => {
    const user = userEvent.setup();
    post.mockResolvedValue({ status: 201, data: { ticket_number: 'AIB-20270103-0001' } });
    const store = makeStore();
    store.dispatch(
      setUser({
        user: {
          email: PLANTED.email,
          first_name: PLANTED.first,
          last_name: PLANTED.last,
          has_tier2: true,
          memberships: [{ org_id: 'org-1', org_name: PLANTED.business, role: 'owner' }],
        },
      }),
    );
    store.dispatch(setInProgress(false));
    const view = render(
      <Provider store={store}>
        <ConstructionCard forSale canRequest />
      </Provider>,
    );
    await user.click(requestSetup()!);
    await user.click(screen.getByRole('button', { name: 'Send request' }));
    await screen.findByTestId('construction-sent');
    expect(bookCall()).not.toBeNull();
    view.rerender(
      <Provider store={store}>
        <ConstructionCard forSale canRequest={false} />
      </Provider>,
    );
    expect(screen.getByTestId('construction-sent')).toBeInTheDocument();
    expect(bookCall()).toBeNull();
    expect(requestSetup()).toBeNull();
  });
});

// ── AM-520 B: "Request setup" looks like a second button; "Book a call" stays blue ──
describe('AM-520 B: the two buttons\' looks', () => {
  it('"Request setup" is pale (white, a grey border, dark words); "Book a call" keeps the blue; both 44 px high, full width on a phone', async () => {
    await openPage(ok(STATE.active), { forSale: true });
    const pale = requestSetup()!.className.split(/\s+/);
    const blue = bookCall()!.className.split(/\s+/);
    expect(pale).toEqual(expect.arrayContaining(['bg-white', 'border', 'border-gray-300', 'text-gray-900', 'h-11', 'max-md:w-full']));
    expect(pale).not.toContain('bg-[var(--color-primary)]');
    expect(pale).not.toContain('text-white');
    expect(blue).toEqual(expect.arrayContaining(['bg-[var(--color-primary)]', 'text-white', 'h-11', 'max-md:w-full']));
  });
});

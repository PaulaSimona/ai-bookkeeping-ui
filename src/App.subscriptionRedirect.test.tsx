// S98 G15 B6d (Paula's exception, AM-256 (1)): /subscription sends the owner
// of a business with Bookkeeping Service access to the Bookkeeping Service
// plans page (replace); everyone else sees Receipt Automation's page exactly
// as today. Exercises the real route table; the two pages are stubbed (what a
// page shows is its own test).
import { act, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, useNavigationType } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import {
  LocationProbe,
  makeSessionStore,
  ok,
  STATE,
  STATUS_URL,
  statusCalls,
  without,
} from '@/test/subscriptionFixtures';
import App from './App';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() },
  revokeRefreshToken: vi.fn(),
}));
vi.mock('@/api/user/useUser', () => ({ useUser: () => ({ getUser: vi.fn() }) }));
vi.mock('@/views/subscription', () => ({
  Subscription: () => <p>receipt automation subscription page</p>,
  SubscriptionSuccess: () => <p>receipt automation success page</p>,
}));
vi.mock('@/pages/accounting/AdvancedPlans', () => ({
  AdvancedPlans: () => <p>bookkeeping service plans page</p>,
}));

const get = api.get as unknown as Mock;

// How the router got to the current entry: PUSH, REPLACE or POP (AM-266 (5)).
const NavTypeProbe = () => <output data-testid="nav-type">{useNavigationType()}</output>;

const RA_PAGE = 'receipt automation subscription page';
const PLANS_PAGE = 'bookkeeping service plans page';

const renderAt = (status: unknown, { hasTier2 = true, role = 'owner' } = {}) => {
  get.mockImplementation((url: string) => {
    if (url === STATUS_URL) {
      if (status instanceof Error) return Promise.reject(status);
      return typeof status === 'function' ? (status as () => Promise<unknown>)() : Promise.resolve(status);
    }
    return Promise.resolve({ status: 404, data: {} });
  });
  const store = makeSessionStore({ hasTier2, role });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/settings', '/subscription']} initialIndex={1}>
        <App />
        <LocationProbe />
        <NavTypeProbe />
      </MemoryRouter>
    </Provider>,
  );
};
const navType = () => screen.getByTestId('nav-type').textContent;

const location = () => screen.getByTestId('location').textContent;

beforeEach(() => {
  get.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('/subscription (B6d)', () => {
  it('a Bookkeeping Service owner (has_access true) → /accounting/subscription, replacing the entry', async () => {
    renderAt(ok(STATE.active));
    expect(await screen.findByText(PLANS_PAGE)).toBeInTheDocument();
    expect(location()).toBe('/accounting/subscription');
    expect(screen.queryByText(RA_PAGE)).not.toBeInTheDocument();
    // AM-266 (5): a REPLACE, so Back does not return to /subscription.
    expect(navType()).toBe('REPLACE');
  });

  it('a paused business with access, owner → the plans page', async () => {
    renderAt(ok(STATE.paused));
    expect(await screen.findByText(PLANS_PAGE)).toBeInTheDocument();
  });

  it('while the read loads: the page loader, not Receipt Automation\'s page', async () => {
    renderAt(() => new Promise(() => {}));
    await act(async () => {});
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByText(RA_PAGE)).not.toBeInTheDocument();
    expect(location()).toBe('/subscription');
  });

  it('a Receipt Automation user (has_tier2 false): today\'s page and NO status request', async () => {
    renderAt(ok(STATE.active), { hasTier2: false });
    expect(await screen.findByText(RA_PAGE)).toBeInTheDocument();
    await act(async () => {});
    expect(location()).toBe('/subscription');
    expect(statusCalls(get)).toBe(0);
  });

  it('an accountant: today\'s page', async () => {
    renderAt(ok({ ...STATE.active, can_manage: false }), { role: 'accountant' });
    expect(await screen.findByText(RA_PAGE)).toBeInTheDocument();
    expect(location()).toBe('/subscription');
  });

  it.each([
    ['a 500', { status: 500, data: {} }],
    ['a 403', { status: 403, data: {} }],
    ['no response', null],
    ['a rejected call', new Error('network')],
    ['an unknown status', ok({ ...STATE.active, status: 'something_new' })],
  ])('a failed read (%s): today\'s page', async (_l, answer) => {
    renderAt(answer);
    expect(await screen.findByText(RA_PAGE)).toBeInTheDocument();
    expect(location()).toBe('/subscription');
  });

  it('has_access false: today\'s page', async () => {
    renderAt(ok({ ...STATE.active, has_access: false }));
    expect(await screen.findByText(RA_PAGE)).toBeInTheDocument();
    expect(location()).toBe('/subscription');
  });

  it('has_access absent (B6a not live): today\'s page', async () => {
    renderAt(ok(without(STATE.active, 'has_access')));
    expect(await screen.findByText(RA_PAGE)).toBeInTheDocument();
    expect(location()).toBe('/subscription');
  });

  it('/subscription/success is not wrapped: today\'s page for everyone', async () => {
    get.mockImplementation(() => Promise.resolve(ok(STATE.active)));
    render(
      <Provider store={makeSessionStore()}>
        <MemoryRouter initialEntries={['/subscription/success']}>
          <App />
          <LocationProbe />
        </MemoryRouter>
      </Provider>,
    );
    expect(await screen.findByText('receipt automation success page')).toBeInTheDocument();
    await waitFor(() => expect(location()).toBe('/subscription/success'));
  });
});

// AM-266 (7): a read that never answers shows the loader for at most 5 s, then
// Receipt Automation's page exactly as today, and it stays.
describe('/subscription (B6d) with a hung status read', () => {
  const flush = async (ms = 0) => {
    await act(async () => {
      await vi.advanceTimersByTimeAsync(ms);
    });
  };

  it('DENY: the loader at 4.999 s, today\'s page at 5 s', async () => {
    vi.useFakeTimers();
    renderAt(() => new Promise(() => {}));
    await flush();
    await flush(4_999);
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByText(RA_PAGE)).not.toBeInTheDocument();
    await flush(1);
    expect(screen.getByText(RA_PAGE)).toBeInTheDocument();
    expect(screen.queryByText('Loading…')).not.toBeInTheDocument();
    expect(location()).toBe('/subscription');
  });

  it('an answer that lands after the fallback does not move the page', async () => {
    vi.useFakeTimers();
    let answer: (v: unknown) => void = () => {};
    renderAt(() => new Promise((r) => { answer = r; }));
    await flush(5_000);
    expect(screen.getByText(RA_PAGE)).toBeInTheDocument();
    await act(async () => answer(ok(STATE.active)));
    await flush(1_000);
    expect(screen.getByText(RA_PAGE)).toBeInTheDocument();
    expect(location()).toBe('/subscription');
  });

  it('an answer before 5 s still redirects the owner', async () => {
    vi.useFakeTimers();
    let answer: (v: unknown) => void = () => {};
    renderAt(() => new Promise((r) => { answer = r; }));
    await flush(4_000);
    await act(async () => answer(ok(STATE.active)));
    await flush();
    expect(screen.getByText(PLANS_PAGE)).toBeInTheDocument();
    expect(location()).toBe('/accounting/subscription');
  });
});

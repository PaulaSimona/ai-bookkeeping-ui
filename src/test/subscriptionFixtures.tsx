// Test fixtures for S98 G15 B6b (the subscription states). Invented values
// only. The status bodies follow the route's shape at backend fb03921
// (Tier2SubscriptionStatusView), plus B6a's has_access where a test wants it.
import { render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router-dom';
import type { ReactNode } from 'react';
import type { Mock } from 'vitest';
import { makeStore } from '@/store/store';
import { setInProgress, setUser } from '@/store/features/authSlice';
import { OrgProvider } from '@/context/OrgContext';
import { SubscriptionStatusProvider } from '@/context/SubscriptionStatusProvider';
import { SUBSCRIPTION_STATUS_URL } from '@/hooks/useSubscriptionStatus';

export const STATUS_URL = SUBSCRIPTION_STATUS_URL;
export const CHECKOUT_URL = '/api/accounting/stripe/create-checkout-session/';
export const PORTAL_URL = '/api/accounting/stripe/create-portal-session/';
export const PACKAGE_URL = '/api/packages/user_package';

type Body = Record<string, unknown>;

export const body = (o: Body = {}): Body => ({
  status: 'active',
  plan: 'growth',
  plan_documents: 250,
  billed_plan: 'growth',
  upgrade_pending: false,
  trial: null,
  current_period_end: '2027-01-31T08:00:00Z',
  cancel_at_period_end: false,
  had_trial: true,
  can_start_checkout: false,
  has_billing_account: true,
  complimentary: false,
  can_manage: true,
  deletion_scheduled_for: null,
  has_access: true,
  ...o,
});

const noLiveRow = {
  plan: null,
  plan_documents: null,
  billed_plan: null,
  current_period_end: null,
  cancel_at_period_end: false,
};

export const STATE: Record<string, Body> = {
  none: body({
    status: 'none',
    ...noLiveRow,
    had_trial: false,
    can_start_checkout: true,
    has_billing_account: false,
    has_access: false,
  }),
  trialing: body({
    status: 'trialing',
    plan: 'starter',
    billed_plan: 'starter',
    plan_documents: 150,
    current_period_end: '2026-12-31T20:00:00Z',
    trial: {
      ends_at: '2026-12-31T20:00:00Z',
      days_left: 15,
      documents_allowed: 150,
      documents_used: 7,
      documents_left: 143,
    },
  }),
  active: body(),
  past_due: body({ status: 'past_due' }),
  paused: body({ status: 'paused', ...noLiveRow }),
  unpaid: body({ status: 'unpaid', ...noLiveRow }),
  incomplete: body({ status: 'incomplete', ...noLiveRow }),
  ended: body({ status: 'ended', ...noLiveRow, can_start_checkout: true, has_access: false }),
};

export const ALL_STATUSES = Object.keys(STATE);

export const without = (b: Body, key: string): Body => {
  const copy = { ...b };
  delete copy[key];
  return copy;
};

export const ok = (data: unknown) => ({ status: 200, data });

// The api.get mock answers by URL; a function is called per request.
export type Answer = unknown | (() => unknown);
export const serveGet = (get: Mock, answers: Record<string, Answer>) => {
  get.mockImplementation((url: string) => {
    const a = answers[url];
    const value = typeof a === 'function' ? (a as () => unknown)() : a;
    if (value instanceof Error) return Promise.reject(value);
    return Promise.resolve(value === undefined ? { status: 404, data: {} } : value);
  });
};

export const statusCalls = (get: Mock) => get.mock.calls.filter(([u]) => u === STATUS_URL).length;

export interface SessionOptions {
  hasTier2?: boolean;
  role?: string;
  orgs?: string[];
}

export const makeSessionStore = ({ hasTier2 = true, role = 'owner', orgs = ['org-1'] }: SessionOptions = {}) => {
  const store = makeStore();
  store.dispatch(
    setUser({
      user: {
        email: 'owner@example.test',
        first_name: 'Olive',
        has_tier2: hasTier2,
        memberships: orgs.map((id) => ({ org_id: id, org_name: `Business ${id}`, role })),
      },
    }),
  );
  store.dispatch(setInProgress(false));
  return store;
};

export const LocationProbe = () => {
  const location = useLocation();
  return <output data-testid="location">{location.pathname}</output>;
};

export const renderWithStatus = (
  ui: ReactNode,
  { path = '/', ...session }: SessionOptions & { path?: string } = {},
) => {
  const store = makeSessionStore(session);
  const utils = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <OrgProvider>
          <SubscriptionStatusProvider>
            {ui}
            <LocationProbe />
          </SubscriptionStatusProvider>
        </OrgProvider>
      </MemoryRouter>
    </Provider>,
  );
  return { store, ...utils };
};

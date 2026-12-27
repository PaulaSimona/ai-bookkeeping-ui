// CON-1 screens: /accounting/construction/setup is a Tier 2 route of the real
// route table (App.tsx, inside RequireTier2). AM-488: it leads a Tier 2 owner
// with construction available to Settings → Construction; a user without
// Tier 2 goes where RequireTier2 sends them, without a flash of the page and
// without a construction call. No menu item; the Settings tab bar has the tab.
import { render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { makeStore } from '@/store/store';
import { setInProgress, setUser } from '@/store/features/authSlice';
import App from './App';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() },
  revokeRefreshToken: vi.fn(),
}));
vi.mock('@/api/user/useUser', () => ({ useUser: () => ({ getUser: vi.fn() }) }));
vi.mock('@/views/dashboard', () => ({ Dashboard: () => <p>client dashboard page</p> }));

const get = api.get as unknown as Mock<(url: string) => Promise<unknown>>;

const ORG = '11111111-1111-4111-8111-111111111111';
const SETTINGS_URL = '/api/accounting/projects/settings/';
const CONSTRUCTION_URL = '/api/accounting/construction/settings/';

const Probe = () => {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search}</output>;
};

const renderAt = (path: string, hasTier2: boolean) => {
  const store = makeStore();
  store.dispatch(
    setUser({
      user: {
        email: 'owner@example.test',
        first_name: 'Olive',
        is_staff: false,
        is_superuser: false,
        has_tier2: hasTier2,
        memberships: hasTier2 ? [{ org_id: ORG, org_name: 'Acme Ltd', role: 'owner' }] : [],
      },
    }),
  );
  store.dispatch(setInProgress(false));
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <Probe />
      </MemoryRouter>
    </Provider>,
  );
};

const location = () => screen.getByTestId('location').textContent;
const settingsCalls = () => get.mock.calls.filter(([url]) => url === SETTINGS_URL);

const serve = (projectsOn: boolean) => {
  get.mockImplementation((url) => {
    if (url === SETTINGS_URL) {
      return Promise.resolve({
        status: 200,
        data: {
          projects_enabled: projectsOn,
          projects_tracking_from: projectsOn ? '2026-01-01' : null,
          projects_on: projectsOn,
        },
      });
    }
    if (url === CONSTRUCTION_URL) {
      return Promise.resolve({ status: 200, data: { available: true, enabled: true, ot_multiplier: '1.50', dt_multiplier: '2.00', ot_after_day_hours: '8.00', dt_after_day_hours: '12.00', ot_after_week_hours: '40.00' } });
    }
    if (url.startsWith('/api/accounting/construction/')) {
      return Promise.resolve({ status: 200, data: { count: 0, next: null, previous: null, results: [] } });
    }
    if (url === '/api/accounting/me/') {
      return Promise.resolve({
        status: 200,
        data: {
          org_id: ORG,
          org_name: 'Acme Ltd',
          role: 'owner',
          base_currency: 'CAD',
          has_tax_profile: true,
          opening_balance_choice: 'none',
        },
      });
    }
    return Promise.resolve({ status: 404, data: {} });
  });
};

// jsdom has no layout: the Settings tab bar's scrollIntoView does not exist there.
Element.prototype.scrollIntoView = () => {};

beforeEach(() => {
  get.mockReset();
  sessionStorage.clear();
  localStorage.clear();
});

const constructionCalls = () => get.mock.calls.filter(([url]) => String(url).startsWith('/api/accounting/construction/'));

describe('/accounting/construction/setup', () => {
  it('leads a Tier 2 owner to Settings → Construction, and no menu item names it', async () => {
    serve(true);
    renderAt('/accounting/construction/setup', true);
    expect(await screen.findByRole('heading', { level: 2, name: 'Construction' })).toBeInTheDocument();
    expect(location()).toBe('/settings?tab=construction');
    expect(screen.getByRole('button', { name: 'Construction' })).toHaveClass('border-[var(--color-primary)]');
    await waitFor(() => expect(settingsCalls()).toHaveLength(1));
    expect(screen.getByRole('link', { name: 'Projects' })).toBeInTheDocument();
    // The app's menus name no construction; the Settings tab bar (its own nav) does.
    const tabBar = screen.getByRole('button', { name: 'Construction' }).closest('nav');
    const menus = screen.getAllByRole('navigation').filter((n) => n !== tabBar);
    expect(menus.length).toBeGreaterThan(0);
    for (const n of menus) expect(n.textContent ?? '').not.toMatch(/construction/i);
  });

  it('sends a user without Tier 2 to the dashboard, with no construction call', async () => {
    serve(true);
    renderAt('/accounting/construction/setup', false);
    expect(await screen.findByText('client dashboard page')).toBeInTheDocument();
    expect(location()).toBe('/dashboard');
    expect(screen.queryByRole('heading', { name: 'Construction setup' })).toBeNull();
    expect(constructionCalls()).toHaveLength(0);
  });
});

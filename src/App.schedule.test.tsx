// CON-8c — DENY first: "Schedule" in the real Sidebar and /construction/schedule
// in the real route table (App.tsx). Only the OWNER of a company with
// construction on, on a server that has the schedule, sees the line, the page
// or causes a call of the schedule. Everybody else: today's menu, /dashboard.
import { render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { getActiveOrgId } from '@/utils/activeOrg';
import { makeStore } from '@/store/store';
import { setInProgress, setUser } from '@/store/features/authSlice';
import { constructionOrg, wireSchedule, type ApiMock, type ScheduleWired } from '@/test/scheduleHarness';
import App from './App';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  revokeRefreshToken: vi.fn(),
}));
vi.mock('@/api/user/useUser', () => ({ useUser: () => ({ getUser: vi.fn() }) }));
vi.mock('@/views/dashboard', () => ({ Dashboard: () => <p>client dashboard page</p> }));

const ORG = '11111111-1111-4111-8111-111111111111';
const PATH = '/construction/schedule';
let w: ScheduleWired;

const Probe = () => <output data-testid="location">{useLocation().pathname}</output>;
const renderAt = (path: string, { tier2 = true, role = 'owner' } = {}) => {
  const store = makeStore();
  const user = { email: 'owner@example.test', first_name: 'Olive', is_staff: false, is_superuser: false, has_tier2: tier2, memberships: tier2 ? [{ org_id: ORG, org_name: 'Golden Builders', role }] : [] };
  store.dispatch(setUser({ user }));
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
const menu = () => within(document.querySelector('aside') as HTMLElement).queryAllByRole('link').map((a) => a.textContent?.trim());
const settle = () => new Promise((r) => setTimeout(r, 40));
const nothing = async () => {
  await waitFor(() => expect(location()).toBe('/dashboard'));
  await settle();
  expect(menu()).not.toContain('Schedule');
  expect(w.ss.sent).toEqual([]);
  expect(document.body.textContent).not.toMatch(/Schedule/);
};

beforeEach(() => {
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => (fn as { mockReset: () => void }).mockReset());
  w = wireSchedule(mock, () => getActiveOrgId() ?? ORG);
  w.cs.orgs[ORG] = constructionOrg();
});

describe('DENY: nobody but the owner of a company with construction on', () => {
  it('a customer without Tier 2: /dashboard, no line, no call', async () => {
    renderAt(PATH, { tier2: false });
    await nothing();
  });
  for (const role of ['accountant', 'reviewer']) {
    it(`the ${role}: /dashboard, no line, no call`, async () => {
      w.cs.orgs[ORG].role = role;
      renderAt(PATH, { role });
      await nothing();
    });
  }
  it('construction switched off: /dashboard, no line, no call', async () => {
    w.cs.orgs[ORG].settings = { available: true, enabled: false };
    renderAt(PATH);
    await nothing();
  });
  it('construction not available: /dashboard, no line, no call', async () => {
    w.cs.orgs[ORG].settings = { available: false, enabled: false };
    renderAt(PATH);
    await nothing();
  });
  it('an older server (no schedule): /dashboard, no line, no call; "Estimates" stands as today', async () => {
    w.ss.on = false;
    renderAt(PATH);
    await nothing();
    expect(menu()).toContain('Estimates');
  });
});

describe('the owner', () => {
  it('has "Schedule" right after "Estimates", and the line opens the page', async () => {
    renderAt('/accounting/clients');
    const link = await screen.findByRole('link', { name: 'Schedule' });
    expect(link).toHaveAttribute('href', PATH);
    const names = menu();
    expect(names.indexOf('Schedule')).toBe(names.indexOf('Estimates') + 1);
    // The menu itself asks nothing of the schedule: one shared settings read.
    expect(w.ss.sent).toEqual([]);
    expect(w.sent().filter((s) => s === 'GET /construction/settings/')).toHaveLength(1);
    link.click();
    expect(await screen.findByRole('heading', { level: 1, name: 'Schedule' })).toBeInTheDocument();
    expect(location()).toBe(PATH);
    await waitFor(() => expect(w.ss.sent).toHaveLength(1));
  });
});

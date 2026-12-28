// CON-3U — /accounting/estimates in the real route table (App.tsx, inside
// RequireTier2) and "Estimates" in the real Sidebar. DENY first: only the
// OWNER of a business with construction on (available and enabled) sees the
// item or the page; everybody else has no item, no word and no call beyond
// the one that tells, and the address leads where RequireTier2 sends
// (/dashboard). One settings read per load and business, only for an owner
// whose Projects is on; the item comes and goes with the switch in Settings
// without a reload (Paula's ruling "Shared read").
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { getActiveOrgId } from '@/utils/activeOrg';
import { makeStore } from '@/store/store';
import { setInProgress, setUser } from '@/store/features/authSlice';
import { constructionOrg, wireEstimates, type ApiMock, type EstWired } from '@/test/estimatesHarness';
import { seedMaple } from '@/test/estimatesStub';
import App from './App';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  revokeRefreshToken: vi.fn(),
}));
vi.mock('@/api/user/useUser', () => ({ useUser: () => ({ getUser: vi.fn() }) }));
vi.mock('@/views/dashboard', () => ({ Dashboard: () => <p>client dashboard page</p> }));

const ORG = '11111111-1111-4111-8111-111111111111';
let w: EstWired;

const Probe = () => {
  const location = useLocation();
  return <output data-testid="location">{location.pathname + location.search}</output>;
};

const renderAt = (path: string, opts: { tier2?: boolean; role?: string } = {}) => {
  const tier2 = opts.tier2 ?? true;
  const role = opts.role ?? 'owner';
  const store = makeStore();
  store.dispatch(
    setUser({
      user: {
        email: 'owner@example.test',
        first_name: 'Olive',
        is_staff: false,
        is_superuser: false,
        has_tier2: tier2,
        memberships: tier2 ? [{ org_id: ORG, org_name: 'Golden Builders', role }] : [],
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
const constructionCalls = () => w.sent().filter((s) => !s.includes('/projects/settings/') && /^(GET|POST|PATCH|DELETE) \/(settings|estimates|persons|crews|machines|work-types|areas|files)\//.test(s));
const settingsReads = () => w.sent().filter((s) => s === 'GET /settings/');
const menuLinks = () => {
  const nav = document.querySelector('aside') ?? document.body;
  return within(nav as HTMLElement).queryAllByRole('link').map((a) => a.textContent?.trim());
};

beforeEach(() => {
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => (fn as { mockReset: () => void }).mockReset());
  w = wireEstimates(mock, () => getActiveOrgId() ?? ORG);
  w.cs.orgs[ORG] = constructionOrg();
});

describe('DENY: nobody but the owner of a business with construction on', () => {
  it('a customer without Tier 2: /dashboard (where RequireTier2 sends), no item, no construction call', async () => {
    renderAt('/accounting/estimates', { tier2: false });
    await waitFor(() => expect(location()).toBe('/dashboard'));
    await new Promise((r) => setTimeout(r, 30));
    expect(menuLinks()).not.toContain('Estimates');
    expect(constructionCalls()).toEqual([]);
    expect(document.body.textContent).not.toMatch(/stimate/);
  });

  for (const role of ['accountant', 'reviewer']) {
    it(`the ${role} of a business with construction on: /dashboard, no item, no construction call`, async () => {
      w.cs.orgs[ORG].role = role;
      renderAt('/accounting/estimates', { role });
      await waitFor(() => expect(location()).toBe('/dashboard'));
      await new Promise((r) => setTimeout(r, 30));
      expect(menuLinks()).not.toContain('Estimates');
      expect(constructionCalls()).toEqual([]);
    });
  }

  it('the owner of a business whose Projects is off: /dashboard, no item, no construction call', async () => {
    w.cs.orgs[ORG].projectsOn = false;
    renderAt('/accounting/estimates');
    await waitFor(() => expect(location()).toBe('/dashboard'));
    await new Promise((r) => setTimeout(r, 30));
    expect(menuLinks()).not.toContain('Estimates');
    expect(constructionCalls()).toEqual([]);
  });

  it('the owner, construction not available: the one settings read, then /dashboard and no item', async () => {
    w.cs.orgs[ORG].settings = { available: false, enabled: false };
    w.cs.orgs[ORG].sendsAvailable = true;
    renderAt('/accounting/estimates');
    await waitFor(() => expect(location()).toBe('/dashboard'));
    await new Promise((r) => setTimeout(r, 30));
    expect(menuLinks()).not.toContain('Estimates');
    expect(constructionCalls()).toEqual(['GET /settings/']);
  });

  it('the owner, available but switched off: the one settings read, then /dashboard and no item', async () => {
    w.cs.orgs[ORG].settings = { available: true, enabled: false };
    w.cs.orgs[ORG].sendsAvailable = true;
    renderAt('/accounting/estimates');
    await waitFor(() => expect(location()).toBe('/dashboard'));
    await new Promise((r) => setTimeout(r, 30));
    expect(menuLinks()).not.toContain('Estimates');
    expect(constructionCalls()).toEqual(['GET /settings/']);
  });
});

// Commit 2: the address of one estimate is shut the same way (a bookmark).
describe('DENY on the address of one estimate', () => {
  const ONE = '/accounting/estimates/e5700000-0000-4000-8000-0000000000aa';
  it('a customer without Tier 2: /dashboard, no construction call', async () => {
    renderAt(ONE, { tier2: false });
    await waitFor(() => expect(location()).toBe('/dashboard'));
    await new Promise((r) => setTimeout(r, 30));
    expect(constructionCalls()).toEqual([]);
  });
  for (const role of ['accountant', 'reviewer']) {
    it(`the ${role}: /dashboard, no construction call, no estimate read`, async () => {
      w.cs.orgs[ORG].role = role;
      renderAt(ONE, { role });
      await waitFor(() => expect(location()).toBe('/dashboard'));
      await new Promise((r) => setTimeout(r, 30));
      expect(constructionCalls()).toEqual([]);
    });
  }
  it('the owner, Projects off: /dashboard, no construction call', async () => {
    w.cs.orgs[ORG].projectsOn = false;
    renderAt(ONE);
    await waitFor(() => expect(location()).toBe('/dashboard'));
    await new Promise((r) => setTimeout(r, 30));
    expect(constructionCalls()).toEqual([]);
  });
  it('the owner, construction switched off: the one settings read, then /dashboard; the estimate is never read', async () => {
    w.cs.orgs[ORG].settings = { available: true, enabled: false };
    w.cs.orgs[ORG].sendsAvailable = true;
    renderAt(ONE);
    await waitFor(() => expect(location()).toBe('/dashboard'));
    await new Promise((r) => setTimeout(r, 30));
    expect(constructionCalls()).toEqual(['GET /settings/']);
  });
});

describe('DENY on the address of an upload\'s questions', () => {
  const ASK = '/accounting/estimates/uploads/u9100000-0000-4000-8000-0000000000aa';
  for (const role of ['accountant', 'reviewer']) {
    it(`the ${role}: /dashboard, no construction call`, async () => {
      w.cs.orgs[ORG].role = role;
      renderAt(ASK, { role });
      await waitFor(() => expect(location()).toBe('/dashboard'));
      await new Promise((r) => setTimeout(r, 30));
      expect(constructionCalls()).toEqual([]);
    });
  }
  it('the owner, construction switched off: the one settings read, then /dashboard; the upload is never read', async () => {
    w.cs.orgs[ORG].settings = { available: true, enabled: false };
    w.cs.orgs[ORG].sendsAvailable = true;
    renderAt(ASK);
    await waitFor(() => expect(location()).toBe('/dashboard'));
    await new Promise((r) => setTimeout(r, 30));
    expect(constructionCalls()).toEqual(['GET /settings/']);
  });
});

describe('DENY on the address of a client page', () => {
  const PAGE = '/accounting/estimates/e5700000-0000-4000-8000-0000000000aa/client/1';
  for (const role of ['accountant', 'reviewer']) {
    it(`the ${role}: /dashboard, no construction call (the server lets an accountant read it; the screen is the owner's)`, async () => {
      w.cs.orgs[ORG].role = role;
      renderAt(PAGE, { role });
      await waitFor(() => expect(location()).toBe('/dashboard'));
      await new Promise((r) => setTimeout(r, 30));
      expect(constructionCalls()).toEqual([]);
    });
  }
  it('the owner, construction switched off: the one settings read, then /dashboard; no words, no page', async () => {
    w.cs.orgs[ORG].settings = { available: true, enabled: false };
    w.cs.orgs[ORG].sendsAvailable = true;
    renderAt(PAGE);
    await waitFor(() => expect(location()).toBe('/dashboard'));
    await new Promise((r) => setTimeout(r, 30));
    expect(constructionCalls()).toEqual(['GET /settings/']);
  });
});

describe('the owner with construction on', () => {
  beforeEach(() => {
    w.cs.orgs[ORG].sendsAvailable = true;
    seedMaple(w.es, ORG);
  });

  it('"Estimates" stands between Invoices and Projects; the page opens; one settings read for the menu and the page together', async () => {
    renderAt('/accounting/estimates');
    expect(await screen.findByRole('heading', { level: 1, name: 'Estimates' })).toBeInTheDocument();
    await waitFor(() => expect(menuLinks()).toContain('Estimates'));
    const links = menuLinks();
    expect(links.indexOf('Estimates')).toBe(links.indexOf('Invoices') + 1);
    expect(links.indexOf('Projects')).toBe(links.indexOf('Estimates') + 1);
    expect((await screen.findAllByText('Maple St warehouse floor')).length).toBeGreaterThan(0);
    expect(settingsReads()).toHaveLength(1);
    expect(location()).toBe('/accounting/estimates');
  });

  it('the owner opens one estimate from its row: the page of Maple St with V2 in force; still one settings read', async () => {
    renderAt('/accounting/estimates');
    const [link] = await screen.findAllByRole('link', { name: 'Maple St warehouse floor' });
    fireEvent.click(link);
    expect(await screen.findByRole('heading', { level: 1, name: 'Maple St warehouse floor' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /^V2, in force/ })).toBeInTheDocument();
    expect(location()).toMatch(/^\/accounting\/estimates\/[0-9a-f-]{36}$/);
    expect(settingsReads()).toHaveLength(1);
  });

  it('the item goes and comes with the switch in Settings → Construction, without a reload and without another settings read', async () => {
    const user = userEvent.setup();
    renderAt('/settings?tab=construction');
    await waitFor(() => expect(menuLinks()).toContain('Estimates'));
    const box = await screen.findByRole('checkbox', { name: 'Turn construction on' });
    await user.click(box);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Construction is switched off.')).toBeInTheDocument();
    await waitFor(() => expect(menuLinks()).not.toContain('Estimates'));
    await user.click(screen.getByRole('checkbox', { name: 'Turn construction on' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Construction is switched on.')).toBeInTheDocument();
    await waitFor(() => expect(menuLinks()).toContain('Estimates'));
    expect(settingsReads()).toHaveLength(1);
  });

  it('a Save that is off looks off: pale, no hover, the not-allowed pointer (AM-498 G), and keeps its focus and name', async () => {
    renderAt('/settings?tab=construction');
    await screen.findByRole('checkbox', { name: 'Turn construction on' });
    const saveButton = screen.getByRole('button', { name: 'Save' });
    expect(saveButton).toHaveAttribute('aria-disabled', 'true');
    expect(saveButton).not.toBeDisabled();
    for (const cls of ['aria-disabled:opacity-40', 'aria-disabled:cursor-not-allowed', 'aria-disabled:hover:bg-[var(--color-primary)]']) {
      expect(saveButton.className.split(' ')).toContain(cls);
    }
    saveButton.focus();
    expect(saveButton).toHaveFocus();
  });
});

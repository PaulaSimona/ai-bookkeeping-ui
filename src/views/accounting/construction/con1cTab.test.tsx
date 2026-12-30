// CON-1c, AM-488: Construction is a tab of Settings, with its switch and the
// whole setup. DENY first: nobody but the owner of a business whose settings
// say available: true sees the tab or makes a construction call; a customer
// without Tier 2 has the same four tabs, the same page and no new call (C).
// Then: one settings read for the tab bar and the tab (A 1); the card leaves
// Projects (A 2); the old address leads to the tab by replace (A 3); the
// loader, then the tab or Business profile (A 4); links between the tabs
// really change the tab (A 5); another business (A 6); Projects off (A 7);
// nothing kept after leaving the tab (A 8); typed and not saved (A 9); the
// tab bar wraps from 640 px (B).
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { DROPPED, makeTestStore, renderSetup, wireApi, type ApiMock, type Wired } from '@/test/constructionHarness';
import { emptyOrg, seedCrew, seedPerson, seedPersonRate, type StubOrg } from '@/test/constructionStub';

// CON-1D (AM-549 B): a crew stands as a closed row at first; its row opens it.
const openCrew = async (name: string) => {
  const card = await screen.findByRole('listitem', { name });
  await userEvent.click(within(card).getByRole('button', { expanded: false }));
};

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), put: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

const SETTINGS_READ = 'GET /settings/';
const LISTS = ['/persons/', '/crews/', '/machines/', '/work-types/', '/areas/'].map((p) => `GET ${p}?page=1&page_size=200`);
const TIER2_TABS = ['Business profile', 'Tax profile', 'Bank & integrations', 'Chart of accounts', 'Projects', 'Subscription', 'Security', 'Team & access'];
const OWNER_TABS = ['Business profile', 'Tax profile', 'Bank & integrations', 'Chart of accounts', 'Projects', 'Construction', 'Subscription', 'Security', 'Team & access'];
const TIER1_TABS = ['Business profile', 'Bank & integrations', 'Subscription', 'Security'];

let w: Wired;
let org: StubOrg;
beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock & { put: ReturnType<typeof vi.fn> };
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireApi(mock, () => h.org.activeOrgId);
  org = emptyOrg();
  w.stub.orgs['org-1'] = org;
  const dana = seedPerson(org, { full_name: 'Dana Ruiz', phone: '+16045550101', email: 'dana@example.com' });
  seedPersonRate(org, dana.id, '68.37');
  seedCrew(org, 'Paving', [[dana, 'foreman']]);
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
const location = () => screen.getByTestId('location');
const pageText = () => (document.body.textContent ?? '').replace(location().textContent ?? '', '');
const constructionAddresses = () => w.addresses().filter((a) => a.startsWith('/api/accounting/construction/'));

describe('DENY (AM-488 A 1, C): who sees the tab', () => {
  it('a customer without Tier 2: the same four tabs, Business profile, and no construction call, even by ?tab=construction', async () => {
    h.org.activeOrgId = null;
    h.org.activeRole = null;
    org.tier2 = false;
    renderSetup({ path: '/settings?tab=construction', store: makeTestStore(false, 'owner') });
    expect(tabs()).toEqual(TIER1_TABS);
    expect(isActive('Business profile')).toBe(true);
    expect(await screen.findByRole('heading', { name: 'Business Profile' })).toBeInTheDocument();
    await settle();
    expect(constructionAddresses()).toEqual([]);
    // The page's own reads are the Tier 1 ones only (the business profile).
    expect(w.addresses()).toEqual(['/api/user/profile']);
    expect(pageText()).not.toMatch(/onstruction/);
  });

  it('a customer without Tier 2 who is an owner of a business in the context: still four tabs and no construction call', async () => {
    org.tier2 = false;
    renderSetup({ path: '/settings', store: makeTestStore(false, 'owner') });
    expect(tabs()).toEqual(TIER1_TABS);
    await settle();
    expect(constructionAddresses()).toEqual([]);
  });

  for (const role of ['accountant', 'reviewer']) {
    it(`an ${role} of a Tier 2 business: the eight tabs, no Construction, no construction call`, async () => {
      h.org.activeRole = role;
      org.role = role;
      renderSetup({ path: '/settings', store: makeTestStore(true, role) });
      await settle();
      expect(tabs()).toEqual(TIER2_TABS);
      expect(w.sent()).toEqual([]);
    });
  }

  it('an owner whose business is not available: the eight tabs; the one construction call is the settings read', async () => {
    org.settings = { ...org.settings!, available: false };
    renderSetup({ path: '/settings' });
    await waitFor(() => expect(w.sent()).toEqual([SETTINGS_READ]));
    await settle();
    expect(tabs()).toEqual(TIER2_TABS);
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner whose answer has no "available" key: no tab', async () => {
    org.sendsAvailable = false;
    renderSetup({ path: '/settings' });
    await waitFor(() => expect(w.sent()).toEqual([SETTINGS_READ]));
    await settle();
    expect(tabs()).toEqual(TIER2_TABS);
  });
});

describe('the tab for the owner (AM-488 A 1, A 2)', () => {
  it('"Construction" right after "Projects"; ONE settings read when Settings opens, used by the tab bar and the tab', async () => {
    const user = userEvent.setup();
    renderSetup({ path: '/settings' });
    await waitFor(() => expect(tabs()).toEqual(OWNER_TABS));
    expect(isActive('Business profile')).toBe(true);
    await settle();
    expect(w.sent()).toEqual([SETTINGS_READ]);
    await user.click(tab('Construction'));
    expect(await screen.findByRole('region', { name: 'People' })).toBeInTheDocument();
    // CON-1c (AM-489 B): + Dana's cost read.
    await waitFor(() => expect(w.sent()).toHaveLength(7));
    expect(w.sent().filter((s) => s === SETTINGS_READ)).toHaveLength(1);
    expect([...w.sent()].sort()).toEqual([SETTINGS_READ, ...LISTS, `GET /persons/${org.persons[0].id}/rates/`].sort());
  });

  it('top to bottom: the switch card, then the setup (what is done, People … So a cost is not counted twice)', async () => {
    renderSetup();
    await screen.findByRole('region', { name: 'People' });
    const headings = screen.getAllByRole('heading', { level: 2 }).map((x) => x.textContent);
    expect(headings[0]).toBe('Construction');
    expect(headings.slice(1)).toEqual(['What is done and what is missing', 'People', 'Crews', 'Equipment', 'Work types', 'Areas', 'Overtime', 'So a cost is not counted twice']);
    // The switch card is one compact card: the switch and Save on one form.
    const form = screen.getByRole('checkbox', { name: 'Turn construction on' }).closest('form')!;
    expect(within(form).getByRole('button', { name: 'Save' })).toBeInTheDocument();
  });

  it('the card "Construction" is no longer in the Projects tab: no second place', async () => {
    renderSetup({ path: '/settings?tab=projects' });
    await waitFor(() => expect(tabs()).toEqual(OWNER_TABS));
    expect(isActive('Projects')).toBe(true);
    await settle();
    expect(screen.queryByRole('checkbox', { name: 'Turn construction on' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Construction' })).toBeNull();
  });
});

describe('the old address (AM-488 A 3)', () => {
  it('/accounting/construction/setup leads to /settings?tab=construction by replace', async () => {
    renderSetup({ path: '/accounting/construction/setup' });
    await waitFor(() => expect(location()).toHaveTextContent('/settings?tab=construction'));
    expect(location()).toHaveAttribute('data-nav', 'REPLACE');
    expect(await screen.findByRole('region', { name: 'People' })).toBeInTheDocument();
    expect(isActive('Construction')).toBe(true);
  });
});

describe('opened straight by ?tab=construction (AM-488 A 4)', () => {
  it('until the read answers: the loader, never Business profile; then the tab', async () => {
    const release = w.holdNext('GET', (u) => u.endsWith('/settings/'));
    renderSetup();
    await waitFor(() => expect(w.sent()).toEqual([SETTINGS_READ]));
    expect(screen.getByText('Loading…').closest('[role="status"]')).not.toBeNull();
    expect(screen.queryByRole('heading', { name: 'Business Identity' })).toBeNull();
    expect(w.addresses().filter((a) => !a.startsWith('/api/accounting/construction/'))).toEqual([]);
    await act(async () => release());
    expect(await screen.findByRole('heading', { level: 2, name: 'Construction' })).toBeInTheDocument();
    expect(isActive('Construction')).toBe(true);
  });

  it('not his (not available): Business profile after the read', async () => {
    org.settings = { ...org.settings!, available: false };
    renderSetup();
    await waitFor(() => expect(isActive('Business profile')).toBe(true));
    expect(tabs()).toEqual(TIER2_TABS);
    expect(screen.queryByText('Could not load the construction settings.')).toBeNull();
  });

  it('a read that failed: the owner who asked for the tab sees the words and Try again, which opens the tab', async () => {
    const user = userEvent.setup();
    w.answerNext('GET', (u) => u.endsWith('/settings/'), DROPPED);
    renderSetup();
    expect(await screen.findByText('Could not load the construction settings.')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Business Identity' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('region', { name: 'People' })).toBeInTheDocument();
    expect(isActive('Construction')).toBe(true);
  });

  it('a read that failed, on another tab: nothing shows (no tab, no words)', async () => {
    w.answerNext('GET', (u) => u.endsWith('/settings/'), { status: 500, data: '<html>Server Error</html>' });
    renderSetup({ path: '/settings' });
    await waitFor(() => expect(w.sent()).toEqual([SETTINGS_READ]));
    await settle();
    expect(tabs()).toEqual(TIER2_TABS);
    expect(screen.queryByText('Could not load the construction settings.')).toBeNull();
    expect(isActive('Business profile')).toBe(true);
  });
});

describe('links between the tabs really change the tab (AM-488 A 5)', () => {
  it('"Open Settings → Projects" in the setup opens the Projects tab', async () => {
    const user = userEvent.setup();
    renderSetup();
    await screen.findByRole('region', { name: 'People' });
    await user.click(screen.getByRole('link', { name: 'Open Settings → Projects' }));
    expect(location()).toHaveTextContent('/settings?tab=projects');
    await waitFor(() => expect(isActive('Projects')).toBe(true));
    expect(screen.queryByRole('region', { name: 'People' })).toBeNull();
  });

  it('"Open the Projects tab" (Projects off) opens the Projects tab, also when the address already says ?tab=projects', async () => {
    const user = userEvent.setup();
    org.projectsOn = false;
    org.settings = { ...org.settings!, enabled: false };
    renderSetup({ path: '/settings?tab=projects', projectsOn: false });
    await waitFor(() => expect(tabs()).toEqual(OWNER_TABS));
    await user.click(tab('Construction'));
    await user.click(await screen.findByRole('button', { name: 'Open the Projects tab' }));
    await waitFor(() => expect(isActive('Projects')).toBe(true));
    expect(screen.queryByText('Switch Projects on first.')).toBeNull();
  });
});

describe('another business chosen while the tab is open (AM-488 A 6)', () => {
  it('the first business\'s people and costs go at once; a second business without the tab shows Business profile', async () => {
    const other = emptyOrg({ settings: { available: false, enabled: false } });
    w.stub.orgs['org-2'] = other;
    const { rerenderSame } = renderSetup();
    await openCrew('Paving');
    expect(await screen.findByText('$68.37')).toBeInTheDocument();
    const release = w.holdNext('GET', (u) => u.endsWith('/settings/'));
    h.org.activeOrgId = 'org-2';
    rerenderSame();
    // At once: nothing of the first business while the second is read.
    expect(screen.queryByText('Dana Ruiz')).toBeNull();
    expect(screen.queryByText(/68\.37/)).toBeNull();
    await act(async () => release());
    await waitFor(() => expect(isActive('Business profile')).toBe(true));
    expect(tabs()).toEqual(TIER2_TABS);
    expect(screen.getByRole('heading', { name: 'Business Identity' })).toBeInTheDocument();
  });

  it('a second business with the tab: its own people, none of the first', async () => {
    const other = emptyOrg();
    w.stub.orgs['org-2'] = other;
    seedPerson(other, { full_name: 'Ola Berg' });
    const { rerenderSame } = renderSetup();
    await screen.findAllByText('Dana Ruiz');
    h.org.activeOrgId = 'org-2';
    rerenderSame();
    expect(screen.queryByText('Dana Ruiz')).toBeNull();
    expect(await screen.findByText('Ola Berg')).toBeInTheDocument();
    expect(isActive('Construction')).toBe(true);
  });
});

describe('Projects off and construction off (AM-488 A 7)', () => {
  it('"Switch Projects on first." with a button; once Projects is on, the tab knows it without a reload', async () => {
    org.projectsOn = false;
    org.settings = { ...org.settings!, enabled: false };
    const { setProjects } = renderSetup({ projectsOn: false });
    expect(await screen.findByText('Switch Projects on first.')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Turn construction on' })).toBeNull();
    const reads = w.sent().length;
    org.projectsOn = true;
    await setProjects(true);
    expect(await screen.findByRole('checkbox', { name: 'Turn construction on' })).toBeInTheDocument();
    expect(screen.queryByText('Switch Projects on first.')).toBeNull();
    expect(w.sent()).toHaveLength(reads);
  });
});

describe('switching off (AM-488 A)', () => {
  it('the setup goes, with the sentence that nothing is deleted', async () => {
    const user = userEvent.setup();
    renderSetup();
    await screen.findByRole('region', { name: 'People' });
    await user.click(screen.getByRole('checkbox', { name: 'Turn construction on' }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Construction is switched off.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'People' })).toBeNull();
    expect(screen.getByText(/Switching construction off deletes nothing\./)).toBeInTheDocument();
    expect(org.persons).toHaveLength(1);
  });
});

describe('privacy and typed text when the tab is left (AM-488 A 8, A 9)', () => {
  it('leaving the tab drops a cost from the page; coming back reads it again; nothing in an address or the store', async () => {
    const user = userEvent.setup();
    const { store } = renderSetup();
    // CON-1c: her row shows the cost with no press.
    expect(await within(await screen.findByRole('region', { name: 'People' })).findByText('$68.37 an hour')).toBeInTheDocument();
    const reads = w.sent().filter((s) => s.includes('/rates/')).length;
    await user.click(tab('Projects'));
    expect(screen.queryByText(/68\.37/)).toBeNull();
    expect(JSON.stringify(store.getState())).not.toContain('68.37');
    expect(location().textContent).not.toMatch(/68|Dana/);
    await user.click(tab('Construction'));
    expect(await within(await screen.findByRole('region', { name: 'People' })).findByText('$68.37 an hour')).toBeInTheDocument();
    expect(w.sent().filter((s) => s.includes('/rates/')).length).toBeGreaterThan(reads);
  });

  it('something typed and not saved, then another tab: dropped, as on every other tab (the panel closes)', async () => {
    const user = userEvent.setup();
    renderSetup();
    await user.type(within(await screen.findByRole('form', { name: 'Add a person' })).getByLabelText('Name'), 'Ari Cole');
    await user.click(tab('Projects'));
    await user.click(tab('Construction'));
    await screen.findByRole('region', { name: 'People' });
    expect(screen.queryByDisplayValue('Ari Cole')).toBeNull();
    expect(w.sent().filter((s) => !s.startsWith('GET'))).toEqual([]);
  });
});

describe('the tab bar (AM-488 B)', () => {
  it('from 640 px the tabs wrap onto a second line; below they scroll sideways (class contract: jsdom has no layout)', async () => {
    renderSetup({ path: '/settings' });
    await waitFor(() => expect(tabs()).toEqual(OWNER_TABS));
    const classes = tabBar().className.split(' ');
    expect(classes).toEqual(expect.arrayContaining(['flex', 'overflow-x-auto', 'sm:flex-wrap', 'sm:overflow-x-visible']));
    for (const button of within(tabBar()).getAllByRole('button')) expect(button.className).toContain('whitespace-nowrap');
  });
});

// CON-1 screens — DENY first (AM-453, AM-428 ruling 3). The card in
// Settings → Projects and the page /accounting/construction/setup are the
// OWNER's, and only when the settings answer says available: true (a missing
// key is false); the page also needs construction on. For each case: what is
// shown, and exactly which construction calls are made.
import { screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { makeTestStore, renderSetup, wireApi, type ApiMock, type Wired } from '@/test/constructionHarness';
import { emptyOrg, seedPerson, seedPersonRate } from '@/test/constructionStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

const SETTINGS_READ = 'GET /settings/';
let w: Wired;
beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireApi(mock, () => h.org.activeOrgId);
  w.stub.orgs['org-1'] = emptyOrg();
  // A rate exists, so a rate could leak if a guard failed.
  const p = seedPerson(w.stub.orgs['org-1'], { full_name: 'Dana Ruiz', phone: '+16045550101', email: 'dana@example.com' });
  seedPersonRate(w.stub.orgs['org-1'], p.id, '68.37');
});

const settle = () => new Promise((r) => setTimeout(r, 20));
const card = () => screen.queryByRole('heading', { name: 'Construction' });
const pageTitle = () => screen.queryByRole('heading', { level: 1, name: 'Construction setup' });

const asRole = (role: string) => {
  h.org.activeRole = role;
  w.stub.orgs['org-1'].role = role;
};

describe('DENY: the card in Settings → Projects', () => {
  for (const role of ['accountant', 'reviewer']) {
    it(`an ${role}: no card, no word, and no construction call at all`, async () => {
      asRole(role);
      renderSetup({ path: '/settings', store: makeTestStore(true, role) });
      await settle();
      expect(card()).not.toBeInTheDocument();
      expect(document.body.textContent).not.toMatch(/onstruction/);
      expect(w.sent()).toEqual([]);
    });
  }

  it('a member with no role: no card and no call', async () => {
    h.org.activeRole = null;
    renderSetup({ path: '/settings' });
    await settle();
    expect(card()).not.toBeInTheDocument();
    expect(w.sent()).toEqual([]);
  });

  it('an owner whose business is not available: no card; the one call is the settings read', async () => {
    w.stub.orgs['org-1'].settings = { ...w.stub.orgs['org-1'].settings!, available: false, enabled: false };
    renderSetup({ path: '/settings' });
    await waitFor(() => expect(w.sent()).toEqual([SETTINGS_READ]));
    await settle();
    expect(card()).not.toBeInTheDocument();
    expect(document.body.textContent).toBe('/settings');
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner whose server answer has no "available" key (before CON-2): no card, even with construction on', async () => {
    w.stub.orgs['org-1'].sendsAvailable = false;
    renderSetup({ path: '/settings' });
    await waitFor(() => expect(w.sent()).toEqual([SETTINGS_READ]));
    await settle();
    expect(card()).not.toBeInTheDocument();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner with no settings row (the defaults, available false): no card', async () => {
    w.stub.orgs['org-1'].settings = null;
    renderSetup({ path: '/settings' });
    await waitFor(() => expect(w.sent()).toEqual([SETTINGS_READ]));
    await settle();
    expect(card()).not.toBeInTheDocument();
  });

  it('a failed settings read: no card, nothing else asked', async () => {
    w.stub.orgs['org-1'].tier2 = false;
    renderSetup({ path: '/settings' });
    await waitFor(() => expect(w.sent()).toEqual([SETTINGS_READ]));
    await settle();
    expect(card()).not.toBeInTheDocument();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner, available, construction off: the card with the switch, no link; only the settings read', async () => {
    w.stub.orgs['org-1'].settings = { ...w.stub.orgs['org-1'].settings!, enabled: false };
    renderSetup({ path: '/settings' });
    expect(await screen.findByRole('heading', { name: 'Construction' })).toBeInTheDocument();
    expect(screen.getByText('Construction is off.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Turn construction on' })).not.toBeChecked();
    expect(screen.queryByRole('link', { name: 'Open construction setup' })).not.toBeInTheDocument();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner, available, Projects off and construction off: the card says to switch Projects on first, no switch', async () => {
    w.stub.orgs['org-1'].settings = { ...w.stub.orgs['org-1'].settings!, enabled: false };
    renderSetup({ path: '/settings', projectsOn: false });
    expect(await screen.findByText('Switch Projects on first, in the card above. Then you can switch construction on.')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Turn construction on' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open construction setup' })).not.toBeInTheDocument();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner, available and on: the card with the switch and the link; still only the settings read', async () => {
    renderSetup({ path: '/settings' });
    expect(await screen.findByRole('link', { name: 'Open construction setup' })).toHaveAttribute('href', '/accounting/construction/setup');
    expect(screen.getByRole('checkbox', { name: 'Turn construction on' })).toBeChecked();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });
});

describe('DENY: the page /accounting/construction/setup', () => {
  const expectSentAway = async () => {
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/dashboard'));
    expect(pageTitle()).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('68.37');
    expect(document.body.textContent).not.toContain('Dana Ruiz');
  };

  for (const role of ['accountant', 'reviewer']) {
    it(`an ${role} goes to /dashboard at once, with no construction call`, async () => {
      asRole(role);
      renderSetup({ store: makeTestStore(true, role) });
      // Never a flash of the page: the first render already navigates.
      expect(pageTitle()).not.toBeInTheDocument();
      await expectSentAway();
      await settle();
      expect(w.sent()).toEqual([]);
    });
  }

  it('a user without Tier 2 goes to /dashboard with no call', async () => {
    w.stub.orgs['org-1'].tier2 = false;
    renderSetup({ store: makeTestStore(false, 'owner') });
    await expectSentAway();
    await settle();
    expect(w.sent()).toEqual([]);
  });

  it('an owner whose business is not available: the loader, then /dashboard; only the settings read', async () => {
    w.stub.orgs['org-1'].settings = { ...w.stub.orgs['org-1'].settings!, available: false };
    renderSetup();
    expect(pageTitle()).not.toBeInTheDocument();
    await expectSentAway();
    await settle();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner with no "available" key in the answer: /dashboard; only the settings read', async () => {
    w.stub.orgs['org-1'].sendsAvailable = false;
    renderSetup();
    await expectSentAway();
    await settle();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner with construction off: /dashboard; only the settings read', async () => {
    w.stub.orgs['org-1'].settings = { ...w.stub.orgs['org-1'].settings!, enabled: false };
    renderSetup();
    await expectSentAway();
    await settle();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner with Projects off and construction off: /dashboard; only the settings read', async () => {
    w.stub.orgs['org-1'].projectsOn = false;
    w.stub.orgs['org-1'].settings = { ...w.stub.orgs['org-1'].settings!, enabled: false };
    renderSetup({ projectsOn: false });
    await expectSentAway();
    await settle();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('while the settings are read only the loader shows, never the page', async () => {
    const release = w.holdNext('GET', (u) => u.endsWith('/settings/'));
    renderSetup();
    await waitFor(() => expect(w.sent()).toEqual([SETTINGS_READ]));
    expect(pageTitle()).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent('/accounting/construction/setup');
    release();
    expect(await screen.findByRole('heading', { level: 1, name: 'Construction setup' })).toBeInTheDocument();
  });

  it('the owner, available and on: the page, and its reads are the settings and the five lists', async () => {
    renderSetup();
    expect(await screen.findByRole('heading', { level: 1, name: 'Construction setup' })).toBeInTheDocument();
    await waitFor(() => expect(w.sent()).toHaveLength(6));
    expect([...w.sent()].sort()).toEqual(
      [
        SETTINGS_READ,
        'GET /persons/?page=1&page_size=200',
        'GET /crews/?page=1&page_size=200',
        'GET /machines/?page=1&page_size=200',
        'GET /work-types/?page=1&page_size=200',
        'GET /areas/?page=1&page_size=200',
      ].sort(),
    );
  });
});

// CON-1 screens — DENY first (AM-453, AM-428 ruling 3; AM-488). The tab
// Settings → Construction is the OWNER's, and only when the settings answer
// says available: true (a missing key is false); the old address
// /accounting/construction/setup leads there for the owner who may see it and
// to /dashboard for everybody else. For each case: what is shown, and exactly
// which construction calls are made.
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
// AM-488: the tab's own heading, or its button in the tab bar.
const card = () => screen.queryByRole('heading', { name: 'Construction' }) ?? screen.queryByRole('button', { name: 'Construction' });
const pageTitle = () => screen.queryByRole('heading', { level: 2, name: 'Construction' });
const TAB = '/settings?tab=construction';
// The page's words, without the address the test itself draws (Location).
const pageText = () => (document.body.textContent ?? '').replace(screen.getByTestId('location').textContent ?? '', '');
// AM-491 F-14: nothing seeded reaches the page: no name, cost, phone or e-mail.
const expectNoSeed = () => {
  const text = pageText();
  for (const leak of [/Dana/, /Ruiz/, /68\.37/, /604/, /555/, /dana@/i]) expect(text).not.toMatch(leak);
};
const OLD = '/accounting/construction/setup';

const asRole = (role: string) => {
  h.org.activeRole = role;
  w.stub.orgs['org-1'].role = role;
};

describe('DENY: the Construction tab in Settings', () => {
  for (const role of ['accountant', 'reviewer']) {
    it(`an ${role}: no card, no word, and no construction call at all`, async () => {
      asRole(role);
      renderSetup({ path: TAB, store: makeTestStore(true, role) });
      await settle();
      expect(card()).not.toBeInTheDocument();
      expect(pageText()).not.toMatch(/onstruction/);
      expectNoSeed();
      expect(w.sent()).toEqual([]);
    });
  }

  it('a member with no role: no card and no call', async () => {
    h.org.activeRole = null;
    renderSetup({ path: TAB });
    await settle();
    expect(card()).not.toBeInTheDocument();
    expect(w.sent()).toEqual([]);
  });

  it('an owner whose business is not available: no card; the one call is the settings read', async () => {
    w.stub.orgs['org-1'].settings = { ...w.stub.orgs['org-1'].settings!, available: false, enabled: false };
    renderSetup({ path: TAB });
    await waitFor(() => expect(w.sent()).toEqual([SETTINGS_READ]));
    await settle();
    expect(card()).not.toBeInTheDocument();
    expect(pageText()).not.toMatch(/onstruction/);
    expectNoSeed();
    expect(screen.getByRole('button', { name: 'Business profile' })).toHaveClass('border-[var(--color-primary)]');
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner whose server answer has no "available" key (before CON-2): no card, even with construction on', async () => {
    w.stub.orgs['org-1'].sendsAvailable = false;
    renderSetup({ path: TAB });
    await waitFor(() => expect(w.sent()).toEqual([SETTINGS_READ]));
    await settle();
    expect(card()).not.toBeInTheDocument();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner with no settings row (the defaults, available false): no card', async () => {
    w.stub.orgs['org-1'].settings = null;
    renderSetup({ path: TAB });
    await waitFor(() => expect(w.sent()).toEqual([SETTINGS_READ]));
    await settle();
    expect(card()).not.toBeInTheDocument();
  });

  it('a failed settings read: no card, nothing else asked', async () => {
    w.stub.orgs['org-1'].tier2 = false;
    renderSetup({ path: TAB });
    await waitFor(() => expect(w.sent()).toEqual([SETTINGS_READ]));
    await settle();
    expect(card()).not.toBeInTheDocument();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner, available, construction off: the tab with the switch, no setup; only the settings read', async () => {
    w.stub.orgs['org-1'].settings = { ...w.stub.orgs['org-1'].settings!, enabled: false };
    renderSetup({ path: TAB });
    expect(await screen.findByRole('heading', { name: 'Construction' })).toBeInTheDocument();
    expect(screen.getByText('Construction is off.')).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Turn construction on' })).not.toBeChecked();
    expect(screen.queryByRole('region', { name: 'People' })).not.toBeInTheDocument();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner, available, Projects off and construction off: the tab says to switch Projects on first, no switch', async () => {
    w.stub.orgs['org-1'].settings = { ...w.stub.orgs['org-1'].settings!, enabled: false };
    renderSetup({ path: TAB, projectsOn: false });
    expect(await screen.findByText('Switch Projects on first.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open the Projects tab' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Turn construction on' })).not.toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'People' })).not.toBeInTheDocument();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner, available and on: the tab with the switch and the setup; the settings read and the five lists', async () => {
    renderSetup({ path: TAB });
    expect(await screen.findByRole('region', { name: 'People' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Turn construction on' })).toBeChecked();
    // CON-1c (AM-489 B): + one cost read per person (Dana).
    await waitFor(() => expect(w.sent()).toHaveLength(7));
    expect([...w.sent()].sort()).toEqual(
      [
        SETTINGS_READ,
        `GET /persons/${w.stub.orgs['org-1'].persons[0].id}/rates/`,
        'GET /persons/?page=1&page_size=200',
        'GET /crews/?page=1&page_size=200',
        'GET /machines/?page=1&page_size=200',
        'GET /work-types/?page=1&page_size=200',
        'GET /areas/?page=1&page_size=200',
      ].sort(),
    );
  });
});

describe('DENY: the old address /accounting/construction/setup (AM-488 A 3)', () => {
  const expectSentAway = async () => {
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/dashboard'));
    expect(pageTitle()).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain('68.37');
    expect(document.body.textContent).not.toContain('Dana Ruiz');
  };

  for (const role of ['accountant', 'reviewer']) {
    it(`an ${role} goes to /dashboard at once, with no construction call`, async () => {
      asRole(role);
      renderSetup({ path: OLD, store: makeTestStore(true, role) });
      // Never a flash of the page: the first render already navigates.
      expect(pageTitle()).not.toBeInTheDocument();
      await expectSentAway();
      await settle();
      expect(w.sent()).toEqual([]);
    });
  }

  it('a user without Tier 2 goes to /dashboard with no call', async () => {
    w.stub.orgs['org-1'].tier2 = false;
    renderSetup({ path: OLD, store: makeTestStore(false, 'owner') });
    await expectSentAway();
    await settle();
    expect(w.sent()).toEqual([]);
  });

  it('an owner whose business is not available: the loader, then /dashboard; only the settings read', async () => {
    w.stub.orgs['org-1'].settings = { ...w.stub.orgs['org-1'].settings!, available: false };
    renderSetup({ path: OLD });
    expect(pageTitle()).not.toBeInTheDocument();
    await expectSentAway();
    await settle();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner with no "available" key in the answer: /dashboard; only the settings read', async () => {
    w.stub.orgs['org-1'].sendsAvailable = false;
    renderSetup({ path: OLD });
    await expectSentAway();
    await settle();
    expect(w.sent()).toEqual([SETTINGS_READ]);
  });

  it('an owner with construction off: the tab (he may see it); the page\'s read and the tab\'s read', async () => {
    w.stub.orgs['org-1'].settings = { ...w.stub.orgs['org-1'].settings!, enabled: false };
    renderSetup({ path: OLD });
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(TAB));
    expect(await screen.findByRole('checkbox', { name: 'Turn construction on' })).not.toBeChecked();
    await settle();
    expect(w.sent()).toEqual([SETTINGS_READ, SETTINGS_READ]);
  });

  it('an owner with Projects off and construction off: the tab says "Switch Projects on first."', async () => {
    w.stub.orgs['org-1'].projectsOn = false;
    w.stub.orgs['org-1'].settings = { ...w.stub.orgs['org-1'].settings!, enabled: false };
    renderSetup({ path: OLD, projectsOn: false });
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(TAB));
    expect(await screen.findByText('Switch Projects on first.')).toBeInTheDocument();
    await settle();
    expect(w.sent()).toEqual([SETTINGS_READ, SETTINGS_READ]);
  });

  it('while the settings are read only the loader shows; then the tab, by replace', async () => {
    const release = w.holdNext('GET', (u) => u.endsWith('/settings/'));
    renderSetup({ path: OLD });
    await waitFor(() => expect(w.sent()).toEqual([SETTINGS_READ]));
    expect(pageTitle()).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(OLD);
    release();
    expect(await screen.findByRole('heading', { level: 2, name: 'Construction' })).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(TAB);
  });

  it('the owner, available and on: the tab; the old page\'s settings read, then one settings read and the five lists', async () => {
    renderSetup({ path: OLD });
    expect(await screen.findByRole('region', { name: 'People' })).toBeInTheDocument();
    // CON-1c (AM-489 B): + one cost read per person (Dana).
    await waitFor(() => expect(w.sent()).toHaveLength(8));
    expect(w.sent()[0]).toBe(SETTINGS_READ);
    expect([...w.sent()].slice(1).sort()).toEqual(
      [
        SETTINGS_READ,
        `GET /persons/${w.stub.orgs['org-1'].persons[0].id}/rates/`,
        'GET /persons/?page=1&page_size=200',
        'GET /crews/?page=1&page_size=200',
        'GET /machines/?page=1&page_size=200',
        'GET /work-types/?page=1&page_size=200',
        'GET /areas/?page=1&page_size=200',
      ].sort(),
    );
  });
});

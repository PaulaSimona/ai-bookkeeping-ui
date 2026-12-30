// CON-1 screens — PRIVATE. A planted rate (68.37), phone and e-mail, and
// every value the owner types (R-21: the new rate 70.15, a new phone, and the
// phone and e-mail of a person ADDED in the test), are searched for in localStorage, sessionStorage, every address the screens
// asked for and the router's location, every console line, the Sentry
// client, the document title and the Redux store, after the owner has used
// every part of the page that shows or sends them. Leaving the page drops
// the rates: no store holds them, and coming back reads them again.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Sentry from '@sentry/react';
import api from '@/utils/api';
import { renderSetup, wireApi, type ApiMock, type Wired } from '@/test/constructionHarness';
import { emptyOrg, seedCrew, seedMachine, seedPerson, seedPersonRate } from '@/test/constructionStub';

// CON-1D (AM-549 B): a crew stands as a closed row at first; its row opens it.
const openCrew = async (name: string) => {
  const card = await screen.findByRole('listitem', { name });
  await userEvent.click(within(card).getByRole('button', { expanded: false }));
};

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock('@sentry/react', () => ({
  captureException: vi.fn(),
  captureMessage: vi.fn(),
  addBreadcrumb: vi.fn(),
  setContext: vi.fn(),
  setExtra: vi.fn(),
  setTag: vi.fn(),
  setUser: vi.fn(),
  init: vi.fn(),
}));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

const RATE = '68.37';
const PHONE = '+16045550101';
const PHONE_TYPED = '604 555 0199';
const EMAIL = 'dana.ruiz@example.com';
const RATE_TYPED = '70.15';
const NEW_NAME = 'Ana Novak';
const NEW_PHONE_TYPED = '778 555 0142';
const NEW_EMAIL = 'ana.novak@example.com';
const PLANTED = [
  RATE, '68,37', PHONE, '6045550101', '604-555-0101', EMAIL, 'dana.ruiz',
  RATE_TYPED, '70,15', PHONE_TYPED, '6045550199', '604-555-0199',
  NEW_PHONE_TYPED, '+17785550142', '7785550142', '778-555-0142', NEW_EMAIL, 'ana.novak',
];
// X7: no name in an address, the title, storage, a console line or the store
// (encoded as an address would carry it, too).
const NAMES = ['Dana Ruiz', 'Sam Lee', NEW_NAME, 'Ruiz', 'Novak'].flatMap((n) => [n, encodeURIComponent(n), n.split(' ').join('+')]);

let w: Wired;
const consoleLines: string[] = [];
beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  localStorage.clear();
  sessionStorage.clear();
  consoleLines.length = 0;
  for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      consoleLines.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a) ?? String(a))).join(' '));
    });
  }
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireApi(mock, () => h.org.activeOrgId);
  const org = emptyOrg();
  w.stub.orgs['org-1'] = org;
  const dana = seedPerson(org, { full_name: 'Dana Ruiz', phone: PHONE, email: EMAIL, text_consent: true, office_roles: ['estimator'] });
  seedPersonRate(org, dana.id, RATE);
  const sam = seedPerson(org, { full_name: 'Sam Lee', phone: '+16045550102', email: 'sam@example.com' });
  seedPersonRate(org, sam.id, '41.20');
  seedCrew(org, 'Paving', [[dana, 'foreman'], [sam, 'operator', 'Paver']]);
  seedMachine(org, 'CAT 320 excavator', 'owned', RATE, ['320']);
});
afterEach(() => vi.restoreAllMocks());

const leaks = (where: string, text: string) =>
  [...PLANTED, ...NAMES].filter((p) => text.includes(p)).map((p) => `${where}: ${p}`);

const storageText = (s: Storage) => {
  const out: string[] = [];
  for (let i = 0; i < s.length; i += 1) {
    const key = s.key(i)!;
    out.push(`${key}=${s.getItem(key)}`);
  }
  return out.join('\n');
};

describe('PRIVATE: a rate, a phone and an e-mail go nowhere but the page', () => {
  it('after reading and writing every one of them, none is in storage, an address, a console line, Sentry, the title or the store', async () => {
    const user = userEvent.setup();
    const { store, unmount } = renderSetup();
    await screen.findByRole('heading', { level: 2, name: 'Construction' });

    // The crew's cost (68.37 + 41.20), a machine's rate, a person's rate and contact.
    await openCrew('Paving');
    expect(await screen.findByText('$109.57')).toBeInTheDocument();
    // CON-1c (AM-489 B): the row shows the cost with no press.
    const danaId = w.stub.orgs['org-1'].persons[0].id;
    const danaRow = document.getElementById(`person-${danaId}`) as HTMLElement;
    expect(await within(danaRow).findByText(`$${RATE} an hour`)).toBeInTheDocument();
    // A new cost (from today) and a new phone, sent by ONE Save of her box.
    await user.click(screen.getByRole('button', { name: 'Edit Dana Ruiz' }));
    const details = screen.getByRole('form', { name: 'Edit Dana Ruiz' });
    await user.clear(within(details).getByLabelText('Cost per hour'));
    await user.type(within(details).getByLabelText('Cost per hour'), RATE_TYPED);
    expect(within(details).getByLabelText('From today')).toBeChecked();
    await user.clear(within(details).getByLabelText('Phone'));
    await user.type(within(details).getByLabelText('Phone'), PHONE_TYPED);
    await user.click(within(details).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(w.sent().filter((x) => !x.startsWith('GET'))).toEqual([`PATCH /persons/${danaId}/`, `POST /persons/${danaId}/rates/`]));
    expect(await within(danaRow).findByText(`$${RATE_TYPED} an hour`)).toBeInTheDocument();
    // CON-1c: the equipment row shows its cost with no press.
    await screen.findAllByText(`$${RATE} an hour`);
    // A person added with a phone and an e-mail of their own.
    const add = screen.getByRole('form', { name: 'Add a person' });
    await user.type(within(add).getByLabelText('Name'), NEW_NAME);
    await user.type(within(add).getByLabelText('Phone'), NEW_PHONE_TYPED);
    await user.type(within(add).getByLabelText('E-mail'), NEW_EMAIL);
    await user.click(within(add).getByRole('button', { name: 'Add the person' }));
    await user.click(await screen.findByRole('button', { name: `Edit ${NEW_NAME}` }));
    expect(within(screen.getByRole('form', { name: `Edit ${NEW_NAME}` })).getByLabelText('Phone')).toHaveValue('778-555-0142');

    const found = [
      ...leaks('localStorage', storageText(localStorage)),
      ...leaks('sessionStorage', storageText(sessionStorage)),
      ...w.addresses().flatMap((a) => leaks('address', a)),
      ...leaks('location', `${window.location.href} ${screen.getByTestId('location').textContent}`),
      ...consoleLines.flatMap((l) => leaks('console', l)),
      ...leaks('title', document.title),
      ...leaks('store', JSON.stringify(store.getState())),
    ];
    expect(found).toEqual([]);
    for (const fn of Object.values(Sentry)) {
      if (typeof fn === 'function' && 'mock' in fn) expect(fn).not.toHaveBeenCalled();
    }
    // The values did travel, in request bodies only.
    expect(JSON.stringify(w.stub.calls)).toContain(RATE_TYPED);
    expect(JSON.stringify(w.stub.calls)).toContain(NEW_EMAIL);

    // Leaving the page: nothing kept; coming back reads the rates again.
    unmount();
    expect(JSON.stringify(store.getState())).not.toContain(RATE);
    const ratesReadsBefore = w.sent().filter((s) => s.includes('/rates/')).length;
    renderSetup({ store });
    await screen.findByRole('heading', { level: 2, name: 'Construction' });
    const again = (await screen.findByRole('button', { name: 'Edit Dana Ruiz' })).closest('li') as HTMLElement;
    await within(again).findByText('$70.15 an hour');
    expect(w.sent().filter((s) => s.includes('/rates/')).length).toBeGreaterThan(ratesReadsBefore);
  });

  it('nobody but the owner gets a rate: an accountant on the page makes no call and sees no figure', async () => {
    h.org.activeRole = 'accountant';
    w.stub.orgs['org-1'].role = 'accountant';
    const { store } = renderSetup({ path: '/accounting/construction/setup', store: (await import('@/test/constructionHarness')).makeTestStore(true, 'accountant') });
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/dashboard'));
    expect(w.sent()).toEqual([]);
    expect(document.body.textContent).not.toContain(RATE);
    expect(JSON.stringify(store.getState())).not.toContain(RATE);
  });

  it('the stub keeps the server\'s rule: a non-owner asking for a rate is refused', () => {
    w.stub.orgs['org-1'].role = 'accountant';
    const personId = w.stub.orgs['org-1'].persons[0].id;
    const answer = w.stub.handle('GET', `/api/accounting/construction/persons/${personId}/rates/`);
    expect(answer.status).toBe(403);
    expect(JSON.stringify(answer.data)).not.toContain(RATE);
  });
});

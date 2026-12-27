// S98 G61 (AM-447): the signed-in frame on a phone. Under 768 px the menu is a
// drawer behind a button; from 768 px up nothing changes. jsdom applies no
// CSS, so width-dependent showing and hiding is pinned here by its class
// contract (every new class is not-print:max-md:, every new element hidden
// unless that variant shows it) and was
// measured in a real browser for the report.
//
// Deliberately no import from ./PhoneMenu: on the parent commit this file then
// loads, and every new behaviour fails by assertion, one test at a time.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter, Outlet, Route, Routes, useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { makeStore } from '@/store/store';
import { setInProgress, setUser } from '@/store/features/authSlice';
import { OrgProvider } from '@/context/OrgContext';
import { ProjectSettingsContext, type ProjectSettingsValue } from '@/hooks/useProjectSettings';
import { AppShell } from './AppShell';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
  revokeRefreshToken: vi.fn(),
}));

const get = api.get as unknown as Mock<(url: string) => Promise<unknown>>;

const MENU_ID = 'app-menu';
// Screen only (not-print:): paper is narrower than 768 px and must print as before.
const CLOSED = ['not-print:max-md:invisible', 'not-print:max-md:-translate-x-full'];
const OPEN = 'not-print:max-md:translate-x-0';
// The <aside>'s classes on the parent commit, unchanged from 768 px up.
const ASIDE_BASE = ['flex', 'flex-col', 'w-60', 'h-screen', 'bg-[#0A1628]', 'shrink-0'];

const projects = (on: boolean): ProjectSettingsValue => ({
  settings: { projects_enabled: on, projects_tracking_from: on ? '2026-01-01' : null, projects_on: on },
  projectsOn: on,
  isLoading: false,
  error: null,
  refetch: vi.fn(),
  save: vi.fn(),
});

type Kind = 'tier1' | 'owner2' | 'accountant';
const MEMBERSHIPS: Record<Kind, Array<{ org_id: string; org_name: string; role: string }>> = {
  tier1: [],
  owner2: [{ org_id: 'org-1', org_name: 'Acme Ltd', role: 'owner' }],
  accountant: [
    { org_id: 'org-a', org_name: 'Alder Plumbing', role: 'accountant' },
    { org_id: 'org-b', org_name: 'Birch Dental', role: 'accountant' },
  ],
};

let nav: NavigateFunction | null = null;
let where = '';
const Probe = () => {
  nav = useNavigate();
  const loc = useLocation();
  where = loc.pathname;
  return <p>page {loc.pathname}</p>;
};
const Frame = () => (
  <AppShell>
    <Outlet />
  </AppShell>
);

const renderShell = async (kind: Kind, path = '/support', opts: { entries?: string[] } = {}) => {
  const store = makeStore();
  store.dispatch(
    setUser({
      user: {
        email: 'olga@example.test',
        first_name: 'Olga',
        has_tier2: kind !== 'tier1',
        memberships: MEMBERSHIPS[kind],
      },
    }),
  );
  store.dispatch(setInProgress(false));
  const entries = opts.entries ?? [path];
  const view = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={entries} initialIndex={entries.length - 1}>
        <OrgProvider>
          <ProjectSettingsContext.Provider value={projects(true)}>
            <Routes>
              <Route element={<Frame />}>
                <Route path="*" element={<Probe />} />
              </Route>
            </Routes>
          </ProjectSettingsContext.Provider>
        </OrgProvider>
      </MemoryRouter>
    </Provider>,
  );
  // The staff entry point asks once who the user is; wait for it to settle.
  await waitFor(() => expect(get).toHaveBeenCalledWith('/api/accounting/staff/me/'));
  await waitFor(() => expect(get.mock.results[0].type).toBe('return'));
  return view;
};

const frame = (c: HTMLElement) => c.querySelector('div.flex.h-screen') as HTMLElement;
const aside = () => document.getElementById(MENU_ID) as HTMLElement;
const menuButton = () => screen.getByRole('button', { name: 'Open menu' });
const mainEl = () => document.querySelector('main') as HTMLElement;
const bar = () => screen.getByTestId('phone-menu-bar');
const layer = () => screen.queryByTestId('menu-layer');

const expectClosed = () => {
  expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
  for (const cls of CLOSED) expect(aside()).toHaveClass(cls);
  expect(aside()).not.toHaveClass(OPEN);
  expect(layer()).toBeNull();
  expect(mainEl()).not.toHaveAttribute('inert');
  expect(bar()).not.toHaveAttribute('inert');
};
const expectOpen = () => {
  expect(menuButton()).toHaveAttribute('aria-expanded', 'true');
  expect(aside()).toHaveClass(OPEN);
  for (const cls of CLOSED) expect(aside()).not.toHaveClass(cls);
  expect(layer()).not.toBeNull();
};
const openMenu = () => fireEvent.click(menuButton());

beforeEach(() => {
  get.mockReset();
  get.mockResolvedValue({ status: 404, data: {} });
  nav = null;
  where = '';
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('G61: the phone menu opens', () => {
  it('is closed when a page loads: the button says so, the drawer is out of view and invisible', async () => {
    await renderShell('owner2');

    const button = menuButton();
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(button).toHaveAttribute('aria-controls', MENU_ID);
    expect(aside().tagName).toBe('ASIDE');
    expectClosed();
  });

  it('opens from the button: drawer in view, the dark layer, focus on "Close menu", the page behind inert and still', async () => {
    await renderShell('owner2');

    openMenu();

    expectOpen();
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveFocus();
    expect(aside()).toContainElement(screen.getByRole('button', { name: 'Close menu' }));
    expect(mainEl()).toHaveAttribute('inert');
    expect(bar()).toHaveAttribute('inert');
    expect(mainEl()).toHaveClass('not-print:max-md:overflow-hidden');
  });

  it('keeps Tab inside the open drawer, both ways', async () => {
    await renderShell('owner2');
    const user = userEvent.setup();
    await user.click(menuButton());
    const close = screen.getByRole('button', { name: 'Close menu' });
    const logout = within(aside()).getByRole('button', { name: 'Log out' });
    expect(close).toHaveFocus();

    await user.tab({ shift: true });
    expect(logout).toHaveFocus();
    await user.tab();
    expect(close).toHaveFocus();
  });
});

describe('G61: every way of closing the phone menu', () => {
  it('the close button: closed, focus back on the menu button', async () => {
    await renderShell('owner2');
    openMenu();

    fireEvent.click(screen.getByRole('button', { name: 'Close menu' }));

    expectClosed();
    expect(menuButton()).toHaveFocus();
  });

  it('the dark layer: closed, focus back on the menu button', async () => {
    await renderShell('owner2');
    openMenu();

    fireEvent.click(layer() as HTMLElement);

    expectClosed();
    expect(menuButton()).toHaveFocus();
  });

  it('Escape: closed, focus back on the menu button', async () => {
    await renderShell('owner2');
    openMenu();

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });

    expectClosed();
    expect(menuButton()).toHaveFocus();
  });

  it('a menu link to another page: closed on the new page', async () => {
    await renderShell('owner2', '/support');
    openMenu();

    fireEvent.click(within(aside()).getByRole('link', { name: 'Ledger' }));

    expect(where).toBe('/accounting/ledger');
    expectClosed();
  });

  it('the link of the page one is on: closed, same page', async () => {
    await renderShell('owner2', '/support');
    openMenu();

    fireEvent.click(within(aside()).getByRole('link', { name: 'Support' }));

    expect(where).toBe('/support');
    expectClosed();
  });

  it('Back: closed, on the page before', async () => {
    await renderShell('owner2', '/support', { entries: ['/settings', '/support'] });
    openMenu();
    expectOpen();

    act(() => (nav as NavigateFunction)(-1));

    expect(where).toBe('/settings');
    expectClosed();
  });

  it('the screen becoming 768 px or wider: closed; narrower again changes nothing', async () => {
    const listeners: Array<() => void> = [];
    const mq = {
      matches: false,
      media: '(min-width: 48rem)',
      addEventListener: (_: string, l: () => void) => listeners.push(l),
      removeEventListener: vi.fn(),
    };
    const matchMedia = vi.fn(() => mq);
    vi.stubGlobal('matchMedia', matchMedia);
    await renderShell('owner2');
    expect(matchMedia).toHaveBeenCalledWith('(min-width: 48rem)');
    openMenu();

    act(() => listeners.forEach((l) => l()));
    expectOpen();

    mq.matches = true;
    act(() => listeners.forEach((l) => l()));
    expectClosed();
  });

  it('choosing a client in the accountant list leaves it open', async () => {
    await renderShell('accountant', '/accountant/ledger');
    openMenu();

    // The switcher card ("Select a client · +1 other client"), then a client.
    fireEvent.click(within(aside()).getByRole('button', { name: /other client/ }));
    fireEvent.click(within(aside()).getByRole('button', { name: 'Birch Dental' }));

    expect(within(aside()).getByRole('button', { name: /^Birch Dental/ })).toHaveTextContent('+1 other client');
    expect(where).toBe('/accountant/ledger');
    expectOpen();
  });

  it('Escape while closed changes nothing: no focus moves, nothing opens', async () => {
    await renderShell('owner2');
    const support = within(aside()).getByRole('link', { name: 'Support' });
    support.focus();

    fireEvent.keyDown(support, { key: 'Escape' });

    expect(support).toHaveFocus();
    expectClosed();
  });

  it('opened again after a close: focus goes into the drawer again', async () => {
    await renderShell('owner2');
    openMenu();
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Escape' });
    expect(menuButton()).toHaveFocus();

    openMenu();

    expectOpen();
    expect(screen.getByRole('button', { name: 'Close menu' })).toHaveFocus();
  });

  it('loading a page never opens it, nor does moving between pages while closed', async () => {
    await renderShell('tier1', '/dashboard');
    expectClosed();

    fireEvent.click(within(aside()).getByRole('link', { name: 'Documents' }));

    expect(where).toBe('/documents');
    expectClosed();
  });
});

describe('G61: one menu, the same calls, the same links', () => {
  it('mounts the menu once: one <aside>, one "Log out", each link once, one staff/me call', async () => {
    const { container } = await renderShell('owner2');

    expect(container.querySelectorAll('aside')).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: 'Log out' })).toHaveLength(1);
    const hrefs = screen.getAllByRole('link').map((a) => a.getAttribute('href'));
    expect(new Set(hrefs).size).toBe(hrefs.length);
    expect(get.mock.calls.map(([url]) => url)).toEqual(['/api/accounting/staff/me/']);
  });

  it.each([
    [
      'tier1' as Kind,
      [
        ['Dashboard', '/dashboard'], ['Documents', '/documents'], ['Workbook', '/workbook'], ['Reports', '/reports'],
        ['Settings', '/settings'], ['FAQ', '/faq'], ['Feedback', '/feedback'], ['Support', '/support'],
      ],
    ],
    [
      'owner2' as Kind,
      [
        ['Dashboard', '/accounting/dashboard'], ['Documents', '/accounting/documents'], ['Ledger', '/accounting/ledger'],
        ['Clients', '/accounting/clients'], ['Suppliers', '/accounting/suppliers'], ['Invoices', '/accounting/invoices'],
        ['Projects', '/accounting/projects'], ['Reports', '/accounting/reports'], ['Taxes', '/accounting/taxes'],
        ['Bank Transactions', '/accounting/bank-connections'], ['Settings', '/settings'], ['FAQ', '/faq'],
        ['Feedback', '/feedback'], ['Support', '/support'],
      ],
    ],
    [
      'accountant' as Kind,
      [
        ['Ledger', '/accountant/ledger'], ['New adjustment', '/accountant/adjustments/new'],
        ['Reports', '/accountant/reports'], ['Period close', '/accountant/close'], ['Feedback', '/feedback'],
        ['Support', '/support'],
      ],
    ],
  ])('keeps the %s menu: its links and their order, nothing else in the frame links anywhere', async (kind, expected) => {
    const { container } = await renderShell(kind);
    // Found by its tag, not its new id: the same test passes on the parent.
    const menu = container.querySelector('aside') as HTMLElement;

    const inMenu = within(menu).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')]);
    expect(inMenu).toEqual(expected);
    const inFrame = Array.from(frame(container).querySelectorAll('a')).filter((a) => !menu.contains(a));
    expect(inFrame).toHaveLength(0);
  });

  it('the staff entry stays in the drawer, once', async () => {
    get.mockImplementation(async (url: string) =>
      url === '/api/accounting/staff/me/'
        ? { status: 200, data: { is_staff_member: true, role_type: 'reviewer' } }
        : { status: 404, data: {} },
    );
    const { container } = await renderShell('owner2');

    const menu = container.querySelector('aside') as HTMLElement;
    const staff = await within(menu).findByRole('link', { name: 'Internal console' });
    expect(staff).toHaveAttribute('href', '/internal/queue');
    expect(screen.getAllByRole('link', { name: 'Internal console' })).toHaveLength(1);
  });
});

describe('G61: the frame keeps its shape from 768 px up and for print', () => {
  it('the bar is a direct child of the frame, before the menu, outside <main>; the frame keeps flex h-screen', async () => {
    const { container } = await renderShell('owner2');
    const f = frame(container);

    expect(f).not.toBeNull();
    expect(f).toHaveClass('flex', 'h-screen');
    expect(bar().parentElement).toBe(f);
    expect(mainEl().contains(bar())).toBe(false);
    expect(mainEl().parentElement).toBe(f);
    expect(Array.from(f.children).map((el) => el.tagName)).toEqual(['HEADER', 'ASIDE', 'MAIN']);
  });

  it('adds only phone classes to the frame, the menu and <main>; new elements are display:none from 768 px', async () => {
    const { container } = await renderShell('owner2');
    const extra = (el: Element, base: string[]) => Array.from(el.classList).filter((c) => !base.includes(c));
    const phoneOnly = (c: string) => c.startsWith('not-print:max-md:') || c.startsWith('motion-safe:not-print:max-md:');
    // display:none from 768 px and on paper; shown only by a phone-screen class.
    const hiddenUnlessPhone = (el: Element, show: string) => {
      expect(el).toHaveClass('hidden', show);
      expect(Array.from(el.classList).filter((c) => /^(md:|lg:|sm:|print:)/.test(c))).toEqual([]);
    };

    expect(extra(frame(container), ['flex', 'h-screen', 'bg-gray-50']).every(phoneOnly)).toBe(true);
    expect(aside()).toHaveClass(...ASIDE_BASE);
    expect(extra(aside(), ASIDE_BASE).every(phoneOnly)).toBe(true);
    expect(mainEl().className).toBe('flex-1 overflow-y-auto');
    hiddenUnlessPhone(bar(), 'not-print:max-md:flex');
    hiddenUnlessPhone(screen.getByRole('button', { name: 'Close menu' }), 'not-print:max-md:inline-flex');
    openMenu();
    hiddenUnlessPhone(layer() as HTMLElement, 'not-print:max-md:block');
    expect(extra(mainEl(), ['flex-1', 'overflow-y-auto']).every(phoneOnly)).toBe(true);
  });

  it('the logout question is rendered beside the <aside>, in the frame, not inside the moving drawer', async () => {
    const { container } = await renderShell('owner2');
    openMenu();

    fireEvent.click(within(aside()).getByRole('button', { name: 'Log out' }));

    const question = screen.getByText('Are you sure you want to log out?');
    expect(aside().contains(question)).toBe(false);
    const top = Array.from(frame(container).children).find((el) => el.contains(question)) as HTMLElement;
    expect(top.className).toContain('fixed');
    expect(top.tagName).not.toBe('MAIN');
  });
});

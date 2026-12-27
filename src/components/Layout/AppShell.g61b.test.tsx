// S98 G61b, commit 2: two faults of the phone menu (G61 review R-2, R-1), its
// place among the layers (R-8) and the classes and Tab behaviour no test
// pinned (R-11). jsdom has no layout and no hit testing: which element a press
// lands on, and that the layers stack as said, was measured in a real browser
// for the report; here the behaviour and the class contract are pinned.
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

// The clear layer's life in ms (AppShell's PRESS_GUARD_MS). Written out, not
// imported: on the parent commit this file then loads and fails by assertion.
const GUARD_MS = 350;

const projects: ProjectSettingsValue = {
  settings: { projects_enabled: false, projects_tracking_from: null, projects_on: false },
  projectsOn: false,
  isLoading: false,
  error: null,
  refetch: vi.fn(),
  save: vi.fn(),
};

type Kind = 'owner2' | 'accountant';
const MEMBERSHIPS: Record<Kind, Array<{ org_id: string; org_name: string; role: string }>> = {
  owner2: [{ org_id: 'org-1', org_name: 'Acme Ltd', role: 'owner' }],
  accountant: [
    { org_id: 'org-a', org_name: 'Alder Plumbing', role: 'accountant' },
    { org_id: 'org-b', org_name: 'Birch Dental', role: 'accountant' },
  ],
};

let nav: NavigateFunction | null = null;
const pagePresses = vi.fn();
// The page behind the menu, with one control of its own.
const Page = () => {
  nav = useNavigate();
  const loc = useLocation();
  return (
    <div>
      <p>page {loc.pathname}</p>
      <button type="button" onClick={pagePresses}>
        Start my free trial
      </button>
    </div>
  );
};
const Frame = () => (
  <AppShell>
    <Outlet />
  </AppShell>
);

const renderShell = async (kind: Kind = 'owner2') => {
  const store = makeStore();
  store.dispatch(
    setUser({
      user: { email: 'olga@example.test', first_name: 'Olga', has_tier2: true, memberships: MEMBERSHIPS[kind] },
    }),
  );
  store.dispatch(setInProgress(false));
  const view = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/accounting/subscription']}>
        <OrgProvider>
          <ProjectSettingsContext.Provider value={projects}>
            <Routes>
              <Route element={<Frame />}>
                <Route path="*" element={<Page />} />
              </Route>
            </Routes>
          </ProjectSettingsContext.Provider>
        </OrgProvider>
      </MemoryRouter>
    </Provider>,
  );
  await waitFor(() => expect(get).toHaveBeenCalledWith('/api/accounting/staff/me/'));
  await waitFor(() => expect(get.mock.results[0].type).toBe('return'));
  return view;
};

const aside = () => document.getElementById('app-menu') as HTMLElement;
const frame = (c: HTMLElement) => c.querySelector('div.flex.h-screen') as HTMLElement;
const menuButton = () => screen.getByRole('button', { name: 'Open menu' });
const closeButton = () => screen.getByRole('button', { name: 'Close menu' });
const layer = () => screen.queryByTestId('menu-layer');
const guard = () => screen.queryByTestId('menu-press-guard');
const openMenu = () => fireEvent.click(menuButton());
const pressLayer = () => fireEvent.click(layer() as HTMLElement);
const wait = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

beforeEach(() => {
  get.mockReset();
  get.mockResolvedValue({ status: 404, data: {} });
  nav = null;
  pagePresses.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('G61b R-2: a second quick press after the dark layer lands on nothing', () => {
  it('a press on the dark layer closes the menu and leaves a clear layer over the whole screen', async () => {
    await renderShell();
    openMenu();

    pressLayer();

    expect(layer()).toBeNull();
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
    const g = guard();
    expect(g).not.toBeNull();
    // Over the page, the bar and the closed drawer: fixed, the whole screen, the drawer's layer.
    expect(g).toHaveClass('fixed', 'inset-0', 'z-[45]');
    // Phone only and screen only, like the dark layer; clear (no background).
    expect(g).toHaveClass('hidden', 'not-print:max-md:block');
    expect(Array.from((g as HTMLElement).classList).filter((c) => c.startsWith('bg-'))).toEqual([]);
    // Exactly these classes, nothing added (G61b review R-8: `pointer-events-none`
    // would let the second press through while every other pin holds).
    expect(Array.from((g as HTMLElement).classList).sort()).toEqual(
      ['fixed', 'hidden', 'inset-0', 'not-print:max-md:block', 'z-[45]'].sort(),
    );
    // A direct child of the frame, outside the moving drawer and outside <main>.
    expect(g?.parentElement).toBe(aside().parentElement);
  });

  it('takes the second press: the page control under it is not pressed', async () => {
    await renderShell();
    openMenu();
    pressLayer();

    fireEvent.click(guard() as HTMLElement);

    expect(pagePresses).not.toHaveBeenCalled();
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
    expect(guard()).not.toBeNull();
  });

  it('goes by itself after about 350 ms, and the page takes presses again', async () => {
    await renderShell();
    openMenu();
    pressLayer();

    await wait(GUARD_MS - 100);
    expect(guard()).not.toBeNull();
    await wait(200);
    expect(guard()).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Start my free trial' }));
    expect(pagePresses).toHaveBeenCalledTimes(1);
  });

  it('is not there when nothing was pressed: on load, or closed by the close button or by Escape', async () => {
    const { container } = await renderShell();
    expect(guard()).toBeNull();
    expect(Array.from(frame(container).children).map((el) => el.tagName)).toEqual(['HEADER', 'ASIDE', 'MAIN']);

    openMenu();
    fireEvent.click(closeButton());
    expect(guard()).toBeNull();

    openMenu();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(guard()).toBeNull();
    await wait(GUARD_MS + 100);
    expect(guard()).toBeNull();
  });

  it('never stays: opened again within the time it goes, and closing again does not bring it back', async () => {
    await renderShell();
    openMenu();
    pressLayer();
    expect(guard()).not.toBeNull();

    // Focus is back on the menu button: the keyboard opens it again at once.
    expect(menuButton()).toHaveFocus();
    openMenu();
    expect(guard()).toBeNull();
    fireEvent.click(closeButton());
    expect(guard()).toBeNull();
    await wait(GUARD_MS + 100);
    expect(guard()).toBeNull();
  });

  it('never stays: a page change takes it away at once', async () => {
    await renderShell();
    openMenu();
    pressLayer();
    expect(guard()).not.toBeNull();

    act(() => nav?.('/documents'));

    expect(screen.getByText('page /documents')).toBeInTheDocument();
    expect(guard()).toBeNull();
  });

  it('never stays: unmounting clears its timer', async () => {
    const view = await renderShell();
    const set = vi.spyOn(window, 'setTimeout');
    const clear = vi.spyOn(window, 'clearTimeout');
    openMenu();
    pressLayer();
    const ids = set.mock.calls
      .map((call, i) => (call[1] === GUARD_MS ? set.mock.results[i].value : undefined))
      .filter((id) => id !== undefined);
    expect(ids).toHaveLength(1);

    view.unmount();

    expect(clear).toHaveBeenCalledWith(ids[0]);
  });

  it('does not hold the keyboard: not focusable, hidden from screen readers, Tab and Enter work on the page', async () => {
    await renderShell();
    const user = userEvent.setup();
    openMenu();
    pressLayer();
    const g = guard() as HTMLElement;

    expect(g).toHaveAttribute('aria-hidden', 'true');
    expect(g).not.toHaveAttribute('tabindex');
    expect(g.children).toHaveLength(0);
    expect(menuButton()).toHaveFocus();
    // A key is not swallowed while it is up.
    expect(fireEvent.keyDown(document.activeElement as HTMLElement, { key: 'Tab' })).toBe(true);
    const page = screen.getByRole('button', { name: 'Start my free trial' });
    page.focus();
    await user.keyboard('{Enter}');
    expect(pagePresses).toHaveBeenCalledTimes(1);
    expect(guard()).not.toBeNull();
  });
});

describe('G61b R-1: no Tab loop while the logout question is up', () => {
  for (const kind of ['owner2', 'accountant'] as const) {
    it(`${kind}: one Tab from "Log out" in the open menu reaches the question's "Cancel"`, async () => {
      await renderShell(kind);
      const user = userEvent.setup();
      await user.click(menuButton());
      const logout = within(aside()).getByRole('button', { name: 'Log out' });

      await user.click(logout);
      expect(screen.getByText('Are you sure you want to log out?')).toBeInTheDocument();
      expect(logout).toHaveFocus();

      await user.tab();
      expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    });

    it(`${kind}: once the question is cancelled, Tab goes round inside the open menu again`, async () => {
      await renderShell(kind);
      const user = userEvent.setup();
      await user.click(menuButton());
      const logout = within(aside()).getByRole('button', { name: 'Log out' });
      await user.click(logout);
      await user.click(screen.getByRole('button', { name: 'Cancel' }));

      logout.focus();
      await user.tab();
      expect(closeButton()).toHaveFocus();
    });
  }
});

describe('G61b R-8: the menu lies above the document panel and under the dialogs', () => {
  it('the dark layer and the drawer are at z 45: above z-40 (document panel), under z-50 (dialogs)', async () => {
    await renderShell();
    openMenu();

    expect(layer()).toHaveClass('z-[45]');
    expect(layer()).not.toHaveClass('z-40');
    expect(aside()).toHaveClass('not-print:max-md:z-[45]');
    expect(aside()).not.toHaveClass('not-print:max-md:z-40');

    fireEvent.click(within(aside()).getByRole('button', { name: 'Log out' }));
    const question = screen.getByText('Are you sure you want to log out?');
    const top = question.closest('div.fixed') as HTMLElement;
    expect(top).toHaveClass('z-50');
  });
});

describe('G61b R-11: the phone classes that must be there, and Tab with the menu closed', () => {
  it('the frame: the screen’s dynamic height and a column under 768 px', async () => {
    const { container } = await renderShell();
    expect(frame(container)).toHaveClass('flex', 'h-screen', 'bg-gray-50', 'not-print:max-md:h-dvh', 'not-print:max-md:flex-col');
  });

  it('the drawer: fixed to the left edge, the dynamic height, its own scroll', async () => {
    await renderShell();
    for (const cls of [
      'not-print:max-md:fixed',
      'not-print:max-md:inset-y-0',
      'not-print:max-md:left-0',
      'not-print:max-md:h-dvh',
      'not-print:max-md:overflow-y-auto',
      'not-print:max-md:overscroll-contain',
    ]) {
      expect(aside()).toHaveClass(cls);
    }
  });

  // Both menus (G61b review R-8: the accountant's had no such pin).
  for (const kind of ['owner2', 'accountant'] as const) {
    it(`menu closed (${kind}): Tab from the last menu item goes on into the page, not back into the menu`, async () => {
      await renderShell(kind);
      const user = userEvent.setup();
      expect(menuButton()).toHaveAttribute('aria-expanded', 'false');
      const logout = within(aside()).getByRole('button', { name: 'Log out' });

      logout.focus();
      await user.tab();

      expect(screen.getByRole('button', { name: 'Start my free trial' })).toHaveFocus();
    });
  }
});

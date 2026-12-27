import { type FC, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { MENU_ID, PhoneMenuBar, WIDE_QUERY } from './PhoneMenu';

// S98 G61b (R-2): after a press on the dark layer, a clear layer stays this
// long and takes a second quick press, so it never lands on the page behind
// (on the plans page that was "Start my free trial").
export const PRESS_GUARD_MS = 350;

interface AppShellProps {
  children: ReactNode;
}

// S98 G61 (AM-447, Paula's Tier 1 exception 2026-12-26): under 768 px the
// menu is a drawer behind a button in a bar at the top (PhoneMenu.tsx); from
// 768 px up the frame is exactly as before (new elements are display:none,
// new classes are not-print:max-md: only: screen only, so every page also
// prints as before, paper being narrower than 768 px). The frame keeps
// `flex h-screen` and the bar is its direct child outside <main>: index.css's
// print rules find the frame by those classes and hide every child but
// <main>. Under 768 px the frame
// takes the screen's dynamic height (100vh is taller than what a phone
// shows); <main> stays the one that scrolls.
export const AppShell: FC<AppShellProps> = ({ children }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const barRef = useRef<HTMLElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const focusBack = useRef(false);
  const [pressGuard, setPressGuard] = useState(false);
  const { key } = useLocation();

  // A new location closes it: a menu link, the link of the page one is on,
  // Back. Choosing a client changes no location, so the drawer stays open.
  // A new page also takes the clear layer away at once.
  useEffect(() => {
    setMenuOpen(false);
    setPressGuard(false);
  }, [key]);

  // The clear layer goes by itself; unmounting clears its timer.
  useEffect(() => {
    if (!pressGuard) return;
    const timer = window.setTimeout(() => setPressGuard(false), PRESS_GUARD_MS);
    return () => window.clearTimeout(timer);
  }, [pressGuard]);

  // From 768 px up there is no drawer: close it when the screen gets wide.
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const wide = window.matchMedia(WIDE_QUERY);
    const onChange = () => {
      if (wide.matches) setMenuOpen(false);
    };
    wide.addEventListener('change', onChange);
    return () => wide.removeEventListener('change', onChange);
  }, []);

  // The dark layer, the close button and Escape: closed, focus back on the button.
  const closeMenu = useCallback(() => {
    focusBack.current = true;
    setMenuOpen(false);
  }, []);

  // A press on the dark layer: closed, and the clear layer catches a second press.
  const closeFromLayer = useCallback(() => {
    setPressGuard(true);
    closeMenu();
  }, [closeMenu]);

  // Opened again (from the keyboard, while the clear layer is up): it goes.
  const openMenu = useCallback(() => {
    setPressGuard(false);
    setMenuOpen(true);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [menuOpen, closeMenu]);

  // Open: the bar and the page behind take no focus and no screen reader
  // (inert), and focus goes into the drawer.
  useEffect(() => {
    for (const el of [barRef.current, mainRef.current]) {
      if (!el) continue;
      if (menuOpen) el.setAttribute('inert', '');
      else el.removeAttribute('inert');
    }
    if (menuOpen) {
      document.getElementById(MENU_ID)?.querySelector<HTMLElement>('[data-menu-close]')?.focus();
    } else if (focusBack.current) {
      focusBack.current = false;
      buttonRef.current?.focus();
    }
  }, [menuOpen]);

  return (
    <div className="flex h-screen bg-gray-50 not-print:max-md:h-dvh not-print:max-md:flex-col">
      <PhoneMenuBar open={menuOpen} onOpen={openMenu} barRef={barRef} buttonRef={buttonRef} />
      {/* z-[45] (G61b, R-8): above the Tier 2 document panel (z-40), under the
          dialogs (z-50). */}
      {menuOpen && (
        <div
          data-testid="menu-layer"
          aria-hidden="true"
          onClick={closeFromLayer}
          className="fixed inset-0 z-[45] hidden bg-black/50 not-print:max-md:block"
        />
      )}
      {/* G61b (R-2): clear, takes presses only; no focus, no keys, no screen reader. */}
      {pressGuard && !menuOpen && (
        <div
          data-testid="menu-press-guard"
          aria-hidden="true"
          className="fixed inset-0 z-[45] hidden not-print:max-md:block"
        />
      )}
      <Sidebar menuOpen={menuOpen} onCloseMenu={closeMenu} />
      <main ref={mainRef} className={menuOpen ? 'flex-1 overflow-y-auto not-print:max-md:overflow-hidden' : 'flex-1 overflow-y-auto'}>
        {children}
      </main>
    </div>
  );
};

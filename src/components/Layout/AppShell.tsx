import { type FC, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { MENU_ID, PhoneMenuBar, WIDE_QUERY } from './PhoneMenu';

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
  const { key } = useLocation();

  // A new location closes it: a menu link, the link of the page one is on,
  // Back. Choosing a client changes no location, so the drawer stays open.
  useEffect(() => {
    setMenuOpen(false);
  }, [key]);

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
      <PhoneMenuBar open={menuOpen} onOpen={() => setMenuOpen(true)} barRef={barRef} buttonRef={buttonRef} />
      {menuOpen && (
        <div
          data-testid="menu-layer"
          aria-hidden="true"
          onClick={closeMenu}
          className="fixed inset-0 z-40 hidden bg-black/50 not-print:max-md:block"
        />
      )}
      <Sidebar menuOpen={menuOpen} onCloseMenu={closeMenu} />
      <main ref={mainRef} className={menuOpen ? 'flex-1 overflow-y-auto not-print:max-md:overflow-hidden' : 'flex-1 overflow-y-auto'}>
        {children}
      </main>
    </div>
  );
};

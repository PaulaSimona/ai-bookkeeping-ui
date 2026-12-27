// S98 G61 (AM-447, AM-448): the signed-in pages on a phone.
//
// Under 768 px (Tailwind md) the menu is a drawer from the left, opened from a
// 56-px bar at the top of the frame. From 768 px up every element of this file
// is display:none and every class it gives the <aside> is a not-print:max-md:
// class, so the frame lays out exactly as before. Screen only: paper is
// narrower than 768 px, and every page prints exactly as before. Show and hide
// are CSS by width only: nothing here reads the width to lay anything out, so
// nothing jumps on load.
//
// The menu itself is mounted ONCE (Sidebar.tsx): the drawer IS its <aside>.
import { type FC, type KeyboardEvent, type RefObject } from 'react';
import logoSvg from '@/assets/logo.svg';

// The <aside>'s id: the menu button's aria-controls.
export const MENU_ID = 'app-menu';

// From this width up there is no drawer (Tailwind's md, 48rem = 768 px).
export const WIDE_QUERY = '(min-width: 48rem)';

// The <aside>'s classes. Under 768 px: fixed to the left edge, the screen's
// dynamic height, its own scroll (the longest menu on a low screen scrolls
// inside the drawer). Closed: slid out AND invisible, so nothing in it takes a
// Tab or reaches a screen reader. TRAP (G61 prompt): the transform is on the
// <aside> only, never on a wrapper: the logout question is rendered beside the
// <aside> and its position:fixed must stay relative to the screen.
const ASIDE = 'flex flex-col w-60 h-screen bg-[#0A1628] shrink-0';
// z-[45] (G61b, R-8): above the Tier 2 document panel (z-40) from 449 to
// 767 px, under the dialogs (z-50) such as the logout question.
// The drawer is a little wider than the computer's menu (288 px, at most 85 %
// of the screen) so that the close button clears the logo.
const ASIDE_PHONE =
  'not-print:max-md:fixed not-print:max-md:inset-y-0 not-print:max-md:left-0 not-print:max-md:z-[45] not-print:max-md:w-[min(18rem,85vw)] not-print:max-md:h-dvh not-print:max-md:overflow-y-auto not-print:max-md:overscroll-contain motion-safe:not-print:max-md:transition-transform';
export const ASIDE_OPEN = 'not-print:max-md:translate-x-0';
export const ASIDE_CLOSED = 'not-print:max-md:invisible not-print:max-md:-translate-x-full';
export const menuAsideClass = (open: boolean): string =>
  `${ASIDE} ${ASIDE_PHONE} ${open ? ASIDE_OPEN : ASIDE_CLOSED}`;

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

// While the drawer is open, Tab and Shift+Tab go round inside it.
export const trapMenuTab = (e: KeyboardEvent<HTMLElement>): void => {
  if (e.key !== 'Tab') return;
  const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE));
  if (items.length === 0) return;
  const first = items[0];
  const last = items[items.length - 1];
  const active = document.activeElement;
  if (e.shiftKey && (active === first || !e.currentTarget.contains(active))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && active === last) {
    e.preventDefault();
    first.focus();
  }
};

const Glyph: FC<{ d: string }> = ({ d }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={1.8}
    stroke="currentColor"
    className="h-6 w-6"
    aria-hidden="true"
  >
    <path strokeLinecap="round" strokeLinejoin="round" d={d} />
  </svg>
);

const BARS = 'M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25h16.5';
const CROSS = 'M6 18L18 6M6 6l12 12';

const BUTTON =
  'h-11 w-11 items-center justify-center rounded-lg text-white/80 transition-colors hover:bg-white/8 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white';

// The bar: a direct child of the frame (div.flex.h-screen), outside <main>,
// so the print rules of index.css hide it with the menu.
export const PhoneMenuBar: FC<{
  open: boolean;
  onOpen: () => void;
  barRef: RefObject<HTMLElement>;
  buttonRef: RefObject<HTMLButtonElement>;
}> = ({ open, onOpen, barRef, buttonRef }) => (
  <header
    ref={barRef}
    data-testid="phone-menu-bar"
    className="hidden h-14 shrink-0 items-center gap-2 bg-[#0A1628] px-1.5 not-print:max-md:flex"
  >
    <button
      ref={buttonRef}
      type="button"
      aria-label="Open menu"
      aria-expanded={open}
      aria-controls={MENU_ID}
      onClick={onOpen}
      className={`inline-flex ${BUTTON}`}
    >
      <Glyph d={BARS} />
    </button>
    <img src={logoSvg} alt="AI Bookkeeping" className="h-[26px] w-auto" />
  </header>
);

// The drawer's close button: the first thing in the <aside>, phone only.
export const MenuCloseButton: FC<{ onClose?: () => void }> = ({ onClose }) => (
  <button
    type="button"
    data-menu-close=""
    aria-label="Close menu"
    onClick={onClose}
    className={`absolute right-1.5 top-1.5 hidden not-print:max-md:inline-flex ${BUTTON}`}
  >
    <Glyph d={CROSS} />
  </button>
);

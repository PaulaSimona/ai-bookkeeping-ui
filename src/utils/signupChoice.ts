// S98 G46 (trace option (a); AM-263): a visitor who presses a Bookkeeping
// Service button arrives at /register?plan=bookkeeping. After the
// registration succeeds, the browser keeps a flag keyed by the new account's
// e-mail; at the first sign-in the home-path helper sends that user once to
// the plans page, which removes the flag.
//
// Security: the destination is the constant below. Nothing from the URL or
// from storage is ever used as a path. The marker is compared with ===; the
// stored value is read as a number (a time in ms) only.
//
// Privacy: the flag never leaves the browser (no request carries it). Like
// t2.activeOrg.<email> (activeOrg.ts), its key holds the account's own
// e-mail; its value is a time. Ignored after MAX_AGE_MS.

export const DESTINATION = '/accounting/subscription';
export const MARKER_NAME = 'plan';
export const MARKER_VALUE = 'bookkeeping';
export const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
export const KEY_PREFIX = 't2.signupChoice.';

// Exact: no trimming, no case folding.
export const isMarker = (value: string | null): boolean => value === MARKER_VALUE;

export const keyFor = (email: string): string => `${KEY_PREFIX}${email.toLowerCase()}`;

// S98 G60 (AM-444): the plan size pressed on the website ($99, $199, $399),
// a second parameter beside plan=bookkeeping and only together with it. Every
// place that uses it picks one of the constants below; nothing read from a
// URL, a request, storage or router state is ever copied into an address, a
// request body or the page. The backend (authentication/views.py) holds the
// same three words. The size is no secret and no personal data.
export const SIZE_NAME = 'size';
export const SIZES = ['starter', 'growth', 'pro'] as const;
export type Size = (typeof SIZES)[number];

// Exact (===, no trimming, no case folding); returns the constant itself.
export const sizeOf = (value: unknown): Size | null => SIZES.find((size) => size === value) ?? null;

// The sign-up address of each website card.
export const REGISTER_PATHS: Readonly<Record<Size, string>> = {
  starter: '/register?plan=bookkeeping&size=starter',
  growth: '/register?plan=bookkeeping&size=growth',
  pro: '/register?plan=bookkeeping&size=pro',
};

// The plans page with the size: the three destinations.
export const DESTINATIONS: Readonly<Record<Size, string>> = {
  starter: '/accounting/subscription?size=starter',
  growth: '/accounting/subscription?size=growth',
  pro: '/accounting/subscription?size=pro',
};

export const destinationFor = (size: Size | null): string => (size ? DESTINATIONS[size] : DESTINATION);

// The size sits in its own key beside the flag; its value is the word.
export const SIZE_KEY_PREFIX = 't2.signupChoiceSize.';
export const sizeKeyFor = (email: string): string => `${SIZE_KEY_PREFIX}${email.toLowerCase()}`;

export const store = (email: string | null, now: number, size: Size | null = null): void => {
  if (!email) return;
  try {
    window.localStorage.setItem(keyFor(email), String(now));
    // S98 G60: a flag without a size never keeps an older size.
    if (size) window.localStorage.setItem(sizeKeyFor(email), size);
    else window.localStorage.removeItem(sizeKeyFor(email));
  } catch {
    /* storage unavailable (private mode / disabled) — no flag, non-fatal */
  }
};

// Fresh: a finite time, not in the future, at most 30 days old. A stored
// value that is not fresh is removed when read (AM-273 (2), LOW-1).
export const readFresh = (email: string | null, now: number): boolean => {
  if (!email) return false;
  try {
    const key = keyFor(email);
    const raw = window.localStorage.getItem(key);
    if (raw === null) return false;
    const stored = Number(raw);
    const age = now - stored;
    const fresh = Number.isFinite(stored) && age >= 0 && age <= MAX_AGE_MS;
    if (!fresh) {
      window.localStorage.removeItem(key);
      window.localStorage.removeItem(sizeKeyFor(email)); // S98 G60: with the flag
    }
    return fresh;
  } catch {
    return false; // storage unavailable — no flag
  }
};

export const remove = (email: string | null): void => {
  if (!email) return;
  try {
    window.localStorage.removeItem(keyFor(email));
    window.localStorage.removeItem(sizeKeyFor(email)); // S98 G60: with the flag
  } catch {
    /* storage unavailable — nothing to remove */
  }
};

// S98 G60: where the first sign-in goes when the flag is fresh: the plans page
// with the stored size's constant, or without a size; null when the flag is
// not fresh (then the size is never read, and readFresh has removed both).
export const freshDestination = (email: string | null, now: number): string | null => {
  if (!readFresh(email, now) || !email) return null;
  try {
    return destinationFor(sizeOf(window.localStorage.getItem(sizeKeyFor(email))));
  } catch {
    return DESTINATION;
  }
};

// S98 G63 (AM-466 (4)): the server keeps the choice too. /api/user/me's
// user.signup_choice is null, or { plan: "bookkeeping", size: "starter" |
// "growth" | "pro" | null }, until the business's first trial starts or the
// person presses "Use the Document Organizer instead". The key is optional:
// an older backend does not send it, and then everything is as today.
// Read like the browser's flag: plan with === against MARKER_VALUE, size
// through sizeOf; anything else (another word, a list, an object, a number)
// is no choice. Only a constant destination is ever returned.
export interface ServerChoice {
  plan: typeof MARKER_VALUE;
  size: Size | null;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const serverChoiceOf = (payload: any): ServerChoice | null => {
  const raw = payload?.user?.signup_choice ?? payload?.signup_choice ?? null;
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.plan !== MARKER_VALUE) return null;
  if (raw.size === null) return { plan: MARKER_VALUE, size: null };
  const size = sizeOf(raw.size);
  return size ? { plan: MARKER_VALUE, size } : null;
};

// The payload without the server's choice (null), every other key kept: what
// the store holds after the dismissal.
export const withoutServerChoice = (payload: any): any => {
  if (!payload || typeof payload !== 'object') return payload;
  if (payload.user && typeof payload.user === 'object') {
    return { ...payload, user: { ...payload.user, signup_choice: null } };
  }
  return { ...payload, signup_choice: null };
};
/* eslint-enable @typescript-eslint/no-explicit-any */

export const serverDestination = (choice: ServerChoice | null): string | null =>
  choice ? destinationFor(choice.size) : null;

// The dismissal: one POST, no body; the page leaves after DISMISS_WAIT_MS
// whatever the answer (the next sign-in asks again when it failed).
export const DISMISS_URL = '/api/accounting/signup-choice/dismiss/';
export const DISMISS_WAIT_MS = 5000;
export const DISMISS_LABEL = 'Use the Document Organizer instead';
export const DISMISS_TARGET = '/dashboard';

// S98 G65 (AM-484 (2) b): the plans page opens Stripe's page by itself once
// per account and browser. This mark sits beside the keys above, with its own
// prefix; like them its key holds the account's own e-mail (lowercased) and
// its value is a plain time (ms). It is written BEFORE the call and cleared
// by nothing: not by remove(), not by the dismissal, not by signing out.
export const OPENED_KEY_PREFIX = 't2.signupChoiceOpened.';
export const openedKeyFor = (email: string): string => `${OPENED_KEY_PREFIX}${email.toLowerCase()}`;
// True only when this browser held no mark AND the mark is now written and
// reads back. A mark already there, no e-mail, or storage that throws or is
// full: false (then nothing opens by itself).
export const markOpened = (email: string | null, now: number): boolean => {
  if (!email) return false;
  try {
    const key = openedKeyFor(email);
    if (window.localStorage.getItem(key) !== null) return false;
    const value = String(now);
    window.localStorage.setItem(key, value);
    return window.localStorage.getItem(key) === value;
  } catch {
    return false;
  }
};

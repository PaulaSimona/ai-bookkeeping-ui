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

export const store = (email: string | null, now: number): void => {
  if (!email) return;
  try {
    window.localStorage.setItem(keyFor(email), String(now));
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
    if (!fresh) window.localStorage.removeItem(key);
    return fresh;
  } catch {
    return false; // storage unavailable — no flag
  }
};

export const remove = (email: string | null): void => {
  if (!email) return;
  try {
    window.localStorage.removeItem(keyFor(email));
  } catch {
    /* storage unavailable — nothing to remove */
  }
};

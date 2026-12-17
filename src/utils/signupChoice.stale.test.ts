// S98 G15 B6c, AM-273 (2) (the G46 UI review's LOW-1): a stored sign-up flag
// that is not fresh (older than 30 days, in the future, not a finite number)
// is removed when it is read. A fresh one stays; another e-mail's flag is
// untouched; storage that throws never raises. Invented values only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as signupChoice from './signupChoice';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2027, 0, 15, 12, 0, 0);
const EMAIL = 'new.owner@example.test';
const OTHER = 'someone.else@example.test';
const key = signupChoice.keyFor(EMAIL);

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DENY: a value that is not fresh is removed when read', () => {
  it.each([
    ['30 days + 1 ms old', String(NOW - 30 * DAY - 1)],
    ['a year old', String(NOW - 365 * DAY)],
    ['1 ms in the future', String(NOW + 1)],
    ['a day in the future', String(NOW + DAY)],
    ['NaN', 'NaN'],
    ['not a number', 'soon'],
    ['empty', ''],
    ['Infinity', 'Infinity'],
    ['-Infinity', '-Infinity'],
  ])('%s → not fresh AND the key is gone', (_l, raw) => {
    localStorage.setItem(key, raw);
    expect(localStorage.getItem(key)).toBe(raw);
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(false);
    expect(localStorage.getItem(key)).toBeNull();
  });

  it('only that e-mail\'s flag is removed; another e-mail\'s stale flag stays until it is read', () => {
    localStorage.setItem(key, String(NOW - 31 * DAY));
    localStorage.setItem(signupChoice.keyFor(OTHER), String(NOW - 31 * DAY));
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(false);
    expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem(signupChoice.keyFor(OTHER))).toBe(String(NOW - 31 * DAY));
  });

  it('the e-mail is matched as stored (lower case), as for the other helpers', () => {
    localStorage.setItem(key, String(NOW + 1));
    expect(signupChoice.readFresh('New.Owner@Example.TEST', NOW)).toBe(false);
    expect(localStorage.getItem(key)).toBeNull();
  });
});

describe('a fresh value is kept', () => {
  it.each([
    ['now', NOW],
    ['exactly 30 days old', NOW - 30 * DAY],
    ['a day old', NOW - DAY],
  ])('%s → fresh, and the key stays', (_l, t) => {
    signupChoice.store(EMAIL, t);
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(true);
    expect(localStorage.getItem(key)).toBe(String(t));
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(true);
  });

  it('no stored value: nothing written, nothing removed', () => {
    localStorage.setItem(signupChoice.keyFor(OTHER), String(NOW));
    const removeSpy = vi.spyOn(Storage.prototype, 'removeItem');
    const setSpy = vi.spyOn(Storage.prototype, 'setItem');
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(false);
    expect(removeSpy).not.toHaveBeenCalled();
    expect(setSpy).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(1);
  });
});

describe('storage that throws: no error', () => {
  it('removing a stale value throws → not fresh, no error', () => {
    localStorage.setItem(key, String(NOW - 31 * DAY));
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('storage denied');
    });
    expect(() => signupChoice.readFresh(EMAIL, NOW)).not.toThrow();
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(false);
  });

  it('reading throws → not fresh, no error, nothing removed', () => {
    localStorage.setItem(key, String(NOW - 31 * DAY));
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage denied');
    });
    const removeSpy = vi.spyOn(Storage.prototype, 'removeItem');
    expect(() => signupChoice.readFresh(EMAIL, NOW)).not.toThrow();
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(false);
    expect(removeSpy).not.toHaveBeenCalled();
  });

  it('no window.localStorage at all → not fresh, no error', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(() => signupChoice.readFresh(EMAIL, NOW)).not.toThrow();
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(false);
  });
});

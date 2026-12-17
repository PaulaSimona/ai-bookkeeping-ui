// S98 G46 (trace option (a); AM-263): the Bookkeeping Service sign-up flag.
// DENY first: a stale, future or non-numeric value is not fresh; storage that
// throws means "no flag", never an error; only the exact marker counts.
// Invented fixtures only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as signupChoice from './signupChoice';

const NOW = Date.UTC(2027, 0, 15, 12, 0, 0);
const DAY = 24 * 60 * 60 * 1000;
const EMAIL = 'new.owner@example.test';

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('DENY: what is not fresh', () => {
  it('nothing stored → not fresh', () => {
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(false);
  });

  it('no e-mail → not fresh, and nothing is stored', () => {
    signupChoice.store(null, NOW);
    signupChoice.store('', NOW);
    expect(localStorage.length).toBe(0);
    expect(signupChoice.readFresh(null, NOW)).toBe(false);
    expect(signupChoice.readFresh('', NOW)).toBe(false);
  });

  it('30 days + 1 ms old → not fresh', () => {
    signupChoice.store(EMAIL, NOW - 30 * DAY - 1);
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(false);
  });

  it('in the future (even by 1 ms) → not fresh', () => {
    signupChoice.store(EMAIL, NOW + 1);
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(false);
  });

  it.each([
    ['not a number', 'abc'],
    ['empty', ''],
    ['Infinity', 'Infinity'],
    ['-Infinity', '-Infinity'],
    ['NaN', 'NaN'],
    ['a URL', 'https://evil.example'],
    ['a path', '/internal/queue'],
    ['javascript:', 'javascript:alert(1)'],
    ['a 10,000-char string', 'x'.repeat(10_000)],
  ])('stored value %s → not fresh', (_l, raw) => {
    localStorage.setItem(signupChoice.keyFor(EMAIL), raw);
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(false);
  });

  it('storage that throws on read → not fresh, no error', () => {
    signupChoice.store(EMAIL, NOW);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage denied');
    });
    expect(() => signupChoice.readFresh(EMAIL, NOW)).not.toThrow();
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(false);
  });

  it('storage that throws on write → no error, no flag', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage denied');
    });
    expect(() => signupChoice.store(EMAIL, NOW)).not.toThrow();
    vi.restoreAllMocks();
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(false);
  });

  it('storage that throws on remove → no error', () => {
    signupChoice.store(EMAIL, NOW);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('storage denied');
    });
    expect(() => signupChoice.remove(EMAIL)).not.toThrow();
  });
});

describe('DENY: only the exact marker counts', () => {
  it.each([
    ['receipts'],
    [''],
    ['BOOKKEEPING'],
    ['Bookkeeping'],
    ['bookkeeping2'],
    [' bookkeeping'],
    ['bookkeeping '],
    ['//evil.example'],
    ['/settings'],
    ['bookkeeping&next=https://evil.example'],
  ])('%j is not the marker', (value) => {
    expect(signupChoice.isMarker(value)).toBe(false);
  });

  it('null is not the marker', () => {
    expect(signupChoice.isMarker(null)).toBe(false);
  });

  it('"bookkeeping" is the marker', () => {
    expect(signupChoice.isMarker('bookkeeping')).toBe(true);
  });
});

describe('the flag', () => {
  it('the constants', () => {
    expect(signupChoice.DESTINATION).toBe('/accounting/subscription');
    expect(signupChoice.MARKER_NAME).toBe('plan');
    expect(signupChoice.MARKER_VALUE).toBe('bookkeeping');
    expect(signupChoice.MAX_AGE_MS).toBe(30 * DAY);
  });

  it('stores the time in ms under the lower-cased e-mail', () => {
    signupChoice.store('New.Owner@Example.TEST', NOW);
    expect(localStorage.getItem('t2.signupChoice.new.owner@example.test')).toBe(String(NOW));
    expect(localStorage.length).toBe(1);
  });

  it('read in any case of the same e-mail', () => {
    signupChoice.store(EMAIL, NOW);
    expect(signupChoice.readFresh('NEW.OWNER@example.test', NOW)).toBe(true);
  });

  it('just stored → fresh; exactly 30 days old → still fresh', () => {
    signupChoice.store(EMAIL, NOW);
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(true);
    expect(signupChoice.readFresh(EMAIL, NOW + 30 * DAY)).toBe(true);
    expect(signupChoice.readFresh(EMAIL, NOW + 30 * DAY + 1)).toBe(false);
  });

  it('another account\'s flag is not this account\'s', () => {
    signupChoice.store('a@example.test', NOW);
    expect(signupChoice.readFresh('b@example.test', NOW)).toBe(false);
  });

  it('remove takes this account\'s flag only', () => {
    signupChoice.store('a@example.test', NOW);
    signupChoice.store('b@example.test', NOW);
    signupChoice.remove('B@example.test');
    expect(signupChoice.readFresh('b@example.test', NOW)).toBe(false);
    expect(signupChoice.readFresh('a@example.test', NOW)).toBe(true);
  });

  it('remove with no e-mail removes nothing', () => {
    signupChoice.store(EMAIL, NOW);
    signupChoice.remove(null);
    expect(signupChoice.readFresh(EMAIL, NOW)).toBe(true);
  });
});

// S98 G60 (AM-444): the size beside the G46 flag (signupChoice.ts). Three
// constants; exact; read only while the flag is fresh; removed with it; and
// getSafeNext (unchanged) lets the three destinations pass. DENY first.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as signupChoice from '@/utils/signupChoice';
import { getSafeNext } from '@/utils/safeNext';

const EMAIL = 'new.owner@example.test';
const NOW = Date.UTC(2026, 11, 26, 12);

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('the three constants', () => {
  it('words, sign-up addresses and destinations', () => {
    expect(signupChoice.SIZE_NAME).toBe('size');
    expect([...signupChoice.SIZES]).toEqual(['starter', 'growth', 'pro']);
    expect(signupChoice.REGISTER_PATHS).toEqual({
      starter: '/register?plan=bookkeeping&size=starter',
      growth: '/register?plan=bookkeeping&size=growth',
      pro: '/register?plan=bookkeeping&size=pro',
    });
    expect(signupChoice.DESTINATIONS).toEqual({
      starter: '/accounting/subscription?size=starter',
      growth: '/accounting/subscription?size=growth',
      pro: '/accounting/subscription?size=pro',
    });
    expect(signupChoice.destinationFor(null)).toBe(signupChoice.DESTINATION);
  });

  it('sizeOf returns the constant itself, never the value it is given', () => {
    for (const size of signupChoice.SIZES) {
      const typed = [...size].join('');
      expect(signupChoice.sizeOf(typed)).toBe(size);
      expect(signupChoice.SIZES).toContain(signupChoice.sizeOf(typed));
    }
  });

  it.each([
    ['Growth'], ['GROWTH'], [' growth'], ['growth '], ['growth&next=//evil.example'], ['<script>alert(1)</script>'],
    [''], ['bookkeeping'], ['growth,pro'], [null], [undefined], [2], [['growth']], [{ size: 'growth' }],
  ])('%j is not a size', (value) => {
    expect(signupChoice.sizeOf(value)).toBeNull();
  });
});

describe('getSafeNext (unchanged) lets the three destinations pass', () => {
  it.each(Object.values(signupChoice.DESTINATIONS))('%s', (destination) => {
    expect(getSafeNext(`?next=${encodeURIComponent(destination)}`)).toBe(destination);
    expect(getSafeNext(new URLSearchParams({ next: destination }).toString())).toBe(destination);
  });
});

describe('the size key', () => {
  it('stored beside the flag, under the lower-cased e-mail, as the word', () => {
    signupChoice.store('New.Owner@Example.TEST', NOW, 'growth');
    expect(localStorage.getItem('t2.signupChoiceSize.new.owner@example.test')).toBe('growth');
    expect(localStorage.getItem('t2.signupChoice.new.owner@example.test')).toBe(String(NOW));
    expect(localStorage.length).toBe(2);
  });

  it('a flag stored without a size removes an older size', () => {
    signupChoice.store(EMAIL, NOW - 1000, 'pro');
    signupChoice.store(EMAIL, NOW);
    expect(localStorage.getItem(signupChoice.sizeKeyFor(EMAIL))).toBeNull();
    expect(signupChoice.freshDestination(EMAIL, NOW)).toBe('/accounting/subscription');
  });

  it('fresh flag: the stored size\'s constant destination', () => {
    for (const size of signupChoice.SIZES) {
      signupChoice.store(EMAIL, NOW, size);
      expect(signupChoice.freshDestination(EMAIL, NOW)).toBe(signupChoice.DESTINATIONS[size]);
    }
  });

  it('a stored value that is not a size: the plain destination, never the value', () => {
    signupChoice.store(EMAIL, NOW);
    for (const raw of ['Growth', '//evil.example', '/settings', 'growth&next=x']) {
      localStorage.setItem(signupChoice.sizeKeyFor(EMAIL), raw);
      expect(signupChoice.freshDestination(EMAIL, NOW)).toBe('/accounting/subscription');
    }
  });

  it('no flag: null, and the size is not read', () => {
    localStorage.setItem(signupChoice.sizeKeyFor(EMAIL), 'growth');
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    expect(signupChoice.freshDestination(EMAIL, NOW)).toBeNull();
    expect(getItem.mock.calls.map(([k]) => k)).not.toContain(signupChoice.sizeKeyFor(EMAIL));
  });

  it('a stale flag: null; both keys removed', () => {
    signupChoice.store(EMAIL, NOW - signupChoice.MAX_AGE_MS - 1, 'growth');
    expect(signupChoice.freshDestination(EMAIL, NOW)).toBeNull();
    expect(localStorage.length).toBe(0);
  });

  it('remove takes both keys', () => {
    signupChoice.store(EMAIL, NOW, 'starter');
    signupChoice.store('other@example.test', NOW, 'pro');
    signupChoice.remove(EMAIL);
    expect(localStorage.getItem(signupChoice.keyFor(EMAIL))).toBeNull();
    expect(localStorage.getItem(signupChoice.sizeKeyFor(EMAIL))).toBeNull();
    expect(localStorage.getItem(signupChoice.sizeKeyFor('other@example.test'))).toBe('pro');
  });

  it('storage that throws on the size read: the plain destination, no error', () => {
    signupChoice.store(EMAIL, NOW, 'growth');
    const real = Storage.prototype.getItem;
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (this: Storage, key: string) {
      if (key === signupChoice.sizeKeyFor(EMAIL)) throw new Error('storage denied');
      return real.call(this, key);
    });
    expect(signupChoice.freshDestination(EMAIL, NOW)).toBe('/accounting/subscription');
  });
});

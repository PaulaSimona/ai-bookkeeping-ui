// CON-6P — numbers as typed (AM-542 B 4), days in words (B 10) and the hash
// a draft is named by (B 8).
import { describe, expect, it } from 'vitest';
import { dayWords } from './days';
import { CREW_HOURS, DAY_HOURS, QUANTITY, parse, shown, unitsText } from './numbers';
import { sha256Hex } from './sha256';
import { W } from './words';

describe('hours', () => {
  it.each([
    ['7,5', '7.5', 750],
    ['7.5', '7.5', 750],
    ['.5', '0.5', 50],
    [',5', '0.5', 50],
    ['7.', '7', 700],
    ['24', '24', 2400],
    ['24.00', '24', 2400],
    ['08', '8', 800],
    [' 8 ', '8', 800],
    ['0', '0', 0],
  ])('"%s" is %s', (typed, text, units) => {
    expect(parse(typed, DAY_HOURS)).toEqual({ kind: 'ok', text, units });
  });

  it.each([
    ['24.25', W.errOver24],
    ['24.01', W.errOver24],
    ['100', W.errOver24],
    ['-1', W.errNumber],
    ['8h', W.errNumber],
    ['8 h', W.errNumber],
    ['7,5,5', W.errNumber],
    ['7.5.5', W.errNumber],
    ['1e2', W.errNumber],
    ['.', W.errNumber],
    ['+8', W.errNumber],
    ['7.555', W.errDecimals2],
  ])('"%s" is refused: %s', (typed, error) => {
    expect(parse(typed, DAY_HOURS)).toEqual({ kind: 'error', error });
  });

  it('an empty field is no number', () => {
    expect(parse('', DAY_HOURS)).toEqual({ kind: 'empty' });
    expect(parse('   ', DAY_HOURS)).toEqual({ kind: 'empty' });
  });

  it("an item's work hours may pass 24 (everybody's hours together), up to 9999.99", () => {
    expect(parse('32', CREW_HOURS)).toEqual({ kind: 'ok', text: '32', units: 3200 });
    expect(parse('9999.99', CREW_HOURS)).toEqual({ kind: 'ok', text: '9999.99', units: 999999 });
    expect(parse('10000', CREW_HOURS)).toEqual({ kind: 'error', error: W.errTooLarge });
  });
});

describe('quantities', () => {
  it.each([
    ['12.345', '12.345', 12345],
    ['12,345', '12345', 12345000], // AM-552 B 1: one comma and three digits is a thousand
    ['0.001', '0.001', 1],
    ['400', '400', 400000],
    ['999999999.999', '999999999.999', 999999999999],
  ])('"%s" is %s', (typed, text, units) => {
    expect(parse(typed, QUANTITY)).toEqual({ kind: 'ok', text, units });
  });

  it.each([
    ['12.3456', W.errDecimals3],
    ['1000000000', W.errTooLarge],
    ['-0.5', W.errNumber],
  ])('"%s" is refused: %s', (typed, error) => {
    expect(parse(typed, QUANTITY)).toEqual({ kind: 'error', error });
  });

  it('as the server writes them, as a person reads them', () => {
    expect(shown('400.000')).toBe('400');
    expect(shown('12.500')).toBe('12.5');
    expect(shown('7.50')).toBe('7.5');
    expect(shown('0.000')).toBe('0');
    expect(unitsText(12345, 3)).toBe('12.345');
    expect(unitsText(50, 2)).toBe('0.5');
  });
});

describe('a day in words is the date of the answer, whatever the phone\'s zone', () => {
  it.each([
    ['2026-12-29', 'Tuesday 29 December'],
    ['2026-12-27', 'Sunday 27 December'],
    ['2027-01-01', 'Friday 1 January'],
    ['2028-02-29', 'Tuesday 29 February'],
  ])('%s is %s', (iso, words) => {
    for (const tz of ['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'America/Vancouver', 'UTC']) {
      process.env.TZ = tz;
      expect(dayWords(iso)).toBe(words);
    }
    delete process.env.TZ;
  });
});

describe('sha256', () => {
  it.each([
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq', '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
  ])('the FIPS 180-4 example "%s"', (text, hex) => {
    expect(sha256Hex(text)).toBe(hex);
  });

  it("letters beyond ASCII are hashed as UTF-8, as Node's hash does", async () => {
    const { createHash } = await import('node:crypto');
    for (const text of ['é', 'Łódź', '日本', '🙂']) expect(sha256Hex(text)).toBe(createHash('sha256').update(text, 'utf8').digest('hex'));
  });

  it('a long text (several blocks) is the same as Node\'s', async () => {
    const { createHash } = await import('node:crypto');
    for (const n of [55, 56, 63, 64, 65, 119, 1000]) {
      const text = 'x'.repeat(n);
      expect(sha256Hex(text)).toBe(createHash('sha256').update(text).digest('hex'));
    }
  });
});

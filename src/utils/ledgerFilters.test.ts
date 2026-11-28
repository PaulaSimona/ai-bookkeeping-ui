// ledgerFilters (S98 D16): the Ledger pages' account option label and the
// general ledger export's period, from the page's two date inputs.
import { describe, expect, it } from 'vitest';
import {
  GENERAL_LEDGER_CAPTION,
  GENERAL_LEDGER_DATES_HINT,
  INVALID_ACCOUNT_DETAIL,
  accountOptionLabel,
  generalLedgerPeriod,
} from './ledgerFilters';

describe('generalLedgerPeriod', () => {
  it('both dates set → a custom period with exactly those dates', () => {
    expect(generalLedgerPeriod('2026-03-01', '2026-03-31')).toEqual({
      period: 'custom',
      date_from: '2026-03-01',
      date_to: '2026-03-31',
    });
  });

  it.each([
    [null, null],
    ['', ''],
    [null, ''],
  ])('both empty (%j, %j) → year to date', (from, to) => {
    expect(generalLedgerPeriod(from, to)).toEqual({ period: 'ytd' });
  });

  it.each([
    ['2026-03-01', null],
    [null, '2026-03-31'],
    ['2026-03-01', ''],
    ['', '2026-03-31'],
  ])('exactly one set (%j, %j) → no period at all', (from, to) => {
    expect(generalLedgerPeriod(from, to)).toBeNull();
  });
});

describe('accountOptionLabel', () => {
  it('reads "code · name", and marks an inactive account', () => {
    expect(accountOptionLabel({ code: '1000', name: 'Invented chequing', is_active: true })).toBe(
      '1000 · Invented chequing',
    );
    expect(accountOptionLabel({ code: '9990', name: 'Invented suspense', is_active: false })).toBe(
      '9990 · Invented suspense (inactive)',
    );
  });
});

describe('the wording', () => {
  it('is the wording the fence asked for', () => {
    expect(GENERAL_LEDGER_DATES_HINT).toBe('Set both dates, or clear both for year to date.');
    expect(GENERAL_LEDGER_CAPTION).toBe(
      "Exports every account for these dates. Tabs and filters don't apply.",
    );
    expect(INVALID_ACCOUNT_DETAIL).toBe('Invalid account.');
  });
});

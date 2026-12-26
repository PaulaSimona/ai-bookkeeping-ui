// formatMoney (J1c-3a, R-J1C-6): the server's two-decimal string, shown as it
// is — grouped by thousands, a dollar sign, a minus kept as a minus — never
// turned into a number, never rounded.
import { describe, expect, it } from 'vitest';
import { formatMoney } from './money';

describe('formatMoney', () => {
  it('groups the thousands and keeps the two decimals', () => {
    expect(formatMoney('0.00')).toBe('$0.00');
    expect(formatMoney('12.50')).toBe('$12.50');
    expect(formatMoney('1234.50')).toBe('$1,234.50');
    expect(formatMoney('1234567.89')).toBe('$1,234,567.89');
  });

  it('shows a minus as a minus, and never a minus on zero', () => {
    expect(formatMoney('-1234.50')).toBe('-$1,234.50');
    expect(formatMoney('-0.00')).toBe('$0.00');
  });

  it('never rounds: digits a float would lose stay as sent', () => {
    expect(formatMoney('90071992547409.93')).toBe('$90,071,992,547,409.93');
    expect(formatMoney('10.125')).toBe('$10.125');
    expect(formatMoney('7')).toBe('$7.00');
  });

  it('shows anything that is not a plain decimal as sent', () => {
    expect(formatMoney('n/a')).toBe('n/a');
    expect(formatMoney(null)).toBe('');
  });
});

// CON-3U — how the server's strings are shown. Every number stays the
// server's: these helpers only move a decimal point or drop trailing zeros in
// the string; nothing is added, multiplied or rounded in the browser.
const DECIMAL = /^(-)?(\d+)(?:\.(\d+))?$/;

// "80.00" → "80", "12.50" → "12.5", "400.000" → "400".
export const plain = (value: string | null | undefined): string => {
  if (value == null) return '';
  const m = DECIMAL.exec(value.trim());
  if (!m) return value;
  const [, minus = '', whole, fraction = ''] = m;
  const kept = fraction.replace(/0+$/, '');
  return `${minus}${whole.replace(/^0+(?=\d)/, '')}${kept ? `.${kept}` : ''}`;
};

// A share as the server stores it ("0.1500", "0.05000") shown as a percent
// ("15%", "5%"): the decimal point moved two places in the string.
export const percent = (value: string | null | undefined): string => {
  if (value == null) return '';
  const m = DECIMAL.exec(value.trim());
  if (!m) return value;
  const [, minus = '', whole, fraction = ''] = m;
  const digits = `${whole}${fraction.padEnd(2, '0')}`;
  const cut = whole.length + 2;
  return `${minus}${plain(`${digits.slice(0, cut)}.${digits.slice(cut) || '0'}`)}%`;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = /^(\d{4})-(\d{2})-(\d{2})/;

// "2027-02-03" → "Feb 3" (no year), the day as written by the server.
export const shortDay = (iso: string | null | undefined): string => {
  const m = iso ? DAY.exec(iso) : null;
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}` : '';
};

// "2027-02-03" → "Feb 3, 2027".
export const longDay = (iso: string | null | undefined): string => {
  const m = iso ? DAY.exec(iso) : null;
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : '';
};

// YYYY-MM-DD strings compare as days.
export const before = (a: string, b: string): boolean => a.slice(0, 10) < b.slice(0, 10);

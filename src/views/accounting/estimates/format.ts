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

const FULL_MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// "2027-01-01" → "January 1, 2027" (AM-585 B 5).
export const fullDay = (iso: string | null | undefined): string => {
  const m = iso ? DAY.exec(iso) : null;
  return m ? `${FULL_MONTHS[Number(m[2]) - 1]} ${Number(m[3])}, ${m[1]}` : '';
};

// AM-585 B 5: a day before the estimate's date, or more than a year after it.
export const oddDay = (day: string | null | undefined, estimateDate: string | null | undefined): boolean => {
  const m = estimateDate ? DAY.exec(estimateDate) : null;
  if (!day || !m) return false;
  return before(day, estimateDate!) || before(`${String(Number(m[1]) + 1).padStart(4, '0')}-${m[2]}-${m[3]}`, day);
};

// AM-588 B 6: a day that may have its day and month changed over (April 1 for
// January 4): changed back it is a day from the estimate's date to 60 days
// after it, and the day shown is later than those 60 days. That day, or null.
const MEANT_DAYS = 60;
const dayNumber = (m: RegExpExecArray) => Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86_400_000;
export const meantDay = (day: string | null | undefined, estimateDate: string | null | undefined): string | null => {
  const shown = day ? DAY.exec(day) : null;
  const from = estimateDate ? DAY.exec(estimateDate) : null;
  if (!shown || !from || Number(shown[3]) > 12) return null;
  const back = `${shown[1]}-${shown[3]}-${shown[2]}`;
  const first = dayNumber(from);
  const meant = dayNumber(DAY.exec(back)!);
  return meant >= first && meant <= first + MEANT_DAYS && dayNumber(shown) > first + MEANT_DAYS ? back : null;
};

// YYYY-MM-DD strings compare as days.
export const before = (a: string, b: string): boolean => a.slice(0, 10) < b.slice(0, 10);

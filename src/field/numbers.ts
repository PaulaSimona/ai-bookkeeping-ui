// CON-6P — hours and quantities as a foreman types them (AM-542 B 4): "7.5"
// and "7,5" both; ".5" and "7." too. No sign, no unit, no exponent. Numbers are
// kept as whole hundredths (hours) or thousandths (quantities), never floats,
// and are sent as the text of that number ("7.5"), which the server reads to
// the cent (report_serializers: hours 2 decimals, quantities 3).
import { W } from './words';

export type Parsed = { kind: 'empty' } | { kind: 'error'; error: string } | { kind: 'ok'; text: string; units: number };

export type Rule = { decimals: 2 | 3; wholeDigits: number; maxUnits?: number; maxWords?: string; thousands?: boolean };

/** A person's or a machine's hours of a day: 0 to 24 (MAX_REPORT_HOURS). */
export const DAY_HOURS: Rule = { decimals: 2, wholeDigits: 2, maxUnits: 2400, maxWords: W.errOver24 };
/** An item's work hours (the server's crew_hours): up to 9999.99 (max_digits 6, 2 decimals). */
export const CREW_HOURS: Rule = { decimals: 2, wholeDigits: 4 };
/** AM-556 A 1: an item's "Hours each": 0.01 to 24.00, two decimals (0 is nothing, as an empty field). */
export const HOURS_EACH: Rule = DAY_HOURS;
/** AM-556 A 1: the most people of one item's row (workers 1 to 60). */
export const MAX_PEOPLE = 60;
/** A quantity: up to 999999999.999 (max_digits 12, 3 decimals); "1,234" is a thousand (AM-552 B 1). */
export const QUANTITY: Rule = { decimals: 3, wholeDigits: 9, thousands: true };

/**
 * AM-552 B 1, a quantity's commas (the office's ReportForm has the same rule,
 * written again: this page imports nothing of the app). One comma, then
 * exactly three digits at the end or before a dot, and something other than 0
 * before it: a thousand ("1,234" = 1234, "1,234.5" = 1234.5). Every other
 * single comma is the decimal mark ("7,5", "1,23", "0,250"). Two commas or more
 * are thousands when the groups are right ("1,234,567"), else refused (null).
 * A dot is always the decimal mark.
 */
export function quantityCommas(t: string): string | null {
  const commas = t.split(',').length - 1;
  if (commas === 0) return t;
  if (commas === 1) {
    const m = /^(\d*),(\d{3})(\.\d*)?$/.exec(t);
    return m && /[1-9]/.test(m[1]) ? `${m[1]}${m[2]}${m[3] ?? ''}` : t.replace(',', '.');
  }
  const m = /^([1-9]\d{0,2})((?:,\d{3})+)(\.\d*)?$/.exec(t);
  return m ? `${m[1]}${m[2].replace(/,/g, '')}${m[3] ?? ''}` : null;
}

export function parse(raw: string, rule: Rule): Parsed {
  const trimmed = raw.trim();
  if (trimmed === '') return { kind: 'empty' };
  // Hours as before (AM-552 B 1): the first comma is the decimal mark.
  const t = rule.thousands ? quantityCommas(trimmed) : trimmed.replace(',', '.');
  if (t === null) return { kind: 'error', error: W.errNumber };
  const m = /^(\d*)(?:\.(\d*))?$/.exec(t);
  if (!m || (m[1] === '' && (m[2] ?? '') === '')) return { kind: 'error', error: W.errNumber };
  const whole = m[1].replace(/^0+(?=\d)/, '') || '0';
  const frac = (m[2] ?? '').replace(/0+$/, '');
  if (frac.length > rule.decimals) return { kind: 'error', error: rule.decimals === 2 ? W.errDecimals2 : W.errDecimals3 };
  if (whole.length > rule.wholeDigits) return { kind: 'error', error: rule.maxWords ?? W.errTooLarge };
  const units = Number(whole) * 10 ** rule.decimals + Number((frac || '0').padEnd(rule.decimals, '0'));
  if (rule.maxUnits !== undefined && units > rule.maxUnits) return { kind: 'error', error: rule.maxWords ?? W.errTooLarge };
  return { kind: 'ok', text: frac ? `${whole}.${frac}` : whole, units };
}

/** Whole hundredths or thousandths as the shortest text: 750 (2) → "7.5". */
export function unitsText(units: number, decimals: 2 | 3): string {
  const scale = 10 ** decimals;
  const whole = Math.floor(units / scale);
  const frac = String(units % scale).padStart(decimals, '0').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : String(whole);
}

/** A number as the server writes it ("8.00", "400.000") → as a person reads it ("8", "400"). */
export function shown(server: string | null | undefined): string {
  if (server == null) return '';
  const m = /^(\d+)(?:\.(\d+))?$/.exec(server);
  if (!m) return server;
  const frac = (m[2] ?? '').replace(/0+$/, '');
  return frac ? `${m[1]}.${frac}` : m[1];
}

/** A server number in whole units (for comparing what was stored with what is typed). */
export function serverUnits(server: string | null | undefined, decimals: 2 | 3): number {
  const p = parse(shown(server) || '0', { decimals, wholeDigits: 12 });
  return p.kind === 'ok' ? p.units : NaN;
}

/** AM-556 A 1: an item's "People": a whole number from 1 to 60, typed with digits only. */
export function parsePeople(raw: string): Parsed {
  const t = raw.trim();
  if (t === '') return { kind: 'empty' };
  const n = /^\d{1,3}$/.test(t) ? Number(t) : NaN;
  if (!(n >= 1 && n <= MAX_PEOPLE)) return { kind: 'error', error: W.errPeople };
  return { kind: 'ok', text: String(n), units: n };
}

/**
 * AM-556 A 2, a report sent before (or a draft of the old kind): its total, in
 * hundredths, divided by its people, when that is exact to the hundredth and at
 * most 24 h each; else null (the total then stands as it is).
 */
export function splitTotal(units: number, people: number): number | null {
  if (!(units > 0) || !(people >= 1) || people > MAX_PEOPLE || units % people !== 0) return null;
  const each = units / people;
  return each <= (DAY_HOURS.maxUnits ?? 0) ? each : null;
}

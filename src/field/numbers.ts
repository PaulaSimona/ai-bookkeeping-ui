// CON-6P — hours and quantities as a foreman types them (AM-542 B 4): "7.5"
// and "7,5" both; ".5" and "7." too. No sign, no unit, no exponent. Numbers are
// kept as whole hundredths (hours) or thousandths (quantities), never floats,
// and are sent as the text of that number ("7.5"), which the server reads to
// the cent (report_serializers: hours 2 decimals, quantities 3).
import { W } from './words';

export type Parsed = { kind: 'empty' } | { kind: 'error'; error: string } | { kind: 'ok'; text: string; units: number };

export type Rule = { decimals: 2 | 3; wholeDigits: number; maxUnits?: number; maxWords?: string };

/** A person's or a machine's hours of a day: 0 to 24 (MAX_REPORT_HOURS). */
export const DAY_HOURS: Rule = { decimals: 2, wholeDigits: 2, maxUnits: 2400, maxWords: W.errOver24 };
/** An item's work hours (the server's crew_hours): up to 9999.99 (max_digits 6, 2 decimals). */
export const CREW_HOURS: Rule = { decimals: 2, wholeDigits: 4 };
/** A quantity: up to 999999999.999 (max_digits 12, 3 decimals). */
export const QUANTITY: Rule = { decimals: 3, wholeDigits: 9 };

export function parse(raw: string, rule: Rule): Parsed {
  const t = raw.trim().replace(',', '.');
  if (t === '') return { kind: 'empty' };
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

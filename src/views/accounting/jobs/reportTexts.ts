// CON-6O — the words of the office's daily-report screens (AM-542 D), in one
// place (listed in the build report). The server's own words (refusals, the
// link's note) are never copied here: the screens show what the server sends.
// The cost is "the cost by your rates", never the other word (AM-524 4).
import { longDay } from '@/views/accounting/estimates/format';
import type { Counts, DayState, Filled, NoWorkReason } from '@/hooks/useDailyReports';

// ── The days (D 1) ───────────────────────────────────────────────────────────
export const T_DAILY_REPORTS = 'Daily reports';
export const countsLine = (c: Counts) => `Sent ${c.sent} · No work ${c.no_work} · Missing ${c.missing}`;
export const STATE_WORDS: Record<Exclude<DayState, null>, string> = { sent: 'Sent', no_work: 'No work', missing: 'Missing' };
export const dayWords = (weekday: string, day: string) => `${weekday}, ${longDay(day)}`;
export const T_SHOW_MORE = 'Show more';
export const T_DAYS_LOADING = 'Loading the daily reports…';
export const T_DAYS_FAILED = 'Could not load the daily reports.';
export const T_NO_DAYS = 'No days yet: the job starts later.';
export const T_CORRECTED = 'Corrected';
export const T_MORE_THAN_JOB = 'More than the job has';
export const T_OPEN = 'Open';
export const T_CLOSE = 'Close';

// "5:30 pm": the time of the browser, as the other screens show a time.
export const timeWords = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const h = d.getHours();
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h < 12 ? 'am' : 'pm'}`;
};
const localDay = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
// "by Dave Miller, 5:30 pm" or "filled in by your office".
export const byWords = (f: Filled): string =>
  f.filled_by_kind === 'owner' ? 'filled in by your office' : `by ${f.filled_by_person ?? f.for_person ?? ''}, ${timeWords(f.sent_at)}`;
// An older version: who and when ("by Dave Miller, Dec 29, 2026, 1:51 pm").
export const whoWhen = (f: Filled): string => {
  const when = `${longDay(localDay(f.sent_at))}, ${timeWords(f.sent_at)}`;
  return f.filled_by_kind === 'owner' ? `Filled in by your office, ${when}` : `By ${f.filled_by_person ?? f.for_person ?? ''}, ${when}`;
};

// ── A report opened (D 2) ────────────────────────────────────────────────────
export const reportTitle = (weekday: string, day: string) => `Report of ${dayWords(weekday, day)}`;
export const T_REPORT_LOADING = 'Loading the report…';
export const T_REPORT_FAILED = 'Could not load the report.';
export const T_NO_WORK_DAY = 'No work that day';
export const REASON_WORDS: Record<NoWorkReason, string> = { weather: 'Weather', waiting: 'Waiting', other: 'Other' };
export const T_WHAT_DONE = 'What was done';
export const T_ITEM = 'Item';
export const T_QUANTITY = 'Quantity';
export const T_CREW_HOURS = 'Crew hours';
export const T_LABOUR = 'Labour';
export const T_EQUIPMENT = 'Equipment';
export const T_PEOPLE = 'People';
export const T_NAME = 'Name';
export const T_HOURS = 'Hours';
export const T_REGULAR = 'Regular';
export const T_OVERTIME = 'Overtime';
export const T_DOUBLE = 'Double';
export const T_RATE = 'Rate';
export const T_AMOUNT = 'Amount';
export const T_RENTED = "rented, the supplier's invoice is the cost";
export const T_EXPECTED = 'Expected';
export const T_NOTE = 'Note';
export const T_COST = 'Cost by your rates';
export const T_TOTAL = 'Total';
export const T_NOT_BOOKS = 'This is the cost of the job by your rates. It is not an entry in your books.';
export const T_NO_RATE = 'No rate';
const names = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
export const rateMissing = (list: string[]) => `No rate on this day for ${names(list)}. Add it in Settings → Construction, then correct the report.`;
export const T_OLDER = 'Older versions';
export const T_NOT_COUNTING = 'An older version. It no longer counts.';
export const T_SHOW_CURRENT = 'Show the report that counts';

// ── The items' table (D 4) ───────────────────────────────────────────────────
export const T_REPORTED = 'Reported to date';

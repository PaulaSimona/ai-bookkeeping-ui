// CON-6O — the words of the office's daily-report screens (AM-542 D), in one
// place (listed in the build report). The server's own words (refusals, the
// link's note) are never copied here: the screens show what the server sends.
// The cost is "the cost by your rates", never the other word (AM-524 4).
import { longDay } from '@/views/accounting/estimates/format';
import type { DayState, Filled, NoWorkReason } from '@/hooks/useDailyReports';
import { endDot } from '@/utils/endDot';

// ── The days (D 1) ───────────────────────────────────────────────────────────
export const T_DAILY_REPORTS = 'Daily reports';
export const STATE_WORDS: Record<Exclude<DayState, null>, string> = { sent: 'Sent', no_work: 'No work', missing: 'Missing' };
// AM-546 3: today without a report is not missing yet (the server's count leaves today out too).
export const T_NOT_YET = 'Not yet';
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
export const localDay = (iso: string): string => {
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
// AM-545 C 1: the hours at an item are everybody's, added up (the server's key stays crew_hours).
export const T_WORK_HOURS = 'Work hours';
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
export const rateMissing = (list: string[]) => `No rate on this day for ${endDot(names(list))} Add it in Settings → Construction, then correct the report.`;
export const T_OLDER = 'Older versions';
export const T_NOT_COUNTING = 'An older version. It no longer counts.';
// AM-556 A 3: the report opened, under an item's work hours; the row without an item.
export const peopleTimes = (n: number, hours: string) => `${people(n)} × ${hours} h`;
export const T_OTHER_WORK_ROW = 'Other work';
// AM-556 A 4: the days, "Misc Crew · 4 people · 33 h · by Dave Miller, 12:04 pm".
export const dayPeople = (n: number, hours: string) => `${people(n)} · ${plainNumber(hours)} h`;
// A server number as a person reads it: "33.00" → "33", "7.50" → "7.5" (no sum, no rounding).
export const plainNumber = (n: string | null | undefined): string => {
  const m = /^(\d+)(?:\.(\d+))?$/.exec(n ?? '');
  if (!m) return n ?? '';
  const frac = (m[2] ?? '').replace(/0+$/, '');
  return frac ? `${m[1]}.${frac}` : m[1];
};
// AM-556 B: an older version opened under its own line.
export const olderTitle = (time: string) => `Older version, ${time}. It no longer counts.`;
export const T_WHAT_CHANGED = 'What changed';
export const changedLine = (label: string, from: string, to: string) => `${label}: ${from} → ${to}`;
export const T_NOTE_CHANGED = 'Note changed';
export const T_WHY_CHANGED = 'Why changed';
// AM-560 4: a day turned to no work, or back: one line, with why ("Worked → No work: rain").
const noWorkWhy = (why: string) => `No work${why ? `: ${why}` : ''}`;
export const workedToNoWork = (why: string) => `Worked → ${noWorkWhy(why)}`;
export const noWorkToWorked = (why: string) => `${noWorkWhy(why)} → Worked`;
export const T_SHOW_CURRENT = 'Show the report that counts';

// ── The items' table (D 4) ───────────────────────────────────────────────────
export const T_REPORTED = 'Reported to date';

// ── The foreman's link (D 5) ─────────────────────────────────────────────────
export const firstName = (fullName: string) => fullName.trim().split(/\s+/)[0] ?? '';
// AM-546 4: the same words for a woman or a man.
export const T_LINK_LABEL = 'Link for daily reports';
export const T_COPY_LINK = 'Copy link';
// AM-556 C 2.
export const T_EMAIL_LINK = 'E-mail the link';
export const emailed = (first: string) => `E-mailed to ${endDot(first)}`;
export const copiedFor = (first: string) => `Link copied. Paste it into a message to ${endDot(first)}`;
export const T_TEXT_LINK = 'Text the link';
export const T_MORE = 'More';
export const T_NEW_LINK = 'New link';
export const T_STOP_LINK = 'Stop this link';
export const T_NEW_TITLE = 'Make a new link?';
export const oldStops = (first: string) => `${first}'s old link will stop working.`;
export const T_STOP_TITLE = 'Stop this link?';
export const linkStops = (first: string) => `${first}'s link will stop working.`;
export const smsBody = (first: string, link: string) => `Hi ${first}, here is your link for daily reports: ${link}`;
export const T_NEW_COPIED = 'New link copied. The old one no longer works.';
export const T_COPY_BY_HAND = 'Copy the link from this field.';
export const T_LINK_FIELD = "The foreman's link";
export const T_STOPPED = 'The link is stopped.';
export const T_LINKS_OFF = "The foreman's link is not switched on yet.";
export const T_LINK_LOST = 'Could not reach the server. Try again.';
export const T_LINK_FAILED = 'Could not get the link.';
// AM-560 2 (F-R1): "E-mail the link" refused for too many: the person's 5 a day, or the user's 10 an hour.
export const T_EMAIL_DAY_LIMIT = 'You e-mailed this link 5 times today. Try again tomorrow, or press Copy link.';
export const T_EMAIL_HOUR_LIMIT = 'Too many e-mails in one hour. Try again later.';

// ── Fill in and correct (D 3) ────────────────────────────────────────────────
export const T_FILL_IN = 'Fill in';
export const T_CORRECT = 'Correct';
export const fillTitle = (weekday: string, day: string) => `Fill in ${dayWords(weekday, day)}`;
export const correctTitle = (weekday: string, day: string) => `Correct the report of ${dayWords(weekday, day)}`;
export const T_DID_WORK = 'Did the crew work?';
export const T_YES = 'Yes';
export const T_WHY = 'Why';
export const T_WHO_WORKED = 'Who worked';
export const T_PEOPLE_LOADING = 'Loading the people…';
export const T_ADD_PERSON = 'Add a person';
export const T_CHOOSE_PERSON = 'Choose a person';
export const T_EIGHT_FOR_ALL = '8 h for everybody';
// AM-545 D 2 (E: the office the same way); AM-556 A 2: the help line about added-up hours goes.
export const placedLine = (placed: string, total: string) => `${placed} of ${total} h placed.`;
export const soFar = (toDate: string, quantity: string, unit: string) =>
  `${Number(toDate).toLocaleString('en-CA', { maximumFractionDigits: 3 })} of ${Number(quantity).toLocaleString('en-CA', { maximumFractionDigits: 3 })} ${unit} so far`.trim();
export const T_ADD_ITEM = 'Add an item';
export const T_CHOOSE_ITEM = 'Choose an item';
export const T_OTHER_WORK = 'Other work (travel, waiting)';
// AM-556 A 2: each item and Other work: People and Hours each, the total under them.
export const T_HOURS_EACH = 'Hours each';
export const rowTotal = (hours: string) => `Total ${hours} h`;
export const allOnItem = (hours: string) => `All ${hours} h are on this item.`;
// AM-560 1: one item and other work: the item takes what is left.
export const restOnItem = (hours: string) => `The other ${hours} h are on this item.`;
const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;
export const peopleTotal = (n: number, hours: string) => `${people(n)}, ${hours} h`;
// A wrong number at its field (the phone's words).
export const T_PEOPLE_WRONG = 'Type a whole number from 1 to 60.';
export const T_PEOPLE_MISSING = 'Type how many people.';
export const T_NOT_A_NUMBER = 'Type a number, like 7.5.';
export const T_DECIMALS_2 = 'At most 2 decimals.';
export const T_OVER_24 = 'At most 24 h.';
export const T_ADD_EQUIPMENT = 'Add equipment';
export const T_CHOOSE_EQUIPMENT = 'Choose equipment';
export const T_ON = 'On';
export const T_WHOLE_JOB = 'The whole job';
export const T_REMOVE = 'Remove';
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
// AM-545 D 3: one item alone takes all the hours: "1 item, all 16 h.".
// AM-557 6: ", other work" as the phone says it (AM-552 B 5): "3 items, other work." · "Other work."
export const summary = (people: number, hours: string, items: number, allHours?: string, other = false) =>
  `${plural(people, 'person', 'people')}, ${hours} h. ${items === 0 && other ? 'Other work' : `${plural(items, 'item', 'items')}${allHours ? `, all ${allHours} h` : ''}${other ? ', other work' : ''}`}.`;
export const T_NOTHING = 'Fill in the people, the work or a note.';
export const T_SAVE = 'Save';
export const T_SAVING = 'Saving…';
export const T_CANCEL = 'Cancel';
export const T_SAVED = 'Saved.';
export const T_LOST = 'No answer from the server. Press Save again: the report is stored only once.';
export const T_TOO_MANY = 'Too many tries. Wait a little and press Save again.';
export const T_FIRST_ARRIVED = 'Your first numbers arrived.';
export const T_CORRECT_MINE = 'Correct it with my numbers';
export const T_YES_SAVE = 'Yes, save it';
export const T_GO_BACK = 'Go back';
export const overLine = (description: string, today: string, toDate: string, quantity: string, unit: string) =>
  `${description}: ${Number(today).toLocaleString('en-CA', { maximumFractionDigits: 3 })} ${unit} on this day, ${soFar(toDate, quantity, unit)}`;
export const T_SAVE_FAILED = 'Could not save the report.';
export const T_LISTS_FAILED = 'Could not load the people or the equipment.';

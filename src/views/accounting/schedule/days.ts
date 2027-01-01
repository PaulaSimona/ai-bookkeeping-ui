// CON-8c, CON-8d — the days, the columns and the bars of the page "Schedule". Pure:
// no request, no React. Days are the server's YYYY-MM-DD strings and compare
// as strings; "today" is always the answer's, never the browser's.
import type { AskedJob, Booking, Conflict, ConflictKind, ScheduleJob, ScheduleWindow } from '@/hooks/useSchedule';

const DAY_MS = 86_400_000;
const utc = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
export const plusDays = (iso: string, n: number): string => new Date(utc(iso) + n * DAY_MS).toISOString().slice(0, 10);
export const daysFrom = (a: string, b: string): number => Math.round((utc(b) - utc(a)) / DAY_MS);
// 0 Monday … 6 Sunday
export const weekday = (iso: string): number => (new Date(utc(iso)).getUTCDay() + 6) % 7;
export const mondayOf = (iso: string): string => plusDays(iso, -weekday(iso));
export const isDay = (value: string | null): value is string => {
  if (!value || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const at = utc(value);
  return !Number.isNaN(at) && new Date(at).toISOString().slice(0, 10) === value;
};

// ── What is shown ────────────────────────────────────────────────────────────
export type View = '1' | '4' | 'all';
export interface Span {
  from: string;
  to: string;
}
export const ALL_DAYS = 182;
// The longest window the server answers.
export const MOST_DAYS_READ = ALL_DAYS;
// Five weeks are asked for even when one is shown: from this week's Monday
// they hold the four weeks from today, so each conflict can be said by name.
const ASK_DAYS = 35;
export const askDays = (view: View) => (view === 'all' ? ALL_DAYS : ASK_DAYS);
export const stepDays = (view: View) => (view === 'all' ? ALL_DAYS : view === '4' ? 28 : 7);
export const touches = (first: string, last: string | null, span: Span) => first <= span.to && (last === null || last >= span.from);

// The last day of a job as it is drawn: a closed job ends on its closing day.
export const jobEnd = (job: ScheduleJob): string | null => {
  if (job.status !== 'closed' || !job.closed_on) return job.finish_date;
  return job.finish_date && job.finish_date < job.closed_on ? job.finish_date : job.closed_on;
};

// "All" ends with the last week that holds something: four weeks at least,
// twenty-six at most (the server's longest window). On a weekend that opens on
// the week that comes the answer begins a week earlier: twenty-five.
export const shownSpan = (view: View, from: string, data: ScheduleWindow | null): Span => {
  if (view !== 'all') return { from, to: plusDays(from, stepDays(view) - 1) };
  const ends = data ? [...data.bookings.map((b) => b.last_day), ...data.jobs.map((j) => jobEnd(j) ?? j.start_date)] : [];
  const last = ends.reduce((a, b) => (b > a ? b : a), from);
  const most = data && daysFrom(data.from, from) === 7 ? 25 : 26;
  const weeks = Math.min(most, Math.max(4, Math.floor(daysFrom(from, last) / 7) + 1));
  return { from, to: plusDays(from, weeks * 7 - 1) };
};

// ── The columns ──────────────────────────────────────────────────────────────
export interface Column {
  first: string;
  last: string;
  week: boolean;
  today: boolean;
  // The name of the day the company does not work.
  off: string | null;
  // The first column of a week (a stronger line at its left).
  starts: boolean;
}

// A booking works Monday to Friday, its Saturdays or Sundays when it says so,
// and never a day off (schedule_service.works).
export const worksOn = (b: Pick<Booking, 'first_day' | 'last_day' | 'saturday' | 'sunday'>, day: string, off: Map<string, string>): boolean => {
  if (day < b.first_day || day > b.last_day || off.has(day)) return false;
  const w = weekday(day);
  return w < 5 || (w === 5 ? b.saturday : b.sunday);
};

// Does the booking work on any day from `first` to `last`? (R-12: the first
// or the last day of a booking may be a Sunday that nobody works.)
export const worksWithin = (b: Booking, first: string, last: string, off: Map<string, string>): boolean => {
  const end = b.last_day < last ? b.last_day : last;
  for (let day = b.first_day > first ? b.first_day : first; day <= end; day = plusDays(day, 1)) if (worksOn(b, day, off)) return true;
  return false;
};
export const worksBefore = (b: Booking, day: string, off: Map<string, string>) => worksWithin(b, b.first_day, plusDays(day, -1), off);
export const worksAfter = (b: Booking, day: string, off: Map<string, string>) => worksWithin(b, plusDays(day, 1), b.last_day, off);

// A new company, or weeks without a job: the page says so once.
export const noJobAtAll = (data: ScheduleWindow) => data.jobs.length === 0 && data.asked.length === 0 && data.first.without === 0;

export const daysOffOf = (data: ScheduleWindow) => new Map(data.days_off.map((d) => [d.day, d.name]));

// The week the page opens on (AM-577 A 7): today's; on a Saturday or a Sunday
// on which no crew works, the week that comes. Null: the answer does not hold
// today, so it cannot say who works.
export const openingWeek = (data: ScheduleWindow): string | null => {
  const monday = mondayOf(data.today);
  if (weekday(data.today) < 5) return monday;
  if (data.from > data.today || data.to < data.today) return null;
  const off = daysOffOf(data);
  return data.bookings.some((b) => b.crew_id !== null && worksOn(b, data.today, off)) ? monday : plusDays(monday, 7);
};

// Monday to Friday; a Saturday or Sunday only where a booking works it, or
// where a job has no other day at all.
const weekendDays = (data: ScheduleWindow, off: Map<string, string>, span: Span): Set<string> => {
  const days = new Set<string>();
  for (let sat = plusDays(mondayOf(span.from), 5); sat <= span.to; sat = plusDays(sat, 7)) {
    for (const day of [sat, plusDays(sat, 1)]) {
      const worked = data.bookings.some((b) => worksOn(b, day, off));
      const only = data.jobs.some((j) => {
        const end = jobEnd(j);
        return end !== null && j.start_date <= day && end >= day && weekday(j.start_date) >= 5 && daysFrom(j.start_date, end) <= 6 - weekday(j.start_date);
      });
      if (worked || only) days.add(day);
    }
  }
  return days;
};

export const columnsOf = (data: ScheduleWindow, span: Span, weeks: boolean): Column[] => {
  const off = daysOffOf(data);
  const out: Column[] = [];
  if (weeks) {
    for (let day = span.from; day <= span.to; day = plusDays(day, 7)) {
      const last = plusDays(day, 6);
      out.push({ first: day, last, week: true, today: data.today >= day && data.today <= last, off: null, starts: true });
    }
    return out;
  }
  const weekend = weekendDays(data, off, span);
  for (let day = span.from; day <= span.to; day = plusDays(day, 1)) {
    if (weekday(day) >= 5 && !weekend.has(day)) continue;
    out.push({ first: day, last: day, week: false, today: day === data.today, off: off.get(day) ?? null, starts: weekday(day) === 0 });
  }
  return out;
};

// ── The bars ─────────────────────────────────────────────────────────────────
// One stretch of neighbouring columns. A booking is cut where it does not work
// (a day off, a Saturday only another crew works); a job runs from its start
// to its finish.
export interface Piece {
  at: number;
  wide: number;
}
const pieces = (columns: Column[], on: (c: Column) => boolean): Piece[] => {
  const out: Piece[] = [];
  columns.forEach((c, i) => {
    if (!on(c)) return;
    const last = out[out.length - 1];
    if (last && last.at + last.wide === i) last.wide += 1;
    else out.push({ at: i, wide: 1 });
  });
  return out;
};
export const bookingPieces = (b: Booking, columns: Column[], off: Map<string, string>): Piece[] =>
  pieces(columns, (c) => {
    if (!touches(b.first_day, b.last_day, { from: c.first, to: c.last })) return false;
    for (let day = c.first; day <= c.last; day = plusDays(day, 1)) if (worksOn(b, day, off)) return true;
    return false;
  });
export const jobPieces = (job: ScheduleJob, columns: Column[]): Piece[] =>
  pieces(columns, (c) => touches(job.start_date, jobEnd(job), { from: c.first, to: c.last }));

export interface Bar {
  booking: Booking;
  piece: Piece;
}
// Bookings that share a column stand one under the other; one booking keeps
// its line over all its pieces. In the order of the days, then of the hours.
export const lanesOf = (bookings: Booking[], columns: Column[], off: Map<string, string>): Bar[][] => {
  const lanes: { taken: Set<number>; bars: Bar[] }[] = [];
  const order = [...bookings].sort(
    (a, b) => a.first_day.localeCompare(b.first_day) || (a.start_time ?? '').localeCompare(b.start_time ?? '') || a.id.localeCompare(b.id),
  );
  for (const booking of order) {
    const mine = bookingPieces(booking, columns, off);
    if (!mine.length) continue;
    const cells = mine.flatMap((p) => Array.from({ length: p.wide }, (_, i) => p.at + i));
    let lane = lanes.find((l) => cells.every((c) => !l.taken.has(c)));
    if (!lane) {
      lane = { taken: new Set(), bars: [] };
      lanes.push(lane);
    }
    cells.forEach((c) => lane!.taken.add(c));
    mine.forEach((piece) => lane!.bars.push({ booking, piece }));
  }
  return lanes.map((l) => l.bars.sort((a, b) => a.piece.at - b.piece.at));
};

// A bar is red only on the days that are wrong: the piece is cut where the
// red begins and ends.
export const cutAt = (piece: Piece, red: (column: number) => boolean): Piece[] => {
  const out: Piece[] = [];
  for (let i = piece.at; i < piece.at + piece.wide; i += 1) {
    if (i > piece.at && red(i) === red(i - 1)) out[out.length - 1].wide += 1;
    else out.push({ at: i, wide: 1 });
  }
  return out;
};

// ── What is wrong ────────────────────────────────────────────────────────────
// AM-573 6: red only for two places at once and a machine in repair; amber for
// what is missing.
const RED: ConflictKind[] = ['crew_twice', 'machine_twice', 'machine_in_repair'];
export const isRed = (kind: ConflictKind) => RED.includes(kind);
// AM-577 A 1: the server gives one stretch, over a weekend too; a booking is
// red on a day of it only when it works that day and, for two places at once,
// another booking of the conflict does too. R-19: by the hour, one whose hours
// meet its own (A meets B, B meets C, but A does not meet C).
export const hoursMeet = (a: Booking, b: Booking) => !a.start_time || !a.end_time || !b.start_time || !b.end_time || (a.start_time < b.end_time && b.start_time < a.end_time);
export const redOf = (conflicts: Conflict[], booking: Booking, span: Span, bookings: Booking[], off: Map<string, string>, byHour = false): Conflict[] =>
  conflicts.filter((c) => {
    if (!isRed(c.kind) || !c.booking_ids.includes(booking.id) || !touches(c.first_day, c.last_day, span)) return false;
    const others = c.kind === 'machine_in_repair' ? null : bookings.filter((b) => b.id !== booking.id && c.booking_ids.includes(b.id) && (!byHour || hoursMeet(booking, b)));
    const last = c.last_day < span.to ? c.last_day : span.to;
    for (let day = c.first_day > span.from ? c.first_day : span.from; day <= last; day = plusDays(day, 1))
      if (worksOn(booking, day, off) && (!others || others.some((b) => worksOn(b, day, off)))) return true;
    return false;
  });

const AHEAD_DAYS = 28;
// The window that is held names everything of the four weeks from today, or
// the server's short list (`ahead`: the kind and the days) is used.
export const conflictsAhead = (data: ScheduleWindow): { named: Conflict[] | null; all: Pick<Conflict, 'kind' | 'first_day' | 'last_day'>[] } => {
  const soon = { from: data.today, to: plusDays(data.today, AHEAD_DAYS - 1) };
  if (data.from > soon.from || data.to < soon.to) return { named: null, all: data.ahead };
  const named = data.conflicts.filter((c) => touches(c.first_day, c.last_day, soon));
  return { named, all: named };
};

// ── What can be changed (CON-8d) ─────────────────────────────────────────────
// An older server says no `seen`: the page reads, and nothing on it changes a
// booking (AM-581 12).
export const canChange = (data: ScheduleWindow) => data.jobs.some((j) => typeof j.seen === 'string') || data.asked.some((a) => a.ask === 'past_finish');

// AM-577 C 1, AM-581 6: a job past its finish and still open. Its crew goes on
// to today: the same booking, from the day after the finish. Drawn only: it
// stands in no answer and makes no conflict.
export const pastFinish = (data: ScheduleWindow): AskedJob[] => data.asked.filter((a) => a.ask === 'past_finish');
export const lateBookings = (data: ScheduleWindow): Booking[] =>
  pastFinish(data).flatMap((a) =>
    data.bookings
      .filter((b) => b.crew_id !== null && a.booking_ids?.includes(b.id) && b.last_day < data.today)
      .map((b) => ({ ...b, first_day: plusDays(b.last_day, 1), last_day: data.today })),
  );

// The next working days as buttons (AM-581 2): from today, or from the start
// of a job that has not begun. Monday to Friday, a Saturday or Sunday only
// when somebody on the job works it, never a day off.
export const nextWorkDays = (data: ScheduleWindow, job: ScheduleJob, n: number): string[] => {
  const off = daysOffOf(data);
  const mine = data.bookings.filter((b) => b.job_id === job.id);
  const weekend = [5, 6].map((w) => mine.some((b) => (w === 5 ? b.saturday : b.sunday)));
  const out: string[] = [];
  for (let day = job.start_date > data.today ? job.start_date : data.today; out.length < n; day = plusDays(day, 1))
    if (!off.has(day) && (weekday(day) < 5 || weekend[weekday(day) - 5])) out.push(day);
  return out;
};

// The ten days of "The job goes until" (AM-586 3): the next ten; for a job
// that ends after them, ten around its finish: four before, the finish, five
// after. The finish of now always stands there, also when nobody works on it.
const STRIP = 10;
const STRIP_BEFORE = 4;
export const stripDays = (data: ScheduleWindow, job: ScheduleJob): string[] => {
  const next = nextWorkDays(data, job, STRIP);
  const finish = job.finish_date;
  if (finish === null || finish <= next[next.length - 1]) return next;
  const from = (start_date: string, n: number) => nextWorkDays(data, { ...job, start_date }, n);
  // Backwards: the last four working days before it.
  let before: string[] = [];
  for (let back = 7; before.length < STRIP_BEFORE; back += 7) before = from(plusDays(finish, -back), back).filter((d) => d < finish);
  return [...before.slice(-STRIP_BEFORE), finish, ...from(plusDays(finish, 1), STRIP - 1 - STRIP_BEFORE)];
};
// The days that have to be read before the strip can be shown: the days off
// (and who works a weekend) are known only inside the days that are held.
export const stripGaps = (data: ScheduleWindow, job: ScheduleJob): { from: string; days: number }[] => {
  const ten = nextWorkDays(data, job, STRIP);
  const shown = stripDays(data, job);
  const AROUND = 45;
  const gaps = [ten, ...(shown[0] === ten[0] ? [] : [shown])].filter((l) => l[0] < data.from || l[l.length - 1] > data.to);
  return gaps.map((l) => ({ from: plusDays(l[0], -AROUND), days: daysFrom(l[0], l[l.length - 1]) + 1 + 2 * AROUND }));
};
// What other answers know of the days off and of this job's bookings, added.
export const withDaysOf = (data: ScheduleWindow, more: ScheduleWindow[]): ScheduleWindow => ({
  ...data,
  days_off: [...data.days_off, ...more.flatMap((m) => m.days_off)],
  bookings: [...data.bookings, ...more.flatMap((m) => m.bookings)],
});

// The days a booking works from `first` on, `n` of them at most.
export const workDaysOf = (b: Booking, first: string, n: number, off: Map<string, string>): string[] => {
  const out: string[] = [];
  for (let day = first > b.first_day ? first : b.first_day; day <= b.last_day && out.length < n; day = plusDays(day, 1)) if (worksOn(b, day, off)) out.push(day);
  return out;
};

// How many working days later the other job has to go so that it no longer
// meets what was changed: counted on its own booking, from its first day to
// the last day that what was changed works. 0: moving it later does not help,
// because it has begun, or because it is the earlier of the two.
export const MOST_LATER_DAYS = 30;
export const daysToClear = (data: ScheduleWindow, clash: Conflict, otherJobId: string, changed: string[]): number => {
  const off = daysOffOf(data);
  const plain = { first_day: clash.first_day, last_day: clash.last_day, saturday: false, sunday: false };
  const among = data.bookings.filter((b) => clash.booking_ids.includes(b.id));
  const other = among.find((b) => b.job_id === otherJobId) ?? plain;
  const mine = among.filter((b) => changed.includes(b.job_id));
  // A job that has begun is not "the next one", also where this crew joins it later.
  const begun = (data.jobs.find((j) => j.id === otherJobId)?.start_date ?? other.first_day) < data.today || other.first_day < data.today;
  if (begun || mine.some((b) => b.first_day > other.first_day)) return 0;
  let last = clash.last_day;
  for (const b of mine) for (let day = b.last_day; day > last; day = plusDays(day, -1)) if (worksOn(b, day, off)) last = day;
  let n = 0;
  for (let day = other.first_day; day <= last; day = plusDays(day, 1)) if (worksOn({ ...other, last_day: last }, day, off)) n += 1;
  return n > MOST_LATER_DAYS ? 0 : Math.max(n, 1);
};

// ── Several jobs in a row (AM-586 1) ─────────────────────────────────────────
// A booking n working days later, as the server moves it: both ends by its own
// days; a first day it does not work counts as the day its work begins.
export const movedLater = (b: Booking, n: number, off: Map<string, string>): Booking => {
  const step = (from: string) => {
    let day = from;
    for (let left = n; left > 0; ) {
      day = plusDays(day, 1);
      if (worksOn({ ...b, first_day: day, last_day: day }, day, off)) left -= 1;
    }
    return day;
  };
  const begins = workDaysOf(b, b.first_day, 1, off)[0] ?? b.first_day;
  const [first_day, last_day] = [step(begins), step(b.last_day)];
  return { ...b, first_day, last_day: last_day < first_day ? first_day : last_day };
};

// The jobs that have to move together: `firsts` go n days later, what they
// would then newly meet goes as far too, and so on. Never a job that has begun,
// that is closed, that begins before the one it meets, or of `still` (moved
// already). In the order of their days. `whole`: the days held say it all.
export const jobsInARow = (data: ScheduleWindow, firsts: string[], n: number, still: string[]): { ids: string[]; whole: boolean } => {
  const off = daysOffOf(data);
  const byHour = data.plan_by === 'hour';
  const open = new Map(data.jobs.filter((j) => j.status === 'open' && !!j.seen && j.start_date >= data.today).map((j) => [j.id, j]));
  const row = new Set(firsts);
  let whole = firsts.every((id) => open.has(id));
  const meets = (was: Booking, then: Booking, other: Booking) => {
    if (byHour && !hoursMeet(was, other)) return false;
    const last = then.last_day < other.last_day ? then.last_day : other.last_day;
    for (let day = then.first_day > other.first_day ? then.first_day : other.first_day; day <= last; day = plusDays(day, 1))
      if (worksOn(then, day, off) && worksOn(other, day, off) && !worksOn(was, day, off)) return true;
    return false;
  };
  // A set that grows while it is walked: each new one is walked too.
  for (const id of row)
    for (const b of data.bookings.filter((x) => x.job_id === id)) {
      const then = movedLater(b, n, off);
      if (b.first_day < data.from || then.last_day > data.to) whole = false;
      for (const o of data.bookings) {
        if (o.crew_id !== b.crew_id || o.machine_id !== b.machine_id || row.has(o.job_id) || still.includes(o.job_id) || !open.has(o.job_id)) continue;
        if (o.first_day >= data.today && o.first_day >= b.first_day && meets(b, then, o)) row.add(o.job_id);
      }
    }
  const start = (id: string) => open.get(id)?.start_date ?? '';
  return { ids: [...row].sort((a, b) => start(a).localeCompare(start(b))), whole };
};

// The other day of "Rain day" (AM-586 4): the next day the company works. Monday
// to Friday and no day off; a Saturday or Sunday when somebody works on it.
// Null: it lies outside the days that are held.
export const nextCompanyDay = (data: ScheduleWindow): string | null => {
  const off = daysOffOf(data);
  for (let day = plusDays(data.today, 1); day <= data.to; day = plusDays(day, 1))
    if (!off.has(day) && (weekday(day) < 5 || jobsOn(data, day).length > 0)) return day;
  return null;
};

// The day "Rain day" opens on (AM-589 B 2): today when it has jobs, else the
// next day the company works. Null: neither has one, or the days that are held
// do not hold today, and nobody knows; then there is no "Rain day".
export const rainOpensOn = (data: ScheduleWindow): string | null => {
  if (data.from > data.today) return null;
  return [data.today, nextCompanyDay(data)].find((day) => day !== null && jobsOn(data, day).length > 0) ?? null;
};

// "Rain day" (AM-581 4): the open jobs somebody works on that day, in the order
// of their numbers. None when the days that are held do not hold it.
export const jobsToday = (data: ScheduleWindow): ScheduleJob[] => jobsOn(data, data.today);
export const jobsOn = (data: ScheduleWindow, day: string): ScheduleJob[] => {
  if (data.from > day || data.to < day) return [];
  const off = daysOffOf(data);
  const busy = new Set(data.bookings.filter((b) => worksOn(b, day, off)).map((b) => b.job_id));
  return data.jobs.filter((j) => j.status === 'open' && !!j.seen && busy.has(j.id)).sort((a, b) => a.job_number.localeCompare(b.job_number, 'en', { numeric: true }));
};

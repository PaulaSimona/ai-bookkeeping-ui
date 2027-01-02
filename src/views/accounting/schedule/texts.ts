// CON-8c — the words of the page "Schedule" (AM-573 6, AM-571). Few and
// plain; a colour never stands without one of them.
import type { AskedJob, Booking, Conflict, ConflictKind, ScheduleJob, ScheduleWindow } from '@/hooks/useSchedule';
import { plusDays, weekday, type Span, type View } from './days';

export const S_TITLE = 'Schedule';
export const S_CREWS = 'Crews';
export const S_EQUIPMENT = 'Equipment';
export const S_JOBS = 'Jobs';
export const S_VIEWS: { view: View; words: string }[] = [
  { view: '1', words: '1 week' },
  { view: '4', words: '4 weeks' },
  { view: 'all', words: 'All' },
];
export const S_THIS_WEEK = 'This week';
export const S_PRINT = 'Print';
export const S_LOADING = 'Loading…';
export const S_FAILED = 'Could not load this page.';
export const S_TRY_AGAIN = 'Try again';
export const S_OPENING = 'Opening the job…';
export const S_OPEN_FAILED = 'Could not open this job. Try again.';
export const S_NO_ANSWER = 'No answer came. Look at the page, then try again.';
export const S_CLOSE = 'Close';
// The page was looked at again and could not be read again (AM-577 A 3).
export const S_OLD = 'Could not read this page again. It may be old.';

export const S_PLAN_QUESTION = 'How do you plan your crews?';
export const S_BY_DAY = 'By the day';
export const S_BY_HOUR = 'By the hour';
export const S_PLAN_HINT = 'By the day: two jobs on one day show in red. By the hour: only hours that overlap do.';
export const S_PLAN_FAILED = 'Could not save your answer.';

export const S_MAKE_FIRST = 'Make the first schedule';
export const S_FIRST_FAILED = 'Could not make the first schedule.';
export const S_UNTIL_WHEN = 'Until when?';
export const S_TOO_LONG = 'This job is longer than two years. Give it a nearer finish.';
export const S_NOT_NEEDED = 'Not needed';
export const S_NOT_NEEDED_FAILED = 'Could not save this.';
export const S_NO_CREW_YET = 'No crew yet';
export const S_NEEDS_DATE = 'Needs a date';
export const S_IN_REPAIR = 'In repair now';
export const S_RETIRED = 'Retired';
export const S_ARCHIVED = 'Archived';
export const S_CLOSED = 'Closed';
export const S_NOBODY = 'Nobody in it';
export const S_NO_FOREMAN = 'No foreman';
export const S_NAMELESS = 'Crew without a name';
export const S_TODAY = 'Today';
export const S_OFF = 'Off';
export const S_FREE = 'Nothing booked';

export const S_NO_CREWS = 'No crew yet.';
export const S_ADD_CREWS = 'Add your crews';
export const S_NO_JOBS = 'No job in these days.';
export const S_NO_MACHINE_BOOKED = 'No machine booked in these days.';
export const S_NO_MACHINES = 'No machine yet.';
export const S_ADD_MACHINES = 'Add your equipment';
export const S_EMPTY = 'No job in these weeks';
export const S_EMPTY_WORDS = 'When a client accepts an estimate, the job and its crew stand here.';
export const S_ESTIMATES = 'Go to Estimates';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const LONG_WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const month = (iso: string) => MONTHS[Number(iso.slice(5, 7)) - 1];
const number = (iso: string) => String(Number(iso.slice(8, 10)));
const year = (iso: string) => iso.slice(0, 4);

// "Mon 4"
export const dayHead = (iso: string) => `${WEEKDAYS[weekday(iso)]} ${number(iso)}`;
// "Mon" over "4", where the columns are narrow.
export const dayHeadParts = (iso: string) => [WEEKDAYS[weekday(iso)], number(iso)] as const;
const monthDay = (iso: string) => `${month(iso)} ${number(iso)}`;
// AM-575 4: no year, unless the day is more than 11 months away from `now`,
// before it or after it. ("2027-02-31" is no day, but it sorts as one.)
const monthsFrom = (iso: string, months: number) => {
  const at = Number(year(iso)) * 12 + Number(iso.slice(5, 7)) - 1 + months;
  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}${iso.slice(7)}`;
};
const isFar = (iso: string, now: string) => iso > monthsFrom(now, 11) || iso < monthsFrom(now, -11);
// "Jan 4", "Jan 4, 2029"
export const dayOf = (iso: string, now: string) => `${monthDay(iso)}${isFar(iso, now) ? `, ${year(iso)}` : ''}`;
// "Mon Jan 25"
export const longDayOf = (iso: string, now: string) => `${WEEKDAYS[weekday(iso)]} ${dayOf(iso, now)}`;
// The set-up's list of days off goes over the years: there the year stands
// whenever it is not this one.
export const listDayOf = (iso: string, now: string) => `${WEEKDAYS[weekday(iso)]} ${monthDay(iso)}${year(iso) === year(now) ? '' : `, ${year(iso)}`}`;
// Two days of one year say it once, at the end, when either of them is far.
const both = (first: string, last: string, now: string, from: string, to: string) => {
  if (year(first) !== year(last)) return `${from}${isFar(first, now) ? `, ${year(first)}` : ''} to ${to}${isFar(last, now) ? `, ${year(last)}` : ''}`;
  return `${from} to ${to}${isFar(first, now) || isFar(last, now) ? `, ${year(last)}` : ''}`;
};
// "Jan 4 to 15", "Jan 28 to Feb 3", "Dec 28 to Jan 8", "Jan 4"
export const spanOf = (first: string, last: string, now: string): string =>
  first === last ? dayOf(first, now) : both(first, last, now, monthDay(first), first.slice(0, 7) === last.slice(0, 7) ? number(last) : monthDay(last));
// The month above its weeks, in "All".
export const monthHead = (iso: string) => month(iso);
export const numberHead = (iso: string) => number(iso);
// The same with the names of the days: "Mon Jan 4 to Fri Jan 15".
export const longSpanOf = (first: string, last: string, now: string): string =>
  first === last ? longDayOf(first, now) : both(first, last, now, `${WEEKDAYS[weekday(first)]} ${monthDay(first)}`, `${WEEKDAYS[weekday(last)]} ${monthDay(last)}`);

export const weekOf = (monday: string, now: string) => `Week of ${dayOf(monday, now)}`;
export const windowTitle = (view: View, span: Span, now: string) =>
  view === '1' ? weekOf(span.from, now) : spanOf(span.from, plusDays(span.to, -2), now);
export const stepWords = (view: View, back: boolean) => {
  const what = view === '1' ? 'week' : view === '4' ? '4 weeks' : 'half year';
  return `${back ? 'The' : 'The next'} ${what}${back ? ' before' : ''}`;
};

// "13:30" → "1:30 pm"
const clock = (time: string) => {
  const h = Number(time.slice(0, 2));
  return `${h % 12 === 0 ? 12 : h % 12}:${time.slice(3, 5)} ${h < 12 ? 'am' : 'pm'}`;
};
// Only a company that plans by the hour sees the hours (trace 2.5).
export const hoursOf = (b: Booking, byHour: boolean): string | null =>
  byHour && b.start_time && b.end_time ? `${clock(b.start_time)} to ${clock(b.end_time)}` : null;

export const people = (n: number) => (n === 1 ? '1 person' : `${n} people`);
// In a narrow bar the name comes first: he knows the job by it.
export const barTitle = (j: { job_number: string; job_name: string }) => `${j.job_name} ${j.job_number}`;
export const jobTitle = (j: { job_number: string; job_name: string }) => `${j.job_number} ${j.job_name}`;

// ── The conflicts in words ───────────────────────────────────────────────────
const COUNT = ['', 'one', 'two', 'three', 'four', 'five'];
const jobsIn = (c: Conflict, bookings: Booking[]) => new Set(bookings.filter((b) => c.booking_ids.includes(b.id)).map((b) => b.job_id)).size;
const onJobs = (n: number) => (n < 2 ? 'booked twice' : `on ${COUNT[n] ?? n} jobs`);

// The short word on a bar.
export const barWord = (c: Conflict, data: ScheduleWindow): string => {
  if (c.kind === 'machine_in_repair') return data.machines.find((m) => m.id === c.machine_id)?.status === 'retired' ? S_RETIRED : S_IN_REPAIR;
  const n = jobsIn(c, data.bookings);
  return n < 2 ? 'Booked twice' : `${n} jobs`;
};
// The same where one narrow column has room for the number only: how many at once.
export const barNumber = (c: Conflict, data: ScheduleWindow): string => String(Math.max(jobsIn(c, data.bookings), 2));
// R-15: of the conflicts of a bar, the one with the most jobs at once.
export const most = (cs: Conflict[], data: ScheduleWindow): Conflict | undefined =>
  cs.reduce<Conflict | undefined>((best, c) => (!best || jobsIn(c, data.bookings) > jobsIn(best, data.bookings) ? c : best), undefined);

// "Crew 2 on two jobs, Mon Jan 25"
export const conflictWords = (c: Conflict, data: ScheduleWindow, crewLabel: (id: string) => string): string => {
  const days = longSpanOf(c.first_day, c.last_day, data.today);
  const machine = data.machines.find((m) => m.id === c.machine_id);
  const job = data.jobs.find((j) => j.id === c.job_id);
  switch (c.kind) {
    case 'crew_twice':
      return `${crewLabel(c.crew_id ?? '')} ${onJobs(jobsIn(c, data.bookings))}, ${days}`;
    case 'machine_twice':
      return `${machine?.name ?? 'A machine'} ${onJobs(jobsIn(c, data.bookings))}, ${days}`;
    case 'machine_in_repair':
      return `${machine?.name ?? 'A machine'} ${machine?.status === 'retired' ? 'is retired' : 'is in repair now'}, booked ${days}`;
    case 'job_no_crew':
      return `${job ? jobTitle(job) : 'A job'}: no crew, ${days}`;
    case 'crew_nobody':
      return `${crewLabel(c.crew_id ?? '')}: nobody in it, booked ${days}`;
    default:
      return `${crewLabel(c.crew_id ?? '')}: no foreman, booked ${days}`;
  }
};
// Outside the window that is held the server says the kind and the days only.
const ANY: Record<ConflictKind, string> = {
  crew_twice: 'A crew on two jobs',
  machine_twice: 'A machine on two jobs',
  machine_in_repair: 'A machine in repair or retired',
  job_no_crew: 'A job without a crew',
  crew_nobody: 'A crew with nobody in it',
  crew_no_foreman: 'A crew without a foreman',
};
export const anyConflictWords = (c: Pick<Conflict, 'kind' | 'first_day' | 'last_day'>, now: string) => `${ANY[c.kind]}, ${longSpanOf(c.first_day, c.last_day, now)}`;

// The line of buttons above the cards (AM-575 2). Without a number where the
// server names no job (`n` null): two gaps may be one job.
export const S_NEEDS_YOU = 'What needs you';
export const S_NEXT_WEEKS = 'In the next 4 weeks';
export const redTitle = (n: number) => `${n} ${n === 1 ? 'conflict' : 'conflicts'}`;
export const missingTitle = (kind: ConflictKind, n: number | null): string => {
  const thing = kind === 'job_no_crew' ? 'job' : 'crew';
  const what = kind === 'job_no_crew' ? 'without a crew' : kind === 'crew_no_foreman' ? 'without a foreman' : n === 1 ? 'with nobody in it' : 'with nobody in them';
  if (n === null) return `${thing === 'job' ? 'Jobs' : 'Crews'} ${what}`;
  return `${n} ${thing}${n === 1 ? '' : 's'} ${what}`;
};
export const withoutTitle = (n: number) => `${n} ${n === 1 ? 'job' : 'jobs'} without a schedule`;
export const moreWords = (n: number) => `Show ${n} more`;

export const firstWords = (n: number) => `${n} open ${n === 1 ? 'job has' : 'jobs have'} no schedule yet.`;
export const madeWords = (n: number, more: boolean) =>
  n === 0 ? 'Every job that can be on the schedule is on it.' : `${n} ${n === 1 ? 'job is' : 'jobs are'} on the schedule now.${more ? ' Press again for the rest.' : ''}`;
export const askedTitle = (n: number) => `${n} ${n === 1 ? 'job needs' : 'jobs need'} a date`;
export const askWords = (a: AskedJob) => (a.ask === 'too_long' ? S_TOO_LONG : 'No finish, or a finish that is past.');
export const toPlaceWords = (machines: { name: string }[]) => `Not placed: ${machines.map((m) => m.name).join(', ')}`;
export const putAwayWords = (j: ScheduleJob) => `${jobTitle(j)}: no more machines needed.`;
export const noCrewWords = (first: string, last: string, now: string) => `No crew ${spanOf(first, last, now)}`;
// "Never said": late, behind, over. The first plan beside the days of now.
export const plannedWords = (j: ScheduleJob, now: string): string | null =>
  j.planned_start && j.planned_finish && (j.planned_start !== j.start_date || j.planned_finish !== j.finish_date) ? `planned ${spanOf(j.planned_start, j.planned_finish, now)}` : null;
export const jobDays = (j: Pick<ScheduleJob, 'start_date'>, end: string | null, now: string) =>
  end ? longSpanOf(j.start_date, end < j.start_date ? j.start_date : end, now) : `from ${longDayOf(j.start_date, now)}, no finish yet`;
export const showAll = (n: number) => `Show all ${n}`;
export const S_SHOW_BOOKED = 'Show only the booked ones';
export const sheetTitle = (view: View, span: Span, now: string) => `${S_CREWS}: ${view === 'all' ? spanOf(span.from, plusDays(span.to, -2), now) : weekOf(span.from, now)}`;

// ── Changing (CON-8d; AM-581) ────────────────────────────────────────────────
export const S_LATER = '1 day later';
export const S_GOES_UNTIL = 'The job goes until';
export const S_ANOTHER_DAY = 'Another day';
export const S_SAVE = 'Save';
export const S_TO_ANOTHER = 'To another job';
export const S_TAKE_OUT = 'Take out';
export const S_OPEN_JOB = 'Open the job';
export const S_ADD_CREW = 'Add crew';
export const S_ADD_EQUIPMENT = 'Add equipment';
export const S_CHANGE_DAYS = 'Change days';
export const S_BACK = 'Back';
export const S_WHICH_JOB = 'Which job?';
export const S_FROM = 'From';
export const S_TO = 'To';
export const S_OR_UNTIL = 'Or until';
export const S_WAITS = 'The first job waits';
// AM-591 A 10: off, without another job.
export const S_NO_OTHER_JOB = 'No other job';
export const S_OFF_OR_REPAIR = 'Off, or in repair';
export const S_JOB_WAITS = 'The job waits';
export const S_FIND = 'Find';
export const S_NOT_FOUND = 'Nothing found.';
export const S_FREE_THEN = 'Free';
export const S_FIRST_DAY = 'First day';
export const S_LAST_DAY = 'Last day';
export const S_SATURDAY = 'Saturday';
export const S_SUNDAY = 'Sunday';
export const S_OTHER_DAYS = 'Other days';
export const S_ADD = 'Add';
export const S_PLACE = 'Place';
export const S_PLACE_EQUIPMENT = 'Place equipment';
export const S_RAIN_DAY = 'Rain day';
export const S_TOMORROW = 'Tomorrow';
export const S_NO_JOBS_THEN = 'No jobs on this day.';
export const S_MOVE_LATER = 'Move 1 day later';
export const S_MOVED_ALREADY = 'Moved already';
export const S_FIFTY = 'At most 50 at once. Press Rain day again for the rest.';
export const S_UNDO = 'Undo';
export const S_PAST_FINISH = 'past its finish';
export const S_NEW_FINISH = 'New finish date';

export const S_MOVED_ON = 'Someone changed this in the meantime. Nothing was stored.';
export const S_WAS_SAVED = 'No answer came. It was saved.';
export const S_NOT_SAVED = 'No answer came. It was not saved.';
export const S_NOT_READ = 'Could not read this page again. Nothing was sent.';
export const S_CHANGE_FAILED = 'Could not save this.';

// AM-591 A 3: what it is now, under the title, after "Someone changed this".
// `job`: its name, where more than one job can be meant.
export const nowWords = (days: string, names: string[], job?: string) => `Now: ${[job, days, ...names].filter(Boolean).join(', ')}`;
// A 7: an earlier first day takes the job's start with it.
export const willBegin = (j: { job_name: string }, day: string, now: string) => `${j.job_name} will begin ${longDayOf(day, now)}.`;
// A 12: what a closed job is told as.
export const wasClosed = (names: string[]) =>
  `${names.length === 1 ? `${names[0]} was` : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} were`} closed. Nothing was stored.`;
export const closedChoose = (name: string) => `${name} was closed. Choose another job.`;

export const daysWords = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
// "Fri", "Jan 15": a day of the strip.
export const stripDay = (iso: string) => [WEEKDAYS[weekday(iso)], monthDay(iso)] as const;
// The other day of "Rain day" (AM-589 B 2): "Tomorrow", "Mon Jan 18" only when
// it is tomorrow; else "Monday", "Jan 18".
export const nextDayWords = (iso: string, now: string) => (iso === plusDays(now, 1) ? [S_TOMORROW, stripDay(iso).join(' ')] : [LONG_WEEKDAYS[weekday(iso)], monthDay(iso)]);
export const pastTitle = (n: number) => `${n} ${n === 1 ? 'job is past its finish' : 'jobs are past their finish'} and still open`;
export const finishWas = (iso: string, now: string) => `Finish was ${longDayOf(iso, now)}.`;
export const addWords = (who: string, day: string, now: string) => `${S_ADD}: ${who}, ${longDayOf(day, now)}`;
export const goesTitle = (who: string, j: { job_name: string }) => `${who} to ${j.job_name}`;
export const S_GONE = 'This is not on the schedule any more.';
export const onJob = (name: string) => `On ${name}`;
export const foremanWords = (names: string[]) => `Foreman: ${names.join(', ')}`;

// "on Mon Jan 25", "from Mon Jan 25 to Wed Jan 27"
const onDays = (first: string, last: string, now: string) => (first === last ? `on ${longDayOf(first, now)}` : `from ${longSpanOf(first, last, now)}`);
const nowDays = (j: ScheduleJob, now: string) => (j.finish_date ? spanOf(j.start_date, j.finish_date, now) : `from ${dayOf(j.start_date, now)}`);
export const laterWords = (jobs: ScheduleJob[], days: number, now: string) =>
  jobs.length === 1 ? `${jobs[0].job_name} moved ${daysWords(days)} later, now ${nowDays(jobs[0], now)}.` : `${jobs.length} jobs moved ${daysWords(days)} later.`;
export const nothingMoved = (jobs: ScheduleJob[]) => `Nothing moved: ${jobs.map((j) => j.job_name).join(', ')} ${jobs.length === 1 ? 'has' : 'have'} no day left.`;
export const endsWords = (j: ScheduleJob, now: string) => `${j.job_name} now ends ${longDayOf(j.finish_date!, now)}.`;
export const datesWords = (j: ScheduleJob, now: string) => `${j.job_name} is now ${nowDays(j, now)}.`;
export const isOnWords = (who: string, j: ScheduleJob, first: string, last: string, now: string, hours: string | null = null) => `${who} is on ${j.job_name}, ${spanOf(first, last, now)}${hours ? `, ${hours}` : ''}.`;
export const goesToWords = (who: string, j: ScheduleJob, first: string, last: string, now: string) => `${who} goes to ${j.job_name}, ${spanOf(first, last, now)}.`;
export const waitsWords = (j: ScheduleJob, now: string) => `${j.job_name} waits, now ${nowDays(j, now)}.`;
export const offDaysWords = (who: string, j: ScheduleJob, first: string, last: string, now: string) => `${who} is off ${j.job_name}, ${spanOf(first, last, now)}.`;
export const offTitle = (who: string, j: { job_name: string }) => `${who} is off ${j.job_name}`;
export const isOffWords = (who: string, j: ScheduleJob) => `${who} is off ${j.job_name}.`;
export const takenOutWords = (names: string[]) =>
  names.length === 1 ? `${names[0]} was taken out.` : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} were taken out.`;
export const undoneWords = (jobs: ScheduleJob[], now: string) => (jobs.length === 1 ? `Undone. ${jobs[0].job_name} is ${nowDays(jobs[0], now)} again.` : 'Undone.');
export const nowTwice = (who: string, c: Pick<Conflict, 'first_day' | 'last_day'>, now: string) => `${who} is now on two jobs ${onDays(c.first_day, c.last_day, now)}.`;
export const andMore = (n: number) => `And ${n} more.`;
// Several jobs in a row (AM-586 1, AM-589 B 1). `who`: the crew or machine all
// of them have.
export const moveRowWords = (n: number, who: string | null, days: number) => `Move ${who === null ? 'the' : `${who}'s`} next ${n} jobs ${daysWords(days)} later too`;
// What "Undo" took back (AM-586 2), from the server's answer.
export const earlierAgain = (n: number, days: number) => `Undone. ${n} jobs are ${daysWords(days)} earlier again.`;
export const onAgain = (who: string, j: { job_name: string }) => `Undone. ${who} is on ${j.job_name} again.`;
export const offAgain = (who: string, j: { job_name: string }) => `Undone. ${who} is off ${j.job_name} again.`;
export const daysAgain = (words: string) => `Undone. ${words.replace(/\.$/, '')} again.`;
export const moveTooWords = (names: string[], days: number) => (names.length === 1 ? `Move ${names[0]} ${daysWords(days)} later too` : `Move these ${names.length} jobs ${daysWords(days)} later too`);

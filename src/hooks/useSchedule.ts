// useSchedule (CON-8c, CON-8d) — the data layer of the page "Schedule" and of
// its part in the set-up. Owner lane only; nothing here is used by Tier 1.
//
// Shapes copied from the backend, con/con8a-schedule-data 9080755:
// construction/schedule_serializers.py (window_answer), schedule_views.py and
// setup_serializers.py (day_off_answer); the changes from
// con/con8b-schedule-changes 4c5b093: schedule_change_serializers.py
// (done_answer, refusal_answer). The answer carries no price and no
// person's name. The api interceptor resolves non-401 errors, a cancelled
// request to null and a dropped connection to undefined: every caller
// status-checks.
import { useCallback, useEffect, useRef, useState } from 'react';
import api from '@/utils/api';
import type { MachineStatus, PlanBy } from '@/hooks/useConstructionSetup';
import { jobUrl } from '@/hooks/useJobs';

const BASE = '/api/accounting/construction';
export const SCHEDULE_URL = `${BASE}/schedule/`;
export const FIRST_SCHEDULE_URL = `${SCHEDULE_URL}first/`;
export const notNeededUrl = (jobId: string) => `${SCHEDULE_URL}jobs/${encodeURIComponent(jobId)}/machines-not-needed/`;
export const DAYS_OFF_URL = `${BASE}/days-off/`;
export const BOOKINGS_URL = `${SCHEDULE_URL}bookings/`;
export const bookingUrl = (bookingId: string) => `${BOOKINGS_URL}${encodeURIComponent(bookingId)}/`;
export const awayUrl = (bookingId: string) => `${bookingUrl(bookingId)}away/`;
export const LATER_URL = `${SCHEDULE_URL}later/`;
export const RESTORE_URL = `${SCHEDULE_URL}restore/`;
export const dayOffUrl = (dayOffId: string) => `${DAYS_OFF_URL}${encodeURIComponent(dayOffId)}/`;

export interface ScheduleCrew {
  id: string;
  // '' for a crew without a name: its label comes from crews/.
  name: string;
  active: boolean;
  people: number;
  has_foreman: boolean;
}
export interface ScheduleMachine {
  id: string;
  name: string;
  status: MachineStatus;
}
export interface ScheduleJob {
  id: string;
  job_number: string;
  job_name: string;
  start_date: string;
  finish_date: string | null;
  planned_start: string | null;
  planned_finish: string | null;
  status: 'open' | 'closed';
  closed_on: string | null;
  machines_to_place: { id: string; name: string }[];
  // CON-8b; an older server sends neither, and then nothing can be changed.
  site_address?: string;
  seen?: string;
}
export interface Booking {
  id: string;
  job_id: string;
  crew_id: string | null;
  machine_id: string | null;
  first_day: string;
  last_day: string;
  saturday: boolean;
  sunday: boolean;
  start_time: string | null;
  end_time: string | null;
  seen: number;
}
export type ConflictKind = 'crew_twice' | 'machine_twice' | 'machine_in_repair' | 'job_no_crew' | 'crew_nobody' | 'crew_no_foreman';
export interface Conflict {
  kind: ConflictKind;
  crew_id: string | null;
  machine_id: string | null;
  job_id: string | null;
  first_day: string;
  last_day: string;
  booking_ids: string[];
}
export interface AskedJob {
  job_id: string;
  job_number: string;
  job_name: string;
  // past_finish (CON-8b): open, on the schedule, its finish is over; the
  // bookings that ended on it.
  ask: 'finish' | 'too_long' | 'past_finish';
  finish_date?: string;
  booking_ids?: string[];
}
export interface ScheduleWindow {
  today: string;
  from: string;
  to: string;
  plan_by: PlanBy | '';
  days_off: { day: string; name: string }[];
  crews: ScheduleCrew[];
  machines: ScheduleMachine[];
  jobs: ScheduleJob[];
  bookings: Booking[];
  conflicts: Conflict[];
  ahead: Pick<Conflict, 'kind' | 'first_day' | 'last_day'>[];
  asked: AskedJob[];
  first: { without: number; ready: number };
}
export interface DayOff {
  id: string;
  day: string;
  name: string;
}

// ── The changes (CON-8b) ─────────────────────────────────────────────────────
export type Collision = Conflict & { other_job: { id: string; job_number: string; job_name: string } };
// Signed by the server: sent back as it came, the same object. Nothing in it
// is read, changed or put in another order (AM-586 2), so nothing is named.
export type Undo = Readonly<Record<string, unknown>>;
export interface Done {
  jobs: ScheduleJob[];
  // ALL the bookings of these jobs as they are now.
  bookings: Booking[];
  taken_out: string[];
  collides: Collision[];
  // How many more clashes there are than `collides` names.
  collides_more?: number;
  undo?: Undo;
  booking_id?: string;
  not_moved?: string[];
}
export interface SeenJob {
  id: string;
  seen: string;
}
export type BookingFields = Partial<Pick<Booking, 'first_day' | 'last_day' | 'saturday' | 'sunday' | 'start_time' | 'end_time'>>;

export const addBooking = (body: { seen: string; job_id: string; crew_id?: string; machine_id?: string; first_day: string; last_day: string }) => api.post(BOOKINGS_URL, body);
// `seen`: the booking's own; `job_seen`: its job's, which it can stretch.
export const changeBooking = (bookingId: string, body: BookingFields & { seen: number; job_seen: string }) => api.patch(bookingUrl(bookingId), body);
export const takeOutBooking = (bookingId: string, seen: number) => api.delete(`${bookingUrl(bookingId)}?seen=${seen}`);
export const moveLater = (body: { jobs: SeenJob[]; day: string; days: number }) => api.post(LATER_URL, body);
export const sendAway = (bookingId: string, body: { seen: string; first_day: string; last_day: string; to_job?: SeenJob; then_later: boolean }) => api.post(awayUrl(bookingId), body);
export const restoreSchedule = (undo: Undo) => api.post(RESTORE_URL, undo);
// The job page's own route; `seen` makes the answer carry `schedule`.
export const setJobDates = (jobId: string, body: { seen: string; start_date?: string; finish_date?: string }) => api.patch(jobUrl(jobId), body);
export const readDays = (from: string, days: number) => api.get(SCHEDULE_URL, { params: { from, days } });
export const isDone = (data: unknown): data is Done =>
  !!data && typeof data === 'object' && Array.isArray((data as Done).jobs) && Array.isArray((data as Done).bookings) && Array.isArray((data as Done).collides);

export const makeFirstSchedule = () => api.post(FIRST_SCHEDULE_URL, {});
export const machinesNotNeeded = (jobId: string) => api.post(notNeededUrl(jobId), {});
export const addDayOff = (body: { day: string; name: string }) => api.post(DAYS_OFF_URL, body);
export const takeOutDayOff = (dayOffId: string) => api.delete(dayOffUrl(dayOffId));

export const isWindow = (data: unknown): data is ScheduleWindow =>
  !!data && typeof data === 'object' && typeof (data as ScheduleWindow).today === 'string' && Array.isArray((data as ScheduleWindow).bookings);

// One window, read again at every change of its days. The answer of an older
// read never replaces a newer one. The last good answer is kept while the next
// is on its way: the page draws from it as long as it holds the days shown.
//
// AM-577 A 3, a page that is never old: when the window is looked at again and
// its last read is older than FRESH_MS, or the day has turned since, it is read
// once more, quietly: what is shown stays until the new answer is there, and
// stays when none comes (`old`). One read at a time, and none while an answer
// of the owner's own press is on its way (pause, resume). Nothing polls: the
// one timer goes off after midnight, for a page that nobody has left.
export type WindowState = {
  data: ScheduleWindow | null;
  state: 'reading' | 'ready' | 'failed' | 'gone';
  // The week the page opens on, as the last answer that knows it says.
  opens: string | null;
  // The page was looked at again and could not be read again.
  old: boolean;
};
export interface Weeks {
  mondayOf: (day: string) => string;
  openingWeek: (data: ScheduleWindow) => string | null;
}
const FRESH_MS = 5 * 60_000;
const AFTER_MIDNIGHT_MS = 60_000;
// The answer names the company's day, not its time zone: that it has turned is
// known from the browser's own midnight.
const midnightAfter = (time: number) => new Date(time).setHours(24, 0, 0, 0);

// The day before or after, and the days between: days.ts has them too, but it
// reads its types from here.
const DAY_MS = 86_400_000;
const dayNumber = (iso: string) => Date.parse(`${iso}T00:00:00Z`) / DAY_MS;
const dayOfNumber = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
const MOST_DAYS = 182;

// What one answer of a change does to a window: its jobs and ALL their
// bookings take the place of the old ones (con8b_report, "What every change
// answers"). The clashes it made are red at once; a job that has a finish
// again is asked for none. The rest of what is wrong comes with the next read.
const withDone = (data: ScheduleWindow, done: Pick<Done, 'jobs' | 'bookings'> & Partial<Done>): ScheduleWindow => {
  const ids = new Set(done.jobs.map((j) => j.id));
  const answered = new Set(done.jobs.filter((j) => j.finish_date !== null && j.finish_date >= data.today).map((j) => j.id));
  return {
    ...data,
    jobs: [...data.jobs.map((j) => done.jobs.find((n) => n.id === j.id) ?? j), ...done.jobs.filter((n) => !data.jobs.some((j) => j.id === n.id))],
    bookings: [...data.bookings.filter((b) => !ids.has(b.job_id)), ...done.bookings],
    conflicts: [...data.conflicts, ...(done.collides ?? []).map(({ other_job: _, ...c }) => c)],
    asked: data.asked.filter((a) => !answered.has(a.job_id)),
  };
};
// One booking as it is now (409 on a booking).
export const withBooking = (data: ScheduleWindow, booking: Booking): ScheduleWindow => ({ ...data, bookings: data.bookings.map((b) => (b.id === booking.id ? booking : b)) });

// `chosen`: the Monday the owner chose, or null for the week the page opens
// on. `guess`: the company's day before the first answer.
export const useScheduleWindow = (chosen: string | null, days: number, guess: string, weeks: Weeks) => {
  const [held, setHeld] = useState<WindowState>({ data: null, state: 'reading', opens: null, old: false });
  // What is held now, for a press whose closure is a render behind.
  const latest = useRef<WindowState>(held);
  const keep = useCallback((next: (prev: WindowState) => WindowState) => {
    latest.current = next(latest.current);
    setHeld(latest.current);
  }, []);
  const newest = useRef(0);
  const day = useRef(guess);
  // The last good read: when it was sent.
  const good = useRef<number | null>(null);
  const flying = useRef<'no' | 'quiet' | 'asked'>('no');
  // The days he asked for himself have not been answered yet.
  const waiting = useRef(false);
  // How many of his own presses wait for their answer.
  const paused = useRef(0);
  // A read that has to wait for the owner's own answer.
  const owed = useRef(false);
  // A read that began before his press: its answer is older than it.
  const outdated = useRef(false);
  // Jobs outside the days that are read, looked up one by one (a job past its
  // finish, a job he changes from a list): each with all its bookings.
  const extra = useRef(new Map<string, { job: ScheduleJob; bookings: Booking[] }>());

  const withExtra = (data: ScheduleWindow): ScheduleWindow => {
    const more = [...extra.current.values()].filter(({ job }) => !data.jobs.some((j) => j.id === job.id));
    return more.length ? { ...data, jobs: [...data.jobs, ...more.map((x) => x.job)], bookings: [...data.bookings, ...more.flatMap((x) => x.bookings)] } : data;
  };
  const learn = (from: ScheduleWindow, ids: Set<string>) =>
    from.jobs.filter((j) => ids.has(j.id)).forEach((job) => extra.current.set(job.id, { job, bookings: from.bookings.filter((b) => b.job_id === job.id) }));

  // AM-577 C 1: the crew of a job past its finish is drawn up to today, also
  // when that finish lies before the days that are read: those days are read
  // once more, back to the oldest of them, half a year at most.
  const readLate = async (data: ScheduleWindow, mine: number) => {
    const late = data.asked.filter((a) => a.ask === 'past_finish' && a.finish_date && a.finish_date < data.from && a.booking_ids?.length);
    if (!late.length || data.today < data.from || data.today > data.to) return;
    const end = dayNumber(data.from);
    const first = Math.max(Math.min(...late.map((a) => dayNumber(a.finish_date!))), end - MOST_DAYS);
    let res: { status?: number; data?: unknown } | null | undefined;
    try {
      res = await readDays(dayOfNumber(first), end - first);
    } catch {
      return;
    }
    if (newest.current !== mine || res?.status !== 200 || !isWindow(res.data)) return;
    learn(res.data, new Set(late.map((a) => a.job_id)));
    keep((prev) => (prev.data ? { ...prev, data: withExtra(prev.data) } : prev));
  };

  // The window it read, or null when there is none to draw.
  const read = async (quietly: boolean): Promise<ScheduleWindow | null> => {
    newest.current += 1;
    const mine = newest.current;
    if (!quietly) waiting.current = true;
    const quiet = !waiting.current;
    flying.current = quiet ? 'quiet' : 'asked';
    outdated.current = false;
    owed.current = false;
    if (!quiet) keep((prev) => ({ ...prev, state: 'reading' }));
    const sent = Date.now();
    let res: { status?: number; data?: unknown } | null | undefined;
    try {
      let from = chosen ?? weeks.mondayOf(day.current);
      // Twice at most: the answer may say that the company is in another week.
      for (let once = true; ; once = false) {
        // eslint-disable-next-line no-await-in-loop
        res = await api.get(SCHEDULE_URL, { params: { from, days } });
        if (newest.current !== mine) return null;
        const now: string = res?.status === 200 && isWindow(res.data) ? res.data.today : day.current;
        day.current = now;
        if (!once || chosen !== null || weeks.mondayOf(now) === from) break;
        from = weeks.mondayOf(now);
      }
    } catch {
      if (newest.current !== mine) return null;
      res = undefined;
    }
    flying.current = 'no';
    if (outdated.current) {
      owed.current = true;
      look.current();
      return null;
    }
    if (res === null) return null;
    waiting.current = false;
    const raw = res?.status === 200 && isWindow(res.data) ? res.data : null;
    if (raw) {
      good.current = sent;
      raw.jobs.forEach((j) => extra.current.delete(j.id));
      const data = withExtra(raw);
      keep((prev) => ({ data, state: 'ready', opens: weeks.openingWeek(data) ?? (prev.data?.today === data.today ? prev.opens : null), old: false }));
      void readLate(raw, mine);
      return data;
    }
    if (quiet) keep((prev) => ({ ...prev, old: true }));
    else {
      good.current = null;
      keep((prev) => (res?.status === 404 ? { ...prev, data: null, state: 'gone' } : { ...prev, state: 'failed' }));
    }
    return null;
  };
  // The newest of both, for the listeners and for answers that come late.
  const now = useRef(read);
  now.current = read;
  const isOld = useCallback(() => {
    const time = Date.now();
    return good.current === null || latest.current.old || time - good.current > FRESH_MS || time >= midnightAfter(good.current);
  }, []);
  const look = useRef(() => {});
  look.current = () => {
    if (good.current === null || flying.current !== 'no') return;
    const time = Date.now();
    if (!owed.current && time - good.current <= FRESH_MS && time < midnightAfter(good.current)) return;
    if (paused.current > 0) owed.current = true;
    else void now.current(true);
  };

  useEffect(() => {
    void now.current(false);
    return () => {
      newest.current += 1;
      flying.current = 'no';
    };
  }, [chosen, days]);

  const { data } = held;
  useEffect(() => {
    const seen = () => {
      if (document.visibilityState === 'visible') look.current();
    };
    document.addEventListener('visibilitychange', seen);
    window.addEventListener('focus', seen);
    const timer = data ? window.setTimeout(seen, midnightAfter(Date.now()) - Date.now() + AFTER_MIDNIGHT_MS) : undefined;
    return () => {
      document.removeEventListener('visibilitychange', seen);
      window.removeEventListener('focus', seen);
      window.clearTimeout(timer);
    };
  }, [data]);

  const reread = useCallback(() => void now.current(false), []);
  // Read again, quietly: what is shown stays until the answer is there.
  const refresh = useCallback(() => now.current(true), []);
  const current = useCallback(() => latest.current.data, []);
  // Around a press of the owner's that is answered by the server. R-17: any
  // read under way is older than his press, also one he asked for himself.
  const pause = useCallback(() => {
    paused.current += 1;
    if (flying.current !== 'no') outdated.current = true;
  }, []);
  // `again`: read the page again now, whatever was owed.
  const resume = useCallback((again = false) => {
    paused.current -= 1;
    if (again && paused.current === 0) void now.current(true);
    else if (paused.current === 0 && owed.current) look.current();
  }, []);
  // The server's own answer, put into the window that is held.
  const put = useCallback(
    (change: (data: ScheduleWindow) => ScheduleWindow) => keep((prev) => (prev.data ? { ...prev, data: change(prev.data) } : prev)),
    [keep],
  );
  const take = useCallback(
    (done: Pick<Done, 'jobs' | 'bookings'> & Partial<Done>) => {
      done.jobs.filter((j) => extra.current.has(j.id)).forEach((job) => extra.current.set(job.id, { job, bookings: done.bookings.filter((b) => b.job_id === job.id) }));
      put((prev) => withDone(prev, done));
    },
    [put],
  );
  const place = useCallback(
    (jobId: string, machines: ScheduleJob['machines_to_place']) => put((prev) => ({ ...prev, jobs: prev.jobs.map((j) => (j.id === jobId ? { ...j, machines_to_place: machines } : j)) })),
    [put],
  );
  // A job of a list that the days read do not hold: looked up on a day of it.
  // Null: it could not be read.
  const lookUp = useCallback(
    async (jobId: string, onDay: string): Promise<ScheduleWindow | null> => {
      const there = latest.current.data;
      if (there?.jobs.some((j) => j.id === jobId)) return there;
      let res: { status?: number; data?: unknown } | null | undefined;
      try {
        res = await readDays(onDay, 1);
      } catch {
        return null;
      }
      if (res?.status !== 200 || !isWindow(res.data) || !res.data.jobs.some((j) => j.id === jobId)) return null;
      learn(res.data, new Set([jobId]));
      put(withExtra);
      return latest.current.data;
    },
    [put],
  );
  // These jobs stay with all their bookings, also when the next read does not
  // hold them: a panel stands open on them.
  const keepJobs = useCallback((ids: string[]) => {
    if (latest.current.data) learn(latest.current.data, new Set(ids));
  }, []);
  // Several at once, each with a day it is there: one read, from the first of
  // those days to the last. False: not all of them could be read.
  const lookUpAll = useCallback(
    async (jobs: { id: string; onDay: string }[]): Promise<boolean> => {
      const missing = jobs.filter(({ id }) => !latest.current.data?.jobs.some((j) => j.id === id));
      if (!missing.length) return true;
      const days = missing.map((j) => dayNumber(j.onDay));
      const first = Math.min(...days);
      let res: { status?: number; data?: unknown } | null | undefined;
      try {
        res = await readDays(dayOfNumber(first), Math.min(Math.max(...days) - first + 1, MOST_DAYS));
      } catch {
        return false;
      }
      if (res?.status !== 200 || !isWindow(res.data)) return false;
      learn(res.data, new Set(missing.map((j) => j.id)));
      put(withExtra);
      return missing.every(({ id }) => latest.current.data?.jobs.some((j) => j.id === id));
    },
    [put],
  );
  return { ...held, reread, refresh, current, isOld, take, put, place, keepJobs, lookUp, lookUpAll, pause, resume };
};

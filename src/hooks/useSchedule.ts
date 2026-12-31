// useSchedule (CON-8c) — the data layer of the page "Schedule" and of its part
// in the set-up. Owner lane only; nothing here is used by Tier 1.
//
// Shapes copied from the backend, con/con8a-schedule-data 9080755:
// construction/schedule_serializers.py (window_answer), schedule_views.py and
// setup_serializers.py (day_off_answer). The answer carries no price and no
// person's name. The api interceptor resolves non-401 errors, a cancelled
// request to null and a dropped connection to undefined: every caller
// status-checks.
import { useCallback, useEffect, useRef, useState } from 'react';
import api from '@/utils/api';
import type { MachineStatus, PlanBy } from '@/hooks/useConstructionSetup';

const BASE = '/api/accounting/construction';
export const SCHEDULE_URL = `${BASE}/schedule/`;
export const FIRST_SCHEDULE_URL = `${SCHEDULE_URL}first/`;
export const notNeededUrl = (jobId: string) => `${SCHEDULE_URL}jobs/${encodeURIComponent(jobId)}/machines-not-needed/`;
export const DAYS_OFF_URL = `${BASE}/days-off/`;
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
  ask: 'finish' | 'too_long';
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

export const makeFirstSchedule = () => api.post(FIRST_SCHEDULE_URL, {});
export const machinesNotNeeded = (jobId: string) => api.post(notNeededUrl(jobId), {});
export const addDayOff = (body: { day: string; name: string }) => api.post(DAYS_OFF_URL, body);
export const takeOutDayOff = (dayOffId: string) => api.delete(dayOffUrl(dayOffId));

const isWindow = (data: unknown): data is ScheduleWindow =>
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

// `chosen`: the Monday the owner chose, or null for the week the page opens
// on. `guess`: the company's day before the first answer.
export const useScheduleWindow = (chosen: string | null, days: number, guess: string, weeks: Weeks) => {
  const [held, setHeld] = useState<WindowState>({ data: null, state: 'reading', opens: null, old: false });
  const newest = useRef(0);
  const day = useRef(guess);
  // The last good read: when it was sent.
  const good = useRef<number | null>(null);
  const flying = useRef<'no' | 'quiet' | 'asked'>('no');
  // How many of his own presses wait for their answer.
  const paused = useRef(0);
  // A quiet read that has to wait for the owner's own answer.
  const owed = useRef(false);
  // A quiet read that began before his press: its answer is older than it.
  const outdated = useRef(false);

  const read = async (quiet: boolean) => {
    newest.current += 1;
    const mine = newest.current;
    flying.current = quiet ? 'quiet' : 'asked';
    outdated.current = false;
    owed.current = false;
    if (!quiet) setHeld((prev) => ({ ...prev, state: 'reading' }));
    const sent = Date.now();
    let res: { status?: number; data?: unknown } | null | undefined;
    try {
      let from = chosen ?? weeks.mondayOf(day.current);
      // Twice at most: the answer may say that the company is in another week.
      for (let once = true; ; once = false) {
        // eslint-disable-next-line no-await-in-loop
        res = await api.get(SCHEDULE_URL, { params: { from, days } });
        if (newest.current !== mine) return;
        const now: string = res?.status === 200 && isWindow(res.data) ? res.data.today : day.current;
        day.current = now;
        if (!once || chosen !== null || weeks.mondayOf(now) === from) break;
        from = weeks.mondayOf(now);
      }
    } catch {
      if (newest.current !== mine) return;
      res = undefined;
    }
    flying.current = 'no';
    if (outdated.current) {
      owed.current = true;
      look.current();
      return;
    }
    if (res === null) return;
    const data = res?.status === 200 && isWindow(res.data) ? res.data : null;
    if (data) {
      good.current = sent;
      setHeld((prev) => ({ data, state: 'ready', opens: weeks.openingWeek(data) ?? (prev.data?.today === data.today ? prev.opens : null), old: false }));
    } else if (quiet) setHeld((prev) => ({ ...prev, old: true }));
    else {
      good.current = null;
      setHeld((prev) => (res?.status === 404 ? { ...prev, data: null, state: 'gone' } : { ...prev, state: 'failed' }));
    }
  };
  // The newest of both, for the listeners and for answers that come late.
  const now = useRef(read);
  now.current = read;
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
  // Around a press of the owner's that is answered by the server.
  const pause = useCallback(() => {
    paused.current += 1;
    if (flying.current === 'quiet') outdated.current = true;
  }, []);
  const resume = useCallback(() => {
    paused.current -= 1;
    if (paused.current === 0 && owed.current) look.current();
  }, []);
  // The server's own answer to "Not needed", put into the window that is held.
  const place = useCallback(
    (jobId: string, machines: ScheduleJob['machines_to_place']) =>
      setHeld((prev) =>
        prev.data ? { ...prev, data: { ...prev.data, jobs: prev.data.jobs.map((j) => (j.id === jobId ? { ...j, machines_to_place: machines } : j)) } } : prev,
      ),
    [],
  );
  return { ...held, reread, place, pause, resume };
};

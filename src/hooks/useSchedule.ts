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
export type WindowState = {
  data: ScheduleWindow | null;
  state: 'reading' | 'ready' | 'failed' | 'gone';
};
export const useScheduleWindow = (from: string, days: number) => {
  const [held, setHeld] = useState<WindowState>({ data: null, state: 'reading' });
  const [round, setRound] = useState(0);
  const newest = useRef(0);

  useEffect(() => {
    const mine = ++newest.current;
    const keep = (next: (prev: WindowState) => WindowState) => {
      if (newest.current === mine) setHeld(next);
    };
    keep((prev) => ({ ...prev, state: 'reading' }));
    const failed = () => keep((prev) => ({ ...prev, state: 'failed' }));
    api
      .get(SCHEDULE_URL, { params: { from, days } })
      .then((res) => {
        if (res === null) return;
        if (res?.status === 200 && isWindow(res.data)) keep(() => ({ data: res.data, state: 'ready' }));
        else if (res?.status === 404) keep(() => ({ data: null, state: 'gone' }));
        else failed();
      })
      .catch(failed);
    return () => {
      newest.current += 1;
    };
  }, [from, days, round]);

  const reread = useCallback(() => setRound((r) => r + 1), []);
  // The server's own answer to "Not needed", put into the window that is held.
  const place = useCallback(
    (jobId: string, machines: ScheduleJob['machines_to_place']) =>
      setHeld((prev) =>
        prev.data ? { ...prev, data: { ...prev.data, jobs: prev.data.jobs.map((j) => (j.id === jobId ? { ...j, machines_to_place: machines } : j)) } } : prev,
      ),
    [],
  );
  return { ...held, reread, place };
};

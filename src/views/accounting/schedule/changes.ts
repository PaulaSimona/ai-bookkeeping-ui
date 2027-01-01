// CON-8d — each change of the schedule as one thing (trace 3.1 to 3.4, AM-581):
// what is sent, what he saw of it, how the page finds out after a lost answer
// whether it was stored, and the words of the line. No React here.
import {
  addBooking,
  changeBooking,
  moveLater,
  restoreSchedule,
  sendAway,
  setJobDates,
  takeOutBooking,
  type Booking,
  type BookingFields,
  type Collision,
  type Done,
  type ScheduleJob,
  type ScheduleWindow,
  type Undo,
} from '@/hooks/useSchedule';
import { MOST_DAYS_READ, daysToClear, touches } from './days';
import * as T from './texts';

export type Res = { status?: number; data?: any } | null | undefined;
export type Who = { crew_id: string } | { machine_id: string };
export const isWho = (who: Who, b: Pick<Booking, 'crew_id' | 'machine_id'>) => ('crew_id' in who ? b.crew_id === who.crew_id : b.machine_id === who.machine_id);
export const whoOf = (b: Booking): Who => (b.crew_id !== null ? { crew_id: b.crew_id } : { machine_id: b.machine_id! });
export type Label = (who: Who) => string;

export interface Change {
  // `data`: the page as it is at the press, or as an old page was read again.
  send: (data: ScheduleWindow) => Promise<Res>;
  // What he saw of it: other after an old page was read again = someone else.
  saw: (data: ScheduleWindow) => string;
  // After a lost answer: the days to read, and whether the change is in them.
  there: { from: string; days: number; is: (now: ScheduleWindow) => boolean };
  words: (done: Done, before: ScheduleWindow) => string;
  // Bookings he took out or sent away himself: not named a second time.
  own?: string[];
  later?: string[];
  undoes?: Undo;
}

const jobIn = (data: { jobs: ScheduleJob[] }, id: string) => data.jobs.find((j) => j.id === id);
export const seenOf = (data: ScheduleWindow, id: string) => jobIn(data, id)?.seen ?? '';
const sawJobs = (ids: string[]) => (data: ScheduleWindow) => ids.map((id) => seenOf(data, id)).join();

// A change can take a job's dates with it (trace 2.7): then the line says them.
const datesToo = (done: Done, before: ScheduleWindow) =>
  done.jobs
    .filter((j) => {
      const was = jobIn(before, j.id);
      return was && (was.start_date !== j.start_date || was.finish_date !== j.finish_date);
    })
    .map((j) => ` ${T.datesWords(j, before.today)}`)
    .join('');

// "It rained" and "1 day later": one to fifty jobs, from today on.
export const later = (data: ScheduleWindow, ids: string[], days: number): Change => {
  const was = new Map(ids.map((id) => [id, { job: jobIn(data, id), last: data.bookings.filter((b) => b.job_id === id).reduce((a, b) => (b.last_day > a ? b.last_day : a), '') }]));
  const start = ids.map((id) => jobIn(data, id)?.start_date ?? data.today).reduce((a, b) => (b < a ? b : a));
  return {
    send: (now) => moveLater({ jobs: ids.map((id) => ({ id, seen: seenOf(now, id) })), day: now.today, days }) as Promise<Res>,
    saw: sawJobs(ids),
    there: {
      from: start > data.today ? start : data.today,
      days: MOST_DAYS_READ,
      is: (now) =>
        ids.every((id) => {
          const [old, job] = [was.get(id)!, jobIn(now, id)];
          if (!job || job.seen === old.job?.seen) return false;
          return job.finish_date !== null && !!old.job?.finish_date ? job.finish_date > old.job.finish_date : now.bookings.some((b) => b.job_id === id && b.last_day > old.last);
        }),
    },
    words: (done, before) => {
      const still = done.jobs.filter((j) => done.not_moved?.includes(j.id));
      const moved = done.jobs.filter((j) => !still.includes(j));
      return [moved.length ? T.laterWords(moved, days, before.today) : '', still.length ? T.nothingMoved(still) : ''].filter(Boolean).join(' ');
    },
    later: ids,
  };
};

// The job's own dates: "until Friday", "New finish date", "Change days" of a
// job. Both dates in ONE request (AM-580 A). `seen`: of the form he typed in.
export const jobDates = (jobId: string, dates: { start_date?: string; finish_date?: string }, seen?: string): Change => ({
  send: (now) => setJobDates(jobId, { seen: seen ?? seenOf(now, jobId), ...dates }) as Promise<Res>,
  saw: sawJobs([jobId]),
  there: {
    from: dates.start_date ?? dates.finish_date!,
    days: 1,
    is: (now) => {
      const job = jobIn(now, jobId);
      return !!job && (!dates.start_date || job.start_date === dates.start_date) && (!dates.finish_date || job.finish_date === dates.finish_date);
    },
  },
  words: (done, before) => {
    const job = jobIn(done, jobId)!;
    return dates.start_date || !job.finish_date ? T.datesWords(job, before.today) : T.endsWords(job, before.today);
  },
});

const isThere = (jobId: string, who: Who, first: string, last: string) => (now: ScheduleWindow) =>
  now.bookings.some((b) => b.job_id === jobId && isWho(who, b) && b.first_day <= first && b.last_day >= last);

export const add = (label: Label, jobId: string, who: Who, first: string, last: string): Change => ({
  send: () => addBooking({ job_id: jobId, ...who, first_day: first, last_day: last }) as Promise<Res>,
  saw: sawJobs([jobId]),
  there: { from: first, days: 1, is: isThere(jobId, who, first, last) },
  words: (done, before) => T.isOnWords(label(who), jobIn(done, jobId)!, first, last, before.today) + datesToo(done, before),
});

// `booking`: as it was when the form was opened; only what differs is sent.
export const booked = (label: Label, booking: Booking, fields: BookingFields): Change => ({
  send: () => changeBooking(booking.id, { seen: booking.seen, ...fields }) as Promise<Res>,
  saw: (data) => String(data.bookings.find((b) => b.id === booking.id)?.seen),
  there: {
    from: fields.first_day ?? booking.first_day,
    days: 1,
    is: (now) => {
      const b = now.bookings.find((x) => x.id === booking.id);
      return !!b && b.seen > booking.seen && (Object.keys(fields) as (keyof BookingFields)[]).every((k) => b[k] === fields[k]);
    },
  },
  words: (done, before) => {
    const b = done.bookings.find((x) => x.id === booking.id) ?? booking;
    return T.isOnWords(label(whoOf(booking)), jobIn(done, booking.job_id)!, b.first_day, b.last_day, before.today, T.hoursOf(b, before.plan_by === 'hour')) + datesToo(done, before);
  },
});

export const takeOut = (label: Label, booking: Booking): Change => ({
  send: (now) => takeOutBooking(booking.id, now.bookings.find((b) => b.id === booking.id)?.seen ?? booking.seen) as Promise<Res>,
  saw: (data) => String(data.bookings.find((b) => b.id === booking.id)?.seen),
  there: { from: booking.first_day, days: 1, is: (now) => !now.bookings.some((b) => b.id === booking.id) },
  words: (done) => T.isOffWords(label(whoOf(booking)), jobIn(done, booking.job_id)!),
  own: [booking.id],
});

// Some days on another job; `waits`: the first job goes as many days later.
export const away = (label: Label, booking: Booking, seen: string, to: { id: string; seen: string }, first: string, last: string, waits: boolean): Change => ({
  send: () => sendAway(booking.id, { seen, first_day: first, last_day: last, to_job: to, then_later: waits }) as Promise<Res>,
  saw: sawJobs([booking.job_id, to.id]),
  there: { from: first, days: 1, is: isThere(to.id, whoOf(booking), first, last) },
  words: (done, before) => {
    const other = jobIn(done, to.id)!;
    const was = jobIn(before, to.id);
    const moved = was && (was.start_date !== other.start_date || was.finish_date !== other.finish_date) ? ` ${T.datesWords(other, before.today)}` : '';
    return T.goesToWords(label(whoOf(booking)), other, first, last, before.today) + (waits ? ` ${T.waitsWords(jobIn(done, booking.job_id)!, before.today)}` : '') + moved;
  },
  own: [booking.id],
});

export const undo = (last: Undo): Change => ({
  send: () => restoreSchedule(last) as Promise<Res>,
  saw: sawJobs(last.jobs.map((j) => j.id)),
  there: {
    from: last.jobs[0].start_date,
    days: 1,
    // All of it or nothing: the first job says it for the others.
    is: (now) => {
      const was = last.jobs[0];
      const job = jobIn(now, was.id);
      return !!job && job.seen !== was.seen && job.start_date === was.start_date && job.finish_date === was.finish_date && !now.bookings.some((b) => last.made.includes(b.id));
    },
  },
  words: (done, before) => T.undoneWords(done.jobs, before.today),
  undoes: last,
});

// ── The line after a change ──────────────────────────────────────────────────
export interface Next {
  jobs: { id: string; onDay: string }[];
  words: string;
  days: number;
}
export interface LineState {
  words: string;
  bad: boolean;
  undo: Undo | null;
  clashes: string[];
  next: Next[];
  // Why the last press of this line was not stored; the line itself stays.
  problem: string | null;
}
export const plainLine = (words: string, bad = false): LineState => ({ words, bad, undo: null, clashes: [], next: [], problem: null });

const FEW_CLASHES = 2;
const MOST_JOBS = 50;
// What the server took out by itself (an earlier finish): by its name, unless
// two pieces of one crew only became one.
const goneNames = (change: Change, done: Done, before: ScheduleWindow, label: Label): string[] => {
  const names = done.taken_out
    .filter((id) => !change.own?.includes(id) && !change.undoes)
    .map((id) => before.bookings.find((b) => b.id === id))
    .filter((b): b is Booking => !!b)
    .filter((b) => {
      const job = jobIn(done, b.job_id);
      const left = done.bookings.some((x) => x.job_id === b.job_id && isWho(whoOf(b), x));
      return !left || (!!job && !touches(b.first_day, b.last_day, { from: job.start_date, to: job.finish_date ?? '9999-12-31' }));
    })
    .map((b) => label(whoOf(b)));
  return [...new Set(names)];
};

// AM-581 5. `now`: the page with the answer in it.
export const lineOf = (change: Change, done: Done, before: ScheduleWindow, now: ScheduleWindow, label: Label): LineState => {
  const gone = goneNames(change, done, before, label);
  // One machine on three jobs is two clashes and one sentence.
  const clashes = [...new Set(done.collides.map((c: Collision) => T.nowTwice(label(c.crew_id !== null ? { crew_id: c.crew_id } : { machine_id: c.machine_id! }), c, now.today)))];
  // The next jobs that moving later would clear, those that go as many days together.
  const others = new Map<string, { name: string; days: number; onDay: string }>();
  for (const c of done.collides) {
    const id = c.other_job.id;
    if (done.jobs.some((j) => j.id === id) || jobIn(now, id)?.status === 'closed') continue;
    const days = daysToClear(now, c, id, done.jobs.map((j) => j.id));
    if (days > 0) others.set(id, { name: c.other_job.job_name, days: Math.max(days, others.get(id)?.days ?? 0), onDay: c.first_day });
  }
  const counts = [...new Set([...others.values()].map((o) => o.days))].sort((a, b) => a - b);
  const next = counts.map((days) => {
    const mine = [...others].filter(([, o]) => o.days === days).slice(0, MOST_JOBS);
    return { jobs: mine.map(([id, o]) => ({ id, onDay: o.onDay })), days, words: T.moveTooWords(mine.map(([, o]) => o.name), days) };
  });
  return {
    words: [change.words(done, before), gone.length ? T.takenOutWords(gone) : ''].filter(Boolean).join(' '),
    bad: false,
    undo: change.undoes ? null : done.undo ?? null,
    clashes: [...clashes.slice(0, FEW_CLASHES), ...(clashes.length > FEW_CLASHES ? [T.andMore(clashes.length - FEW_CLASHES)] : [])],
    next,
    problem: null,
  };
};

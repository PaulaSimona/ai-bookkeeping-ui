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
import { MOST_DAYS_READ, daysOffOf, daysToClear, hoursMeet, jobsInARow, plusDays, touches, worksOn } from './days';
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
  // What the line says once it is taken back: `now` the answer of that,
  // `then` the answer of the change itself.
  back: (now: Done, then: Done, today: string) => string;
  // The jobs it changes; `booking`: the one booking it is about, when the
  // server's "Someone changed this" answers that booking and not the job.
  jobs: string[];
  booking?: string;
  // Bookings he took out or sent away himself: not named a second time.
  own?: string[];
  // The jobs of a day it rained on, for "Moved already".
  later?: { day: string; ids: string[] };
  undoes?: Step;
}

// One change that can be taken back (AM-586 2). `undo` goes to the server as it
// came; what the page has to know stands beside it, from the answer.
export interface Step {
  undo: Undo;
  change: Change;
  done: Done;
  before: ScheduleWindow;
  // The jobs as this change left them: only while they still are, the server
  // takes `undo` (Paula, January 1).
  left: { id: string; seen: string }[];
}
// What "Someone changed this" found: these jobs and bookings as they are now.
export interface Moved {
  jobs: ScheduleJob[];
  bookings: Booking[];
}
// Null: the answer has no `undo`, or nothing was changed.
export const stepOf = (change: Change, done: Done, before: ScheduleWindow): Step | null =>
  done.undo && done.jobs.some((j) => j.seen !== jobIn(before, j.id)?.seen)
    ? { undo: done.undo, change, done, before, left: done.jobs.map((j) => ({ id: j.id, seen: j.seen ?? '' })) }
    : null;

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

const datesBack = (now: Done, _: Done, today: string) => T.undoneWords(now.jobs, today);

// "It rained" and "1 day later": one to fifty jobs, from today on; `rainDay`:
// from that day on, when it is still to come. `seen`: the jobs as he was shown
// them; one that is not in it goes as the page has it.
export const later = (data: ScheduleWindow, ids: string[], days: number, rainDay = data.today, seen?: ReadonlyMap<string, string>): Change => {
  const from = (today: string) => (rainDay > today ? rainDay : today);
  const was = new Map(ids.map((id) => [id, { job: jobIn(data, id), last: data.bookings.filter((b) => b.job_id === id).reduce((a, b) => (b.last_day > a ? b.last_day : a), '') }]));
  const start = ids.map((id) => jobIn(data, id)?.start_date ?? data.today).reduce((a, b) => (b < a ? b : a));
  return {
    send: (now) => moveLater({ jobs: ids.map((id) => ({ id, seen: seen?.get(id) ?? seenOf(now, id) })), day: from(now.today), days }) as Promise<Res>,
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
    back: (now, then, today) => {
      const moved = now.jobs.filter((j) => !then.not_moved?.includes(j.id));
      return moved.length === 1 ? T.undoneWords(moved, today) : T.earlierAgain(moved.length, days);
    },
    later: { day: rainDay, ids },
    jobs: ids,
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
  back: datesBack,
  jobs: [jobId],
});

const isThere = (jobId: string, who: Who, first: string, last: string) => (now: ScheduleWindow) =>
  now.bookings.some((b) => b.job_id === jobId && isWho(who, b) && b.first_day <= first && b.last_day >= last);

// `seen`: the job as he was shown it: a booking past its dates takes them with
// it (AM-592). Whether a machine is still to place is not in that word.
export const add = (label: Label, jobId: string, who: Who, first: string, last: string, seen = ''): Change => ({
  send: () => addBooking({ seen, job_id: jobId, ...who, first_day: first, last_day: last }) as Promise<Res>,
  saw: (data) => [seenOf(data, jobId), 'machine_id' in who && !!jobIn(data, jobId)?.machines_to_place.some((x) => x.id === who.machine_id)].join(),
  there: { from: first, days: 1, is: isThere(jobId, who, first, last) },
  words: (done, before) => T.isOnWords(label(who), jobIn(done, jobId)!, first, last, before.today) + datesToo(done, before),
  // It may still be there: on other days, or by the first schedule, which stays.
  back: (now, then, today) => (now.bookings.some((b) => b.job_id === jobId && isWho(who, b)) ? datesBack(now, then, today) : T.offAgain(label(who), jobIn(now, jobId)!)),
  jobs: [jobId],
});

// `booking`: as it was when the form was opened; only what differs is sent.
// `jobSeen`: its job as it was when the panel was opened: a booking past the
// job's dates takes them with it (AM-593).
export const booked = (label: Label, booking: Booking, fields: BookingFields, jobSeen = ''): Change => ({
  send: () => changeBooking(booking.id, { seen: booking.seen, job_seen: jobSeen, ...fields }) as Promise<Res>,
  saw: (data) => [data.bookings.find((b) => b.id === booking.id)?.seen, seenOf(data, booking.job_id)].join(),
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
  back: (now, then, today) => {
    const b = now.bookings.find((x) => x.id === booking.id);
    return b ? T.daysAgain(T.isOnWords(label(whoOf(b)), jobIn(now, b.job_id)!, b.first_day, b.last_day, today)) : datesBack(now, then, today);
  },
  jobs: [booking.job_id],
});

// `booking`: as he was shown it.
export const takeOut = (label: Label, booking: Booking): Change => ({
  send: () => takeOutBooking(booking.id, booking.seen) as Promise<Res>,
  saw: (data) => String(data.bookings.find((b) => b.id === booking.id)?.seen),
  there: { from: booking.first_day, days: 1, is: (now) => !now.bookings.some((b) => b.id === booking.id) },
  words: (done) => T.isOffWords(label(whoOf(booking)), jobIn(done, booking.job_id)!),
  back: (now) => T.onAgain(label(whoOf(booking)), jobIn(now, booking.job_id)!),
  own: [booking.id],
  jobs: [booking.job_id],
  booking: booking.id,
});

// Some days on another job, or (AM-591 A 10) on none: off, or in repair;
// `waits`: the first job goes as many days later.
export const away = (label: Label, booking: Booking, seen: string, to: { id: string; seen: string } | null, first: string, last: string, waits: boolean): Change => ({
  send: () => sendAway(booking.id, { seen, first_day: first, last_day: last, ...(to ? { to_job: to } : {}), then_later: waits }) as Promise<Res>,
  saw: sawJobs([booking.job_id, ...(to ? [to.id] : [])]),
  there: {
    from: first,
    days: 1,
    is: to
      ? isThere(to.id, whoOf(booking), first, last)
      : (now) => seenOf(now, booking.job_id) !== seen && !now.bookings.some((b) => b.job_id === booking.job_id && isWho(whoOf(booking), b) && touches(b.first_day, b.last_day, { from: first, to: last })),
  },
  words: (done, before) => {
    const who = label(whoOf(booking));
    const left = jobIn(done, booking.job_id)!;
    if (!to) return T.offDaysWords(who, left, first, last, before.today) + (waits ? ` ${T.waitsWords(left, before.today)}` : '');
    const other = jobIn(done, to.id)!;
    const was = jobIn(before, to.id);
    const moved = was && (was.start_date !== other.start_date || was.finish_date !== other.finish_date) ? ` ${T.datesWords(other, before.today)}` : '';
    return T.goesToWords(who, other, first, last, before.today) + (waits ? ` ${T.waitsWords(left, before.today)}` : '') + moved;
  },
  back: (now) => T.onAgain(label(whoOf(booking)), jobIn(now, booking.job_id)!),
  own: [booking.id],
  jobs: [booking.job_id, ...(to ? [to.id] : [])],
});

// The bookings by what they say, not by their ids: an older server gives one
// that was taken out a new one.
const said = (b: Booking) => [b.crew_id, b.machine_id, b.first_day, b.last_day, b.saturday, b.sunday, b.start_time, b.end_time].join();
export const undo = (step: Step): Change => {
  const { done, before } = step;
  // All of it or nothing: one job that was changed says it for the others.
  const one = done.jobs.find((j) => j.seen !== jobIn(before, j.id)?.seen)!;
  const was = jobIn(before, one.id);
  const of = (data: { bookings: Booking[] }) => data.bookings.filter((b) => b.job_id === one.id);
  const stood = of(before);
  const fresh = of(done).filter((b) => !stood.some((x) => said(x) === said(b)));
  return {
    send: () => restoreSchedule(step.undo) as Promise<Res>,
    saw: sawJobs(step.left.map((j) => j.id)),
    there: {
      from: was && was.start_date < one.start_date ? was.start_date : one.start_date,
      days: MOST_DAYS_READ,
      // Changed since, with the dates and the bookings of before, and not all
      // that the change had made is still there (a first schedule is).
      is: (now) => {
        const job = jobIn(now, one.id);
        if (!job || !was || job.seen === one.seen || job.start_date !== was.start_date || job.finish_date !== was.finish_date) return false;
        const there = new Set(of(now).map(said));
        const inDays = (b: Booking) => touches(b.first_day, b.last_day, now);
        const made = fresh.filter(inDays);
        return stood.filter(inDays).every((b) => there.has(said(b))) && !(made.length > 0 && made.every((b) => there.has(said(b))));
      },
    },
    words: (now) => step.change.back(now, done, before.today),
    back: datesBack,
    undoes: step,
    jobs: step.left.map((j) => j.id),
  };
};

// ── The line after a change ──────────────────────────────────────────────────
export interface Next {
  // `seen`: as it was when the press was offered; none: the page did not hold it.
  jobs: { id: string; onDay: string; seen?: string }[];
  words: string;
  days: number;
  // The clashes it clears: it stands only while they do (AM-591 A 4).
  of: Collision[];
}
export interface LineState {
  words: string;
  bad: boolean;
  // What the next press on "Undo" takes back.
  undo: Step | null;
  clashes: { words: string; of: Collision[] }[];
  next: Next[];
  // Why the last press of this line was not stored; the line itself stays.
  problem: string | null;
  // Words that are not of a change: others may take their place.
  note?: boolean;
  // What a clash stands on, as the page drew it when the line was made.
  on?: { jobs: ReadonlyMap<string, string>; days: string };
}
// From the answer itself, never from `seen`: an equal word does not say that
// nothing changed (AM-592 B 2).
const standing = (data: ScheduleWindow) => ({
  jobs: new Map(data.jobs.map((j) => [j.id, [j.status, j.closed_on, ...data.bookings.filter((b) => b.job_id === j.id).map(said).sort()].join('|')])),
  days: [data.plan_by, ...data.days_off.map((d) => d.day)].join(),
});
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

const whoIn = (c: Pick<Collision, 'crew_id' | 'machine_id'>): Who => (c.crew_id !== null ? { crew_id: c.crew_id } : { machine_id: c.machine_id! });
// Are the two jobs of a clash still on one of its days, as the page says now?
// Days that the page does not hold say nothing: then it stands.
const stands = (data: ScheduleWindow) => {
  const off = daysOffOf(data);
  return (c: Collision): boolean => {
    const other = jobIn(data, c.other_job.id);
    const closed = other?.status === 'closed' ? other.closed_on ?? '' : null;
    if (c.first_day < data.from || c.last_day > data.to) return true;
    const of = (jobId: string | null) => data.bookings.filter((b) => b.job_id === jobId && isWho(whoIn(c), b));
    const [mine, theirs] = [of(c.job_id), of(c.other_job.id)];
    for (let day = c.first_day; day <= c.last_day && (closed === null || day <= closed); day = plusDays(day, 1))
      if (mine.some((a) => worksOn(a, day, off) && theirs.some((b) => worksOn(b, day, off) && (data.plan_by !== 'hour' || hoursMeet(a, b))))) return true;
    return false;
  };
};
// AM-591 A 4: the line as it is still true: a clash that somebody has cleared
// is not said any more, and the press that would clear it is gone. As long as
// nothing of its two jobs or the days changed, the server's word holds.
export const stillTrue = (line: LineState, data: ScheduleWindow): LineState => {
  const { on } = line;
  if (!on || (!line.clashes.length && !line.next.length)) return line;
  const now = standing(data);
  const same = (id: string | null) => on.jobs.has(id ?? '') && on.jobs.get(id ?? '') === now.jobs.get(id ?? '');
  const still = stands(data);
  const is = (c: Collision) => (on.days === now.days && same(c.job_id) && same(c.other_job.id)) || still(c);
  const named = line.clashes.filter((c) => c.of.some(is));
  const open = (c: Collision) => jobIn(data, c.other_job.id)?.status !== 'closed';
  const next = line.next.filter((n) => n.of.every(open) && n.of.every((c, _, all) => all.some((x) => x.other_job.id === c.other_job.id && is(x))));
  return { ...line, next, clashes: named.length ? [...named, ...line.clashes.filter((c) => !c.of.length)] : [] };
};

// AM-581 5. `now`: the page with the answer in it. `undo`: the step that can be
// taken back from here.
export const lineOf = (change: Change, done: Done, before: ScheduleWindow, now: ScheduleWindow, label: Label, undoable: Step | null): LineState => {
  const gone = goneNames(change, done, before, label);
  // One machine on three jobs is two clashes and one sentence.
  const said = new Map<string, Collision[]>();
  for (const c of done.collides) {
    const words = T.nowTwice(label(whoIn(c)), c, now.today);
    said.set(words, [...(said.get(words) ?? []), c]);
  }
  const clashes = [...said].map(([words, of]) => ({ words, of }));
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
    return {
      jobs: mine.map(([id, o]) => ({ id, onDay: o.onDay, seen: jobIn(now, id)?.seen })),
      days,
      words: T.moveTooWords(mine.map(([, o]) => o.name), days),
      of: done.collides.filter((c) => mine.some(([id]) => id === c.other_job.id)),
    };
  });
  const more = Math.max(clashes.length - FEW_CLASHES, 0) + (done.collides_more ?? 0);
  return {
    words: [change.words(done, before), gone.length ? T.takenOutWords(gone) : ''].filter(Boolean).join(' '),
    bad: false,
    undo: undoable,
    clashes: [...clashes.slice(0, FEW_CLASHES), ...(more > 0 ? [{ words: T.andMore(more), of: [] }] : [])],
    next,
    problem: null,
    on: standing(now),
  };
};

// AM-586 1: the crew meets its next job, and that one, moved as far, the one
// after it, and so on: beside the press for the first, one for all of them.
// `readFar`: half a year from today, asked for only when the row goes on
// beyond the days that are held; null: it did not come, and no row is offered.
export const withRow = async (line: LineState, done: Done, now: ScheduleWindow, label: Label, readFar: () => Promise<ScheduleWindow | null>): Promise<LineState> => {
  const first = done.collides.find((c) => line.next.some((n) => n.jobs.some((j) => j.id === c.other_job.id)));
  if (!first) return line;
  const at = line.next.findIndex((n) => n.jobs.some((j) => j.id === first.other_job.id));
  const { jobs, days, of } = line.next[at];
  const still = done.jobs.map((j) => j.id);
  const rowIn = (data: ScheduleWindow) => jobsInARow(data, jobs.map((j) => j.id), days, still);
  let data: ScheduleWindow | null = now;
  let row = rowIn(data);
  if (!row.whole) {
    data = await readFar();
    if (!data) return line;
    row = rowIn(data);
  }
  if (row.ids.length <= jobs.length) return line;
  const held = data;
  const ids = row.ids.slice(0, MOST_JOBS);
  // Named when every one of them has that crew, or else that machine.
  const on = (who: Who) => ids.every((id) => held.bookings.some((b) => b.job_id === id && isWho(who, b)));
  const who = done.collides
    .filter((c) => c.other_job.id === first.other_job.id)
    .map(whoIn)
    .sort((a, b) => Number('machine_id' in a) - Number('machine_id' in b))
    .find(on);
  const all: Next = {
    jobs: ids.map((id) => ({ id, onDay: jobIn(held, id)!.start_date, seen: jobIn(held, id)!.seen })),
    days,
    of,
    words: T.moveRowWords(ids.length, who ? label(who) : null, days),
  };
  return { ...line, next: [...line.next.slice(0, at + 1), all, ...line.next.slice(at + 1)] };
};

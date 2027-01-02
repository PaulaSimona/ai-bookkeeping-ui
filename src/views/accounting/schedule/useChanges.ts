// CON-8d — one press that changes the schedule, from the press to what the
// page says of it (AM-581 9). After every answer the page shows what the
// server answered: its jobs and bookings take the place of the old ones at
// once, then the page is read again for the rest (what is wrong now).
//   an old page       is read first; changed since he looked: nothing is sent
//   409 moved on      the page as it is now; what he typed stays. Only this
//                     answer gives a form a newer `seen` (AM-591 A 2)
//   409 not open      the page is read, and says which job was closed
//   no answer         the page finds out whether it was stored, and says so
//   a second press    sends nothing (useOneWrite)
//
// "Undo" is a stack (AM-586 2): ten steps at most, the last first, each only
// while its jobs are as it left them; forgotten when somebody else changed one
// of them, when one is refused, and with the page.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { readSetupRefusal, type useOneWrite } from '@/views/accounting/construction/parts';
import { codeOf, lostAnswer, problemsOf } from '@/hooks/useJobs';
import { MOST_DAYS_READ } from './days';
import { isDone, isWindow, readDays, withBooking, type Done, type ScheduleJob, type ScheduleWindow, type useScheduleWindow } from '@/hooks/useSchedule';
import { lineOf, plainLine, seenOf, stepOf, stillTrue, withRow, type Change, type Step, type Label, type LineState, type Moved, type Res } from './changes';
import * as T from './texts';

// A request whose answer was lost can still be under way on the server: "not
// saved" is said only after a second look.
export const SECOND_LOOK = { ms: 1500 };
// The line waits for the days that a row of jobs needs, but never long.
export const ROW_WAIT = { ms: 2500 };
const MOST_STEPS = 10;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// The server's own sentence: of the field it names, else of the whole.
export const refusalWords = (res: Res, fallback: string): string => {
  const problems = problemsOf(res as never).map((p) => p.detail).filter(Boolean);
  if (problems.length) return [...new Set(problems)].join(' ');
  return readSetupRefusal(res, fallback).banner ?? fallback;
};
const doneOf = (res: Res): Done | null => (isDone(res?.data) ? res!.data : isDone(res?.data?.schedule) ? res!.data.schedule : null);

// 'done', 'busy', or why nothing was stored. `moved`: someone changed it, and
// what it is now; `gone`: the server does not have it any more.
export interface Refused {
  problem: string;
  moved?: Moved;
  gone?: boolean;
}
export type Outcome = 'done' | 'busy' | Refused;
const closedOf = (jobs: ScheduleJob[]) => jobs.filter((j) => j.status === 'closed').map((j) => j.job_name);
const movedOn = (moved: Moved): Refused => {
  const closed = closedOf(moved.jobs);
  return { problem: closed.length ? T.wasClosed(closed) : T.S_MOVED_ON, moved };
};
// The page found it out by itself: what it is about, as it was read now.
const foundIn = (change: Change, now: ScheduleWindow, was: (jobId: string) => string): Refused => {
  const ids = change.jobs.filter((id) => seenOf(now, id) !== was(id));
  const bookings = now.bookings.filter((b) => (change.booking ? b.id === change.booking : ids.includes(b.job_id)));
  return movedOn({ jobs: change.booking ? [] : now.jobs.filter((j) => ids.includes(j.id)), bookings });
};

export const useChanges = (held: ReturnType<typeof useScheduleWindow>, write: ReturnType<typeof useOneWrite>, label: Label) => {
  const [line, setLine] = useState<LineState | null>(null);
  // The jobs moved later for a day of rain, as this page knows it (AM-581 4).
  const [moved, setMoved] = useState<Record<string, string[]>>({});
  const steps = useRef<Step[]>([]);
  // Each job of his changes as the last answer to him left it.
  const mine = useRef(new Map<string, string>());
  const sending = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const { current, isOld, refresh, take, put, keepJobs, pause, resume } = held;

  const learn = (jobs: { id: string; seen?: string }[]) => jobs.forEach((j) => j.seen && mine.current.set(j.id, j.seen));
  const forget = () => {
    steps.current = [];
    mine.current.clear();
    setLine((l) => (l?.undo ? { ...l, undo: null } : l));
  };
  // The step that "Undo" takes back now, if the server will take it.
  const top = (): Step | null => {
    const last = steps.current[steps.current.length - 1];
    return last?.left.every((j) => mine.current.get(j.id) === j.seen) ? last : null;
  };
  // The page was read: is a job of his steps other than he left it?
  const look = (data: ScheduleWindow | null) => {
    if (data?.jobs.some((j) => j.seen && mine.current.has(j.id) && mine.current.get(j.id) !== j.seen)) forget();
  };
  const { data } = held;
  useEffect(() => {
    if (!sending.current) look(data);
  }, [data]);

  // Half a year from today, for a row of jobs that goes on beyond the page.
  const readFar = async (today: string): Promise<ScheduleWindow | null> => {
    const read = async () => {
      try {
        const res = (await readDays(today, MOST_DAYS_READ)) as Res;
        return res?.status === 200 && isWindow(res.data) ? res.data : null;
      } catch {
        return null;
      }
    };
    return Promise.race([read(), wait(ROW_WAIT.ms).then(() => null)]);
  };

  // null: it could not be read either.
  const isStored = async ({ there }: Change): Promise<boolean | null> => {
    const ask = async () => {
      try {
        const res = (await readDays(there.from, there.days)) as Res;
        return res?.status === 200 && isWindow(res.data) ? there.is(res.data) : null;
      } catch {
        return null;
      }
    };
    const first = await ask();
    if (first) return true;
    await wait(SECOND_LOOK.ms);
    return ask();
  };

  const markMoved = ({ later }: Change, { today }: ScheduleWindow, yes: boolean) => {
    if (!later) return;
    const day = later.day > today ? later.day : today;
    setMoved((m) => {
      const others = (m[day] ?? []).filter((id) => !later.ids.includes(id));
      return { ...m, [day]: yes ? [...others, ...later.ids] : others };
    });
  };
  const go = async (change: Change): Promise<Outcome> => {
    pause();
    let again = true;
    try {
      let before = current();
      if (!before) return { problem: T.S_NOT_READ };
      if (isOld()) {
        const old = before;
        again = false;
        before = await refresh();
        if (!before) return { problem: T.S_NOT_READ };
        if (change.saw(before) !== change.saw(old)) return foundIn(change, before, (id) => seenOf(old, id));
        again = true;
      }
      const { expects } = change;
      if (expects !== undefined && seenOf(before, change.jobs[0]) !== expects) return foundIn(change, before, () => expects);
      let res: Res;
      sending.current = true;
      try {
        res = await change.send(before);
      } catch (err) {
        res = (err as { response?: Res } | null)?.response;
      }
      if (!alive.current || res === null) return 'done';
      const done = res?.status === 200 || res?.status === 201 ? doneOf(res) : null;
      if (done) {
        take(done);
        learn(done.jobs);
        markMoved(change, before, true);
        let can: Step | null;
        if (change.undoes) {
          steps.current.pop();
          markMoved(change.undoes.change, change.undoes.before, false);
          can = top();
        } else {
          const step = stepOf(change, done, before);
          if (step) steps.current = [...steps.current, step].slice(-MOST_STEPS);
          can = step;
        }
        const now = current()!;
        const said = await withRow(lineOf(change, done, before, now, label, can), done, now, label, () => readFar(now.today));
        if (alive.current) setLine(said);
        return 'done';
      }
      if (lostAnswer(res as never) || res?.status === 200 || res?.status === 201) {
        const stored = await isStored(change);
        await refresh();
        again = false;
        if (!alive.current) return 'done';
        if (stored) {
          markMoved(change, before, true);
          let words = T.S_WAS_SAVED;
          if (change.undoes) {
            // Taken back: the step before it is next, as the page was read.
            const { left, change: was, before: then, done: made } = change.undoes;
            const read = current();
            const jobs = read?.jobs.filter((j) => left.some((x) => x.id === j.id)) ?? [];
            steps.current.pop();
            markMoved(was, then, false);
            learn(jobs);
            if (read && jobs.length === left.length) words += ` ${was.back({ jobs, bookings: read.bookings, taken_out: [], collides: [] }, made, read.today)}`;
          } else forget();
          setLine({ ...plainLine(words), undo: top() });
          return 'done';
        }
        return { problem: stored === null ? T.S_NO_ANSWER : T.S_NOT_SAVED };
      }
      let refusal: Refused = { problem: refusalWords(res, T.S_CHANGE_FAILED), gone: res?.status === 404 };
      const code = codeOf(res as never);
      if (code === 'schedule_moved_on') {
        const { jobs, bookings, booking } = res!.data;
        if (Array.isArray(jobs) && Array.isArray(bookings)) {
          take(res!.data);
          refusal = movedOn({ jobs, bookings });
        } else if (booking) {
          put((data) => withBooking(data, booking));
          refusal = movedOn({ jobs: [], bookings: [booking] });
        }
        keepJobs(change.jobs);
      } else if (code === 'job_not_open') {
        const now = await refresh();
        again = false;
        const closed = closedOf(now?.jobs.filter((j) => change.jobs.includes(j.id)) ?? []);
        if (closed.length) refusal = { problem: T.wasClosed(closed) };
      }
      if (res?.status === 429) again = false;
      // An Undo that is refused stays refused, and so do the steps before it.
      if (change.undoes && res?.status !== 429) {
        forget();
        setLine((l) => l && { ...l, next: [] });
      }
      return refusal;
    } finally {
      sending.current = false;
      look(current());
      resume(again);
    }
  };
  const latest = useRef(go);
  latest.current = go;

  const run = useCallback(async (change: Change): Promise<Outcome> => (await write.run(() => latest.current(change))) ?? 'busy', [write.run]);
  // A press of the line itself: what it could not store is said in the line.
  const runInLine = useCallback(
    async (change: Change) => {
      const out = await run(change);
      if (typeof out !== 'object') return;
      // AM-591 A 4: what the line said is not so any more, and its presses go.
      if (out.moved) {
        setLine({ ...plainLine(T.S_MOVED_ON, true), note: true });
        return;
      }
      setLine((l) => {
        // "It was saved." was said of the press before this one.
        const words = l?.words.replace(T.S_WAS_SAVED, '').trim();
        return l && words ? { ...l, words, problem: out.problem } : { ...(l ?? plainLine('', true)), words: out.problem, problem: null };
      });
    },
    [run],
  );
  const shown = useMemo(() => (line && data ? stillTrue(line, data) : line), [line, data]);
  return { run, runInLine, line: shown, setLine, moved };
};

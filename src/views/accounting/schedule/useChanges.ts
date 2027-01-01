// CON-8d — one press that changes the schedule, from the press to what the
// page says of it (AM-581 9). After every answer the page shows what the
// server answered: its jobs and bookings take the place of the old ones at
// once, then the page is read again for the rest (what is wrong now).
//   an old page       is read first; changed since he looked: nothing is sent
//   409 moved on      the page as it is now; what he typed stays
//   no answer         the page finds out whether it was stored, and says so
//   a second press    sends nothing (useOneWrite)
import { useCallback, useEffect, useRef, useState } from 'react';
import { readSetupRefusal, type useOneWrite } from '@/views/accounting/construction/parts';
import { codeOf, lostAnswer, problemsOf } from '@/hooks/useJobs';
import { isDone, isWindow, readDays, withBooking, type Done, type useScheduleWindow } from '@/hooks/useSchedule';
import { lineOf, plainLine, type Change, type Label, type LineState, type Res } from './changes';
import * as T from './texts';

// A request whose answer was lost can still be under way on the server: "not
// saved" is said only after a second look.
export const SECOND_LOOK = { ms: 1500 };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// The server's own sentence: of the field it names, else of the whole.
export const refusalWords = (res: Res, fallback: string): string => {
  const problems = problemsOf(res as never).map((p) => p.detail).filter(Boolean);
  if (problems.length) return [...new Set(problems)].join(' ');
  return readSetupRefusal(res, fallback).banner ?? fallback;
};
const doneOf = (res: Res): Done | null => (isDone(res?.data) ? res!.data : isDone(res?.data?.schedule) ? res!.data.schedule : null);

// 'done', 'busy', or why nothing was stored.
export type Outcome = 'done' | 'busy' | { problem: string };

export const useChanges = (held: ReturnType<typeof useScheduleWindow>, write: ReturnType<typeof useOneWrite>, label: Label) => {
  const [line, setLine] = useState<LineState | null>(null);
  // The jobs moved later today, as this page knows it (AM-581 4).
  const [moved, setMoved] = useState<{ day: string; ids: string[] }>({ day: '', ids: [] });
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const { current, isOld, refresh, take, put, pause, resume } = held;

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

  const hasMoved = (day: string, ids: string[]) => setMoved((m) => ({ day, ids: [...new Set([...(m.day === day ? m.ids : []), ...ids])] }));
  const go = async (change: Change): Promise<Outcome> => {
    pause();
    let again = true;
    try {
      let before = current();
      if (!before) return { problem: T.S_NOT_READ };
      if (isOld()) {
        const saw = change.saw(before);
        again = false;
        before = await refresh();
        if (!before) return { problem: T.S_NOT_READ };
        if (change.saw(before) !== saw) return { problem: T.S_MOVED_ON };
        again = true;
      }
      let res: Res;
      try {
        res = await change.send(before);
      } catch (err) {
        res = (err as { response?: Res } | null)?.response;
      }
      if (!alive.current || res === null) return 'done';
      const done = res?.status === 200 || res?.status === 201 ? doneOf(res) : null;
      if (done) {
        take(done);
        if (change.later) hasMoved(before.today, change.later);
        if (change.undoes) setMoved((m) => ({ ...m, ids: m.ids.filter((id) => !change.undoes!.jobs.some((j) => j.id === id)) }));
        setLine(lineOf(change, done, before, current()!, label));
        return 'done';
      }
      if (lostAnswer(res as never) || res?.status === 200 || res?.status === 201) {
        const stored = await isStored(change);
        await refresh();
        again = false;
        if (!alive.current) return 'done';
        if (stored) {
          if (change.later) hasMoved(before.today, change.later);
          setLine(plainLine(T.S_WAS_SAVED));
          return 'done';
        }
        return { problem: stored === null ? T.S_NO_ANSWER : T.S_NOT_SAVED };
      }
      if (codeOf(res as never) === 'schedule_moved_on') {
        if (Array.isArray(res?.data?.jobs) && Array.isArray(res?.data?.bookings)) take(res!.data);
        else if (res?.data?.booking) put((data) => withBooking(data, res!.data.booking));
      }
      if (res?.status === 429) again = false;
      // An Undo that is refused stays refused.
      if (change.undoes && res?.status !== 429) setLine((l) => l && { ...l, undo: null, next: [] });
      return { problem: refusalWords(res, T.S_CHANGE_FAILED) };
    } finally {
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
      if (typeof out === 'object') setLine((l) => (l ? { ...l, problem: out.problem } : plainLine(out.problem, true)));
    },
    [run],
  );
  return { run, runInLine, line, setLine, moved };
};

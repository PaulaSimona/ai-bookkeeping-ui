// CON-8c, CON-8d — /accounting/schedule: who is where this week, what is wrong,
// and every change of it (AM-571, AM-573 6, AM-581; trace PART 8). A press on a
// bar opens one panel (Panels.tsx); a change is done and can be undone
// (useChanges.ts, ChangeLine.tsx). On an older server the page reads, and a
// press on a bar opens the job.
//
// Who: the owner of a company with construction on (EstimatesGate, the same
// rule and the same shared settings read), on a server that has the schedule
// (its settings answer says plan_by). Everybody else goes where the estimates'
// addresses send them, without a word and without a call of the schedule.
//
// The days shown stand in the address (?from=…&show=…&card=…), so Back from a
// job finds the same week. "Today" is the server's. Without a week in the
// address the page opens on today's, on a free weekend on the one that comes.
import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { flushSync } from 'react-dom';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { WIDE_QUERY } from '@/components/Layout/PhoneMenu';
import { companyToday, CREWS_URL, useConstructionList, useConstructionSettings, type Crew, type PlanBy } from '@/hooks/useConstructionSetup';
import { isJob, projectPath, readJob } from '@/hooks/useJobs';
import { machinesNotNeeded, makeFirstSchedule, useScheduleWindow, type Booking, type Conflict, type ScheduleJob, type ScheduleWindow } from '@/hooks/useSchedule';
import { DENIED_PATH } from '@/views/accounting/construction/ConstructionSetupPage';
import { button2Cls, linkCls, readSetupRefusal, useOneWrite } from '@/views/accounting/construction/parts';
import { EstimatesGate } from '@/views/accounting/estimates/EstimatesGate';
import { CrewsGrid, WideCards } from './Cards';
import { ChangeLine } from './ChangeLine';
import { later, plainLine, undo, type Label, type Next, type Who } from './changes';
import { askDays, canChange, columnsOf, daysOffOf, isDay, lateBookings, mondayOf, noJobAtAll, openingWeek, plusDays, rainOpensOn, shownSpan, stepDays, touches, weekday, type Span, type View } from './days';
import type { Model, Opens } from './model';
import { Panels, type PanelAt } from './Panels';
import { PhoneList, TABS, type Tab } from './PhoneList';
import * as T from './texts';
import { tintsFor } from './tints';
import { NeedsLine, PlanQuestion, type Pointed } from './TopLines';
import { useChanges } from './useChanges';

export const SCHEDULE_PATH = '/accounting/schedule';

const useWide = (): boolean => {
  const read = () => (typeof window.matchMedia === 'function' ? window.matchMedia(WIDE_QUERY).matches : true);
  const [wide, setWide] = useState(read);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const query = window.matchMedia(WIDE_QUERY);
    const onChange = () => setWide(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return wide;
};

// The sheets exist only while the browser prints (its own Print too).
const usePrinting = (): boolean => {
  const [printing, setPrinting] = useState(false);
  useEffect(() => {
    const on = () => flushSync(() => setPrinting(true));
    const off = () => setPrinting(false);
    window.addEventListener('beforeprint', on);
    window.addEventListener('afterprint', off);
    return () => {
      window.removeEventListener('beforeprint', on);
      window.removeEventListener('afterprint', off);
    };
  }, []);
  return printing;
};

const WEEKS = { mondayOf, openingWeek };

type Res = { status?: number; data?: any } | null | undefined;

// What is wrong → where it is shown.
const cardOf = (kind: Conflict['kind']): Tab => (kind.startsWith('machine') ? 'equipment' : kind === 'job_no_crew' ? 'jobs' : 'crews');

// Letter, landscape, only while this page is open.
const PAPER = '@media print { @page { size: landscape; margin: 10mm; } }';

const Schedule: FC = () => {
  const { settings, save } = useConstructionSettings(true);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const wide = useWide();
  const printing = usePrinting();
  const write = useOneWrite();
  const [panel, setPanel] = useState<PanelAt | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [goal, setGoal] = useState<Pointed | null>(null);
  const [pointed, setPointed] = useState<string[]>([]);
  const alive = useRef(true);
  const opening = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  // Where the focus last stood on this page.
  const stood = useRef<HTMLElement | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // ── The days shown ──
  const view: View = params.get('show') === '4' ? '4' : params.get('show') === 'all' ? 'all' : '1';
  const tab: Tab = TABS.find((t) => t.tab === params.get('card'))?.tab ?? 'crews';
  const asked = params.get('from');
  const chosen = isDay(asked) ? mondayOf(asked) : null;
  const guess = companyToday(settings);
  const reading = useScheduleWindow(chosen, askDays(view), guess, WEEKS);
  const { data, state, opens, old, reread, refresh, current, place, lookUp, lookUpAll, pause, resume } = reading;
  const today = data?.today ?? guess;
  // Before the first answer nobody knows who works on a weekend.
  const home = opens ?? (weekday(today) < 5 ? mondayOf(today) : null);
  const from = chosen ?? home ?? mondayOf(today);

  const change = useCallback(
    (next: { from?: string | null; show?: View; card?: Tab }) =>
      setParams(
        (prev) => {
          const out = new URLSearchParams(prev);
          if (next.from !== undefined) next.from === null ? out.delete('from') : out.set('from', next.from);
          if (next.show !== undefined) next.show === '1' ? out.delete('show') : out.set('show', next.show);
          if (next.card !== undefined) next.card === 'crews' ? out.delete('card') : out.set('card', next.card);
          return out;
        },
        { replace: true },
      ),
    [setParams],
  );
  const go = (monday: string | null) => {
    setPointed([]);
    change({ from: monday === home ? null : monday });
  };

  // ── What is drawn ──
  const nameless = !!data?.crews.some((c) => c.name === '');
  // A week without a job says no `seen`: what the server once said of itself stays.
  const newer = useRef(false);
  if (data && canChange(data)) newer.current = true;
  const changes = !!data && newer.current;
  // The names of crews without one; and the foremen, for the paper.
  // Once asked for they stay: while the paper is laid out the browser says
  // "not wide", and the foremen would be gone from it.
  const wantsForemen = useRef(false);
  if (changes && wide) wantsForemen.current = true;
  const crews = useConstructionList<Crew>(CREWS_URL, nameless || (changes && wantsForemen.current));
  const foremen = useMemo(() => new Map(crews.items.map((c) => [c.id, c.members.filter((p) => p.role === 'foreman' && !p.active_to).map((p) => p.full_name)])), [crews.items]);
  const crewLabel = useCallback(
    (id: string) => data?.crews.find((c) => c.id === id)?.name || crews.items.find((c) => c.id === id)?.display_name || T.S_NAMELESS,
    [data, crews.items],
  );
  const label = useCallback<Label>(
    (who) => ('crew_id' in who ? crewLabel(who.crew_id) : data?.machines.find((x) => x.id === who.machine_id)?.name ?? 'A machine'),
    [crewLabel, data],
  );
  const { run, runInLine, line, setLine, moved } = useChanges(reading, write, label);
  // AM-591 A 5: what changes nothing on the schedule never takes the line of a
  // change away, nor its "Undo"; what went wrong is said in it.
  const say = (words: string | null, bad = false) =>
    setLine((l) => (l && !l.note ? { ...l, problem: bad ? words : null } : words === null ? null : { ...plainLine(words, bad), note: true }));
  const [room, setRoom] = useState(0);
  const span: Span = shownSpan(view, from, data);
  const held: ScheduleWindow | null = data && state !== 'failed' && data.from <= span.from && data.to >= span.to ? data : null;

  // ── The presses ──
  const openJob = async (jobId: string, dates = false) => {
    if (opening.current) return;
    opening.current = true;
    pause();
    setPanel(null);
    say(T.S_OPENING);
    let res: Res;
    try {
      res = (await readJob(jobId)) as Res;
    } catch (err) {
      res = (err as { response?: Res }).response;
    }
    opening.current = false;
    if (!alive.current) return;
    if (res?.status === 200 && isJob(res.data)) navigate(`${projectPath(res.data.project_id)}${dates ? '?row=crew' : ''}`);
    else {
      say(res === null ? null : T.S_OPEN_FAILED, true);
      resume();
    }
  };

  // His own press: no other read while its answer is on its way.
  const send = (call: () => Promise<Res>) =>
    write.run(() => {
      pause();
      return call();
    });
  const refused = (res: Res, fallback: string) => {
    say(res ? readSetupRefusal(res, fallback).banner ?? fallback : T.S_NO_ANSWER, true);
    reread();
  };
  const makeFirst = async () => {
    say(null);
    const res = await send(() => makeFirstSchedule() as Promise<Res>);
    if (res === 'busy' || !alive.current) return;
    if (res?.status === 200) {
      setLine(plainLine(T.madeWords(res.data.made, res.data.more === true)));
      reread();
    } else refused(res, T.S_FIRST_FAILED);
    resume();
  };
  const putAway = async (job: ScheduleJob) => {
    say(null);
    const res = await send(() => machinesNotNeeded(job.id) as Promise<Res>);
    if (res === 'busy' || !alive.current) return;
    if (res?.status === 200) {
      place(job.id, res.data.machines_to_place ?? []);
      say(T.putAwayWords(job));
    } else refused(res, T.S_NOT_NEEDED_FAILED);
    resume();
  };
  const answerPlan = async (plan_by: PlanBy) => {
    setPlanError(null);
    const res = await send(() => save({ plan_by }) as Promise<Res>);
    if (res === 'busy' || !alive.current) return;
    if (res?.status === 200) reread();
    else if (!res) {
      // R-20: no answer came, and it may be saved: the page says what the
      // server has; the question goes when it has his answer.
      setPlanError(T.S_NO_ANSWER);
      await refresh();
    } else {
      const refusal = readSetupRefusal(res, T.S_PLAN_FAILED, ['plan_by']);
      setPlanError(refusal.fields.plan_by ?? refusal.banner ?? T.S_PLAN_FAILED);
    }
    resume();
  };

  // ── The panel (CON-8d) ──
  // A job of a list may lie outside the days that are held: it is looked up
  // on a day of it; without one, the job itself says its days.
  const openListed = async (jobId: string, hint?: string) => {
    if (opening.current) return;
    if (!current()?.jobs.some((j) => j.id === jobId)) {
      opening.current = true;
      say(T.S_OPENING);
      let day = hint;
      try {
        if (!day) {
          const res = (await readJob(jobId)) as Res;
          day = res?.status === 200 ? res.data.finish_date ?? res.data.start_date : undefined;
        }
      } catch {
        day = undefined;
      }
      const there = day ? await lookUp(jobId, day) : null;
      opening.current = false;
      if (!alive.current) return;
      say(there ? null : T.S_OPEN_FAILED, true);
      if (!there) return;
    }
    setPanel({ what: 'until', jobId });
  };
  const opens8d: Opens = {
    booking: (b: Booking, day?: string) => setPanel({ what: 'booking', bookingId: b.id, day }),
    job: (jobId) => setPanel({ what: 'job', jobId }),
    until: (jobId, hint) => void openListed(jobId, hint),
    place: (jobId) => setPanel({ what: 'place', jobId }),
    add: (who: Who, day: string) => setPanel({ what: 'add', who, day }),
  };
  // "Move Oak Ave 1 day later too": that job may lie outside the days held.
  const moveNext = async (next: Next) => {
    if (write.busy || opening.current) return;
    opening.current = true;
    const there = await lookUpAll(next.jobs);
    opening.current = false;
    const now = current();
    if (!alive.current) return;
    if (!now || !there) {
      setLine((l) => l && { ...l, problem: T.S_NOT_READ });
      return;
    }
    // As they were when the press was offered: changed since, it is refused.
    const seen = new Map(next.jobs.flatMap((j) => (j.seen ? [[j.id, j.seen] as const] : [])));
    await runInLine(later(now, next.jobs.map((j) => j.id), next.days, undefined, seen));
  };

  // A chip: the window goes to its week, then the bars it names are outlined
  // and the first one takes the focus.
  const goTo = (to: Pointed) => {
    const monday = mondayOf(to.first_day);
    setPointed([]);
    setGoal(to);
    change({ from: touches(to.first_day, to.first_day, span) ? undefined : monday === home ? null : monday, card: cardOf(to.kind) });
  };
  useEffect(() => {
    if (!goal || !held || !touches(goal.first_day, goal.first_day, span)) return;
    const hit =
      held.conflicts.find((c) => c.kind === goal.kind && c.first_day <= goal.last_day && c.last_day >= goal.first_day && (!goal.booking_ids || (c.crew_id === goal.crew_id && c.machine_id === goal.machine_id && c.job_id === goal.job_id))) ?? null;
    setGoal(null);
    if (!hit) return;
    const ids = hit.job_id ? [hit.job_id] : hit.booking_ids;
    setPointed(ids);
    // The red part of the bar, when it has one: what was pressed is about those days.
    const bar = ['[data-tone="red"]', ''].flatMap((tone) => ids.map((id) => document.querySelector<HTMLElement>(`[data-bar="${id}"]${tone}`))).find(Boolean);
    bar?.focus({ preventScroll: true });
    bar?.scrollIntoView?.({ block: 'center' });
  }, [goal, held, span, tab]);

  const tints = useMemo(() => tintsFor(held?.jobs ?? [], held?.bookings ?? []), [held]);
  const model = useMemo<Omit<Model, 'openJob' | 'putAway' | 'busy' | 'open'> | null>(() => {
    if (!held) return null;
    const shown = { from: span.from, to: span.to };
    return {
      data: held,
      view,
      span: shown,
      columns: columnsOf(held, shown, view === 'all'),
      off: daysOffOf(held),
      now: held.today,
      byHour: held.plan_by === 'hour',
      crewLabel,
      label,
      tints,
      foremen,
      late: lateBookings(held),
      canAdd: held.jobs.some((j) => j.status === 'open' && !!j.seen),
      conflicts: held.conflicts.filter((c) => touches(c.first_day, c.last_day, shown)),
      pointed,
    };
  }, [held, view, span.from, span.to, crewLabel, label, tints, foremen, pointed]);

  // AM-591 A 6: what had the focus is gone from the page (a panel and the bar
  // that opened it, a press of the line, the line itself): it goes to the line,
  // and without one to the page's title.
  useEffect(() => {
    const at = document.activeElement;
    if (panel || (at && at !== document.body) || !stood.current || stood.current.isConnected) return;
    (root.current?.querySelector<HTMLElement>('[data-line]') ?? title.current)?.focus({ preventScroll: true });
  });

  if (state === 'gone') return <Navigate to={DENIED_PATH} replace />;
  const m: Model | null = model && { ...model, openJob: (id, dates) => void openJob(id, dates), putAway: (job) => void putAway(job), busy: write.busy, open: changes ? opens8d : null };
  const rain = !!m && changes && rainOpensOn(m.data) !== null;
  const now = today;
  // One sheet a week; "All" is one sheet of weeks.
  const sheets: Model[] = !m || !printing ? [] : view === 'all' ? [m] : Array.from({ length: stepDays(view) / 7 }, (_, i) => {
    const week = { from: plusDays(span.from, i * 7), to: plusDays(span.from, i * 7 + 6) };
    return { ...m, view: '1' as View, span: week, columns: columnsOf(m.data, week, false), conflicts: m.data.conflicts.filter((c) => touches(c.first_day, c.last_day, week)) };
  });

  const step = `${button2Cls} px-3 text-xl leading-none`;
  return (
    <div ref={root} onFocus={(e) => (stood.current = e.target)} className="reports-print mx-auto max-w-[90rem] px-4 py-6 sm:px-6 print:py-0">
      <style>{PAPER}</style>
      <div className="no-print">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h1 ref={title} tabIndex={-1} className="focus:outline-none text-[26px] font-semibold tracking-[-0.025em] text-gray-900">{T.S_TITLE}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={step} aria-label={T.stepWords(view, true)} onClick={() => go(plusDays(from, -stepDays(view)))}>
              <span aria-hidden="true">‹</span>
            </button>
            <p aria-live="polite" className="min-w-36 text-center text-lg font-semibold text-gray-900">
              {T.windowTitle(view, span, now)}
            </p>
            <button type="button" className={step} aria-label={T.stepWords(view, false)} onClick={() => go(plusDays(from, stepDays(view)))}>
              <span aria-hidden="true">›</span>
            </button>
            {/* On a free weekend "the next week" leads back from the week that is over. */}
            {from !== home && from !== mondayOf(today) && (
              <button type="button" className={button2Cls} onClick={() => go(null)}>
                {T.S_THIS_WEEK}
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="How many weeks" className="flex gap-1 rounded-xl bg-gray-200 p-1">
              {T.S_VIEWS.map((v) => (
                <button
                  key={v.view}
                  type="button"
                  aria-pressed={view === v.view}
                  onClick={() => change({ show: v.view })}
                  className={`min-h-9 rounded-lg px-3 text-sm font-semibold max-md:min-h-11 ${view === v.view ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}
                >
                  {v.words}
                </button>
              ))}
            </div>
            {rain && (
              <button type="button" className={button2Cls} onClick={() => setPanel({ what: 'rain' })}>
                {T.S_RAIN_DAY}
              </button>
            )}
            {wide && (
              <button type="button" className={button2Cls} aria-disabled={!m} onClick={() => m && window.print()}>
                {T.S_PRINT}
              </button>
            )}
          </div>
        </div>

        {old && state !== 'failed' && (
          <p role="status" className="mt-2 text-sm text-gray-700">
            {T.S_OLD}
          </p>
        )}
        {state === 'failed' ? (
          <div role="alert" className="mt-6 rounded-2xl border border-gray-200 bg-white p-6">
            <p className="text-base font-medium text-gray-900">{T.S_FAILED}</p>
            <button type="button" className={`${button2Cls} mt-3`} onClick={reread}>
              {T.S_TRY_AGAIN}
            </button>
          </div>
        ) : !m ? (
          <p role="status" className="mt-6 text-base text-gray-600">
            {T.S_LOADING}
          </p>
        ) : (
          <>
            {m.data.plan_by === '' && <PlanQuestion busy={write.busy} error={planError} onAnswer={(a) => void answerPlan(a)} />}
            <NeedsLine m={m} onGo={goTo} onFirst={() => void makeFirst()} />
            {noJobAtAll(m.data) && (
              <section className="mt-4 rounded-2xl border border-gray-200 bg-white p-6">
                <h2 className="text-xl font-semibold text-gray-900">{T.S_EMPTY}</h2>
                <p className="mt-1 text-base text-gray-700">{T.S_EMPTY_WORDS}</p>
                <Link to="/accounting/estimates" className={`${linkCls} mt-1 inline-flex min-h-11 items-center`}>
                  {T.S_ESTIMATES}
                </Link>
              </section>
            )}
            {wide ? <WideCards m={m} /> : <PhoneList m={m} tab={tab} onTab={(t) => change({ card: t })} />}
          </>
        )}
        {/* The line hides nothing for good: the page ends below it. */}
        {line && <div aria-hidden="true" data-room style={{ height: room }} />}
        {line && <ChangeLine line={line} busy={write.busy} onUndo={() => line.undo && void runInLine(undo(line.undo))} onNext={(n) => void moveNext(n)} onClose={() => setLine(null)} onRoom={setRoom} />}
      </div>
      {m && panel && <Panels key={JSON.stringify(panel)} m={m} at={panel} label={label} run={run} moved={moved} onClose={() => setPanel(null)} />}
      {sheets.map((sheet, i) => (
        <section key={sheet.span.from} data-sheet={sheet.span.from} className={`hidden print:block ${i > 0 ? 'break-before-page' : ''}`}>
          <CrewsGrid m={sheet} paper />
        </section>
      ))}
    </div>
  );
};

const WithSchedule: FC = () => {
  const { settings } = useConstructionSettings(true);
  return (settings?.plan_by ?? null) === null ? <Navigate to={DENIED_PATH} replace /> : <Schedule />;
};

export const SchedulePage: FC = () => (
  <EstimatesGate>
    <WithSchedule />
  </EstimatesGate>
);

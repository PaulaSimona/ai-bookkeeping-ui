// CON-8c — /construction/schedule: who is where this week, and what is wrong
// (AM-571, AM-573 6; trace PART 8). For reading: until CON-8d nothing here
// changes a booking, a press on a bar opens the job.
//
// Who: the owner of a company with construction on (EstimatesGate, the same
// rule and the same shared settings read), on a server that has the schedule
// (its settings answer says plan_by). Everybody else goes where the estimates'
// addresses send them, without a word and without a call of the schedule.
//
// The days shown stand in the address (?from=…&show=…&card=…), so Back from a
// job finds the same week. "Today" is the server's.
import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { flushSync } from 'react-dom';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { WIDE_QUERY } from '@/components/Layout/PhoneMenu';
import { companyToday, CREWS_URL, useConstructionList, useConstructionSettings, type Crew, type PlanBy } from '@/hooks/useConstructionSetup';
import { isJob, projectPath, readJob } from '@/hooks/useJobs';
import { machinesNotNeeded, makeFirstSchedule, useScheduleWindow, type Conflict, type ScheduleJob, type ScheduleWindow } from '@/hooks/useSchedule';
import { DENIED_PATH } from '@/views/accounting/construction/ConstructionSetupPage';
import { button2Cls, linkCls, readSetupRefusal, useOneWrite } from '@/views/accounting/construction/parts';
import { EstimatesGate } from '@/views/accounting/estimates/EstimatesGate';
import { CrewsGrid, WideCards } from './Cards';
import { askDays, columnsOf, daysOffOf, isDay, mondayOf, noJobAtAll, plusDays, shownSpan, stepDays, touches, type Span, type View } from './days';
import type { Model } from './model';
import { PhoneList, TABS, type Tab } from './PhoneList';
import * as T from './texts';
import { ConflictLines, PlanQuestion, ToDoLines, type Pointed } from './TopLines';

export const SCHEDULE_PATH = '/construction/schedule';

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

type Said = { words: string; bad: boolean } | null;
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
  const [said, setSaid] = useState<Said>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [goal, setGoal] = useState<Pointed | null>(null);
  const [pointed, setPointed] = useState<string[]>([]);
  const alive = useRef(true);
  const opening = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  // ── The days shown ──
  const view: View = params.get('show') === '4' ? '4' : params.get('show') === 'all' ? 'all' : '1';
  const tab: Tab = TABS.find((t) => t.tab === params.get('card'))?.tab ?? 'crews';
  const [serverDay, setServerDay] = useState<string | null>(null);
  const thisWeek = mondayOf(serverDay ?? companyToday(settings));
  const asked = params.get('from');
  const from = isDay(asked) ? mondayOf(asked) : thisWeek;
  const { data, state, reread, place } = useScheduleWindow(from, askDays(view));
  useEffect(() => {
    if (data) setServerDay(data.today);
  }, [data]);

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
  const go = (monday: string) => {
    setPointed([]);
    change({ from: monday === thisWeek ? null : monday });
  };

  // ── What is drawn ──
  const nameless = !!data?.crews.some((c) => c.name === '');
  const crews = useConstructionList<Crew>(CREWS_URL, nameless);
  const crewLabel = useCallback(
    (id: string) => data?.crews.find((c) => c.id === id)?.name || crews.items.find((c) => c.id === id)?.display_name || T.S_NAMELESS,
    [data, crews.items],
  );
  const span: Span = shownSpan(view, from, data);
  const held: ScheduleWindow | null = data && state !== 'failed' && data.from <= span.from && data.to >= span.to ? data : null;

  // ── The presses ──
  const openJob = async (jobId: string, dates = false) => {
    if (opening.current) return;
    opening.current = true;
    setSaid({ words: T.S_OPENING, bad: false });
    let res: Res;
    try {
      res = (await readJob(jobId)) as Res;
    } catch (err) {
      res = (err as { response?: Res }).response;
    }
    opening.current = false;
    if (!alive.current) return;
    if (res?.status === 200 && isJob(res.data)) navigate(`${projectPath(res.data.project_id)}${dates ? '?row=crew' : ''}`);
    else setSaid(res === null ? null : { words: T.S_OPEN_FAILED, bad: true });
  };

  const refused = (res: Res, fallback: string) => {
    setSaid({ words: res ? readSetupRefusal(res, fallback).banner ?? fallback : T.S_NO_ANSWER, bad: true });
    reread();
  };
  const makeFirst = async () => {
    setSaid(null);
    const res = await write.run(() => makeFirstSchedule() as Promise<Res>);
    if (res === 'busy' || !alive.current) return;
    if (res?.status === 200) {
      setSaid({ words: T.madeWords(res.data.made, res.data.more === true), bad: false });
      reread();
    } else refused(res, T.S_FIRST_FAILED);
  };
  const putAway = async (job: ScheduleJob) => {
    setSaid(null);
    const res = await write.run(() => machinesNotNeeded(job.id) as Promise<Res>);
    if (res === 'busy' || !alive.current) return;
    if (res?.status === 200) {
      place(job.id, res.data.machines_to_place ?? []);
      setSaid({ words: T.putAwayWords(job), bad: false });
    } else refused(res, T.S_NOT_NEEDED_FAILED);
  };
  const answerPlan = async (plan_by: PlanBy) => {
    setPlanError(null);
    const res = (await write.run(() => save({ plan_by }) as Promise<Res>)) as Res | 'busy';
    if (res === 'busy' || !alive.current) return;
    if (res?.status === 200) reread();
    else {
      const refusal = readSetupRefusal(res, T.S_PLAN_FAILED, ['plan_by']);
      setPlanError(refusal.fields.plan_by ?? refusal.banner ?? T.S_PLAN_FAILED);
    }
  };

  // A chip: the window goes to its week, then the bars it names are outlined
  // and the first one takes the focus.
  const goTo = (to: Pointed) => {
    const monday = mondayOf(to.first_day);
    setPointed([]);
    setGoal(to);
    change({ from: touches(to.first_day, to.first_day, span) ? undefined : monday === thisWeek ? null : monday, card: cardOf(to.kind) });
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

  const [toDates, setToDates] = useState(false);
  useEffect(() => {
    if (!toDates) return;
    const heading = document.getElementById('schedule-needs-date');
    if (!heading) return;
    setToDates(false);
    heading.focus({ preventScroll: true });
    heading.scrollIntoView?.({ block: 'start' });
  }, [toDates, tab]);

  const model = useMemo<Omit<Model, 'openJob' | 'putAway' | 'busy'> | null>(() => {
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
      conflicts: held.conflicts.filter((c) => touches(c.first_day, c.last_day, shown)),
      pointed,
    };
  }, [held, view, span.from, span.to, crewLabel, pointed]);

  if (state === 'gone') return <Navigate to={DENIED_PATH} replace />;
  const m: Model | null = model && { ...model, openJob: (id, dates) => void openJob(id, dates), putAway: (job) => void putAway(job), busy: write.busy };
  const now = held?.today ?? serverDay ?? companyToday(settings);
  // One sheet a week; "All" is one sheet of weeks.
  const sheets: Model[] = !m || !printing ? [] : view === 'all' ? [m] : Array.from({ length: stepDays(view) / 7 }, (_, i) => {
    const week = { from: plusDays(span.from, i * 7), to: plusDays(span.from, i * 7 + 6) };
    return { ...m, view: '1' as View, span: week, columns: columnsOf(m.data, week, false), conflicts: m.data.conflicts.filter((c) => touches(c.first_day, c.last_day, week)) };
  });

  const step = `${button2Cls} px-3 text-xl leading-none`;
  return (
    <div className="reports-print mx-auto max-w-[90rem] px-4 py-6 sm:px-6">
      <style>{PAPER}</style>
      <div className="no-print">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <h1 className="text-[26px] font-semibold tracking-[-0.025em] text-gray-900">{T.S_TITLE}</h1>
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
            {from !== thisWeek && (
              <button type="button" className={button2Cls} onClick={() => go(thisWeek)}>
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
            {wide && (
              <button type="button" className={button2Cls} aria-disabled={!m} onClick={() => m && window.print()}>
                {T.S_PRINT}
              </button>
            )}
          </div>
        </div>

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
            <ConflictLines data={m.data} crewLabel={crewLabel} onGo={goTo} />
            <ToDoLines
              data={m.data}
              busy={write.busy}
              onFirst={() => void makeFirst()}
              onAsked={() => {
                change({ card: 'jobs' });
                setToDates(true);
              }}
            />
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
        {said && (
          <div
            role={said.bad ? 'alert' : 'status'}
            className={`fixed inset-x-4 bottom-4 z-40 mx-auto flex max-w-xl items-center justify-between gap-3 rounded-xl px-4 py-3 text-base font-medium shadow-lg ${said.bad ? 'bg-red-700 text-white' : 'bg-gray-900 text-white'}`}
          >
            <span className="min-w-0 break-words">{said.words}</span>
            <button type="button" className="min-h-11 shrink-0 px-2 font-semibold underline" onClick={() => setSaid(null)}>
              {T.S_CLOSE}
            </button>
          </div>
        )}
      </div>
      {sheets.map((sheet, i) => (
        <section key={sheet.span.from} data-sheet={sheet.span.from} className={`hidden print:block ${i > 0 ? 'break-before-page' : ''}`}>
          <h1 className="mb-2 text-xl font-semibold">{T.sheetTitle(sheet.view, sheet.span, now)}</h1>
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

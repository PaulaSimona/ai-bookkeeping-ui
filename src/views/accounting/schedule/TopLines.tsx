// CON-8c — the lines above the cards, each only while it is true: how the
// company plans (asked once), what is in two places at once, what is missing,
// the jobs without a schedule, the jobs that need a date.
import { useState, type FC } from 'react';
import { button2Cls, buttonCls } from '@/views/accounting/construction/parts';
import type { Conflict, ScheduleWindow } from '@/hooks/useSchedule';
import type { PlanBy } from '@/hooks/useConstructionSetup';
import { conflictsAhead, isRed } from './days';
import * as T from './texts';

export type Pointed = Pick<Conflict, 'kind' | 'first_day' | 'last_day'> & Partial<Conflict>;

export const PlanQuestion: FC<{ busy: boolean; error: string | null; onAnswer: (answer: PlanBy) => void }> = ({ busy, error, onAnswer }) => (
  <section aria-labelledby="schedule-plan-title" className="mt-4 rounded-2xl border border-blue-200 bg-blue-50 p-4">
    <h2 id="schedule-plan-title" className="text-lg font-semibold text-gray-900">
      {T.S_PLAN_QUESTION}
    </h2>
    <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" className={buttonCls} aria-disabled={busy} onClick={() => !busy && onAnswer('day')}>
        {T.S_BY_DAY}
      </button>
      <button type="button" className={buttonCls} aria-disabled={busy} onClick={() => !busy && onAnswer('hour')}>
        {T.S_BY_HOUR}
      </button>
    </div>
    <p className="mt-2 text-sm text-gray-700">{T.S_PLAN_HINT}</p>
    {error && (
      <p role="alert" className="mt-2 text-sm font-medium text-red-700">
        {error}
      </p>
    )}
  </section>
);

// Four chips, then "Show 26 more": forty lines are read by nobody.
const FEW = 4;
const Chips: FC<{ title: string; red: boolean; items: { words: string; to: Pointed }[]; onGo: (to: Pointed) => void }> = ({ title, red, items, onGo }) => {
  const [all, setAll] = useState(false);
  const id = red ? 'schedule-red' : 'schedule-amber';
  return (
    <section aria-labelledby={id} className={`mt-4 rounded-2xl border-2 p-4 ${red ? 'border-red-600 bg-red-50' : 'border-amber-300 bg-amber-50'}`}>
      <h2 id={id} className={`text-lg font-semibold ${red ? 'text-red-800' : 'text-amber-900'}`}>
        {title}
      </h2>
      <ul className="mt-2 flex flex-wrap gap-2">
        {(all ? items : items.slice(0, FEW)).map(({ words, to }, i) => (
          <li key={i} className="max-w-full">
            <button
              type="button"
              onClick={() => onGo(to)}
              className={`min-h-11 max-w-full break-words rounded-lg border bg-white px-3 py-1.5 text-left text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${
                red ? 'border-red-300 text-red-900 hover:bg-red-100' : 'border-amber-300 text-amber-950 hover:bg-amber-100'
              }`}
            >
              {words}
            </button>
          </li>
        ))}
        {!all && items.length > FEW && (
          <li>
            <button type="button" className={button2Cls} onClick={() => setAll(true)}>
              {T.moreWords(items.length - FEW)}
            </button>
          </li>
        )}
      </ul>
    </section>
  );
};

export const ConflictLines: FC<{ data: ScheduleWindow; crewLabel: (id: string) => string; onGo: (to: Pointed) => void }> = ({ data, crewLabel, onGo }) => {
  const { named, all } = conflictsAhead(data);
  const items = named
    ? named.map((c) => ({ words: T.conflictWords(c, data, crewLabel), to: c as Pointed }))
    : all.map((c) => ({ words: T.anyConflictWords(c, data.today), to: c as Pointed }));
  const red = items.filter((i) => isRed(i.to.kind));
  const amber = items.filter((i) => !isRed(i.to.kind));
  return (
    <>
      {red.length > 0 && <Chips title={T.redTitle(red.length)} red items={red} onGo={onGo} />}
      {amber.length > 0 && <Chips title={T.S_AMBER_TITLE} red={false} items={amber} onGo={onGo} />}
    </>
  );
};

export const ToDoLines: FC<{ data: ScheduleWindow; busy: boolean; onFirst: () => void; onAsked: () => void }> = ({ data, busy, onFirst, onAsked }) => (
  <>
    {data.first.ready > 0 && (
      <section className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 bg-blue-50 p-4">
        <p className="text-base font-medium text-gray-900">{T.firstWords(data.first.ready)}</p>
        <button type="button" className={buttonCls} aria-disabled={busy} onClick={() => !busy && onFirst()}>
          {T.S_MAKE_FIRST}
        </button>
      </section>
    )}
    {data.asked.length > 0 && (
      <button
        type="button"
        onClick={onAsked}
        className="mt-4 flex min-h-12 w-full items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2 text-left text-base font-semibold text-amber-900 hover:bg-amber-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]"
      >
        {T.askedTitle(data.asked.length)}
        <span aria-hidden="true">›</span>
      </button>
    )}
  </>
);

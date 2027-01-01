// CON-8c, CON-8d — what stands above the cards: how the company plans (asked once),
// and one line of buttons for what needs the owner (AM-575 2): two places at
// once, what is missing, the jobs that need a date or have no schedule.
import { useId, useState, type FC, type ReactNode } from 'react';
import { button2Cls, buttonCls } from '@/views/accounting/construction/parts';
import type { AskedJob, Conflict, ConflictKind } from '@/hooks/useSchedule';
import type { PlanBy } from '@/hooks/useConstructionSetup';
import { AskedList } from './Cards';
import { conflictsAhead, isRed, pastFinish } from './days';
import { JobButton, askedOf, type Model } from './model';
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
interface Chip {
  words: string;
  to: Pointed;
}
const Chips: FC<{ red: boolean; items: Chip[]; onGo: (to: Pointed) => void }> = ({ red, items, onGo }) => {
  const [all, setAll] = useState(false);
  return (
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
  );
};

// AM-577 C 1, AM-581 6: an open job past its finish is never silent.
const PastList: FC<{ m: Model; jobs: AskedJob[] }> = ({ m, jobs }) => (
  <ul className="mt-1 divide-y divide-amber-200">
    {jobs.map((a) => (
      <li key={a.job_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <span className="min-w-0 text-sm text-gray-900">
          <span className="block break-words font-semibold">{T.jobTitle(a)}</span>
          {a.finish_date && <span className="block text-gray-700">{T.finishWas(a.finish_date, m.now)}</span>}
        </span>
        <span className="flex flex-wrap gap-2">
          {m.open && <JobButton words={T.S_NEW_FINISH} title={T.jobTitle(a)} onPress={() => m.open!.until(a.job_id, a.finish_date)} />}
          <JobButton words={T.S_OPEN_JOB} title={T.jobTitle(a)} onPress={() => m.openJob(a.job_id)} />
        </span>
      </li>
    ))}
  </ul>
);

type Colour = 'red' | 'amber' | 'blue';
const COLOUR: Record<Colour, { button: string; box: string }> = {
  red: { button: 'border-red-600 bg-red-50 text-red-800 hover:bg-red-100', box: 'border-red-600 bg-red-50' },
  amber: { button: 'border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100', box: 'border-amber-300 bg-amber-50' },
  blue: { button: 'border-blue-300 bg-blue-50 text-blue-900 hover:bg-blue-100', box: 'border-blue-200 bg-blue-50' },
};
interface Need {
  key: string;
  words: string;
  colour: Colour;
  // What stands under the words when the list is open: the days it looks at.
  days?: boolean;
  list: ReactNode;
}
const MISSING: ConflictKind[] = ['job_no_crew', 'crew_nobody', 'crew_no_foreman'];

// AM-575 2: one line of buttons, each only while there is something to say; a
// press opens its list under the line, a second press closes it.
export const NeedsLine: FC<{ m: Model; onGo: (to: Pointed) => void; onFirst: () => void }> = ({ m, onGo, onFirst }) => {
  const id = useId();
  const [open, setOpen] = useState<string | null>(null);
  const { data, crewLabel, busy } = m;
  const { named, all } = conflictsAhead(data);
  const items: Chip[] = named ? named.map((c) => ({ words: T.conflictWords(c, data, crewLabel), to: c })) : all.map((c) => ({ words: T.anyConflictWords(c, data.today), to: c }));
  const needs: Need[] = [];
  const past = pastFinish(data);
  if (past.length) needs.push({ key: 'past', words: T.pastTitle(past.length), colour: 'amber', list: <PastList m={m} jobs={past} /> });
  const red = items.filter((i) => isRed(i.to.kind));
  if (red.length) needs.push({ key: 'red', words: T.redTitle(red.length), colour: 'red', days: true, list: <Chips key="red" red items={red} onGo={onGo} /> });
  for (const kind of MISSING) {
    const mine = items.filter((i) => i.to.kind === kind);
    if (!mine.length) continue;
    const count = named ? new Set(mine.map((i) => i.to.job_id ?? i.to.crew_id)).size : mine.length === 1 ? 1 : null;
    needs.push({ key: kind, words: T.missingTitle(kind, count), colour: 'amber', days: true, list: <Chips key={kind} red={false} items={mine} onGo={onGo} /> });
  }
  const asked = askedOf(m);
  if (asked.length) needs.push({ key: 'asked', words: T.askedTitle(asked.length), colour: 'amber', list: <AskedList m={m} jobs={asked} /> });
  if (data.first.ready)
    needs.push({
      key: 'first',
      words: T.withoutTitle(data.first.ready),
      colour: 'blue',
      list: (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-base font-medium text-gray-900">{T.firstWords(data.first.ready)}</p>
          <button type="button" className={buttonCls} aria-disabled={busy} onClick={() => !busy && onFirst()}>
            {T.S_MAKE_FIRST}
          </button>
        </div>
      ),
    });
  if (!needs.length) return null;
  const shown = needs.find((n) => n.key === open);
  return (
    <div className="mt-4">
      <div role="group" aria-label={T.S_NEEDS_YOU} className="flex flex-wrap gap-2">
        {needs.map((n) => (
          <button
            key={n.key}
            id={`${id}-${n.key}`}
            type="button"
            aria-expanded={shown === n}
            aria-controls={shown === n ? `${id}-list` : undefined}
            onClick={() => setOpen(shown === n ? null : n.key)}
            className={`flex min-h-11 items-center gap-2 rounded-xl border-2 px-3 py-1 text-left text-base font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${COLOUR[n.colour].button}`}
          >
            {n.words}
            <svg aria-hidden="true" viewBox="0 0 12 12" className={`h-3 w-3 shrink-0 ${shown === n ? 'rotate-180' : ''}`}>
              <path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        ))}
      </div>
      {shown && (
        <section id={`${id}-list`} aria-labelledby={`${id}-${shown.key}${shown.days ? ` ${id}-days` : ''}`} className={`mt-2 rounded-2xl border p-3 ${COLOUR[shown.colour].box}`}>
          {shown.days && (
            <p id={`${id}-days`} className="text-sm text-gray-700">
              {T.S_NEXT_WEEKS}
            </p>
          )}
          {shown.list}
        </section>
      )}
    </div>
  );
};

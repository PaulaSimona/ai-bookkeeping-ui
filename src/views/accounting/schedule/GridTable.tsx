// CON-8c — the grid of the page "Schedule": a real table (AM-573 6), one row
// a crew, a machine or a job, one column a day (a week in "All"). A bar is a
// button with its whole sentence for a screen reader; on paper it is plain
// text. The sentence also shows beside a bar under the pointer or the focus,
// because a narrow bar has room for a few letters only. No aria-label and no
// title here: they would carry a crew's or a job's name into Sentry (R-4).
import type { FC, ReactNode } from 'react';
import type { Column } from './days';
import { INK, type Tint } from './tints';
import { S_OFF, S_TODAY, dayHead, dayHeadParts, dayOf, monthHead, numberHead, weekOf } from './texts';

export interface Cell {
  at: number;
  wide: number;
  node: ReactNode;
}
export interface GridRow {
  id: string;
  head: ReactNode;
  lanes: Cell[][];
  // What is said under the bars, over the whole width.
  notes?: ReactNode;
}

export type Tone = 'plain' | 'red';
const TONE: Record<Tone, string> = {
  // The colours of its job (tints.ts).
  plain: 'border',
  red: 'border-2 border-red-600 bg-red-50 text-red-900',
};

export const BarBox: FC<{
  id: string;
  tone: Tone;
  tint: Tint;
  sentence: string;
  before: boolean;
  after: boolean;
  pointed?: boolean;
  // One narrow column: no room for a margin beside the words.
  tight?: boolean;
  onOpen?: () => void;
  children: ReactNode;
}> = ({ id, tone, tint, sentence, before, after, pointed = false, tight = false, onOpen, children }) => {
  const cls = `flex min-h-10 w-full min-w-0 items-center gap-1 rounded-md ${tight ? 'px-0.5' : 'px-1.5'} py-1 text-left leading-tight [print-color-adjust:exact] ${TONE[tone]}`;
  const inside = (
    <span aria-hidden={onOpen ? true : undefined} className="flex w-full min-w-0 items-center gap-1">
      {before && <span className="shrink-0">‹</span>}
      <span className="min-w-0 flex-1">{children}</span>
      {after && <span className="shrink-0">›</span>}
    </span>
  );
  const style = tone === 'red' ? undefined : { backgroundColor: tint.ground, borderColor: tint.edge, color: INK };
  if (!onOpen)
    return (
      <div className={cls} style={style} data-tone={tone}>
        {inside}
      </div>
    );
  return (
    <button
      type="button"
      data-bar={id}
      data-tone={tone}
      onClick={onOpen}
      style={style}
      className={`group relative cursor-pointer hover:brightness-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${cls} ${pointed ? 'ring-4 ring-red-300' : ''}`}
    >
      {inside}
      <span className="sr-only group-hover:not-sr-only group-hover:pointer-events-none group-hover:absolute group-hover:left-0 group-hover:top-full group-hover:z-30 group-hover:mt-1 group-hover:w-max group-hover:max-w-72 group-hover:rounded-lg group-hover:bg-gray-900 group-hover:px-3 group-hover:py-2 group-hover:text-sm group-hover:text-white group-focus-visible:not-sr-only group-focus-visible:pointer-events-none group-focus-visible:absolute group-focus-visible:left-0 group-focus-visible:top-full group-focus-visible:z-30 group-focus-visible:mt-1 group-focus-visible:w-max group-focus-visible:max-w-72 group-focus-visible:rounded-lg group-focus-visible:bg-gray-900 group-focus-visible:px-3 group-focus-visible:py-2 group-focus-visible:text-sm group-focus-visible:text-white">
        {sentence}
      </span>
    </button>
  );
};

const HEAD = 'border-b border-gray-200 bg-white px-1 py-1.5 text-center align-top text-xs font-semibold text-gray-700 xl:sticky xl:z-20';
const line = (c: Column) => (c.starts ? 'border-l-2 border-l-gray-300' : 'border-l border-l-gray-100');
const ground = (c: Column) => (c.off !== null ? 'bg-gray-200' : c.today ? 'bg-blue-50' : '');

// With more weeks than this a column has no room for "Jan 11" (R-2).
const DATED_WEEKS = 18;

export const GridTable: FC<{ caption: string; corner: string; columns: Column[]; now: string; rows: GridRow[]; paper?: boolean }> = ({
  caption,
  corner,
  columns: given,
  now,
  rows,
  paper = false,
}) => {
  // A sheet hangs on the wall for days: no "Today" on paper.
  // Many weeks: the month once above its weeks, the stronger line where it begins.
  const byMonth = !!given[0]?.week && given.length > DATED_WEEKS;
  const columns = given.map((c, i) => ({
    ...c,
    today: c.today && !paper,
    starts: byMonth ? i === 0 || monthHead(c.first) !== monthHead(given[i - 1].first) : c.starts,
  }));
  const groups = columns.filter((c) => c.starts);
  // Two lines of heads only where several weeks of days, or many weeks, stand
  // side by side.
  const grouped = byMonth || (!columns[0]?.week && groups.length > 1);
  const wide = columns.length > 8;
  const cornerCell = (
    <th scope="col" rowSpan={grouped ? 2 : 1} className={`${HEAD} left-0 top-0 text-left xl:z-20 ${wide ? 'sticky z-20' : ''}`}>
      <span className="sr-only">{corner}</span>
    </th>
  );
  const dayCells = columns.map((c) => (
    <th key={c.first} scope="col" aria-current={c.today ? 'date' : undefined} className={`${HEAD} ${grouped ? 'xl:top-8' : 'xl:top-0'} ${line(c)} ${c.off !== null ? 'bg-gray-200!' : c.today ? 'bg-blue-100!' : ''} [print-color-adjust:exact]`}>
      {grouped ? (
        (byMonth ? [numberHead(c.first)] : dayHeadParts(c.first)).map((part) => (
          <span key={part} className="block">
            {part}{' '}
          </span>
        ))
      ) : (
        <span className="block whitespace-nowrap">{c.week ? dayOf(c.first, now).split(',')[0] : dayHead(c.first)}</span>
      )}
      {c.today && <span className={`block ${grouped ? '-mx-1 text-[10px] tracking-tight' : 'text-[11px]'} font-bold text-blue-800`}>{S_TODAY}</span>}
      {c.off !== null && (
        <span className="block break-words text-[11px] font-normal text-gray-700">
          {grouped ? S_OFF : c.off}
          {grouped && <span className="sr-only">: {c.off}</span>}
        </span>
      )}
    </th>
  ));
  return (
    // `relative`: what is hidden for the eye stays inside the box that scrolls (R-5).
    <div className={paper ? '' : 'relative max-xl:overflow-x-auto'}>
      <table className={`w-full table-fixed border-separate border-spacing-0 ${wide && !paper ? 'min-w-[60rem]' : ''}`}>
        {!paper && <caption className="sr-only">{caption}</caption>}
        <colgroup>
          <col style={{ width: paper || wide ? '9.5rem' : '12rem' }} />
          {columns.map((c) => (
            <col key={c.first} />
          ))}
        </colgroup>
        <thead>
          {paper && (
            // In the head of the table, so each sheet of it says its week (R-8).
            <tr>
              <td colSpan={columns.length + 1} className="pb-2">
                <h1 className="text-xl font-semibold">{caption}</h1>
              </td>
            </tr>
          )}
          {grouped ? (
            <>
              <tr>
                {cornerCell}
                {groups.map((w, i) => {
                  const end = groups[i + 1]?.first;
                  const span = columns.filter((c) => c.first >= w.first && (!end || c.first < end)).length;
                  return (
                    <th key={w.first} scope="colgroup" colSpan={span} className={`${HEAD} h-8 border-b-0 border-l-2 border-l-gray-300 xl:top-0`}>
                      {byMonth ? monthHead(w.first) : weekOf(w.first, now)}
                    </th>
                  );
                })}
              </tr>
              <tr>{dayCells}</tr>
            </>
          ) : (
            <tr>
              {cornerCell}
              {dayCells}
            </tr>
          )}
        </thead>
        {rows.map((row) => {
          const lanes = row.lanes.length ? row.lanes : [[]];
          return (
            <tbody key={row.id} className="break-inside-avoid">
              {lanes.map((cells, laneNo) => (
                <tr key={laneNo}>
                  {laneNo === 0 && (
                    <th
                      scope="row"
                      rowSpan={lanes.length + (row.notes ? 1 : 0)}
                      className={`border-t border-gray-200 bg-white px-3 py-2 text-left align-top text-sm font-normal ${wide ? 'sticky left-0 z-10' : ''}`}
                    >
                      {row.head}
                    </th>
                  )}
                  {columns.map((c, i) => {
                    const cell = cells.find((x) => i >= x.at && i < x.at + x.wide);
                    if (cell && cell.at !== i) return null;
                    const top = laneNo === 0 ? 'border-t border-t-gray-200' : '';
                    return cell ? (
                      <td key={c.first} colSpan={cell.wide} className={`${top} ${line(c)} h-12 px-0.5 py-1 align-top`}>
                        {cell.node}
                      </td>
                    ) : (
                      <td key={c.first} className={`${top} ${line(c)} ${ground(c)} h-12 [print-color-adjust:exact]`} />
                    );
                  })}
                </tr>
              ))}
              {row.notes && (
                <tr>
                  <td colSpan={columns.length} className="border-l-2 border-l-gray-300 px-2 pb-2 align-top">
                    {row.notes}
                  </td>
                </tr>
              )}
            </tbody>
          );
        })}
      </table>
    </div>
  );
};

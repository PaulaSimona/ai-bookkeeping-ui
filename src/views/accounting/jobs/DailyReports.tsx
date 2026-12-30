// CON-6O — "Daily reports" on the project's page, below the job, for the owner
// while construction is on (AM-542 D 1, 2, 3, 6). Its own section, so the
// job's part keeps its own table and lists.
//
// Commit 1: "Sent 12 · No work 1 · Missing 3"; the days newest first, 14 at
// once and "Show more" (the server answers 60 days a page; the next page is
// read when the 14 more need it): the day in words; Sent · No work · Missing;
// a weekend without a report only the day, quiet; per report the crew, "by
// Dave Miller, 5:30 pm" or "filled in by your office", "Corrected", "More than
// the job has", and Open (the report below its day; Close gives the focus back
// to Open).
// Commit 2: "Fill in" on a missing day and "Correct" on any report, for an open
// job; what was saved opens below its day with "Saved.", the days and the job
// are read again. A closed job: everything to read, nothing to fill in.
//
// An answer after another business was chosen does nothing (useOrgNow).
//
// CON-7U (AM-550 C): the job's page reads the days (useDailyDays) and hands
// them in, so "Needs you today" and this row read them once; its "Fill in"
// (`ask`) opens the form of that day here. Nothing else changes inside.
import { useEffect, useId, useRef, useState, type FC } from 'react';
import { DAYS_AT_ONCE, useJobDays, useReport, type Day, type DayReport, type Report } from '@/hooks/useDailyReports';
import type { Job } from '@/hooks/useJobs';
import { button2Cls } from '@/views/accounting/construction/parts';
import { ReportForm } from './ReportForm';
import { ReportView } from './ReportView';
import * as R from './reportTexts';
import * as T from './texts';

export const DAILY_REPORTS_ID = 'daily-reports';
const focusLater = (el: () => HTMLElement | null | undefined) => window.setTimeout(() => el()?.focus(), 0);

// What stands below a day. `from`: the report whose button opened it (an
// older version may be shown in its place).
type Opened =
  | { kind: 'report'; from: string; reportId: string; day: string; handed: Report | null; said: string | null }
  | { kind: 'fill'; from: string; day: string }
  | { kind: 'correct'; from: string; reportId: string; day: string }
  | null;

const stateCls: Record<string, string> = {
  sent: 'bg-green-50 text-green-800',
  no_work: 'bg-gray-100 text-gray-800',
  missing: 'bg-amber-50 text-amber-900',
};

// A button named by its own words, the day and the report's line.
const RowButton: FC<{ words: string; labelledBy: string; expanded: boolean; onPress: (b: HTMLButtonElement) => void }> = ({ words, labelledBy, expanded, onPress }) => {
  const id = useId();
  return (
    <button id={id} type="button" className={button2Cls} aria-labelledby={`${id} ${labelledBy}`} aria-expanded={expanded} onClick={(e) => onPress(e.currentTarget)}>
      {words}
    </button>
  );
};

const ReportLine: FC<{ r: DayReport; dayId: string; opened: Opened; canWrite: boolean; onOpen: (o: Opened, b: HTMLButtonElement) => void; day: string }> = ({
  r,
  dayId,
  opened,
  canWrite,
  onOpen,
  day,
}) => {
  const lineId = useId();
  const mine = opened && opened.from === r.id ? opened : null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
      <span id={lineId} className="min-w-0 break-words text-sm text-gray-800">
        {/* AM-556 A 4: "Misc Crew · 4 people · 33 h · by Dave Miller, 12:04 pm" (the server's people_count and people_hours). */}
        {[r.crew.label, r.people_count ? R.dayPeople(r.people_count, r.people_hours ?? '0') : null, R.byWords(r)].filter(Boolean).join(' · ')}
      </span>
      {r.corrected && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-800">{R.T_CORRECTED}</span>}
      {r.more_than_job && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">{R.T_MORE_THAN_JOB}</span>}
      {/* CON-7U walk: "Open" and "Correct" stay together on a phone. */}
      <span className="flex shrink-0 items-center gap-3">
        <RowButton
          words={R.T_OPEN}
          labelledBy={`${dayId} ${lineId}`}
          expanded={mine?.kind === 'report'}
          onPress={(b) => onOpen({ kind: 'report', from: r.id, reportId: r.id, day, handed: null, said: null }, b)}
        />
        {canWrite && (
          <RowButton words={R.T_CORRECT} labelledBy={`${dayId} ${lineId}`} expanded={mine?.kind === 'correct'} onPress={(b) => onOpen({ kind: 'correct', from: r.id, reportId: r.id, day }, b)} />
        )}
      </span>
    </div>
  );
};

// Correct: the report that counts is read, then the form opens with its numbers.
const CorrectLoader: FC<{ job: Job; reportId: string; day: string; weekday: string; onStored: (r: Report) => void; onCancel: () => void }> = ({
  job,
  reportId,
  day,
  weekday,
  onStored,
  onCancel,
}) => {
  const { value, retry } = useReport(reportId, null);
  if (value.kind === 'loading') return <p className="mt-3 text-sm text-gray-500">{R.T_REPORT_LOADING}</p>;
  if (value.kind === 'failed') {
    return (
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <p role="alert" className="text-sm text-red-700">
          {R.T_REPORT_FAILED}
        </p>
        <button type="button" className={button2Cls} onClick={retry}>
          {T.T_TRY_AGAIN}
        </button>
        <button type="button" className={button2Cls} onClick={onCancel}>
          {R.T_CANCEL}
        </button>
      </div>
    );
  }
  return <ReportForm job={job} day={day} weekday={weekday} base={value.report} onStored={onStored} onCancel={onCancel} />;
};

const DayRow: FC<{
  job: Job;
  d: Day;
  today: string | null;
  canWrite: boolean;
  opened: Opened;
  onOpen: (o: Opened, b: HTMLButtonElement) => void;
  onClose: () => void;
  onSwitch: (id: string) => void;
  onStored: (r: Report, day: string) => void;
}> = ({ job, d, today, canWrite, opened, onOpen, onClose, onSwitch, onStored }) => {
  const dayId = useId();
  const here = opened && opened.day === d.day ? opened : null;
  // AM-546 3: today without a report is not missing yet: quiet, and Fill in stays.
  const notYet = d.state === 'missing' && d.day === today;
  return (
    <li className="border-b border-gray-100 py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span id={dayId} className={`text-sm ${d.state && !notYet ? 'font-medium text-gray-900' : 'text-gray-500'}`}>
          {R.dayWords(d.weekday, d.day)}
        </span>
        {notYet ? (
          <span className="text-xs text-gray-500">{R.T_NOT_YET}</span>
        ) : (
          d.state && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${stateCls[d.state]}`}>{R.STATE_WORDS[d.state]}</span>
        )}
        {canWrite && d.state === 'missing' && (
          <RowButton words={R.T_FILL_IN} labelledBy={dayId} expanded={here?.kind === 'fill'} onPress={(b) => onOpen({ kind: 'fill', from: d.day, day: d.day }, b)} />
        )}
      </div>
      {d.reports.map((r) => (
        <ReportLine key={r.id} r={r} dayId={dayId} opened={here} canWrite={canWrite} onOpen={onOpen} day={d.day} />
      ))}
      {here?.kind === 'report' && (
        <>
          {here.said && (
            <p tabIndex={-1} role="status" className="mt-3 text-sm font-medium text-green-800 focus:outline-none">
              {here.said}
            </p>
          )}
          <ReportView job={job} reportId={here.reportId} weekday={d.weekday} handed={here.handed} takeFocus={!here.said} onOpen={onSwitch} onClose={onClose} />
        </>
      )}
      {here?.kind === 'fill' && <ReportForm job={job} day={d.day} weekday={d.weekday} base={null} onStored={(r) => onStored(r, d.day)} onCancel={onClose} />}
      {here?.kind === 'correct' && <CorrectLoader job={job} reportId={here.reportId} day={d.day} weekday={d.weekday} onStored={(r) => onStored(r, d.day)} onCancel={onClose} />}
    </li>
  );
};

// The job's days, read once for the whole page; `reread` after a store.
export const useDailyDays = (jobId: string, on: boolean) => {
  const [revision, setRevision] = useState(0);
  const days = useJobDays(jobId, revision, on);
  return { ...days, reread: () => setRevision((n) => n + 1) };
};
export type DailyDays = ReturnType<typeof useDailyDays>;
// "Fill in" pressed elsewhere on the page: that day's form opens here (`n` counts the presses).
export type Ask = { day: string; n: number } | null;

export const DailyReports: FC<{ job: Job; days: DailyDays; ask?: Ask; onJobChanged?: () => void }> = ({ job, days: read, ask = null, onJobChanged }) => {
  const { value, loadNext, retry } = read;
  const [shown, setShown] = useState(DAYS_AT_ONCE);
  const [opened, setOpened] = useState<Opened>(null);
  const opener = useRef<HTMLButtonElement | null>(null);
  const canWrite = job.status === 'open';

  const days = value.kind === 'days' ? value.pages.flatMap((p) => p.days) : [];
  const last = value.kind === 'days' ? value.pages[value.pages.length - 1] : null;
  const counts = last?.reports ?? job.reports ?? null;
  const moreOnServer = !!last && last.page < last.pages;
  const visible = days.slice(0, shown);

  const showMore = () => {
    const next = shown + DAYS_AT_ONCE;
    setShown(next);
    if (next > days.length && moreOnServer) void loadNext();
  };
  const close = () => {
    setOpened(null);
    focusLater(() => opener.current);
  };
  const stored = (r: Report, day: string) => {
    setOpened({ kind: 'report', from: r.id, reportId: r.id, day, handed: r, said: R.T_SAVED });
    read.reread();
    onJobChanged?.();
    // The focus goes to the word that says what happened.
    focusLater(() => document.getElementById(DAILY_REPORTS_ID)?.querySelector<HTMLElement>('[role="status"]'));
  };

  // CON-7U: the form of the asked day opens (shown, if it was further down).
  const askN = ask?.n ?? 0;
  useEffect(() => {
    if (!ask || !canWrite) return;
    const at = days.findIndex((d) => d.day === ask.day);
    if (at >= shown) setShown(Math.ceil((at + 1) / DAYS_AT_ONCE) * DAYS_AT_ONCE);
    opener.current = null;
    setOpened({ kind: 'fill', from: ask.day, day: ask.day });
    // Only a new press opens it again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askN]);

  return (
    <section id={DAILY_REPORTS_ID} aria-labelledby={`${DAILY_REPORTS_ID}-title`} className="mt-4">
      {/* AM-555 B 9: no card inside the row's card. */}
      <div className="px-3 sm:px-1">
        {/* CON-7U: the row's head already says "Daily reports"; the heading is for screen readers only. */}
        <h3 id={`${DAILY_REPORTS_ID}-title`} tabIndex={-1} className="sr-only">
          {R.T_DAILY_REPORTS}
        </h3>
        {counts && <p className="mt-1 text-sm text-gray-800">{R.countsLine(counts)}</p>}
        {value.kind === 'loading' && <p className="mt-3 text-sm text-gray-500">{R.T_DAYS_LOADING}</p>}
        {value.kind === 'failed' && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <p role="alert" className="text-sm text-red-700">
              {R.T_DAYS_FAILED}
            </p>
            <button type="button" className={button2Cls} onClick={retry}>
              {T.T_TRY_AGAIN}
            </button>
          </div>
        )}
        {value.kind === 'days' && days.length === 0 && <p className="mt-3 text-sm text-gray-700">{R.T_NO_DAYS}</p>}
        {visible.length > 0 && (
          <ul className="mt-3" aria-labelledby={`${DAILY_REPORTS_ID}-title`}>
            {visible.map((d) => (
              <DayRow
                key={d.day}
                job={job}
                d={d}
                today={last?.today ?? null}
                canWrite={canWrite}
                opened={opened}
                onOpen={(o, button) => {
                  opener.current = button;
                  setOpened(o);
                }}
                onClose={close}
                onSwitch={(id) => opened?.kind === 'report' && setOpened({ ...opened, reportId: id, handed: null, said: null })}
                onStored={stored}
              />
            ))}
          </ul>
        )}
        {value.kind === 'days' && (shown < days.length || moreOnServer) && (
          <button type="button" className={`${button2Cls} mt-3`} aria-disabled={value.more === 'loading'} onClick={() => value.more !== 'loading' && showMore()}>
            {value.more === 'loading' ? R.T_DAYS_LOADING : R.T_SHOW_MORE}
          </button>
        )}
        {value.kind === 'days' && value.more === 'failed' && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {R.T_DAYS_FAILED}
          </p>
        )}
      </div>
    </section>
  );
};

// CON-6O commit 1 — "Daily reports" on the project's page, below the job, for
// the owner while construction is on (AM-542 D 1, 2, 6). Its own section, so
// the job's part keeps its own table and lists.
//
// "Sent 12 · No work 1 · Missing 3"; the days newest first, 14 at once and
// "Show more" (the server answers 60 days a page; the next page is read when
// the 14 more need it): the day in words; Sent · No work · Missing; a weekend
// without a report only the day, quiet; per report the crew, "by Dave Miller,
// 5:30 pm" or "filled in by your office", "Corrected", "More than the job
// has", and Open (the report below its day; Close gives the focus back to
// Open). A closed job: everything to read, nothing to fill in.
//
// An answer after another business was chosen does nothing (useOrgNow).
import { useId, useRef, useState, type FC } from 'react';
import { Card } from '@/components/t2/Card';
import { DAYS_AT_ONCE, useJobDays, type Day, type DayReport, type Report } from '@/hooks/useDailyReports';
import type { Job } from '@/hooks/useJobs';
import { button2Cls } from '@/views/accounting/construction/parts';
import { ReportView } from './ReportView';
import * as R from './reportTexts';
import * as T from './texts';

export const DAILY_REPORTS_ID = 'daily-reports';
const focusLater = (el: () => HTMLElement | null | undefined) => window.setTimeout(() => el()?.focus(), 0);

// `from`: the report whose Open opened it (an older version may be shown in its place).
type Opened = { from: string; reportId: string; day: string; weekday: string; handed: Report | null } | null;

const stateCls: Record<string, string> = {
  sent: 'bg-green-50 text-green-800',
  no_work: 'bg-gray-100 text-gray-800',
  missing: 'bg-amber-50 text-amber-900',
};

const ReportLine: FC<{ r: DayReport; dayId: string; isOpen: boolean; onOpen: (button: HTMLButtonElement) => void }> = ({ r, dayId, isOpen, onOpen }) => {
  const lineId = useId();
  const buttonId = useId();
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
      <span id={lineId} className="min-w-0 break-words text-sm text-gray-800">
        {[r.crew.label, R.byWords(r)].filter(Boolean).join(' · ')}
      </span>
      {r.corrected && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-800">{R.T_CORRECTED}</span>}
      {r.more_than_job && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900">{R.T_MORE_THAN_JOB}</span>}
      <button
        id={buttonId}
        type="button"
        className={button2Cls}
        aria-labelledby={`${buttonId} ${dayId} ${lineId}`}
        aria-expanded={isOpen}
        onClick={(e) => onOpen(e.currentTarget)}
      >
        {R.T_OPEN}
      </button>
    </div>
  );
};

const DayRow: FC<{ job: Job; d: Day; opened: Opened; onOpen: (o: Opened, button: HTMLButtonElement) => void; onClose: () => void; onSwitch: (id: string) => void }> = ({
  job,
  d,
  opened,
  onOpen,
  onClose,
  onSwitch,
}) => {
  const dayId = useId();
  const here = opened && opened.day === d.day ? opened : null;
  return (
    <li className="border-b border-gray-100 py-3 last:border-b-0">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span id={dayId} className={`text-sm ${d.state ? 'font-medium text-gray-900' : 'text-gray-500'}`}>
          {R.dayWords(d.weekday, d.day)}
        </span>
        {d.state && <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${stateCls[d.state]}`}>{R.STATE_WORDS[d.state]}</span>}
      </div>
      {d.reports.map((r) => (
        <ReportLine key={r.id} r={r} dayId={dayId} isOpen={here?.from === r.id} onOpen={(button) => onOpen({ from: r.id, reportId: r.id, day: d.day, weekday: d.weekday, handed: null }, button)} />
      ))}
      {here && <ReportView job={job} reportId={here.reportId} weekday={d.weekday} handed={here.handed} onOpen={onSwitch} onClose={onClose} />}
    </li>
  );
};

export const DailyReports: FC<{ job: Job }> = ({ job }) => {
  const [revision] = useState(0);
  const { value, loadNext, retry } = useJobDays(job.id, revision);
  const [shown, setShown] = useState(DAYS_AT_ONCE);
  const [opened, setOpened] = useState<Opened>(null);
  const opener = useRef<HTMLButtonElement | null>(null);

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

  return (
    <section id={DAILY_REPORTS_ID} aria-labelledby={`${DAILY_REPORTS_ID}-title`} className="mt-4">
      <Card padding>
        <h3 id={`${DAILY_REPORTS_ID}-title`} tabIndex={-1} className="text-base font-semibold text-gray-900 focus:outline-none">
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
                opened={opened}
                onOpen={(o, button) => {
                  opener.current = button;
                  setOpened(o);
                }}
                onClose={close}
                onSwitch={(id) => opened && setOpened({ ...opened, reportId: id, handed: null })}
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
      </Card>
    </section>
  );
};

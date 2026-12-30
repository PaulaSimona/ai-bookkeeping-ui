// A project's own page (J1c-3a, R-J1C-6) — /accounting/projects/<id>, opened
// from the Projects page and the summary. The project's name, number,
// reference, customer, job type, status and dates; "Edit" as on the Projects
// page (owner and accountant, never an archived project); then its report:
//
//   * from and to — by default from the tracking date to today (the "to" is
//     left to the server, which reads today in the business's own time zone);
//   * revenue, direct cost by category with its total, gross margin;
//   * "Held for this job (not yet cost)" as its own block, as at its date;
//   * "Changed after the period was closed" when its count is above zero;
//   * every disclosure the server sends, word for word.
//
// Money is the server's string (formatMoney): never added up, a minus kept as
// a minus, no percentage. Off means invisible (R-J1C-4): while Projects is
// off the page says so and reads nothing. The page belongs to the business it
// was opened for: after a switch it shows and sends nothing of that project.
// Prints with the reports' print styles (.reports-print, .no-print).
// Client lane only.
//
// CON-4U commit 1 (AM-481, AM-519): right after the client's acceptance the
// page says "Job 27-001 is open.", the server's note about an expired price
// and the e-mail's answer (the acceptance's answer, handed over in memory for
// this business and this project, taken once).
// CON-4U commit 2: for the owner of a business with construction on (the
// shared settings read of CON-3U), the job's part above the report (found by
// the project's reference; the report waits for nothing of it) and, at the
// end, "Undo the acceptance"; the Edit of a project held by a job keeps its
// reference and customer as the job set them. Everybody else: no call more.
// CON-7U (AM-550 C): once the job is found, the page is the job's page: the
// project's heading, details and Edit ("Edit the project") stand at the end of
// the row "Work, prices and papers", the report in the row "Costs in the
// books". Every other page (no job, the job still found or not read, not the
// owner, construction off) stays as it is.
import { useEffect, useId, useRef, useState, type FC, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Card } from '@/components/t2/Card';
import { StatusBadge } from '@/components/t2/StatusBadge';
import { useOrgContext } from '@/context/OrgContext';
import { useProjectSettings } from '@/hooks/useProjectSettings';
import { type ProjectRow, type ProjectStatus } from '@/hooks/useProjects';
import { useProjectReport, type ProjectReport, type ReassignedRow } from '@/hooks/useProjectReports';
import { formatIsoDate } from '@/utils/dates';
import { takeJobHanded, type Handed, type Job } from '@/hooks/useJobs';
import { useConstructionSettings } from '@/hooks/useConstructionSetup';
import { JobOpened } from '@/views/accounting/jobs/JobOpened';
import { T_EDIT_PROJECT, T_NONE_YET } from '@/views/accounting/jobs/texts';
import { button2Cls } from '@/views/accounting/construction/parts';
import { JobPart, JobUndo, heldNumber, useProjectJob } from '@/views/accounting/jobs/JobPart';
import { lineCategoryLabel } from './AssignControls';
import { formatMoney } from './money';
import { ProjectForm, statusLabel, STATUS_VARIANT } from './ProjectsPage';
import {
  canWriteProjects,
  ErrorBanner,
  inputCls,
  labelCls,
  noticeOf,
  NoticeBanner,
  ProjectsSettingsLink,
  secondaryButtonCls,
  type Notice,
} from './shared';

const NONE = '—';
const PROJECTS_PATH = '/accounting/projects';

const day = (iso: string | null | undefined): string => (iso ? formatIsoDate(iso) : NONE);

// "From Jan 1, 2026 to Dec 26, 2026" — the window in words, also on paper.
// J1c-3a F-R1 (AM-446, 3): the From date starts at the tracking date only when
// that date is not after today (the browser's day); a later tracking date
// leaves From empty, so the first read is never a refused window.
const todayIso = (): string => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};
export const defaultFrom = (trackingFrom: string | null, today: string = todayIso()): string =>
  trackingFrom && trackingFrom <= today ? trackingFrom : '';

// F-R1: the server's refusal of the dates, in the owner's words.
export const INVALID_WINDOW = 'invalid_window';
export const INVALID_WINDOW_TEXT = 'The From date must be on or before the To date.';

export const windowWords = (from: string | null, to: string): string =>
  `From ${from ? formatIsoDate(from) : 'the start'} to ${formatIsoDate(to)}`;

// "3 changes to a line's project or category were made after its period was closed."
export const changedAfterCloseText = (count: number): string =>
  count === 1
    ? "1 change to a line's project or category was made after its period was closed."
    : `${count} changes to a line's project or category were made after its period was closed.`;

export const PageFrame: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="reports-print min-h-screen bg-gray-50 text-gray-900">
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{children}</div>
  </div>
);

export const BackToProjects: FC = () => (
  <p className="no-print mb-3 text-sm">
    <Link to={PROJECTS_PATH} className="font-medium text-[var(--color-primary)] hover:underline">
      ← Projects
    </Link>
  </p>
);

export const TurnedOffCard: FC<{ what: string }> = ({ what }) => (
  <Card padding className="mt-6">
    <h2 className="text-base font-semibold text-gray-900">Projects is turned off</h2>
    <p className="mt-2 text-sm text-gray-600">
      Turn Projects on in <ProjectsSettingsLink /> to see {what}.
    </p>
  </Card>
);

// The from and to dates. An emptied date is not sent; the server reads none
// as "from the start" and "to today".
export const DateRange: FC<{
  from: string;
  to: string;
  shownTo: string;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
}> = ({ from, to, shownTo, onFrom, onTo }) => {
  const uid = useId();
  return (
    <div className="no-print flex flex-wrap items-end gap-3">
      <div>
        <label htmlFor={`${uid}-from`} className={labelCls}>
          From
        </label>
        <input
          id={`${uid}-from`}
          type="date"
          className={`mt-1 ${inputCls}`}
          value={from}
          onChange={(e) => onFrom(e.target.value)}
        />
      </div>
      <div>
        <label htmlFor={`${uid}-to`} className={labelCls}>
          To
        </label>
        <input
          id={`${uid}-to`}
          type="date"
          className={`mt-1 ${inputCls}`}
          value={to || shownTo}
          onChange={(e) => onTo(e.target.value)}
        />
      </div>
    </div>
  );
};

export const Disclosures: FC<{ items: string[]; closed?: boolean }> = ({ items, closed = false }) => {
  const id = useId();
  const [open, setOpen] = useState(false);
  if (items.length === 0) return null;
  // AM-555 B 8: on a job's page "About these figures" is closed until pressed.
  if (closed) {
    return (
      <section aria-labelledby={id} className="mt-6">
        <h2 className="text-sm font-semibold text-gray-900">
          <button
            id={id}
            type="button"
            aria-expanded={open}
            aria-controls={`${id}-list`}
            className="min-h-11 font-semibold text-[var(--color-primary)] underline underline-offset-2"
            onClick={() => setOpen((o) => !o)}
          >
            About these figures
          </button>
        </h2>
        <ul id={`${id}-list`} hidden={!open} className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-gray-600">
          {items.map((text, i) => (
            <li key={i}>{text}</li>
          ))}
        </ul>
      </section>
    );
  }
  return (
    <section aria-labelledby={id} className="mt-6">
      <h2 id={id} className="text-sm font-semibold text-gray-900">
        About these figures
      </h2>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-gray-600">
        {items.map((text, i) => (
          <li key={i}>{text}</li>
        ))}
      </ul>
    </section>
  );
};

const cellCls = 'px-4 py-2.5 text-[13.5px] text-gray-700';
const moneyCls = `${cellCls} whitespace-nowrap text-right tabular-nums`;

// ── The figures ──────────────────────────────────────────────────────────────
const MarginTable: FC<{ data: ProjectReport }> = ({ data }) => (
  <table className="w-full">
    <caption className="sr-only">Revenue and direct cost</caption>
    <tbody>
      <tr className="border-b border-gray-100">
        <th scope="row" className={`${cellCls} text-left font-semibold text-gray-900`}>
          Revenue
        </th>
        <td className={`${moneyCls} font-semibold text-gray-900`}>{formatMoney(data.revenue)}</td>
      </tr>
      <tr>
        <th
          scope="colgroup"
          colSpan={2}
          className={`${cellCls} pb-1 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-400`}
        >
          Direct cost
        </th>
      </tr>
      {data.direct_cost.rows.length === 0 ? (
        <tr>
          <td colSpan={2} className={`${cellCls} pl-8 text-gray-500`}>
            No direct cost between these dates.
          </td>
        </tr>
      ) : (
        data.direct_cost.rows.map((row) => (
          <tr key={row.category ?? 'none'}>
            <th scope="row" className={`${cellCls} pl-8 text-left font-normal`}>
              {row.label}
            </th>
            <td className={moneyCls}>{formatMoney(row.amount)}</td>
          </tr>
        ))
      )}
      <tr className="border-b border-gray-100">
        <th scope="row" className={`${cellCls} text-left font-medium`}>
          Total direct cost
        </th>
        <td className={`${moneyCls} font-medium`}>{formatMoney(data.direct_cost.total)}</td>
      </tr>
      <tr>
        <th scope="row" className={`${cellCls} text-left font-semibold text-gray-900`}>
          Gross margin
        </th>
        <td className={`${moneyCls} font-semibold text-gray-900`}>{formatMoney(data.gross_margin)}</td>
      </tr>
    </tbody>
  </table>
);

const HeldBlock: FC<{ data: ProjectReport }> = ({ data }) => {
  const id = useId();
  return (
    <section aria-labelledby={id} className="mt-6">
      <Card>
        <div className="px-4 pt-4">
          <h2 id={id} className="text-base font-semibold text-gray-900">
            {data.held.heading}
          </h2>
          <p className="mt-1 text-[13px] text-gray-500">As at {formatIsoDate(data.held_as_at)}</p>
        </div>
        {data.held.rows.length === 0 ? (
          <p className="px-4 py-4 text-[13.5px] text-gray-500">Nothing is held for this job on this date.</p>
        ) : (
          <table className="mt-2 w-full">
            <tbody>
              {data.held.rows.map((row) => (
                <tr key={row.account_code} className="border-t border-gray-50">
                  <td className={`${cellCls} break-words`}>
                    <span>{`${row.account_code} ${row.account_name}`}</span>
                    {row.flagged && (
                      <span className="mt-0.5 block text-xs font-medium text-amber-700">
                        Check: this balance is on the unusual side.
                      </span>
                    )}
                  </td>
                  <td className={moneyCls}>{formatMoney(row.net)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </section>
  );
};

const projectMove = (row: ReassignedRow, projectId: string): string => {
  if (row.project_before_id === row.project_after_id) return 'Not moved';
  if (row.project_after_id === projectId) return 'Moved into this project';
  if (row.project_before_id === projectId) return 'Moved out of this project';
  return 'Not moved';
};

const categoryMove = (row: ReassignedRow): string =>
  row.category_before === row.category_after
    ? 'Not changed'
    : `${lineCategoryLabel(row.category_before)} → ${lineCategoryLabel(row.category_after)}`;

const ChangedAfterClose: FC<{ data: ProjectReport }> = ({ data }) => {
  const id = useId();
  const { count, rows } = data.reassigned_after_close;
  if (count <= 0) return null;
  const head = 'px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-400';
  return (
    <section aria-labelledby={id} className="mt-6">
      <Card>
        <div className="px-4 pt-4">
          <h2 id={id} className="text-base font-semibold text-gray-900">
            Changed after the period was closed
          </h2>
          <p className="mt-1 text-[13px] text-gray-600">{changedAfterCloseText(count)}</p>
          {count > rows.length && (
            <p className="mt-1 text-[13px] text-gray-500">The first {rows.length} are listed.</p>
          )}
        </div>
        {rows.length > 0 && (
          <div className="overflow-x-auto print:overflow-visible">
            <table className="mt-2 w-full min-w-[36rem] print:min-w-0">
              <thead className="border-b border-gray-100 bg-gray-50">
                <tr>
                  {['Entry', 'Date', 'Project', 'Category', 'Reason'].map((h) => (
                    <th key={h} className={head}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-b border-gray-50 last:border-0">
                    <td className={`${cellCls} whitespace-nowrap`}>{row.entry_number ?? NONE}</td>
                    <td className={`${cellCls} whitespace-nowrap`}>{formatIsoDate(row.entry_date)}</td>
                    <td className={cellCls}>{projectMove(row, data.project.id)}</td>
                    <td className={cellCls}>{categoryMove(row)}</td>
                    <td className={`${cellCls} break-words`}>{row.reason || NONE}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </section>
  );
};

// ── The page ─────────────────────────────────────────────────────────────────
const Detail: FC<{ term: string; children: ReactNode }> = ({ term, children }) => (
  <div>
    <dt className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">{term}</dt>
    <dd className="mt-0.5 break-words text-sm text-gray-900">{children}</dd>
  </div>
);

const ProjectReportBody: FC<{
  projectId: string;
  openedFor: string | null;
  trackingFrom: string | null;
  jobs?: { on: boolean; today: string | null; handed: Job | null; onAnswer: () => void; onInvoicePage?: (on: boolean) => void };
}> = ({ projectId, openedFor, trackingFrom, jobs }) => {
  const { activeOrgId, activeRole } = useOrgContext();
  const sameBusiness = activeOrgId === openedFor;
  const [from, setFrom] = useState(() => defaultFrom(trackingFrom));
  const [to, setTo] = useState('');
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const { data, isLoading, error, code, notFound, refetch } = useProjectReport(
    projectId,
    { from, to },
    sameBusiness,
  );
  // F-R1: the project's details stay while a new window loads or is refused;
  // only the figures go (they belong to the window).
  const lastProject = useRef<ProjectRow | null>(null);
  if (data) lastProject.current = data.project;
  const badWindow = code === INVALID_WINDOW;
  // CON-4U: the job of this project (owner, construction on).
  const jobsOn = !!jobs?.on && sameBusiness;
  const pj = useProjectJob(jobsOn, data?.project ?? lastProject.current, jobs?.handed ?? null, jobs?.onAnswer);
  // AM-555 B 3: "Make invoice" (an open job, ?invoice=) has one way back, the
  // job's own; the page's "← Projects" is told to step aside.
  const [params] = useSearchParams();
  const invoicePage = jobsOn && pj.state?.kind === 'job' && pj.state.job.status === 'open' && !!params.get('invoice');
  const onInvoicePage = jobs?.onInvoicePage;
  useEffect(() => {
    onInvoicePage?.(invoicePage);
  }, [invoicePage, onInvoicePage]);

  if (!sameBusiness) {
    return (
      <Card padding className="mt-2">
        <p className="text-sm text-gray-700">This project is in the business you had open before.</p>
        <Link
          to={PROJECTS_PATH}
          className="mt-3 inline-block text-sm font-medium text-[var(--color-primary)] hover:underline"
        >
          Open Projects
        </Link>
      </Card>
    );
  }

  if (notFound) {
    return (
      <Card padding className="mt-2">
        <h1 className="text-base font-semibold text-gray-900">Project not found</h1>
        <p className="mt-2 text-sm text-gray-600">This project is not in this business, or it no longer exists.</p>
        <Link
          to={PROJECTS_PATH}
          className="mt-3 inline-block text-sm font-medium text-[var(--color-primary)] hover:underline"
        >
          Back to Projects
        </Link>
      </Card>
    );
  }

  const project = data?.project ?? lastProject.current;
  const canEdit = project !== null && canWriteProjects(activeRole) && project.status !== 'archived';
  const shownTo = data?.window.to ?? '';

  // The project's own head (a project without a job; on a job's page it is left out, AM-555 B 7).
  const head = () =>
    project && (
      <>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="min-w-0 break-words text-[26px] font-semibold tracking-[-0.025em] text-gray-900">{`${project.number} · ${project.name}`}</h1>
          {canEdit && !editing && (
            <button
              type="button"
              aria-label={`Edit ${project.name}`}
              className={`no-print ${secondaryButtonCls}`}
              onClick={() => {
                setNotice(null);
                setEditing(true);
              }}
            >
              Edit
            </button>
          )}
        </div>
        <dl role="group" aria-label="Project details" className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
          <Detail term="Number">{project.number}</Detail>
          <Detail term="Reference">{project.reference || NONE}</Detail>
          <Detail term="Customer">{project.customer_name ?? NONE}</Detail>
          <Detail term="Job type">{project.project_type_name ?? NONE}</Detail>
          <Detail term="Status">
            <StatusBadge variant={STATUS_VARIANT[project.status as ProjectStatus] ?? 'neutral'}>
              {statusLabel(project.status)}
            </StatusBadge>
          </Detail>
          <Detail term="Dates">
            <span>{day(project.start_date)}</span>
            {' – '}
            <span>{day(project.end_date)}</span>
          </Detail>
        </dl>
        <NoticeBanner notice={notice} className="mt-4" />
        {canEdit && editing && (
          <div className="no-print">
            <ProjectForm
              project={project}
              heldBy={jobsOn ? heldNumber(pj) : null}
              onAttempt={() => setNotice(null)}
              onRefused={(refusal) => setNotice(noticeOf(refusal))}
              onSaved={() => {
                setEditing(false);
                refetch();
              }}
              onClose={() => setEditing(false)}
            />
          </div>
        )}
      </>
    );

  // AM-555 B 7: on a job's page, "Edit the project" stands beside "Close the
  // job"; the project's own block (it repeats the head) is left out.
  const editPart =
    project && canEdit ? (
      <>
        {!editing && (
          <button
            type="button"
            className={`no-print ${button2Cls}`}
            onClick={() => {
              setNotice(null);
              setEditing(true);
            }}
          >
            {T_EDIT_PROJECT}
          </button>
        )}
        {(notice || editing) && (
          <div className="basis-full">
            <NoticeBanner notice={notice} />
            {editing && (
              <div className="no-print">
                <ProjectForm
                  project={project}
                  heldBy={jobsOn ? heldNumber(pj) : null}
                  onAttempt={() => setNotice(null)}
                  onRefused={(refusal) => setNotice(noticeOf(refusal))}
                  onSaved={() => {
                    setEditing(false);
                    refetch();
                  }}
                  onClose={() => setEditing(false)}
                />
              </div>
            )}
          </div>
        )}
      </>
    ) : null;

  // AM-555 B 8: on a job's page the line "From … to …" under the two dates goes
  // and "About these figures" is closed; the project's own page stays as it was.
  const report = (onJob: boolean) => (
    <>
      <div className="mt-6">
        <DateRange from={from} to={to} shownTo={shownTo} onFrom={setFrom} onTo={setTo} />
        {data && !onJob && <p className="mt-2 text-sm text-gray-600">{windowWords(data.window.from, data.window.to)}</p>}
      </div>

      {error && badWindow && <ErrorBanner className="mt-4">{INVALID_WINDOW_TEXT}</ErrorBanner>}
      {error && !badWindow && (
        <div className="mt-4">
          <ErrorBanner>{error}</ErrorBanner>
          <button type="button" className={`no-print mt-3 ${secondaryButtonCls}`} onClick={refetch}>
            Try again
          </button>
        </div>
      )}
      {isLoading && !data && <p className="mt-4 text-sm text-gray-500">Loading the report…</p>}

      {data && (
        <>
          <Card className="mt-4">
            <MarginTable data={data} />
          </Card>
          <HeldBlock data={data} />
          <ChangedAfterClose data={data} />
          <Disclosures items={data.disclosures} closed={onJob} />
        </>
      )}
    </>
  );

  // CON-7U: the job's page.
  if (jobsOn && pj.state?.kind === 'job') {
    return (
      <JobPart
        pj={pj}
        today={jobs?.today ?? null}
        onProject={refetch}
        parts={{ edit: editPart, costs: report(true), costsFact: data ? (data.direct_cost.rows.length === 0 ? T_NONE_YET : formatMoney(data.direct_cost.total)) : null }}
      />
    );
  }

  return (
    <>
      {head()}

      {jobsOn && <JobPart pj={pj} today={jobs?.today ?? null} onProject={refetch} />}

      {report(false)}
      {jobsOn && <JobUndo pj={pj} onProject={refetch} />}
    </>
  );
};

export const ProjectReportPage: FC = () => {
  const { projectId = '' } = useParams();
  const { activeOrgId, activeRole } = useOrgContext();
  const { settings, projectsOn, isLoading, error } = useProjectSettings();
  // CON-4U: construction on, through the shared status (owners only).
  const construction = useConstructionSettings(activeRole === 'owner' && projectsOn);
  const jobsOn = activeRole === 'owner' && projectsOn && !!construction.settings?.available && !!construction.settings?.enabled;
  // The business this page was opened for (the first one known); a switch is
  // never followed.
  const opened = useRef(activeOrgId);
  if (opened.current === null) opened.current = activeOrgId;
  const openedFor = opened.current;
  // The acceptance just made for this project (taken once; a second run of
  // the effect finds nothing and keeps what was taken).
  const [handed, setHanded] = useState<Handed | null>(null);
  useEffect(() => {
    // A change of business takes it away for good.
    if (activeOrgId !== openedFor) {
      setHanded(null);
      return;
    }
    const taken = takeJobHanded(activeOrgId, projectId);
    if (taken) setHanded(taken);
  }, [activeOrgId, openedFor, projectId]);
  const handedNow = handed && handed.job.project_id === projectId && activeOrgId === openedFor ? handed : null;
  // AM-520 A F-2: any later answer about the job takes "Job … is open." and
  // its notes away (the job in hand stays: the part does not search again).
  const [openedSaid, setOpenedSaid] = useState(true);
  // AM-555 B 3: no "← Projects" on a job's "Make invoice".
  const [invoicePage, setInvoicePage] = useState(false);

  let body;
  if (projectsOn) {
    body = (
      <ProjectReportBody
        key={projectId}
        projectId={projectId}
        openedFor={openedFor}
        trackingFrom={settings?.projects_tracking_from ?? null}
        jobs={{ on: jobsOn, today: construction.settings?.today ?? null, handed: handedNow?.job ?? null, onAnswer: () => setOpenedSaid(false), onInvoicePage: setInvoicePage }}
      />
    );
  } else if (settings !== null) {
    body = <TurnedOffCard what="this project" />;
  } else if (error) {
    body = <ErrorBanner className="mt-6">{error}</ErrorBanner>;
  } else {
    body = <p className="mt-6 text-sm text-gray-600">{isLoading ? 'Loading…' : 'Projects is not available.'}</p>;
  }

  return (
    <PageFrame>
      {!(invoicePage && projectsOn) && <BackToProjects />}
      {handedNow && projectsOn && openedSaid && <JobOpened handed={handedNow} />}
      {body}
    </PageFrame>
  );
};

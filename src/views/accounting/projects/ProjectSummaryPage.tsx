// The Projects summary (J1c-3a, R-J1C-6) — /accounting/projects/summary,
// reached from the Projects page. Revenue and cost by project, by job type or
// by customer, for the same dates as a project's page (by default from the
// tracking date to today). The rows are paged by the server; a project's row
// opens its page. Below them, as the server sends them and never hidden: the
// projects total, Unassigned (lines with no project), Not a job cost with its
// three parts, and the total. Every disclosure the server sends, word for word.
//
// Money is the server's string (formatMoney): never added up, a minus kept as
// a minus, no percentage. Off means invisible (R-J1C-4): while Projects is
// off (by the switch, or as the server answers) the page says so. A change of
// business starts the page afresh and a slow answer of the first is dropped.
// Prints with the reports' print styles. Client lane only.
import { useEffect, useState, type FC } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/t2/Card';
import { FilterChip } from '@/components/t2/FilterChip';
import { PageHeader } from '@/components/t2/PageHeader';
import { useOrgContext } from '@/context/OrgContext';
import { useProjectSettings } from '@/hooks/useProjectSettings';
import {
  useProjectSummary,
  type ProjectSummary,
  type SummaryGroup,
  type SummaryGroupRow,
  type SummaryProjectRow,
} from '@/hooks/useProjectReports';
import { formatIsoDate } from '@/utils/dates';
import { formatMoney } from './money';
import {
  BackToProjects,
  changedAfterCloseText,
  DateRange,
  defaultFrom,
  Disclosures,
  INVALID_WINDOW,
  INVALID_WINDOW_TEXT,
  PageFrame,
  TurnedOffCard,
} from './ProjectReportPage';
import { statusLabel } from './ProjectsPage';
import { ErrorBanner, Pager, secondaryButtonCls } from './shared';

const NONE = '—';
const PAGE_SIZE = 50;

const GROUPS: { value: SummaryGroup; label: string; column: string }[] = [
  { value: 'project', label: 'By project', column: 'Project' },
  { value: 'type', label: 'By job type', column: 'Job type' },
  { value: 'customer', label: 'By customer', column: 'Customer' },
];

// J1c-3a F-R4 (AM-446, 3): on paper the cells are tighter and smaller, so the
// Margin column of a summary by project fits on a Letter page.
const thCls =
  'px-3 py-2.5 print:px-1.5 print:py-1 text-left text-[11px] print:text-[9px] font-semibold uppercase tracking-[0.06em] text-gray-400';
const thMoneyCls = `${thCls} text-right`;
const tdCls = 'px-3 py-2.5 print:px-1.5 print:py-1 align-top text-[13.5px] print:text-[11px] text-gray-700';
const tdMoneyCls = `${tdCls} whitespace-nowrap text-right tabular-nums`;

const MONEY_HEADERS = ['Revenue', 'Cost', 'Margin'];

const RowsTable: FC<{ data: ProjectSummary }> = ({ data }) => {
  const byProject = data.group === 'project';
  const first = GROUPS.find((g) => g.value === data.group)?.column ?? 'Project';
  const headers = byProject
    ? ['Number', 'Project', 'Customer', 'Job type', 'Status']
    : [first, 'Projects'];
  const results = data.rows.results ?? [];
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table className={`w-full ${byProject ? 'min-w-[48rem]' : 'min-w-[32rem]'} print:min-w-0`}>
        <caption className="sr-only">Rows</caption>
        <thead className="border-b border-gray-100 bg-gray-50">
          <tr>
            {headers.map((h) => (
              <th key={h} className={thCls}>
                {h}
              </th>
            ))}
            {MONEY_HEADERS.map((h) => (
              <th key={h} className={thMoneyCls}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {results.length === 0 && (
            <tr>
              <td colSpan={headers.length + 3} className="px-4 py-8 text-center text-[13.5px] text-gray-500">
                No projects yet.
              </td>
            </tr>
          )}
          {byProject
            ? (results as SummaryProjectRow[]).map((row) => (
                <tr key={row.project_id} className="border-b border-gray-50 last:border-0">
                  <td className={`${tdCls} whitespace-nowrap`}>{row.number}</td>
                  <td className={`${tdCls} break-words`}>
                    <Link
                      to={`/accounting/projects/${row.project_id}`}
                      className="font-medium text-[var(--color-primary)] hover:underline"
                    >
                      {row.name}
                    </Link>
                  </td>
                  <td className={tdCls}>{row.customer_name ?? NONE}</td>
                  <td className={tdCls}>{row.project_type_name ?? NONE}</td>
                  <td className={`${tdCls} whitespace-nowrap`}>{statusLabel(row.status)}</td>
                  <td className={tdMoneyCls}>{formatMoney(row.revenue)}</td>
                  <td className={tdMoneyCls}>{formatMoney(row.direct_cost)}</td>
                  <td className={tdMoneyCls}>{formatMoney(row.gross_margin)}</td>
                </tr>
              ))
            : (results as SummaryGroupRow[]).map((row) => (
                <tr
                  key={row.project_type_id ?? row.customer_id ?? 'none'}
                  className="border-b border-gray-50 last:border-0"
                >
                  <td className={`${tdCls} break-words`}>{row.name}</td>
                  <td className={`${tdCls} tabular-nums`}>{row.project_count}</td>
                  <td className={tdMoneyCls}>{formatMoney(row.revenue)}</td>
                  <td className={tdMoneyCls}>{formatMoney(row.direct_cost)}</td>
                  <td className={tdMoneyCls}>{formatMoney(row.gross_margin)}</td>
                </tr>
              ))}
        </tbody>
      </table>
    </div>
  );
};

// Every line of the window, counted once: the projects, Unassigned, Not a job
// cost (and its three parts), and the total — as the server sends them.
const EveryLineTable: FC<{ data: ProjectSummary }> = ({ data }) => {
  const parts = data.not_a_job_cost.parts;
  const lines: { label: string; values: [string, string, string]; part?: boolean; strong?: boolean }[] = [
    {
      label: 'Projects total',
      values: [data.projects_total.revenue, data.projects_total.direct_cost, data.projects_total.gross_margin],
    },
    {
      label: 'Unassigned (no project)',
      values: [data.unassigned.revenue, data.unassigned.direct_cost, data.unassigned.net],
    },
    {
      label: 'Not a job cost',
      values: [data.not_a_job_cost.revenue, data.not_a_job_cost.expense, data.not_a_job_cost.net],
    },
    {
      label: "Marked 'Not a job cost'",
      values: [parts.marked_not_a_job_cost.revenue, parts.marked_not_a_job_cost.expense, parts.marked_not_a_job_cost.net],
      part: true,
    },
    {
      label: 'Expenses with no category',
      values: [parts.uncategorized_expense.revenue, parts.uncategorized_expense.expense, parts.uncategorized_expense.net],
      part: true,
    },
    {
      label: 'Before the tracking date',
      values: [parts.before_tracking_date.revenue, parts.before_tracking_date.expense, parts.before_tracking_date.net],
      part: true,
    },
    { label: 'Total', values: [data.totals.revenue, data.totals.expense, data.totals.net], strong: true },
  ];
  return (
    <div className="overflow-x-auto print:overflow-visible">
      <table className="w-full min-w-[28rem] print:min-w-0">
        <caption className="sr-only">Every line</caption>
        <thead className="border-b border-gray-100 bg-gray-50">
          <tr>
            <th className={thCls}>
              <span className="sr-only">Lines</span>
            </th>
            {MONEY_HEADERS.map((h) => (
              <th key={h} className={thMoneyCls}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr
              key={line.label}
              className={`border-b border-gray-50 last:border-0 ${line.strong ? 'font-semibold text-gray-900' : ''}`}
            >
              <th scope="row" className={`${tdCls} text-left ${line.part ? 'pl-8 font-normal text-gray-500' : 'font-medium'}`}>
                {line.label}
              </th>
              {line.values.map((value, i) => (
                <td key={i} className={tdMoneyCls}>
                  {formatMoney(value)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const SummaryBody: FC<{ trackingFrom: string | null }> = ({ trackingFrom }) => {
  const { refetch: refetchSettings } = useProjectSettings();
  const [group, setGroup] = useState<SummaryGroup>('project');
  const [from, setFrom] = useState(() => defaultFrom(trackingFrom));
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const { data, isLoading, error, code, notFound, refetch } = useProjectSummary({
    group,
    from,
    to,
    page,
    pageSize: PAGE_SIZE,
  });

  // A page that no longer exists (DRF's 404 "Invalid page."): back to page 1.
  const pageGone = notFound && page > 1;
  useEffect(() => {
    if (pageGone) setPage(1);
  }, [pageGone]);

  // The server says Projects is off: read the shared value again.
  const off = data?.projects_on === false;
  useEffect(() => {
    if (off) refetchSettings();
  }, [off, refetchSettings]);

  if (off) return <TurnedOffCard what="the summary" />;

  const groupLabel = GROUPS.find((g) => g.value === group)?.label ?? '';

  return (
    <>
      <div className="no-print mt-6 flex flex-wrap items-center gap-2">
        {GROUPS.map((g) => (
          <FilterChip
            key={g.value}
            active={group === g.value}
            onClick={() => {
              setGroup(g.value);
              setPage(1);
            }}
          >
            {g.label}
          </FilterChip>
        ))}
      </div>
      <div className="mt-4">
        <DateRange
          from={from}
          to={to}
          shownTo={data?.window.to ?? ''}
          onFrom={(value) => {
            setFrom(value);
            setPage(1);
          }}
          onTo={(value) => {
            setTo(value);
            setPage(1);
          }}
        />
        {data && (
          <p className="mt-2 text-sm text-gray-600">
            {`${groupLabel}, from ${data.window.from ? formatIsoDate(data.window.from) : 'the start'} to ${formatIsoDate(data.window.to)}`}
          </p>
        )}
      </div>

      {error && code === INVALID_WINDOW && <ErrorBanner className="mt-4">{INVALID_WINDOW_TEXT}</ErrorBanner>}
      {error && code !== INVALID_WINDOW && (
        <div className="mt-4">
          <ErrorBanner>{error}</ErrorBanner>
          <button type="button" className={`no-print mt-3 ${secondaryButtonCls}`} onClick={refetch}>
            Try again
          </button>
        </div>
      )}
      {isLoading && !data && <p className="mt-4 text-sm text-gray-500">Loading the summary…</p>}
      {notFound && !pageGone && (
        <ErrorBanner className="mt-4">Could not load the summary.</ErrorBanner>
      )}

      {data && (
        <>
          {/* F-R4: on paper the card does not cut its last column. */}
          <Card className="mt-4 print:overflow-visible">
            <RowsTable data={data} />
          </Card>
          <div className="no-print">
            <Pager page={page} pageSize={PAGE_SIZE} count={data.rows.count ?? 0} setPage={setPage} />
          </div>
          <Card className="mt-6">
            <EveryLineTable data={data} />
          </Card>
          {data.reassigned_after_close_count > 0 && (
            <p className="mt-3 text-[13px] text-gray-600">{changedAfterCloseText(data.reassigned_after_close_count)}</p>
          )}
          <Disclosures items={data.disclosures} />
        </>
      )}
    </>
  );
};

export const ProjectSummaryPage: FC = () => {
  const { activeOrgId } = useOrgContext();
  const { settings, projectsOn, isLoading, error } = useProjectSettings();

  let body;
  if (projectsOn) {
    // A change of the active business starts the page afresh.
    body = <SummaryBody key={activeOrgId ?? 'none'} trackingFrom={settings?.projects_tracking_from ?? null} />;
  } else if (settings !== null) {
    body = <TurnedOffCard what="the summary" />;
  } else if (error) {
    body = <ErrorBanner className="mt-6">{error}</ErrorBanner>;
  } else {
    body = <p className="mt-6 text-sm text-gray-600">{isLoading ? 'Loading…' : 'Projects is not available.'}</p>;
  }

  return (
    <PageFrame>
      <BackToProjects />
      <PageHeader title="Project summary" subtitle="Revenue and cost by project, job type or customer." />
      {body}
    </PageFrame>
  );
};

// "Lines with no project" (J1c-2, D-J1C-3, R-J1C-7) —
// /accounting/projects/unassigned, reached from the Projects page and the
// dashboard. The Unassigned queue as a paged table: date, entry, description,
// client or supplier, account, category and amount of each line.
//
// The owner and the accountant choose lines — a checkbox per row and one per
// page, at most 200 at a time across pages — and give them a project with an
// optional job cost category, or mark them "Not a job cost", in one action
// bar (AssignControls). Any other member reads. The server decides; its
// message is shown once. While Projects is off the page says so, links to
// Settings → Projects and reads nothing (R-J1C-4). A change of business
// starts the page afresh: no selection and no choice carry over. At phone
// width the table scrolls sideways inside its card; nothing is clipped.
import { useEffect, useRef, useState, type FC } from 'react';
import { Card } from '@/components/t2/Card';
import { PageHeader } from '@/components/t2/PageHeader';
import { useOrgContext } from '@/context/OrgContext';
import { useProjectSettings } from '@/hooks/useProjectSettings';
import {
  MAX_ASSIGN_LINES,
  useUnassignedLines,
  type AssignResult,
  type UnassignedLine,
} from '@/hooks/useUnassignedLines';
import { AssignControls, assignResultText, lineCategoryLabel } from './AssignControls';
import { mayCarryCostCategory, type LineAccount } from './lineRules';
import {
  canWriteProjects,
  ErrorBanner,
  inputCls,
  labelCls,
  NoticeBanner,
  Pager,
  ProjectsSettingsLink,
  secondaryButtonCls,
  SuccessMessage,
} from './shared';

const NONE = '—';
const PAGE_SIZES = [50, 200];

// Display only: the server's two-decimal string handed to Intl, never summed.
const CAD = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const amountOf = (row: UnassignedLine): string => {
  const value = Number(row.debit) > 0 ? row.debit : row.credit;
  return CAD.format(Number(value));
};

const rowLabel = (row: UnassignedLine) =>
  `Select line ${row.entry_number ?? NONE}, ${row.account_code} ${row.account_name}`;

// J1c-3a F14: "3 lines selected, 2 on other pages".
const selectionText = (count: number, elsewhere: number): string => {
  if (count === 0) return 'Choose the lines to change.';
  const chosen = `${count} ${count === 1 ? 'line' : 'lines'} selected`;
  if (elsewhere === 0) return chosen;
  return `${chosen}, ${elsewhere} on ${elsewhere === 1 ? 'another page' : 'other pages'}`;
};

const HEADERS = ['Date', 'Entry', 'Description', 'Client or supplier', 'Account', 'Category', 'Amount'];
const thCls = 'px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-400';
const tdCls = 'px-3 py-3 align-top text-[13.5px] text-gray-700';

const UnassignedLines: FC<{ canWrite: boolean }> = ({ canWrite }) => {
  const { items, count, page, setPage, pageSize, setPageSize, isLoading, error, code, refetch } =
    useUnassignedLines();
  const { refetch: refetchSettings } = useProjectSettings();
  // The chosen lines, in the order they were chosen, across pages.
  const [selected, setSelected] = useState<string[]>([]);
  const [done, setDone] = useState<string | null>(null);
  // J1c-3a F8: the account of every line seen, so a chosen line on another
  // page still counts when deciding whether a cost category may be offered.
  const accountOf = useRef<Record<string, LineAccount>>({});
  for (const row of items) accountOf.current[row.line_id] = { type: row.account_type, code: row.account_code };

  const off = code === 'projects_off';
  useEffect(() => {
    // The server says Projects is off: read the shared value again, so the
    // menu and the pages follow.
    if (off) refetchSettings();
  }, [off, refetchSettings]);

  const full = selected.length >= MAX_ASSIGN_LINES;
  const chosen = new Set(selected);
  const pageIds = items.map((row) => row.line_id);
  const pageAllChosen = pageIds.length > 0 && pageIds.every((id) => chosen.has(id));
  const onPage = new Set(pageIds);
  const elsewhere = selected.filter((id) => !onPage.has(id)).length;
  const categories = selected.every((id) => mayCarryCostCategory(accountOf.current[id]));

  const toggle = (id: string) => {
    setDone(null);
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= MAX_ASSIGN_LINES) return prev;
      return [...prev, id];
    });
  };

  const togglePage = () => {
    setDone(null);
    setSelected((prev) => {
      const have = new Set(prev);
      if (pageIds.every((id) => have.has(id))) return prev.filter((id) => !pageIds.includes(id));
      const room = MAX_ASSIGN_LINES - prev.length;
      return [...prev, ...pageIds.filter((id) => !have.has(id)).slice(0, Math.max(0, room))];
    });
  };

  const onDone = (result: AssignResult) => {
    setDone(assignResultText(result));
    setSelected([]);
    refetch();
  };

  const clearSelection = () => {
    setDone(null);
    setSelected([]);
  };

  const onGone = () => {
    setSelected([]);
    refetch();
  };

  if (off) {
    return <NoticeBanner notice={{ kind: 'off' }} className="mt-6" />;
  }

  const empty = !isLoading && !error && count === 0;

  return (
    <>
      {error && <ErrorBanner className="mt-6">{error}</ErrorBanner>}
      {done && <SuccessMessage className="mt-6">{done}</SuccessMessage>}

      {canWrite && count > 0 && (
        <Card padding className="mt-6">
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-700">
            <span>{selectionText(selected.length, elsewhere)}</span>
            {selected.length > 0 && (
              <button type="button" className={secondaryButtonCls} onClick={clearSelection}>
                Clear selection
              </button>
            )}
            {full && (
              <span className="text-amber-700">
                At most {MAX_ASSIGN_LINES} lines can be changed at once.
              </span>
            )}
          </div>
          <AssignControls
            mode="bulk"
            label="Give the chosen lines a project"
            lineIds={selected}
            categories={categories}
            onDone={onDone}
            onGone={onGone}
          />
        </Card>
      )}

      <Card className="mt-4">
        {empty ? (
          <p className="px-4 py-10 text-center text-[13.5px] text-gray-500">
            Every line from your tracking date on has a project.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[52rem]">
              <thead className="border-b border-gray-100 bg-gray-50">
                <tr>
                  {canWrite && (
                    <th className={`${thCls} w-10`}>
                      <input
                        type="checkbox"
                        aria-label="Select every line on this page"
                        checked={pageAllChosen}
                        disabled={pageIds.length === 0 || (full && !pageAllChosen)}
                        onChange={togglePage}
                      />
                    </th>
                  )}
                  {HEADERS.map((h) => (
                    <th key={h} className={h === 'Amount' ? `${thCls} text-right` : thCls}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {isLoading && items.length === 0 && (
                  <tr>
                    <td colSpan={HEADERS.length + 1} className="px-4 py-10 text-center text-[13.5px] text-gray-400">
                      Loading…
                    </td>
                  </tr>
                )}
                {items.map((row) => {
                  const isChosen = chosen.has(row.line_id);
                  return (
                    <tr key={row.line_id} data-line={row.line_id} className="border-b border-gray-50 last:border-0">
                      {canWrite && (
                        <td className={tdCls}>
                          <input
                            type="checkbox"
                            aria-label={rowLabel(row)}
                            checked={isChosen}
                            disabled={!isChosen && full}
                            onChange={() => toggle(row.line_id)}
                          />
                        </td>
                      )}
                      <td className={`${tdCls} whitespace-nowrap tabular-nums`}>{row.entry_date}</td>
                      <td className={`${tdCls} whitespace-nowrap`}>{row.entry_number ?? NONE}</td>
                      <td className={`${tdCls} break-words`}>{row.entry_description || NONE}</td>
                      <td className={tdCls}>{row.counterparty_name ?? NONE}</td>
                      <td className={tdCls}>{`${row.account_code} ${row.account_name}`}</td>
                      <td className={tdCls}>{lineCategoryLabel(row.job_cost_category)}</td>
                      <td className={`${tdCls} whitespace-nowrap text-right tabular-nums`}>{amountOf(row)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="unassigned-page-size" className={`${labelCls} text-[13px] font-normal text-gray-500`}>
            Lines per page
          </label>
          <select
            id="unassigned-page-size"
            className={`${inputCls} py-1`}
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
          >
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
        <div className="flex-1">
          <Pager page={page} pageSize={pageSize} count={count} setPage={setPage} />
        </div>
      </div>
    </>
  );
};

export const UnassignedPage: FC = () => {
  const { activeOrgId, activeRole } = useOrgContext();
  const { settings, projectsOn, isLoading, error } = useProjectSettings();

  let body;
  if (projectsOn) {
    // A change of the active org starts the page afresh.
    body = <UnassignedLines key={activeOrgId ?? 'none'} canWrite={canWriteProjects(activeRole)} />;
  } else if (settings !== null) {
    body = (
      <Card padding className="mt-6">
        <h2 className="text-base font-semibold text-gray-900">Projects is turned off</h2>
        <p className="mt-2 text-sm text-gray-600">
          Turn Projects on in <ProjectsSettingsLink /> to give lines a project.
        </p>
      </Card>
    );
  } else if (error) {
    body = <ErrorBanner className="mt-6">{error}</ErrorBanner>;
  } else {
    body = <p className="mt-6 text-sm text-gray-600">{isLoading ? 'Loading…' : 'Projects is not available.'}</p>;
  }

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <PageHeader
          title="Lines with no project"
          subtitle="Income and job cost lines from your tracking date on that have no project yet."
        />
        {body}
      </div>
    </div>
  );
};

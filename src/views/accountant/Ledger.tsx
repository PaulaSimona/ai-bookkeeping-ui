// Accountant Ledger (/accountant/ledger, Session-25 Phase E, U2). The posted,
// already-clean book the accountant reviews and adjusts. Read-only rows + an
// "Adjust" shortcut on revenue/expense entries; NO edit affordance anywhere
// (posted entries are immutable — corrections post as new adjusting entries).
// Own data layer (useAccountantLedger / useAccountantChart); t2 primitives +
// design tokens only, no hex literals.
import { type FC, type ReactNode, Fragment, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useOrgContext } from '@/context/OrgContext';
import { Card } from '@/components/t2/Card';
import { PageHeader } from '@/components/t2/PageHeader';
import { StatusBadge } from '@/components/t2/StatusBadge';
import {
  useAccountantLedger,
  useEntryDetail,
  type AccountantLedgerRow,
} from './hooks/useAccountantLedger';
import { useAccountantChart } from './hooks/useAccountantChart';
import { useAllAccounts } from '@/hooks/useAllAccounts';
import { useProjectSettings } from '@/hooks/useProjectSettings';
import { accountsIndex } from '@/views/accounting/projects/useLineProjectRules';
import { EntryDrawer } from '@/components/ledger/EntryDrawer';
import { PINNED_PANEL_CLS, useVisibleWidth } from '@/components/ledger/useVisibleWidth';
import { GeneralLedgerExport } from '@/components/ledger/GeneralLedgerExport';
import { LedgerAccountFilter } from '@/components/ledger/LedgerAccountFilter';
import { INVALID_ACCOUNT_DETAIL } from '@/utils/ledgerFilters';
import { formatIsoDate } from '@/utils/dates';
import {
  REGISTRY_STATUS_OPTIONS,
  canAct,
  effectiveTotal,
  entryDisplayStatus,
  entrySourceLabel,
  entryStatusLabel,
} from '@/utils/entryStatus';

const CAD = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const fmtMoney = (v: string | null): string => (v == null || v === '' ? '' : CAD.format(Number(v)));
// entry_date is a calendar DATE — parsed locally (O-S68-21), never via new Date(iso).
const fmtDate = (iso: string): string => formatIsoDate(iso);

const MONO = 'font-[var(--font-family-mono)] tabular-nums';
const GRID = 'grid grid-cols-[1fr_0.8fr_2.6fr_1fr_0.9fr_1.1fr] items-center gap-4';

const PageShell: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="min-h-screen bg-gray-50 text-gray-900">
    <div className="mx-auto max-w-5xl px-6 py-8">{children}</div>
  </div>
);

const NewAdjustmentButton: FC = () => (
  <Link
    to="/accountant/adjustments/new"
    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-navy)] px-4 py-2 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
  >
    <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="h-4 w-4">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
    </svg>
    New adjustment
  </Link>
);

const LOCK_LINE =
  'Posted entries are immutable. Corrections post as new adjusting entries — nothing is ever edited or deleted.';

const Skeleton: FC = () => (
  <Card>
    <div className="divide-y divide-gray-50">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className={`${GRID} px-5 py-3.5`}>
          <div className="h-3.5 w-24 animate-pulse rounded bg-gray-100" />
          <div className="h-3.5 w-14 animate-pulse rounded bg-gray-100" />
          <div className="h-3.5 w-48 animate-pulse rounded bg-gray-100" />
          <div className="h-3.5 w-16 animate-pulse rounded bg-gray-100 justify-self-end" />
          <div className="h-5 w-16 animate-pulse rounded-full bg-gray-100" />
          <div className="h-3.5 w-12 animate-pulse rounded bg-gray-100" />
        </div>
      ))}
    </div>
  </Card>
);

const selectCls =
  'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent transition';

const LedgerInner: FC = () => {
  const { activeOrg, activeOrgId } = useOrgContext();
  // Registry status filter (D-S84-4): '' is "Posted", the list's default, and
  // sends no status. It replaces the old "Show voided" chip (D-S85-16) — the
  // list is posted entries only, so a voided entry is never in it.
  const [statusFilter, setStatusFilter] = useState('');
  // Period and account filter (S98 D16), as on the owner Ledger: the two dates
  // go out as date_from / date_to and are also the general ledger export's
  // period; the account goes out as ?account=<id>. `accountNotice` is the
  // server's "Invalid account." after it refused an id and the filter was cleared.
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [accountId, setAccountId] = useState<string | null>(null);
  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  const { items, count, page, setPage, pageSize, isLoading, error, refetch, reload, refreshFailed } =
    useAccountantLedger(statusFilter, {
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      account: accountId ?? undefined,
    });
  const { revenueExpenseIds } = useAccountantChart();
  // Every account of the client, inactive ones included (the filter's options).
  const accountList = useAllAccounts('accountant', activeOrgId, { includeInactive: true });
  // J1c-3a (F9): the same list says which lines may be given a project — the
  // client ledger's rule (projects/useLineProjectRules), in the shared drawer.
  const accountsById = useMemo(() => accountsIndex(accountList.accounts), [accountList.accounts]);
  const accountOf = (id: string) => accountsById.get(id);
  // Off means invisible (R-J1C-4): nothing of it reaches the drawer.
  const { projectsOn } = useProjectSettings();
  // J1c-3a: at phone width the rows scroll sideways (every column, "Adjust"
  // included, stays reachable); the open entry is pinned to the visible width
  // so its lines and the line editor stay in view (as the client ledger, F5).
  const { scrollerRef, style: visibleStyle } = useVisibleWidth([isLoading, error, count]);
  const anyFilterSet = statusFilter !== '' || dateFrom !== '' || dateTo !== '' || accountId !== null;

  const clientName = activeOrg?.org_name ?? 'This client';
  const showPager = count > pageSize;
  const from = count === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, count);

  const isRevenueExpense = (row: AccountantLedgerRow): boolean =>
    row.lines.some((l) => revenueExpenseIds.has(l.account_id));

  // Drill-down drawer: one open at a time (expandedId), with an optional
  // already-expanded adjust form (adjustOpen). Clicking a row toggles details;
  // the row's "Adjust" action opens the drawer WITH the form expanded.
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [adjustOpen, setAdjustOpen] = useState(false);
  // "Open JE-xxxx" in the drawer's chain panel re-targets the open drawer: it
  // then shows that entry, read by id from the detail endpoint (O-S84-1).
  // Toggling a row goes back to the row's own entry.
  const [targetId, setTargetId] = useState<string | null>(null);
  const { entry: target, reload: reloadTarget } = useEntryDetail(targetId);

  const toggleRow = (id: string) => {
    setTargetId(null);
    if (expandedId === id) {
      setExpandedId(null);
      setAdjustOpen(false);
    } else {
      setExpandedId(id);
      setAdjustOpen(false);
    }
  };
  const openAdjust = (id: string) => {
    setTargetId(null);
    setExpandedId(id);
    setAdjustOpen(true);
  };
  const openChainEntry = (id: string) => {
    setTargetId(id);
    setAdjustOpen(false);
  };
  // Every filter change goes back to page 1 and closes any open drawer.
  const resetView = () => {
    setPage(1);
    setExpandedId(null);
    setAdjustOpen(false);
    setTargetId(null);
  };
  const changeStatus = (value: string) => {
    setStatusFilter(value);
    setPage(1);
    setExpandedId(null);
    setTargetId(null);
  };
  const changeFrom = (value: string) => { setDateFrom(value); resetView(); };
  const changeTo = (value: string) => { setDateTo(value); resetView(); };
  const changeAccount = (id: string | null) => {
    setAccountId(id);
    setAccountNotice(null);
    resetView();
  };

  // The server refused the account id (400 "Invalid account."): clear the
  // filter and say so beside it. Until the unfiltered list has loaded the
  // table shows the loading state — a list is never shown as if it were
  // filtered, and the refusal never reads as a page error.
  const accountRefused = error === INVALID_ACCOUNT_DETAIL;
  if (accountRefused && accountId !== null) {
    setAccountId(null);
    setAccountNotice(INVALID_ACCOUNT_DETAIL);
    resetView();
  }
  // After a successful in-context post: collapse the drawer and refresh the list
  // so the new adjusting entry appears.
  const onPosted = () => {
    setExpandedId(null);
    setAdjustOpen(false);
    setTargetId(null);
    refetch();
  };

  return (
    <PageShell>
      <PageHeader
        title="Ledger"
        subtitle={`${clientName} · already posted & clean. Post adjustments where needed.`}
        wrap
        right={
          <div className="flex items-center gap-2">
            <select
              value={statusFilter}
              onChange={(e) => changeStatus(e.target.value)}
              className={selectCls}
              aria-label="Filter by status"
            >
              {REGISTRY_STATUS_OPTIONS.map((o) => (
                <option key={o.value || 'posted'} value={o.value}>{o.label}</option>
              ))}
            </select>
            <NewAdjustmentButton />
          </div>
        }
      />

      {/* Period, account filter and the general ledger export (S98 D16). */}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-gray-500">
          From
          <input type="date" value={dateFrom} onChange={(e) => changeFrom(e.target.value)} className={selectCls} />
        </label>
        <label className="flex items-center gap-2 text-sm text-gray-500">
          To
          <input type="date" value={dateTo} onChange={(e) => changeTo(e.target.value)} className={selectCls} />
        </label>
        <LedgerAccountFilter
          accounts={accountList.accounts}
          loading={accountList.loading}
          error={accountList.error}
          onRetry={accountList.refetch}
          value={accountId}
          onChange={changeAccount}
          notice={accountNotice}
        />
        <GeneralLedgerExport dateFrom={dateFrom || null} dateTo={dateTo || null} className="ml-auto" />
      </div>

      <div className="mt-6">
        {/* J1c-3a F-R6 (AM-446, 3): the list stays; the refresh after a change did not work. */}
        {refreshFailed && !isLoading && !error && (
          <p role="alert" className="mb-3 flex flex-wrap items-center gap-2 text-sm text-red-700">
            Could not refresh the list.
            <button type="button" onClick={reload} className="font-medium underline underline-offset-2">
              Try again
            </button>
          </p>
        )}
        {isLoading || accountRefused ? (
          <Skeleton />
        ) : error ? (
          <Card padding className="max-w-md">
            <p className="text-sm text-gray-700">{error}</p>
            <button
              type="button"
              onClick={refetch}
              className="mt-4 inline-flex items-center rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
            >
              Try again
            </button>
          </Card>
        ) : count === 0 ? (
          <Card padding className="text-center">
            <p className="text-sm text-gray-500">
              {anyFilterSet ? 'No entries match this filter.' : 'No posted entries yet.'}
            </p>
          </Card>
        ) : (
          <Card>
            <div ref={scrollerRef} className="overflow-x-auto" style={visibleStyle}>
            <div className="min-w-[48rem]">
            {/* Header row */}
            <div className={`${GRID} border-b border-gray-100 px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-gray-500`}>
              <span>Date</span>
              <span>Entry</span>
              <span>Description</span>
              <span className="justify-self-end">Amount</span>
              <span>Source</span>
              <span className="justify-self-end">Action</span>
            </div>

            <div className="divide-y divide-gray-50">
              {items.map((row) => {
                // Voided rows render muted + struck-through; the Source cell shows
                // a "Voided" badge and no Adjust affordance (W-S25-6).
                const voided = row.status === 'voided';
                const strike = voided ? 'line-through' : '';
                return (
                  <Fragment key={row.id}>
                    <div
                      onClick={() => toggleRow(row.id)}
                      className={`${GRID} cursor-pointer px-5 py-3.5 transition-colors hover:bg-gray-50 ${
                        expandedId === row.id ? 'bg-gray-50' : ''
                      } ${voided ? 'opacity-60' : ''}`}
                    >
                      <span className={`whitespace-nowrap text-[13.5px] text-gray-700 ${strike}`}>{fmtDate(row.entry_date)}</span>
                      <span className={`whitespace-nowrap text-[12.5px] text-gray-500 ${MONO} ${strike}`}>
                        {row.entry_number_display ?? ''}
                      </span>
                      <span className={`truncate text-[13.5px] text-gray-900 ${strike}`} title={row.description}>
                        {row.description}
                      </span>
                      <span className={`justify-self-end whitespace-nowrap text-[13.5px] text-gray-900 ${MONO} ${strike}`}>
                        {/* D-S85-18: a correction is totalled on its corrected
                            lines; any other entry keeps the served total. */}
                        {fmtMoney(effectiveTotal(row))}
                      </span>
                      <span>
                        {voided ? (
                          <StatusBadge variant="voided">Voided</StatusBadge>
                        ) : (
                          <>
                            <StatusBadge variant="neutral">{entrySourceLabel(row.source)}</StatusBadge>
                            {/* D-S84-4: an entry that is no longer plain
                                "Posted" says what it is — Corrected, Reversed
                                (info tone, as the drawer) or Reversal. */}
                            {entryDisplayStatus(row) !== 'posted' && (
                              <StatusBadge variant={entryDisplayStatus(row) === 'reversed' ? 'info' : 'neutral'}>
                                {entryStatusLabel(row)}
                              </StatusBadge>
                            )}
                          </>
                        )}
                      </span>
                      <span className="justify-self-end">
                        {/* D-S85-13: the shortcut is offered on the chain's
                            live entry only. */}
                        {!voided && isRevenueExpense(row) && canAct('accountant', row, 'adjust') ? (
                          <button
                            type="button"
                            onClick={(e) => { e.stopPropagation(); openAdjust(row.id); }}
                            className="text-[13px] font-medium text-[var(--color-primary)] hover:underline"
                          >
                            Adjust
                          </button>
                        ) : (
                          <span className="text-[13px] text-gray-300">—</span>
                        )}
                      </span>
                    </div>
                    {expandedId === row.id && (
                    <div data-pinned-panel className={PINNED_PANEL_CLS}>
                    {targetId === null ? (
                      <EntryDrawer
                        key={row.id}
                        row={row}
                        adjustOpen={adjustOpen}
                        onToggleAdjust={() => setAdjustOpen((v) => !v)}
                        onPosted={onPosted}
                        onVoided={refetch}
                        onOpenEntry={(ref) => openChainEntry(ref.id)}
                        lineProjects={projectsOn ? { accountOf, onChanged: reload } : undefined}
                      />
                    ) : target?.kind === 'ready' && target.row.id === targetId ? (
                      // Re-targeted: the same drawer, on the entry read by id.
                      <EntryDrawer
                        key={target.row.id}
                        row={target.row}
                        adjustOpen={adjustOpen}
                        onToggleAdjust={() => setAdjustOpen((v) => !v)}
                        onPosted={onPosted}
                        onVoided={refetch}
                        onOpenEntry={(ref) => openChainEntry(ref.id)}
                        lineProjects={projectsOn ? { accountOf, onChanged: () => { reloadTarget(); reload(); } } : undefined}
                      />
                    ) : target?.kind === 'error' ? (
                      <div className="border-b border-gray-100 bg-gray-50 px-5 py-3 text-[13px] text-red-600">
                        {target.message}
                      </div>
                    ) : (
                      <div className="border-b border-gray-100 bg-gray-50 px-5 py-4 text-[13px] text-gray-400">
                        Loading entry…
                      </div>
                    )}
                    </div>
                    )}
                  </Fragment>
                );
              })}
            </div>
            </div>
            </div>

            {showPager && (
              <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3">
                <span className="text-xs text-gray-500">{from}–{to} of {count}</span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPage(page - 1)}
                    disabled={page <= 1}
                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-transparent"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    onClick={() => setPage(page + 1)}
                    disabled={page * pageSize >= count}
                    className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:opacity-40 disabled:hover:bg-transparent"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </Card>
        )}

        {/* Immutability lock line (verbatim). */}
        <p className="mt-4 text-[12.5px] text-gray-400">{LOCK_LINE}</p>
      </div>
    </PageShell>
  );
};

// Keyed on the active org so switching client fully remounts the data-bearing
// subtree (fresh fetch under the new X-Org-Id). A multi-client accountant who
// has not chosen a client yet is prompted to pick one from the sidebar.
export const AccountantLedger: FC = () => {
  const { activeOrgId, needsSelection } = useOrgContext();
  if (needsSelection) {
    return (
      <PageShell>
        <PageHeader title="Ledger" subtitle="Choose a client from the sidebar to view their ledger." />
      </PageShell>
    );
  }
  return <LedgerInner key={activeOrgId ?? 'none'} />;
};

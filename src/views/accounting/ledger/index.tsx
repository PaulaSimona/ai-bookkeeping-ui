import { CSSProperties, FC, Fragment, ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { formatIsoDate } from '@/utils/dates';
import {
  useLedgerEntries,
  attributeEntry,
  LEDGER_TABS,
  LedgerTab,
  LedgerEntryRow,
  LedgerEntryLine,
} from '@/hooks/useLedgerEntries';
import { useCounterparties } from '@/hooks/useCounterparties';
import { useAllAccounts } from '@/hooks/useAllAccounts';
import { useOptionalOrgContext } from '@/context/OrgContext';
import { useProjectSettings } from '@/hooks/useProjectSettings';
import { type AssignResult } from '@/hooks/useUnassignedLines';
import { assignResultText, lineCategoryLabel } from '@/views/accounting/projects/AssignControls';
import { LineProjectEditor, lineName } from '@/views/accounting/projects/LineProjectEditor';
import {
  mayCarryCostCategory,
  mayChangeLineProject,
  type LineAccount,
} from '@/views/accounting/projects/lineRules';
import { canWriteProjects, SuccessMessage } from '@/views/accounting/projects/shared';
import { Card } from '@/components/t2/Card';
import { PageHeader } from '@/components/t2/PageHeader';
import { FilterChip } from '@/components/t2/FilterChip';
import { EntryChain } from '@/components/ledger/EntryChain';
import { GeneralLedgerExport } from '@/components/ledger/GeneralLedgerExport';
import { LedgerAccountFilter } from '@/components/ledger/LedgerAccountFilter';
import { INVALID_ACCOUNT_DETAIL } from '@/utils/ledgerFilters';
import { useEntryDetail } from '@/views/accountant/hooks/useAccountantLedger';
import {
  REGISTRY_STATUS_OPTIONS,
  canAct,
  effectiveTotals,
  isLiveEntry,
  entryDisplayStatus,
  entryStatusLabel,
  nonLiveNote,
  type EntryLinkSource,
  type EntryRef,
  type EntryStatusSource,
} from '@/utils/entryStatus';

// §14 14-C Tier 2 Ledger register (D-14C-3..5), restyled onto the t2/ language
// (s22 B3). Read-only: tab strip + filters over the org's journal entries, calm
// status badges, and a line drill-down on row expand with the entry's chain
// (O-S84-1). The one write is assigning a counterparty, on a live entry only
// (edit/reverse live on the accountant/staff surfaces). Own data layer — nothing
// imported from the Tier 1 / react-bootstrap component set.

// Display-only money formatting: the backend two-decimal STRINGS are the source
// of truth; Number() only hands a numeric to Intl. Never arithmetic in JS.
const CAD = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const fmtMoney = (v: string | null): string => (v == null || v === '' ? '' : CAD.format(Number(v)));

// entry_date is a calendar DATE — parsed locally (O-S68-21), never via new Date(iso).
const fmtDate = (iso: string): string => formatIsoDate(iso);

const MONO = 'font-[var(--font-family-mono)]';

const inputCls =
  'rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent transition';

const PageShell: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="min-h-screen bg-gray-50 text-gray-900">
    <div className="mx-auto max-w-5xl px-6 py-8">{children}</div>
  </div>
);

// Status badge (D-14C-3, D-S84-4): where the entry stands in its chain, as the
// registry resolved it — Posted, Corrected, Reversed or Reversal. The label
// comes from the shared rule module; this map only picks the colour. There is
// no "Needs review" badge: the list shows posted entries only, and a review
// flag on one is internal (the R6 exposure). Local pill — t2/StatusBadge is
// edit-forbidden.
const badgeFor = (row: EntryStatusSource): { label: string; cls: string } => {
  const label = entryStatusLabel(row);
  switch (entryDisplayStatus(row)) {
    case 'posted':
      return { label, cls: 'bg-emerald-50 text-emerald-700' };
    case 'reversed':
      return { label, cls: 'bg-blue-50 text-blue-700' };
    default:
      return { label, cls: 'bg-gray-100 text-gray-600' };
  }
};

const StatusBadge: FC<{ row: EntryStatusSource }> = ({ row }) => {
  const { label, cls } = badgeFor(row);
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${cls}`}>
      {label}
    </span>
  );
};

const Chevron: FC<{ open: boolean }> = ({ open }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"
    strokeWidth={2} stroke="currentColor"
    className={`h-4 w-4 text-gray-400 transition-transform ${open ? 'rotate-90' : ''}`}
  >
    <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
  </svg>
);

// What the expanded panel renders from: a list row, or — after "Open JE-xxxx"
// in the chain panel — the entry read by id from the detail endpoint. Both
// shapes satisfy it.
type PanelLine = Pick<
  LedgerEntryLine,
  | 'id' | 'account_id' | 'account_code' | 'account_name' | 'debit' | 'credit' | 'line_order'
  | 'reverses_line_id' | 'project_id' | 'project_name' | 'job_cost_category'
>;

interface PanelEntry extends EntryLinkSource {
  status: string;
  entry_number_display: string | null;
  counterparty?: { id: string; name: string } | null;
  lines: PanelLine[];
}

// Nested debit/credit sub-table (ACCT · ACCOUNT · DEBIT · CREDIT header band,
// mono figures). Ordering by line_order preserved.
// J1c-2 (D-J1C-4, R-J1C-7): while Projects is on, each line also shows its
// project and job cost category; the owner and the accountant may change them
// for one line of a live posted entry with the Unassigned page's picker. A
// reversing line is never offered (it carries its original's values, R9). Any
// other member reads. While Projects is off nothing of it shows (R-J1C-4).
// The table scrolls sideways at phone width.
// J1c-3a (AM-431 ruling 2): "Change" only on revenue, expense and 1200–1299
// lines, the six cost categories only where the account can carry one (F8);
// the editor sits below the lines' own scroller, in the panel pinned to the
// visible width (F5); the message after a success takes the focus (F11).
const LineDetail: FC<{
  lines: PanelLine[];
  showProjects: boolean;
  canChange: (line: PanelLine) => boolean;
  categoriesFor: (line: PanelLine) => boolean;
  onChanged: () => void;
}> = ({ lines, showProjects, canChange, categoriesFor, onChanged }) => {
  const ordered = [...lines].sort((a, b) => a.line_order - b.line_order);
  const [editing, setEditing] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const editingLine = showProjects ? ordered.find((l) => l.id === editing && canChange(l)) ?? null : null;
  const anyChangeable = showProjects && ordered.some(canChange);
  return (
    <div className="border-t border-gray-100 bg-gray-50 px-4 py-3">
      <div className="overflow-x-auto">
      <table className={`w-full text-xs ${showProjects ? 'min-w-[36rem]' : ''}`}>
        <thead>
          <tr className="text-[10px] font-semibold uppercase tracking-wider text-gray-400">
            <th className="py-1 pr-3 text-left">Acct</th>
            <th className="py-1 pr-3 text-left">Account</th>
            <th className="py-1 pl-3 text-right">Debit</th>
            <th className="py-1 pl-3 text-right">Credit</th>
            {showProjects && <th className="py-1 pl-3 text-left">Project</th>}
            {showProjects && <th className="py-1 pl-3 text-left">Job cost category</th>}
            {anyChangeable && <th className="py-1 pl-3"><span className="sr-only">Change</span></th>}
          </tr>
        </thead>
        <tbody>
          {ordered.map((l) => (
            <tr key={l.id} className="text-gray-600">
              <td className={`whitespace-nowrap py-1 pr-3 text-gray-500 ${MONO}`}>{l.account_code ?? ''}</td>
              <td className="py-1 pr-3">{l.account_name ?? ''}</td>
              <td className={`whitespace-nowrap py-1 pl-3 text-right tabular-nums ${MONO}`}>{fmtMoney(l.debit)}</td>
              <td className={`whitespace-nowrap py-1 pl-3 text-right tabular-nums ${MONO}`}>{fmtMoney(l.credit)}</td>
              {showProjects && <td className="py-1 pl-3">{l.project_name ?? 'No project'}</td>}
              {showProjects && <td className="py-1 pl-3">{lineCategoryLabel(l.job_cost_category)}</td>}
              {anyChangeable && (
                <td className="py-1 pl-3 text-right">
                  {canChange(l) && (
                    <button
                      type="button"
                      aria-label={`Change the project of ${lineName(l)}`}
                      className="font-medium text-[var(--color-primary)] hover:underline"
                      onClick={() => { setSaved(null); setEditing(l.id); }}
                    >
                      Change
                    </button>
                  )}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {saved && <SuccessMessage className="mt-2 px-3 py-2 text-xs">{saved}</SuccessMessage>}
      {editingLine && (
        <LineProjectEditor
          className="mt-3"
          line={editingLine}
          categories={categoriesFor(editingLine)}
          onDone={(result: AssignResult) => {
            setSaved(assignResultText(result));
            setEditing(null);
            onChanged();
          }}
          onGone={onChanged}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
};

// Counterparty chip (14-C-2b) — read-only neutral pill. Page-local; not the
// t2/ redesign component.
const CounterpartyChip: FC<{ name: string }> = ({ name }) => (
  <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-600">
    {name}
  </span>
);

// Assign control (D-14C2-6/-16): shown in the drill-down of an UNATTRIBUTED
// entry only. Picker is ACTIVE counterparties only (archived excluded per
// D-14C2-9/-17). Assign POSTs the attribution action; success refetches, and
// 409/400/404 detail messages surface verbatim. Page-local.
const AssignCounterpartyControl: FC<{ entryId: string; onAssigned: () => void }> = ({
  entryId, onAssigned,
}) => {
  const cp = useCounterparties({ archived: false });
  const [selected, setSelected] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Load all active counterparties for the picker (server clamps at 200).
  useEffect(() => {
    cp.setPageSize(200);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const assign = async () => {
    if (!selected) return;
    setSubmitting(true);
    setErr(null);
    try {
      const res = await attributeEntry(entryId, selected);
      if (res?.status === 200) {
        onAssigned();
      } else {
        setErr(res?.data?.detail ?? 'Could not assign counterparty.');
      }
    } catch (e: any) {
      setErr(e?.response?.data?.detail ?? 'Could not assign counterparty.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs text-gray-500">Assign counterparty</span>
      <select
        value={selected}
        onChange={(e) => setSelected(e.target.value)}
        className={`${inputCls} py-1.5`}
        aria-label="Select counterparty"
      >
        <option value="">Select…</option>
        {cp.items.map((c) => (
          <option key={c.id} value={c.id}>{c.name}</option>
        ))}
      </select>
      <button
        type="button"
        disabled={!selected || submitting}
        onClick={assign}
        className="rounded-lg bg-[var(--color-navy)] px-3 py-1.5 text-xs font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        {submitting ? 'Assigning…' : 'Assign'}
      </button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </div>
  );
};

// The expanded panel of one entry (O-S84-1, D-S85-13).
//   Counterparty (D-14C2-16: set-only-when-null v1): attributed → read-only
//   chip, no edit/clear. Unattributed → the Assign control, on the chain's LIVE
//   entry only; any other entry says how it is linked and where changes are
//   made instead.
//   Chain: the original and everything that later corrected, reversed or
//   restored it, with "Open JE-xxxx" for the live entry. Nothing renders for an
//   entry that was never corrected or reversed.
const EntryPanel: FC<{
  entry: PanelEntry;
  onAssigned: () => void;
  onOpenEntry: (ref: EntryRef) => void;
  // J1c-2: a line's project or category changed — read the entry again, the
  // panel stays open.
  onLinesChanged: () => void;
  // J1c-3a F8: the account of a line (type and code), from the org's account
  // list; undefined while the list is not known — then nothing is offered.
  accountOf: (accountId: string) => LineAccount | undefined;
}> = ({ entry, onAssigned, onOpenEntry, onLinesChanged, accountOf }) => {
  const note = nonLiveNote(entry);
  const { projectsOn } = useProjectSettings();
  const role = useOptionalOrgContext()?.activeRole ?? null;
  // Hidden for comfort only: the server decides every change (R-J1C-2).
  const mayChange = projectsOn && canWriteProjects(role) && entry.status === 'posted' && isLiveEntry(entry);
  const canChange = (line: PanelLine) =>
    mayChange && !line.reverses_line_id && mayChangeLineProject(accountOf(line.account_id));
  const categoriesFor = (line: PanelLine) => mayCarryCostCategory(accountOf(line.account_id));
  return (
    <>
      <div className="space-y-2 bg-gray-50 px-4 py-3">
        {entry.counterparty ? (
          <div className="flex items-center gap-2 text-xs">
            <span className="text-gray-500">Counterparty</span>
            <CounterpartyChip name={entry.counterparty.name} />
          </div>
        ) : canAct('owner', entry, 'assign_counterparty') ? (
          <AssignCounterpartyControl entryId={entry.id} onAssigned={onAssigned} />
        ) : (
          <div className="text-xs text-gray-500">No counterparty assigned.</div>
        )}
        {note && <p className="text-xs text-gray-500">{note}</p>}
      </div>
      <LineDetail
        key={entry.id}
        lines={entry.lines}
        showProjects={projectsOn}
        canChange={canChange}
        categoriesFor={categoriesFor}
        onChanged={onLinesChanged}
      />
      <EntryChain
        className="mx-4 my-3"
        chain={entry.chain}
        currentId={entry.id}
        liveEntry={entry.live_entry}
        truncated={entry.chain_truncated}
        onOpenEntry={onOpenEntry}
      />
    </>
  );
};

const LoadingSkeleton: FC = () => (
  <>
    <div className="h-8 w-40 animate-pulse rounded bg-gray-100" />
    <div className="mt-4 flex gap-2">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <div key={i} className="h-8 w-20 animate-pulse rounded-full bg-gray-100" />
      ))}
    </div>
    <div className="mt-6 overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <div key={i} className="flex items-center gap-4 border-b border-gray-50 px-4 py-3 last:border-0">
          <div className="h-4 w-24 animate-pulse rounded bg-gray-100" />
          <div className="h-4 w-16 animate-pulse rounded bg-gray-100" />
          <div className="h-4 flex-1 animate-pulse rounded bg-gray-100" />
          <div className="h-4 w-20 animate-pulse rounded bg-gray-100" />
        </div>
      ))}
    </div>
  </>
);

const ErrorState: FC<{ error: string; onRetry: () => void }> = ({ error, onRetry }) => (
  <div className="max-w-md rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
    <p className="text-sm text-gray-700">{error}</p>
    <button
      type="button"
      onClick={onRetry}
      className="mt-4 inline-flex items-center rounded-lg bg-gray-900 px-4 py-2 text-sm font-medium text-white hover:bg-gray-800"
    >
      Try again
    </button>
  </div>
);

const EmptyState: FC<{ filtered: boolean; onClear: () => void }> = ({ filtered, onClear }) => (
  <div className="rounded-2xl border border-gray-100 bg-white p-10 text-center shadow-sm">
    <p className="text-sm text-gray-500">
      {filtered ? 'No entries match these filters.' : 'No entries yet.'}
    </p>
    {filtered && (
      <button
        type="button"
        onClick={onClear}
        className="mt-4 inline-flex items-center rounded-lg border border-gray-200 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
      >
        Clear filters
      </button>
    )}
  </div>
);

export const LedgerRegister: FC = () => {
  const [activeTab, setActiveTab] = useState<LedgerTab | null>(null);
  const [statusFilter, setStatusFilter] = useState<string | null>(null);
  const [dateFrom, setDateFrom] = useState<string | null>(null);
  const [dateTo, setDateTo] = useState<string | null>(null);
  const [unattributed, setUnattributed] = useState(false);
  // Account filter (S98 D16 — R8, R9): the chosen account's id, sent as
  // ?account=. `accountNotice` is the server's "Invalid account." after it
  // refused an id and the filter was cleared.
  const [accountId, setAccountId] = useState<string | null>(null);
  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  // Every account of the org, inactive ones included: an entry on an account
  // that was later deactivated must still be findable.
  const activeOrgId = useOptionalOrgContext()?.activeOrgId ?? null;
  const accountList = useAllAccounts('owner', activeOrgId, { includeInactive: true });
  // J1c-3a F8: the same list says which lines may be given a project.
  const accountsById = useMemo(
    () => new Map(accountList.accounts.map((a) => [a.id, { type: a.type, code: a.code }])),
    [accountList.accounts],
  );
  const accountOf = (accountId: string): LineAccount | undefined => accountsById.get(accountId);
  const [expandedId, setExpandedRowId] = useState<string | null>(null);
  // "Open JE-xxxx" in the chain panel re-targets the expanded panel: it then
  // shows that entry, read by id from the detail endpoint (O-S84-1). Expanding
  // or collapsing a row goes back to the row's own entry.
  const [targetId, setTargetId] = useState<string | null>(null);
  const { entry: target, refetch: refetchTarget } = useEntryDetail(targetId);
  const setExpandedId = (id: string | null) => { setExpandedRowId(id); setTargetId(null); };
  // Column sort (O-S30-2). null = the server's default order (date-desc),
  // rendered byte-unchanged from today.
  const [sort, setSort] = useState<{ key: 'date' | 'entry_number'; dir: 'asc' | 'desc' } | null>(null);

  const { items, count, page, setPage, pageSize, isLoading, error, refetch } =
    useLedgerEntries({
      tab: activeTab ?? undefined,
      status: statusFilter ?? undefined,
      date_from: dateFrom ?? undefined,
      date_to: dateTo ?? undefined,
      unattributed,
      account: accountId ?? undefined,
    });

  // J1c-3a F5: the width of the table's visible part, so the open entry's panel
  // stays pinned in view while the table scrolls sideways at phone width.
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [visibleWidth, setVisibleWidth] = useState<number | null>(null);
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setVisibleWidth(el.clientWidth));
    observer.observe(el);
    setVisibleWidth(el.clientWidth);
    return () => observer.disconnect();
    // The table (and so the scroller) exists only once a non-empty list is in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, error, count]);

  // The server refused the account id (400 "Invalid account."): clear the
  // filter and say so beside it. Until the unfiltered list has loaded the
  // table shows the loading state — a list is never shown as if it were
  // filtered, and the refusal never reads as a page error.
  const accountRefused = error === INVALID_ACCOUNT_DETAIL;
  if (accountRefused && accountId !== null) {
    setAccountId(null);
    setAccountNotice(INVALID_ACCOUNT_DETAIL);
    setPage(1);
    setExpandedId(null);
  }

  const anyFilterSet =
    activeTab !== null || statusFilter !== null || !!dateFrom || !!dateTo || unattributed ||
    accountId !== null;

  // The hook does not auto-reset page when params change — every filter change
  // resets to page 1 (and collapses any open drill-down) so results stay truthful.
  const selectTab = (tab: LedgerTab | null) => { setActiveTab(tab); setPage(1); setExpandedId(null); };
  const changeStatus = (v: string) => { setStatusFilter(v || null); setPage(1); setExpandedId(null); };
  const changeFrom = (v: string) => { setDateFrom(v || null); setPage(1); setExpandedId(null); };
  const changeTo = (v: string) => { setDateTo(v || null); setPage(1); setExpandedId(null); };
  const toggleUnattributed = () => { setUnattributed((v) => !v); setPage(1); setExpandedId(null); };
  // Choosing an account starts from its whole history: the tab goes back to
  // "All" and the page to 1. Clearing it only drops the param.
  const changeAccount = (id: string | null) => {
    setAccountId(id); setAccountNotice(null);
    if (id !== null) setActiveTab(null);
    setPage(1); setExpandedId(null);
  };
  const clearFilters = () => {
    setActiveTab(null); setStatusFilter(null); setDateFrom(null); setDateTo(null);
    setUnattributed(false); setAccountId(null); setAccountNotice(null);
    setPage(1); setExpandedId(null);
  };

  // Sortable Date / Entry # (O-S30-2). The header caret reflects this even when
  // no explicit sort is set — the default view IS date-desc.
  const effectiveSort = sort ?? { key: 'date' as const, dir: 'desc' as const };

  // R-S30-B: CLIENT-SIDE sort of the FETCHED PAGE ONLY. For a multi-page org
  // this reorders just the current page, not the whole ledger — the future
  // backend `ordering` query param (R-S30-B) will make it whole-dataset. Until
  // then, `sort === null` renders the server order (date-desc) unchanged; the
  // sort runs only once the user picks a column. Entry # sorts NUMERICALLY;
  // null entry numbers sort last in both directions.
  const rows = useMemo(() => {
    if (sort === null) return items;
    const dir = sort.dir === 'asc' ? 1 : -1;
    return [...items].sort((a, b) => {
      if (sort.key === 'entry_number') {
        const na = a.entry_number;
        const nb = b.entry_number;
        if (na === null && nb === null) return 0;
        if (na === null) return 1;
        if (nb === null) return -1;
        return (na - nb) * dir;
      }
      const cmp = a.entry_date < b.entry_date ? -1 : a.entry_date > b.entry_date ? 1 : 0;
      return cmp * dir;
    });
  }, [items, sort]);

  const toggleSort = (key: 'date' | 'entry_number') => {
    setExpandedId(null);
    setSort((cur) => {
      const base = cur ?? { key: 'date' as const, dir: 'desc' as const };
      if (base.key === key) {
        return { key, dir: base.dir === 'asc' ? 'desc' : 'asc' };
      }
      // First explicit click on a column: date defaults desc (matches today),
      // entry # defaults ascending (natural numeric order).
      return { key, dir: key === 'date' ? 'desc' : 'asc' };
    });
  };

  const ariaSort = (key: 'date' | 'entry_number'): 'ascending' | 'descending' | 'none' =>
    effectiveSort.key === key ? (effectiveSort.dir === 'asc' ? 'ascending' : 'descending') : 'none';

  const showPager = count > pageSize;
  const from = count === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, count);

  return (
    <PageShell>
      <PageHeader
        title="Ledger"
        subtitle="Every transaction, posted by the AI bookkeeper. Read-only — corrections post as new entries."
      />

      {/* Tab strip */}
      <div className="mt-5 flex flex-wrap gap-2">
        <FilterChip active={activeTab === null} onClick={() => selectTab(null)}>All</FilterChip>
        {LEDGER_TABS.map((t) => (
          <FilterChip
            key={t.value}
            active={activeTab === t.value}
            onClick={() => selectTab(t.value)}
          >
            {t.label}
          </FilterChip>
        ))}
      </div>

      {/* Secondary filters */}
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <select
          value={statusFilter ?? ''}
          onChange={(e) => changeStatus(e.target.value)}
          className={inputCls}
          aria-label="Filter by status"
        >
          {/* The shared registry options (D-S84-4). "Posted" is the list's
              default and sends no status. */}
          {REGISTRY_STATUS_OPTIONS.map((o) => (
            <option key={o.value || 'posted'} value={o.value}>{o.label}</option>
          ))}
        </select>
        <label className="flex items-center gap-2 text-sm text-gray-500">
          From
          <input type="date" value={dateFrom ?? ''} onChange={(e) => changeFrom(e.target.value)} className={inputCls} />
        </label>
        <label className="flex items-center gap-2 text-sm text-gray-500">
          To
          <input type="date" value={dateTo ?? ''} onChange={(e) => changeTo(e.target.value)} className={inputCls} />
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
        {/* 14-C-2b (D-14C2-21): unattributed-only toggle. */}
        <FilterChip active={unattributed} onClick={toggleUnattributed}>Unassigned</FilterChip>
        {anyFilterSet && (
          <button
            type="button"
            onClick={clearFilters}
            className="text-sm font-medium text-[var(--color-primary)] hover:underline"
          >
            Clear filters
          </button>
        )}
        {/* General ledger export (S98 D16): the two dates above are its period. */}
        <GeneralLedgerExport dateFrom={dateFrom} dateTo={dateTo} className="ml-auto" />
      </div>

      <div className="mt-6">
        {isLoading || accountRefused ? (
          <LoadingSkeleton />
        ) : error ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : count === 0 ? (
          <EmptyState filtered={anyFilterSet} onClear={clearFilters} />
        ) : (
          <Card>
            <div
              ref={scrollerRef}
              className="overflow-x-auto"
              style={visibleWidth ? ({ '--ledger-visible': `${visibleWidth}px` } as CSSProperties) : undefined}
            >
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100 text-left text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                    <th className="w-6 px-4 py-3" />
                    <th className="px-4 py-3" aria-sort={ariaSort('date')}>
                      <button
                        type="button"
                        onClick={() => toggleSort('date')}
                        className="inline-flex items-center gap-1 uppercase tracking-wider transition-colors hover:text-gray-700"
                      >
                        Date
                        {effectiveSort.key === 'date' && (
                          <span aria-hidden="true">{effectiveSort.dir === 'asc' ? '▲' : '▼'}</span>
                        )}
                      </button>
                    </th>
                    <th className="px-4 py-3" aria-sort={ariaSort('entry_number')}>
                      <button
                        type="button"
                        onClick={() => toggleSort('entry_number')}
                        className="inline-flex items-center gap-1 uppercase tracking-wider transition-colors hover:text-gray-700"
                      >
                        Entry #
                        {effectiveSort.key === 'entry_number' && (
                          <span aria-hidden="true">{effectiveSort.dir === 'asc' ? '▲' : '▼'}</span>
                        )}
                      </button>
                    </th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3 text-right">Debits</th>
                    <th className="px-4 py-3 text-right">Credits</th>
                    <th className="px-4 py-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const open = expandedId === row.id;
                    // D-S85-18: a correction is totalled on its corrected
                    // lines; any other entry keeps the served totals.
                    const totals = effectiveTotals(row);
                    return (
                      <Fragment key={row.id}>
                        <tr
                          onClick={() => setExpandedId(open ? null : row.id)}
                          className="cursor-pointer border-b border-gray-50 transition-colors last:border-0 hover:bg-gray-50/60"
                        >
                          <td className="px-4 py-3"><Chevron open={open} /></td>
                          <td className="whitespace-nowrap px-4 py-3 text-gray-700">{fmtDate(row.entry_date)}</td>
                          <td className={`whitespace-nowrap px-4 py-3 text-xs text-gray-500 ${MONO}`}>{row.entry_number_display ?? ''}</td>
                          <td className="px-4 py-3 text-gray-900">
                            <span className="inline-flex flex-wrap items-center gap-2">
                              <span>{row.description}</span>
                              {/* Attributed → read-only name chip; unattributed → nothing. */}
                              {row.counterparty && <CounterpartyChip name={row.counterparty.name} />}
                            </span>
                          </td>
                          <td className={`whitespace-nowrap px-4 py-3 text-right tabular-nums text-gray-700 ${MONO}`}>{fmtMoney(totals.debits)}</td>
                          <td className={`whitespace-nowrap px-4 py-3 text-right tabular-nums text-gray-700 ${MONO}`}>{fmtMoney(totals.credits)}</td>
                          <td className="px-4 py-3"><StatusBadge row={row} /></td>
                        </tr>
                        {open && (
                          <tr>
                            <td colSpan={7} className="p-0">
                              {/* J1c-3a F5: pinned to the visible width, so the
                                  lines, the editor and Save stay in view. */}
                              <div data-pinned-panel className="sticky left-0 max-w-[var(--ledger-visible,100%)]">
                              {targetId === null ? (
                                <EntryPanel
                                  entry={row}
                                  onAssigned={() => { setExpandedId(null); refetch(); }}
                                  onOpenEntry={(ref) => setTargetId(ref.id)}
                                  onLinesChanged={refetch}
                                  accountOf={accountOf}
                                />
                              ) : (
                                <>
                                  {/* Re-targeted: the panel shows another entry
                                      of this row's chain. */}
                                  <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 bg-gray-50 px-4 py-2 text-xs text-gray-600">
                                    {target?.kind === 'ready' && target.row.id === targetId ? (
                                      <>
                                        <span className={`font-semibold text-gray-900 ${MONO}`}>
                                          {target.row.entry_number_display ?? '—'}
                                        </span>
                                        <span>{fmtDate(target.row.entry_date)}</span>
                                        <StatusBadge row={target.row} />
                                      </>
                                    ) : target?.kind === 'error' ? (
                                      <span className="text-red-600">{target.message}</span>
                                    ) : (
                                      <span className="text-gray-400">Loading entry…</span>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => setTargetId(null)}
                                      className="font-medium text-[var(--color-primary)] hover:underline"
                                    >
                                      Back to {row.entry_number_display ?? 'this entry'}
                                    </button>
                                  </div>
                                  {target?.kind === 'ready' && target.row.id === targetId && (
                                    <EntryPanel
                                      entry={target.row}
                                      onAssigned={() => { setExpandedId(null); refetch(); }}
                                      onOpenEntry={(ref) => setTargetId(ref.id)}
                                      onLinesChanged={() => { refetchTarget(); refetch(); }}
                                      accountOf={accountOf}
                                    />
                                  )}
                                </>
                              )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {showPager && (
              <div className="flex items-center justify-between border-t border-gray-100 px-4 py-3">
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
      </div>
    </PageShell>
  );
};

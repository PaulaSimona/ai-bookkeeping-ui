// EntryDrawer (Session-25 Phase F, O-S25-5) — the accountant JE drill-down.
// Expands inline under a ledger row: the entry's lines (read-only), a "View
// document" action for document-derived entries, and an in-context "Adjust this
// entry" that expands the SHARED AdjustmentForm seeded from this entry's accounts
// (original lines stay visible above the form). Posting is immutable-safe — an
// adjustment is a new balanced entry, never an edit. Tokens only, no hex.
import { type FC, useState } from 'react';
import { useSelector } from 'react-redux';
import { type RootState } from '@/store/store';
import { useToast } from '@/hooks/useToast';
import { StatusBadge } from '@/components/t2/StatusBadge';
import api from '@/utils/api';
import { AdjustmentForm, today } from '@/views/accountant/AdjustmentForm';
import { voidAdjustment } from '@/views/accountant/hooks/adjustmentApi';
import { type AccountantLedgerRow } from '@/views/accountant/hooks/useAccountantLedger';
import { formatIsoDate } from '@/utils/dates';
import { EntryChain } from '@/components/ledger/EntryChain';
import { type AssignResult } from '@/hooks/useUnassignedLines';
import { assignResultText, lineCategoryLabel } from '@/views/accounting/projects/AssignControls';
import { LineProjectEditor, lineName } from '@/views/accounting/projects/LineProjectEditor';
import { SuccessMessage } from '@/views/accounting/projects/shared';
import { type AccountOf, useLineProjectRules } from '@/views/accounting/projects/useLineProjectRules';
import {
  canAct,
  effectiveTotals,
  entryDisplayStatus,
  entrySourceLabel,
  entryStatusLabel,
  isOwnLine,
  isReversingLine,
  nonLiveNote,
  type EntryRef,
  type SourceLane,
} from '@/utils/entryStatus';

const CAD = new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' });
const fmtMoney = (v: string | null): string => (v == null || v === '' ? '' : CAD.format(Number(v)));
// entry_date is a calendar DATE — parsed locally (O-S68-21). fmtDateTime below
// formats voided_at, a real instant, and correctly keeps new Date(iso).
const fmtDate = (iso: string): string => formatIsoDate(iso);
const fmtDateTime = (iso: string): string =>
  new Date(iso).toLocaleString('en-CA', {
    year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
  });

const MONO = 'font-[var(--font-family-mono)] tabular-nums';

const statusVariant = (status: string): 'neutral' | 'info' | 'success' | 'voided' => {
  if (status === 'posted') return 'success';
  if (status === 'reversed') return 'info';
  if (status === 'voided') return 'voided';
  return 'neutral';
};

interface EntryDrawerProps {
  row: AccountantLedgerRow;
  adjustOpen: boolean;
  onToggleAdjust: () => void;
  onPosted: () => void; // adjust posted → refresh the list + collapse the drawer
  onVoided?: () => void; // void succeeded → refetch the list (drawer stays, shows voided)
  // S68 E3 (O-S68-30): the owner's report drill-down shares this drawer as a
  // READ surface — readOnly hides the accountant-only Adjust / Void actions
  // (the backend fences them anyway: can_post_adjustments is accountant-only).
  // Default false → the accountant ledger is byte-identical.
  readOnly?: boolean;
  // S69 E8 (O-S69-17): where "View document" fetches its signed URL from.
  // Absent → the owner-lane path below (byte-identical behaviour). A surface
  // whose caller cannot use the owner lane (the staff ledger) passes a builder
  // that returns null, and the button does not render at all.
  documentUrl?: (docId: string) => string | null;
  // UI2-U3 (O-S84-1): "Open JE-xxxx" in the chain panel. The PAGE owns the
  // read — it re-targets this drawer through its lane's detail endpoint.
  // Absent → the live entry is named but not linked.
  onOpenEntry?: (entry: EntryRef) => void;
  // S98 P1d (P-7): how the source badge names a staff source. Absent → the
  // customer label ("Correction"); a staff surface passes "staff".
  lane?: SourceLane;
  // J1c-3a (AM-431 F9): the accountant's ledger wires in each line's project
  // and job cost category, with "Change" under the client ledger's rules
  // (projects/useLineProjectRules). Absent — the staff ledgers, the owner's
  // report drill-down — none of it shows. Present, it shows only while
  // Projects is on. `accountOf` gives a line's account (type and code) from
  // the org's account list, undefined while it is not known; `onChanged`
  // reads the entry again after a change or a line gone.
  lineProjects?: LineProjectsWiring;
}

type DrawerLine = AccountantLedgerRow['lines'][number];
type DrawerTotals = ReturnType<typeof effectiveTotals>;
type LineProjectsWiring = { accountOf: AccountOf; onChanged: () => void };

// The lines box as it has always been (every drawer without the projects).
const PlainLines: FC<{ orderedLines: DrawerLine[]; totals: DrawerTotals }> = ({ orderedLines, totals }) => (
  <div className="mt-3 overflow-hidden rounded-xl border border-gray-100 bg-white">
    <div className="grid grid-cols-[1fr_140px_140px] gap-3 border-b border-gray-100 px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
      <span>Account</span>
      <span className="justify-self-end">Debit</span>
      <span className="justify-self-end">Credit</span>
    </div>
    <div className="divide-y divide-gray-50">
      {orderedLines.map((l) => (
        <div key={l.id} className="grid grid-cols-[1fr_140px_140px] items-start gap-3 px-4 py-2.5">
          <span className="text-[13px] text-gray-800">
            <span className={`text-gray-500 ${MONO}`}>{l.account_code ?? ''}</span>
            {l.account_code ? ' · ' : ''}
            {l.account_name ?? ''}
            {/* A line that reverses a line of the corrected entry — not
                part of this entry's own total. */}
            {isReversingLine(l) && (
              <span className="ml-2 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10.5px] font-medium text-gray-500">
                reversing
              </span>
            )}
            {l.description ? (
              <span className="mt-0.5 block text-[11.5px] text-gray-400">{l.description}</span>
            ) : null}
          </span>
          <span className={`justify-self-end text-[13px] text-gray-800 ${MONO}`}>{fmtMoney(l.debit)}</span>
          <span className={`justify-self-end text-[13px] text-gray-800 ${MONO}`}>{fmtMoney(l.credit)}</span>
        </div>
      ))}
    </div>
    {/* Totals row — is_balanced is a backend invariant; not recomputed here.
        A correction shows the totals of its corrected lines (D-S85-18). */}
    <div className="grid grid-cols-[1fr_140px_140px] gap-3 border-t border-gray-100 bg-gray-50 px-4 py-2.5 text-[12px] font-semibold text-gray-600">
      <span className="justify-self-start">
        {totals.effective ? 'Total (excluding reversing lines)' : 'Total'}
      </span>
      <span className={`justify-self-end text-gray-900 ${MONO}`}>{fmtMoney(totals.debits)}</span>
      <span className={`justify-self-end text-gray-900 ${MONO}`}>{fmtMoney(totals.credits)}</span>
    </div>
  </div>
);

// J1c-3a (F9): the accountant's ledger. While Projects is on, the lines as a
// table with each line's project and job cost category, in their own sideways
// scroller, and "Change" under the client ledger's rules
// (projects/useLineProjectRules). The one-line editor sits below the scroller
// (F5); the message after a success takes the focus (F11). While Projects is
// off, the plain lines box.
const ProjectAwareLines: FC<{
  row: AccountantLedgerRow;
  orderedLines: DrawerLine[];
  totals: DrawerTotals;
  lineProjects: LineProjectsWiring;
}> = ({ row, orderedLines, totals, lineProjects }) => {
  const projectRules = useLineProjectRules(row, lineProjects.accountOf);
  const [editingLineId, setEditingLineId] = useState<string | null>(null);
  const [lineSaved, setLineSaved] = useState<string | null>(null);
  if (!projectRules.showProjects) return <PlainLines orderedLines={orderedLines} totals={totals} />;
  const editingLine = orderedLines.find((l) => l.id === editingLineId && projectRules.canChange(l)) ?? null;
  const anyChangeable = orderedLines.some(projectRules.canChange);
  return (
    <>
      <div className="mt-3 rounded-xl border border-gray-100 bg-white">
        <div data-lines-scroller className="overflow-x-auto">
          <table className="w-full min-w-[42rem] text-[13px]">
            <thead>
              <tr className="border-b border-gray-100 text-[10px] font-semibold uppercase tracking-wider text-gray-400">
                <th className="px-4 py-2 text-left font-semibold">Account</th>
                <th className="px-3 py-2 text-right font-semibold">Debit</th>
                <th className="px-3 py-2 text-right font-semibold">Credit</th>
                <th className="px-3 py-2 text-left font-semibold">Project</th>
                <th className="px-3 py-2 text-left font-semibold">Job cost category</th>
                {anyChangeable && <th className="px-4 py-2"><span className="sr-only">Change</span></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {orderedLines.map((l) => (
                <tr key={l.id} data-testid={`entry-line-${l.account_name ?? ''}`} className="align-top">
                  <td className="px-4 py-2.5 text-gray-800">
                    <span className={`text-gray-500 ${MONO}`}>{l.account_code ?? ''}</span>
                    {l.account_code ? ' · ' : ''}
                    <span>{l.account_name ?? ''}</span>
                    {isReversingLine(l) && (
                      <span className="ml-2 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10.5px] font-medium text-gray-500">
                        reversing
                      </span>
                    )}
                    {l.description ? (
                      <span className="mt-0.5 block text-[11.5px] text-gray-400">{l.description}</span>
                    ) : null}
                  </td>
                  <td className={`whitespace-nowrap px-3 py-2.5 text-right text-gray-800 ${MONO}`}>{fmtMoney(l.debit)}</td>
                  <td className={`whitespace-nowrap px-3 py-2.5 text-right text-gray-800 ${MONO}`}>{fmtMoney(l.credit)}</td>
                  <td className="px-3 py-2.5 text-gray-700">{l.project_name ?? 'No project'}</td>
                  <td className="px-3 py-2.5 text-gray-700" data-cell="category">{lineCategoryLabel(l.job_cost_category)}</td>
                  {anyChangeable && (
                    <td className="px-4 py-2.5 text-right">
                      {projectRules.canChange(l) && (
                        <button
                          type="button"
                          aria-label={`Change the project of ${lineName(l)}`}
                          className="font-medium text-[var(--color-primary)] hover:underline"
                          onClick={() => { setLineSaved(null); setEditingLineId(l.id); }}
                        >
                          Change
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-gray-100 bg-gray-50 text-[12px] font-semibold text-gray-600">
                <td className="px-4 py-2.5">
                  {totals.effective ? 'Total (excluding reversing lines)' : 'Total'}
                </td>
                <td className={`whitespace-nowrap px-3 py-2.5 text-right text-gray-900 ${MONO}`}>{fmtMoney(totals.debits)}</td>
                <td className={`whitespace-nowrap px-3 py-2.5 text-right text-gray-900 ${MONO}`}>{fmtMoney(totals.credits)}</td>
                <td colSpan={anyChangeable ? 3 : 2} />
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      {lineSaved && <SuccessMessage className="mt-2 px-3 py-2 text-xs">{lineSaved}</SuccessMessage>}
      {editingLine && (
        <LineProjectEditor
          className="mt-3"
          line={editingLine}
          categories={projectRules.categoriesFor(editingLine)}
          onDone={(result: AssignResult) => {
            setLineSaved(assignResultText(result));
            setEditingLineId(null);
            lineProjects.onChanged();
          }}
          onGone={() => lineProjects.onChanged()}
          onClose={() => setEditingLineId(null)}
        />
      )}
    </>
  );
};

const defaultDocumentUrl = (docId: string): string =>
  `/api/accounting/documents/${docId}/file-url/`;

export const EntryDrawer: FC<EntryDrawerProps> = ({
  row, adjustOpen, onToggleAdjust, onPosted, onVoided, readOnly = false,
  documentUrl = defaultDocumentUrl, onOpenEntry, lane = 'customer', lineProjects,
}) => {
  const docUrl = row.source_document_id == null ? null : documentUrl(String(row.source_document_id));
  const { showToast } = useToast();
  // Current user id from the /me-backed store (O-S26-2 exposes user.id). The store
  // already retains the whole /me payload, so no store change is needed.
  const currentUserId = useSelector(
    (s: RootState) => s.auth.user?.user?.id ?? s.auth.user?.id ?? null,
  );
  const orderedLines = [...row.lines].sort((a, b) => a.line_order - b.line_order);
  // D-S85-18: an entry holding both reversing and corrected lines (a one-entry
  // correction) is totalled on its corrected lines; any other entry keeps the
  // totals the server sent.
  const totals = effectiveTotals(row);


  // Void state. voidedInfo is set locally on a successful void so the drawer shows
  // the voided state immediately (the list also refetches via onVoided). A row that
  // is ALREADY voided (a detail read can return one) is voided from the start.
  const [voidedInfo, setVoidedInfo] = useState<{ voided_at: string | null; void_reason: string } | null>(null);
  const isVoided = row.status === 'voided' || voidedInfo !== null;
  const voidedAt = voidedInfo?.voided_at ?? row.voided_at ?? null;
  const voidReason = voidedInfo?.void_reason ?? row.void_reason ?? '';

  // D-S85-13: Adjust and Void are offered on the chain's LIVE entry only. An
  // entry that was corrected or reversed, and a reversal entry, say how they
  // are linked instead, and the chain panel links to the live entry.
  const canAdjust = !readOnly && !isVoided && canAct('accountant', row, 'adjust');
  const standingNote = isVoided ? null : nonLiveNote(row);

  // Author-gated Void affordance (O-S26-2) — mirrors, never replaces, the backend
  // author-equality fence. Shown ONLY when the entry is a posted accountant
  // adjustment authored by the current user; absent otherwise (never disabled).
  const canVoid =
    !readOnly &&
    !isVoided &&
    canAct('accountant', row, 'void') &&
    row.status === 'posted' &&
    row.source === 'accountant_adjustment' &&
    currentUserId != null &&
    row.created_by === currentUserId;

  const [confirmingVoid, setConfirmingVoid] = useState(false);
  const [reason, setReason] = useState('');
  const [voiding, setVoiding] = useState(false);
  const [voidError, setVoidError] = useState<string | null>(null);

  const submitVoid = async () => {
    if (!reason.trim() || voiding) return;
    setVoiding(true);
    setVoidError(null);
    try {
      const res = await voidAdjustment(row.id, reason.trim());
      if (res?.status === 200) {
        setVoidedInfo({
          voided_at: res.data?.voided_at ?? null,
          void_reason: res.data?.void_reason ?? reason.trim(),
        });
        setConfirmingVoid(false);
        showToast({
          title: 'Entry voided',
          message: 'It no longer affects balances or reports.',
          variant: 'success',
        });
        onVoided?.();
      } else {
        // Backend's stable message (incl. the 403 author-equality text) verbatim.
        setVoidError(res?.data?.detail ?? 'The entry could not be voided.');
      }
    } catch (e: any) {
      setVoidError(e?.response?.data?.detail ?? 'The entry could not be voided.');
    } finally {
      setVoiding(false);
    }
  };

  // View document (O-S25-5): fetch the short-lived signed URL ON CLICK — never
  // prefetched — then open it in a detached new tab. Mirrors the owner
  // DocumentStatusList action.
  const viewDocument = async () => {
    if (docUrl == null) return;
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    try {
      const res = await api.get(docUrl);
      const url = res?.status === 200 ? res.data?.url : null;
      if (url) {
        if (tab) tab.location.href = url;
        else window.open(url, '_blank', 'noopener,noreferrer');
      } else {
        if (tab) tab.close();
        showToast({
          title: 'Could not open document',
          message: res?.data?.detail ?? 'Please try again in a moment.',
          variant: 'danger',
        });
      }
    } catch (e: any) {
      if (tab) tab.close();
      showToast({
        title: 'Could not open document',
        message: e?.response?.data?.detail ?? 'Please try again in a moment.',
        variant: 'danger',
      });
    }
  };

  // The adjustment form is seeded from the entry's OWN lines only — the ones
  // whose reverses_line_id is null (D-S85-18). A correction also holds the
  // lines reversing the entry it corrected; those are not its content and are
  // never offered as rows. An ordinary entry seeds every line.
  // Code and name ride along so an account that is no longer active still shows
  // in the seeded adjustment row.
  const seedAccounts = orderedLines.filter(isOwnLine).map((l) => ({
    id: l.account_id,
    code: l.account_code ?? '—',
    name: l.account_name ?? '',
  }));
  const seedMemo = `Adjustment re ${row.entry_number_display ?? 'entry'}`;

  return (
    <div className="border-b border-gray-100 bg-gray-50 px-5 py-4">
      {/* Header — the entry number is struck through once voided. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <span className={`text-[13px] font-semibold text-gray-900 ${MONO} ${isVoided ? 'line-through text-gray-400' : ''}`}>
          {row.entry_number_display ?? '—'}
        </span>
        <span className="text-gray-300">·</span>
        <span className="text-[13px] text-gray-600">{fmtDate(row.entry_date)}</span>
        <span className="text-gray-300">·</span>
        <StatusBadge variant="neutral">{entrySourceLabel(row.source, lane)}</StatusBadge>
        {/* D-S84-4: the registry's display status — Posted, Corrected, Reversed
            (info tone) or Reversal — labelled by the shared rule module. No
            review flag is ever shown here. */}
        <StatusBadge variant={statusVariant(isVoided ? 'voided' : entryDisplayStatus(row))}>
          {isVoided ? 'Voided' : entryStatusLabel(row)}
        </StatusBadge>
      </div>

      {/* Voided metadata — shown for an already-voided row or right after voiding. */}
      {isVoided && (
        <div className="mt-3 rounded-xl bg-gray-100 px-4 py-3 text-[12.5px] text-gray-500">
          Voided{voidedAt ? ` on ${fmtDateTime(voidedAt)}` : ''}. Removed from balances
          and reports; retained in the audit trail.
          {voidReason ? (
            <span className="mt-1 block text-gray-600">Reason: {voidReason}</span>
          ) : null}
        </div>
      )}

      {/* Lines table (read-only). J1c-3a (F9): while the page wires in the
          projects (and Projects is on), the same lines with the Project and
          Job cost category columns; otherwise unchanged. */}
      {lineProjects ? (
        <ProjectAwareLines row={row} orderedLines={orderedLines} totals={totals} lineProjects={lineProjects} />
      ) : (
        <PlainLines orderedLines={orderedLines} totals={totals} />
      )}

      {/* Entry description */}
      {row.description ? (
        <p className="mt-2 text-[13px] text-gray-600">{row.description}</p>
      ) : null}

      {/* D-S85-13: a non-live entry says how it is linked and where changes
          are made, in place of the actions it does not offer. */}
      {standingNote && <p className="mt-2 text-[12.5px] text-gray-500">{standingNote}</p>}

      {/* O-S84-1: the entry's chain — the original and everything that later
          corrected, reversed or restored it — with a link to the live entry.
          Nothing renders for an entry that was never corrected or reversed. */}
      <EntryChain
        className="mt-3"
        chain={row.chain}
        currentId={row.id}
        liveEntry={row.live_entry}
        truncated={row.chain_truncated}
        onOpenEntry={onOpenEntry}
      />

      {/* Actions — View document whenever the documentUrl builder yields a
          path (O-S69-17); Adjust/Void only on a non-voided LIVE entry (Void
          only for the author of a posted adjustment). */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {docUrl != null && (
          <button
            type="button"
            onClick={viewDocument}
            className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] font-medium text-gray-700 transition-colors hover:bg-gray-50"
          >
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor" className="h-4 w-4">
              <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
              <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
            </svg>
            View document
          </button>
        )}
        {canAdjust && (
          <button
            type="button"
            onClick={onToggleAdjust}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--color-navy)] px-3 py-1.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-90"
          >
            {adjustOpen ? 'Hide adjustment' : 'Adjust this entry'}
          </button>
        )}
        {canVoid && !confirmingVoid && (
          <button
            type="button"
            onClick={() => { setConfirmingVoid(true); setVoidError(null); }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-[13px] font-semibold text-red-600 transition-colors hover:bg-red-50"
          >
            Void entry
          </button>
        )}
      </div>

      {/* Void confirm panel (house pattern — no browser confirm()). */}
      {confirmingVoid && (
        <div className="mt-3 rounded-xl border border-red-200 bg-red-50/60 p-4">
          <div className="text-[13px] font-semibold text-gray-900">
            Void {row.entry_number_display ?? 'this entry'}
          </div>
          <p className="mt-1 text-[12.5px] leading-relaxed text-gray-600">
            Voiding removes this entry from balances and reports and from this
            list. It stays in the audit trail. This cannot be undone.
          </p>
          <label className="mt-3 block text-[12px] font-medium text-gray-700">Reason</label>
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            maxLength={500}
            rows={3}
            placeholder="Why is this entry being voided?"
            className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent transition"
          />
          <div className="mt-1 text-right text-[11px] text-gray-400">{reason.length}/500</div>

          {voidError && <p className="mt-1 text-sm text-red-600">{voidError}</p>}

          <div className="mt-3 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => { setConfirmingVoid(false); setVoidError(null); }}
              className="rounded-lg border border-gray-200 bg-white px-4 py-2 text-[13px] font-medium text-gray-600 transition-colors hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={submitVoid}
              disabled={!reason.trim() || voiding}
              className="rounded-lg bg-red-600 px-5 py-2 text-[13px] font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {voiding ? 'Voiding…' : 'Void entry'}
            </button>
          </div>
        </div>
      )}

      {/* In-context adjust — the shared form, seeded from this entry's accounts
          (amounts blank). Absent once the entry is voided, and on any entry
          that is not the live one. */}
      {adjustOpen && canAdjust && (
        <div className="mt-4">
          <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-wider text-gray-500">
            New adjusting entry
          </div>
          <AdjustmentForm
            key={row.id}
            seedAccounts={seedAccounts}
            initialMemo={seedMemo}
            initialDate={today()}
            onPosted={onPosted}
            onCancel={onToggleAdjust}
          />
        </div>
      )}
    </div>
  );
};

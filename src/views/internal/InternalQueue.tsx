import { type FC, useState } from 'react';
import {
  useReviewQueue,
  approveEntry,
  rejectCorrect,
  type ReviewEntry,
  type RejectCorrectPayload,
} from '@/hooks/useInternalReview';
import {
  PageContainer,
  SectionCard,
  Pill,
  CenteredSpinner,
  ConfirmModal,
  EmptyState,
  ErrorBanner,
  PrimaryButton,
  SecondaryButton,
  Toast,
  useToast,
  formatMoney,
  formatAge,
  humanizeCode,
} from '@/components/internal/ui';
import { RemediationRefusalView } from '@/components/internal/StaffEntryActions';
import { entrySourceLabel } from '@/utils/entryStatus';
import {
  REMEDIATION_REASON_MAX,
  dismissDuplicateDocument,
  remediationSummary,
  type RemediationRefusal,
} from '@/hooks/useStaffResolution';
import { RejectCorrectEditor } from './RejectCorrectEditor';
import {
  DOCUMENT_TOTAL_LABEL,
  DRAFT_DEBITS_LABEL,
  FOREIGN_STEPS,
  FOREIGN_STEPS_INTRO,
  FOREIGN_STEPS_WARNING,
  FOREIGN_BANK_NOTE,
  NO_DOCUMENT_TOTAL,
  TOTALS_DIFFER,
  checkTotals,
  isForeignDraft,
  queueReasonLabel,
} from './queueTotals';

const confidencePct = (c: ReviewEntry['confidence']): string => {
  if (c == null || c === '') return '—';
  const n = typeof c === 'number' ? c : Number(c);
  if (Number.isNaN(n)) return String(c);
  return `${Math.round(n * 100)}%`;
};

const entryTitle = (e: ReviewEntry): string =>
  e.description?.trim() || e.entry_number || `Entry ${e.id.slice(0, 8)}`;

type Mode = 'view' | 'confirmApprove' | 'reject' | 'dismiss';

// FX-UI item 6: "113.00 CAD" (the currency only when the document gave one).
const documentTotalText = (e: ReviewEntry): string =>
  `${formatMoney(e.document_total)}${e.document_currency ? ` ${e.document_currency}` : ''}`;

const linkCls = 'text-[#4DA6FF] hover:text-white underline underline-offset-2';

/**
 * FX-UI item 7 (AM-112, AM-116 #4): on every document draft, whatever its
 * routing reason, the document's total and the draft's debits side by side,
 * with a note when they differ (not on a foreign document). A note, never a
 * block: Approve and Reject & correct are unchanged. Beside them, the other
 * open items the row carries that the panel does not already show (the
 * suspected duplicate and the agent rationale have their own blocks).
 */
const DocumentTotals: FC<{ entry: ReviewEntry }> = ({ entry }) => {
  const check = checkTotals(entry);
  const bank = entry.possible_bank_draft_txn_summary;
  const hasRelated = entry.related_document_id != null;
  return (
    <div data-testid="document-totals">
      <div className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <div className="text-[11px] uppercase tracking-wide text-white/30">
            {DOCUMENT_TOTAL_LABEL}
          </div>
          <div className="text-white/80">
            {check === 'no_total' ? NO_DOCUMENT_TOTAL : documentTotalText(entry)}
          </div>
        </div>
        <div>
          <div className="text-[11px] uppercase tracking-wide text-white/30">
            {DRAFT_DEBITS_LABEL}
          </div>
          <div className="text-white/80">{formatMoney(entry.total_debits)}</div>
        </div>
      </div>
      {check === 'differ' && <p className="mt-2 text-sm text-amber-200/90">{TOTALS_DIFFER}</p>}
      {(hasRelated || bank) && (
        <ul className="mt-2 space-y-1 text-sm text-white/70">
          {hasRelated && (
            <li>
              Related document:{' '}
              {entry.related_document_url ? (
                <a href={entry.related_document_url} target="_blank" rel="noreferrer" className={linkCls}>
                  {entry.related_document_name ?? `document ${entry.related_document_id}`}
                </a>
              ) : (
                entry.related_document_name ?? `document ${entry.related_document_id}`
              )}
            </li>
          )}
          {bank && (
            <li>
              {`May belong to a waiting bank entry: ${formatMoney(bank.amount)}${
                bank.currency ? ` ${bank.currency}` : ''
              }${bank.date ? ` on ${bank.date}` : ''}${
                bank.counterparty_name ? ` (${bank.counterparty_name})` : ''
              }`}
            </li>
          )}
        </ul>
      )}
    </div>
  );
};

/** AM-125 D5, verbatim, beside a draft held as foreign_currency. */
const ForeignSteps: FC = () => (
  <div
    data-testid="foreign-steps"
    className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-sm text-amber-100 space-y-1"
  >
    <p>{FOREIGN_STEPS_INTRO}</p>
    {FOREIGN_STEPS.map((step) => (
      <p key={step}>{step}</p>
    ))}
    <p className="font-medium">{FOREIGN_STEPS_WARNING}</p>
  </div>
);

/** AM-130 D6, verbatim, beside a foreign_currency draft with no document. */
const ForeignBankNote: FC = () => (
  <div
    data-testid="foreign-bank-note"
    className="rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-sm text-amber-100"
  >
    <p>{FOREIGN_BANK_NOTE}</p>
  </div>
);

const dismissFieldCls =
  'w-full rounded-md bg-[#0f172a] border border-white/15 px-2 py-1.5 text-sm text-white ' +
  'placeholder-white/30 focus:outline-none focus:ring-1 focus:ring-[#0066FF]';

const DetailPane: FC<{
  entry: ReviewEntry;
  onResolved: () => void;
  onClose: () => void;
  notify: (m: string, t: 'success' | 'error') => void;
}> = ({ entry, onResolved, onClose, notify }) => {
  const [mode, setMode] = useState<Mode>('view');
  const [submitting, setSubmitting] = useState(false);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);

  const doApprove = async () => {
    setSubmitting(true);
    setErrorDetail(null);
    const res = await approveEntry(entry.id);
    setSubmitting(false);
    if (res.ok) {
      notify('Entry approved and posted.', 'success');
      onResolved();
    } else {
      setErrorDetail(res.errorDetail ?? 'Approval failed.');
      setMode('view');
    }
  };

  const doReject = async (payload: RejectCorrectPayload) => {
    setSubmitting(true);
    setErrorDetail(null);
    const res = await rejectCorrect(entry.id, payload);
    setSubmitting(false);
    if (res.ok) {
      notify('Entry posted with your corrections.', 'success');
      onResolved();
    } else {
      setErrorDetail(res.errorDetail ?? 'Reject & correct failed.');
    }
  };

  // Dismiss duplicate (D-S84-7 / D-S85-14): offered on a draft whose document
  // is flagged as a suspected duplicate. It rejects the DOCUMENT as a
  // duplicate, which takes its draft out of the queue.
  const flaggedDocumentId =
    entry.suspected_duplicate_of_id != null ? entry.source_document_id : null;
  const documentLabel = entry.source_document_name ?? `document ${entry.source_document_id ?? ''}`;
  const suspectedLabel =
    entry.suspected_duplicate_of_name ?? `document ${entry.suspected_duplicate_of_id ?? ''}`;
  const [dismissReason, setDismissReason] = useState('');
  const [confirmingDismiss, setConfirmingDismiss] = useState(false);
  const [refusal, setRefusal] = useState<RemediationRefusal | null>(null);

  const doDismiss = async () => {
    if (flaggedDocumentId == null) return;
    setSubmitting(true);
    setRefusal(null);
    const res = await dismissDuplicateDocument(flaggedDocumentId, dismissReason.trim());
    setSubmitting(false);
    setConfirmingDismiss(false);
    if (res.ok) {
      notify(remediationSummary(res.result), 'success');
      onResolved();
    } else {
      setRefusal(res.refusal);
    }
  };

  return (
    <SectionCard
      title={entryTitle(entry)}
      description={`${entry.org_name ?? '—'} · ${entry.entry_number ?? '—'} · ${entry.entry_date ?? '—'}`}
      actions={
        <button onClick={onClose} className="text-white/40 hover:text-white text-sm" title="Close">
          ✕
        </button>
      }
    >
      <div className="space-y-5">
        {/* Immutable AI draft summary */}
        <div className="grid grid-cols-2 gap-3 text-sm">
          <div>
            <div className="text-[11px] uppercase tracking-wide text-white/30">Source</div>
            <div className="text-white/80">{entrySourceLabel(entry.source ?? '', 'staff')}</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wide text-white/30">Routing reason</div>
            <div className="text-white/80">{queueReasonLabel(entry.routing_reason)}</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wide text-white/30">Confidence</div>
            <div className="text-white/80">{confidencePct(entry.confidence)}</div>
          </div>
          <div>
            <div className="text-[11px] uppercase tracking-wide text-white/30">Status</div>
            <div className="text-white/80">{humanizeCode(entry.status)}</div>
          </div>
        </div>

        {entry.agent_rationale && (
          <div>
            <div className="text-[11px] uppercase tracking-wide text-white/30 mb-1">
              Agent rationale
            </div>
            <p className="text-sm text-white/70 whitespace-pre-wrap">{entry.agent_rationale}</p>
          </div>
        )}

        {/* Immutable draft lines */}
        <div>
          <div className="text-[11px] uppercase tracking-wide text-white/30 mb-1">Draft lines</div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-white/30">
                  <th className="py-1 pr-3 font-medium">Code</th>
                  <th className="py-1 pr-3 font-medium">Account</th>
                  <th className="py-1 px-3 font-medium text-right">Debit</th>
                  <th className="py-1 px-3 font-medium text-right">Credit</th>
                </tr>
              </thead>
              <tbody>
                {entry.lines.map((l) => (
                  <tr key={l.id} className="border-t border-white/5">
                    <td className="py-1.5 pr-3 font-mono text-white/70">{l.account_code ?? '—'}</td>
                    <td className="py-1.5 pr-3 text-white/70">{l.account_name ?? '—'}</td>
                    <td className="py-1.5 px-3 text-right text-white/80">{formatMoney(l.debit)}</td>
                    <td className="py-1.5 px-3 text-right text-white/80">{formatMoney(l.credit)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-white/10 font-medium">
                  <td className="py-1.5 pr-3" colSpan={2}>
                    Total
                  </td>
                  <td className="py-1.5 px-3 text-right">{formatMoney(entry.total_debits)}</td>
                  <td className="py-1.5 px-3 text-right">{formatMoney(entry.total_credits)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {entry.source_document_id != null && <DocumentTotals entry={entry} />}

        {/* AM-130 #2: the four steps only beside a document draft; a foreign
            bank line gets D6 instead. */}
        {isForeignDraft(entry) &&
          (entry.source_document_id != null ? <ForeignSteps /> : <ForeignBankNote />)}

        {entry.source_document_id && (
          <div>
            <div className="text-[11px] uppercase tracking-wide text-white/30 mb-1">Document</div>
            {entry.source_document_url ? (
              <a
                href={entry.source_document_url}
                target="_blank"
                rel="noreferrer"
                className="text-sm text-[#4DA6FF] hover:text-white underline underline-offset-2"
              >
                {entry.source_document_name ?? 'View document'}
              </a>
            ) : (
              <span className="text-sm text-white/60">{entry.source_document_name ?? '—'}</span>
            )}
          </div>
        )}

        {flaggedDocumentId != null && (
          <div>
            <div className="text-[11px] uppercase tracking-wide text-white/30 mb-1">
              Suspected duplicate
            </div>
            <p className="text-sm text-amber-200/80">
              This document may be a duplicate of{' '}
              {entry.suspected_duplicate_of_url ? (
                <a
                  href={entry.suspected_duplicate_of_url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[#4DA6FF] hover:text-white underline underline-offset-2"
                >
                  {suspectedLabel}
                </a>
              ) : (
                suspectedLabel
              )}
              .
            </p>
          </div>
        )}

        {errorDetail && mode !== 'reject' && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-200">
            {errorDetail}
          </div>
        )}

        {/* Actions */}
        {mode === 'view' && (
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <PrimaryButton onClick={() => setMode('confirmApprove')}>Approve</PrimaryButton>
            <SecondaryButton onClick={() => setMode('reject')}>Reject &amp; correct</SecondaryButton>
            {flaggedDocumentId != null && (
              <SecondaryButton tone="danger" onClick={() => setMode('dismiss')}>
                Dismiss duplicate
              </SecondaryButton>
            )}
          </div>
        )}

        {mode === 'dismiss' && flaggedDocumentId != null && (
          <div className="rounded-lg border border-white/10 bg-white/5 px-4 py-3 space-y-3">
            <p className="text-sm text-white/80">
              Dismiss {documentLabel} as a duplicate of {suspectedLabel}.
            </p>
            <input
              value={dismissReason}
              onChange={(e) => setDismissReason(e.target.value)}
              maxLength={REMEDIATION_REASON_MAX}
              placeholder="Reason (required)"
              aria-label="Reason"
              disabled={submitting}
              className={dismissFieldCls}
            />
            {refusal && <RemediationRefusalView refusal={refusal} />}
            <div className="flex items-center gap-3">
              <PrimaryButton
                onClick={() => setConfirmingDismiss(true)}
                disabled={!dismissReason.trim() || submitting}
                busy={submitting}
              >
                Dismiss duplicate
              </PrimaryButton>
              <SecondaryButton
                onClick={() => {
                  setRefusal(null);
                  setMode('view');
                }}
                disabled={submitting}
              >
                Cancel
              </SecondaryButton>
            </div>
          </div>
        )}

        {confirmingDismiss && (
          <ConfirmModal
            title="Dismiss duplicate document?"
            onClose={() => !submitting && setConfirmingDismiss(false)}
          >
            <p className="text-sm text-white/70">
              Rejects {documentLabel} as a duplicate of {suspectedLabel}. Its draft entry leaves
              the queue without being posted. Audited; cannot be undone.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <SecondaryButton onClick={() => setConfirmingDismiss(false)} disabled={submitting}>
                Cancel
              </SecondaryButton>
              <PrimaryButton onClick={() => void doDismiss()} disabled={submitting} busy={submitting}>
                Confirm
              </PrimaryButton>
            </div>
          </ConfirmModal>
        )}

        {mode === 'confirmApprove' && (
          <div className="rounded-lg border border-white/10 bg-white/5 px-4 py-3 space-y-3">
            <p className="text-sm text-white/80">
              Approve and post this entry through the ledger engine? This cannot be undone here.
            </p>
            <div className="flex items-center gap-3">
              <PrimaryButton onClick={doApprove} busy={submitting}>
                Confirm approve
              </PrimaryButton>
              <SecondaryButton onClick={() => setMode('view')} disabled={submitting}>
                Cancel
              </SecondaryButton>
            </div>
          </div>
        )}

        {mode === 'reject' && (
          <div className="rounded-lg border border-white/10 bg-white/5 px-4 py-3">
            <RejectCorrectEditor
              entry={entry}
              submitting={submitting}
              errorDetail={errorDetail}
              onSubmit={doReject}
              onCancel={() => {
                setErrorDetail(null);
                setMode('view');
              }}
            />
          </div>
        )}
      </div>
    </SectionCard>
  );
};

export const InternalQueue: FC = () => {
  const { entries, count, isLoading, error, refetch } = useReviewQueue();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const { toast, showToast } = useToast();

  const selected = entries.find((e) => e.id === selectedId) ?? null;

  const onResolved = () => {
    setSelectedId(null);
    refetch();
  };

  return (
    <PageContainer
      title="Pending queue"
      subtitle={
        isLoading
          ? 'Loading…'
          : `${count} ${count === 1 ? 'entry' : 'entries'} awaiting review (oldest first).`
      }
    >
      <Toast toast={toast} />

      {error && <ErrorBanner message={error} onRetry={refetch} />}

      {isLoading ? (
        <SectionCard>
          <CenteredSpinner label="Loading review queue…" />
        </SectionCard>
      ) : entries.length === 0 && !error ? (
        <SectionCard>
          <EmptyState
            title="Nothing to review"
            description="No journal entries are currently awaiting review in your assigned organizations."
          />
        </SectionCard>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          {/* Queue list */}
          <div className={selected ? 'lg:col-span-2' : 'lg:col-span-5'}>
            <SectionCard className="overflow-hidden" title={`Queue (${entries.length})`}>
              <div className="overflow-x-auto -m-5">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-left text-[11px] uppercase tracking-wide text-white/30 border-b border-white/10">
                      <th className="py-2 px-5 font-medium">Entry</th>
                      <th className="py-2 px-3 font-medium">Client</th>
                      <th className="py-2 px-3 font-medium text-right">Amount</th>
                      <th className="py-2 px-3 font-medium">Reason</th>
                      <th className="py-2 px-3 font-medium text-right">Conf.</th>
                      <th className="py-2 px-5 font-medium text-right">Age</th>
                    </tr>
                  </thead>
                  <tbody>
                    {entries.map((e) => (
                      <tr
                        key={e.id}
                        onClick={() => setSelectedId(e.id)}
                        className={`border-b border-white/5 cursor-pointer transition-colors ${
                          e.id === selectedId ? 'bg-[#0066FF]/10' : 'hover:bg-white/5'
                        }`}
                      >
                        <td className="py-2.5 px-5">
                          <div className="text-white/90 font-medium truncate max-w-[16rem]">
                            {entryTitle(e)}
                          </div>
                          <div className="text-[11px] text-white/40">{e.entry_number ?? '—'}</div>
                        </td>
                        <td className="py-2.5 px-3 text-white/70 truncate max-w-[10rem]">
                          {e.org_name ?? '—'}
                          {/* O-S43-3: short org-id disambiguator (id.slice(0,8) + font-mono). */}
                          {e.org_id && <span className="ml-2 font-mono text-xs text-white/40">{e.org_id.slice(0, 8)}</span>}
                        </td>
                        <td className="py-2.5 px-3 text-right text-white/80">
                          {formatMoney(e.total_debits)}
                          {e.document_total != null && e.document_total !== '' && (
                            <div className="text-[11px] text-white/40 whitespace-nowrap">
                              {`${DOCUMENT_TOTAL_LABEL} ${documentTotalText(e)}`}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <Pill tone="warning">{queueReasonLabel(e.routing_reason)}</Pill>
                        </td>
                        <td className="py-2.5 px-3 text-right text-white/70">
                          {confidencePct(e.confidence)}
                        </td>
                        <td className="py-2.5 px-5 text-right text-white/50">
                          {formatAge(e.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </SectionCard>
          </div>

          {/* Detail pane */}
          {selected && (
            <div className="lg:col-span-3">
              {/* Keyed by entry: opening another entry remounts the pane, so
                  its mode and the reject-correct editor's lines start fresh
                  instead of carrying over from the previous entry. */}
              <DetailPane
                key={selected.id}
                entry={selected}
                onResolved={onResolved}
                onClose={() => setSelectedId(null)}
                notify={showToast}
              />
            </div>
          )}
        </div>
      )}
    </PageContainer>
  );
};

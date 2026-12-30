// CON-7U commit 2 — the row "Invoices" of the job's page (AM-551 B) and the
// address of "Make invoice" (C: a page of its own, ?invoice=new or
// ?invoice=<the draft's id> on the project's address, pushed, so Back works).
//
// The list is the preview's `earlier`, newest first; a deleted draft is not
// shown. A press on an invoice opens it in the books. A draft has "Change
// quantities" and "Delete this draft" (asked first). Every number and every
// refusal is the server's. CON-6R (AM-556 E): a closed job's preview answers
// with job_status "closed": the list stands, a draft says "This job is closed.
// Reopen it to change this draft.", and there is no "Make invoice".
import { useRef, useState, type FC } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useOrgNow } from '@/hooks/useOrgNow';
import { deleteDraft, detailOf, invoicePath, lostAnswer, type Earlier, type PreviewState } from '@/hooks/useProgressInvoice';
import type { Res } from '@/hooks/useEstimates';
import { ConfirmDialog, button2Cls, money, useOneWrite } from '@/views/accounting/construction/parts';
import { longDay } from '@/views/accounting/estimates/format';
import * as T from './texts';

export const INVOICE_PARAM = 'invoice';
export const NEW_INVOICE = 'new';

// The address of "Make invoice": the page opens on a press (pushed) and goes
// when it is left (replaced: the job's page stands where the form stood).
export const useInvoiceParam = () => {
  const [params, setParams] = useSearchParams();
  const value = params.get(INVOICE_PARAM);
  const go = (next: string | null, replace: boolean) =>
    setParams(
      (prev) => {
        const out = new URLSearchParams(prev);
        if (next) out.set(INVOICE_PARAM, next);
        else out.delete(INVOICE_PARAM);
        return out;
      },
      { replace },
    );
  return {
    value,
    open: (draftId: string | null) => go(draftId ?? NEW_INVOICE, false),
    close: () => go(null, true),
  };
};

const shown = (earlier: Earlier[]) => earlier.filter((e) => e.state !== 'deleted');
const SENT = ['issued', 'sent', 'partial', 'paid'];
// "<n> sent, <n> draft": counted from the server's list (states, not sums).
export const invoicesFact = (preview: PreviewState): string | null => {
  if (preview.kind !== 'preview') return null;
  const list = shown(preview.preview.earlier);
  return T.invoicesFact(list.filter((e) => SENT.includes(e.state)).length, list.filter((e) => e.state === 'draft').length);
};

export const JobInvoices: FC<{ preview: PreviewState; onRetry: () => void; onChanged: () => void }> = ({ preview, onRetry, onChanged }) => {
  const invoice = useInvoiceParam();
  const orgRef = useOrgNow();
  const { busy, run } = useOneWrite();
  const [asking, setAsking] = useState<Earlier | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [said, setSaid] = useState<{ words: string; bad: boolean } | null>(null);
  const pressedRef = useRef<HTMLButtonElement | null>(null);

  if (preview.kind === 'loading') return <p className="mt-2 px-3 text-sm text-gray-500">{T.T_LOADING}</p>;
  if (preview.kind === 'failed') {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-3 px-3">
        <p role="alert" className="text-sm text-red-700">
          {T.T_INVOICES_FAILED}
        </p>
        <button type="button" className={button2Cls} onClick={onRetry}>
          {T.T_TRY_AGAIN}
        </button>
      </div>
    );
  }
  // A closed job on a server before AM-556 E: the server's words (it invoices an open job only).
  if (preview.kind === 'refused') return <p className="mt-2 px-3 text-sm text-gray-800">{preview.words ?? T.T_INVOICES_FAILED}</p>;

  const p = preview.preview;
  const closed = p.job_status === 'closed';
  const list = shown(p.earlier).slice().reverse();
  const remove = async (draft: Earlier) => {
    if (!draft.invoice_id) return;
    const org = orgRef.current;
    setError(null);
    const res = (await run(() => deleteDraft(draft.invoice_id!))) as Res | 'busy';
    if (res === 'busy' || res === null || orgRef.current !== org) return;
    if (res?.status === 204) {
      setAsking(null);
      setSaid({ words: T.T_DRAFT_DELETED, bad: false });
      onChanged();
      return;
    }
    if (lostAnswer(res)) {
      setAsking(null);
      setSaid({ words: T.T_DELETE_LOST, bad: true });
      onChanged();
      return;
    }
    setError(detailOf(res) ?? T.T_INVOICES_FAILED);
  };

  return (
    <div className="mt-2 px-3">
      {list.length > 0 && (
        <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200">
          {list.map((e) => (
            <li key={e.number} className="px-3 py-3">
              {e.invoice_id ? (
                <Link to={invoicePath(e.invoice_id)} className="block break-words text-[15px] font-medium text-[var(--color-primary)] underline underline-offset-2">
                  {T.invoiceLine(e.number, e.invoice_number, e.date ? longDay(e.date) : null, T.INVOICE_STATE[e.state] ?? e.state, e.amount != null ? money(e.amount) : null)}
                </Link>
              ) : (
                <span className="block break-words text-[15px] text-gray-900">{T.invoiceLine(e.number, e.invoice_number, null, T.INVOICE_STATE[e.state] ?? e.state, null)}</span>
              )}
              {e.state === 'draft' && closed && <p className="mt-2 text-sm text-gray-800">{T.T_CLOSED_DRAFT}</p>}
              {e.state === 'draft' && e.invoice_id && !closed && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" className={button2Cls} onClick={() => invoice.open(e.invoice_id)}>
                    {T.T_CHANGE_QUANTITIES}
                  </button>
                  <button
                    type="button"
                    className={button2Cls}
                    onClick={(ev) => {
                      pressedRef.current = ev.currentTarget;
                      setError(null);
                      setSaid(null);
                      setAsking(e);
                    }}
                  >
                    {T.T_DELETE_DRAFT}
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {said && (
        <p role={said.bad ? 'alert' : 'status'} className={`mt-2 text-sm ${said.bad ? 'text-red-700' : 'text-green-800'}`}>
          {said.words}
        </p>
      )}
      {/* CON-7U walk: the blue "Make invoice" is the one in "Needs you today"; here it is the second kind. */}
      {!closed && (
        <div className="mt-3">
          <button type="button" className={button2Cls} onClick={() => invoice.open(null)}>
            {T.T_MAKE_INVOICE}
          </button>
        </div>
      )}
      {p.by_hand.count > 0 && <p className="mt-2 text-sm text-gray-700">{T.byHandLine(p.by_hand.count, money(p.by_hand.amount))}</p>}
      {asking && (
        <ConfirmDialog
          title={T.T_DELETE_DRAFT_TITLE}
          confirmLabel={T.T_DELETE_DRAFT}
          busy={busy}
          error={error}
          onConfirm={() => void remove(asking)}
          onClose={() => !busy && setAsking(null)}
          returnFocusTo={pressedRef}
        >
          <p>{T.T_DELETE_DRAFT_SENT}</p>
        </ConfirmDialog>
      )}
    </div>
  );
};

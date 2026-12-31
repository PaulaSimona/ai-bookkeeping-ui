// §INV action bar + dialogs (S41 UI; F-S41-2 error surfacing). Issue / void /
// payment / credit-note / send / PDF. Every WRITE action gates on canWrite; PDF
// (a read) is always available. Mutations status-check the resolved response
// (and catch rejects), surfacing res.data.detail INLINE in the open dialog (the
// dialog stays open so the user can correct and retry). Success + PDF feedback
// render via a LOCAL toast (BankConnections convention) — the global useToast is
// dead (unrendered) and deliberately NOT used here. Money is display-only.
import { type FC, type FormEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { Card } from '@/components/t2/Card';
import { AccountPicker } from '@/components/AccountPicker';
import { useOrgContext } from '@/context/OrgContext';
import { useAllAccounts } from '@/hooks/useAllAccounts';
import { useInvoicePdf } from '@/hooks/useInvoicePdf';
import {
  issueInvoice,
  voidInvoice,
  recordInvoicePayment,
  createCreditNote,
  sendInvoice,
  fmtMoney,
  inputCls,
  primaryBtn,
  secondaryBtn,
} from '@/hooks/useSalesInvoices';
import type { AccountType } from '@/types/account';
import type { InvoiceLineInput, SalesInvoice, TaxTreatment } from '@/types/salesInvoice';
import { LINE_ROW, PHONE_FIELD, PHONE_FULL, PHONE_LABEL, PHONE_LABELLED } from './InvoiceForm';
import {
  ISSUE_NOT_READ,
  ISSUE_READING,
  ISSUE_TITLE,
  ISSUE_WORDS,
  NO_ANSWER,
  SEND_ANSWER_ACCOUNTANT,
  onItsWay,
  SEND_ANSWER_OWNER,
  SEND_HINT,
  SEND_NO_ADDRESS,
  SEND_TITLE,
  SEND_TITLE_CREDIT,
  SEND_TO,
  SEND_TYPE_ADDRESS,
  T_DUE_NOW,
  T_TOTAL,
  isHeld,
  sendOnlyThisTime,
  toClient,
} from './invoiceWords';

// S98 G61d (AM-493): the bar's buttons on a phone (under 768 px, never on
// paper): each at least 44 px high, the main one (Issue) first. From 768 px up
// and on paper they are exactly as before.
export const PHONE_BTN = ' not-print:max-md:min-h-11';
export const PHONE_MAIN = ' not-print:max-md:order-first';

// Credit-note lines post to revenue accounts only, like invoice lines.
const REVENUE_ONLY: AccountType[] = ['revenue'];

type Dialog = null | 'issue' | 'void' | 'payment' | 'credit' | 'send';

interface Props {
  invoice: SalesInvoice;
  canWrite: boolean;
  // The client as the customers' list gave him: undefined while he was not read
  // (the list on its way or failed, an archived client, one past its 200 names).
  counterpartyName?: string;
  counterpartyEmail?: string;
  // AM-559 B: the owner's answer line, or the accountant's.
  owner?: boolean;
  onChanged: () => void;
  // AM-562 2, AM-566: the read that keeps the page (a failed one changes nothing).
  // It gives the invoice it read; null: no good answer.
  reread?: () => Promise<SalesInvoice | null>;
}

const detailOf = (res: any, fallback = 'That action could not be completed.'): string =>
  res?.data?.detail ?? fallback;

// ── Local toast (BankConnections convention) — fixed, auto-dismissing ─────────

export interface ToastFeedback { message: string; variant: 'success' | 'error' | 'info' }

const TOAST_STYLES: Record<ToastFeedback['variant'], string> = {
  success: 'bg-emerald-500',
  error: 'bg-red-600',
  info: 'bg-[#0066FF]',
};

export const LocalToast: FC<{ toast: ToastFeedback | null }> = ({ toast }) => {
  if (!toast) return null;
  return (
    <div className={`fixed top-5 right-5 not-print:max-md:top-[4.5rem] z-[60] max-w-md rounded-xl px-5 py-3.5 text-sm font-medium text-white shadow-lg ${TOAST_STYLES[toast.variant]}`}>
      {toast.message}
    </div>
  );
};

// Inline error inside a dialog (house field-error → detail → fallback shape).
const InlineError: FC<{ error?: string | null }> = ({ error }) =>
  error ? <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div> : null;

export const InvoiceActionBar: FC<Props> = ({ invoice, canWrite, counterpartyName, counterpartyEmail, owner = false, onChanged, reread }) => {
  const navigate = useNavigate();
  const { openPdf, isOpening } = useInvoicePdf();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<ToastFeedback | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<number | null>(null);
  // INV-5U (AM-558 C 4): one send at a time; the focus back on "Send" when its dialog closes.
  const sending = useRef(false);
  const sendButton = useRef<HTMLButtonElement>(null);
  const [sentId, setSentId] = useState<string | null>(null);
  const lastDialog = useRef<Dialog>(null);
  useEffect(() => {
    if (lastDialog.current === 'send' && dialog === null) sendButton.current?.focus();
    lastDialog.current = dialog;
  }, [dialog]);

  const flash = useCallback((message: string, variant: ToastFeedback['variant']) => {
    if (timer.current) window.clearTimeout(timer.current);
    setFeedback({ message, variant });
    timer.current = window.setTimeout(() => setFeedback(null), 5000);
  }, []);

  // INV-5W (AM-566 2, 4): what is known of the invoice in the window "Issue"; and
  // the turn, one more at each opening, closing and press, so that a read asked
  // for before it changes no window.
  const [issueRead, setIssueRead] = useState<'reading' | 'read' | 'failed'>('reading');
  const turn = useRef(0);
  // Reads the invoice again, quietly, for the open window: "Issue" waits for the
  // answer, and closes when it is no longer a draft; "Void" closes when it is voided.
  const readAgain = async (d: Dialog) => {
    const mine = turn.current;
    if (d === 'issue') setIssueRead('reading');
    const now = reread ? await reread() : null;
    if (mine !== turn.current) return;
    if (d === 'issue') setIssueRead(now ? 'read' : 'failed');
    if (now && ((d === 'issue' && now.status !== 'draft') || (d === 'void' && now.status === 'voided'))) {
      setDialogError(null);
      setDialog(null);
    }
  };

  const openDialog = (d: Dialog) => {
    turn.current += 1;
    setDialogError(null);
    setDialog(d);
    if (d === 'issue') void readAgain(d);
  };
  // INV-5W (AM-564 B 2): while its request is on its way no window closes, by
  // Escape, ✕ or a press outside: a refusal is always read.
  const closeDialog = () => {
    if (busy) return;
    turn.current += 1;
    setDialogError(null);
    setDialog(null);
  };

  const isDraft = invoice.status === 'draft';
  const isVoided = invoice.status === 'voided';
  const isIssuedLike = ['issued', 'sent', 'partial', 'paid'].includes(invoice.status);
  const canVoid = invoice.status === 'issued' || invoice.status === 'sent';
  // INV-5W (AM-564 B 4): what the server takes. No payment and no credit note
  // on a credit note; no credit note on a holdback invoice.
  const isCredit = invoice.kind === 'credit_note';
  const canPay = !isCredit && ['issued', 'sent', 'partial'].includes(invoice.status);
  const canCredit = invoice.kind === 'invoice';
  // INV-5W (AM-564 B 3): the server's figure of the draft; none, or a refusal: no amount.
  const figures = isDraft && invoice.figures && !invoice.figures.refused ? invoice.figures : null;
  // AM-565 2: the refusal in its own words, in place of the amount, from the
  // start. Pressed and refused in the same words: said once, as the answer.
  const refusal = isDraft ? invoice.figures?.refused?.detail : undefined;
  // AM-562 2: once the server took "Send" (202), "Send" is the second kind,
  // also while the server still says Issued (its mail thread marks it a moment later).
  const sendIsMain = invoice.status === 'issued' && sentId !== invoice.id;

  const pdfLabel = isDraft ? 'Preview (draft)' : 'PDF';

  // On non-2xx OR a rejected promise: surface the detail INLINE, keep the dialog
  // open, no refetch. On success: close, flash a local success toast, refetch.
  // INV-5W (AM-566 4): no answer (null, a dropped connection, the time limit) says
  // so, and the invoice is read again; nothing is asked a second time by itself.
  const run = async (fn: () => Promise<any>, okMsg: string, after?: (data: any) => void) => {
    const pressed = dialog;
    const noAnswer = () => { setDialogError(NO_ANSWER); void readAgain(pressed); };
    turn.current += 1;
    setBusy(true);
    setDialogError(null);
    try {
      const res = await fn();
      if (res == null) { noAnswer(); return; }
      if (res.status >= 200 && res.status < 300) {
        setDialog(null);
        flash(okMsg, 'success');
        if (after) after(res.data); else onChanged();
      } else {
        setDialogError(detailOf(res));
      }
    } catch (err: any) {
      if (err?.response) setDialogError(detailOf(err.response)); else noAnswer();
    } finally {
      setBusy(false);
    }
  };

  const send = async (recipient: string) => {
    if (sending.current) return;
    sending.current = true;
    try {
      await run(() => sendInvoice(invoice.id, recipient), onItsWay(recipient, isCredit), () => {
        setSentId(invoice.id);
        if (reread) void reread(); else onChanged();
      });
    } finally {
      sending.current = false;
    }
  };

  const doPdf = async () => {
    const r = await openPdf(invoice.id);
    if (!r.ok) flash(r.detail ?? 'Could not open the PDF.', 'error');
  };

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button className={secondaryBtn + PHONE_BTN} onClick={doPdf} disabled={isOpening}>{pdfLabel}</button>

        {canWrite && isDraft && (
          <>
            <button className={secondaryBtn + PHONE_BTN} onClick={() => navigate(`/accounting/invoices/${invoice.id}/edit`)}>Edit</button>
            <button className={primaryBtn + PHONE_BTN + PHONE_MAIN} onClick={() => openDialog('issue')}>Issue</button>
          </>
        )}
        {canWrite && isIssuedLike && (
          <>
            {/* INV-5U (AM-558 C 3): after "Issue" the blue button is "Send"; after "Send" there is none. */}
            <button ref={sendButton} className={sendIsMain ? primaryBtn + PHONE_BTN + PHONE_MAIN : secondaryBtn + PHONE_BTN} onClick={() => openDialog('send')}>Send</button>
            {canPay && <button className={secondaryBtn + PHONE_BTN} onClick={() => openDialog('payment')}>Record payment</button>}
            {canCredit && <button className={secondaryBtn + PHONE_BTN} onClick={() => openDialog('credit')}>Credit note</button>}
            {canVoid && <button className={secondaryBtn + PHONE_BTN} onClick={() => openDialog('void')}>Void</button>}
          </>
        )}
        {isVoided && <span className="text-sm text-gray-400">Voided — no further actions.</span>}

        {dialog === 'issue' && (
          <Modal title={ISSUE_TITLE} onClose={closeDialog}>
            {issueRead === 'reading' && <p className="text-sm text-gray-500">{ISSUE_READING}</p>}
            {issueRead === 'failed' && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{ISSUE_NOT_READ}</div>}
            {issueRead === 'read' && refusal && refusal !== dialogError && (
              <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 [overflow-wrap:anywhere]">{refusal}</p>
            )}
            {issueRead === 'read' && figures?.total != null && (
              <p className="text-base font-semibold tabular-nums text-gray-900">
                {isHeld(figures.holdback, figures.tax_waits === true) ? T_DUE_NOW : T_TOTAL} {fmtMoney(figures.total, figures.currency ?? undefined)}
              </p>
            )}
            {issueRead === 'read' && counterpartyName && <p className="mt-0.5 text-sm text-gray-900 [overflow-wrap:anywhere]">{toClient(counterpartyName)}</p>}
            <p className="mt-3 text-sm text-gray-600">{ISSUE_WORDS}</p>
            <InlineError error={dialogError} />
            <DialogButtons
              busy={busy}
              confirmLabel="Issue"
              disabled={issueRead !== 'read'}
              onCancel={closeDialog}
              onConfirm={() => run(() => issueInvoice(invoice.id), 'Invoice issued.')}
            />
          </Modal>
        )}

        {dialog === 'void' && (
          <VoidDialog busy={busy} error={dialogError} onClose={closeDialog}
            onConfirm={(reason) => run(() => voidInvoice(invoice.id, reason), 'Invoice voided.')} />
        )}

        {dialog === 'payment' && (
          <PaymentDialog busy={busy} error={dialogError} onClose={closeDialog}
            onConfirm={(p) => run(() => recordInvoicePayment(invoice.id, p), 'Payment recorded.')} />
        )}

        {dialog === 'credit' && (
          <CreditNoteDialog busy={busy} error={dialogError} onClose={closeDialog}
            onConfirm={(lines) => run(
              () => createCreditNote(invoice.id, lines),
              'Credit note created.',
              (data) => { setDialog(null); flash('Credit note created.', 'success'); navigate(`/accounting/invoices/${data?.id}`); },
            )} />
        )}

        {dialog === 'send' && (
          <SendDialog title={isCredit ? SEND_TITLE_CREDIT : SEND_TITLE} busy={busy} error={dialogError} invoiceEmail={invoice.bill_to_email} clientEmail={counterpartyEmail} owner={owner} onClose={closeDialog} onConfirm={send} />
        )}
      </div>

      <LocalToast toast={feedback} />
    </>
  );
};

// ── Modal shell + shared buttons ───────────────────────────────────────────────

const Modal: FC<{ title: string; onClose: () => void; children: ReactNode }> = ({ title, onClose, children }) => (
  <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={onClose}>
    <div className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
      <Card padding>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-base font-semibold text-gray-900">{title}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600">✕</button>
        </div>
        {children}
      </Card>
    </div>
  </div>
);

const DialogButtons: FC<{ busy: boolean; confirmLabel: string; onCancel: () => void; onConfirm: () => void; disabled?: boolean }> =
  ({ busy, confirmLabel, onCancel, onConfirm, disabled }) => (
    <div className="mt-5 flex justify-end gap-2">
      <button className={secondaryBtn} onClick={onCancel} disabled={busy}>Cancel</button>
      <button className={primaryBtn} onClick={onConfirm} disabled={busy || disabled}>
        {busy ? 'Working…' : confirmLabel}
      </button>
    </div>
  );

// ── Void ────────────────────────────────────────────────────────────────────

const VoidDialog: FC<{ busy: boolean; error?: string | null; onClose: () => void; onConfirm: (reason: string) => void }> = ({ busy, error, onClose, onConfirm }) => {
  const [reason, setReason] = useState('');
  return (
    <Modal title="Void invoice" onClose={onClose}>
      <p className="mb-2 text-sm text-gray-600">Voiding requires a reason. An invoice with recorded payments cannot be voided.</p>
      <textarea className={`${inputCls} min-h-[80px] w-full`} placeholder="Reason" value={reason} onChange={(e) => setReason(e.target.value)} />
      <InlineError error={error} />
      <DialogButtons busy={busy} confirmLabel="Void" disabled={!reason.trim()} onCancel={onClose} onConfirm={() => onConfirm(reason.trim())} />
    </Modal>
  );
};

// ── Payment ─────────────────────────────────────────────────────────────────

const PaymentDialog: FC<{ busy: boolean; error?: string | null; onClose: () => void; onConfirm: (p: { amount: string; payment_date: string; method?: string }) => void }> = ({ busy, error, onClose, onConfirm }) => {
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [method, setMethod] = useState('');
  return (
    <Modal title="Record payment" onClose={onClose}>
      {/* S98 G61c (R-5): under 376 px (up to 375), Amount and Date one under the other, so the date is read in full (F-3). */}
      <div className="grid grid-cols-2 gap-3 not-print:max-[376px]:grid-cols-1">
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-gray-500">Amount</span>
          <input className={inputCls} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-xs font-medium text-gray-500">Date</span>
          <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="col-span-2 flex flex-col gap-1 not-print:max-[376px]:col-span-1">
          <span className="text-xs font-medium text-gray-500">Method (optional)</span>
          <input className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)} />
        </label>
      </div>
      <InlineError error={error} />
      <DialogButtons busy={busy} confirmLabel="Record" disabled={!amount || !date}
        onCancel={onClose} onConfirm={() => onConfirm({ amount, payment_date: date, method: method || undefined })} />
    </Modal>
  );
};

// ── Send ────────────────────────────────────────────────────────────────────

// INV-5U (AM-558 C 4, AM-559 B): one field "Send to", filled with the
// client's address; what is typed here changes this sending only, and says so
// when it differs (capitals aside). Under it, where the client's answer goes.
// The field has the focus; Enter sends; Escape and Cancel close. An address
// the field's own e-mail check refuses is not sent. INV-5W (AM-566 1): the
// client's address of today when he was read and has one, else the invoice's own
// (frozen at the issue); a list that comes late fills a field nobody typed in.
// "No e-mail address yet" and "stays" only when the client was read (clientEmail
// is not undefined).
const SendDialog: FC<{
  title: string;
  busy: boolean;
  error?: string | null;
  invoiceEmail?: string | null;
  clientEmail?: string;
  owner: boolean;
  onClose: () => void;
  onConfirm: (recipient: string) => void;
}> = ({ title, busy, error, invoiceEmail, clientEmail, owner, onClose, onConfirm }) => {
  const today = clientEmail?.trim();
  const known = today || (invoiceEmail ?? '').trim();
  const [own, setOwn] = useState<string | null>(null);
  const to = own ?? known;
  const typed = to.trim();
  const stays = today && typed !== '' && typed.toLowerCase() !== today.toLowerCase() ? today : null;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy || !typed) return;
    if (!e.currentTarget.checkValidity()) {
      e.currentTarget.reportValidity();
      return;
    }
    onConfirm(typed);
  };
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={submit}>
        <label htmlFor="invoice-send-to" className="text-xs font-medium text-gray-500">{SEND_TO}</label>
        <input
          id="invoice-send-to"
          className={`${inputCls} mt-1 w-full`}
          type="email"
          required
          autoFocus
          autoComplete="email"
          aria-describedby="invoice-send-to-where invoice-send-to-only invoice-send-to-answer"
          value={to}
          onChange={(e) => setOwn(e.target.value)}
        />
        <p id="invoice-send-to-where" className="mt-1.5 text-sm text-gray-600">{known ? SEND_HINT : today === undefined ? SEND_TYPE_ADDRESS : SEND_NO_ADDRESS}</p>
        {stays && <p id="invoice-send-to-only" className="mt-1 text-sm text-amber-800">{sendOnlyThisTime(stays)}</p>}
        <p id="invoice-send-to-answer" className="mt-1.5 text-sm text-gray-500">{owner ? SEND_ANSWER_OWNER : SEND_ANSWER_ACCOUNTANT}</p>
        <InlineError error={error} />
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={secondaryBtn} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className={primaryBtn} disabled={busy || !typed}>{busy ? 'Working…' : 'Send'}</button>
        </div>
      </form>
    </Modal>
  );
};

// ── Credit note (free line-spec form) ─────────────────────────────────────────

const blankLine = (): InvoiceLineInput => ({ description: '', quantity: '1', unit_price: '', account: '', tax_treatment: 'taxable' });

const CreditNoteDialog: FC<{ busy: boolean; error?: string | null; onClose: () => void; onConfirm: (lines: InvoiceLineInput[]) => void }> = ({ busy, error, onClose, onConfirm }) => {
  // Every active account of the active org, all pages; the picker narrows
  // them to revenue (D-S84-6).
  const { activeOrgId } = useOrgContext();
  const {
    accounts,
    loading: accountsLoading,
    error: accountsError,
  } = useAllAccounts('owner', activeOrgId);
  const [lines, setLines] = useState<InvoiceLineInput[]>([blankLine()]);
  const setLine = (i: number, patch: Partial<InvoiceLineInput>) =>
    setLines((prev) => prev.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  const valid = lines.every((l) => l.description && l.unit_price && l.account);
  return (
    <Modal title="Create credit note" onClose={onClose}>
      <p className="mb-3 text-sm text-gray-600">Enter the lines to credit. A linked credit note is issued immediately.</p>
      <div className="space-y-2">
        {lines.map((l, i) => (
          <div key={i} className={LINE_ROW}>
            <input className={`${inputCls} col-span-4 ${PHONE_FULL}`} placeholder="Description" value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} />
            <div className={`col-span-4 ${PHONE_FULL}`}>
              <AccountPicker
                id={`credit-note-line-account-${i}`}
                ariaLabel="Revenue account"
                required
                value={l.account}
                onChange={(next) => setLine(i, { account: next })}
                accounts={accounts}
                loading={accountsLoading}
                error={accountsError}
                allowedTypes={REVENUE_ONLY}
                placeholder="Revenue account…"
              />
            </div>
            <label className={PHONE_LABELLED}>
              <span className={PHONE_LABEL}>Qty</span>
              <input className={`${inputCls} col-span-2 text-right tabular-nums ${PHONE_FIELD}`} placeholder="Qty" aria-label="Qty" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} />
            </label>
            <label className={PHONE_LABELLED}>
              <span className={PHONE_LABEL}>Unit price</span>
              <input className={`${inputCls} col-span-2 text-right tabular-nums ${PHONE_FIELD}`} placeholder="Price" aria-label="Unit price" value={l.unit_price} onChange={(e) => setLine(i, { unit_price: e.target.value })} />
            </label>
          </div>
        ))}
      </div>
      <button className={secondaryBtn + ' mt-2'} onClick={() => setLines((p) => [...p, blankLine()])}>Add line</button>
      <InlineError error={error} />
      <DialogButtons busy={busy} confirmLabel="Create credit note" disabled={!valid} onCancel={onClose} onConfirm={() => onConfirm(lines)} />
    </Modal>
  );
};

export default InvoiceActionBar;

// The "Send" window, and the shell and the inline error every window of the
// invoice uses (from InvoiceActions.tsx, unchanged). CON-3EU (AM-567 B 2): the
// estimate's "E-mail the estimate" is this same window: the same field, the
// same sentences, the same behaviour. It gives its own title and field id, and
// a note over the field when the price was only valid until a day that is past,
// and the address that was pressed (CON-3EV): the field holds it under a press.
import { type FC, type FormEvent, type ReactNode, useEffect, useState } from 'react';
import { Card } from '@/components/t2/Card';
import { inputCls, primaryBtn, secondaryBtn } from '@/hooks/useSalesInvoices';
import {
  SEND_ANSWER_ACCOUNTANT,
  SEND_ANSWER_OWNER,
  SEND_HINT,
  SEND_NO_ADDRESS,
  SEND_TO,
  SEND_TYPE_ADDRESS,
  sendOnlyThisTime,
} from './invoiceWords';

// AM-568 4: this window's two buttons are at least 44 px high under 768 px.
const PHONE_HIGH = ' not-print:max-md:min-h-11';

// Inline error inside a dialog (house field-error → detail → fallback shape).
export const InlineError: FC<{ error?: ReactNode }> = ({ error }) =>
  error ? <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div> : null;

// ── Modal shell ───────────────────────────────────────────────

export const Modal: FC<{ title: string; onClose: () => void; children: ReactNode }> = ({ title, onClose, children }) => (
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
export const SendDialog: FC<{
  title: string;
  busy: boolean;
  error?: ReactNode;
  invoiceEmail?: string | null;
  clientEmail?: string;
  owner: boolean;
  fieldId?: string;
  note?: string | null;
  pressed?: string | null;
  onClose: () => void;
  onConfirm: (recipient: string) => void;
}> = ({ title, busy, error, invoiceEmail, clientEmail, owner, fieldId = 'invoice-send-to', note, pressed, onClose, onConfirm }) => {
  const today = clientEmail?.trim();
  const known = today || (invoiceEmail ?? '').trim();
  const [own, setOwn] = useState<string | null>(null);
  const to = own ?? pressed ?? known;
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
        {note && <p id={`${fieldId}-note`} className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">{note}</p>}
        <label htmlFor={fieldId} className="text-xs font-medium text-gray-500">{SEND_TO}</label>
        <input
          id={fieldId}
          className={`${inputCls} mt-1 w-full`}
          type="email"
          required
          autoFocus
          autoComplete="email"
          aria-describedby={`${note ? `${fieldId}-note ` : ''}${fieldId}-where ${fieldId}-only ${fieldId}-answer`}
          value={to}
          onChange={(e) => setOwn(e.target.value)}
        />
        <p id={`${fieldId}-where`} className="mt-1.5 text-sm text-gray-600">{known ? SEND_HINT : today === undefined ? SEND_TYPE_ADDRESS : SEND_NO_ADDRESS}</p>
        {stays && <p id={`${fieldId}-only`} className="mt-1 text-sm text-amber-800">{sendOnlyThisTime(stays)}</p>}
        <p id={`${fieldId}-answer`} className="mt-1.5 text-sm text-gray-500">{owner ? SEND_ANSWER_OWNER : SEND_ANSWER_ACCOUNTANT}</p>
        <InlineError error={error} />
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className={secondaryBtn + PHONE_HIGH} onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className={primaryBtn + PHONE_HIGH} disabled={busy || !typed}>{busy ? 'Working…' : 'Send'}</button>
        </div>
      </form>
    </Modal>
  );
};

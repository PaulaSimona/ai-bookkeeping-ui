// CON-14a (AM-450, AM-454): the Construction card on the plans page, under the
// three plan cards. Its words are Paula's, approved 2026-12-26 (AM-454), and
// live only in CONSTRUCTION_TEXT. "Request setup" opens a small form in the
// card and sends the request through POST /api/support/ as it is (READ
// contact/views.py support_view: a ticket, a mail to us, a confirmation to the
// signed-in account's own address). Sent ONLY on a 201 with a ticket number.
//
// Who sees what: the card always; the button and the line under it only when
// the page says so (canRequest: a ready status, the owner, no deletion open).
// What was typed, and the answer, are held per account and business while the
// page is open: one business's answer is never shown as another's.
//
// Private: the phone and the message go only into the POST's body. No log,
// no attribute, no address, no browser store, no breadcrumb of our own, no
// advertising event.
//
// CON-14c (AM-507, AM-518 C): for sale since the release of January 3, 2027
// (CON-REL): CONSTRUCTION_FOR_SALE is true (CON-14d: it lives in
// '@/constants/constructionSale'). While it is false the card is nothing at
// all: no word, no node, no call, on the plans page and in Settings.
// Tests choose the state by the `forSale` parameter, never by editing the
// constant.
import { type FC, type FormEvent, type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import api from '@/utils/api';
import { useOptionalOrgContext } from '@/context/OrgContext';
import { userKeyOf } from '@/utils/activeOrg';
import { type RootState } from '@/store/store';
import { CONSTRUCTION_FOR_SALE } from '@/constants/constructionSale';

// AM-454 (3): "the foreman's daily report" stands in the sentence only while the
// daily report (CON-6) is live. It is, since the release (CON-REL): true.
export const DAILY_REPORT_LIVE = true;
export const DAILY_REPORT_PHRASE = "the foreman's daily report";
export const contractorsLine = (dailyReport: boolean): string =>
  `For contractors: from our Excel estimate template to the job, ${dailyReport ? `${DAILY_REPORT_PHRASE}, ` : ''}and progress invoices with holdback.`;

// CON-14c (AM-518 C): the one switch of the sale. false: the card and the
// locked Construction tab exist for nobody. CON-14d: it lives in a file that
// imports nothing (the public pages read it too) and is passed on from here,
// so every import of it stays.
export { CONSTRUCTION_FOR_SALE };

// CON-14c: "Book a call" opens Paula's booking page in a new window. The
// address is this constant only: nothing about the account, the person or
// the business is ever added to it.
export const BOOK_CALL_URL = 'https://cal.com/paula-ripanu-5zc5f3/construction-demo?source=In%20the%20platform';

export const CONSTRUCTION_TEXT = {
  title: 'Construction',
  price: '$1,500 CAD/USD set-up, then $399 CAD/USD per month, plus applicable taxes',
  contractors: contractorsLine(DAILY_REPORT_LIVE),
  includes:
    'Includes the Bookkeeping Service with 500 documents a month. Your books also need a reviewer: your own person, or our staff for an extra fee. We go over it in the demo.',
  button: 'Request setup',
  bookCall: 'Book a call',
  newWindow: '(opens in a new window)',
  after: 'We contact you, show you a demo, and set up your crews, equipment and rates with you.',
  phoneLabel: 'Phone (optional)',
  messageLabel: 'Message (optional)',
  messageHint: 'For example: how many crews you have, and when you want to start.',
  send: 'Send request',
  sending: 'Sending…',
  cancel: 'Cancel',
  sent: (ticket: string) =>
    `Thank you. We received your request and will contact you within 24 hours. Your ticket number is ${ticket}.`,
  tooMany: 'You sent several requests. Please try again in an hour.',
  failed: 'Could not send your request. Please try again, or use Support in the menu.',
} as const;

export const SUPPORT_URL = '/api/support/';
export const SUBJECT = 'Construction setup request';
export const PHONE_MAX = 40;
export const MESSAGE_MAX = 1000;
// SupportRequest.name is a CharField(max_length=255).
const NAME_MAX = 255;
// When neither the status nor the account's list names the business.
export const NO_BUSINESS = 'not given';
// Review F-2 (AM-484 3): this one request ends after 30 seconds; the client
// then resolves undefined and the card says "Could not send …". A late 201
// after that is a second ticket only if the person presses again.
export const REQUEST_TIMEOUT_MS = 30_000;

// Review F-1: a line break in a name becomes one space, so nothing a name
// holds can start a line of its own in the mail to us.
const oneLine = (v: string): string => v.replace(/\s*[\r\n\u0085\u2028\u2029\v\f]+\s*/g, ' ').trim();

/* eslint-disable @typescript-eslint/no-explicit-any */
const accountField = (account: any, field: string): string => {
  const v = account?.user?.[field] ?? account?.[field];
  return typeof v === 'string' ? v.trim() : '';
};
/* eslint-enable @typescript-eslint/no-explicit-any */

// The POST's body, from what the account and the business were at the press.
export const requestBody = (
  account: unknown,
  businessName: string | null,
  phone: string,
  message: string,
): { name: string; email: string; subject: string; message: string } => {
  const email = accountField(account, 'email');
  const fullName = oneLine(
    [accountField(account, 'first_name'), accountField(account, 'last_name')].filter(Boolean).join(' '),
  );
  const p = phone.trim().slice(0, PHONE_MAX);
  const m = message.trim().slice(0, MESSAGE_MAX);
  const business = oneLine(businessName ?? '') || NO_BUSINESS;
  return {
    name: (fullName || email).slice(0, NAME_MAX),
    email,
    subject: SUBJECT,
    message: `Business: ${business}\nPhone: ${p || 'none'}\n\n${m || 'No message.'}`,
  };
};

type Outcome = 'idle' | 'sending' | 'sent' | 'tooMany' | 'failed';

interface Draft {
  open: boolean;
  phone: string;
  message: string;
  outcome: Outcome;
  ticket: string | null;
}

// Stands for the ticket number while the sentence is split around it.
const TICKET_MARK = '\u0000ticket\u0000';

const EMPTY: Draft = { open: false, phone: '', message: '', outcome: 'idle', ticket: null };

// The answer → what the card says. Only a 201 with a ticket number is "sent".
const outcomeOf = (res: unknown): { outcome: Outcome; ticket: string | null } => {
  const r = res as { status?: unknown; data?: { ticket_number?: unknown } } | null | undefined;
  const t = r?.data?.ticket_number;
  if (r?.status === 201 && typeof t === 'string' && t.trim() !== '') return { outcome: 'sent', ticket: t.trim() };
  if (r?.status === 429) return { outcome: 'tooMany', ticket: null };
  return { outcome: 'failed', ticket: null };
};

const fieldCls =
  'block w-full min-h-11 rounded-lg border border-gray-300 bg-white px-3 py-2 text-base text-gray-900 md:text-sm scroll-mt-20 scroll-mb-8 focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30';

const actionCls =
  'inline-flex h-11 items-center justify-center rounded-lg bg-[var(--color-primary)] px-5 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-primary-hover)] max-md:w-full';
// AM-520 B: "Request setup" has the pale look of a second button (as the
// form's Cancel); "Book a call" stays blue.
const secondCls =
  'inline-flex h-11 items-center justify-center rounded-lg border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-900 transition-colors hover:bg-gray-50 max-md:w-full';

interface CardProps {
  canRequest: boolean;
  onRequestOut?: (out: boolean) => boolean;
}

// onRequestOut (review F-6): the page is told when a request goes out and
// when it is answered; it may refuse the start (false) while the page is
// leaving by "Use the Document Organizer instead".
// forSale (CON-14c): the state of the sale, CONSTRUCTION_FOR_SALE unless a
// test gives it. false: nothing is drawn and nothing is asked.
export const ConstructionCard: FC<CardProps & { forSale?: boolean }> = ({
  forSale = CONSTRUCTION_FOR_SALE,
  ...props
}) => (forSale ? <ForSaleCard {...props} /> : null);

const ForSaleCard: FC<CardProps> = ({ canRequest, onRequestOut }) => {
  const account = useSelector((st: RootState) => st.auth.user);
  const org = useOptionalOrgContext();
  const key = `${userKeyOf(account) ?? ''}|${org?.activeOrgId ?? ''}`;
  const businessName = org?.activeOrg?.org_name ?? null;

  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const d = drafts[key] ?? EMPTY;
  const update = (k: string, patch: Partial<Draft>) =>
    setDrafts((prev) => ({ ...prev, [k]: { ...(prev[k] ?? EMPTY), ...patch } }));

  // One press, one call, per business, even for two presses in one tick.
  const inFlight = useRef<Set<string>>(new Set());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const buttonRef = useRef<HTMLButtonElement>(null);
  const phoneRef = useRef<HTMLInputElement>(null);
  const sentRef = useRef<HTMLParagraphElement>(null);
  const focusNext = useRef<'phone' | 'button' | 'sent' | null>(null);
  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    if (target === 'phone') phoneRef.current?.focus();
    else if (target === 'button') buttonRef.current?.focus();
    else sentRef.current?.focus();
  });

  const phoneId = useId();
  const messageId = useId();
  const hintId = useId();

  const openForm = () => {
    focusNext.current = 'phone';
    update(key, { open: true });
  };
  const closeForm = () => {
    if (d.outcome === 'sending') return;
    focusNext.current = 'button';
    update(key, { open: false, outcome: d.outcome === 'sent' ? 'sent' : 'idle' });
  };

  const keyRef = useRef(key);
  keyRef.current = key;

  const send = async () => {
    const k = key;
    const current = drafts[k] ?? EMPTY;
    if (inFlight.current.has(k) || current.outcome === 'sent' || !canRequest) return;
    if (onRequestOut && !onRequestOut(true)) return;
    inFlight.current.add(k);
    const payload = requestBody(account, businessName, current.phone, current.message);
    update(k, { outcome: 'sending' });
    let result: { outcome: Outcome; ticket: string | null };
    try {
      result = outcomeOf(await api.post(SUPPORT_URL, payload, { timeout: REQUEST_TIMEOUT_MS }));
    } catch (err) {
      result = outcomeOf((err as { response?: unknown } | null)?.response);
    }
    inFlight.current.delete(k);
    onRequestOut?.(false);
    if (!mounted.current) return;
    if (result.outcome === 'sent' && k === keyRef.current) focusNext.current = 'sent';
    update(k, result.outcome === 'sent' ? { ...result, open: false } : result);
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    void send();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      closeForm();
    }
  };

  const sent = d.outcome === 'sent' && d.ticket !== null;
  const showAction = canRequest || sent;
  const sending = d.outcome === 'sending';

  return (
    <div
      data-testid="plan-construction"
      className="mt-6 rounded-2xl border border-gray-200 bg-white p-6 text-gray-900 shadow-sm"
    >
      <h3 className="text-lg font-semibold">{CONSTRUCTION_TEXT.title}</h3>
      <div className="mt-3 text-xl font-bold">{CONSTRUCTION_TEXT.price}</div>
      <p className="mt-3 text-sm text-gray-600">{CONSTRUCTION_TEXT.contractors}</p>
      <p className="mt-2 text-sm text-gray-600">{CONSTRUCTION_TEXT.includes}</p>

      {showAction && (
        <div className="mt-5">
          <div role="status">
            {sent && (
              <p
                ref={sentRef}
                tabIndex={-1}
                data-testid="construction-sent"
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 focus:outline-none"
              >
                {/* The sentence stays one constant; the ticket number never breaks at its hyphens. */}
                {CONSTRUCTION_TEXT.sent(TICKET_MARK)
                  .split(TICKET_MARK)
                  .map((part, i) =>
                    i === 0 ? (
                      part
                    ) : (
                      <span key={i}>
                        <span className="whitespace-nowrap">{d.ticket}</span>
                        {part}
                      </span>
                    ),
                  )}
              </p>
            )}
          </div>

          {/* CON-14c: "Book a call" first, beside "Request setup", wherever
              a request may be made (canRequest). */}
          {canRequest && (
            <div className={`flex flex-col gap-3 md:flex-row md:flex-wrap${sent ? ' mt-3' : d.open ? ' mb-4' : ''}`}>
              <a
                href={BOOK_CALL_URL}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="construction-book-call"
                className={actionCls}
              >
                {CONSTRUCTION_TEXT.bookCall}
                <span className="sr-only"> {CONSTRUCTION_TEXT.newWindow}</span>
              </a>
              {!sent && !d.open && (
                <button ref={buttonRef} type="button" onClick={openForm} className={secondCls}>
                  {CONSTRUCTION_TEXT.button}
                </button>
              )}
            </div>
          )}

          {!sent && canRequest && d.open && (
            <form noValidate onSubmit={onSubmit} onKeyDown={onKeyDown} data-testid="construction-form" className="max-w-xl space-y-4">
              <div>
                <label htmlFor={phoneId} className="mb-1 block text-sm font-medium text-gray-700">
                  {CONSTRUCTION_TEXT.phoneLabel}
                </label>
                <input
                  ref={phoneRef}
                  id={phoneId}
                  type="tel"
                  inputMode="tel"
                  autoComplete="off"
                  maxLength={PHONE_MAX}
                  value={d.phone}
                  readOnly={sending}
                  onChange={(e) => update(key, { phone: e.target.value })}
                  className={fieldCls}
                />
              </div>
              <div>
                <label htmlFor={messageId} className="mb-1 block text-sm font-medium text-gray-700">
                  {CONSTRUCTION_TEXT.messageLabel}
                </label>
                <textarea
                  id={messageId}
                  rows={4}
                  autoComplete="off"
                  maxLength={MESSAGE_MAX}
                  aria-describedby={hintId}
                  value={d.message}
                  readOnly={sending}
                  onChange={(e) => update(key, { message: e.target.value })}
                  className={fieldCls}
                />
                <p id={hintId} className="mt-1 text-xs text-gray-600">
                  {CONSTRUCTION_TEXT.messageHint}
                </p>
              </div>
              {(d.outcome === 'tooMany' || d.outcome === 'failed') && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                  {d.outcome === 'tooMany' ? CONSTRUCTION_TEXT.tooMany : CONSTRUCTION_TEXT.failed}
                </p>
              )}
              <div className="flex flex-col gap-3 sm:flex-row">
                <button
                  type="submit"
                  aria-disabled={sending}
                  className="inline-flex h-11 items-center justify-center rounded-lg bg-[var(--color-primary)] px-5 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-primary-hover)] aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                >
                  {sending ? CONSTRUCTION_TEXT.sending : CONSTRUCTION_TEXT.send}
                </button>
                <button
                  type="button"
                  aria-disabled={sending}
                  onClick={closeForm}
                  className="inline-flex h-11 items-center justify-center rounded-lg border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-900 transition-colors hover:bg-gray-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
                >
                  {CONSTRUCTION_TEXT.cancel}
                </button>
              </div>
            </form>
          )}

          {!sent && canRequest && <p className="mt-3 text-sm text-gray-600">{CONSTRUCTION_TEXT.after}</p>}
        </div>
      )}
    </div>
  );
};

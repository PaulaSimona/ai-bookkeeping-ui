// S98 G61d (AM-493): the saved invoice in words, at every width. The form's own
// words for the terms and the tax (InvoiceForm.tsx TERMS and TAX_TREATMENTS; a
// test holds the two lists equal), a quantity without empty decimals, and what a
// draft says where the server has not worked out the money yet. Text only: no
// number here is ever computed (the quantity is trimmed as a string).
import type { TaxTreatment } from '@/types/salesInvoice';

export const TERMS_WORDS: Record<string, string> = {
  due_on_receipt: 'Due on receipt',
  net_15: 'Net 15',
  net_30: 'Net 30',
  net_60: 'Net 60',
};

export const TAX_WORDS: Record<TaxTreatment, string> = {
  taxable: 'Taxable',
  zero_rated: 'Zero-rated',
  exempt: 'Exempt',
};

export const DRAFT_DUE_DATE = 'Set when you issue it';
export const DRAFT_TOTALS = 'The tax and the totals are added when you issue the invoice.';

// No terms: a dash, as before. A code the form does not know: as it came.
export const termsWords = (code: string | null | undefined): string => {
  if (!code) return '—';
  return TERMS_WORDS[code] ?? code;
};

export const taxWords = (treatment: string): string =>
  TAX_WORDS[treatment as TaxTreatment] ?? treatment;

// "11.0000" → "11", "12.5000" → "12.5", "0.3333" stays; anything else as it came.
export const quantityWords = (q: string | null | undefined): string => {
  if (q == null || q === '') return '—';
  const m = /^(-?\d+)\.(\d*?)0*$/.exec(q);
  if (!m) return q;
  return m[2] ? `${m[1]}.${m[2]}` : m[1];
};

// INV-5U (AM-558 C): the page of an invoice. Every number on it is the
// server's: the words below only arrange the server's strings; nothing here
// adds, subtracts or multiplies a number.
export const DRAFT_NUMBER = 'The number is given when you issue it.';
export const HOLDBACK_TAX_WAITS = 'Tax on the holdback is charged when the holdback is billed.';
export const T_WORK = 'Work';
export const T_DUE_NOW = 'Due now';
export const T_SUBTOTAL = 'Subtotal';
export const T_TOTAL = 'Total';
export const T_TAX = 'Tax';
export const T_AMOUNT = 'Amount';
export const lessHoldback = (percentWords: string) => `Less holdback ${percentWords}`;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "2026-12-30" → "Dec 30, 2026" (AM-558 B 3, C 3). Read from the string alone:
// no clock, no time zone. Anything else as it came; none is a dash.
export const dateWords = (iso: string | null | undefined): string => {
  if (iso == null || iso === '') return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso;
  const month = MONTHS[Number(m[2]) - 1];
  const day = Number(m[3]);
  if (!month || day < 1 || day > 31) return iso;
  return `${month} ${day}, ${m[1]}`;
};

// A line's frozen rate, a fraction as the server keeps it ("0.0500"), in
// percent words ("5%"): the decimal point moved two places in the string,
// no arithmetic. Anything that is not such a string: null (the caller keeps
// its words).
export const rateWords = (rate: string | null | undefined): string | null => {
  if (rate == null) return null;
  const m = /^(\d+)(?:\.(\d*))?$/.exec(rate);
  if (!m) return null;
  const frac = (m[2] ?? '').padEnd(2, '0');
  const whole = (m[1] + frac.slice(0, 2)).replace(/^0+(?=\d)/, '');
  const rest = frac.slice(2).replace(/0+$/, '');
  return `${whole}${rest ? `.${rest}` : ''}%`;
};

// A money string the server gave is 0 ("0", "0.00", "-0.00"): read, not computed.
export const isZeroMoney = (v: string | null | undefined): boolean => v == null || /^-?0*(\.0*)?$/.test(v) || v === '';

// INV-5U (AM-558 C 4, AM-559 B): "Send invoice" says where the invoice goes,
// and where the client's answer goes.
export const SEND_TITLE = 'Send invoice';
export const SEND_TO = 'Send to';
export const SEND_HINT = 'We e-mail the PDF to this address.';
export const SEND_NO_ADDRESS = 'This client has no e-mail address yet. Type one.';
// AM-565 1: no address known, and the client was not read (archived, past the
// customers' list's 200 names, the list failed or still on its way).
export const SEND_TYPE_ADDRESS = "Type your client's e-mail address.";
export const sendOnlyThisTime = (clientAddress: string) => `Only for this time. The client's address stays ${clientAddress}.`;
export const SEND_ANSWER_OWNER = "Your client's answer goes to your e-mail address.";
export const SEND_ANSWER_ACCOUNTANT = "Your client's answer goes to the business owner's e-mail address.";
// AM-562 2: in place of "Send queued.", once the server took the send (202).
// AM-564 B 4: a credit note says credit note.
export const onItsWay = (address: string, credit = false) => `The ${credit ? 'credit note' : 'invoice'} is on its way to ${address}.`;
export const SEND_TITLE_CREDIT = 'Send credit note';

// INV-5W (AM-564 B 3): "Issue invoice" says for how much (the server's figure,
// under the same word as the page's last row) and to whom.
export const ISSUE_TITLE = 'Issue invoice';
export const toClient = (name: string) => `To ${name}`;
export const ISSUE_WORDS =
  'It gets its number and goes into your books. After that it cannot be changed: a mistake is corrected with a credit note.';

// INV-5W (AM-566 2): opening "Issue invoice" reads the invoice again; until the
// answer is there, and when there is none, these stand in place of the amount
// and the client, and "Issue" is grey.
export const ISSUE_READING = 'Reading the invoice…';
export const ISSUE_NOT_READ = 'Could not read the invoice again. Close this window and try again.';

// INV-5W (AM-566 4): a press whose answer never came. It may be done.
export const NO_ANSWER = 'We got no answer. Look at the invoice before you try again.';

// With a holdback (an amount, or a tax that waits for it) the last row is "Due now", else "Total".
export const isHeld = (holdback: string | null | undefined, taxWaits: boolean): boolean => !isZeroMoney(holdback) || taxWaits;

// INV-5W (AM-564 B 5): a holdback invoice whose lines the server does not give.
export const PDF_LISTS = 'The PDF lists what this invoice bills.';

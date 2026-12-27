// S98 FX-UI items 6-7 (AM-105 #6, AM-112, AM-116 #4): what the staff review
// queue says about a draft's total, its currency and its routing reason.
// Local to the staff queue on purpose: the token `total_mismatch` is also a
// refusal code of the tax-review endpoint, mapped to its own sentence in
// TaxDecisionForm's TAX_DECISION_REFUSALS; this label never goes there.
import { humanizeCode } from '@/components/internal/ui';
import type { ReviewEntry } from '@/hooks/useInternalReview';

// AM-125 D4.
export const QUEUE_REASON_LABELS: ReadonlyMap<string, string> = new Map([
  ['total_mismatch', 'Total does not match the document'],
  ['own_business_counterparty', 'The other side is this business itself. Check if it is a bill or a sale.'],
]);

export const queueReasonLabel = (code: string | null | undefined): string =>
  (code ? QUEUE_REASON_LABELS.get(code) : undefined) ?? humanizeCode(code);

export const DOCUMENT_TOTAL_LABEL = 'Document total';
export const DRAFT_DEBITS_LABEL = 'Draft debits';
export const NO_DOCUMENT_TOTAL = 'No total was read from the document';
export const TOTALS_DIFFER = "The draft's debits differ from the document's total.";

// AM-125 D5, verbatim; shown beside a document draft (source_document_id
// present) whose routing_reason is foreign_currency (AM-130 #2).
export const FOREIGN_STEPS_INTRO =
  "Post this through Reject & correct, in the business's currency, at the amount the card or bank charged. For a bill paid in another currency on this business's card or account:";
export const FOREIGN_STEPS = [
  '1. Wait for the bank line. Leave this draft held until it arrives.',
  "2. Post the bank line's draft first.",
  "3. Reject & correct this draft at exactly the bank line's amount, on the same account.",
  '4. Merge this entry into the bank entry.',
] as const;
export const FOREIGN_STEPS_WARNING =
  'Never stop after step 3: that alone records the expense twice.';

// AM-130 D6, verbatim; shown in place of D5 beside a foreign_currency draft
// with no source_document_id (a bank line drafted in another currency).
export const FOREIGN_BANK_NOTE =
  "This bank line is in another currency, and the app does not convert currencies yet. Leave it held for now, or post it through Reject & correct in the business's currency if you know the amount it came to.";

// The row carries no business currency (ReviewEntrySerializer at 11a1bf9),
// so a foreign document is recognised by its routing reason.
export const FOREIGN_REASON = 'foreign_currency';
export const isForeignDraft = (e: Pick<ReviewEntry, 'routing_reason'>): boolean =>
  e.routing_reason === FOREIGN_REASON;

// A credit note's document may print its total negative (-20.00) while the
// draft's debits are positive (20.00): those compare by size.
export const CREDIT_NOTE_REASONS: ReadonlySet<string> = new Set([
  'credit_note_received_manual_review',
  'credit_note_issued_manual_review',
]);

const DECIMAL = /^\s*([+-])?(\d*)(?:\.(\d*))?\s*$/;

/**
 * A decimal amount as whole cents (BigInt), rounded half away from zero at
 * the third decimal; null when it is not a plain decimal. String arithmetic
 * only: money is never compared through a float.
 */
export const toCents = (value: string | number | null | undefined): bigint | null => {
  if (value == null) return null;
  const m = DECIMAL.exec(String(value));
  if (!m) return null;
  const [, sign, whole = '', frac = ''] = m;
  if (!whole && !frac) return null;
  const padded = `${frac}000`;
  let cents = BigInt(whole || '0') * 100n + BigInt(padded.slice(0, 2));
  if (Number(padded[2]) >= 5) cents += 1n;
  return sign === '-' ? -cents : cents;
};

export type TotalsCheck =
  | 'no_total' // the document gave no total
  | 'foreign' // different currencies: no comparison
  | 'unknown' // a number could not be read
  | 'equal'
  | 'differ';

/**
 * Compare the document's total with the draft's debits, to the cent, on any
 * document draft whatever its routing reason. A note for the reviewer, never
 * a block.
 */
export const checkTotals = (
  e: Pick<ReviewEntry, 'document_total' | 'total_debits' | 'routing_reason'>,
): TotalsCheck => {
  if (e.document_total == null || e.document_total === '') return 'no_total';
  if (isForeignDraft(e)) return 'foreign';
  let doc = toCents(e.document_total);
  let debits = toCents(e.total_debits);
  if (doc == null || debits == null) return 'unknown';
  if (e.routing_reason && CREDIT_NOTE_REASONS.has(e.routing_reason)) {
    if (doc < 0n) doc = -doc;
    if (debits < 0n) debits = -debits;
  }
  return doc === debits ? 'equal' : 'differ';
};

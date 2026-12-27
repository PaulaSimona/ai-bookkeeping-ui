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

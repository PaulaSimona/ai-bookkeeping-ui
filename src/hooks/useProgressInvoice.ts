// useProgressInvoice (CON-7U, AM-551) — the data layer of the progress invoice
// on the screens: the preview (it writes nothing), the draft made or written
// again, and a draft deleted in the books. Owner lane only; nothing here is
// used by Tier 1.
//
// Shapes and bodies copied from the backend, con/con7b-progress-invoice
// 4f1a065: construction/progress_invoice_serializers.py (PreviewInput,
// InvoiceInput: every body has a fixed list of keys), progress_invoice_service.py
// (row_answer, preview, made_answer, WORDS) and the real answers of Maple St in
// con7b_report.md. AM-553 adds three keys (CON-7b commit 4): items[].left,
// items[].in_draft (with `replaces`) and the one job's `foreman_link`. A key
// that is missing leaves its button, its start value or its line out.
//
// Every number is the server's string: the screens never add, subtract or
// round one. A typed quantity is read here into the text that is sent, and
// that text is what the field shows once it is left.
import { useEffect, useState } from 'react';
import api from '@/utils/api';
import type { Res } from '@/hooks/useEstimates';
import { useOrgNow } from '@/hooks/useOrgNow';
import { jobUrl, lostAnswer } from '@/hooks/useJobs';

const id = (value: string) => encodeURIComponent(value);
export const previewUrl = (jobId: string) => `${jobUrl(jobId)}progress-invoice/preview/`;
export const progressInvoiceUrl = (jobId: string) => `${jobUrl(jobId)}progress-invoice/`;
export const SALES_INVOICES_URL = '/api/accounting/sales-invoices/';
export const salesInvoiceUrl = (invoiceId: string) => `${SALES_INVOICES_URL}${id(invoiceId)}/`;
export const projectUrl = (projectId: string) => `/api/accounting/projects/${id(projectId)}/`;
export const invoicePath = (invoiceId: string) => `/accounting/invoices/${id(invoiceId)}`;

// ── Shapes ───────────────────────────────────────────────────────────────────
export type InvoiceState = 'draft' | 'issued' | 'sent' | 'partial' | 'paid' | 'voided' | 'deleted';
export interface PreviewItem {
  job_item_id: string;
  position: number;
  description: string;
  unit: string;
  unit_price: string;
  contract: string;
  billed: string;
  reported: string;
  proposed: string;
  this: string;
  amount: string;
  over: boolean;
  rounding: { billed: string; item_total: string; difference: string } | null;
  // AM-553 A 1, 2 (CON-7b commit 4).
  left?: string;
  in_draft?: string | null;
}
export interface Earlier {
  number: number;
  invoice_id: string | null;
  invoice_number: number | null;
  date: string | null;
  state: InvoiceState;
  amount: string | null;
}
export interface Preview {
  job_id: string;
  job_number: string;
  // AM-556 E (CON-7C): "closed" — the figures and the list of a closed job, proposed 0.
  job_status?: string;
  holdback_percent: string;
  issue_date: string;
  payment_terms: string;
  payment_days_without_term?: number;
  contract_amount?: string;
  items_total?: string;
  items: PreviewItem[];
  work: string;
  holdback: string | null;
  tax_now: string | null;
  due_now: string | null;
  tax_problem: { code: string; detail: string } | null;
  over_contract: boolean;
  may_confirm: boolean;
  earlier: Earlier[];
  by_hand: { count: number; amount: string };
  invoiced_total: string;
  left_total: string;
  proposed_total: string;
}
// 409 over_contract: the items over what the contract has left.
export interface OverItem {
  job_item_id: string;
  position: number;
  description: string;
  contract: string;
  billed: string;
  left: string;
  asked: string;
}
export interface Made {
  id: string | null;
  progress_invoice_id: string;
  number: number;
  job_id: string;
  state: InvoiceState;
  created: boolean;
  changed: boolean;
  payment_days_without_term?: number;
}

// ── Bodies: each built from its own fixed list of keys ───────────────────────
export const PREVIEW_KEYS = ['quantities', 'issue_date', 'replaces'] as const;
export const INVOICE_KEYS = [...PREVIEW_KEYS, 'client_key', 'account', 'notes', 'confirm_over', 'seen'] as const;
export interface Quantity {
  job_item_id: string;
  quantity: string;
}
export interface PreviewBody {
  quantities?: Quantity[];
  issue_date?: string;
  replaces?: string;
}
// AM-556 D: the preview's own billed of each item, as the screen read it.
export interface Seen {
  job_item_id: string;
  billed: string;
}
export interface InvoiceBody extends PreviewBody {
  client_key: string;
  seen?: Seen[];
  account?: string;
  notes?: string;
  confirm_over?: boolean;
}
const only = (body: Record<string, unknown>, keys: readonly string[]) => {
  const out: Record<string, unknown> = {};
  for (const key of keys) if (body[key] !== undefined) out[key] = body[key];
  return out;
};

// One client_key a form: the same at every try (E).
export const newClientKey = (): string => crypto.randomUUID();

// ── Calls ────────────────────────────────────────────────────────────────────
export const askPreview = (jobId: string, body: PreviewBody) => api.post(previewUrl(jobId), only(body as unknown as Record<string, unknown>, PREVIEW_KEYS));
export const makeProgressInvoice = (jobId: string, body: InvoiceBody) => api.post(progressInvoiceUrl(jobId), only(body as unknown as Record<string, unknown>, INVOICE_KEYS));
export const deleteDraft = (invoiceId: string) => api.delete(salesInvoiceUrl(invoiceId));
export const readProject = (projectId: string) => api.get(projectUrl(projectId));

export const isPreview = (data: unknown): data is Preview =>
  !!data && typeof data === 'object' && Array.isArray((data as Preview).items) && Array.isArray((data as Preview).earlier) && typeof (data as Preview).work === 'string';
export const isMade = (data: unknown): data is Made => !!data && typeof data === 'object' && typeof (data as Made).progress_invoice_id === 'string';
export const codeOf = (res: Res): string | null => (typeof res?.data?.code === 'string' ? (res.data.code as string) : null);
export const detailOf = (res: Res): string | null => (typeof res?.data?.detail === 'string' && res.data.detail ? (res.data.detail as string) : null);

// ── A typed quantity (C 6) ───────────────────────────────────────────────────
// A comma or a dot as in the daily report; three decimals; one comma followed
// by exactly three digits, with something other than 0 before it, is a
// thousand (1,234 = 1234; 0,500 = 0.5; 1,5 = 1.5). An empty field is 0. The
// text returned is sent, and it is what the field shows once it is left. The
// words of a wrong number are the server's (progress_invoice_serializers._FIXED).
export const Q_NOT_VALID = 'Not valid.';
export const Q_DECIMALS = 'Too many decimals.';
export const Q_DIGITS = 'Too many digits.';
// InvoiceInput: max_digits 11, 3 decimals (up to 99,999,999.999).
const WHOLE_DIGITS = 8;
export type ReadQuantity = { ok: true; text: string } | { ok: false; error: string };
export const readQuantity = (raw: string): ReadQuantity => {
  let t = raw.trim();
  if (t === '') return { ok: true, text: '0' };
  const thousand = /^([1-9]\d{0,2}),(\d{3})(\.\d*)?$/.exec(t);
  if (thousand) t = `${thousand[1]}${thousand[2]}${thousand[3] ?? ''}`;
  else if ((t.match(/,/g) ?? []).length === 1 && !t.includes('.')) t = t.replace(',', '.');
  const m = /^(\d*)(?:\.(\d*))?$/.exec(t);
  if (!m || (m[1] === '' && (m[2] ?? '') === '')) return { ok: false, error: Q_NOT_VALID };
  const whole = m[1].replace(/^0+(?=\d)/, '') || '0';
  const frac = (m[2] ?? '').replace(/0+$/, '');
  if (frac.length > 3) return { ok: false, error: Q_DECIMALS };
  if (whole.length > WHOLE_DIGITS) return { ok: false, error: Q_DIGITS };
  return { ok: true, text: frac ? `${whole}.${frac}` : whole };
};

// A server quantity ("400.000", "40.500") as a person reads it ("400", "40.5").
export const plainQuantity = (server: string | null | undefined): string => {
  if (server == null) return '';
  const m = /^(\d+)(?:\.(\d+))?$/.exec(server);
  if (!m) return server;
  const frac = (m[2] ?? '').replace(/0+$/, '');
  return frac ? `${m[1]}.${frac}` : m[1];
};
// "0", "0.000": nothing (a comparison of the text, never a sum).
export const isZero = (server: string | null | undefined): boolean => plainQuantity(server) === '0';

// ── The preview of the job's page: called once with {} ───────────────────────
// `round` asks again ("Try again", after a write). A refusal (job_not_open on
// a closed job) keeps the server's words; an answer after another business
// was chosen, or after the page is gone, does nothing.
export type PreviewState =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'refused'; code: string | null; words: string | null }
  | { kind: 'preview'; preview: Preview };

export const useJobPreview = (jobId: string, on: boolean, round: number): PreviewState => {
  const orgRef = useOrgNow();
  const key = `${jobId}|${round}`;
  const [held, setHeld] = useState<{ key: string; value: PreviewState } | null>(null);
  useEffect(() => {
    if (!on) return undefined;
    let gone = false;
    const org = orgRef.current;
    void (async () => {
      let res: Res;
      try {
        res = await askPreview(jobId, {});
      } catch {
        res = undefined;
      }
      if (gone || res === null || orgRef.current !== org) return;
      const value: PreviewState =
        res?.status === 200 && isPreview(res.data)
          ? { kind: 'preview', preview: res.data }
          : res?.status === 409 && codeOf(res)
          ? { kind: 'refused', code: codeOf(res), words: detailOf(res) }
          : { kind: 'failed' };
      setHeld({ key, value });
    })();
    return () => {
      gone = true;
    };
    // `key` carries the job and the round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, key]);
  if (held && held.key === key) return held.value;
  // Asked again (after a delete): the figures read stay until the answer.
  if (held && held.key.startsWith(`${jobId}|`) && held.value.kind === 'preview') return held.value;
  return { kind: 'loading' };
};

export { lostAnswer };

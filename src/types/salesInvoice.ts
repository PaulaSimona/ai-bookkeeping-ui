// Sales-invoice shared types (§INV UI, S41). Mirrors the backend
// SalesInvoiceReadSerializer / write shapes. Money values are backend Decimal
// STRINGS — display-only, never arithmetic in JS.

export type InvoiceKind = 'invoice' | 'credit_note' | 'holdback';
export type InvoiceStatus =
  | 'draft' | 'issued' | 'sent' | 'partial' | 'paid' | 'voided';
export type TaxTreatment = 'taxable' | 'zero_rated' | 'exempt';

export interface SalesInvoiceLine {
  id: string;
  position: number;
  description: string;
  quantity: string;
  unit_price: string;
  account: string;
  account_code: string;
  account_name: string;
  tax_treatment: TaxTreatment;
  tax_rate: string | null;
  tax_amount: string | null;
  // INV-5 (AM-558 A 2): the line's amount, the server's own (absent on an older server).
  amount?: string | null;
}

export interface SalesInvoicePayment {
  id: string;
  amount: string;
  payment_date: string;
  method: string;
  bank_transaction: string | null;
  notes: string;
  created_at: string;
}

export interface SalesInvoice {
  id: string;
  kind: InvoiceKind;
  counterparty: string;
  related_invoice: string | null;
  status: InvoiceStatus;
  invoice_number: number | null;
  issue_date: string | null;
  due_date: string | null;
  payment_terms: string;
  currency: string;
  subtotal: string | null;
  tax_total: string | null;
  total: string | null;
  payment_instructions: string;
  notes: string;
  journal_entry: string | null;
  created_at: string;
  updated_at: string;
  lines: SalesInvoiceLine[];
  payments: SalesInvoicePayment[];
  is_overdue: boolean;
  // CON-7a: the job's project and holdback on the books' read (absent on an older server).
  project_id?: string | null;
  project_name?: string | null;
  holdback_percent?: string | null;
  // CON-7a: set at issue, 0 on every other document (absent on an older server).
  holdback_amount?: string | null;
  holdback_tax_deferred?: string | null;
  holdback_tax_timing?: string | null;
  // INV-5 (AM-558 A 2, B 4; inv5_report.md "FOR THE SCREENS"): the tax by its
  // name for the totals ("GST 5%", "HST 13%", "Tax"), and a draft's figures.
  // Absent on an older server.
  tax_name?: string | null;
  figures?: DraftFigures | null;
  // INV-5F (AM-564 A 9; inv5f_report.md "FOR THE SCREENS"), on the read of ONE
  // invoice only, absent on an older server. The address "Send" uses when none
  // is typed, frozen at the issue ("" when there was none, null for a draft);
  // and the lines a holdback invoice's paper prints (null for every other one).
  bill_to_email?: string | null;
  holdback_lines?: HoldbackLine[] | null;
}

export interface HoldbackLine {
  description: string;
  amount: string;
}

// INV-5 (AM-558 A 1, 2): what "Issue" would make now, or its refusal in its
// own words. An object for a draft invoice with at least one line; null for
// everything else.
export interface DraftFigureLine {
  id: string;
  amount: string | null;
  tax_rate: string | null;
  tax_amount: string | null;
}

export interface DraftFigures {
  issue_date: string | null;
  currency: string | null;
  lines: DraftFigureLine[];
  subtotal: string | null;
  holdback_percent: string | null;
  holdback: string | null;
  tax: string | null;
  tax_on_holdback: string | null;
  tax_waits: boolean;
  total: string | null;
  tax_name: string | null;
  refused: { detail: string; error_code?: string | null } | null;
}

// Client-authored line input — the server computes all money. The client NEVER
// sends totals/status/number.
export interface InvoiceLineInput {
  description: string;
  quantity: string;
  unit_price: string;
  account: string; // account UUID
  tax_treatment: TaxTreatment;
}

export interface InvoiceCreatePayload {
  counterparty: string;
  payment_terms?: string;
  issue_date?: string | null;
  notes?: string;
  payment_instructions?: string;
  lines: InvoiceLineInput[];
}

export interface PaymentPayload {
  amount: string;
  payment_date: string;
  method?: string;
}

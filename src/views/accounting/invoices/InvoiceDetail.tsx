// §INV detail (S41 UI). Header (number + status + overdue), customer, dates,
// line items, server-computed totals, payments, and the action bar. Money is
// display-only. Write actions gate on canWrite; PDF is a read (always shown).
//
// S98 G61d (AM-493): under 768 px (never on paper) the title stands alone and
// the buttons go below it; each line is a block (the description, quantity ×
// unit price, the tax, the account in grey) and so is each payment. From 768 px
// up, and on paper, the tables are as before. At every width the quantity,
// the terms and the tax are in words (invoiceWords.ts), a draft says when its
// due date and its totals come, and the page opens at its top (after Save at
// the end of a long form, <main> kept its place and the title sat under the
// phone's bar).
//
// INV-5U (AM-558 C 1 to C 3): each line shows its amount (the server's); a
// draft shows the server's figures of what issuing would make now, or the
// engine's refusal in its words; with a holdback, draft or issued: Work, Less
// holdback, the tax by its name, Due now (and the tax that waits for the
// holdback); without: Subtotal, the tax by its name, Total. The column "Tax"
// shows the rate when the holdback's tax waits. Dates in words. Nothing is
// added up or multiplied here: an older server's answer shows as before.
//
// INV-5W (AM-564 B 5, B 6, B 9): a holdback invoice says so and shows the lines
// its paper prints; a zero-rated or exempt line says so in "Tax" on every
// document; a client's name with a very long word breaks inside the page.
import { type FC, useLayoutEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

import { Card } from '@/components/t2/Card';
import { PageHeader } from '@/components/t2/PageHeader';
import { StatusBadge } from '@/components/t2/StatusBadge';
import { TableShell, TableRow, type T2Column } from '@/components/t2/TableShell';
import { useOrgMe } from '@/hooks/useAccounts';
import {
  fmtMoney,
  invoiceNumberLabel,
  statusMeta,
  useSalesInvoice,
  useCounterpartyOptions,
  secondaryBtn,
} from '@/hooks/useSalesInvoices';
import { InvoiceActionBar } from './InvoiceActions';
import { BillFromBanner } from '@/components/accounting/BillFromBanner';
import type { DraftFigures, SalesInvoice, SalesInvoiceLine } from '@/types/salesInvoice';
import { percentWords } from '@/views/accounting/jobs/texts';
import {
  DRAFT_DUE_DATE,
  DRAFT_NUMBER,
  DRAFT_TOTALS,
  HOLDBACK_TAX_WAITS,
  PDF_LISTS,
  T_AMOUNT,
  T_DUE_NOW,
  T_SUBTOTAL,
  T_TAX,
  T_TOTAL,
  T_WORK,
  dateWords,
  isHeld,
  isZeroMoney,
  lessHoldback,
  quantityWords,
  rateWords,
  taxWords,
  termsWords,
} from './invoiceWords';
import { DraftReady, ProgressDraftParts } from './ProgressDraft';

// Under 768 px and on screen only: PageHeader's own row becomes a column (the
// shared component is unchanged). The tables are shown from 768 px and on
// paper; the blocks under 768 px on screen.
export const HEADER_PHONE = 'not-print:max-md:[&>div]:flex-col';
export const WIDE_ONLY = 'not-print:max-md:hidden';
export const PHONE_ONLY = 'hidden not-print:max-md:block';
// The client's name under the title (PageHeader's own subtitle, unchanged).
const NAME_BREAKS = '[&_h1+p]:[overflow-wrap:anywhere]';

const LINE_COLS: T2Column[] = [
  { label: 'Description', fr: 2.2 },
  { label: 'Account', fr: 1.6 },
  { label: 'Qty', fr: 0.6, align: 'right' },
  { label: 'Unit price', fr: 1, align: 'right' },
  { label: 'Tax', fr: 1, align: 'right' },
];
// With the server's line amounts (INV-5), one more column at the end.
const LINE_COLS_AMOUNT: T2Column[] = [...LINE_COLS, { label: T_AMOUNT, fr: 1, align: 'right' }];

// A holdback invoice (B 5): as on its paper, what it bills and the amount.
const HOLDBACK_COLS: T2Column[] = [
  { label: 'Description', fr: 4 },
  { label: T_AMOUNT, fr: 1, align: 'right' },
];

const PAY_COLS: T2Column[] = [
  { label: 'Date', fr: 1 },
  { label: 'Method', fr: 1 },
  { label: 'Amount', fr: 1, align: 'right' },
];

export const InvoiceDetail: FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { role } = useOrgMe();
  const canWrite = role === 'owner' || role === 'accountant';
  const { invoice, isLoading, error, refetch, reread } = useSalesInvoice(id);
  const { byId } = useCounterpartyOptions();
  const pageRef = useRef<HTMLDivElement>(null);
  const shownId = invoice?.id;

  // The page opens at its top, whatever place <main> kept from the page before.
  useLayoutEffect(() => {
    if (isLoading || !shownId) return;
    pageRef.current?.scrollIntoView?.({ block: 'start' });
  }, [isLoading, shownId]);

  if (isLoading) return <div className="min-h-screen bg-gray-50 px-6 py-8 text-gray-500">Loading…</div>;
  if (error || !invoice) {
    return (
      <div className="min-h-screen bg-gray-50 px-6 py-8">
        <div className="mx-auto max-w-3xl">
          <div className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error ?? 'Invoice not found.'}</div>
          <button className={secondaryBtn + ' mt-4'} onClick={() => navigate('/accounting/invoices')}>Back to invoices</button>
        </div>
      </div>
    );
  }

  const cp = byId[invoice.counterparty];
  const meta = statusMeta(invoice.status, invoice.is_overdue);
  const isCredit = invoice.kind === 'credit_note';
  const isHoldback = invoice.kind === 'holdback';
  const kindWords = isCredit ? 'Credit note' : isHoldback ? 'Holdback invoice' : 'Invoice';
  const isDraft = invoice.status === 'draft';
  // INV-5: a draft's figures (null for every other document, absent on an older server).
  const figures = isDraft ? (invoice.figures ?? null) : null;
  const counted = figures && !figures.refused ? figures : null;
  // A draft has no currency of its own until it is issued: its figures' one.
  const cur = invoice.currency || counted?.currency || '';
  // The server works the money out at the issue; the screen never does.
  const noTotalsYet = isDraft && invoice.subtotal == null && invoice.tax_total == null && invoice.total == null;
  // AM-558 B 5 / C 2: with a holdback whose tax waits, the column shows the
  // rate; everywhere else its amounts (they add up to the tax). A draft's
  // line tax is its figures' (as "Issue" would freeze it), else its words.
  const figureLine = new Map((counted?.lines ?? []).map((f) => [f.id, f]));
  const taxWaits = counted ? counted.tax_waits === true : !isDraft && !isZeroMoney(invoice.holdback_tax_deferred);
  const taxCell = (l: SalesInvoiceLine) => {
    if (l.tax_treatment === 'zero_rated' || l.tax_treatment === 'exempt') return taxWords(l.tax_treatment);
    const f = figureLine.get(l.id);
    const amount = f ? f.tax_amount : l.tax_amount;
    if (amount == null) return taxWords(l.tax_treatment);
    return (taxWaits && rateWords(f ? f.tax_rate : l.tax_rate)) || fmtMoney(amount, cur);
  };
  const withAmounts = invoice.lines.some((l) => l.amount != null);
  const lineCols = withAmounts ? LINE_COLS_AMOUNT : LINE_COLS;
  const billed = isHoldback ? (invoice.holdback_lines ?? []) : [];
  const noLines = isHoldback ? PDF_LISTS : 'No lines.';

  return (
    <div ref={pageRef} className="min-h-screen bg-gray-50 text-gray-900">
      <div className="mx-auto max-w-4xl px-6 py-8">
        <button className="mb-4 text-sm text-gray-500 hover:text-gray-700" onClick={() => navigate('/accounting/invoices')}>
          ← Invoices
        </button>

        <div className={NAME_BREAKS}>
          <div className={HEADER_PHONE}>
            <PageHeader
              title={`${kindWords} ${invoiceNumberLabel(invoice)}`}
              subtitle={cp?.name}
              right={<InvoiceActionBar invoice={invoice} canWrite={canWrite} counterpartyName={cp?.name} counterpartyEmail={cp?.email} owner={role === 'owner'} onChanged={refetch} reread={reread} />}
            />
          </div>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <StatusBadge variant={meta.variant}>{meta.label}</StatusBadge>
          {invoice.related_invoice && (
            <button className="text-xs text-blue-600 hover:underline" onClick={() => navigate(`/accounting/invoices/${invoice.related_invoice}`)}>
              View related invoice
            </button>
          )}
        </div>

        {/* O-S41-8: pre-flight bill-from warning — only for a draft (issued
            invoices are snapshot-frozen, so identity gaps no longer matter). */}
        {invoice.status === 'draft' && <BillFromBanner isOwner={role === 'owner'} />}
        {/* CON-7U (AM-551 C 5, D): after "Make the draft" on the job's page. */}
        <DraftReady isDraft={isDraft} />

        <Card padding className="mt-5">
          <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <Meta label="Customer" value={cp?.name ?? '—'} />
            <Meta label="Issue date" value={dateWords(invoice.issue_date)} />
            <Meta label="Due date" value={invoice.due_date ? dateWords(invoice.due_date) : isDraft ? DRAFT_DUE_DATE : '—'} />
            <Meta label="Terms" value={termsWords(invoice.payment_terms)} />
          </div>
        </Card>
        {/* CON-7U (AM-551 F): a draft made from a job (the owner, construction on). */}
        {isDraft && invoice.kind === 'invoice' && invoice.project_id && <ProgressDraftParts invoice={{ ...invoice, project_id: invoice.project_id }} />}

        <Card className="mt-4">
          <div className={WIDE_ONLY} data-testid="invoice-lines-table">
            {billed.length > 0 ? (
              <TableShell columns={HOLDBACK_COLS}>
                {billed.map((l, i) => (
                  <TableRow
                    key={i}
                    columns={HOLDBACK_COLS}
                    cells={[l.description, <span className="font-medium tabular-nums text-gray-900">{fmtMoney(l.amount, cur)}</span>]}
                  />
                ))}
              </TableShell>
            ) : (
              <TableShell columns={lineCols} isEmpty={invoice.lines.length === 0} empty={noLines}>
                {invoice.lines.map((l) => (
                  <TableRow
                    key={l.id}
                    columns={lineCols}
                    cells={[
                      l.description,
                      <span className="text-gray-500">{l.account_code} {l.account_name}</span>,
                      <span className="tabular-nums">{quantityWords(l.quantity)}</span>,
                      <span className="tabular-nums">{fmtMoney(l.unit_price, cur)}</span>,
                      <span className="tabular-nums">{taxCell(l)}</span>,
                      ...(withAmounts ? [<span className="font-medium tabular-nums text-gray-900">{fmtMoney(l.amount, cur)}</span>] : []),
                    ]}
                  />
                ))}
              </TableShell>
            )}
          </div>
          <ul className={PHONE_ONLY} data-testid="invoice-lines-phone">
            {billed.map((l, i) => (
              <li key={i} className="border-b border-gray-50 px-4 py-3 last:border-0">
                <p className="break-words text-[13.5px] font-medium text-gray-900">{l.description}</p>
                <p className="mt-1 text-[13.5px] font-medium tabular-nums text-gray-900">{fmtMoney(l.amount, cur)}</p>
              </li>
            ))}
            {billed.length === 0 && invoice.lines.length === 0 && <li className="px-4 py-10 text-center text-[13.5px] text-gray-400">{noLines}</li>}
            {billed.length === 0 && invoice.lines.map((l) => (
              <li key={l.id} className="border-b border-gray-50 px-4 py-3 last:border-0">
                <p className="break-words text-[13.5px] font-medium text-gray-900">{l.description}</p>
                <p className="mt-1 break-words text-[13.5px] tabular-nums text-gray-700">
                  {quantityWords(l.quantity)} × {fmtMoney(l.unit_price, cur)}
                  {l.amount != null && (
                    <>
                      {' = '}
                      <span className="font-medium text-gray-900">{fmtMoney(l.amount, cur)}</span>
                    </>
                  )}
                </p>
                <p className="mt-0.5 break-words text-[13px] text-gray-600">
                  Tax: <span className="tabular-nums">{taxCell(l)}</span>
                </p>
                <p className="mt-0.5 break-words text-xs text-gray-500">{l.account_code} {l.account_name}</p>
              </li>
            ))}
          </ul>
          {figures?.refused ? (
            <p role="alert" className="border-t border-gray-100 bg-amber-50 px-4 py-4 text-sm text-amber-900">{figures.refused.detail}</p>
          ) : counted ? (
            <Totals sums={draftSums(counted)} cur={cur} note={DRAFT_NUMBER} />
          ) : noTotalsYet ? (
            <p className="border-t border-gray-100 px-4 py-4 text-sm text-gray-500">{DRAFT_TOTALS}</p>
          ) : (
            <Totals sums={documentSums(invoice)} cur={cur} credit={isCredit} />
          )}
        </Card>

        {invoice.payments.length > 0 && (
          <Card className="mt-4">
            <div className="px-4 pt-3 text-sm font-semibold text-gray-700">Payments</div>
            <div className={WIDE_ONLY} data-testid="invoice-payments-table">
              <TableShell columns={PAY_COLS}>
                {invoice.payments.map((p) => (
                  <TableRow
                    key={p.id}
                    columns={PAY_COLS}
                    cells={[dateWords(p.payment_date), p.method || '—', <span className="tabular-nums">{fmtMoney(p.amount, cur)}</span>]}
                  />
                ))}
              </TableShell>
            </div>
            <ul className={PHONE_ONLY} data-testid="invoice-payments-phone">
              {invoice.payments.map((p) => (
                <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-gray-50 px-4 py-3 last:border-0">
                  <div className="min-w-0">
                    <p className="text-[13.5px] text-gray-700">{dateWords(p.payment_date)}</p>
                    <p className="break-words text-xs text-gray-500">{p.method || '—'}</p>
                  </div>
                  <p className="ml-auto text-[13.5px] font-medium tabular-nums text-gray-900">{fmtMoney(p.amount, cur)}</p>
                </li>
              ))}
            </ul>
          </Card>
        )}

        {(invoice.notes || invoice.payment_instructions) && (
          <Card padding className="mt-4 text-sm text-gray-600">
            {invoice.notes && <p className="whitespace-pre-wrap">{invoice.notes}</p>}
            {invoice.payment_instructions && <p className="mt-2 whitespace-pre-wrap text-gray-500">{invoice.payment_instructions}</p>}
          </Card>
        )}
      </div>
    </div>
  );
};

const Meta: FC<{ label: string; value: string }> = ({ label, value }) => (
  <div>
    <div className="text-xs font-medium text-gray-400">{label}</div>
    <div className="mt-0.5 text-gray-800 [overflow-wrap:anywhere]">{value}</div>
  </div>
);

const Total: FC<{ label: string; value: string; bold?: boolean }> = ({ label, value, bold }) => (
  <div data-total-row className={`flex justify-between gap-4 ${bold ? 'font-semibold text-gray-900' : 'text-gray-600'}`}>
    <span>{label}</span>
    <span className="tabular-nums">{value}</span>
  </div>
);

// The server's sums, whichever answer they came in (the document's own keys,
// or a draft's figures): strings, passed through.
interface Sums {
  work: string | null;
  holdback: string | null | undefined;
  percent: string | null | undefined;
  tax: string | null;
  total: string | null;
  taxName: string | null | undefined;
  waits: boolean;
}

const documentSums = (inv: SalesInvoice): Sums => ({
  work: inv.subtotal,
  holdback: inv.holdback_amount,
  percent: inv.holdback_percent,
  tax: inv.tax_total,
  total: inv.total,
  taxName: inv.tax_name,
  waits: !isZeroMoney(inv.holdback_tax_deferred),
});

const draftSums = (f: DraftFigures): Sums => ({
  work: f.subtotal,
  holdback: f.holdback,
  percent: f.holdback_percent,
  tax: f.tax,
  total: f.total,
  taxName: f.tax_name,
  waits: f.tax_waits === true,
});

// AM-558 C 2: the server's sums in the rows a contractor reads. With a
// holdback (an amount or a waiting tax above 0): Work, Less holdback, the
// tax by its name, Due now, and the waiting tax's line; without: Subtotal,
// the tax by its name, Total. The holdback is written with a minus in front
// of the server's amount; nothing is worked out. AM-562 1: a credit note
// never says "Due now": its last line is "Total", as on its paper.
const Totals: FC<{ sums: Sums; cur: string; note?: string; credit?: boolean }> = ({ sums, cur, note, credit = false }) => {
  const { waits } = sums;
  const held = isHeld(sums.holdback, waits);
  const taxLabel = sums.taxName || T_TAX;
  return (
    <div className="flex flex-col items-end border-t border-gray-100 px-4 py-4">
      <div className="w-full max-w-72 space-y-1 text-sm" data-testid="invoice-totals">
        <Total label={held ? T_WORK : T_SUBTOTAL} value={fmtMoney(sums.work, cur)} />
        {held && <Total label={lessHoldback(percentWords(sums.percent))} value={`-${fmtMoney(sums.holdback, cur)}`} />}
        <Total label={taxLabel} value={fmtMoney(sums.tax, cur)} />
        <div className="border-t border-gray-100 pt-1" />
        <Total label={held && !credit ? T_DUE_NOW : T_TOTAL} value={fmtMoney(sums.total, cur)} bold />
        {waits && <p className="pt-2 text-xs text-gray-500">{HOLDBACK_TAX_WAITS}</p>}
        {note && <p className="pt-2 text-xs text-gray-500">{note}</p>}
      </div>
    </div>
  );
};

export default InvoiceDetail;

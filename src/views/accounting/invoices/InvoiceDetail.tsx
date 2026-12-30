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
import type { SalesInvoiceLine } from '@/types/salesInvoice';
import { DRAFT_DUE_DATE, DRAFT_TOTALS, quantityWords, taxWords, termsWords } from './invoiceWords';
import { DraftReady, ProgressDraftParts } from './ProgressDraft';

// Under 768 px and on screen only: PageHeader's own row becomes a column (the
// shared component is unchanged). The tables are shown from 768 px and on
// paper; the blocks under 768 px on screen.
export const HEADER_PHONE = 'not-print:max-md:[&>div]:flex-col';
export const WIDE_ONLY = 'not-print:max-md:hidden';
export const PHONE_ONLY = 'hidden not-print:max-md:block';

const LINE_COLS: T2Column[] = [
  { label: 'Description', fr: 2.2 },
  { label: 'Account', fr: 1.6 },
  { label: 'Qty', fr: 0.6, align: 'right' },
  { label: 'Unit price', fr: 1, align: 'right' },
  { label: 'Tax', fr: 1, align: 'right' },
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
  const { invoice, isLoading, error, refetch } = useSalesInvoice(id);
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
  const cur = invoice.currency;
  const isDraft = invoice.status === 'draft';
  // The server works the money out at the issue; the screen never does.
  const noTotalsYet = isDraft && invoice.subtotal == null && invoice.tax_total == null && invoice.total == null;
  const taxCell = (l: SalesInvoiceLine) => (l.tax_amount != null ? fmtMoney(l.tax_amount, cur) : taxWords(l.tax_treatment));

  return (
    <div ref={pageRef} className="min-h-screen bg-gray-50 text-gray-900">
      <div className="mx-auto max-w-4xl px-6 py-8">
        <button className="mb-4 text-sm text-gray-500 hover:text-gray-700" onClick={() => navigate('/accounting/invoices')}>
          ← Invoices
        </button>

        <div className={HEADER_PHONE}>
          <PageHeader
            title={`${isCredit ? 'Credit note' : 'Invoice'} ${invoiceNumberLabel(invoice)}`}
            subtitle={cp?.name}
            right={<InvoiceActionBar invoice={invoice} canWrite={canWrite} counterpartyEmail={cp?.email} onChanged={refetch} />}
          />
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
            <Meta label="Issue date" value={invoice.issue_date ?? '—'} />
            <Meta label="Due date" value={invoice.due_date ?? (isDraft ? DRAFT_DUE_DATE : '—')} />
            <Meta label="Terms" value={termsWords(invoice.payment_terms)} />
          </div>
        </Card>
        {/* CON-7U (AM-551 F): a draft made from a job (the owner, construction on). */}
        {isDraft && invoice.kind === 'invoice' && invoice.project_id && <ProgressDraftParts invoice={{ ...invoice, project_id: invoice.project_id }} />}

        <Card className="mt-4">
          <div className={WIDE_ONLY} data-testid="invoice-lines-table">
            <TableShell columns={LINE_COLS} isEmpty={invoice.lines.length === 0} empty="No lines.">
              {invoice.lines.map((l) => (
                <TableRow
                  key={l.id}
                  columns={LINE_COLS}
                  cells={[
                    l.description,
                    <span className="text-gray-500">{l.account_code} {l.account_name}</span>,
                    <span className="tabular-nums">{quantityWords(l.quantity)}</span>,
                    <span className="tabular-nums">{fmtMoney(l.unit_price, cur)}</span>,
                    <span className="tabular-nums">{taxCell(l)}</span>,
                  ]}
                />
              ))}
            </TableShell>
          </div>
          <ul className={PHONE_ONLY} data-testid="invoice-lines-phone">
            {invoice.lines.length === 0 && <li className="px-4 py-10 text-center text-[13.5px] text-gray-400">No lines.</li>}
            {invoice.lines.map((l) => (
              <li key={l.id} className="border-b border-gray-50 px-4 py-3 last:border-0">
                <p className="break-words text-[13.5px] font-medium text-gray-900">{l.description}</p>
                <p className="mt-1 break-words text-[13.5px] tabular-nums text-gray-700">
                  {quantityWords(l.quantity)} × {fmtMoney(l.unit_price, cur)}
                </p>
                <p className="mt-0.5 break-words text-[13px] text-gray-600">
                  Tax: <span className="tabular-nums">{taxCell(l)}</span>
                </p>
                <p className="mt-0.5 break-words text-xs text-gray-500">{l.account_code} {l.account_name}</p>
              </li>
            ))}
          </ul>
          {noTotalsYet ? (
            <p className="border-t border-gray-100 px-4 py-4 text-sm text-gray-500">{DRAFT_TOTALS}</p>
          ) : (
            <div className="flex justify-end border-t border-gray-100 px-4 py-4">
              <div className="w-64 space-y-1 text-sm">
                <Total label="Subtotal" value={fmtMoney(invoice.subtotal, cur)} />
                <Total label="Tax" value={fmtMoney(invoice.tax_total, cur)} />
                <div className="border-t border-gray-100 pt-1" />
                <Total label="Total" value={fmtMoney(invoice.total, cur)} bold />
              </div>
            </div>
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
                    cells={[p.payment_date, p.method || '—', <span className="tabular-nums">{fmtMoney(p.amount, cur)}</span>]}
                  />
                ))}
              </TableShell>
            </div>
            <ul className={PHONE_ONLY} data-testid="invoice-payments-phone">
              {invoice.payments.map((p) => (
                <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b border-gray-50 px-4 py-3 last:border-0">
                  <div className="min-w-0">
                    <p className="text-[13.5px] text-gray-700">{p.payment_date}</p>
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
    <div className="mt-0.5 text-gray-800">{value}</div>
  </div>
);

const Total: FC<{ label: string; value: string; bold?: boolean }> = ({ label, value, bold }) => (
  <div className={`flex justify-between ${bold ? 'font-semibold text-gray-900' : 'text-gray-600'}`}>
    <span>{label}</span>
    <span className="tabular-nums">{value}</span>
  </div>
);

export default InvoiceDetail;

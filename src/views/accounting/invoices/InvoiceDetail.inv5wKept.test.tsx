// INV-5W commit 2 (AM-564 B 10; F-I6): two rules of the invoice page that a
// mutant could break without a test noticing. I1: figures on an answer that is
// not a draft are ignored. I8: "Send" turned grey belongs to the one invoice
// that was sent, not to the next one.
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import type { DraftFigures, SalesInvoice } from '@/types/salesInvoice';
import { InvoiceActionBar } from './InvoiceActions';
import { InvoiceDetail } from './InvoiceDetail';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => ({ activeOrgId: '11111111-1111-4111-8111-111111111111', activeRole: 'accountant' }) }));
vi.mock('@/hooks/useAccounts', () => ({ useOrgMe: () => ({ role: 'owner' }) }));
vi.mock('@/components/accounting/BillFromBanner', () => ({ BillFromBanner: () => null }));

const get = api.get as unknown as Mock<(url: string) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;
const BLUE = 'bg-[var(--color-primary)]';
const FORGED: DraftFigures = {
  issue_date: '2026-12-30', currency: 'USD', lines: [{ id: 'ln-1', amount: '1.11', tax_rate: '0.9900', tax_amount: '2.22' }],
  subtotal: '1.11', holdback_percent: '50.00', holdback: '3.33', tax: '2.22', tax_on_holdback: '4.44', tax_waits: true, total: '5.55',
  tax_name: 'Wrong 99%', refused: null,
};
const invoice = (id: string, number: number, over: Partial<SalesInvoice> = {}): SalesInvoice => ({
  id, kind: 'invoice', counterparty: 'cp-1', related_invoice: null, status: 'issued', invoice_number: number,
  issue_date: '2026-12-30', due_date: '2027-01-29', payment_terms: 'net_30', currency: 'CAD', subtotal: '220.00', tax_total: '11.00', total: '231.00',
  payment_instructions: '', notes: '', journal_entry: 'je', created_at: '', updated_at: '', payments: [], is_overdue: false,
  lines: [{ id: 'ln-1', position: 1, description: 'Snow removal', quantity: '11.0000', unit_price: '20.00', account: 'a', account_code: '4000', account_name: 'Sales', tax_treatment: 'taxable', tax_rate: '0.0500', tax_amount: '11.00', amount: '220.00' }],
  holdback_amount: '0.00', holdback_tax_deferred: '0.00', tax_name: 'GST 5%', figures: null, bill_to_email: 'ap@harbour.test', holdback_lines: null,
  ...over,
});
let all: Record<string, SalesInvoice>;

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  Element.prototype.scrollIntoView = () => {};
  get.mockImplementation((url) => {
    const id = /sales-invoices\/([^/]+)\/$/.exec(url)?.[1];
    if (id && all[id]) return Promise.resolve({ status: 200, data: all[id] });
    return Promise.resolve({ status: 200, data: { results: [{ id: 'cp-1', name: 'Harbour Bakery Ltd', email: 'ap@harbour.test', payment_terms: '' }] } });
  });
});
afterEach(() => {
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});
const open = async (id: string) => {
  render(
    <MemoryRouter initialEntries={[`/accounting/invoices/${id}`]}>
      <Routes>
        <Route path="/accounting/invoices/:id" element={<InvoiceDetail />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { level: 1 });
};
const isBlue = () => screen.getByRole('button', { name: 'Send' }).className.split(' ').includes(BLUE);

describe('F-I6, I1: figures on an answer that is not a draft', () => {
  it.each(['issued', 'sent', 'paid', 'voided'] as const)('%s: ignored; the document\'s own totals, line amounts and currency', async (status) => {
    all = { 'inv-1': invoice('inv-1', 1, { status, figures: FORGED }) };
    await open('inv-1');
    const rows = Array.from(screen.getByTestId('invoice-totals').querySelectorAll('[data-total-row]')).map((r) => Array.from(r.children).map((c) => c.textContent));
    expect(rows).toEqual([['Subtotal', '$220.00'], ['GST 5%', '$11.00'], ['Total', '$231.00']]);
    expect(document.body.textContent).not.toMatch(/1\.11|2\.22|3\.33|5\.55|US\$|Wrong|Due now|The number is given/);
  });
});

// The page draws a new bar for each invoice it reads, so the rule is held on the bar itself.
describe('F-I6, I8: the grey "Send" belongs to one invoice', () => {
  it('INV-00001 sent: its "Send" is grey; the same bar with INV-00002: blue; with the first again: grey', async () => {
    post.mockResolvedValue({ status: 202, data: {} });
    const bar = (inv: SalesInvoice) => (
      <MemoryRouter>
        <InvoiceActionBar invoice={inv} canWrite onChanged={() => {}} />
      </MemoryRouter>
    );
    const { rerender } = render(bar(invoice('inv-1', 1)));
    expect(isBlue()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    fireEvent.submit((screen.getByLabelText('Send to') as HTMLInputElement).form!);
    await screen.findByText('The invoice is on its way to ap@harbour.test.');
    expect(isBlue()).toBe(false);
    rerender(bar(invoice('inv-2', 2)));
    expect(isBlue()).toBe(true);
    rerender(bar(invoice('inv-1', 1)));
    expect(isBlue()).toBe(false);
  });
});

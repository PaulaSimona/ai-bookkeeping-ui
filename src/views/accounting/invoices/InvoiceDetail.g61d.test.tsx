// S98 G61d (AM-493): the saved invoice on a phone, in words. jsdom draws
// nothing, so the phone layout is pinned by its exact class lists (under 768 px
// and never on paper: `not-print:max-md:`); the words, the draft's sentence and
// the page opening at its top are pinned by what the page says and does.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import type { SalesInvoice, SalesInvoiceLine } from '@/types/salesInvoice';
import { InvoiceDetail } from './InvoiceDetail';
import { quantityWords, taxWords, termsWords } from './invoiceWords';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => ({ activeOrgId: '11111111-1111-4111-8111-111111111111' }),
}));
vi.mock('@/hooks/useAccounts', () => ({ useOrgMe: () => ({ role: 'owner' }) }));
vi.mock('@/components/accounting/BillFromBanner', () => ({ BillFromBanner: () => null }));

const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;

const PHONE_ONLY = 'hidden not-print:max-md:block';
const WIDE_ONLY = 'not-print:max-md:hidden';
const HEADER_PHONE = 'not-print:max-md:[&>div]:flex-col';
const DRAFT_TOTALS = 'The tax and the totals are added when you issue the invoice.';

const line = (i: number, over: Partial<SalesInvoiceLine> = {}): SalesInvoiceLine => ({
  id: `ln-${i}`,
  position: i,
  description: `Line ${i}`,
  quantity: '1.0000',
  unit_price: '10.00',
  account: 'acc-4000',
  account_code: '4000',
  account_name: 'Sales Revenue',
  tax_treatment: 'taxable',
  tax_rate: null,
  tax_amount: null,
  ...over,
});

const invoice = (over: Partial<SalesInvoice> = {}): SalesInvoice => ({
  id: 'inv-1',
  kind: 'invoice',
  counterparty: 'cp-1',
  related_invoice: null,
  status: 'issued',
  invoice_number: 1042,
  issue_date: '2026-12-20',
  due_date: '2027-01-19',
  payment_terms: 'net_30',
  currency: 'CAD',
  subtotal: '220.00',
  tax_total: '11.00',
  total: '231.00',
  payment_instructions: '',
  notes: '',
  journal_entry: 'je-1',
  created_at: '2026-12-20T18:00:00Z',
  updated_at: '2026-12-20T18:00:00Z',
  lines: [line(1, { quantity: '2.0000', unit_price: '110.00', tax_rate: '0.05', tax_amount: '11.00' })],
  payments: [],
  is_overdue: false,
  ...over,
});

// Paula's draft from her iPhone (Dec 27): 11.0000 × $20.00, due on receipt, no totals yet.
const PAULA = invoice({
  id: 'inv-paula',
  status: 'draft',
  invoice_number: null,
  issue_date: null,
  due_date: null,
  payment_terms: 'due_on_receipt',
  subtotal: null,
  tax_total: null,
  total: null,
  journal_entry: null,
  lines: [line(1, { description: 'Snow removal, driveway and front walk', quantity: '11.0000', unit_price: '20.00' })],
});

const LONG = 'Excavation of the north trench along the property line, '.repeat(6) + 'SupercalifragilisticexpialidociousTrenchBackfill';

let shown: SalesInvoice;
let scrolled: Element[];
let scrollArgs: unknown[];

beforeEach(() => {
  get.mockReset();
  scrolled = [];
  scrollArgs = [];
  // jsdom has no scrollIntoView: record who asked for it, and how.
  Element.prototype.scrollIntoView = function (this: Element, arg?: boolean | ScrollIntoViewOptions) {
    scrolled.push(this);
    scrollArgs.push(arg);
  };
  get.mockImplementation((url) => {
    if (url === `/api/accounting/sales-invoices/${shown.id}/`) return Promise.resolve({ status: 200, data: shown });
    if (url === '/api/accounting/counterparties/') {
      return Promise.resolve({
        status: 200,
        data: { results: [{ id: 'cp-1', name: 'Harbour Bakery Ltd', email: 'ap@harbour.test', payment_terms: 'net_30' }] },
      });
    }
    return Promise.resolve({ status: 404, data: {} });
  });
});

afterEach(() => {
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

const open = async (inv: SalesInvoice) => {
  shown = inv;
  const view = render(
    <MemoryRouter initialEntries={[`/accounting/invoices/${inv.id}`]}>
      <Routes>
        <Route path="/accounting/invoices/:id" element={<InvoiceDetail />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { level: 1 });
  return view;
};

// Present or not is itself asserted (an expect, not a lookup error, on a page without it).
const byTestId = (id: string): HTMLElement => {
  const el = screen.queryByTestId(id);
  expect(el, id).not.toBeNull();
  return el as HTMLElement;
};
const phoneLines = () => byTestId('invoice-lines-phone');
const wideLines = () => byTestId('invoice-lines-table');
const blockTexts = (li: Element) => Array.from(li.children).map((c) => c.textContent);
// The wide table's cells of line i (1-based), found by its Qty header (there on every commit):
// TableShell's header row is row 0.
const wideRow = (i: number) => {
  const rows = screen.getByText('Qty').parentElement?.parentElement?.children;
  return Array.from(rows?.[i]?.children ?? []).map((c) => c.textContent);
};
const meta = (label: string) => screen.getByText(label).nextElementSibling?.textContent;

describe('point 1: under 768 px each line is a block', () => {
  it('the table is shown from 768 px and on paper, the blocks on a phone screen only', async () => {
    await open(PAULA);
    expect(wideLines().className).toBe(WIDE_ONLY);
    expect(wideLines().querySelector('.grid')).not.toBeNull();
    expect(phoneLines().tagName).toBe('UL');
    expect(phoneLines().className).toBe(PHONE_ONLY);
  });

  it("Paula's line: the description, quantity × unit price, the tax, the account in grey", async () => {
    await open(PAULA);
    const items = within(phoneLines()).getAllByRole('listitem');
    expect(items).toHaveLength(1);
    expect(blockTexts(items[0])).toEqual(['Snow removal, driveway and front walk', '11 × $20.00', 'Tax: Taxable', '4000 Sales Revenue']);
    const [desc, qty, tax, account] = Array.from(items[0].children);
    expect(desc.className).toContain('break-words');
    expect(qty.className).toContain('break-words');
    expect(tax.className).toContain('break-words');
    expect(account.className).toContain('break-words');
    expect(account.className).toContain('text-gray-500');
  });

  it('a long description, 1,234.5678 × $99,999.99 and 30 lines: one block each, in order', async () => {
    const lines = Array.from({ length: 30 }, (_, i) => line(i + 1, { description: `Line ${i + 1}`, tax_amount: '1.00' }));
    lines[0] = line(1, { description: LONG, quantity: '1234.5678', unit_price: '99999.99', tax_amount: '6172833.45' });
    await open(invoice({ lines }));
    const items = within(phoneLines()).getAllByRole('listitem');
    expect(items).toHaveLength(30);
    expect(blockTexts(items[0])).toEqual([LONG, '1234.5678 × $99,999.99', 'Tax: $6,172,833.45', '4000 Sales Revenue']);
    expect(items.map((li) => li.firstElementChild?.textContent)).toEqual([LONG, ...lines.slice(1).map((l) => l.description)]);
  });

  it('the payments are blocks on a phone too: the date, the method, the amount', async () => {
    await open(invoice({
      status: 'partial',
      payments: [
        { id: 'p1', amount: '123456.78', payment_date: '2026-12-22', method: 'Electronic funds transfer (EFT)', bank_transaction: null, notes: '', created_at: '' },
        { id: 'p2', amount: '50.00', payment_date: '2026-12-23', method: '', bank_transaction: null, notes: '', created_at: '' },
      ],
    }));
    expect(byTestId('invoice-payments-table').className).toBe(WIDE_ONLY);
    const list = byTestId('invoice-payments-phone');
    expect(list.className).toBe(PHONE_ONLY);
    const items = within(list).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      // INV-5U (AM-558 C 3): the dates in words (was 2026-12-22, 2026-12-23).
      'Dec 22, 2026Electronic funds transfer (EFT)$123,456.78',
      'Dec 23, 2026—$50.00',
    ]);
    expect(items[0].className).toContain('flex-wrap');
  });
});

describe('point 2: under 768 px the title alone, the buttons below it', () => {
  it("PageHeader's row becomes a column on a phone screen (the shared component unchanged)", async () => {
    await open(PAULA);
    const h1 = screen.getByRole('heading', { level: 1 });
    expect(h1.textContent).toBe('Invoice Draft');
    const headerRoot = h1.parentElement?.parentElement;
    expect(headerRoot?.className).toBe('flex items-start justify-between gap-4');
    expect(headerRoot?.parentElement?.className).toBe(HEADER_PHONE);
  });

  it('a draft: every button at least 44 px high on a phone, Issue first', async () => {
    await open(PAULA);
    const names = ['Preview (draft)', 'Edit', 'Issue'];
    for (const name of names) {
      const b = screen.getByRole('button', { name });
      expect(b.className.split(' ')).toContain('not-print:max-md:min-h-11');
    }
    expect(screen.getByRole('button', { name: 'Issue' }).className.split(' ')).toContain('not-print:max-md:order-first');
    for (const name of ['Preview (draft)', 'Edit']) {
      expect(screen.getByRole('button', { name }).className).not.toContain('order-first');
    }
  });

  // INV-5U (AM-558 C 3): after "Issue" the blue button is "Send", first on a phone (was: no button first).
  it('an issued invoice: every button at least 44 px high; Send first, the others in their order', async () => {
    await open(invoice());
    for (const name of ['PDF', 'Send', 'Record payment', 'Credit note', 'Void']) {
      const b = screen.getByRole('button', { name });
      expect(b.className.split(' ')).toContain('not-print:max-md:min-h-11');
      if (name === 'Send') expect(b.className.split(' ')).toContain('not-print:max-md:order-first');
      else expect(b.className).not.toContain('order-first');
    }
  });

  it('the page opens at its top (the phone bar covers nothing), once the invoice is there', async () => {
    await open(PAULA);
    const page = screen.getByRole('heading', { level: 1 }).closest('.min-h-screen');
    expect(scrolled).toEqual([page]);
    expect(scrollArgs).toEqual([{ block: 'start' }]);
  });
});

describe('point 3: quantities, terms and taxes in words, at every width', () => {
  it('a quantity without empty decimals: 11.0000 → 11, 12.5000 → 12.5, 0.3333 stays', async () => {
    await open(invoice({
      lines: [
        line(1, { quantity: '11.0000' }),
        line(2, { quantity: '12.5000' }),
        line(3, { quantity: '0.3333' }),
        line(4, { quantity: '100.0000' }),
      ],
    }));
    expect([1, 2, 3, 4].map((i) => wideRow(i)[2])).toEqual(['11', '12.5', '0.3333', '100']);
    const items = within(phoneLines()).getAllByRole('listitem');
    expect(items.map((li) => li.children[1].textContent)).toEqual(['11 × $10.00', '12.5 × $10.00', '0.3333 × $10.00', '100 × $10.00']);
  });

  it('quantityWords: trims the string, computes nothing', () => {
    expect(quantityWords('11.0000')).toBe('11');
    expect(quantityWords('12.5000')).toBe('12.5');
    expect(quantityWords('0.3333')).toBe('0.3333');
    expect(quantityWords('1234.5678')).toBe('1234.5678');
    expect(quantityWords('10')).toBe('10');
    expect(quantityWords('100.0000')).toBe('100');
    expect(quantityWords('-2.5000')).toBe('-2.5');
    expect(quantityWords('abc')).toBe('abc');
    expect(quantityWords('')).toBe('—');
  });

  it('the terms in the form\'s words; none is a dash; an unknown code as it came', async () => {
    const { unmount } = await open(PAULA);
    expect(meta('Terms')).toBe('Due on receipt');
    unmount();
    const second = await open(invoice({ payment_terms: 'net_30' }));
    expect(meta('Terms')).toBe('Net 30');
    second.unmount();
    const third = await open(invoice({ payment_terms: 'net_45_custom' }));
    expect(meta('Terms')).toBe('net_45_custom');
    third.unmount();
    await open(invoice({ payment_terms: '' }));
    expect(meta('Terms')).toBe('—');
    expect(termsWords('net_15')).toBe('Net 15');
    expect(termsWords('net_60')).toBe('Net 60');
  });

  it("a line's tax not yet worked out: the form's word (Taxable, Zero-rated, Exempt); worked out: the amount", async () => {
    await open(invoice({
      status: 'draft', invoice_number: null, subtotal: null, tax_total: null, total: null,
      lines: [
        line(1, { tax_treatment: 'taxable' }),
        line(2, { tax_treatment: 'zero_rated' }),
        line(3, { tax_treatment: 'exempt' }),
        line(4, { tax_treatment: 'taxable', tax_amount: '0.50' }),
      ],
    }));
    expect([1, 2, 3, 4].map((i) => wideRow(i)[4])).toEqual(['Taxable', 'Zero-rated', 'Exempt', '$0.50']);
    const items = within(phoneLines()).getAllByRole('listitem');
    expect(items.map((li) => li.children[2].textContent)).toEqual(['Tax: Taxable', 'Tax: Zero-rated', 'Tax: Exempt', 'Tax: $0.50']);
  });

  it("the words are the form's own (InvoiceForm.tsx TERMS and TAX_TREATMENTS)", () => {
    const form = readFileSync(resolve(__dirname, 'InvoiceForm.tsx'), 'utf8');
    const block = (name: string) => form.slice(form.indexOf(`const ${name}`), form.indexOf('];', form.indexOf(`const ${name}`)));
    const pairs = (src: string) => Array.from(src.matchAll(/\{ value: '([a-z_0-9]*)', label: '([^']+)' \}/g)).map((m) => [m[1], m[2]]);
    const terms = pairs(block('TERMS')).filter(([v]) => v !== '');
    const taxes = pairs(block('TAX_TREATMENTS'));
    expect(terms).toHaveLength(4);
    expect(taxes).toHaveLength(3);
    for (const [code, word] of terms) expect(termsWords(code)).toBe(word);
    for (const [code, word] of taxes) expect(taxWords(code)).toBe(word);
  });

  it('a draft without a due date: "Set when you issue it"; an issued one without: a dash, as before', async () => {
    const { unmount } = await open(PAULA);
    expect(meta('Due date')).toBe('Set when you issue it');
    unmount();
    await open(invoice({ due_date: null }));
    expect(meta('Due date')).toBe('—');
  });

  it('the raw codes are nowhere on the page', async () => {
    const { container } = await open(PAULA);
    expect(container.innerHTML).not.toContain('due_on_receipt');
    expect(container.innerHTML).not.toContain('11.0000');
    expect(container.textContent).toContain('Due on receipt');
  });
});

describe('point 4: a draft with no totals says when they come', () => {
  it('one line instead of three dashes; no money worked out on the screen', async () => {
    const { container } = await open(PAULA);
    expect(screen.queryAllByText(DRAFT_TOTALS)).toHaveLength(1);
    expect(screen.queryByText('Subtotal')).toBeNull();
    expect(screen.queryByText('Total')).toBeNull();
    expect(container.textContent).not.toContain('$220.00');
  });

  it('an issued invoice: the totals as before', async () => {
    await open(invoice());
    expect(screen.queryByText(DRAFT_TOTALS)).toBeNull();
    expect(screen.getByText('Subtotal').nextElementSibling?.textContent).toBe('$220.00');
    expect(screen.getByText('Total').nextElementSibling?.textContent).toBe('$231.00');
  });

  it('a draft that does carry totals, and an issued one without: the totals box, as before', async () => {
    const { unmount } = await open(invoice({ status: 'draft', invoice_number: null }));
    expect(screen.queryByText(DRAFT_TOTALS)).toBeNull();
    expect(screen.getByText('Total').nextElementSibling?.textContent).toBe('$231.00');
    unmount();
    await open(invoice({ subtotal: null, tax_total: null, total: null }));
    expect(screen.queryByText(DRAFT_TOTALS)).toBeNull();
    expect(screen.getByText('Total').nextElementSibling?.textContent).toBe('—');
  });
});

describe('the other kinds', () => {
  it('a credit note: its title, its line as a block, its words', async () => {
    await open(invoice({
      kind: 'credit_note', invoice_number: 12, related_invoice: 'inv-1', payment_terms: '', due_date: null,
      subtotal: '-85.00', tax_total: '0.00', total: '-85.00',
      lines: [line(1, { description: 'Site visit not made', quantity: '1.0000', unit_price: '85.00', tax_treatment: 'zero_rated', tax_amount: '0.00' })],
    }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Credit note INV-00012');
    // INV-5W (AM-564 B 6): the word (was Tax: $0.00).
    expect(blockTexts(within(phoneLines()).getByRole('listitem'))).toEqual(['Site visit not made', '1 × $85.00', 'Tax: Zero-rated', '4000 Sales Revenue']);
    expect(meta('Terms')).toBe('—');
  });

  // INV-5W (AM-564 B 5): headed "Holdback invoice" (was "Invoice").
  it('a holdback invoice (CON-7a kind "holdback"): its title, its line as a block', async () => {
    await open(invoice({
      kind: 'holdback' as SalesInvoice['kind'], invoice_number: 1050, payment_terms: 'net_60',
      lines: [line(1, { description: 'Holdback release, 10 % of INV-01042', quantity: '1.0000', unit_price: '12875.00', tax_amount: '643.75', account_code: '1130', account_name: 'Holdback receivable' })],
    }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Holdback invoice INV-01050');
    expect(blockTexts(within(phoneLines()).getByRole('listitem'))).toEqual(['Holdback release, 10 % of INV-01042', '1 × $12,875.00', 'Tax: $643.75', '1130 Holdback receivable']);
    expect(meta('Terms')).toBe('Net 60');
  });
});

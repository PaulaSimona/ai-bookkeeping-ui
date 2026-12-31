// INV-5U commit 1 (AM-558 C 1 to C 3): the page of an invoice shows each
// line's amount, a draft's figures where it said "The tax and the totals are
// added when you issue the invoice.", the holdback as Work / Less holdback /
// the tax by its name / Due now, dates in words, and after "Issue" the blue
// button is "Send". Every number is the server's: a forged answer is shown as
// it came. The server's keys are inv5_report.md "FOR THE SCREENS" (INV-5).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import type { DraftFigures, SalesInvoice, SalesInvoiceLine } from '@/types/salesInvoice';
import { InvoiceDetail } from './InvoiceDetail';
import { dateWords, isZeroMoney, rateWords } from './invoiceWords';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => ({ activeOrgId: '11111111-1111-4111-8111-111111111111', activeRole: 'accountant' }),
}));
const who = vi.hoisted(() => ({ role: 'owner' as string }));
vi.mock('@/hooks/useAccounts', () => ({ useOrgMe: () => ({ role: who.role }) }));
vi.mock('@/components/accounting/BillFromBanner', () => ({ BillFromBanner: () => null }));
// The job's part of a draft made from a job (CON-7U) is con7uBooks.test.tsx's; here it adds nothing.
vi.mock('./ProgressDraft', async (orig) => ({ ...(await orig<typeof import('./ProgressDraft')>()), ProgressDraftParts: () => null }));

const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const DRAFT_TOTALS = 'The tax and the totals are added when you issue the invoice.';
const DRAFT_NUMBER = 'The number is given when you issue it.';
const WAITS = 'Tax on the holdback is charged when the holdback is billed.';
const BLUE = 'bg-[var(--color-primary)]';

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

const base = (over: Partial<SalesInvoice> = {}): SalesInvoice => ({
  id: 'inv-1',
  kind: 'invoice',
  counterparty: 'cp-1',
  related_invoice: null,
  status: 'issued',
  invoice_number: 1,
  issue_date: '2026-12-30',
  due_date: '2027-01-29',
  payment_terms: 'net_30',
  currency: 'CAD',
  subtotal: '220.00',
  tax_total: '11.00',
  total: '231.00',
  payment_instructions: '',
  notes: '',
  journal_entry: 'je-1',
  created_at: '2026-12-30T18:00:00Z',
  updated_at: '2026-12-30T18:00:00Z',
  lines: [line(1, { quantity: '2.0000', unit_price: '110.00', tax_rate: '0.0500', tax_amount: '11.00', amount: '220.00' })],
  payments: [],
  is_overdue: false,
  project_id: null,
  project_name: null,
  holdback_percent: '0.00',
  holdback_amount: '0.00',
  holdback_tax_deferred: '0.00',
  holdback_tax_timing: 'when_released',
  tax_name: 'GST 5%',
  figures: null,
  ...over,
});

// Paula's first progress invoice on production (AM-558): 12,570.00 + 470.00 of
// work, 10 % held back, GST 5 % on what is billed now, its tax on the holdback waiting.
const PROGRESS_LINES = [
  line(1, { description: 'Slab on grade (m2)', quantity: '40.0000', unit_price: '314.25', amount: '12570.00' }),
  line(2, { description: 'Saw cutting (m)', quantity: '90.0000', unit_price: '5.2222', amount: '470.00' }),
];
const PROGRESS_FIGURES: DraftFigures = {
  issue_date: '2026-12-30', currency: 'CAD',
  lines: [
    { id: 'ln-1', amount: '12570.00', tax_rate: '0.0500', tax_amount: '628.50' },
    { id: 'ln-2', amount: '470.00', tax_rate: '0.0500', tax_amount: '23.50' },
  ],
  subtotal: '13040.00', holdback_percent: '10.00', holdback: '1304.00', tax: '586.80',
  tax_on_holdback: '65.20', tax_waits: true, total: '12322.80', tax_name: 'GST 5%', refused: null,
};
const REFUSED = (detail: string, error_code: string | null = null): DraftFigures => ({
  issue_date: '2026-12-30', currency: 'CAD', lines: [], subtotal: null, holdback_percent: null, holdback: null,
  tax: null, tax_on_holdback: null, tax_waits: false, total: null, tax_name: null, refused: { detail, error_code },
});
const PROGRESS_DRAFT = base({
  id: 'inv-progress', status: 'draft', invoice_number: null, issue_date: null, due_date: null, currency: '',
  subtotal: null, tax_total: null, total: null, journal_entry: null,
  project_id: 'prj-1', project_name: 'Maple St warehouse floor', holdback_percent: '10.00',
  holdback_amount: '0.00', holdback_tax_deferred: '0.00', tax_name: null,
  lines: PROGRESS_LINES, figures: PROGRESS_FIGURES,
});
const PROGRESS_ISSUED = base({
  id: 'inv-progress', invoice_number: 1, subtotal: '13040.00', tax_total: '586.80', total: '12322.80',
  project_id: 'prj-1', project_name: 'Maple St warehouse floor', holdback_percent: '10.00',
  holdback_amount: '1304.00', holdback_tax_deferred: '65.20', tax_name: 'GST 5%',
  lines: [
    { ...PROGRESS_LINES[0], tax_rate: '0.0500', tax_amount: '628.50' },
    { ...PROGRESS_LINES[1], tax_rate: '0.0500', tax_amount: '23.50' },
  ],
});
const PLAIN_DRAFT = base({
  id: 'inv-plain', status: 'draft', invoice_number: null, issue_date: null, due_date: null, currency: '',
  subtotal: null, tax_total: null, total: null, journal_entry: null, tax_name: 'GST 5%',
  lines: [line(1, { description: 'Snow removal', quantity: '11.0000', unit_price: '20.00', amount: '220.00' })],
  figures: {
    issue_date: '2026-12-30', currency: 'CAD', lines: [{ id: 'ln-1', amount: '220.00', tax_rate: '0.0500', tax_amount: '11.00' }],
    subtotal: '220.00', holdback_percent: null, holdback: null, tax: '11.00', tax_on_holdback: null, tax_waits: false,
    total: '231.00', tax_name: 'GST 5%', refused: null,
  },
});

let shown: SalesInvoice;

beforeEach(() => {
  who.role = 'owner';
  get.mockReset();
  Element.prototype.scrollIntoView = () => {};
  get.mockImplementation((url) => {
    if (url === `/api/accounting/sales-invoices/${shown.id}/`) return Promise.resolve({ status: 200, data: shown });
    if (url === '/api/accounting/counterparties/') {
      return Promise.resolve({ status: 200, data: { results: [{ id: 'cp-1', name: 'Harbour Bakery Ltd', email: 'ap@harbour.test', payment_terms: 'net_30' }] } });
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

// The totals as [label, value] rows, in order; present or not is itself asserted.
const totals = (): string[][] => {
  const box = screen.queryByTestId('invoice-totals');
  expect(box, 'invoice-totals').not.toBeNull();
  return Array.from(box!.querySelectorAll('[data-total-row]')).map((r) => Array.from(r.children).map((c) => c.textContent ?? ''));
};
const wideRows = (): string[][] => {
  const rows = screen.getByText('Qty').parentElement?.parentElement?.children;
  return Array.from(rows ?? []).map((r) => Array.from(r.children).map((c) => c.textContent ?? ''));
};
const phoneItems = () => within(screen.getByTestId('invoice-lines-phone')).getAllByRole('listitem');
const meta = (label: string) => screen.getByText(label).nextElementSibling?.textContent;
const blue = () => screen.queryAllByRole('button').filter((b) => b.className.split(' ').includes(BLUE)).map((b) => b.textContent);
const money = (container: HTMLElement) => (container.textContent ?? '').match(/-?\$[\d,]+\.\d\d/g) ?? [];

describe('DENY: no number is added up or multiplied by the page', () => {
  it('a forged draft answer is shown as it came: the figures, and a line amount that is not quantity × price', async () => {
    const { container } = await open(base({
      ...PROGRESS_DRAFT,
      lines: [line(1, { quantity: '2.0000', unit_price: '10.00', amount: '55.55' })],
      figures: {
        ...PROGRESS_FIGURES, lines: [{ id: 'ln-1', amount: '55.55', tax_rate: '0.0500', tax_amount: '2.78' }],
        subtotal: '100.00', holdback: '7.77', tax_on_holdback: '0.01', tax: '1.11', total: '999.99',
      },
    }));
    expect(totals()).toEqual([
      ['Work', '$100.00'],
      ['Less holdback 10%', '-$7.77'],
      ['GST 5%', '$1.11'],
      ['Due now', '$999.99'],
    ]);
    expect(wideRows()[1]).toContain('$55.55');
    expect(wideRows()[1][4]).toBe('5%');
    expect(phoneItems()[0].children[1].textContent).toBe('2 × $10.00 = $55.55');
    // No sum, difference or product of the page's own: only the server's strings and the unit price.
    expect(new Set(money(container))).toEqual(new Set(['$10.00', '$55.55', '$100.00', '-$7.77', '$1.11', '$999.99']));
  });

  it('a forged issued answer: Work, the holdback, the tax and Due now as they came (13,040.00 + 586.80 is not 99.99)', async () => {
    const { container } = await open({ ...PROGRESS_ISSUED, total: '99.99' });
    expect(totals()).toEqual([
      ['Work', '$13,040.00'],
      ['Less holdback 10%', '-$1,304.00'],
      ['GST 5%', '$586.80'],
      ['Due now', '$99.99'],
    ]);
    expect(money(container)).not.toContain('$12,322.80');
  });

  it('an older server (no figures, no amount, no tax name): a draft says what it said, an issued one its three totals; no empty total', async () => {
    const strip = (inv: SalesInvoice): SalesInvoice => {
      const { figures: _f, tax_name: _t, ...rest } = inv;
      return { ...rest, lines: inv.lines.map(({ amount: _a, ...l }) => l) };
    };
    const first = await open(strip(PLAIN_DRAFT));
    expect(screen.getAllByText(DRAFT_TOTALS)).toHaveLength(1);
    expect(screen.queryByTestId('invoice-totals')).toBeNull();
    expect(screen.queryByText(DRAFT_NUMBER)).toBeNull();
    expect(screen.queryByText('Amount')).toBeNull();
    expect(phoneItems()[0].children[1].textContent).toBe('11 × $20.00');
    first.unmount();
    await open(strip(base()));
    expect(totals()).toEqual([['Subtotal', '$220.00'], ['Tax', '$11.00'], ['Total', '$231.00']]);
    expect(wideRows()[0]).toEqual(['Description', 'Account', 'Qty', 'Unit price', 'Tax']);
  });

  it('a draft whose figures are null (no lines): as today, never an empty total', async () => {
    await open({ ...PLAIN_DRAFT, lines: [], figures: null });
    expect(screen.getAllByText(DRAFT_TOTALS)).toHaveLength(1);
    expect(screen.queryByTestId('invoice-totals')).toBeNull();
  });
});

describe('C 1: each line shows its amount; a draft its figures', () => {
  it('a plain draft: the amount per line, Subtotal / GST 5% / Total, and "The number is given when you issue it."', async () => {
    await open(PLAIN_DRAFT);
    expect(wideRows()[0]).toEqual(['Description', 'Account', 'Qty', 'Unit price', 'Tax', 'Amount']);
    // The line's tax as "Issue" would freeze it (the figures' own), not "Taxable".
    expect(wideRows()[1]).toEqual(['Snow removal', '4000 Sales Revenue', '11', '$20.00', '$11.00', '$220.00']);
    expect(phoneItems()[0].children[2].textContent).toBe('Tax: $11.00');
    expect(phoneItems()[0].children[1].textContent).toBe('11 × $20.00 = $220.00');
    expect(totals()).toEqual([['Subtotal', '$220.00'], ['GST 5%', '$11.00'], ['Total', '$231.00']]);
    expect(screen.getByText(DRAFT_NUMBER)).toBeTruthy();
    expect(screen.queryByText(DRAFT_TOTALS)).toBeNull();
  });

  it('the engine refuses: its own words in place of the totals; no totals, no number line', async () => {
    const words = 'No tax rate for this line on Dec 30, 2026: set up GST/HST in Taxes first.';
    await open({ ...PLAIN_DRAFT, tax_name: null, figures: REFUSED(words, 'no_tax_rate') });
    expect(screen.getByText(words)).toBeTruthy();
    expect(screen.queryByTestId('invoice-totals')).toBeNull();
    expect(screen.queryByText(DRAFT_TOTALS)).toBeNull();
    expect(screen.queryByText(DRAFT_NUMBER)).toBeNull();
    expect(screen.getByRole('button', { name: 'Issue' })).toBeTruthy();
    expect(wideRows()[1][4]).toBe('Taxable');
  });

  it('an old refusal without a code: its words', async () => {
    const words = 'Organization bill-from identity is incomplete: street_address.';
    await open({ ...PLAIN_DRAFT, tax_name: null, figures: REFUSED(words) });
    expect(screen.getByRole('alert').textContent).toBe(words);
    expect(screen.queryByTestId('invoice-totals')).toBeNull();
  });

  it("a draft's money in its figures' currency (a draft has none of its own until it is issued)", async () => {
    await open({ ...PLAIN_DRAFT, figures: { ...PLAIN_DRAFT.figures!, currency: 'USD' } });
    expect(totals()[2]).toEqual(['Total', 'US$231.00']);
  });

  // INV-5W (AM-564 B 6): the word, as on the paper (was the figures' $0.00).
  it('a zero-rated line of a draft: "Zero-rated", as the issued line will say', async () => {
    await open({
      ...PLAIN_DRAFT,
      lines: [line(1, { tax_treatment: 'zero_rated', amount: '10.00' })],
      figures: { ...PLAIN_DRAFT.figures!, lines: [{ id: 'ln-1', amount: '10.00', tax_rate: '0.0000', tax_amount: '0.00' }] },
    });
    expect(wideRows()[1][4]).toBe('Zero-rated');
  });

  it('an issued line without an amount among lines with one: a dash, nothing worked out', async () => {
    await open(base({ lines: [line(1, { amount: '10.00', tax_amount: '0.50' }), line(2, { quantity: '3.0000', tax_amount: '1.50' })] }));
    expect(wideRows()[2][5]).toBe('—');
    expect(phoneItems()[1].children[1].textContent).toBe('3 × $10.00');
  });
});

describe('C 2: the holdback, draft or issued', () => {
  it('the progress draft: Work, Less holdback 10%, GST 5%, Due now, the waiting tax, then the number line', async () => {
    await open(PROGRESS_DRAFT);
    expect(totals()).toEqual([
      ['Work', '$13,040.00'],
      ['Less holdback 10%', '-$1,304.00'],
      ['GST 5%', '$586.80'],
      ['Due now', '$12,322.80'],
    ]);
    expect(screen.getByText(WAITS)).toBeTruthy();
    expect(screen.getByText(DRAFT_NUMBER)).toBeTruthy();
    expect(wideRows().slice(1).map((r) => r[5])).toEqual(['$12,570.00', '$470.00']);
    expect(wideRows().slice(1).map((r) => r[4])).toEqual(['5%', '5%']);
  });

  it('the same issued: the same rows; the column Tax shows the rate, not 628.50 and 23.50', async () => {
    const { container } = await open(PROGRESS_ISSUED);
    expect(totals()).toEqual([
      ['Work', '$13,040.00'],
      ['Less holdback 10%', '-$1,304.00'],
      ['GST 5%', '$586.80'],
      ['Due now', '$12,322.80'],
    ]);
    expect(screen.getByText(WAITS)).toBeTruthy();
    expect(screen.queryByText(DRAFT_NUMBER)).toBeNull();
    expect(wideRows().slice(1).map((r) => r[4])).toEqual(['5%', '5%']);
    expect(phoneItems().map((li) => li.children[2].textContent)).toEqual(['Tax: 5%', 'Tax: 5%']);
    expect(money(container)).not.toContain('$628.50');
    expect(money(container)).not.toContain('$23.50');
  });

  it('a holdback whose tax is charged on the invoice (United States): no waiting line; the column keeps its amounts', async () => {
    await open({ ...PROGRESS_ISSUED, holdback_tax_deferred: '0.00', holdback_tax_timing: 'at_invoice', tax_name: 'Tax', tax_total: '652.00', total: '12388.00' });
    expect(totals()).toEqual([
      ['Work', '$13,040.00'],
      ['Less holdback 10%', '-$1,304.00'],
      ['Tax', '$652.00'],
      ['Due now', '$12,388.00'],
    ]);
    expect(screen.queryByText(WAITS)).toBeNull();
    expect(wideRows().slice(1).map((r) => r[4])).toEqual(['$628.50', '$23.50']);
  });

  it('without a holdback: Subtotal, the tax by its name, Total; the column keeps its amounts', async () => {
    await open(base({ tax_name: 'HST 13%', tax_total: '28.60', total: '248.60', lines: [line(1, { quantity: '2.0000', unit_price: '110.00', tax_rate: '0.1300', tax_amount: '28.60', amount: '220.00' })] }));
    expect(totals()).toEqual([['Subtotal', '$220.00'], ['HST 13%', '$28.60'], ['Total', '$248.60']]);
    expect(wideRows()[1][4]).toBe('$28.60');
    expect(screen.queryByText(WAITS)).toBeNull();
  });

  it('a tax the server names "Tax" (a mix, or not registered): "Tax"', async () => {
    await open(base({ tax_name: 'Tax' }));
    expect(totals()[1]).toEqual(['Tax', '$11.00']);
  });
});

describe('C 3: dates in words; after "Issue" the blue button is "Send"; after "Send" there is none', () => {
  it('the issue date, the due date and the payments in words', async () => {
    await open(base({
      status: 'partial',
      payments: [{ id: 'p1', amount: '100.00', payment_date: '2027-01-05', method: 'Cheque', bank_transaction: null, notes: '', created_at: '' }],
    }));
    expect(meta('Issue date')).toBe('Dec 30, 2026');
    expect(meta('Due date')).toBe('Jan 29, 2027');
    expect(within(screen.getByTestId('invoice-payments-phone')).getByRole('listitem').textContent).toBe('Jan 5, 2027Cheque$100.00');
    expect(within(screen.getByTestId('invoice-payments-table')).getByText('Jan 5, 2027')).toBeTruthy();
  });

  const cases: [SalesInvoice['status'], string[]][] = [
    ['draft', ['Issue']],
    ['issued', ['Send']],
    ['sent', []],
    ['partial', []],
    ['paid', []],
    ['voided', []],
  ];
  for (const [status, blues] of cases) {
    it(`${status}: the blue button is ${blues.length ? `"${blues[0]}"` : 'none'}`, async () => {
      const draft = status === 'draft';
      await open(draft ? PLAIN_DRAFT : base({ status }));
      expect(blue()).toEqual(blues);
      if (blues.length) expect(screen.getByRole('button', { name: blues[0] }).className.split(' ')).toContain('not-print:max-md:order-first');
      if (['sent', 'partial', 'paid'].includes(status)) {
        expect(screen.getByRole('button', { name: 'Send' }).className).not.toContain('order-first');
      }
      expect(totals().length).toBe(3);
    });
  }

  it('the accountant: as the owner (Send is the blue one)', async () => {
    who.role = 'accountant';
    await open(base());
    expect(blue()).toEqual(['Send']);
  });

  it('the reviewer: the figures and the amounts, no blue button, no Send, no Issue', async () => {
    who.role = 'reviewer';
    const first = await open(PROGRESS_DRAFT);
    expect(totals()[3]).toEqual(['Due now', '$12,322.80']);
    expect(blue()).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Issue' })).toBeNull();
    first.unmount();
    await open(base());
    expect(blue()).toEqual([]);
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
  });
});

describe('the kinds', () => {
  it('a credit note: its amounts, Subtotal / the tax by its name / Total', async () => {
    await open(base({
      kind: 'credit_note', invoice_number: 12, related_invoice: 'inv-1', payment_terms: '', due_date: null,
      subtotal: '-85.00', tax_total: '-4.25', total: '-89.25', tax_name: 'GST 5%',
      lines: [line(1, { description: 'Site visit not made', unit_price: '85.00', tax_rate: '0.0500', tax_amount: '4.25', amount: '85.00' })],
    }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Credit note INV-00012');
    expect(totals()).toEqual([['Subtotal', '-$85.00'], ['GST 5%', '-$4.25'], ['Total', '-$89.25']]);
    expect(wideRows()[1][5]).toBe('$85.00');
  });

  it('a holdback invoice: its line amount, Subtotal / GST 5% / Total (it holds nothing back)', async () => {
    await open(base({
      kind: 'holdback' as SalesInvoice['kind'], invoice_number: 1050, payment_terms: 'net_60',
      subtotal: '1304.00', tax_total: '65.20', total: '1369.20',
      lines: [line(1, { description: 'Holdback of INV-00001', unit_price: '1304.00', tax_rate: '0.0500', tax_amount: '65.20', amount: '1304.00', account_code: '1130', account_name: 'Holdback receivable' })],
    }));
    expect(totals()).toEqual([['Subtotal', '$1,304.00'], ['GST 5%', '$65.20'], ['Total', '$1,369.20']]);
    expect(wideRows()[1][4]).toBe('$65.20');
    expect(screen.queryByText(WAITS)).toBeNull();
  });
});

describe('the words, read from strings only', () => {
  it('dateWords', () => {
    expect(dateWords('2026-12-30')).toBe('Dec 30, 2026');
    expect(dateWords('2027-01-05')).toBe('Jan 5, 2027');
    expect(dateWords('2027-13-05')).toBe('2027-13-05');
    expect(dateWords('Dec 30')).toBe('Dec 30');
    expect(dateWords(null)).toBe('—');
  });

  it('rateWords: the point moved in the string', () => {
    expect(rateWords('0.0500')).toBe('5%');
    expect(rateWords('0.1300')).toBe('13%');
    expect(rateWords('0.14975')).toBe('14.975%');
    expect(rateWords('0.0000')).toBe('0%');
    expect(rateWords('1.0000')).toBe('100%');
    expect(rateWords('0.05')).toBe('5%');
    expect(rateWords('abc')).toBeNull();
    expect(rateWords(null)).toBeNull();
  });

  it('isZeroMoney', () => {
    for (const z of ['0', '0.00', '-0.00', '', null, undefined]) expect(isZeroMoney(z)).toBe(true);
    for (const n of ['0.01', '65.20', '-1.00', '10']) expect(isZeroMoney(n)).toBe(false);
  });
});

// AM-562 1 and 3: a credit note never says "Due now"; a refused draft keeps "Issue".
describe('AM-562: a credit note has nothing due; a refused draft can still be issued', () => {
  // The server's credit note of a progress invoice (create_credit_note): its
  // own work, less its holdback, the tax charged now, and its total; the tax
  // on its holdback waits as on the invoice.
  const CREDIT_HELD = base({
    id: 'inv-cn', kind: 'credit_note', invoice_number: 14, related_invoice: 'inv-progress', payment_terms: '', due_date: null,
    subtotal: '1000.00', tax_total: '45.00', total: '945.00', tax_name: 'GST 5%',
    project_id: 'prj-1', project_name: 'Maple St warehouse floor', holdback_percent: '10.00',
    holdback_amount: '100.00', holdback_tax_deferred: '5.00',
    lines: [line(1, { description: 'Concrete slab not poured', unit_price: '1000.00', tax_rate: '0.0500', tax_amount: '50.00', amount: '1000.00' })],
  });

  it('a credit note with a holdback: Work, Less holdback 10%, GST 5%, and Total as its last line, never "Due now"', async () => {
    const { container } = await open(CREDIT_HELD);
    expect(totals()).toEqual([
      ['Work', '$1,000.00'],
      ['Less holdback 10%', '-$100.00'],
      ['GST 5%', '$45.00'],
      ['Total', '$945.00'],
    ]);
    expect(container.textContent).not.toContain('Due now');
    expect(screen.getByText(WAITS)).toBeTruthy();
  });

  it('a credit note whose holdback tax is charged on it: Total as its last line, no waiting line', async () => {
    const { container } = await open({ ...CREDIT_HELD, holdback_tax_deferred: '0.00', tax_total: '50.00', total: '950.00' });
    expect(totals().at(-1)).toEqual(['Total', '$950.00']);
    expect(totals()[1]).toEqual(['Less holdback 10%', '-$100.00']);
    expect(container.textContent).not.toContain('Due now');
    expect(screen.queryByText(WAITS)).toBeNull();
  });

  it('an invoice with the same holdback still ends on "Due now"', async () => {
    await open({ ...CREDIT_HELD, kind: 'invoice', related_invoice: null });
    expect(totals().at(-1)).toEqual(['Due now', '$945.00']);
  });

  it('a refused draft: its words where the totals would be, "Issue" stays the blue button; the server refuses it in the same words', async () => {
    const words = 'No tax rate for this line on Dec 30, 2026: set up GST/HST in Taxes first.';
    post.mockReset();
    post.mockResolvedValue({ status: 400, data: { detail: words, error_code: 'no_tax_rate' } });
    await open({ ...PLAIN_DRAFT, tax_name: null, figures: REFUSED(words, 'no_tax_rate') });
    expect(screen.getByRole('alert').textContent).toBe(words);
    expect(blue()).toEqual(['Issue']);
    const issue = screen.getByRole('button', { name: 'Issue' }) as HTMLButtonElement;
    expect(issue.disabled).toBe(false);
    fireEvent.click(issue);
    const both = screen.getAllByRole('button', { name: 'Issue' });
    expect(both).toHaveLength(2);
    // AM-566 2: grey until the invoice was read again.
    await waitFor(() => expect(both[1]).toBeEnabled());
    fireEvent.click(both[1]);
    await waitFor(() => expect(screen.getAllByText(words)).toHaveLength(2));
    expect(post.mock.calls).toEqual([['/api/accounting/sales-invoices/inv-plain/issue/', {}, { timeout: 60000 }]]);
    expect(screen.getAllByRole('button', { name: 'Issue' })).toHaveLength(2);
  });
});

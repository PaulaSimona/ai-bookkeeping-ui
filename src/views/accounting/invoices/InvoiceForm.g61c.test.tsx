// S98 G61c (AM-482): an invoice line on a phone. jsdom draws nothing, so the
// layout is pinned by its exact class lists: under 768 px and never on paper
// (not-print:max-md:) Description and the account each take the full width,
// Qty and Unit price sit side by side, Tax beside a 44-px remove button, each of
// the three with its own small label; from 768 px up and on paper every class
// that draws is as before (the label wrappers are `contents`, their words hidden).
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { inputCls } from '@/hooks/useSalesInvoices';
import { InvoiceForm } from './InvoiceForm';

const ORG = '11111111-1111-4111-8111-111111111111';
const INVOICE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));
// The active org normally comes from the OrgProvider (Redux-backed).
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => ({ activeOrgId: '11111111-1111-4111-8111-111111111111' }),
}));
// The bill-from banner has its own data load; not under test here.
vi.mock('@/components/accounting/BillFromBanner', () => ({ BillFromBanner: () => null }));

type Config = { params?: Record<string, unknown> };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;
const patch = api.patch as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const L = (code: string, name: string) => `${code} — ${name}`;

const accountRow = (code: string, name: string, type: string) => ({
  id: `acc-${code}`,
  org_id: ORG,
  code,
  name,
  type,
  normal_balance: 'credit',
  is_active: true,
  parent_account_id: null,
  parent_account_code: null,
  full_name: L(code, name),
  has_posted_lines: false,
  children: [],
});

// One request for ALL active accounts; the picker narrows them to revenue.
const ACCOUNTS = [
  accountRow('1000', 'Cash', 'asset'),
  accountRow('2100', 'Accounts Payable', 'liability'),
  accountRow('3000', 'Owner Equity', 'equity'),
  accountRow('4000', 'Sales Revenue', 'revenue'),
  accountRow('4100', 'Consulting Revenue', 'revenue'),
  accountRow('5000', 'Rent Expense', 'expense'),
];

const DRAFT = {
  id: INVOICE_ID,
  kind: 'invoice',
  counterparty: 'cp-1',
  related_invoice: null,
  status: 'draft',
  invoice_number: null,
  issue_date: null,
  due_date: null,
  payment_terms: '',
  currency: 'CAD',
  subtotal: null,
  tax_total: null,
  total: null,
  payment_instructions: '',
  notes: '',
  journal_entry: null,
  created_at: '2026-10-01T10:00:00Z',
  updated_at: '2026-10-01T10:00:00Z',
  lines: [
    {
      id: 'line-1',
      position: 0,
      description: 'Legacy retainer',
      quantity: '1',
      unit_price: '250.00',
      // No longer in the active chart.
      account: 'acc-4900',
      account_code: '4900',
      account_name: 'Old Retainer Revenue',
      tax_treatment: 'taxable',
      tax_rate: null,
      tax_amount: null,
    },
  ],
  payments: [],
  is_overdue: false,
};

const page = (results: unknown[]) => ({
  status: 200,
  data: { count: results.length, next: null, previous: null, results },
});

const renderAt = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/accounting/invoices/new" element={<InvoiceForm />} />
        <Route path="/accounting/invoices/:id/edit" element={<InvoiceForm />} />
        <Route path="/accounting/invoices/:id" element={<p>invoice detail</p>} />
      </Routes>
    </MemoryRouter>,
  );

// AM-561 2: first the form's own field, then its accounts read (no longer satisfied before the form stands).
const accountsLoaded = async () => {
  await screen.findAllByRole('combobox', { name: 'Revenue account' });
  await waitFor(() => expect(screen.queryByText('Loading accounts…')).not.toBeInTheDocument());
};

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  patch.mockReset();
  get.mockImplementation((url) => {
    if (url === '/api/accounting/me/') {
      return Promise.resolve({
        status: 200,
        data: { org_id: ORG, org_name: 'Acme Ltd', role: 'owner', base_currency: 'CAD' },
      });
    }
    if (url === '/api/accounting/counterparties/') {
      return Promise.resolve(
        page([{ id: 'cp-1', name: 'Birch Inc', email: 'ap@birch.test', payment_terms: '' }]),
      );
    }
    if (url === '/api/accounting/accounts/') return Promise.resolve(page(ACCOUNTS));
    if (url === `/api/accounting/sales-invoices/${INVOICE_ID}/`) {
      return Promise.resolve({ status: 200, data: DRAFT });
    }
    return Promise.resolve({ status: 404, data: {} });
  });
});


const PHONE_LABELLED = 'contents not-print:max-md:flex not-print:max-md:min-w-0 not-print:max-md:flex-col not-print:max-md:gap-1';
const PHONE_LABEL = 'hidden text-xs font-medium text-gray-500 not-print:max-md:block';
const PHONE_FIELD = 'not-print:max-md:w-full not-print:max-md:min-w-0';

const lineRow = () => (screen.getByPlaceholderText('Description') as HTMLElement).parentElement as HTMLElement;
const labelOf = (el: Element | null) => el?.closest('label') ?? null;

describe('InvoiceForm: a line on a phone (G61c, AM-482)', () => {
  it('the row: 12 columns as before; 2 columns under 768 px, not on paper', async () => {
    renderAt('/accounting/invoices/new');
    await accountsLoaded();
    expect(lineRow().className).toBe('grid grid-cols-12 gap-2 not-print:max-md:grid-cols-2 not-print:max-md:gap-y-3');
    expect(lineRow().children).toHaveLength(5);
  });

  it('Description and the account each across the full width on a phone; their wide classes as before', async () => {
    renderAt('/accounting/invoices/new');
    await accountsLoaded();
    const row = lineRow();
    expect(screen.getByPlaceholderText('Description').className).toBe(`${inputCls} col-span-4 not-print:max-md:col-span-2`);
    expect((row.children[1] as HTMLElement).className).toBe('col-span-3 not-print:max-md:col-span-2');
    expect(row.children[1].querySelector('[role="combobox"]')).not.toBeNull();
  });

  it('Qty and Unit price side by side, each with its own small label on a phone only', async () => {
    renderAt('/accounting/invoices/new');
    await accountsLoaded();
    const qty = screen.getByPlaceholderText('Qty');
    const price = screen.getByPlaceholderText('Unit price');
    expect(qty.className).toBe(`${inputCls} col-span-1 text-right tabular-nums ${PHONE_FIELD}`);
    expect(price.className).toBe(`${inputCls} col-span-2 text-right tabular-nums ${PHONE_FIELD}`);
    for (const [field, word] of [[qty, 'Qty'], [price, 'Unit price']] as const) {
      expect(labelOf(field)?.className).toBe(PHONE_LABELLED);
      expect(labelOf(field)?.parentElement).toBe(lineRow());
      const span = labelOf(field)?.querySelector('span');
      expect(span?.textContent).toBe(word);
      expect(span?.className).toBe(PHONE_LABEL);
    }
  });

  it('Tax with its label beside a remove button of 44 px, in one row across the full width on a phone', async () => {
    renderAt('/accounting/invoices/new');
    await accountsLoaded();
    const remove = screen.getByTitle('Remove line');
    const tax = lineRow().querySelector('select');
    expect(tax?.className).toBe(`${inputCls} col-span-1 ${PHONE_FIELD}`);
    expect(labelOf(tax)?.className).toBe(`${PHONE_LABELLED} not-print:max-md:flex-1`);
    expect(labelOf(tax)?.querySelector('span')?.textContent).toBe('Tax');
    expect(labelOf(tax)?.querySelector('span')?.className).toBe(PHONE_LABEL);
    const taxRow = remove.parentElement;
    expect(taxRow?.className).toBe('contents not-print:max-md:col-span-2 not-print:max-md:flex not-print:max-md:items-end not-print:max-md:gap-2');
    expect(taxRow?.parentElement).toBe(lineRow());
    expect(labelOf(tax)?.parentElement).toBe(taxRow);
    expect(remove.className).toBe(
      'col-span-1 rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50 disabled:opacity-30 not-print:max-md:h-11 not-print:max-md:w-11 not-print:max-md:shrink-0',
    );
  });

  it('each field of a line has its own name at every width, and the remove button is "Remove line" (R-1, R-5)', async () => {
    // From 768 px up the small label word is display:none, so the field's name
    // comes from aria-label (jsdom has no CSS: the attribute itself is pinned).
    renderAt('/accounting/invoices/new');
    await accountsLoaded();
    const row = lineRow();
    expect(screen.getByPlaceholderText('Qty').getAttribute('aria-label')).toBe('Qty');
    expect(screen.getByPlaceholderText('Unit price').getAttribute('aria-label')).toBe('Unit price');
    expect(row.querySelector('select')?.getAttribute('aria-label')).toBe('Tax');
    const remove = screen.getByTitle('Remove line');
    expect(remove.getAttribute('aria-label')).toBe('Remove line');
    expect(screen.getByRole('button', { name: 'Remove line' })).toBe(remove);
    expect(remove.textContent?.trim()).toBe('✕');
  });

  it('the Customer select stays inside its card on a phone (R-4); as before from 768 px up', async () => {
    renderAt('/accounting/invoices/new');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Birch Inc' })).toBeInTheDocument());
    const customer = screen.getByRole('option', { name: 'Birch Inc' }).closest('select');
    expect(customer?.className).toBe(`${inputCls} flex-1 not-print:max-md:min-w-0`);
  });

  it('no phone class without not-print:max-md: on the line (paper and 768 px up stay as before)', async () => {
    renderAt('/accounting/invoices/new');
    await accountsLoaded();
    const picker = lineRow().children[1];
    const classes = [lineRow(), ...Array.from(lineRow().querySelectorAll('*')).filter((el) => !picker.contains(el) || el === picker)]
      .flatMap((el) => (typeof el.className === 'string' ? el.className.split(/\s+/) : []))
      .filter((c) => /max-md|min-w-0|grid-cols-2|h-11|w-11|shrink-0|gap-y-3|flex-1|items-end/.test(c));
    expect(classes.filter((c) => !c.startsWith('not-print:max-md:') && !c.startsWith('focus'))).toEqual([]);
    expect(classes.length).toBeGreaterThan(10);
  });
});

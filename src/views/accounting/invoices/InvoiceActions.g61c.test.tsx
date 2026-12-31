// S98 G61c (AM-482): the credit note's lines and Record payment on a phone.
// Pinned by their exact class lists (jsdom draws nothing): under 768 px and never
// on paper the credit note line is Description, the account, then Qty and Unit
// price side by side, each with its own small label; Record payment puts Amount
// and Date one under the other below 376 px, so up to 375 (R-5, F-3). Wider and on paper: as before.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { inputCls } from '@/hooks/useSalesInvoices';
import type { SalesInvoice } from '@/types/salesInvoice';
import { InvoiceActionBar } from './InvoiceActions';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => ({ activeOrgId: '11111111-1111-4111-8111-111111111111' }),
}));

const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const ORG = '11111111-1111-4111-8111-111111111111';
const INVOICE_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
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

const ACCOUNTS = [
  accountRow('1000', 'Cash', 'asset'),
  accountRow('4000', 'Sales Revenue', 'revenue'),
  accountRow('4100', 'Consulting Revenue', 'revenue'),
  accountRow('5000', 'Rent Expense', 'expense'),
];

const ISSUED: SalesInvoice = {
  id: INVOICE_ID,
  kind: 'invoice',
  counterparty: 'cp-1',
  related_invoice: null,
  status: 'issued',
  invoice_number: 12,
  issue_date: '2026-09-30',
  due_date: '2026-10-30',
  payment_terms: 'net_30',
  currency: 'CAD',
  subtotal: '100.00',
  tax_total: '13.00',
  total: '113.00',
  payment_instructions: '',
  notes: '',
  journal_entry: 'entry-1',
  created_at: '2026-09-30T10:00:00Z',
  updated_at: '2026-09-30T10:00:00Z',
  lines: [],
  payments: [],
  is_overdue: false,
};

// The body the credit-notes endpoint has always received for this line.


const openDialog = async (user: ReturnType<typeof userEvent.setup>) => {
  render(
    <MemoryRouter>
      <InvoiceActionBar invoice={ISSUED} canWrite onChanged={vi.fn()} />
    </MemoryRouter>,
  );
  await user.click(screen.getByRole('button', { name: 'Credit note' }));
  // AM-561 2: first the form's own field, then its accounts read (no longer satisfied before the form stands).
  await screen.findByRole('combobox', { name: 'Revenue account' });
  await waitFor(() => expect(screen.queryByText('Loading accounts…')).not.toBeInTheDocument());
};

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  get.mockImplementation((url) =>
    Promise.resolve(
      url === '/api/accounting/accounts/'
        ? { status: 200, data: { count: ACCOUNTS.length, next: null, previous: null, results: ACCOUNTS } }
        : { status: 404, data: {} },
    ),
  );
});

const PHONE_LABELLED = 'contents not-print:max-md:flex not-print:max-md:min-w-0 not-print:max-md:flex-col not-print:max-md:gap-1';
const PHONE_LABEL = 'hidden text-xs font-medium text-gray-500 not-print:max-md:block';
const PHONE_FIELD = 'not-print:max-md:w-full not-print:max-md:min-w-0';

describe('the credit note\'s lines on a phone (G61c, AM-482)', () => {
  it('Description and the account across the full width, then Qty and Unit price side by side with their labels', async () => {
    const user = userEvent.setup();
    await openDialog(user);
    const description = screen.getByPlaceholderText('Description');
    const row = description.parentElement as HTMLElement;
    expect(row.className).toBe('grid grid-cols-12 gap-2 not-print:max-md:grid-cols-2 not-print:max-md:gap-y-3');
    expect(row.children).toHaveLength(4);
    expect(description.className).toBe(`${inputCls} col-span-4 not-print:max-md:col-span-2`);
    expect((row.children[1] as HTMLElement).className).toBe('col-span-4 not-print:max-md:col-span-2');
    for (const [placeholder, word] of [['Qty', 'Qty'], ['Price', 'Unit price']] as const) {
      const field = screen.getByPlaceholderText(placeholder);
      expect(field.className).toBe(`${inputCls} col-span-2 text-right tabular-nums ${PHONE_FIELD}`);
      const label = field.closest('label');
      expect(label?.className).toBe(PHONE_LABELLED);
      expect(label?.parentElement).toBe(row);
      expect(label?.querySelector('span')?.textContent).toBe(word);
      expect(label?.querySelector('span')?.className).toBe(PHONE_LABEL);
    }
  });

  it('Qty and Unit price have their own names at every width (R-1): aria-label, the placeholder "Price" stays', async () => {
    const user = userEvent.setup();
    await openDialog(user);
    expect(screen.getByPlaceholderText('Qty').getAttribute('aria-label')).toBe('Qty');
    expect(screen.getByPlaceholderText('Price').getAttribute('aria-label')).toBe('Unit price');
  });
});

describe('Record payment below 376 px (G61c, R-5, F-3)', () => {
  it('Amount and Date one under the other below 376 px; Method then takes one column', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <InvoiceActionBar invoice={ISSUED} canWrite onChanged={vi.fn()} />
      </MemoryRouter>,
    );
    await user.click(screen.getByRole('button', { name: 'Record payment' }));
    const amount = screen.getByText('Amount', { selector: 'span' }).closest('label');
    const method = screen.getByText('Method (optional)', { selector: 'span' }).closest('label');
    expect(amount?.parentElement?.className).toBe('grid grid-cols-2 gap-3 not-print:max-[376px]:grid-cols-1');
    expect(amount?.className).toBe('flex flex-col gap-1');
    expect(method?.className).toBe('col-span-2 flex flex-col gap-1 not-print:max-[376px]:col-span-1');
    expect(method?.parentElement).toBe(amount?.parentElement);
  });
});

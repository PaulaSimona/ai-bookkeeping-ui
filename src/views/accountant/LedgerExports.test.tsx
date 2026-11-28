// Accountant Ledger (S98 D16): the period control, the account filter and the
// general ledger export — through the accountant's own hook. Row logic (Void,
// Adjust) is covered by Ledger.test.tsx and is not touched here. Invented
// fixtures only.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { AccountantLedger } from './Ledger';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => ({
    activeOrgId: '11111111-1111-4111-8111-111111111111',
    activeOrg: { org_name: 'Invented Birch Inc' },
    needsSelection: false,
  }),
}));
vi.mock('react-redux', () => ({ useSelector: () => null, useDispatch: () => vi.fn() }));
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

type Config = { params?: Record<string, unknown>; responseType?: string };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;

const ORG = '11111111-1111-4111-8111-111111111111';
const ENTRIES_URL = '/api/accounting/entries/';
const ACCOUNTS_URL = '/api/accounting/accounts/';
const EXPORT_URL = '/api/accounting/reports/general-ledger/export/';
const RENT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa5000';
const SUSPENSE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa9990';

const ACCOUNTS = [
  { id: SUSPENSE, org_id: ORG, code: '9990', name: 'Invented suspense', type: 'asset', is_active: false, full_name: '9990 — Invented suspense', children: [] },
  { id: RENT, org_id: ORG, code: '5000', name: 'Invented rent', type: 'expense', is_active: true, full_name: '5000 — Invented rent', children: [] },
];

const entry = () => ({
  id: 'e-68',
  entry_number: 68,
  entry_number_display: 'JE-0068',
  entry_date: '2026-03-15',
  description: 'Invented March rent',
  source: 'ai',
  status: 'posted',
  needs_review: false,
  created_by: 'user-1',
  voided_at: null,
  voided_by: null,
  void_reason: '',
  source_document_id: null,
  total_debits: '113.00',
  total_credits: '113.00',
  lines: [
    {
      id: 'line-1', account_id: RENT, account_code: '5000', account_name: 'Invented rent',
      debit: '113.00', credit: null, description: '', tax_code: '', line_order: 0,
    },
  ],
  display_status: 'posted',
  corrected_by: null,
  live_entry: { id: 'e-68', number: 'JE-0068' },
  chain_root: { id: 'e-68', number: 'JE-0068' },
  chain: [{ id: 'e-68', number: 'JE-0068', date: '2026-03-15', role: 'original', display_status: 'posted' }],
  chain_truncated: false,
});

const page = (results: unknown[], count = results.length) => ({
  status: 200,
  data: { count, next: null, previous: null, results },
});

interface Served {
  count?: number;
  account?: (id: unknown) => unknown;
  export?: () => unknown;
}

const serve = ({ count = 1, account, export: exported }: Served = {}) => {
  get.mockImplementation(async (url, config) => {
    if (url === ENTRIES_URL) {
      const id = config?.params?.account;
      if (id !== undefined && account) return account(id);
      return page([entry()], count);
    }
    if (url === ACCOUNTS_URL) return page(ACCOUNTS);
    if (url.startsWith(EXPORT_URL)) {
      return exported ? exported() : { status: 200, data: new Blob(['bytes']), headers: {} };
    }
    return page([]);
  });
};

const entryParams = () =>
  get.mock.calls.filter(([url]) => url === ENTRIES_URL).map(([, config]) => config?.params);
const lastEntryParams = () => {
  const all = entryParams();
  return all[all.length - 1];
};
const exportCalls = () => get.mock.calls.filter(([url]) => url.startsWith(EXPORT_URL));

const accountFilter = () => screen.getByRole('combobox', { name: 'Filter by account' }) as HTMLSelectElement;
const statusFilter = () => screen.getByRole('combobox', { name: 'Filter by status' });
const pdf = () => screen.getByRole('button', { name: 'Export PDF' });
const excel = () => screen.getByRole('button', { name: 'Export Excel' });
const setDate = (label: 'From' | 'To', value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

const open = async () => {
  render(
    <MemoryRouter>
      <AccountantLedger />
    </MemoryRouter>,
  );
  await screen.findByText('JE-0068');
  await screen.findByRole('option', { name: '5000 · Invented rent' });
};
const chooseAccount = (label: string) => userEvent.selectOptions(accountFilter(), label);

const HINT = 'Set both dates, or clear both for year to date.';
const CAPTION = "Exports every account for these dates. Tabs and filters don't apply.";

let clicked: { href: string; download: string }[] = [];

beforeEach(() => {
  get.mockReset();
  clicked = [];
  Object.assign(URL, {
    createObjectURL: () => 'blob:http://localhost/invented-file',
    revokeObjectURL: () => undefined,
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    clicked.push({ href: this.href, download: this.download });
  });
});

describe('accountant Ledger — period control', () => {
  it('sends date_from / date_to, each only when set', async () => {
    serve();
    await open();
    expect(lastEntryParams()).toEqual({ page: 1, page_size: 50 });
    setDate('From', '2026-03-01');
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 1, page_size: 50, date_from: '2026-03-01' }));
    setDate('To', '2026-03-31');
    await waitFor(() =>
      expect(lastEntryParams()).toEqual({
        page: 1, page_size: 50, date_from: '2026-03-01', date_to: '2026-03-31',
      }),
    );
    setDate('From', '');
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 1, page_size: 50, date_to: '2026-03-31' }));
  });

  it('a date change goes back to page 1', async () => {
    serve({ count: 120 });
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 2, page_size: 50 }));
    await screen.findByText('JE-0068');
    setDate('From', '2026-03-01');
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 1, page_size: 50, date_from: '2026-03-01' }));
  });
});

describe('accountant Ledger — general ledger export', () => {
  it('shows Export PDF and Export Excel with the caption, and no Print', async () => {
    serve();
    await open();
    expect(pdf()).toBeEnabled();
    expect(excel()).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Print' })).not.toBeInTheDocument();
    expect(screen.getByText(CAPTION)).toBeInTheDocument();
  });

  it('both dates empty → period=ytd, the exact URL', async () => {
    serve();
    await open();
    await userEvent.click(excel());
    await waitFor(() => expect(exportCalls()).toHaveLength(1));
    expect(exportCalls()[0]).toEqual([`${EXPORT_URL}?format=xlsx&period=ytd`, { responseType: 'blob' }]);
  });

  it('both dates set → period=custom; status and account are never in the export URL', async () => {
    serve();
    await open();
    await chooseAccount('5000 · Invented rent');
    await userEvent.selectOptions(statusFilter(), 'Live');
    setDate('From', '2026-03-01');
    setDate('To', '2026-03-31');
    await waitFor(() =>
      expect(lastEntryParams()).toEqual({
        page: 1, page_size: 50, status: 'live', date_from: '2026-03-01', date_to: '2026-03-31', account: RENT,
      }),
    );
    await screen.findByText('JE-0068');
    await userEvent.click(pdf());
    await waitFor(() => expect(exportCalls()).toHaveLength(1));
    expect(exportCalls()[0]).toEqual([
      `${EXPORT_URL}?format=pdf&period=custom&date_from=2026-03-01&date_to=2026-03-31`,
      { responseType: 'blob' },
    ]);
  });

  it.each([
    ['From', '2026-03-01'],
    ['To', '2026-03-31'],
  ] as const)('only %s set → both buttons disabled, with the hint, and nothing is requested', async (label, value) => {
    serve();
    await open();
    setDate(label, value);
    await waitFor(() => expect(pdf()).toBeDisabled());
    expect(excel()).toBeDisabled();
    expect(screen.getByText(HINT)).toBeInTheDocument();
    await userEvent.click(pdf());
    await userEvent.click(excel());
    expect(exportCalls()).toHaveLength(0);
  });

  it('saves the file from a blob under the Content-Disposition filename', async () => {
    serve({
      export: () => ({
        status: 200,
        data: new Blob(['bytes']),
        headers: { 'content-disposition': 'attachment; filename="general_ledger_2026_ytd.pdf"' },
      }),
    });
    await open();
    await userEvent.click(pdf());
    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(clicked[0]).toEqual({
      href: 'blob:http://localhost/invented-file',
      download: 'general_ledger_2026_ytd.pdf',
    });
    for (const a of Array.from(document.querySelectorAll('a'))) {
      expect(a.getAttribute('href') ?? '').not.toMatch(/\/api\/|token|Bearer/i);
    }
  });

  it('a 403 shows the access message', async () => {
    serve({
      export: () => ({
        status: 403,
        data: new Blob([JSON.stringify({ detail: 'You do not have permission to perform this action.' })]),
        headers: {},
      }),
    });
    await open();
    await userEvent.click(excel());
    expect(await screen.findByText('You do not have access to this report.')).toBeInTheDocument();
    expect(clicked).toHaveLength(0);
  });

  it('a busy export slot reads as a sentence', async () => {
    serve({
      export: () => ({ status: 429, data: new Blob([JSON.stringify({ detail: 'export_busy' })]), headers: {} }),
    });
    await open();
    await userEvent.click(excel());
    expect(await screen.findByText('Another large export is running. Try again in a minute.')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('export_busy');
  });
});

describe('accountant Ledger — account filter', () => {
  it('lists the accounts as "code · name" in code order, an inactive one marked', async () => {
    serve();
    await open();
    expect(within(accountFilter()).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'All accounts',
      '5000 · Invented rent',
      '9990 · Invented suspense (inactive)',
    ]);
    // The filter's list is asked for WITH inactive accounts (no `active`
    // filter); the chart's own read is unchanged.
    const params = get.mock.calls.filter(([url]) => url === ACCOUNTS_URL).map(([, config]) => config?.params);
    expect(params).toContainEqual({ page: 1, page_size: 200 });
    expect(params).toContainEqual({ page_size: 200 });
    expect(params).toHaveLength(2);
  });

  it('choosing an account sends account=<id> and goes back to page 1', async () => {
    serve({ count: 120 });
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 2, page_size: 50 }));
    await screen.findByText('JE-0068');
    await chooseAccount('9990 · Invented suspense (inactive)');
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 1, page_size: 50, account: SUSPENSE }));
    for (const params of entryParams()) {
      if (params?.account !== undefined) expect(params.page).toBe(1);
    }
  });

  it('account plus a status → the exact entries request; clearing removes the param', async () => {
    serve();
    await open();
    await chooseAccount('5000 · Invented rent');
    await userEvent.selectOptions(statusFilter(), 'Reversed');
    await waitFor(() =>
      expect(lastEntryParams()).toEqual({ page: 1, page_size: 50, status: 'reversed', account: RENT }),
    );
    await chooseAccount('All accounts');
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 1, page_size: 50, status: 'reversed' }));
    expect(accountFilter().value).toBe('');
  });

  it('a 400 "Invalid account." clears the filter and says so inline, then shows the unfiltered list', async () => {
    serve({ account: () => ({ status: 400, data: { detail: 'Invalid account.' } }) });
    await open();
    await chooseAccount('5000 · Invented rent');

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid account.');
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 1, page_size: 50 }));
    expect(await screen.findByText('JE-0068')).toBeInTheDocument();
    expect(accountFilter().value).toBe('');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Invalid account.')).toHaveLength(1);
  });

  it('the Adjust shortcut is still offered on a revenue / expense row', async () => {
    serve();
    await open();
    expect(screen.getByRole('button', { name: 'Adjust' })).toBeInTheDocument();
  });
});

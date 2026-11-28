// Owner Ledger (S98 D16): the general ledger export beside the date inputs,
// and the account filter. Invented fixtures only.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { LedgerRegister } from './index';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
// The active org normally comes from the OrgProvider (Redux-backed).
vi.mock('@/context/OrgContext', () => {
  const value = {
    activeOrgId: '11111111-1111-4111-8111-111111111111',
    activeOrg: { org_name: 'Invented Birch Inc' },
    needsSelection: false,
  };
  return { useOrgContext: () => value, useOptionalOrgContext: () => value };
});

type Config = { params?: Record<string, unknown>; responseType?: string };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;

const ORG = '11111111-1111-4111-8111-111111111111';
const ENTRIES_URL = '/api/accounting/entries/';
const ACCOUNTS_URL = '/api/accounting/accounts/';
const EXPORT_URL = '/api/accounting/reports/general-ledger/export/';
const CHEQUING = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa1000';
const SUSPENSE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa9990';

// Served out of code order: the filter sorts by code.
const ACCOUNTS = [
  { id: SUSPENSE, org_id: ORG, code: '9990', name: 'Invented suspense', type: 'asset', is_active: false, children: [] },
  { id: CHEQUING, org_id: ORG, code: '1000', name: 'Invented chequing', type: 'asset', is_active: true, children: [] },
];

const entry = (n: number) => ({
  id: `e-${n}`,
  entry_number: n,
  entry_number_display: `JE-${String(n).padStart(4, '0')}`,
  entry_date: '2026-03-15',
  description: `Invented entry ${n}`,
  source: 'ai',
  status: 'posted',
  needs_review: false,
  posted_at: '2026-03-15T12:00:00Z',
  counterparty: null,
  total_debits: '113.00',
  total_credits: '113.00',
  is_balanced: true,
  lines: [],
  created_at: '2026-03-15T12:00:00Z',
  updated_at: '2026-03-15T12:00:00Z',
  display_status: 'posted',
  corrected_by: null,
  live_entry: { id: `e-${n}`, number: `JE-${n}` },
  chain_root: { id: `e-${n}`, number: `JE-${n}` },
  chain: [],
  chain_truncated: false,
});

const page = (results: unknown[], count = results.length) => ({
  status: 200,
  data: { count, next: null, previous: null, results },
});

interface Served {
  count?: number;
  // What the entries endpoint answers when ?account= is sent.
  account?: (id: unknown) => unknown;
  export?: () => unknown;
}

const serve = ({ count = 1, account, export: exported }: Served = {}) => {
  get.mockImplementation(async (url, config) => {
    if (url === ENTRIES_URL) {
      const id = config?.params?.account;
      if (id !== undefined && account) return account(id);
      return page([entry(68)], count);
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
  render(<LedgerRegister />);
  await screen.findByText('JE-0068');
  await screen.findByRole('option', { name: '1000 · Invented chequing' });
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

describe('owner Ledger — general ledger export', () => {
  it('shows Export PDF and Export Excel with the caption, and no Print', async () => {
    serve();
    await open();
    expect(pdf()).toBeEnabled();
    expect(excel()).toBeEnabled();
    expect(screen.queryByRole('button', { name: 'Print' })).not.toBeInTheDocument();
    expect(screen.getByText(CAPTION)).toBeInTheDocument();
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
  });

  it('both dates empty → period=ytd, the exact URL', async () => {
    serve();
    await open();
    await userEvent.click(excel());
    await waitFor(() => expect(exportCalls()).toHaveLength(1));
    expect(exportCalls()[0]).toEqual([`${EXPORT_URL}?format=xlsx&period=ytd`, { responseType: 'blob' }]);
  });

  it('both dates set → period=custom with those dates, the exact URL', async () => {
    serve();
    await open();
    setDate('From', '2026-03-01');
    setDate('To', '2026-03-31');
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

    // Clearing it offers year to date again.
    setDate(label, '');
    await waitFor(() => expect(pdf()).toBeEnabled());
    expect(screen.queryByText(HINT)).not.toBeInTheDocument();
  });

  it('tab, status, account and unattributed are never in the export URL', async () => {
    serve();
    await open();
    await chooseAccount('1000 · Invented chequing');
    await userEvent.click(screen.getByRole('button', { name: 'Revenue' }));
    await userEvent.selectOptions(statusFilter(), 'Live');
    await userEvent.click(screen.getByRole('button', { name: 'Unassigned' }));
    await waitFor(() =>
      expect(lastEntryParams()).toEqual({
        page: 1, page_size: 50, tab: 'revenue', status: 'live', unattributed: 'true', account: CHEQUING,
      }),
    );
    await screen.findByText('JE-0068');

    await userEvent.click(pdf());
    await waitFor(() => expect(exportCalls()).toHaveLength(1));
    await waitFor(() => expect(pdf()).toBeEnabled());
    await userEvent.click(excel());
    await waitFor(() => expect(exportCalls()).toHaveLength(2));
    expect(exportCalls().map(([url]) => url)).toEqual([
      `${EXPORT_URL}?format=pdf&period=ytd`,
      `${EXPORT_URL}?format=xlsx&period=ytd`,
    ]);
    for (const [, config] of exportCalls()) expect(config).toEqual({ responseType: 'blob' });
  });

  it('saves the file from a blob under the Content-Disposition filename', async () => {
    serve({
      export: () => ({
        status: 200,
        data: new Blob(['bytes']),
        headers: { 'content-disposition': 'attachment; filename="general_ledger_2026_ytd.xlsx"' },
      }),
    });
    await open();
    await userEvent.click(excel());
    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(clicked[0]).toEqual({
      href: 'blob:http://localhost/invented-file',
      download: 'general_ledger_2026_ytd.xlsx',
    });
    // No link to the API, and no token, anywhere on the page.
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
    await userEvent.click(pdf());
    expect(await screen.findByText('You do not have access to this report.')).toBeInTheDocument();
    expect(clicked).toHaveLength(0);
  });

  it('a 413 reads as a sentence, never as JSON', async () => {
    serve({
      export: () => ({
        status: 413,
        data: new Blob([JSON.stringify({ detail: 'export_too_large', lines: 61234, limit: 20000, format: 'pdf' })]),
        headers: {},
      }),
    });
    await open();
    await userEvent.click(pdf());
    expect(
      await screen.findByText(
        'This export has 61,234 lines; a PDF holds at most 20,000. Choose a shorter period or export to Excel.',
      ),
    ).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('export_too_large');
  });
});

describe('owner Ledger — account filter', () => {
  it('lists the accounts as "code · name" in code order, an inactive one marked', async () => {
    serve();
    await open();
    expect(within(accountFilter()).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'All accounts',
      '1000 · Invented chequing',
      '9990 · Invented suspense (inactive)',
    ]);
    // The list is asked for WITH inactive accounts: no `active` filter.
    const accountCalls = get.mock.calls.filter(([url]) => url === ACCOUNTS_URL);
    expect(accountCalls.map(([, config]) => config?.params)).toEqual([{ page: 1, page_size: 200 }]);
  });

  it('choosing an account sends account=<id>; an inactive account can be chosen', async () => {
    serve();
    await open();
    expect(lastEntryParams()).toEqual({ page: 1, page_size: 50 });
    await chooseAccount('9990 · Invented suspense (inactive)');
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 1, page_size: 50, account: SUSPENSE }));
  });

  it.each<[string, () => Promise<void> | void, Record<string, unknown>]>([
    ['a tab', () => userEvent.click(screen.getByRole('button', { name: 'Expenses' })), { tab: 'expenses' }],
    ['a status', async () => { await userEvent.selectOptions(statusFilter(), 'Corrected'); }, { status: 'corrected' }],
    [
      'both dates',
      () => { setDate('From', '2026-03-01'); setDate('To', '2026-03-31'); },
      { date_from: '2026-03-01', date_to: '2026-03-31' },
    ],
    ['unattributed', () => userEvent.click(screen.getByRole('button', { name: 'Unassigned' })), { unattributed: 'true' }],
  ])('account plus %s → the exact entries request', async (_what, act, extra) => {
    serve();
    await open();
    await chooseAccount('1000 · Invented chequing');
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 1, page_size: 50, account: CHEQUING }));
    await act();
    await waitFor(() =>
      expect(lastEntryParams()).toEqual({ page: 1, page_size: 50, account: CHEQUING, ...extra }),
    );
    for (const [url] of get.mock.calls.filter(([u]) => u === ENTRIES_URL)) expect(url).toBe(ENTRIES_URL);
  });

  it('choosing an account resets the tab to All and the page to 1', async () => {
    serve({ count: 120 });
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Revenue' }));
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 1, page_size: 50, tab: 'revenue' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Next' }));
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 2, page_size: 50, tab: 'revenue' }));
    await screen.findByText('JE-0068');

    await chooseAccount('1000 · Invented chequing');
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 1, page_size: 50, account: CHEQUING }));
    // No request ever carried the account with the old tab or the old page.
    for (const params of entryParams()) {
      if (params?.account !== undefined) expect(params).toEqual({ page: 1, page_size: 50, account: CHEQUING });
    }
    expect(screen.getByRole('button', { name: 'All' })).toHaveClass('text-white');
    expect(screen.getByRole('button', { name: 'Revenue' })).not.toHaveClass('text-white');
  });

  it('clearing the account removes the param', async () => {
    serve();
    await open();
    await chooseAccount('1000 · Invented chequing');
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 1, page_size: 50, account: CHEQUING }));
    await chooseAccount('All accounts');
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 1, page_size: 50 }));
    expect(accountFilter().value).toBe('');
  });

  it('a 400 "Invalid account." clears the filter and says so inline, then shows the unfiltered list', async () => {
    serve({ account: () => ({ status: 400, data: { detail: 'Invalid account.' } }) });
    await open();
    await chooseAccount('1000 · Invented chequing');

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Invalid account.');
    await waitFor(() => expect(accountFilter().value).toBe(''));
    // The list is read again WITHOUT the account, and only then shown.
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 1, page_size: 50 }));
    expect(await screen.findByText('JE-0068')).toBeInTheDocument();
    expect(accountFilter().value).toBe('');
    // The refusal is not a page error.
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Invalid account.')).toHaveLength(1);

    // Choosing a good account afterwards drops the notice.
    serve();
    await chooseAccount('9990 · Invented suspense (inactive)');
    await waitFor(() => expect(lastEntryParams()).toEqual({ page: 1, page_size: 50, account: SUSPENSE }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('rows are never shown while a refused account is still selected', async () => {
    let release: (v: unknown) => void = () => undefined;
    serve({ account: () => new Promise((resolve) => { release = resolve; }) });
    await open();
    await chooseAccount('1000 · Invented chequing');
    await waitFor(() => expect(screen.queryByText('JE-0068')).not.toBeInTheDocument());
    release({ status: 400, data: { detail: 'Invalid account.' } });
    await screen.findByRole('alert');
    // Whenever the row is on screen again, the select no longer names the account.
    await screen.findByText('JE-0068');
    expect(accountFilter().value).toBe('');
  });

  it('the account list failing to load does not offer the filter', async () => {
    get.mockImplementation(async (url) =>
      url === ACCOUNTS_URL ? { status: 500, data: {} } : page(url === ENTRIES_URL ? [entry(68)] : []),
    );
    render(<LedgerRegister />);
    await screen.findByText('JE-0068');
    expect(await screen.findByText(/Failed to load accounts\./)).toBeInTheDocument();
    expect(accountFilter()).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
  });
});

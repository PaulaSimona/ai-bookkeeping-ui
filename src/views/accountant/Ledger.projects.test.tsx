// The accountant's ledger: each line's project and job cost category (J1c-3a,
// AM-431 F9). The same columns and the same "Change" as the client ledger
// after the review's fixes — only while Projects is on (R-J1C-4), only for the
// owner and the accountant, only on a live posted entry, never on a reversing
// line, only on revenue, expense and 1200–1299 lines (F8), the cost categories
// only where the account can carry one. The customer hooks of the client lane
// (R-J1C-1). Fixtures: JournalLineSerializer (ledger_serializers.py:13-43),
// AccountSerializer, ProjectSerializer, the assignment answer
// (project_assignment_service.py:132-136).
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import {
  ProjectSettingsContext,
  type ProjectSettings,
  type ProjectSettingsValue,
} from '@/hooks/useProjectSettings';
import { EntryDrawer } from '@/components/ledger/EntryDrawer';
import { AccountantLedger } from './Ledger';
import { toLedgerRow } from './hooks/useAccountantLedger';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const ORG = '11111111-1111-4111-8111-111111111111';
const org = vi.hoisted(() => ({
  activeOrgId: '11111111-1111-4111-8111-111111111111',
  activeOrg: { org_name: 'Birch Inc' },
  needsSelection: false,
  activeRole: 'accountant' as string | null,
}));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => org,
  useOptionalOrgContext: () => org,
}));
vi.mock('react-redux', () => ({ useSelector: () => null, useDispatch: () => vi.fn() }));
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

type Config = { params?: Record<string, unknown> };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const ENTRIES_URL = '/api/accounting/entries/';
const PROJECTS_URL = '/api/accounting/projects/';
const ASSIGN_URL = '/api/accounting/projects/assign/';
const ACCOUNTS_URL = '/api/accounting/accounts/';

const ON: ProjectSettings = { projects_enabled: true, projects_tracking_from: '2026-01-01', projects_on: true };
const OFF: ProjectSettings = { projects_enabled: false, projects_tracking_from: null, projects_on: false };

const KITCHEN = {
  id: '5a1d2f1c-0000-4000-8000-000000000001', number: 1, reference: '', name: 'Kitchen',
  customer_id: null, customer_name: null, project_type_id: null, project_type_name: null,
  status: 'active', start_date: null, end_date: null,
  created_at: '2026-11-01T10:00:00Z', updated_at: '2026-11-01T10:00:00Z',
};
const DECK = { ...KITCHEN, id: '5a1d2f1c-0000-4000-8000-000000000002', number: 2, name: 'Deck' };

// JournalLineSerializer
const line = (id: string, code: string, name: string, over: Record<string, unknown> = {}) => ({
  id,
  account_id: `acc-${code}`,
  account_code: code,
  account_name: name,
  debit: '120.00',
  credit: null,
  description: '',
  tax_code: '',
  line_order: 0,
  reverses_line_id: null,
  project_id: null,
  project_name: null,
  job_cost_category: null,
  ...over,
});
const LUMBER = line('l1', '5010', 'Materials', { project_id: KITCHEN.id, project_name: 'Kitchen', job_cost_category: 'materials' });
const PAYABLE = line('l2', '2000', 'Accounts Payable', { debit: null, credit: '120.00', line_order: 1 });

const entry = (over: Record<string, unknown> = {}) => ({
  id: 'e-68', entry_number: 68, entry_number_display: 'JE-0068', entry_date: '2026-09-30',
  description: 'Lumber', source: 'ai', status: 'posted', needs_review: false,
  created_by: 'user-1', voided_at: null, voided_by: null, void_reason: '',
  source_document_id: null, counterparty: null,
  total_debits: '120.00', total_credits: '120.00',
  lines: [LUMBER, PAYABLE],
  display_status: 'posted', corrected_by: null,
  live_entry: { id: 'e-68', number: 'JE-0068' }, chain_root: { id: 'e-68', number: 'JE-0068' },
  chain: [{ id: 'e-68', number: 'JE-0068', date: '2026-09-30', role: 'original', display_status: 'posted' }],
  chain_truncated: false,
  ...over,
});

// AccountSerializer (id, org_id, code, name, type, is_active) — the list the
// page already reads for its account filter, and the chart's "Adjust" rule.
const account = (code: string, name: string, type: string) => ({
  id: `acc-${code}`, org_id: ORG, code, name, type, is_active: true, full_name: `${code} — ${name}`, children: [],
});
const ACCOUNTS = [
  account('5010', 'Materials', 'expense'),
  account('2000', 'Accounts Payable', 'liability'),
  account('4000', 'Sales', 'revenue'),
  account('5020', 'Labour', 'expense'),
  account('1210', 'Work in progress', 'asset'),
  account('1010', 'Chequing', 'asset'),
  account('2200', 'GST/HST Payable', 'liability'),
];

let rows: unknown[] = [];
let details: Record<string, unknown> = {};
const envelope = (results: unknown[]) => ({ status: 200, data: { count: results.length, next: null, previous: null, results } });
beforeEach(() => {
  org.activeRole = 'accountant';
  get.mockReset();
  post.mockReset();
  rows = [entry()];
  details = {};
  get.mockImplementation(async (url) => {
    if (url === ENTRIES_URL) return envelope(rows);
    if (url === PROJECTS_URL) return envelope([KITCHEN, DECK]);
    if (url === ACCOUNTS_URL) return envelope(ACCOUNTS);
    for (const [id, payload] of Object.entries(details)) {
      if (url === `${ENTRIES_URL}${id}/`) return { status: 200, data: payload };
    }
    return envelope([]);
  });
});

const renderLedger = (settings: ProjectSettings = ON) =>
  render(
    <MemoryRouter>
      <ProjectSettingsContext.Provider
        value={{
          settings,
          projectsOn: settings.projects_on,
          isLoading: false,
          error: null,
          refetch: vi.fn(),
          save: vi.fn(),
        } as ProjectSettingsValue}
      >
        <AccountantLedger />
      </ProjectSettingsContext.Provider>
    </MemoryRouter>,
  );

const expand = async () => {
  await userEvent.click(await screen.findByText('JE-0068'));
  // The account list decides "Change": wait until it has been read.
  await waitFor(() => expect(get.mock.calls.filter(([u]) => u === ACCOUNTS_URL).length).toBeGreaterThan(0));
};
const lineRow = (name: string) => screen.getByTestId(`entry-line-${name}`);
const changeButton = (name: string) => screen.queryByRole('button', { name: `Change the project of ${name}` });
const assignBodies = () => post.mock.calls.filter(([u]) => u === ASSIGN_URL).map(([, b]) => b);
const entryReads = () => get.mock.calls.filter(([u]) => u === ENTRIES_URL).length;
const OK = { status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 0 } };

describe('accountant ledger lines: what they show', () => {
  it('shows each line\'s project and job cost category while Projects is on', async () => {
    renderLedger();
    await expand();

    expect(screen.getByRole('columnheader', { name: 'Project' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Job cost category' })).toBeInTheDocument();
    expect(within(lineRow('Accounts Payable')).getByText('No project')).toBeInTheDocument();
    expect(within(lineRow('Accounts Payable')).getByText('—')).toBeInTheDocument();
    expect(within(lineRow('Materials')).getByText('Kitchen')).toBeInTheDocument();
    expect(within(lineRow('Materials')).getByText('Materials', { selector: '[data-cell="category"]' })).toBeInTheDocument();
  });

  it('shows neither column nor control while Projects is off, and reads no project list', async () => {
    renderLedger(OFF);
    await expand();

    expect(screen.getByText(/Accounts Payable/, { selector: 'span' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Project' })).not.toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Job cost category' })).not.toBeInTheDocument();
    expect(screen.queryByText('No project')).not.toBeInTheDocument();
    expect(screen.queryByText('Kitchen')).not.toBeInTheDocument();
    expect(changeButton('5010 Materials')).not.toBeInTheDocument();
    expect(get.mock.calls.some(([u]) => u === PROJECTS_URL)).toBe(false);
  });

  it('gives a reviewer the values without any control', async () => {
    org.activeRole = 'reviewer';
    renderLedger();
    await expand();

    expect(within(lineRow('Materials')).getByText('Kitchen')).toBeInTheDocument();
    expect(changeButton('5010 Materials')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Change the project/ })).not.toBeInTheDocument();
  });

  it('offers no control on a reversing line of a live entry', async () => {
    rows = [entry({ lines: [LUMBER, line('l3', '4000', 'Sales', { reverses_line_id: 'old-1', line_order: 2 })] })];
    renderLedger();
    await expand();
    expect(changeButton('5010 Materials')).toBeInTheDocument();
    expect(changeButton('4000 Sales')).not.toBeInTheDocument();
  });

  it('offers no control on a corrected (not live) entry', async () => {
    rows = [entry({ display_status: 'corrected', corrected_by: { id: 'e-102', number: 'JE-0102' }, live_entry: { id: 'e-102', number: 'JE-0102' } })];
    renderLedger();
    await expand();
    expect(within(lineRow('Materials')).getByText('Kitchen')).toBeInTheDocument();
    expect(changeButton('5010 Materials')).not.toBeInTheDocument();
  });

  it('offers "Change" only on revenue, expense and 1200–1299 lines (F8)', async () => {
    rows = [
      entry({
        lines: [
          LUMBER,
          line('l3', '4000', 'Sales', { line_order: 1 }),
          line('l5', '1210', 'Work in progress', { line_order: 2 }),
          line('l6', '1010', 'Chequing', { line_order: 3 }),
          line('l7', '2200', 'GST/HST Payable', { line_order: 4 }),
          { ...PAYABLE, line_order: 5 },
        ],
      }),
    ];
    renderLedger();
    await expand();

    expect(changeButton('5010 Materials')).toBeInTheDocument();
    expect(changeButton('4000 Sales')).toBeInTheDocument();
    expect(changeButton('1210 Work in progress')).toBeInTheDocument();
    expect(changeButton('1010 Chequing')).not.toBeInTheDocument();
    expect(changeButton('2200 GST/HST Payable')).not.toBeInTheDocument();
    expect(changeButton('2000 Accounts Payable')).not.toBeInTheDocument();
  });

  it('offers nothing while the account list is not known', async () => {
    get.mockImplementation(async (url) => {
      if (url === ENTRIES_URL) return envelope(rows);
      if (url === ACCOUNTS_URL) return new Promise(() => {});
      return envelope([]);
    });
    renderLedger();
    await userEvent.click(await screen.findByText('JE-0068'));
    expect(within(lineRow('Materials')).getByText('Kitchen')).toBeInTheDocument();
    expect(changeButton('5010 Materials')).not.toBeInTheDocument();
  });
});

describe('accountant ledger lines: changing one line', () => {
  it('sends only the project that changed for that one line, then reads the list again', async () => {
    post.mockResolvedValue(OK);
    renderLedger();
    await expand();
    const before = entryReads();

    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    const project = within(group).getByRole('combobox', { name: 'Project' });
    await within(group).findByRole('option', { name: '2 · Deck' });
    expect(project).toHaveValue(KITCHEN.id);
    expect(within(group).getByRole('combobox', { name: 'Job cost category' })).toHaveValue('materials');
    expect(within(group).getByRole('button', { name: 'Save' })).toBeDisabled();

    await userEvent.selectOptions(project, '2 · Deck');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('1 line changed.');
    expect(status).toHaveFocus();
    expect(assignBodies()).toEqual([{ line_ids: ['l1'], project_id: DECK.id }]);
    await waitFor(() => expect(entryReads()).toBe(before + 1));
    expect(screen.queryByRole('group', { name: 'Project and category of 5010 Materials' })).not.toBeInTheDocument();
  });

  it('sets a category on a line with no project', async () => {
    post.mockResolvedValue(OK);
    rows = [entry({ lines: [line('l4', '5020', 'Labour'), PAYABLE] })];
    renderLedger();
    await expand();

    await userEvent.click(changeButton('5020 Labour')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5020 Labour' });
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Job cost category' }), 'Labour');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    await screen.findByRole('status');
    expect(assignBodies()).toEqual([{ line_ids: ['l4'], job_cost_category: 'labour' }]);
  });

  it('the owner may change too', async () => {
    org.activeRole = 'owner';
    renderLedger();
    await expand();
    expect(changeButton('5010 Materials')).toBeInTheDocument();
  });

  it('a revenue line gets no category select and never sends a cost category (F8)', async () => {
    post.mockResolvedValue(OK);
    rows = [entry({ lines: [line('l3', '4000', 'Sales', { debit: null, credit: '500.00' }), PAYABLE] })];
    renderLedger();
    await expand();

    await userEvent.click(changeButton('4000 Sales')!);
    const group = screen.getByRole('group', { name: 'Project and category of 4000 Sales' });
    expect(within(group).queryByRole('combobox', { name: 'Job cost category' })).not.toBeInTheDocument();
    expect(within(group).getByText("Income lines can't have a job cost category.")).toBeInTheDocument();
    await within(group).findByRole('option', { name: '1 · Kitchen' });
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), '1 · Kitchen');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    await screen.findByRole('status');
    expect(assignBodies()).toEqual([{ line_ids: ['l3'], project_id: KITCHEN.id }]);
  });

  it('shows the server detail once for a refusal and keeps the editor open', async () => {
    post.mockResolvedValue({
      status: 400,
      data: { detail: 'This line cannot be given a project.', error_code: 'not_assignable' },
    });
    renderLedger();
    await expand();

    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    await within(group).findByRole('option', { name: '2 · Deck' });
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), '2 · Deck');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    expect(await screen.findAllByText('This line cannot be given a project.')).toHaveLength(1);
    expect(screen.getByRole('group', { name: 'Project and category of 5010 Materials' })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('a line gone (404) says the ruled words and reads the list again (F7)', async () => {
    post.mockResolvedValue({ status: 404, data: { detail: 'Not found.' } });
    renderLedger();
    await expand();
    const before = entryReads();

    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    await within(group).findByRole('option', { name: '2 · Deck' });
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), '2 · Deck');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    expect(
      await screen.findByText('Something you chose has changed. The list is up to date now. Please choose again.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(entryReads()).toBe(before + 1));
  });

  it('the editor sits outside the lines\' sideways scroller (F5)', async () => {
    renderLedger();
    await expand();
    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    const scroller = lineRow('Materials').closest('[data-lines-scroller]');
    expect(scroller).not.toBeNull();
    expect(scroller!.contains(group)).toBe(false);
  });

  it('at phone width the rows scroll sideways while the open entry stays pinned to the visible width (F5)', async () => {
    renderLedger();
    await expand();
    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    const panel = group.closest('[data-pinned-panel]') as HTMLElement | null;
    expect(panel).not.toBeNull();
    expect(panel!.className).toContain('sticky');
    expect(panel!.className).toContain('max-w-[var(--ledger-visible,100%)]');
    // The rows' own scroller holds the panel; "Adjust" is inside it, reachable by scrolling.
    const rows = panel!.parentElement!.closest('.overflow-x-auto') as HTMLElement | null;
    expect(rows).not.toBeNull();
    expect(rows!.contains(screen.getByRole('button', { name: 'Adjust' }))).toBe(true);
  });

  it('Close shuts the editor without sending anything', async () => {
    renderLedger();
    await expand();
    await userEvent.click(changeButton('5010 Materials')!);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('group', { name: 'Project and category of 5010 Materials' })).not.toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
  });

  it('a re-targeted drawer (Open JE-xxxx) keeps the columns and reads that entry again after a change', async () => {
    post.mockResolvedValue(OK);
    const live = entry({
      id: 'e-102', entry_number: 102, entry_number_display: 'JE-0102',
      lines: [line('l9', '5020', 'Labour', { project_id: DECK.id, project_name: 'Deck', job_cost_category: 'labour' }), PAYABLE],
      live_entry: { id: 'e-102', number: 'JE-0102' },
      chain: [
        { id: 'e-68', number: 'JE-0068', date: '2026-09-30', role: 'original', display_status: 'corrected' },
        { id: 'e-102', number: 'JE-0102', date: '2026-10-02', role: 'correction', display_status: 'posted' },
      ],
    });
    rows = [entry({
      display_status: 'corrected', corrected_by: { id: 'e-102', number: 'JE-0102' },
      live_entry: { id: 'e-102', number: 'JE-0102' }, chain: live.chain,
    })];
    details = { 'e-102': live };
    renderLedger();
    await expand();
    await userEvent.click(screen.getByRole('button', { name: /Open JE-0102/ }));

    await waitFor(() => expect(screen.queryByText('Deck')).toBeInTheDocument());
    expect(within(lineRow('Labour')).getByText('Labour', { selector: '[data-cell="category"]' })).toBeInTheDocument();
    await userEvent.click(changeButton('5020 Labour')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5020 Labour' });
    await within(group).findByRole('option', { name: '1 · Kitchen' });
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), '1 · Kitchen');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    await screen.findByRole('status');
    expect(assignBodies()).toEqual([{ line_ids: ['l9'], project_id: KITCHEN.id }]);
    await waitFor(() => expect(get.mock.calls.filter(([u]) => u === `${ENTRIES_URL}e-102/`)).toHaveLength(2));
  });
});

describe('the shared drawer without the page\'s project wiring (the staff ledgers)', () => {
  it('shows none of it, even while Projects is on', () => {
    render(
      <MemoryRouter>
        <ProjectSettingsContext.Provider
          value={{ settings: ON, projectsOn: true, isLoading: false, error: null, refetch: vi.fn(), save: vi.fn() } as ProjectSettingsValue}
        >
          <EntryDrawer row={toLedgerRow(entry())} adjustOpen={false} onToggleAdjust={vi.fn()} onPosted={vi.fn()} readOnly lane="staff" />
        </ProjectSettingsContext.Provider>
      </MemoryRouter>,
    );
    expect(screen.getByText(/Accounts Payable/, { selector: 'span' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Project' })).not.toBeInTheDocument();
    expect(screen.queryByText('Kitchen')).not.toBeInTheDocument();
    expect(screen.queryByText('No project')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Change the project/ })).not.toBeInTheDocument();
    expect(get.mock.calls.some(([u]) => u === PROJECTS_URL || u === ACCOUNTS_URL)).toBe(false);
  });
});

describe('accountant ledger lines: the message stays while the list is read again (F11)', () => {
  it('keeps the drawer and the focused message on screen during and after the re-read', async () => {
    post.mockResolvedValue(OK);
    renderLedger();
    await expand();
    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    await within(group).findByRole('option', { name: '2 · Deck' });

    // Hold the list's next read open.
    let release: () => void = () => {};
    const base = get.getMockImplementation()!;
    get.mockImplementation((url, config) =>
      url === ENTRIES_URL ? new Promise<void>((r) => { release = r; }).then(() => base(url, config)) : base(url, config));

    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), '2 · Deck');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(screen.queryByRole('status')).toBeInTheDocument());
    const status = screen.getByRole('status');
    await waitFor(() => expect(get.mock.calls.filter(([u]) => u === ENTRIES_URL).length).toBeGreaterThan(1));
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveFocus();
    expect(lineRow('Materials')).toBeInTheDocument();

    release();
    await waitFor(() => expect(lineRow('Materials')).toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent('1 line changed.');
  });
});

// ── J1c-3a review follow-ups (AM-446 ruling 3) ───────────────────────────────
describe('accountant ledger: F-R6, a failed re-read after a change', () => {
  it('keeps the list, the open entry and the message, and says the refresh did not work, with "Try again"', async () => {
    post.mockResolvedValue(OK);
    renderLedger();
    await expand();
    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    await within(group).findByRole('option', { name: '2 · Deck' });

    const base = get.getMockImplementation()!;
    get.mockImplementation(async (url, config) =>
      url === ENTRIES_URL ? { status: 500, data: { detail: 'Server error.' } } : base(url, config));
    const before = entryReads();
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), '2 · Deck');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Could not refresh the list.')).toBeInTheDocument();
    expect(entryReads()).toBe(before + 1);
    expect(screen.getByRole('status')).toHaveTextContent('1 line changed.');
    expect(lineRow('Materials')).toBeInTheDocument();
    expect(screen.getAllByText('JE-0068').length).toBeGreaterThan(0);
    expect(screen.queryByText('Failed to load the ledger.')).not.toBeInTheDocument();
    expect(screen.queryByText('Server error.')).not.toBeInTheDocument();

    // Try again: read once more, still without the loading state; on success the line goes.
    get.mockImplementation(base);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(entryReads()).toBe(before + 2));
    await waitFor(() => expect(screen.queryByText('Could not refresh the list.')).not.toBeInTheDocument());
    expect(screen.getAllByText('JE-0068').length).toBeGreaterThan(0);
  });

  it('an ordinary read that fails still says "Failed to load the ledger." (unchanged)', async () => {
    get.mockImplementation(async (url) =>
      url === ENTRIES_URL ? { status: 500, data: {} } : envelope(url === ACCOUNTS_URL ? ACCOUNTS : []));
    renderLedger();
    expect(await screen.findByText('Failed to load the ledger.')).toBeInTheDocument();
    expect(screen.queryByText('Could not refresh the list.')).not.toBeInTheDocument();
  });
});

describe('accountant ledger: F-R7 (K9), the quiet flag is used once', () => {
  it('after a change, a filter change shows the loading state and not the old list', async () => {
    post.mockResolvedValue(OK);
    renderLedger();
    await expand();
    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    await within(group).findByRole('option', { name: '2 · Deck' });
    const before = entryReads();
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), '2 · Deck');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(entryReads()).toBe(before + 1));
    await waitFor(() => expect(screen.getAllByText('JE-0068').length).toBeGreaterThan(0));

    // Hold the next read: a filter change.
    const base = get.getMockImplementation()!;
    let release: () => void = () => {};
    get.mockImplementation((url, config) =>
      url === ENTRIES_URL ? new Promise<void>((r) => { release = r; }).then(() => base(url, config)) : base(url, config));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Filter by status' }), 'All');
    await waitFor(() => expect(entryReads()).toBe(before + 2));
    expect(screen.queryAllByText('JE-0068')).toHaveLength(0);
    expect(document.querySelectorAll('.animate-pulse').length).toBeGreaterThan(0);
    release();
    await waitFor(() => expect(screen.getAllByText('JE-0068').length).toBeGreaterThan(0));
  });
});

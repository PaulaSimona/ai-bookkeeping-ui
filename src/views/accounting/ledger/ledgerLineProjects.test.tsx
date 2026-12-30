// The ledger entry's lines with their project and job cost category (J1c-2,
// D-J1C-4, R-J1C-7, R-J1C-4). While Projects is on each line shows both; the
// owner and the accountant change them for one line of a live posted entry
// with the same picker as "Lines with no project", sending only what changed.
// A reviewer sees them without controls. While Projects is off nothing of it
// shows. Fixtures: JournalLineSerializer (ledger_serializers.py:13-43),
// ProjectSerializer, the assignment answer (project_assignment_service.py:132-136).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import {
  ProjectSettingsContext,
  type ProjectSettings,
  type ProjectSettingsValue,
} from '@/hooks/useProjectSettings';
import { LedgerRegister } from './index';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const org = vi.hoisted(() => ({ activeOrgId: 'org-1', activeRole: 'owner' as string | null }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => org,
  useOptionalOrgContext: () => org,
}));

type Config = { params?: Record<string, unknown> };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const ENTRIES_URL = '/api/accounting/entries/';
const PROJECTS_URL = '/api/accounting/projects/';
const ASSIGN_URL = '/api/accounting/projects/assign/';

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
const line = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  account_id: `acc-${id}`,
  account_code: '5010',
  account_name: 'Materials',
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
const LUMBER = line('l1', { project_id: KITCHEN.id, project_name: 'Kitchen', job_cost_category: 'materials' });
const PAYABLE = line('l2', { account_code: '2000', account_name: 'Accounts Payable', debit: null, credit: '120.00', line_order: 1 });

const entry = (over: Record<string, unknown> = {}) => ({
  id: 'e-68', entry_number: 68, entry_number_display: 'JE-0068', entry_date: '2026-09-30',
  description: 'Lumber', source: 'ai', status: 'posted', needs_review: false,
  posted_at: '2026-09-30T12:00:00Z', counterparty: { id: 'cp-1', name: 'Birch Inc' },
  total_debits: '120.00', total_credits: '120.00', is_balanced: true,
  lines: [LUMBER, PAYABLE],
  created_at: '2026-09-30T12:00:00Z', updated_at: '2026-09-30T12:00:00Z',
  display_status: 'posted', corrected_by: null,
  live_entry: { id: 'e-68', number: 'JE-0068' }, chain_root: { id: 'e-68', number: 'JE-0068' },
  chain: [{ id: 'e-68', number: 'JE-0068', date: '2026-09-30', role: 'original', display_status: 'posted' }],
  chain_truncated: false,
  ...over,
});

// J1c-3a F8: "Change" depends on the line's account type, read from the
// org's account list (AccountSerializer: id, org_id, code, name, type, is_active).
const ACCOUNTS_URL = '/api/accounting/accounts/';
const account = (id: string, code: string, name: string, type: string) => ({
  id, org_id: 'org-1', code, name, type, is_active: true,
});
const ACCOUNTS = [
  account('acc-l1', '5010', 'Materials', 'expense'),
  account('acc-l2', '2000', 'Accounts Payable', 'liability'),
  account('acc-l3', '4000', 'Sales', 'revenue'),
  account('acc-l4', '5020', 'Labour', 'expense'),
  account('acc-l5', '1210', 'Work in progress', 'asset'),
  account('acc-l6', '1010', 'Chequing', 'asset'),
  account('acc-l7', '2200', 'GST/HST Payable', 'liability'),
];

let rows: unknown[] = [];
let accounts: unknown = null;
const envelope = (results: unknown[]) => ({ status: 200, data: { count: results.length, next: null, previous: null, results } });
beforeEach(() => {
  org.activeRole = 'owner';
  get.mockReset();
  post.mockReset();
  rows = [entry()];
  accounts = envelope(ACCOUNTS);
  get.mockImplementation(async (url) => {
    if (url === ENTRIES_URL) return envelope(rows);
    if (url === PROJECTS_URL) return envelope([KITCHEN, DECK]);
    if (url === ACCOUNTS_URL) return accounts;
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
        <LedgerRegister />
      </ProjectSettingsContext.Provider>
    </MemoryRouter>,
  );

const expand = async () => userEvent.click(await screen.findByText('JE-0068'));
const lineRow = (name: string) => screen.getByText(name).closest('tr') as HTMLElement;
const changeButton = (name: string) => screen.queryByRole('button', { name: `Change the project of ${name}` });
const assignBodies = () => post.mock.calls.filter(([u]) => u === ASSIGN_URL).map(([, b]) => b);

describe('ledger lines: what they show', () => {
  it('shows each line\'s project and job cost category while Projects is on', async () => {
    renderLedger();
    await expand();

    expect(screen.getByRole('columnheader', { name: 'Project' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Job cost category' })).toBeInTheDocument();
    expect(within(lineRow('Accounts Payable')).getByText('No project')).toBeInTheDocument();
    expect(within(lineRow('Accounts Payable')).getByText('—')).toBeInTheDocument();
    const lumber = screen.getAllByText('Materials').map((n) => n.closest('tr')!).find((tr) => tr.textContent?.includes('Kitchen'))!;
    expect(within(lumber).getByText('Kitchen')).toBeInTheDocument();
  });

  it('shows neither column nor control while Projects is off, and reads no project list', async () => {
    renderLedger(OFF);
    await expand();

    expect(screen.getByText('Accounts Payable')).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'Project' })).not.toBeInTheDocument();
    expect(screen.queryByText('No project')).not.toBeInTheDocument();
    expect(changeButton('2000 Accounts Payable')).not.toBeInTheDocument();
    expect(get.mock.calls.some(([u]) => u === PROJECTS_URL)).toBe(false);
  });

  it('gives a reviewer the values without any control', async () => {
    org.activeRole = 'reviewer';
    renderLedger();
    await expand();

    expect(screen.getByText('Kitchen')).toBeInTheDocument();
    expect(changeButton('5010 Materials')).not.toBeInTheDocument();
    expect(changeButton('2000 Accounts Payable')).not.toBeInTheDocument();
  });

  it('offers no control on a reversing line of a live entry', async () => {
    rows = [
      entry({
        lines: [LUMBER, line('l3', { account_code: '4000', account_name: 'Sales', reverses_line_id: 'old-1', line_order: 2 })],
      }),
    ];
    renderLedger();
    await expand();
    expect(changeButton('5010 Materials')).toBeInTheDocument();
    expect(changeButton('4000 Sales')).not.toBeInTheDocument();
  });

  it('offers no control on a corrected (not live) entry', async () => {
    rows = [entry({ display_status: 'corrected', corrected_by: { id: 'e-102', number: 'JE-0102' }, live_entry: { id: 'e-102', number: 'JE-0102' } })];
    renderLedger();
    await expand();
    expect(screen.getByText('Kitchen')).toBeInTheDocument();
    expect(changeButton('5010 Materials')).not.toBeInTheDocument();
  });
});

describe('ledger lines: changing one line', () => {
  it('as the owner, sends only the project that changed for that one line, then reads the entry again', async () => {
    post.mockResolvedValue({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 0 } });
    renderLedger();
    await expand();

    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    const project = within(group).getByRole('combobox', { name: 'Project' });
    await within(group).findByRole('option', { name: '2 · Deck' });
    expect(project).toHaveValue(KITCHEN.id);
    expect(within(group).getByRole('combobox', { name: 'Job cost category' })).toHaveValue('materials');
    expect(within(group).getByRole('button', { name: 'Save' })).toBeDisabled();

    await userEvent.selectOptions(project, '2 · Deck');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    expect(await screen.findByRole('status')).toHaveTextContent('1 line changed.');
    expect(assignBodies()).toEqual([{ line_ids: ['l1'], project_id: DECK.id }]);
    await waitFor(() => expect(get.mock.calls.filter(([u]) => u === ENTRIES_URL)).toHaveLength(2));
  });

  it('as the accountant, sets a category on a line with no project', async () => {
    org.activeRole = 'accountant';
    post.mockResolvedValue({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 0 } });
    rows = [entry({ lines: [line('l4', { account_code: '5020', account_name: 'Labour' }), PAYABLE] })];
    renderLedger();
    await expand();

    await userEvent.click(changeButton('5020 Labour')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5020 Labour' });
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Job cost category' }), 'Labour');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    await screen.findByRole('status');
    expect(assignBodies()).toEqual([{ line_ids: ['l4'], job_cost_category: 'labour' }]);
  });

  it('"Not a job cost" on a line with a project clears the project and sets the mark', async () => {
    post.mockResolvedValue({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 0 } });
    renderLedger();
    await expand();

    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), 'Not a job cost');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    await screen.findByRole('status');
    expect(assignBodies()).toEqual([{ line_ids: ['l1'], project_id: null, job_cost_category: 'not_job_cost' }]);
  });

  it('"No project" clears the project only', async () => {
    post.mockResolvedValue({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 0 } });
    renderLedger();
    await expand();

    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), 'No project');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    await screen.findByRole('status');
    expect(assignBodies()).toEqual([{ line_ids: ['l1'], project_id: null }]);
  });

  it('asks for a reason when the server answers reason_required, and shows the detail once', async () => {
    post
      .mockResolvedValueOnce({
        status: 400,
        data: { detail: 'A reason is required to change a line in a closed period.', error_code: 'reason_required' },
      })
      .mockResolvedValueOnce({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 1 } });
    renderLedger();
    await expand();

    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    await within(group).findByRole('option', { name: '2 · Deck' });
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), '2 · Deck');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    expect(await within(group).findByRole('alert')).toHaveTextContent(
      'A reason is required to change a line in a closed period.',
    );
    await userEvent.type(within(group).getByRole('textbox', { name: 'Reason' }), 'Late invoice');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    await screen.findByRole('status');
    expect(assignBodies()).toEqual([
      { line_ids: ['l1'], project_id: DECK.id },
      { line_ids: ['l1'], project_id: DECK.id, reason: 'Late invoice' },
    ]);
  });

  it('shows the server detail once for a refusal (not_assignable)', async () => {
    post.mockResolvedValue({
      status: 400,
      data: {
        detail: 'Only lines of posted entries that have not been reversed or corrected can be changed.',
        error_code: 'not_assignable',
      },
    });
    renderLedger();
    await expand();
    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    await within(group).findByRole('option', { name: '2 · Deck' });
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), '2 · Deck');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    expect(await within(group).findByRole('alert')).toHaveTextContent(
      'Only lines of posted entries that have not been reversed or corrected can be changed.',
    );
    expect(screen.getAllByText(/Only lines of posted entries/)).toHaveLength(1);
  });

  it('sends once on a double click', async () => {
    let answer: (value: unknown) => void = () => {};
    post.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    renderLedger();
    await expand();
    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    await within(group).findByRole('option', { name: '2 · Deck' });
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), '2 · Deck');
    const save = within(group).getByRole('button', { name: 'Save' });
    fireEvent.click(save);
    fireEvent.click(save);
    answer({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 0 } });

    await screen.findByRole('status');
    expect(assignBodies()).toHaveLength(1);
  });
});

// ── J1c-3a commit 1 (AM-431 ruling 2) ────────────────────────────────────────
const SALES = line('l3', { account_code: '4000', account_name: 'Sales', debit: null, credit: '500.00', line_order: 2 });
const WIP = line('l5', { account_code: '1210', account_name: 'Work in progress', line_order: 3 });
const BANK = line('l6', { account_code: '1010', account_name: 'Chequing', debit: null, credit: '120.00', line_order: 4 });
const TAX = line('l7', { account_code: '2200', account_name: 'GST/HST Payable', line_order: 5 });

describe('ledger lines: J1c-3a F8, where "Change" is offered', () => {
  it('offers "Change" on revenue, expense and 1200 to 1299 lines only', async () => {
    rows = [entry({ lines: [LUMBER, PAYABLE, SALES, WIP, BANK, TAX] })];
    renderLedger();
    await expand();
    await waitFor(() => expect(changeButton('5010 Materials')).toBeInTheDocument());

    expect(changeButton('4000 Sales')).toBeInTheDocument();
    expect(changeButton('1210 Work in progress')).toBeInTheDocument();
    expect(changeButton('2000 Accounts Payable')).not.toBeInTheDocument();
    expect(changeButton('1010 Chequing')).not.toBeInTheDocument();
    expect(changeButton('2200 GST/HST Payable')).not.toBeInTheDocument();
    // The values still show on every line.
    expect(within(lineRow('GST/HST Payable')).getByText('No project')).toBeInTheDocument();
  });

  it('offers no "Change" while the account list is not known', async () => {
    accounts = { status: 500, data: { detail: 'Server error.' } };
    renderLedger();
    await expand();
    expect(screen.getByText('Kitchen')).toBeInTheDocument();
    await waitFor(() => expect(get.mock.calls.some(([u]) => u === ACCOUNTS_URL)).toBe(true));
    expect(changeButton('5010 Materials')).not.toBeInTheDocument();
  });

  it('offers no cost category on an income line, says why, and still offers "Not a job cost"', async () => {
    rows = [entry({ lines: [LUMBER, SALES] })];
    renderLedger();
    await expand();
    await waitFor(() => expect(changeButton('4000 Sales')).toBeInTheDocument());
    await userEvent.click(changeButton('4000 Sales')!);
    const group = screen.getByRole('group', { name: 'Project and category of 4000 Sales' });

    expect(within(group).queryByRole('combobox', { name: 'Job cost category' })).not.toBeInTheDocument();
    expect(within(group).getByText("Income lines can't have a job cost category.")).toBeInTheDocument();
    expect(within(group).getByRole('option', { name: 'Not a job cost' })).toBeInTheDocument();
  });

  it('offers the six cost categories on a 1200 to 1299 line', async () => {
    rows = [entry({ lines: [WIP, PAYABLE] })];
    renderLedger();
    await expand();
    await waitFor(() => expect(changeButton('1210 Work in progress')).toBeInTheDocument());
    await userEvent.click(changeButton('1210 Work in progress')!);
    const group = screen.getByRole('group', { name: 'Project and category of 1210 Work in progress' });
    expect(within(within(group).getByRole('combobox', { name: 'Job cost category' })).getAllByRole('option')).toHaveLength(7);
  });
});

describe('ledger lines: J1c-3a F5, F7 and F11', () => {
  it('F5: the line editor sits in a panel pinned to the visible width, not in the sideways scroll', async () => {
    renderLedger();
    await expand();
    await waitFor(() => expect(changeButton('5010 Materials')).toBeInTheDocument());
    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    const panel = group.closest('[data-pinned-panel]') as HTMLElement;
    expect(panel).not.toBeNull();
    expect(panel).toHaveClass('sticky', 'left-0', 'max-w-[var(--ledger-visible,100%)]');
    // The lines' own table scrolls inside the panel; the editor is outside it.
    const linesScroller = lineRow('Accounts Payable').closest('.overflow-x-auto') as HTMLElement;
    expect(panel).toContainElement(linesScroller);
    expect(linesScroller).not.toContainElement(group);
  });

  it('F7: the uniform 404 on one line is told in the ruled words, and the entry is read again', async () => {
    post.mockResolvedValue({ status: 404, data: { detail: 'Not found.' } });
    renderLedger();
    await expand();
    await waitFor(() => expect(changeButton('5010 Materials')).toBeInTheDocument());
    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    await within(group).findByRole('option', { name: '2 · Deck' });
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), '2 · Deck');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    expect(await within(group).findByRole('alert')).toHaveTextContent(
      'Something you chose has changed. The list is up to date now. Please choose again.',
    );
    await waitFor(() => expect(get.mock.calls.filter(([u]) => u === ENTRIES_URL)).toHaveLength(2));
  });

  it('F11: moves focus to the message after a success', async () => {
    post.mockResolvedValue({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 0 } });
    renderLedger();
    await expand();
    await waitFor(() => expect(changeButton('5010 Materials')).toBeInTheDocument());
    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    await within(group).findByRole('option', { name: '2 · Deck' });
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), '2 · Deck');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    const status = await screen.findByRole('status');
    await waitFor(() => expect(status).toHaveFocus());
  });
});

// J1c-3a (F11, found in this build): the list was read again with the loading
// state, which took the panel — and the message after the change — off the
// screen for the length of the read. It is now read again in place.
describe('ledger lines: the message stays while the list is read again (F11)', () => {
  it('keeps the panel and the focused message on screen during and after the re-read', async () => {
    post.mockResolvedValue({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 0 } });
    renderLedger();
    await expand();
    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    await within(group).findByRole('option', { name: '2 · Deck' });

    let release: () => void = () => {};
    const base = get.getMockImplementation()!;
    get.mockImplementation((url, config) =>
      url === ENTRIES_URL ? new Promise<void>((r) => { release = r; }).then(() => base(url, config)) : base(url, config));

    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), '2 · Deck');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    const status = await screen.findByRole('status');
    await waitFor(() => expect(get.mock.calls.filter(([u]) => u === ENTRIES_URL).length).toBeGreaterThan(1));
    expect(screen.getByRole('status')).toBe(status);
    await waitFor(() => expect(status).toHaveFocus());
    expect(screen.getByText('Accounts Payable')).toBeInTheDocument();

    release();
    await waitFor(() => expect(get.mock.calls.filter(([u]) => u === ENTRIES_URL)).toHaveLength(2));
    await waitFor(() => expect(screen.getByText('Accounts Payable')).toBeInTheDocument());
    expect(screen.getByRole('status')).toHaveTextContent('1 line changed.');
  });
});

// ── J1c-3a review follow-ups (AM-446 ruling 3) ───────────────────────────────
describe('ledger lines: F-R6, a failed re-read after a change', () => {
  it('keeps the list, the open entry and the message, and says the refresh did not work, with "Try again"', async () => {
    post.mockResolvedValue({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 0 } });
    renderLedger();
    await expand();
    await userEvent.click(changeButton('5010 Materials')!);
    const group = screen.getByRole('group', { name: 'Project and category of 5010 Materials' });
    await within(group).findByRole('option', { name: '2 · Deck' });

    const base = get.getMockImplementation()!;
    get.mockImplementation(async (url, config) =>
      url === ENTRIES_URL ? { status: 500, data: { detail: 'Server error.' } } : base(url, config));
    await userEvent.selectOptions(within(group).getByRole('combobox', { name: 'Project' }), '2 · Deck');
    await userEvent.click(within(group).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Could not refresh the list.')).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('1 line changed.');
    expect(screen.getAllByText('JE-0068').length).toBeGreaterThan(0);
    expect(screen.queryByText('Server error.')).not.toBeInTheDocument();

    get.mockImplementation(base);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.queryByText('Could not refresh the list.')).not.toBeInTheDocument());
    expect(get.mock.calls.filter(([u]) => u === ENTRIES_URL)).toHaveLength(3);
  });
});

// A project's own page (J1c-3a commit 2, R-J1C-6, R-J1C-4, R-J1C-2):
// /accounting/projects/<id> — the project's details, "Edit" as on the Projects
// page, then its report: from and to (default: the tracking date to today),
// revenue, direct cost by category with its total, gross margin; "Held for
// this job (not yet cost)" as its own block, as at its date; "Changed after
// the period was closed" when the count is above zero; every disclosure the
// server sends, word for word. Money is the server's string; a minus stays a
// minus; nothing is added up and no percentage is made up.
// Fixtures: src/test/projectReportFixtures.ts (copied from the serializers).
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import {
  ProjectSettingsContext,
  type ProjectSettings,
  type ProjectSettingsValue,
} from '@/hooks/useProjectSettings';
import {
  historyRow,
  KITCHEN_ID,
  kitchenProject,
  report,
  REPORT_DISCLOSURES,
  ZERO_REPORT,
} from '@/test/projectReportFixtures';
import { ProjectReportPage } from './ProjectReportPage';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));

const org = vi.hoisted(() => ({ activeOrgId: 'org-1', activeRole: 'owner' as string | null }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => org,
  useOptionalOrgContext: () => org,
}));

type Config = { params?: Record<string, unknown> };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;
const patch = api.patch as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const REPORT_URL = `/api/accounting/projects/${KITCHEN_ID}/report/`;
const ON: ProjectSettings = { projects_enabled: true, projects_tracking_from: '2026-01-01', projects_on: true };
const OFF: ProjectSettings = { projects_enabled: false, projects_tracking_from: '2026-01-01', projects_on: false };

let answer: () => unknown = () => ({ status: 200, data: report() });
beforeEach(() => {
  org.activeOrgId = 'org-1';
  org.activeRole = 'owner';
  get.mockReset();
  patch.mockReset();
  answer = () => ({ status: 200, data: report() });
  get.mockImplementation(async (url) => (url === REPORT_URL ? answer() : { status: 404, data: {} }));
});

const Location = () => <output data-testid="location">{useLocation().pathname}</output>;

const ui = (settings: ProjectSettings | null = ON) => (
  <MemoryRouter initialEntries={[`/accounting/projects/${KITCHEN_ID}`]}>
    <ProjectSettingsContext.Provider
      value={{
        settings,
        projectsOn: settings?.projects_on === true,
        isLoading: false,
        error: null,
        refetch: vi.fn(),
        save: vi.fn(),
      } as ProjectSettingsValue}
    >
      <Routes>
        <Route path="/accounting/projects/:projectId" element={<ProjectReportPage />} />
        <Route path="/accounting/projects" element={<p>projects list</p>} />
      </Routes>
      <Location />
    </ProjectSettingsContext.Provider>
  </MemoryRouter>
);

const reportCalls = () => get.mock.calls.filter(([u]) => u === REPORT_URL);
const figure = (label: string) => {
  const row = screen.getByText(label, { selector: 'th, dt, td' }).closest('tr, div') as HTMLElement;
  return row;
};

describe('a project\'s page: the project and its report', () => {
  it('shows the project\'s details and reads its report from the tracking date to today', async () => {
    render(ui());
    expect(await screen.findByRole('heading', { level: 1, name: '1 · Kitchen' })).toBeInTheDocument();
    const details = screen.getByRole('group', { name: 'Project details' });
    expect(within(details).getByText('PO-778')).toBeInTheDocument();
    expect(within(details).getByText('Birch Homes')).toBeInTheDocument();
    expect(within(details).getByText('Renovation')).toBeInTheDocument();
    expect(within(details).getByText('Active')).toBeInTheDocument();
    expect(within(details).getByText('Mar 1, 2026')).toBeInTheDocument();
    expect(within(details).getByText('Dec 31, 2026')).toBeInTheDocument();

    // From the tracking date; "to" is left to the server (today, the business's date).
    expect(reportCalls()).toEqual([[REPORT_URL, { params: { from: '2026-01-01' } }]]);
    expect(screen.getByLabelText('From')).toHaveValue('2026-01-01');
    expect(screen.getByLabelText('To')).toHaveValue('2026-12-26');
  });

  it('shows revenue, direct cost by category with the server\'s total, and gross margin, as the server\'s strings', async () => {
    render(ui());
    const table = await screen.findByRole('table', { name: 'Revenue and direct cost' });
    expect(within(figure('Revenue')).getByText('$12,500.00')).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: 'Materials $4,200.50' })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: 'Labour $3,100.00' })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: 'No category $80.25' })).toBeInTheDocument();
    // The server's total (7,380.75), shown as sent.
    expect(within(table).getByRole('row', { name: 'Total direct cost $7,380.75' })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: 'Gross margin $5,119.25' })).toBeInTheDocument();
  });

  it('never adds up in the browser: a total that is not the sum of its rows is shown as sent', async () => {
    answer = () => ({
      status: 200,
      data: report({ direct_cost: { rows: [{ category: 'materials', label: 'Materials', amount: '100.00' }], total: '999.99' } }),
    });
    render(ui());
    const table = await screen.findByRole('table', { name: 'Revenue and direct cost' });
    expect(within(table).getByRole('row', { name: 'Total direct cost $999.99' })).toBeInTheDocument();
  });

  it('shows a minus as a minus, and no percentage', async () => {
    answer = () => ({
      status: 200,
      data: report({
        gross_margin: '-1234.50',
        held: {
          heading: 'Held for this job (not yet cost)',
          rows: [{ account_code: '1210', account_name: 'Work in progress', account_type: 'asset', net: '-80.00', flagged: true }],
        },
      }),
    });
    render(ui());
    const table = await screen.findByRole('table', { name: 'Revenue and direct cost' });
    expect(within(table).getByRole('row', { name: 'Gross margin -$1,234.50' })).toBeInTheDocument();
    expect(screen.getByText('-$80.00')).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/%/);
  });

  it('shows "Held for this job (not yet cost)" as its own block, as at its date, with the unusual balance marked', async () => {
    render(ui());
    const held = await screen.findByRole('region', { name: 'Held for this job (not yet cost)' });
    expect(within(held).getByText('As at Dec 26, 2026')).toBeInTheDocument();
    expect(within(held).getByText('1210 Work in progress')).toBeInTheDocument();
    expect(within(held).getByText('$1,500.00')).toBeInTheDocument();
    const deposits = within(held).getByText('2400 Customer deposits').closest('tr') as HTMLElement;
    expect(within(deposits).getByText('Check: this balance is on the unusual side.')).toBeInTheDocument();
    const wip = within(held).getByText('1210 Work in progress').closest('tr') as HTMLElement;
    expect(within(wip).queryByText(/unusual side/)).not.toBeInTheDocument();
    // Held amounts are not in the margin block.
    expect(within(screen.getByRole('table', { name: 'Revenue and direct cost' })).queryByText('$1,500.00')).not.toBeInTheDocument();
  });

  it('shows every disclosure the server sends, word for word, in order', async () => {
    render(ui());
    const about = await screen.findByRole('region', { name: 'About these figures' });
    expect(within(about).getAllByRole('listitem').map((li) => li.textContent)).toEqual(REPORT_DISCLOSURES);
  });

  it('shows zero as $0.00 and says when there is no direct cost and nothing held', async () => {
    answer = () => ({ status: 200, data: ZERO_REPORT() });
    render(ui());
    const table = await screen.findByRole('table', { name: 'Revenue and direct cost' });
    expect(within(figure('Revenue')).getByText('$0.00')).toBeInTheDocument();
    expect(within(table).getByText('No direct cost between these dates.')).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: 'Total direct cost $0.00' })).toBeInTheDocument();
    expect(within(table).getByRole('row', { name: 'Gross margin $0.00' })).toBeInTheDocument();
    const held = screen.getByRole('region', { name: 'Held for this job (not yet cost)' });
    expect(within(held).getByText('Nothing is held for this job on this date.')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Changed after the period was closed' })).not.toBeInTheDocument();
  });
});

describe('a project\'s page: changed after the period was closed', () => {
  it('shows the block only when the count is above zero, with the listed changes', async () => {
    answer = () => ({
      status: 200,
      data: report({
        reassigned_after_close: {
          count: 3,
          rows: [
            historyRow(1),
            historyRow(2, { project_before_id: KITCHEN_ID, project_after_id: null, category_before: 'labour', category_after: null, reason: 'Wrong job' }),
          ],
        },
      }),
    });
    render(ui());
    const block = await screen.findByRole('region', { name: 'Changed after the period was closed' });
    expect(within(block).getByText('3 changes to a line\'s project or category were made after its period was closed.')).toBeInTheDocument();
    expect(within(block).getByText('The first 2 are listed.')).toBeInTheDocument();
    const first = within(block).getByText('JE-0041').closest('tr') as HTMLElement;
    expect(within(first).getByText('Moved into this project')).toBeInTheDocument();
    expect(within(first).getByText('— → Materials')).toBeInTheDocument();
    expect(within(first).getByText('Late supplier bill')).toBeInTheDocument();
    const second = within(block).getByText('JE-0042').closest('tr') as HTMLElement;
    expect(within(second).getByText('Moved out of this project')).toBeInTheDocument();
    expect(within(second).getByText('Labour → —')).toBeInTheDocument();
  });

  it('says one change in the singular, and lists all when all are listed', async () => {
    answer = () => ({ status: 200, data: report({ reassigned_after_close: { count: 1, rows: [historyRow(1, { project_before_id: KITCHEN_ID })] } }) });
    render(ui());
    const block = await screen.findByRole('region', { name: 'Changed after the period was closed' });
    expect(within(block).getByText('1 change to a line\'s project or category was made after its period was closed.')).toBeInTheDocument();
    expect(within(block).queryByText(/are listed/)).not.toBeInTheDocument();
    expect(within(block).getByText('Not moved')).toBeInTheDocument();
  });
});

describe('a project\'s page: the dates', () => {
  it('reads again with the dates chosen, and sends no empty date', async () => {
    render(ui());
    await screen.findByRole('table', { name: 'Revenue and direct cost' });

    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-06-30' } });
    await waitFor(() => expect(reportCalls().at(-1)).toEqual([REPORT_URL, { params: { from: '2026-01-01', to: '2026-06-30' } }]));
    // The server answers with the window it used: no start.
    answer = () => ({ status: 200, data: report({ window: { from: null, to: '2026-06-30' } }) });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '' } });
    await waitFor(() => expect(reportCalls().at(-1)).toEqual([REPORT_URL, { params: { to: '2026-06-30' } }]));
    expect(await screen.findByText(/^From the start to/)).toBeInTheDocument();
  });

  // Restated by AM-446 (3), F-R1: the refusal of the dates is said in the
  // owner's words (was the server's "Send from and to as dates …").
  it('shows the refusal of the dates once, in the owner\'s words', async () => {
    render(ui());
    await screen.findByRole('table', { name: 'Revenue and direct cost' });
    answer = () => ({
      status: 400,
      data: { detail: 'Send from and to as dates (YYYY-MM-DD), with from on or before to.', error_code: 'invalid_window' },
    });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2027-01-01' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('The From date must be on or before the To date.');
    expect(screen.getAllByText('The From date must be on or before the To date.')).toHaveLength(1);
    // The dates stay as chosen, so they can be put right.
    expect(screen.getByLabelText('From')).toHaveValue('2027-01-01');
  });
});

describe('a project\'s page: loading, failure, not found, off', () => {
  it('says it is loading while the report is read', async () => {
    answer = () => new Promise(() => {});
    render(ui());
    expect(await screen.findByText('Loading the report…')).toBeInTheDocument();
  });

  it('says the project was not found on the uniform 404, with the way back', async () => {
    answer = () => ({ status: 404, data: { detail: 'Not found.' } });
    render(ui());
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Project not found' })).toBeInTheDocument());
    expect(screen.getByText('This project is not in this business, or it no longer exists.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Projects' })).toHaveAttribute('href', '/accounting/projects');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('shows the server\'s message when the read fails, and reads again on "Try again"', async () => {
    answer = () => ({ status: 500, data: { detail: 'Server error.' } });
    render(ui());
    expect(await screen.findByRole('alert')).toHaveTextContent('Server error.');
    answer = () => ({ status: 200, data: report() });
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('table', { name: 'Revenue and direct cost' })).toBeInTheDocument();
    expect(reportCalls()).toHaveLength(2);
  });

  it('while Projects is off says so with the link, and reads nothing', async () => {
    render(ui(OFF));
    expect(await screen.findByRole('heading', { name: 'Projects is turned off' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings → Projects' })).toHaveAttribute('href', '/settings?tab=projects');
    expect(get).not.toHaveBeenCalled();
    expect(screen.queryByText('Kitchen')).not.toBeInTheDocument();
  });

  it('while the switch is not known reads nothing', () => {
    render(ui(null));
    expect(screen.getByText('Projects is not available.')).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });
});

describe('a project\'s page: who may edit', () => {
  it('gives a reviewer the report with no "Edit"', async () => {
    org.activeRole = 'reviewer';
    render(ui());
    await screen.findByRole('table', { name: 'Revenue and direct cost' });
    expect(screen.queryByRole('button', { name: 'Edit Kitchen' })).not.toBeInTheDocument();
  });

  it('offers no "Edit" on an archived project', async () => {
    answer = () => ({ status: 200, data: report({ project: kitchenProject({ status: 'archived' }) }) });
    render(ui());
    await screen.findByRole('table', { name: 'Revenue and direct cost' });
    expect(screen.queryByRole('button', { name: 'Edit Kitchen' })).not.toBeInTheDocument();
  });

  it('lets the accountant edit as on the Projects page, then reads the report again', async () => {
    org.activeRole = 'accountant';
    patch.mockResolvedValue({ status: 200, data: kitchenProject({ name: 'Kitchen and bath' }) });
    render(ui());
    await screen.findByRole('table', { name: 'Revenue and direct cost' });
    await userEvent.click(screen.getByRole('button', { name: 'Edit Kitchen' }));
    const form = screen.getByRole('form', { name: 'Edit project' });
    const name = within(form).getByLabelText('Name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Kitchen and bath');
    answer = () => ({ status: 200, data: report({ project: kitchenProject({ name: 'Kitchen and bath' }) }) });
    await userEvent.click(within(form).getByRole('button', { name: 'Save changes' }));

    expect(patch).toHaveBeenCalledWith(`/api/accounting/projects/${KITCHEN_ID}/`, { name: 'Kitchen and bath' });
    expect(await screen.findByRole('heading', { level: 1, name: '1 · Kitchen and bath' })).toBeInTheDocument();
    expect(reportCalls()).toHaveLength(2);
  });
});

describe('a project\'s page: switching business', () => {
  it('a slow answer that arrives after the switch is never shown, and nothing is asked under the new business', async () => {
    let finish: (value: unknown) => void = () => {};
    answer = () => new Promise((resolve) => { finish = resolve; });
    const view = render(ui());
    await screen.findByText('Loading the report…');

    org.activeOrgId = 'org-2';
    view.rerender(ui());
    finish({ status: 200, data: report() });
    await new Promise((r) => setTimeout(r, 0));

    expect(screen.queryByText('$12,500.00')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 1, name: '1 · Kitchen' })).not.toBeInTheDocument();
    expect(screen.getByText('This project is in the business you had open before.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open Projects' })).toHaveAttribute('href', '/accounting/projects');
    expect(reportCalls()).toHaveLength(1);
  });

  it('a switch after the report is shown hides it at once', async () => {
    const view = render(ui());
    await screen.findByText('$12,500.00');
    org.activeOrgId = 'org-2';
    view.rerender(ui());
    expect(screen.queryByText('$12,500.00')).not.toBeInTheDocument();
    expect(reportCalls()).toHaveLength(1);
  });
});

describe('a project\'s page: printing', () => {
  it('prints with the report styles and leaves the controls out', async () => {
    render(ui());
    await screen.findByRole('table', { name: 'Revenue and direct cost' });
    expect(document.querySelector('.reports-print')).not.toBeNull();
    expect(screen.getByLabelText('From').closest('.no-print')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'Edit Kitchen' }).closest('.no-print')).not.toBeNull();
    // The window is said in words for the printed page.
    expect(screen.getByText('From Jan 1, 2026 to Dec 26, 2026')).toBeInTheDocument();
  });
});

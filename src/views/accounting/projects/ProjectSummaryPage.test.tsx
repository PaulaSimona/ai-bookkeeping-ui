// The Projects summary (J1c-3a commit 2, R-J1C-6, R-J1C-4):
// /accounting/projects/summary, reached from the Projects page — by project,
// job type or customer; the same dates as a project's page; the rows for
// "no project" (Unassigned) and "Not a job cost" as the server sends them,
// never hidden; paging of the rows; a click on a project opens its page.
// Money is the server's string; a minus stays a minus; nothing is added up.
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
import { summary, summaryProjectRow, SUMMARY_DISCLOSURES } from '@/test/projectReportFixtures';
import { ProjectSummaryPage } from './ProjectSummaryPage';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn() } }));

const org = vi.hoisted(() => ({ activeOrgId: 'org-1', activeRole: 'owner' as string | null }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => org,
  useOptionalOrgContext: () => org,
}));

type Config = { params?: Record<string, unknown> };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;

const SUMMARY_URL = '/api/accounting/projects/summary/';
const ON: ProjectSettings = { projects_enabled: true, projects_tracking_from: '2026-01-01', projects_on: true };
const OFF: ProjectSettings = { projects_enabled: false, projects_tracking_from: '2026-01-01', projects_on: false };

const refetchSettings = vi.fn();
let answer: (params: Record<string, unknown>) => unknown = () => ({ status: 200, data: summary() });
beforeEach(() => {
  org.activeOrgId = 'org-1';
  org.activeRole = 'owner';
  get.mockReset();
  refetchSettings.mockReset();
  answer = () => ({ status: 200, data: summary() });
  get.mockImplementation(async (url, config) =>
    url === SUMMARY_URL ? answer(config?.params ?? {}) : { status: 404, data: {} },
  );
});

const Location = () => <output data-testid="location">{useLocation().pathname}</output>;

const ui = (settings: ProjectSettings | null = ON) => (
  <MemoryRouter initialEntries={['/accounting/projects/summary']}>
    <ProjectSettingsContext.Provider
      value={{
        settings,
        projectsOn: settings?.projects_on === true,
        isLoading: false,
        error: null,
        refetch: refetchSettings,
        save: vi.fn(),
      } as ProjectSettingsValue}
    >
      <Routes>
        <Route path="/accounting/projects/summary" element={<ProjectSummaryPage />} />
        <Route path="/accounting/projects/:projectId" element={<p>project page</p>} />
      </Routes>
      <Location />
    </ProjectSettingsContext.Provider>
  </MemoryRouter>
);

const summaryCalls = () => get.mock.calls.filter(([u]) => u === SUMMARY_URL);
const lastParams = () => summaryCalls().at(-1)?.[1]?.params;
const rowsTable = () => screen.getByRole('table', { name: 'Rows' });
const everyLine = () => screen.getByRole('table', { name: 'Every line' });

describe('the summary: by project', () => {
  it('reads by project from the tracking date to today, and shows each project with its figures', async () => {
    render(ui());
    await screen.findByRole('table', { name: 'Rows' });
    expect(summaryCalls()).toEqual([[SUMMARY_URL, { params: { group: 'project', from: '2026-01-01', page: 1, page_size: 50 } }]]);
    expect(screen.getByLabelText('From')).toHaveValue('2026-01-01');
    expect(screen.getByLabelText('To')).toHaveValue('2026-12-26');

    const headers = within(rowsTable()).getAllByRole('columnheader').map((h) => h.textContent);
    expect(headers).toEqual(['Number', 'Project', 'Customer', 'Job type', 'Status', 'Revenue', 'Cost', 'Margin']);
    expect(within(rowsTable()).getByRole('row', {
      name: '1 Kitchen Birch Homes Renovation Active $12,500.00 $7,380.75 $5,119.25',
    })).toBeInTheDocument();
    // A minus is shown as a minus.
    expect(within(rowsTable()).getByRole('row', {
      name: '2 Deck Birch Homes Renovation Completed $800.00 $1,300.00 -$500.00',
    })).toBeInTheDocument();
  });

  it('shows the projects total, Unassigned, Not a job cost with its three parts, and the total, as sent', async () => {
    render(ui());
    await screen.findByRole('table', { name: 'Every line' });
    const names = within(everyLine()).getAllByRole('row').slice(1).map((r) => r.textContent);
    expect(names).toEqual([
      'Projects total$13,300.00$8,680.75$4,619.25',
      'Unassigned (no project)$2,000.00$350.00$1,650.00',
      'Not a job cost$100.00$5,400.00-$5,300.00',
      "Marked 'Not a job cost'$100.00$900.00-$800.00",
      'Expenses with no category$0.00$4,300.00-$4,300.00',
      'Before the tracking date$0.00$200.00-$200.00',
      'Total$15,400.00$14,430.75$969.25',
    ]);
  });

  it('never hides the Unassigned and Not a job cost rows, also at zero', async () => {
    const zero = { revenue: '0.00', expense: '0.00', net: '0.00' };
    answer = () => ({
      status: 200,
      data: summary({
        rows: { count: 0, next: null, previous: null, results: [] },
        projects_total: { revenue: '0.00', direct_cost: '0.00', gross_margin: '0.00' },
        unassigned: { revenue: '0.00', direct_cost: '0.00', net: '0.00' },
        not_a_job_cost: { ...zero, parts: { marked_not_a_job_cost: zero, uncategorized_expense: zero, before_tracking_date: zero } },
        totals: zero,
      }),
    });
    render(ui());
    expect(await screen.findByText('No projects yet.')).toBeInTheDocument();
    expect(within(everyLine()).getByRole('row', { name: 'Unassigned (no project) $0.00 $0.00 $0.00' })).toBeInTheDocument();
    expect(within(everyLine()).getByRole('row', { name: 'Not a job cost $0.00 $0.00 $0.00' })).toBeInTheDocument();
  });

  it('opens a project\'s page from its row', async () => {
    render(ui());
    await screen.findByRole('table', { name: 'Rows' });
    await userEvent.click(within(rowsTable()).getByRole('link', { name: 'Kitchen' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/accounting/projects/5a1d2f1c-0000-4000-8000-000000000001');
    expect(screen.getByText('project page')).toBeInTheDocument();
  });

  it('shows every disclosure the server sends, word for word', async () => {
    render(ui());
    const about = await screen.findByRole('region', { name: 'About these figures' });
    expect(within(about).getAllByRole('listitem').map((li) => li.textContent)).toEqual(SUMMARY_DISCLOSURES);
  });

  it('says how many changes were made after the period was closed, only when there are some', async () => {
    answer = () => ({ status: 200, data: summary({ reassigned_after_close_count: 4 }) });
    const view = render(ui());
    expect(await screen.findByText('4 changes to a line\'s project or category were made after its period was closed.')).toBeInTheDocument();
    view.unmount();
    answer = () => ({ status: 200, data: summary() });
    render(ui());
    await screen.findByRole('table', { name: 'Rows' });
    expect(screen.queryByText(/after its period was closed/)).not.toBeInTheDocument();
  });
});

describe('the summary: by job type or customer', () => {
  const groupRows = (key: 'project_type_id' | 'customer_id', none: string) => ({
    count: 2,
    next: null,
    previous: null,
    results: [
      { [key]: 'g-1', name: key === 'customer_id' ? 'Birch Homes' : 'Renovation', project_count: 2, revenue: '13300.00', direct_cost: '8680.75', gross_margin: '4619.25' },
      { [key]: null, name: none, project_count: 0, revenue: '0.00', direct_cost: '0.00', gross_margin: '0.00' },
    ],
  });

  it('reads by job type, back on page 1, and shows each type with its number of projects, "No job type" included', async () => {
    answer = (params) =>
      params.group === 'type'
        ? { status: 200, data: summary({ group: 'type', rows: groupRows('project_type_id', 'No job type') }) }
        : { status: 200, data: summary({ rows: { count: 60, next: 'x', previous: null, results: [summaryProjectRow(1, 'Kitchen')] } }) };
    render(ui());
    await screen.findByRole('table', { name: 'Rows' });
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(lastParams()).toMatchObject({ page: 2 }));

    await userEvent.click(screen.getByRole('button', { name: 'By job type' }));
    await waitFor(() => expect(lastParams()).toEqual({ group: 'type', from: '2026-01-01', page: 1, page_size: 50 }));
    await screen.findByText('No job type');
    expect(within(rowsTable()).getAllByRole('columnheader').map((h) => h.textContent)).toEqual([
      'Job type', 'Projects', 'Revenue', 'Cost', 'Margin',
    ]);
    expect(within(rowsTable()).getByRole('row', { name: 'Renovation 2 $13,300.00 $8,680.75 $4,619.25' })).toBeInTheDocument();
    expect(within(rowsTable()).getByRole('row', { name: 'No job type 0 $0.00 $0.00 $0.00' })).toBeInTheDocument();
    // The Every line table is the same whatever the grouping.
    expect(within(everyLine()).getByRole('row', { name: 'Unassigned (no project) $2,000.00 $350.00 $1,650.00' })).toBeInTheDocument();
  });

  it('reads by customer', async () => {
    answer = (params) =>
      params.group === 'customer'
        ? { status: 200, data: summary({ group: 'customer', rows: groupRows('customer_id', 'No customer') }) }
        : { status: 200, data: summary() };
    render(ui());
    await screen.findByRole('table', { name: 'Rows' });
    await userEvent.click(screen.getByRole('button', { name: 'By customer' }));
    await screen.findByText('No customer');
    expect(within(rowsTable()).getAllByRole('columnheader')[0]).toHaveTextContent('Customer');
    expect(within(rowsTable()).getByRole('row', { name: 'Birch Homes 2 $13,300.00 $8,680.75 $4,619.25' })).toBeInTheDocument();
  });
});

describe('the summary: paging and dates', () => {
  it('pages the rows, and goes back to page 1 when the dates change', async () => {
    answer = (params) => ({
      status: 200,
      data: summary({
        rows: {
          count: 60,
          next: null,
          previous: null,
          results: params.page === 2 ? [summaryProjectRow(9, 'Barn')] : [summaryProjectRow(1, 'Kitchen')],
        },
      }),
    });
    render(ui());
    await screen.findByText('Kitchen');
    expect(screen.getByText('1–50 of 60')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Barn')).toBeInTheDocument();
    expect(lastParams()).toEqual({ group: 'project', from: '2026-01-01', page: 2, page_size: 50 });

    fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-06-30' } });
    await waitFor(() => expect(lastParams()).toEqual({ group: 'project', from: '2026-01-01', to: '2026-06-30', page: 1, page_size: 50 }));
  });

  it('goes back to page 1 when the page asked for no longer exists', async () => {
    answer = (params) =>
      params.page === 2
        ? { status: 404, data: { detail: 'Invalid page.' } }
        : { status: 200, data: summary({ rows: { count: 60, next: null, previous: null, results: [summaryProjectRow(1, 'Kitchen')] } }) };
    render(ui());
    await screen.findByText('Kitchen');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(lastParams()).toMatchObject({ page: 1 }));
    expect(await screen.findByText('Kitchen')).toBeInTheDocument();
    expect(screen.queryByText('Invalid page.')).not.toBeInTheDocument();
  });

  // Restated by AM-446 (3), F-R1: the owner's words (was the server's text).
  it('shows the refusal of the dates once, in the owner\'s words', async () => {
    render(ui());
    await screen.findByRole('table', { name: 'Rows' });
    answer = () => ({
      status: 400,
      data: { detail: 'Send from and to as dates (YYYY-MM-DD), with from on or before to.', error_code: 'invalid_window' },
    });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2027-01-01' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('The From date must be on or before the To date.');
    expect(screen.getAllByText('The From date must be on or before the To date.')).toHaveLength(1);
  });
});

describe('the summary: loading, failure, off, roles', () => {
  it('says it is loading', async () => {
    answer = () => new Promise(() => {});
    render(ui());
    expect(await screen.findByText('Loading the summary…')).toBeInTheDocument();
  });

  it('shows the server\'s message when the read fails, and reads again on "Try again"', async () => {
    answer = () => ({ status: 500, data: { detail: 'Server error.' } });
    render(ui());
    expect(await screen.findByRole('alert')).toHaveTextContent('Server error.');
    answer = () => ({ status: 200, data: summary() });
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('table', { name: 'Rows' })).toBeInTheDocument();
  });

  it('while Projects is off says so with the link and reads nothing', async () => {
    render(ui(OFF));
    expect(await screen.findByRole('heading', { name: 'Projects is turned off' })).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it('says Projects is turned off when the server answers projects_on false, shows no figures, and reads the switch again', async () => {
    answer = () => ({ status: 200, data: summary({ projects_on: false }) });
    render(ui());
    expect(await screen.findByRole('heading', { name: 'Projects is turned off' })).toBeInTheDocument();
    expect(screen.queryByText('$12,500.00')).not.toBeInTheDocument();
    await waitFor(() => expect(refetchSettings).toHaveBeenCalled());
  });

  it('gives a reviewer and an accountant the same summary', async () => {
    for (const role of ['reviewer', 'accountant']) {
      org.activeRole = role;
      const view = render(ui());
      expect(await screen.findByRole('table', { name: 'Rows' })).toBeInTheDocument();
      expect(within(rowsTable()).getByRole('link', { name: 'Kitchen' })).toBeInTheDocument();
      view.unmount();
    }
  });
});

describe('the summary: switching business', () => {
  it('reads the new business afresh, and a slow answer of the first is never shown', async () => {
    const finish: Record<string, (v: unknown) => void> = {};
    answer = () => new Promise((resolve) => { finish[org.activeOrgId] = resolve; });
    const view = render(ui());
    await screen.findByText('Loading the summary…');

    org.activeOrgId = 'org-2';
    view.rerender(ui());
    await waitFor(() => expect(summaryCalls()).toHaveLength(2));
    finish['org-1']({ status: 200, data: summary() });
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText('Kitchen')).not.toBeInTheDocument();

    finish['org-2']({ status: 200, data: summary({ rows: { count: 1, next: null, previous: null, results: [summaryProjectRow(7, 'Barn')] } }) });
    expect(await screen.findByText('Barn')).toBeInTheDocument();
    expect(screen.queryByText('Kitchen')).not.toBeInTheDocument();
  });
});

describe('the summary: printing', () => {
  it('prints with the report styles, says the dates and grouping in words, and leaves the controls out', async () => {
    render(ui());
    await screen.findByRole('table', { name: 'Rows' });
    expect(document.querySelector('.reports-print')).not.toBeNull();
    expect(screen.getByRole('button', { name: 'By job type' }).closest('.no-print')).not.toBeNull();
    expect(screen.getByLabelText('From').closest('.no-print')).not.toBeNull();
    expect(screen.getByText('By project, from Jan 1, 2026 to Dec 26, 2026')).toBeInTheDocument();
  });
});

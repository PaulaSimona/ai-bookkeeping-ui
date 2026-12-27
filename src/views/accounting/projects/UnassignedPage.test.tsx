// "Lines with no project" (J1c-2, R-J1C-7, D-J1B-4, R-J1B-5): the Unassigned
// queue as a paged table with a checkbox per row and per page, and one action
// bar — a project (never archived) with an optional job cost category, or
// "Not a job cost". At most 200 lines per call. A closed-period line asks for
// a reason when the server says so. The server decides; its detail is shown
// once. Owner and accountant write; a reviewer reads. Off means invisible.
//
// Fixtures copied from the backend at fec4af1: queue_row
// (project_queries.py:259-278), ProjectSerializer (project_serializers.py:57-78),
// the assignment answer and refusals (project_assignment_service.py:37-47,
// 132-136; project_inputs.py:15-25).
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
import { UnassignedPage } from './UnassignedPage';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

const org = vi.hoisted(() => ({ activeOrgId: 'org-1', activeRole: 'owner' as string | null }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => org,
  useOptionalOrgContext: () => org,
}));

type Config = { params?: Record<string, unknown> };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const QUEUE_URL = '/api/accounting/projects/unassigned/';
const PROJECTS_URL = '/api/accounting/projects/';
const ASSIGN_URL = '/api/accounting/projects/assign/';

const ON: ProjectSettings = { projects_enabled: true, projects_tracking_from: '2026-01-01', projects_on: true };
const OFF: ProjectSettings = { projects_enabled: false, projects_tracking_from: null, projects_on: false };

// project_queries.queue_row
const line = (n: number, over: Record<string, unknown> = {}) => ({
  line_id: `9d3c0a52-0000-4000-8000-${String(n).padStart(12, '0')}`,
  entry_id: `7e1f6b10-0000-4000-8000-${String(n).padStart(12, '0')}`,
  entry_number: `JE-${String(n).padStart(4, '0')}`,
  entry_date: '2026-11-03',
  entry_description: `Line ${n}`,
  entry_source: 'ai',
  counterparty_name: 'Home Depot',
  source_document_id: 41,
  account_code: '5010',
  account_name: 'Materials',
  account_type: 'expense',
  debit: '120.00',
  credit: '0.00',
  job_cost_category: 'materials',
  ...over,
});
const lines = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => line(from + i));

// ProjectSerializer
const project = (n: number, status: string, name: string) => ({
  id: `5a1d2f1c-0000-4000-8000-00000000000${n}`,
  number: n,
  reference: '',
  name,
  customer_id: null,
  customer_name: null,
  project_type_id: null,
  project_type_name: null,
  status,
  start_date: null,
  end_date: null,
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-01T10:00:00Z',
});
const KITCHEN = project(1, 'active', 'Kitchen');
const DECK = project(2, 'completed', 'Deck');
const GARAGE = project(3, 'archived', 'Garage');

const envelope = (results: unknown[], count = results.length) => ({
  status: 200,
  data: { count, next: null, previous: null, results },
});

// The queue answers by page: `pages[n]` is page n's rows.
const serve = (pages: Record<number, unknown[]>, count?: number) => {
  const total = count ?? Object.values(pages).reduce((n, rows) => n + rows.length, 0);
  get.mockImplementation((url, config) => {
    if (url === QUEUE_URL) {
      const pageNo = Number(config?.params?.page ?? 1);
      return Promise.resolve(envelope(pages[pageNo] ?? [], total));
    }
    if (url === PROJECTS_URL) return Promise.resolve(envelope([KITCHEN, DECK, GARAGE]));
    return Promise.resolve({ status: 404, data: {} });
  });
};

const refetchSettings = vi.fn();

const ui = (settings: ProjectSettings | null) => {
  const value: ProjectSettingsValue = {
    settings,
    projectsOn: settings?.projects_on === true,
    isLoading: false,
    error: null,
    refetch: refetchSettings,
    save: vi.fn(),
  };
  return (
    <MemoryRouter>
      <ProjectSettingsContext.Provider value={value}>
        <UnassignedPage />
      </ProjectSettingsContext.Provider>
    </MemoryRouter>
  );
};
const renderPage = (settings: ProjectSettings | null = ON) => render(ui(settings));

const queueCalls = () => get.mock.calls.filter(([u]) => u === QUEUE_URL);
const assignBodies = () => post.mock.calls.filter(([u]) => u === ASSIGN_URL).map(([, b]) => b);
const box = (n: number) =>
  screen.getByRole('checkbox', { name: `Select line JE-${String(n).padStart(4, '0')}, 5010 Materials` });
const pageBox = () => screen.getByRole('checkbox', { name: 'Select every line on this page' });
const projectSelect = () => screen.getByRole('combobox', { name: 'Project' });
const categorySelect = () => screen.getByRole('combobox', { name: 'Job cost category' });
const assignButton = () => screen.getByRole('button', { name: 'Assign' });

beforeEach(() => {
  org.activeOrgId = 'org-1';
  org.activeRole = 'owner';
  get.mockReset();
  post.mockReset();
  refetchSettings.mockReset();
  serve({ 1: lines(1, 3) });
});

describe('Lines with no project: while Projects is off', () => {
  it('says "Projects is turned off" with the link to Settings → Projects, and reads nothing', async () => {
    renderPage(OFF);

    expect(screen.getByRole('heading', { name: 'Projects is turned off' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Settings → Projects' })).toHaveAttribute(
      'href',
      '/settings?tab=projects',
    );
    await waitFor(() => expect(get).not.toHaveBeenCalled());
    expect(screen.queryByRole('button', { name: 'Assign' })).not.toBeInTheDocument();
  });

  it('shows the turned-off message with the link when the server answers 409 projects_off, and reads the switch again', async () => {
    get.mockImplementation((url) =>
      url === QUEUE_URL
        ? Promise.resolve({
            status: 409,
            data: { detail: 'Projects is turned off for this organization.', error_code: 'projects_off' },
          })
        : Promise.resolve(envelope([])),
    );
    renderPage();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Projects is turned off. Turn it on in Settings → Projects.');
    expect(within(alert).getByRole('link', { name: 'Settings → Projects' })).toBeInTheDocument();
    expect(refetchSettings).toHaveBeenCalledTimes(1);
  });
});

describe('Lines with no project: the table', () => {
  it('shows date, entry, description, client or supplier, account, category and amount of each line', async () => {
    serve({
      1: [
        line(1),
        line(2, { counterparty_name: null, job_cost_category: null, account_code: '4000', account_name: 'Sales', account_type: 'revenue', debit: '0.00', credit: '500.00' }),
      ],
    });
    renderPage();

    const first = (await screen.findByText('Line 1')).closest('[data-line]') as HTMLElement;
    for (const text of ['2026-11-03', 'JE-0001', 'Line 1', 'Home Depot', '5010 Materials', 'Materials', '$120.00']) {
      expect(within(first).getAllByText(text).length).toBeGreaterThan(0);
    }
    const second = screen.getByText('Line 2').closest('[data-line]') as HTMLElement;
    expect(within(second).getByText('4000 Sales')).toBeInTheDocument();
    expect(within(second).getByText('$500.00')).toBeInTheDocument();
    expect(within(second).getAllByText('—')).toHaveLength(2);
    expect(queueCalls()[0][1]).toEqual({ params: { page: 1, page_size: 50 } });
  });

  it('says so when no line needs a project', async () => {
    serve({ 1: [] });
    renderPage();
    expect(await screen.findByText('Every line from your tracking date on has a project.')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Select every line on this page' })).not.toBeInTheDocument();
  });

  it('pages: a partial last page shows its range, and its page checkbox selects only its own rows', async () => {
    serve({ 1: lines(1, 50), 2: lines(51, 60) }, 60);
    renderPage();
    await screen.findByText('Line 1');

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Line 51');
    expect(screen.getByText('51–60 of 60')).toBeInTheDocument();
    expect(queueCalls().at(-1)?.[1]).toEqual({ params: { page: 2, page_size: 50 } });

    await userEvent.click(pageBox());
    expect(screen.getByText('10 lines selected')).toBeInTheDocument();
  });

  it('lets a reviewer read the lines, with no checkbox and no action bar', async () => {
    org.activeRole = 'reviewer';
    renderPage();
    await screen.findByText('Line 1');

    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.queryByRole('button', { name: 'Assign' })).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Project' })).not.toBeInTheDocument();
    // The reviewer never needs the pick list.
    expect(get.mock.calls.some(([u]) => u === PROJECTS_URL)).toBe(false);
  });
});

describe('Lines with no project: the action bar', () => {
  it('offers active, on hold and completed projects, never archived, then "Not a job cost"', async () => {
    renderPage();
    await screen.findByText('Line 1');
    await waitFor(() => expect(within(projectSelect()).getAllByRole('option').length).toBeGreaterThan(1));

    expect(within(projectSelect()).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Choose a project…',
      '1 · Kitchen',
      '2 · Deck (completed)',
      'Not a job cost',
    ]);
    expect(within(categorySelect()).getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Leave as it is',
      'Materials',
      'Labour',
      'Subcontractors',
      'Equipment',
      'Permits & fees',
      'Other direct cost',
    ]);
  });

  it('sends the chosen lines with the project, says how many changed, clears the selection and reads the list again', async () => {
    post.mockResolvedValue({ status: 200, data: { changed: 2, unchanged: 0, period_closed_changed: 0 } });
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });

    expect(assignButton()).toBeDisabled();
    await userEvent.click(box(1));
    await userEvent.click(box(3));
    expect(screen.getByText('2 lines selected')).toBeInTheDocument();
    await userEvent.selectOptions(projectSelect(), '1 · Kitchen');
    await userEvent.click(assignButton());

    await screen.findByText('2 lines changed.');
    expect(assignBodies()).toEqual([{ line_ids: [line(1).line_id, line(3).line_id], project_id: KITCHEN.id }]);
    expect(queueCalls()).toHaveLength(2);
    expect(screen.queryByText('2 lines selected')).not.toBeInTheDocument();
    expect(box(1)).not.toBeChecked();
  });

  it('as the accountant, sends the optional category with the project, and says how many were already set', async () => {
    org.activeRole = 'accountant';
    post.mockResolvedValue({ status: 200, data: { changed: 1, unchanged: 1, period_closed_changed: 0 } });
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '2 · Deck (completed)' });

    await userEvent.click(box(1));
    await userEvent.click(box(2));
    await userEvent.selectOptions(projectSelect(), '2 · Deck (completed)');
    await userEvent.selectOptions(categorySelect(), 'Labour');
    await userEvent.click(assignButton());

    await screen.findByText('1 line changed. 1 line was already set this way.');
    expect(assignBodies()).toEqual([
      { line_ids: [line(1).line_id, line(2).line_id], project_id: DECK.id, job_cost_category: 'labour' },
    ]);
  });

  it('"Not a job cost" sends no project and the not_job_cost category, with the category choice set aside', async () => {
    post.mockResolvedValue({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 0 } });
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: 'Not a job cost' });

    await userEvent.click(box(2));
    await userEvent.selectOptions(categorySelect(), 'Labour');
    await userEvent.selectOptions(projectSelect(), 'Not a job cost');
    expect(categorySelect()).toBeDisabled();
    await userEvent.click(assignButton());

    await screen.findByText('1 line changed.');
    expect(assignBodies()).toEqual([
      { line_ids: [line(2).line_id], project_id: null, job_cost_category: 'not_job_cost' },
    ]);
  });

  it('asks for a reason in the same bar when the server answers reason_required, then sends again with it', async () => {
    post
      .mockResolvedValueOnce({
        status: 400,
        data: { detail: 'A reason is required to change a line in a closed period.', error_code: 'reason_required' },
      })
      .mockResolvedValueOnce({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 1 } });
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });

    // No reason field until the server asks for one: the browser never guesses
    // which lines are closed.
    expect(screen.queryByRole('textbox', { name: 'Reason' })).not.toBeInTheDocument();
    await userEvent.click(box(1));
    await userEvent.selectOptions(projectSelect(), '1 · Kitchen');
    await userEvent.click(assignButton());

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('A reason is required to change a line in a closed period.');
    expect(screen.getAllByText('A reason is required to change a line in a closed period.')).toHaveLength(1);
    expect(assignButton()).toBeDisabled();
    await userEvent.type(screen.getByRole('textbox', { name: 'Reason' }), 'Client moved the job');
    await userEvent.click(assignButton());

    await screen.findByText('1 line changed.');
    expect(assignBodies()).toEqual([
      { line_ids: [line(1).line_id], project_id: KITCHEN.id },
      { line_ids: [line(1).line_id], project_id: KITCHEN.id, reason: 'Client moved the job' },
    ]);
  });

  it('shows the server detail once for any other refusal (project_archived)', async () => {
    post.mockResolvedValue({
      status: 400,
      data: { detail: 'This project is archived and cannot be used.', error_code: 'project_archived' },
    });
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });

    await userEvent.click(box(1));
    await userEvent.selectOptions(projectSelect(), '1 · Kitchen');
    await userEvent.click(assignButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('This project is archived and cannot be used.');
    expect(screen.getAllByText('This project is archived and cannot be used.')).toHaveLength(1);
    expect(box(1)).toBeChecked();
  });

  it('on the uniform 404, shows it, clears the selection and reads the list again', async () => {
    post.mockResolvedValue({ status: 404, data: { detail: 'Not found.' } });
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });

    await userEvent.click(box(1));
    await userEvent.selectOptions(projectSelect(), '1 · Kitchen');
    await userEvent.click(assignButton());

    // J1c-3a F7 (AM-431 ruling 4): the ruled words.
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Something you chose has changed. The list is up to date now. Please choose again.',
    );
    await waitFor(() => expect(queueCalls()).toHaveLength(2));
    expect(screen.queryByText('1 line selected')).not.toBeInTheDocument();
  });

  it('on 409 projects_off, shows the turned-off message with the link and reads the switch again', async () => {
    post.mockResolvedValue({
      status: 409,
      data: { detail: 'Projects is turned off for this organization.', error_code: 'projects_off' },
    });
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });

    await userEvent.click(box(1));
    await userEvent.selectOptions(projectSelect(), '1 · Kitchen');
    await userEvent.click(assignButton());

    expect(await screen.findByRole('alert')).toHaveTextContent('Projects is turned off. Turn it on in Settings → Projects.');
    expect(refetchSettings).toHaveBeenCalledTimes(1);
  });

  it('sends once on a double click', async () => {
    let answer: (value: unknown) => void = () => {};
    post.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });

    await userEvent.click(box(1));
    await userEvent.selectOptions(projectSelect(), '1 · Kitchen');
    fireEvent.click(assignButton());
    fireEvent.click(assignButton());
    answer({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 0 } });

    await screen.findByText('1 line changed.');
    expect(assignBodies()).toHaveLength(1);
  });
});

describe('Lines with no project: at most 200 lines per call', () => {
  it('stops at 200: the 201st cannot be chosen, it says why, and the call carries exactly 200', async () => {
    serve({ 1: lines(1, 200), 2: [line(201)] }, 201);
    post.mockResolvedValue({ status: 200, data: { changed: 200, unchanged: 0, period_closed_changed: 0 } });
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Lines per page' }), '200');
    await waitFor(() => expect(queueCalls().at(-1)?.[1]).toEqual({ params: { page: 1, page_size: 200 } }));
    await screen.findByText('Line 200');
    await userEvent.click(pageBox());
    expect(screen.getByText('200 lines selected')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Line 201');
    expect(box(201)).toBeDisabled();
    await userEvent.click(box(201));
    expect(box(201)).not.toBeChecked();
    // J1c-3a F14: the count says the chosen lines are on another page.
    expect(screen.queryByText('200 lines selected, 200 on other pages')).toBeInTheDocument();
    expect(screen.getByText('At most 200 lines can be changed at once.')).toBeInTheDocument();

    await userEvent.selectOptions(projectSelect(), '1 · Kitchen');
    await userEvent.click(assignButton());
    await screen.findByText('200 lines changed.');
    const [body] = assignBodies() as { line_ids: string[] }[];
    expect(body.line_ids).toHaveLength(200);
    expect(body.line_ids).not.toContain(line(201).line_id);
  });

  it('a page checkbox adds only as many lines as still fit: 195 chosen and a page of 10 make 200', async () => {
    serve({ 1: lines(1, 200), 2: lines(201, 210) }, 210);
    renderPage();
    await screen.findByText('Line 1');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Lines per page' }), '200');
    await screen.findByText('Line 200');
    await userEvent.click(pageBox());
    for (const n of [1, 2, 3, 4, 5]) await userEvent.click(box(n));
    expect(screen.getByText('195 lines selected')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Line 201');
    await userEvent.click(pageBox());

    // J1c-3a F14: the count says how many of the chosen lines are on another page.
    expect(screen.queryByText('200 lines selected, 195 on other pages')).toBeInTheDocument();
    expect(screen.getByText('At most 200 lines can be changed at once.')).toBeInTheDocument();
    for (const n of [201, 202, 203, 204, 205]) expect(box(n)).toBeChecked();
    for (const n of [206, 207, 208, 209, 210]) {
      expect(box(n)).not.toBeChecked();
      expect(box(n)).toBeDisabled();
    }
  });
});

describe('Lines with no project: switching business', () => {
  it('clears the selection and the chosen project, and reads the new business afresh', async () => {
    const view = renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await userEvent.click(box(1));
    await userEvent.selectOptions(projectSelect(), '1 · Kitchen');
    expect(screen.getByText('1 line selected')).toBeInTheDocument();

    org.activeOrgId = 'org-2';
    view.rerender(ui(ON));

    await waitFor(() => expect(queueCalls()).toHaveLength(2));
    await screen.findByText('Line 1');
    expect(screen.queryByText('1 line selected')).not.toBeInTheDocument();
    expect(box(1)).not.toBeChecked();
    expect(projectSelect()).toHaveValue('');
  });
});

// ── J1c-3a commit 1 (AM-431 ruling 2) ────────────────────────────────────────
// The queue answers by page with a count that changes after a write; a page
// past the end answers DRF's 404 "Invalid page." (pagination.py:12-15).
const serveShrinking = (before: Record<number, unknown[]>, after: Record<number, unknown[]>, countBefore: number, countAfter: number) => {
  let written = false;
  post.mockImplementation(async () => {
    written = true;
    return { status: 200, data: { changed: 10, unchanged: 0, period_closed_changed: 0 } };
  });
  get.mockImplementation((url, config) => {
    if (url === QUEUE_URL) {
      const pageNo = Number(config?.params?.page ?? 1);
      const pages = written ? after : before;
      const count = written ? countAfter : countBefore;
      if (!pages[pageNo]) return Promise.resolve({ status: 404, data: { detail: 'Invalid page.' } });
      return Promise.resolve(envelope(pages[pageNo], count));
    }
    if (url === PROJECTS_URL) return Promise.resolve(envelope([KITCHEN, DECK, GARAGE]));
    return Promise.resolve({ status: 404, data: {} });
  });
};

describe('Lines with no project: J1c-3a F2, the last page that exists', () => {
  it('after every line of the last page is given a project, shows the last page that still exists', async () => {
    serveShrinking(
      { 1: lines(1, 50), 2: lines(51, 100), 3: lines(101, 110) },
      { 1: lines(1, 50), 2: lines(51, 100) },
      110,
      100,
    );
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Line 51');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Line 101');

    await userEvent.click(pageBox());
    await userEvent.selectOptions(projectSelect(), '1 · Kitchen');
    await userEvent.click(assignButton());

    expect(await screen.findByText('51–100 of 100')).toBeInTheDocument();
    expect(screen.getByText('Line 51')).toBeInTheDocument();
    expect(screen.queryByText('Invalid page.')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous' })).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent('10 lines changed.');
  });

  it('goes back to page 1 when only one page is left', async () => {
    serveShrinking({ 1: lines(1, 50), 2: lines(51, 60) }, { 1: lines(1, 50) }, 60, 50);
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Line 51');

    await userEvent.click(pageBox());
    await userEvent.selectOptions(projectSelect(), '1 · Kitchen');
    await userEvent.click(assignButton());

    expect(await screen.findByText('Line 1')).toBeInTheDocument();
    expect(screen.queryByText('Invalid page.')).not.toBeInTheDocument();
    expect(queueCalls().at(-1)?.[1]).toEqual({ params: { page: 1, page_size: 50 } });
  });

  it('goes straight to the last page that exists when several pages went at once, never asking for one in between', async () => {
    // Page 3 of 3; meanwhile other lines got a project, so one page is left.
    serveShrinking(
      { 1: lines(1, 50), 2: lines(51, 100), 3: lines(101, 110) },
      { 1: lines(1, 40) },
      110,
      40,
    );
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Line 51');
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Line 101');
    const before = queueCalls().length;

    await userEvent.click(pageBox());
    await userEvent.selectOptions(projectSelect(), '1 · Kitchen');
    await userEvent.click(assignButton());

    expect(await screen.findByText('Line 1')).toBeInTheDocument();
    const after = queueCalls().slice(before).map(([, config]) => (config as { params: { page: number } }).params.page);
    expect(after).not.toContain(2);
    expect(after.at(-1)).toBe(1);
    expect(screen.queryByText('Invalid page.')).not.toBeInTheDocument();
  });
});

describe('Lines with no project: J1c-3a F14, the selection', () => {
  it('says how many chosen lines are on other pages', async () => {
    serve({ 1: lines(1, 50), 2: lines(51, 60) }, 60);
    renderPage();
    await screen.findByText('Line 1');
    await userEvent.click(box(1));
    await userEvent.click(box(2));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Line 51');

    expect(screen.getByText('2 lines selected, 2 on other pages')).toBeInTheDocument();
    await userEvent.click(box(51));
    expect(screen.getByText('3 lines selected, 2 on other pages')).toBeInTheDocument();
    await userEvent.click(box(2 + 50)); // line 52, on this page
    expect(screen.getByText('4 lines selected, 2 on other pages')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Previous' }));
    await screen.findByText('Line 1');
    expect(screen.getByText('4 lines selected, 2 on other pages')).toBeInTheDocument();
    await userEvent.click(box(1));
    expect(screen.getByText('3 lines selected, 2 on other pages')).toBeInTheDocument();
    await userEvent.click(box(2));
    expect(screen.getByText('2 lines selected, 2 on other pages')).toBeInTheDocument();
  });

  it('says "1 on another page" for one', async () => {
    serve({ 1: lines(1, 50), 2: lines(51, 60) }, 60);
    renderPage();
    await screen.findByText('Line 1');
    await userEvent.click(box(1));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Line 51');
    expect(screen.getByText('1 line selected, 1 on another page')).toBeInTheDocument();
  });

  it('"Clear selection" drops every chosen line, on this page and the others, and sends nothing', async () => {
    serve({ 1: lines(1, 50), 2: lines(51, 60) }, 60);
    renderPage();
    await screen.findByText('Line 1');
    expect(screen.queryByRole('button', { name: 'Clear selection' })).not.toBeInTheDocument();
    await userEvent.click(box(1));
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Line 51');
    await userEvent.click(box(51));

    await userEvent.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(screen.queryByText('Choose the lines to change.')).toBeInTheDocument();
    expect(box(51)).not.toBeChecked();
    expect(screen.queryByRole('button', { name: 'Clear selection' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Previous' }));
    await screen.findByText('Line 1');
    expect(box(1)).not.toBeChecked();
    expect(post).not.toHaveBeenCalled();
  });

  it('sets "Not a job cost" apart from the projects', async () => {
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });
    const group = within(projectSelect()).getByRole('group', { name: 'Projects' });
    expect(within(group).getAllByRole('option').map((o) => o.textContent)).toEqual(['1 · Kitchen', '2 · Deck (completed)']);
    const notJobCost = within(projectSelect()).getByRole('option', { name: 'Not a job cost' });
    expect(group).not.toContainElement(notJobCost);
  });
});

describe('Lines with no project: J1c-3a F8, no cost category on an income line', () => {
  const SALES = (n: number) =>
    line(n, { account_code: '4000', account_name: 'Sales', account_type: 'revenue', debit: '0.00', credit: '500.00', job_cost_category: null });

  it('offers no cost category while an income line is chosen, says why, and never sends one', async () => {
    serve({ 1: [line(1), SALES(2)] });
    post.mockResolvedValue({ status: 200, data: { changed: 2, unchanged: 0, period_closed_changed: 0 } });
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });

    await userEvent.click(box(1));
    await userEvent.selectOptions(categorySelect(), 'Labour');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select line JE-0002, 4000 Sales' }));

    expect(screen.queryByRole('combobox', { name: 'Job cost category' })).not.toBeInTheDocument();
    expect(screen.getByText("Income lines can't have a job cost category.")).toBeInTheDocument();
    await userEvent.selectOptions(projectSelect(), '1 · Kitchen');
    await userEvent.click(assignButton());

    await screen.findByRole('status');
    expect(assignBodies()).toEqual([{ line_ids: [line(1).line_id, SALES(2).line_id], project_id: KITCHEN.id }]);
  });

  it('still offers "Not a job cost" for an income line', async () => {
    serve({ 1: [SALES(2)] });
    renderPage();
    await screen.findByText('Line 2');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select line JE-0002, 4000 Sales' }));
    expect(within(projectSelect()).getByRole('option', { name: 'Not a job cost' })).toBeInTheDocument();
  });
});

describe('Lines with no project: J1c-3a F11, focus', () => {
  it('moves focus to the message after a success, and to Reason when it appears', async () => {
    post
      .mockResolvedValueOnce({
        status: 400,
        data: { detail: 'A reason is required to change a line in a closed period.', error_code: 'reason_required' },
      })
      .mockResolvedValueOnce({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 1 } });
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await userEvent.click(box(1));
    await userEvent.selectOptions(projectSelect(), '1 · Kitchen');
    await userEvent.click(assignButton());

    const reason = await screen.findByRole('textbox', { name: 'Reason' });
    await waitFor(() => expect(reason).toHaveFocus());
    await userEvent.type(reason, 'Late bill');
    await userEvent.click(assignButton());

    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('1 line changed.');
    await waitFor(() => expect(status).toHaveFocus());
  });
});

// ── J1c-3a review follow-ups (AM-446 ruling 3) ───────────────────────────────
describe('Lines with no project: F-R7 (K1) and F-R8, after "Invalid page."', () => {
  it('K1: 75 lines left on page 4 of 4: goes to page 2 (the last page with lines), not page 1', async () => {
    serveShrinking(
      { 1: lines(1, 50), 2: lines(51, 100), 3: lines(101, 150), 4: lines(151, 160) },
      { 1: lines(1, 50), 2: lines(51, 75) },
      160,
      75,
    );
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });
    for (const first of ['Line 51', 'Line 101', 'Line 151']) {
      await userEvent.click(screen.getByRole('button', { name: 'Next' }));
      await screen.findByText(first);
    }

    await userEvent.click(pageBox());
    await userEvent.selectOptions(projectSelect(), '1 · Kitchen');
    await userEvent.click(assignButton());

    expect(await screen.findByText('51–75 of 75')).toBeInTheDocument();
    expect(screen.getByText('Line 75')).toBeInTheDocument();
    expect(queueCalls().at(-1)?.[1]).toEqual({ params: { page: 2, page_size: 50 } });
    expect(screen.queryByText('Invalid page.')).not.toBeInTheDocument();
  });

  it('F-R8: when the count read after "Invalid page." fails too, goes to page 1 anyway', async () => {
    serveShrinking({ 1: lines(1, 50), 2: lines(51, 60) }, { 1: lines(1, 50) }, 60, 50);
    const shrinking = get.getMockImplementation()!;
    let firstPageReadsAfterWrite = 0;
    let written = false;
    const write = post.getMockImplementation()!;
    post.mockImplementation(async (url, body) => { written = true; return write(url, body); });
    get.mockImplementation((url, config) => {
      if (url === QUEUE_URL && written && Number(config?.params?.page ?? 1) === 1) {
        firstPageReadsAfterWrite += 1;
        // The count read (the first one after "Invalid page.") fails.
        if (firstPageReadsAfterWrite === 1) return Promise.resolve({ status: 500, data: { detail: 'Server error.' } });
      }
      return shrinking(url, config);
    });
    renderPage();
    await screen.findByText('Line 1');
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await screen.findByText('Line 51');

    await userEvent.click(pageBox());
    await userEvent.selectOptions(projectSelect(), '1 · Kitchen');
    await userEvent.click(assignButton());

    expect(await screen.findByText('Line 1')).toBeInTheDocument();
    expect(firstPageReadsAfterWrite).toBe(2);
    expect(queueCalls().at(-1)?.[1]).toEqual({ params: { page: 1, page_size: 50 } });
    expect(screen.queryByText('Invalid page.')).not.toBeInTheDocument();
    expect(screen.queryByText('Server error.')).not.toBeInTheDocument();
  });
});

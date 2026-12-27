// J1c-3a review follow-ups on the two report pages (AM-446 ruling 3):
//   F-R1  From starts at the tracking date only when it is not after today; a
//         refused window keeps the project's details and says "The From date
//         must be on or before the To date."
//   F-R4  the summary's rows card does not cut its last column on paper
//   F-R5  a failed summary read says "Could not load the summary."
//   F-R7  (K6) while a new window loads, the old figures are gone
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import {
  ProjectSettingsContext,
  type ProjectSettings,
  type ProjectSettingsValue,
} from '@/hooks/useProjectSettings';
import { KITCHEN_ID, report, summary } from '@/test/projectReportFixtures';
import { defaultFrom, INVALID_WINDOW_TEXT } from './ProjectReportPage';
import { ProjectReportPage } from './ProjectReportPage';
import { ProjectSummaryPage } from './ProjectSummaryPage';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));

const org = vi.hoisted(() => ({ activeOrgId: 'org-1', activeRole: 'owner' as string | null }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => org,
  useOptionalOrgContext: () => org,
}));

type Config = { params?: Record<string, unknown> };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;

const REPORT_URL = `/api/accounting/projects/${KITCHEN_ID}/report/`;
const SUMMARY_URL = '/api/accounting/projects/summary/';
const settingsWith = (date: string): ProjectSettings => ({
  projects_enabled: true,
  projects_tracking_from: date,
  projects_on: true,
});
const REFUSED_WINDOW = {
  status: 400,
  data: { detail: 'Send from and to as dates (YYYY-MM-DD), with from on or before to.', error_code: 'invalid_window' },
};

let answer: (url: string, params: Record<string, unknown>) => unknown;
beforeEach(() => {
  org.activeOrgId = 'org-1';
  org.activeRole = 'owner';
  get.mockReset();
  answer = (url) =>
    url === REPORT_URL ? { status: 200, data: report() } : { status: 200, data: summary() };
  get.mockImplementation(async (url, config) => answer(url, config?.params ?? {}));
});

const ui = (path: string, settings: ProjectSettings) => (
  <MemoryRouter initialEntries={[path]}>
    <ProjectSettingsContext.Provider
      value={{
        settings,
        projectsOn: true,
        isLoading: false,
        error: null,
        refetch: vi.fn(),
        save: vi.fn(),
      } as ProjectSettingsValue}
    >
      <Routes>
        <Route path="/accounting/projects/summary" element={<ProjectSummaryPage />} />
        <Route path="/accounting/projects/:projectId" element={<ProjectReportPage />} />
      </Routes>
    </ProjectSettingsContext.Provider>
  </MemoryRouter>
);
const reportPage = (date = '2026-01-01') => ui(`/accounting/projects/${KITCHEN_ID}`, settingsWith(date));
const summaryPage = (date = '2026-01-01') => ui('/accounting/projects/summary', settingsWith(date));
const callsTo = (url: string) => get.mock.calls.filter(([u]) => u === url);

describe('F-R1: the From date and a refused window', () => {
  it('defaultFrom: the tracking date when it is today or earlier, else empty', () => {
    expect(defaultFrom('2026-12-27', '2026-12-27')).toBe('2026-12-27');
    expect(defaultFrom('2026-01-01', '2026-12-27')).toBe('2026-01-01');
    expect(defaultFrom('2026-12-28', '2026-12-27')).toBe('');
    expect(defaultFrom('2027-01-01', '2026-12-27')).toBe('');
    expect(defaultFrom(null, '2026-12-27')).toBe('');
  });

  it('a project\'s page with a tracking date after today sends no From and opens on the figures', async () => {
    render(reportPage('2099-01-01'));
    expect(await screen.findByRole('table', { name: 'Revenue and direct cost' })).toBeInTheDocument();
    expect(callsTo(REPORT_URL)).toEqual([[REPORT_URL, { params: {} }]]);
    expect(screen.getByLabelText('From')).toHaveValue('');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('the summary with a tracking date after today sends no From', async () => {
    render(summaryPage('2099-01-01'));
    expect(await screen.findByRole('table', { name: 'Rows' })).toBeInTheDocument();
    expect(callsTo(SUMMARY_URL)[0][1]?.params).not.toHaveProperty('from');
    expect(screen.getByLabelText('From')).toHaveValue('');
  });

  it('a refused window keeps the project\'s name and details, says the owner\'s words, and offers no repeat', async () => {
    render(reportPage());
    await screen.findByRole('table', { name: 'Revenue and direct cost' });
    answer = () => REFUSED_WINDOW;
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2027-02-01' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(INVALID_WINDOW_TEXT);
    expect(screen.getByRole('heading', { level: 1, name: '1 · Kitchen' })).toBeInTheDocument();
    const details = screen.getByRole('group', { name: 'Project details' });
    expect(within(details).getByText('PO-778')).toBeInTheDocument();
    expect(within(details).getByText('Birch Homes')).toBeInTheDocument();
    // The figures belong to the window that was refused: gone.
    expect(screen.queryByRole('table', { name: 'Revenue and direct cost' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Send from and to as dates/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    // Put right, the figures come back.
    answer = () => ({ status: 200, data: report() });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-02-01' } });
    expect(await screen.findByRole('table', { name: 'Revenue and direct cost' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('another refusal still shows the server\'s words with "Try again"', async () => {
    render(reportPage());
    await screen.findByRole('table', { name: 'Revenue and direct cost' });
    answer = () => ({ status: 500, data: { detail: 'Server error.' } });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-03-01' } });
    expect(await screen.findByRole('alert')).toHaveTextContent('Server error.');
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('the summary: a refused window says the owner\'s words, once, with no repeat', async () => {
    render(summaryPage());
    await screen.findByRole('table', { name: 'Rows' });
    answer = () => REFUSED_WINDOW;
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2027-02-01' } });
    expect(await screen.findByRole('alert')).toHaveTextContent(INVALID_WINDOW_TEXT);
    expect(screen.getAllByText(INVALID_WINDOW_TEXT)).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });
});

describe('F-R7 (K6): a new window drops the old figures while it loads', () => {
  it('a project\'s page: the figures of the first window are gone while the second read is held', async () => {
    render(reportPage());
    const table = await screen.findByRole('table', { name: 'Revenue and direct cost' });
    expect(within(table).getByText('$12,500.00')).toBeInTheDocument();
    let release: (value: unknown) => void = () => {};
    answer = () => new Promise((resolve) => { release = resolve; });
    fireEvent.change(screen.getByLabelText('From'), { target: { value: '2026-06-01' } });
    await waitFor(() => expect(callsTo(REPORT_URL)).toHaveLength(2));
    expect(screen.queryByText('$12,500.00')).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'Revenue and direct cost' })).not.toBeInTheDocument();
    expect(screen.getByText('Loading the report…')).toBeInTheDocument();
    // The details stay (F-R1).
    expect(screen.getByRole('heading', { level: 1, name: '1 · Kitchen' })).toBeInTheDocument();
    release({ status: 200, data: report({ revenue: '99.00' }) });
    expect(await screen.findByText('$99.00')).toBeInTheDocument();
  });
});

describe('F-R5 and F-R4: the summary', () => {
  it('F-R5: a failed read with no words of the server says "Could not load the summary."', async () => {
    answer = () => ({ status: 500, data: null });
    render(summaryPage());
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the summary.');
    expect(screen.queryByText('Could not load the report.')).not.toBeInTheDocument();
  });

  it('F-R4: on paper the rows card lets its table overflow, and the cells are smaller', async () => {
    render(summaryPage());
    const table = await screen.findByRole('table', { name: 'Rows' });
    // The Card is the nearest ancestor with the house card classes.
    const card = table.closest('.rounded-2xl') as HTMLElement;
    expect(card.className).toContain('overflow-hidden');
    expect(card.className).toContain('print:overflow-visible');
    const margin = within(table).getByRole('columnheader', { name: 'Margin' });
    expect(margin.className).toContain('print:text-[9px]');
    expect(margin.className).toContain('print:px-1.5');
  });
});

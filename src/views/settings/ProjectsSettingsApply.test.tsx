// Settings → Projects, "Apply to existing lines from a date" (J1c-2, R-J1C-7,
// R13c, R-J1B-5): on each account that carries a job cost category, the owner
// or the accountant applies that category to the account's posted lines from
// a date. At most 2,000 lines per call: a 409 carries the count and the screen
// asks for a later date. A closed period asks for a reason when the server
// says so. The screen says how many lines changed.
//
// Answers copied from the backend at fec4af1: project_views.py:736-771
// (APPLY_MAX_LINES 2000, too_many_lines with count), the assignment service's
// answer and reason_required (project_assignment_service.py:44-45,132-136).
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
import { ProjectsSettingsTab } from './ProjectsSettingsTab';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

const org = vi.hoisted(() => ({ activeOrgId: 'org-1', activeRole: 'owner' as string | null }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => org }));

type Config = { params?: Record<string, unknown> };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const TYPES_URL = '/api/accounting/project-types/';
const CATEGORIES_URL = '/api/accounting/projects/account-categories/';

const ON: ProjectSettings = { projects_enabled: true, projects_tracking_from: '2026-01-01', projects_on: true };
const OFF: ProjectSettings = { projects_enabled: false, projects_tracking_from: null, projects_on: false };

// AccountCategorySerializer.
const account = (code: string, name: string, category: string | null) => ({
  account_id: `a0000000-0000-4000-8000-00000000${code}`,
  code,
  name,
  type: 'expense',
  is_active: true,
  job_cost_category: category,
});
const MATERIALS = account('5010', 'Materials', 'materials');
const OFFICE = account('6100', 'Office supplies', null);
const APPLY_URL = `/api/accounting/accounts/${MATERIALS.account_id}/job-cost-category/apply/`;

const page = (results: unknown[]) => ({
  status: 200,
  data: { count: results.length, next: null, previous: null, results },
});

const refetch = vi.fn();

const renderTab = (settings: ProjectSettings = ON) => {
  const value: ProjectSettingsValue = {
    settings,
    projectsOn: settings.projects_on,
    isLoading: false,
    error: null,
    refetch,
    save: vi.fn(),
  };
  return render(
    <MemoryRouter>
      <ProjectSettingsContext.Provider value={value}>
        <ProjectsSettingsTab />
      </ProjectSettingsContext.Provider>
    </MemoryRouter>,
  );
};

const applyButton = () =>
  screen.getByRole('button', { name: 'Apply Materials to existing lines of 5010 Materials from a date' });
const applyForm = () => screen.getByRole('form', { name: 'Apply Materials to existing lines of 5010' });
const applyBodies = () => post.mock.calls.filter(([u]) => u === APPLY_URL).map(([, b]) => b);

const openAndApply = async (date = '2026-06-01') => {
  await userEvent.click(await screen.findByRole('button', {
    name: 'Apply Materials to existing lines of 5010 Materials from a date',
  }));
  fireEvent.change(within(applyForm()).getByLabelText('From date'), { target: { value: date } });
  await userEvent.click(within(applyForm()).getByRole('button', { name: 'Apply' }));
};

beforeEach(() => {
  org.activeRole = 'owner';
  get.mockReset();
  post.mockReset();
  refetch.mockReset();
  get.mockImplementation((url) => {
    if (url === TYPES_URL) return Promise.resolve(page([]));
    if (url === CATEGORIES_URL) return Promise.resolve(page([MATERIALS, OFFICE]));
    return Promise.resolve({ status: 404, data: {} });
  });
});

describe('Apply to existing lines from a date: who sees it', () => {
  it('is offered on an account with a category only, to the owner and the accountant', async () => {
    renderTab();
    expect(await screen.findByText('Office supplies')).toBeInTheDocument();
    // Manager's addition, 2026-12-27: a small secondary button, "Apply to existing lines…".
    expect(applyButton()).toHaveTextContent(/^Apply to existing lines…$/);
    expect(screen.getAllByRole('button', { name: /to existing lines of/ })).toHaveLength(1);
  });

  it('is offered to the accountant too', async () => {
    org.activeRole = 'accountant';
    renderTab();
    expect(await screen.findByText('Office supplies')).toBeInTheDocument();
    expect(applyButton()).toBeInTheDocument();
  });

  it('is not offered to a reviewer, nor while Projects is off', async () => {
    org.activeRole = 'reviewer';
    const view = renderTab();
    expect(await screen.findByText('Office supplies')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /to existing lines of/ })).not.toBeInTheDocument();
    view.unmount();

    org.activeRole = 'owner';
    renderTab(OFF);
    expect(await screen.findByText('Office supplies')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /to existing lines of/ })).not.toBeInTheDocument();
  });
});

describe('Apply to existing lines from a date: what it sends and says', () => {
  it('sends the date and says how many lines changed', async () => {
    post.mockResolvedValue({ status: 200, data: { changed: 37, unchanged: 0, period_closed_changed: 0 } });
    renderTab();
    await openAndApply();

    expect(await screen.findByRole('status')).toHaveTextContent('5010 Materials: 37 lines changed.');
    expect(applyBodies()).toEqual([{ from_date: '2026-06-01' }]);
  });

  it('says so in the singular, and when nothing needed a change', async () => {
    post.mockResolvedValueOnce({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 0 } });
    renderTab();
    await openAndApply();
    expect(await screen.findByRole('status')).toHaveTextContent('5010 Materials: 1 line changed.');

    post.mockResolvedValueOnce({ status: 200, data: { changed: 0, unchanged: 0, period_closed_changed: 0 } });
    await openAndApply('2026-07-01');
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent('5010 Materials: 0 lines changed.'),
    );
  });

  it('on 409 with a count, shows the count and asks for a later date', async () => {
    post.mockResolvedValue({
      status: 409,
      data: {
        detail: 'More than 2000 lines would change. Choose a shorter date range.',
        error_code: 'too_many_lines',
        count: 2456,
      },
    });
    renderTab();
    await openAndApply();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '2,456 lines would change, more than the 2,000 that can change at once. Choose a later date.',
    );
    // The form stays open for the later date.
    expect(within(applyForm()).getByLabelText('From date')).toHaveValue('2026-06-01');
  });

  it('asks for a reason when the server answers reason_required, and sends again with it', async () => {
    post
      .mockResolvedValueOnce({
        status: 400,
        data: { detail: 'A reason is required to change a line in a closed period.', error_code: 'reason_required' },
      })
      .mockResolvedValueOnce({ status: 200, data: { changed: 5, unchanged: 0, period_closed_changed: 2 } });
    renderTab();
    expect(await screen.findByText('Office supplies')).toBeInTheDocument();
    await openAndApply();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'A reason is required to change a line in a closed period.',
    );
    await userEvent.type(within(applyForm()).getByRole('textbox', { name: 'Reason' }), 'Year-end review');
    await userEvent.click(within(applyForm()).getByRole('button', { name: 'Apply' }));

    expect(await screen.findByRole('status')).toHaveTextContent('5010 Materials: 5 lines changed.');
    expect(applyBodies()).toEqual([
      { from_date: '2026-06-01' },
      { from_date: '2026-06-01', reason: 'Year-end review' },
    ]);
  });

  it('shows a date field error under the date', async () => {
    post.mockResolvedValue({ status: 400, data: { from_date: ['Enter a valid date.'] } });
    renderTab();
    await openAndApply();

    const field = within(applyForm()).getByLabelText('From date');
    await waitFor(() => expect(field).toHaveAccessibleDescription('Enter a valid date.'));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('on 409 projects_off, shows the turned-off message with the link', async () => {
    post.mockResolvedValue({
      status: 409,
      data: { detail: 'Projects is turned off for this organization.', error_code: 'projects_off' },
    });
    renderTab();
    await openAndApply();

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Projects is turned off. Turn it on in Settings → Projects.',
    );
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('sends once on a double click', async () => {
    let answer: (value: unknown) => void = () => {};
    post.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    renderTab();
    await userEvent.click(await screen.findByRole('button', {
      name: 'Apply Materials to existing lines of 5010 Materials from a date',
    }));
    fireEvent.change(within(applyForm()).getByLabelText('From date'), { target: { value: '2026-06-01' } });
    const apply = within(applyForm()).getByRole('button', { name: 'Apply' });
    fireEvent.click(apply);
    fireEvent.click(apply);
    answer({ status: 200, data: { changed: 3, unchanged: 0, period_closed_changed: 0 } });

    expect(await screen.findByRole('status')).toHaveTextContent('5010 Materials: 3 lines changed.');
    expect(applyBodies()).toHaveLength(1);
  });

  it('cannot be sent without a date', async () => {
    renderTab();
    await userEvent.click(await screen.findByRole('button', {
      name: 'Apply Materials to existing lines of 5010 Materials from a date',
    }));
    expect(within(applyForm()).getByRole('button', { name: 'Apply' })).toBeDisabled();
  });
});

// J1c-3a commit 1 (AM-431 rulings 2 and 3): F6, the ruled words; F11, focus.
describe('Apply to existing lines from a date: J1c-3a fixes', () => {
  it('F6: says, in the ruled words, that lines from that date with another category or "Not a job cost" get the category too', async () => {
    renderTab();
    await userEvent.click(await screen.findByRole('button', {
      name: 'Apply Materials to existing lines of 5010 Materials from a date',
    }));
    const words = within(applyForm()).getByText(/^Apply Materials to the posted lines/);
    expect(words.textContent?.replace(/\s+/g, ' ')).toBe(
      'Apply Materials to the posted lines of 5010 Materials from a date. ' +
        "Lines from that date that already have another category, or 'Not a job cost', get Materials too. " +
        'Lines before that date keep what they have.',
    );
  });

  it('F11: moves focus to the Reason field when it appears, and to the message after a success', async () => {
    post
      .mockResolvedValueOnce({
        status: 400,
        data: { detail: 'A reason is required to change a line in a closed period.', error_code: 'reason_required' },
      })
      .mockResolvedValueOnce({ status: 200, data: { changed: 5, unchanged: 0, period_closed_changed: 2 } });
    renderTab();
    expect(await screen.findByText('Office supplies')).toBeInTheDocument();
    await openAndApply();

    const reason = await within(applyForm()).findByRole('textbox', { name: 'Reason' });
    await waitFor(() => expect(reason).toHaveFocus());
    await userEvent.type(reason, 'Year-end review');
    await userEvent.click(within(applyForm()).getByRole('button', { name: 'Apply' }));

    const status = await screen.findByRole('status');
    await waitFor(() => expect(status).toHaveFocus());
  });
});

// Settings → Projects: Manager's addition, 2026-12-27. "Apply to existing
// lines…" is a small secondary button; its form opens directly under the row
// it belongs to, inside the list, with the focus in its date field, and Close
// gives the focus back. Only one form is open at a time. The "saved as …"
// message and a refusal of the select stand at the row that was changed,
// announced (role="status"). In the job types card a refusal stands under its
// row, or by the add form. The list has more than one page here, so the
// pager is on the screen: nothing of a row stands under it.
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
const patch = api.patch as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const TYPES_URL = '/api/accounting/project-types/';
const CATEGORIES_URL = '/api/accounting/projects/account-categories/';
const ON: ProjectSettings = { projects_enabled: true, projects_tracking_from: '2026-01-01', projects_on: true };

const account = (code: string, name: string, category: string | null) => ({
  account_id: `a0000000-0000-4000-8000-00000000${code}`,
  code,
  name,
  type: 'expense',
  is_active: true,
  job_cost_category: category,
});
const MATERIALS = account('5010', 'Materials', 'materials');
const LABOUR = account('5200', 'Site labour', 'labour');
const OFFICE = account('6100', 'Office supplies', null);
const jobType = (n: number, name: string) => ({
  id: `0b0e1c7e-3f0a-4f6e-9a55-00000000000${n}`,
  name,
  archived: false,
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-01T10:00:00Z',
});
const RENOVATION = jobType(1, 'Renovation');
const NEW_BUILD = jobType(2, 'New build');

// 75 rows on the server, the first page here: the pager is shown.
const page = (results: unknown[]) => ({
  status: 200,
  data: { count: 75, next: 'http://testserver/next', previous: null, results },
});

const renderTab = () => {
  const value: ProjectSettingsValue = {
    settings: ON,
    projectsOn: true,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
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

const applyButton = (code: string, name: string, label: string) =>
  screen.getByRole('button', { name: `Apply ${label} to existing lines of ${code} ${name} from a date` });
const materialsButton = () => applyButton('5010', 'Materials', 'Materials');
const labourButton = () => applyButton('5200', 'Site labour', 'Labour');
// The row a control stands in (TableRow: the grid with its own columns).
const rowOf = (el: HTMLElement) => el.closest('[style*="grid-template-columns"]') as HTMLElement;
const pagerOf = (card: HTMLElement) => within(card).getByText('1–50 of 75');
const after = (a: Node, b: Node) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

beforeEach(() => {
  org.activeRole = 'owner';
  get.mockReset();
  post.mockReset();
  patch.mockReset();
  get.mockImplementation((url) => {
    if (url === TYPES_URL) return Promise.resolve(page([RENOVATION, NEW_BUILD]));
    if (url === CATEGORIES_URL) return Promise.resolve(page([MATERIALS, LABOUR, OFFICE]));
    return Promise.resolve({ status: 404, data: {} });
  });
});

describe('"Apply to existing lines…" is a button, and its form opens under its row', () => {
  it('is a small secondary button with the words "Apply to existing lines…", 44 px high on a phone', async () => {
    renderTab();
    expect(await screen.findByText('Office supplies')).toBeInTheDocument();
    const button = materialsButton();
    expect(button.tagName).toBe('BUTTON');
    expect(button).toHaveAttribute('type', 'button');
    expect(button.closest('a')).toBeNull();
    expect(button).toHaveTextContent(/^Apply to existing lines…$/);
    // The house secondary button (border, rounded), not link styling.
    expect(button.className).toMatch(/\brounded-lg\b/);
    expect(button.className).toMatch(/\bborder\b/);
    expect(button.className).not.toMatch(/\bunderline\b/);
    // At least 44 px high below the sm breakpoint (375 px).
    expect(button.className).toMatch(/(^|\s)min-h-11(\s|$)/);
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('opens the form directly after its row, inside the list, above the pager; the date field has the focus', async () => {
    renderTab();
    expect(await screen.findByText('Office supplies')).toBeInTheDocument();
    await userEvent.click(materialsButton());
    const form = screen.getByRole('form', { name: 'Apply Materials to existing lines of 5010' });
    const row = rowOf(materialsButton());
    expect(row.nextElementSibling).not.toBeNull();
    expect(row.nextElementSibling?.contains(form)).toBe(true);
    // Inside the list that scrolls sideways, before the next row.
    expect(form.closest('.overflow-x-auto')).not.toBeNull();
    expect(after(form, rowOf(labourButton()))).toBe(true);
    // Not under the pager.
    const categories = screen.getByText('Job cost category by account').parentElement!.parentElement!;
    expect(after(form, pagerOf(categories))).toBe(true);
    expect(within(form).getByLabelText('From date')).toHaveFocus();
    expect(materialsButton()).toHaveAttribute('aria-expanded', 'true');
  });

  it('pins the form to the visible width of the list (no sideways scroll at 375 px)', async () => {
    renderTab();
    expect(await screen.findByText('Office supplies')).toBeInTheDocument();
    await userEvent.click(materialsButton());
    const panel = screen.getByRole('form', { name: 'Apply Materials to existing lines of 5010' }).closest('[data-row-panel]');
    expect(panel).not.toBeNull();
    expect(panel!.className.split(' ')).toEqual(expect.arrayContaining(['sticky', 'left-0', 'w-[100cqw]']));
    // The 100cqw is the width of the box around the list.
    expect(panel!.closest('.\\@container')).not.toBeNull();
  });

  it('Close gives the focus back to the button; only one form is open at a time', async () => {
    renderTab();
    expect(await screen.findByText('Office supplies')).toBeInTheDocument();
    await userEvent.click(materialsButton());
    await userEvent.click(labourButton());
    expect(screen.getAllByRole('form', { name: /to existing lines of/ })).toHaveLength(1);
    const form = screen.getByRole('form', { name: 'Apply Labour to existing lines of 5200' });
    expect(rowOf(labourButton()).nextElementSibling?.contains(form)).toBe(true);
    expect(within(form).getByLabelText('From date')).toHaveFocus();
    await userEvent.click(within(form).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('form', { name: /to existing lines of/ })).toBeNull();
    expect(labourButton()).toHaveFocus();
  });

  it('its answer and its refusal stand in the form under the row', async () => {
    post
      .mockResolvedValueOnce({ status: 400, data: { from_date: ['Date has wrong format.'] } })
      .mockResolvedValueOnce({
        status: 409,
        data: { detail: 'Projects is turned off for this organization.', error_code: 'refused_here' },
      })
      .mockResolvedValueOnce({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 0 } });
    renderTab();
    expect(await screen.findByText('Office supplies')).toBeInTheDocument();
    await userEvent.click(materialsButton());
    const form = screen.getByRole('form', { name: 'Apply Materials to existing lines of 5010' });
    const panel = rowOf(materialsButton()).nextElementSibling as HTMLElement;
    expect(panel?.contains(form)).toBe(true);
    fireEvent.change(within(form).getByLabelText('From date'), { target: { value: '2026-06-01' } });
    await userEvent.click(within(form).getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(within(form).getByLabelText('From date')).toHaveAccessibleDescription('Date has wrong format.'));
    await userEvent.click(within(form).getByRole('button', { name: 'Apply' }));
    expect(await within(panel).findByRole('alert')).toHaveTextContent('Projects is turned off for this organization.');
    await userEvent.click(within(form).getByRole('button', { name: 'Apply' }));
    expect(await within(panel).findByRole('status')).toHaveTextContent('5010 Materials: 1 line changed.');
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });
});

describe('the "saved as …" message and a refusal of the select stand at the row that was changed', () => {
  it('"saved as …" stands right after the changed row, announced', async () => {
    patch.mockResolvedValue({
      status: 200,
      data: { id: OFFICE.account_id, code: '6100', job_cost_category: 'labour', posted_lines_not_affected: 3 },
    });
    renderTab();
    const select = await screen.findByLabelText('Job cost category for 6100 Office supplies');
    await userEvent.selectOptions(select, 'labour');
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('6100 saved as Labour. Posted lines not affected: 3.');
    const row = rowOf(screen.getByLabelText('Job cost category for 6100 Office supplies'));
    expect(row.nextElementSibling?.contains(status)).toBe(true);
    expect(rowOf(screen.getByLabelText('Job cost category for 5010 Materials')).nextElementSibling?.contains(status)).toBe(false);
  });

  it('a refusal of the select stands right after its row, announced', async () => {
    patch.mockResolvedValue({
      status: 400,
      data: { detail: 'This account cannot carry a job cost category.', error_code: 'not_categorizable' },
    });
    renderTab();
    const select = await screen.findByLabelText('Job cost category for 5200 Site labour');
    await userEvent.selectOptions(select, 'materials');
    const status = await screen.findByRole('status');
    expect(status).toHaveTextContent('This account cannot carry a job cost category.');
    expect(rowOf(screen.getByLabelText('Job cost category for 5200 Site labour')).nextElementSibling?.contains(status)).toBe(true);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('job types: a refusal stands where it was asked for', () => {
  it('a refused rename stands right after its row, not above the list', async () => {
    patch.mockResolvedValue({
      status: 409,
      data: { detail: 'This job type is in use elsewhere.', error_code: 'refused_here' },
    });
    renderTab();
    await screen.findByText('New build');
    await userEvent.click(screen.getByRole('button', { name: 'Rename New build' }));
    const input = screen.getByLabelText('New name for New build');
    await userEvent.clear(input);
    await userEvent.type(input, 'Builds');
    await userEvent.click(screen.getByRole('button', { name: 'Save name' }));
    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent('This job type is in use elsewhere.');
    expect(rowOf(input).nextElementSibling?.contains(banner)).toBe(true);
  });

  it('a refused archive stands right after its row', async () => {
    post.mockResolvedValue({ status: 409, data: { detail: 'Could not archive it now.', error_code: 'refused_here' } });
    renderTab();
    await screen.findByText('Renovation');
    await userEvent.click(screen.getByRole('button', { name: 'Archive Renovation' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm archive' }));
    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent('Could not archive it now.');
    const row = rowOf(screen.getByText('Renovation'));
    expect(row.nextElementSibling?.contains(banner)).toBe(true);
  });

  it('a refused add stands by the add form, after the pager', async () => {
    post.mockResolvedValue({ status: 409, data: { detail: 'A job type with this name already exists.', error_code: 'duplicate_name' } });
    renderTab();
    await screen.findByText('Renovation');
    await userEvent.type(screen.getByLabelText('New job type'), 'renovation');
    await userEvent.click(screen.getByRole('button', { name: 'Add job type' }));
    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent('A job type with this name already exists.');
    const types = screen.getByText('Your own names for the kinds of job you do.').parentElement!;
    expect(after(pagerOf(types), banner)).toBe(true);
    expect(banner.nextElementSibling?.contains(screen.getByLabelText('New job type'))).toBe(true);
  });
});

describe('R-16 (AM-482 B 3): an apply answer outlives a change of page', () => {
  it('the page changes while the apply is on its way: its answer is shown, and back on page 1 it stands at its row', async () => {
    const SECOND = account('7100', 'Fuel', 'equipment');
    get.mockImplementation((url, config) => {
      if (url === TYPES_URL) return Promise.resolve(page([RENOVATION, NEW_BUILD]));
      if (url === CATEGORIES_URL) {
        return Promise.resolve(config?.params?.page === 2
          ? { status: 200, data: { count: 75, next: null, previous: 'http://testserver/prev', results: [SECOND] } }
          : page([MATERIALS, LABOUR, OFFICE]));
      }
      return Promise.resolve({ status: 404, data: {} });
    });
    let answer: (value: unknown) => void = () => {};
    post.mockReturnValueOnce(new Promise((resolve) => {
      answer = resolve;
    }));
    renderTab();
    expect(await screen.findByText('Office supplies')).toBeInTheDocument();
    await userEvent.click(materialsButton());
    const form = screen.getByRole('form', { name: 'Apply Materials to existing lines of 5010' });
    fireEvent.change(within(form).getByLabelText('From date'), { target: { value: '2026-06-01' } });
    await userEvent.click(within(form).getByRole('button', { name: 'Apply' }));
    const materialsRow = rowOf(materialsButton());
    const next = screen.getAllByRole('button', { name: 'Next' }).find((b) => after(materialsRow, b))!;
    await userEvent.click(next);
    expect(await screen.findByText('Fuel')).toBeInTheDocument();
    expect(screen.queryByText('Office supplies')).toBeNull();
    answer({ status: 200, data: { changed: 12, unchanged: 0, period_closed_changed: 0 } });
    expect(await screen.findByRole('status')).toHaveTextContent('5010 Materials: 12 lines changed.');
    const previous = screen.getAllByRole('button', { name: 'Previous' }).find((b) => !(b as HTMLButtonElement).disabled)!;
    await userEvent.click(previous);
    expect(await screen.findByText('Office supplies')).toBeInTheDocument();
    const panel = rowOf(materialsButton()).nextElementSibling as HTMLElement;
    expect(within(panel).getByRole('status')).toHaveTextContent('5010 Materials: 12 lines changed.');
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(post).toHaveBeenCalledTimes(1);
  });
});

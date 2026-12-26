// useUnassignedLines (J1c-2, R-J1C-7): the Unassigned queue read, the bulk
// assign write and the "apply a category from a date" write. Client lane only.
// Fixtures copied from the backend at fec4af1: project_queries.queue_row
// (project_queries.py:259-278), the assignment service's answer
// (project_assignment_service.py:132-136).
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import {
  APPLY_MAX_LINES,
  ASSIGN_URL,
  MAX_ASSIGN_LINES,
  UNASSIGNED_URL,
  applyCategoryFromDate,
  assignLines,
  useUnassignedLines,
} from './useUnassignedLines';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

type Config = { params?: Record<string, unknown> };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

// project_queries.queue_row
const ROW = {
  line_id: '9d3c0a52-0000-4000-8000-000000000001',
  entry_id: '7e1f6b10-0000-4000-8000-000000000001',
  entry_number: 'JE-0068',
  entry_date: '2026-11-03',
  entry_description: 'Lumber for the kitchen',
  entry_source: 'ai',
  counterparty_name: 'Home Depot',
  source_document_id: 41,
  account_code: '5010',
  account_name: 'Materials',
  account_type: 'expense',
  debit: '120.00',
  credit: '0.00',
  job_cost_category: 'materials',
};

beforeEach(() => {
  get.mockReset();
  post.mockReset();
});

describe('useUnassignedLines', () => {
  it('reads the queue with the page and page size, and gives its rows and count', async () => {
    get.mockResolvedValue({ status: 200, data: { count: 61, next: 'x', previous: null, results: [ROW] } });
    const { result } = renderHook(() => useUnassignedLines());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(UNASSIGNED_URL).toBe('/api/accounting/projects/unassigned/');
    expect(get).toHaveBeenCalledWith(UNASSIGNED_URL, { params: { page: 1, page_size: 50 } });
    expect(result.current.items).toEqual([ROW]);
    expect(result.current.count).toBe(61);
    expect(result.current.code).toBeNull();
    expect(result.current.error).toBeNull();

    act(() => result.current.setPage(2));
    await waitFor(() =>
      expect(get).toHaveBeenLastCalledWith(UNASSIGNED_URL, { params: { page: 2, page_size: 50 } }),
    );
  });

  it('keeps the machine code of a refused read: 409 projects_off', async () => {
    get.mockResolvedValue({
      status: 409,
      data: { detail: 'Projects is turned off for this organization.', error_code: 'projects_off' },
    });
    const { result } = renderHook(() => useUnassignedLines());

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.code).toBe('projects_off');
    expect(result.current.error).toBe('Projects is turned off for this organization.');
    expect(result.current.items).toEqual([]);
    expect(result.current.count).toBe(0);
  });

  it('reads nothing while it is not enabled', async () => {
    const { result } = renderHook(() => useUnassignedLines(false));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(get).not.toHaveBeenCalled();
  });
});

describe('the two writes', () => {
  it('posts the bulk assign body as given, to projects/assign/', async () => {
    post.mockResolvedValue({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 0 } });
    const body = { line_ids: [ROW.line_id], project_id: 'p-1' };
    const res = await assignLines(body);

    expect(ASSIGN_URL).toBe('/api/accounting/projects/assign/');
    expect(post).toHaveBeenCalledWith(ASSIGN_URL, body);
    expect(res).toEqual({ status: 200, data: { changed: 1, unchanged: 0, period_closed_changed: 0 } });
  });

  it('posts the apply-from-date body to the account route', async () => {
    post.mockResolvedValue({ status: 200, data: { changed: 4, unchanged: 0, period_closed_changed: 0 } });
    await applyCategoryFromDate('acc-1', { from_date: '2026-06-01' });

    expect(post).toHaveBeenCalledWith('/api/accounting/accounts/acc-1/job-cost-category/apply/', {
      from_date: '2026-06-01',
    });
  });

  it('states the two caps of the server', () => {
    expect(MAX_ASSIGN_LINES).toBe(200);
    expect(APPLY_MAX_LINES).toBe(2000);
  });
});

// useProjectPicker (J1c-2, D-J1B-4, R-J1C-7): the projects a line or a document
// may be given — active, on hold or completed; never archived. Client lane only.
// Fixtures: ProjectSerializer (project_serializers.py:57-78).
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { projectOptionLabel, useProjectPicker } from './useProjectPicker';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn() } }));

type Config = { params?: Record<string, unknown> };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;

const project = (n: number, status: string, name = `Job ${n}`) => ({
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

const page = (results: unknown[], count = results.length) => ({
  status: 200,
  data: { count, next: null, previous: null, results },
});

beforeEach(() => {
  get.mockReset();
});

describe('useProjectPicker', () => {
  it('reads one page of 200 and offers active, on hold and completed projects, never archived', async () => {
    get.mockResolvedValue(
      page([project(1, 'active'), project(2, 'on_hold'), project(3, 'completed'), project(4, 'archived')]),
    );
    const { result } = renderHook(() => useProjectPicker(true));

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(get).toHaveBeenCalledWith('/api/accounting/projects/', { params: { page_size: 200 } });
    expect(result.current.projects.map((p) => p.number)).toEqual([1, 2, 3]);
    expect(result.current.truncated).toBe(false);
    expect(result.current.error).toBeNull();
  });

  it('says when there are more projects than the one page read', async () => {
    get.mockResolvedValue(page([project(1, 'active')], 201));
    const { result } = renderHook(() => useProjectPicker(true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.truncated).toBe(true);
  });

  it('offers nothing and carries the server reason when the read is refused', async () => {
    get.mockResolvedValue({ status: 403, data: { detail: 'Not available on your plan.' } });
    const { result } = renderHook(() => useProjectPicker(true));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.projects).toEqual([]);
    expect(result.current.error).toBe('Not available on your plan.');
  });

  it('reads nothing while it is not enabled', async () => {
    const { result } = renderHook(() => useProjectPicker(false));
    expect(result.current.projects).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    expect(get).not.toHaveBeenCalled();
  });

  it('labels a project by its number and name, and says when it is not active', () => {
    expect(projectOptionLabel({ id: 'a', number: 1, name: 'Kitchen', status: 'active' })).toBe('1 · Kitchen');
    expect(projectOptionLabel({ id: 'b', number: 2, name: 'Deck', status: 'on_hold' })).toBe(
      '2 · Deck (on hold)',
    );
    expect(projectOptionLabel({ id: 'c', number: 3, name: 'Shed', status: 'completed' })).toBe(
      '3 · Shed (completed)',
    );
  });
});

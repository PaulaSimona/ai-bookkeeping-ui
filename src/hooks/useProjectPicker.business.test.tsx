// useProjectPicker per business (J1c-3a commit 1, AM-431 ruling 2, F4): the
// list is read for the business that is active now, read again when it
// changes, and the first business's projects are never offered under another,
// not even for the one render before the new answer.
// Fixtures: ProjectSerializer (project_serializers.py:57-78).
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { useProjectPicker } from './useProjectPicker';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn() } }));

const org = vi.hoisted(() => ({ activeOrgId: 'org-1' as string | null, activeRole: 'owner' }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => org,
  useOptionalOrgContext: () => org,
}));

type Config = { params?: Record<string, unknown> };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;

const project = (n: number, name: string) => ({
  id: `5a1d2f1c-0000-4000-8000-00000000000${n}`, number: n, reference: '', name,
  customer_id: null, customer_name: null, project_type_id: null, project_type_name: null,
  status: 'active', start_date: null, end_date: null,
  created_at: '2026-11-01T10:00:00Z', updated_at: '2026-11-01T10:00:00Z',
});
const page = (results: unknown[]) => ({ status: 200, data: { count: results.length, next: null, previous: null, results } });

beforeEach(() => {
  org.activeOrgId = 'org-1';
  get.mockReset();
});

describe('useProjectPicker: one list per business', () => {
  it('reads again when the business changes and never offers the first one\'s projects under the second', async () => {
    const answers: Record<string, (v: unknown) => void> = {};
    get.mockImplementation(
      () => new Promise((resolve) => { answers[org.activeOrgId as string] = resolve; }),
    );
    const { result, rerender } = renderHook(() => useProjectPicker(true));
    answers['org-1'](page([project(1, 'Kitchen')]));
    await waitFor(() => expect(result.current.projects.map((p) => p.name)).toEqual(['Kitchen']));

    org.activeOrgId = 'org-2';
    rerender();
    expect(result.current.projects).toEqual([]);
    expect(result.current.isLoading).toBe(true);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    answers['org-2'](page([project(7, 'Barn')]));
    await waitFor(() => expect(result.current.projects.map((p) => p.name)).toEqual(['Barn']));
  });

  it('drops a late answer of the first business after a switch', async () => {
    const answers: ((v: unknown) => void)[] = [];
    get.mockImplementation(() => new Promise((resolve) => { answers.push(resolve); }));
    const { result, rerender } = renderHook(() => useProjectPicker(true));
    org.activeOrgId = 'org-2';
    rerender();
    await waitFor(() => expect(answers).toHaveLength(2));
    answers[1](page([project(7, 'Barn')]));
    await waitFor(() => expect(result.current.projects.map((p) => p.name)).toEqual(['Barn']));
    answers[0](page([project(1, 'Kitchen')]));
    await new Promise((r) => setTimeout(r, 0));
    expect(result.current.projects.map((p) => p.name)).toEqual(['Barn']);
  });
});

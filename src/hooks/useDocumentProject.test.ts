// setDocumentProject (J1c-2, D-J1C-4): PATCH documents/<id>/project/ with
// exactly {project_id} (DocumentProjectSerializer, project_serializers.py:163-165).
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { documentProjectUrl, setDocumentProject } from './useDocumentProject';

vi.mock('@/utils/api', () => ({ default: { patch: vi.fn() } }));

const patch = api.patch as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

beforeEach(() => {
  patch.mockReset();
});

describe('setDocumentProject', () => {
  it('sends the project id, or null to clear it, and returns the answer', async () => {
    patch.mockResolvedValue({ status: 200, data: { document_id: 41, project_id: 'p-1', project_name: 'Kitchen' } });

    expect(documentProjectUrl(41)).toBe('/api/accounting/documents/41/project/');
    const res = await setDocumentProject(41, 'p-1');
    expect(patch).toHaveBeenLastCalledWith('/api/accounting/documents/41/project/', { project_id: 'p-1' });
    expect(res).toEqual({ status: 200, data: { document_id: 41, project_id: 'p-1', project_name: 'Kitchen' } });

    await setDocumentProject(41, null);
    expect(patch).toHaveBeenLastCalledWith('/api/accounting/documents/41/project/', { project_id: null });
  });
});

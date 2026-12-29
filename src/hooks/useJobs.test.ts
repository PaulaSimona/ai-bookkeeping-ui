// CON-4U — useJobs.ts without a screen: each body built from its own keys
// (an unknown key is refused by the server), the hand-over of an acceptance
// (one business, one project, taken once), and the job of a project found by
// its exact number (27-1 is not 27-10).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findProjectJob, handJobOver, only, ACCEPT_KEYS, PATCH_KEYS, CLOSE_KEYS, takeJobHanded, type Handed } from './useJobs';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const get = api.get as unknown as ReturnType<typeof vi.fn>;

const handed = (projectId: string): Handed => ({ job: { id: 'j1', job_number: '26-001', project_id: projectId } as never, notes: [], email: null, afterLost: false });

describe('the bodies', () => {
  it('keep only the keys of AcceptInput, JobPatchInput and CloseInput', () => {
    expect(only({ version_no: 1, job_name: 'x', amount: 2 } as never, ACCEPT_KEYS)).toEqual({ version_no: 1 });
    expect(only({ crew_id: null, status: 'open' } as never, PATCH_KEYS)).toEqual({ crew_id: null });
    expect(only({ reason: 'finished', confirm_open: true, force: true } as never, CLOSE_KEYS)).toEqual({ reason: 'finished', confirm_open: true });
  });
});

describe('the hand-over', () => {
  beforeEach(() => {
    takeJobHanded('org-1', 'p1');
    takeJobHanded('org-2', 'p1');
  });
  it('is taken once, for its business and its project', () => {
    handJobOver('org-1', handed('p1'));
    expect(takeJobHanded('org-1', 'p2')).toBeNull();
    expect(takeJobHanded('org-1', 'p1')?.job.job_number).toBe('26-001');
    expect(takeJobHanded('org-1', 'p1')).toBeNull();
  });
  it('another business never takes it, and it is gone after', () => {
    handJobOver('org-1', handed('p1'));
    expect(takeJobHanded('org-2', 'p1')).toBeNull();
    expect(takeJobHanded('org-1', 'p1')).toBeNull();
  });
});

describe('the job of a project', () => {
  let calls: (string | undefined)[] = [];
  beforeEach(() => {
    get.mockReset();
    calls = [];
  });
  const row = (id: string, job_number: string) => ({ id, job_number });
  it('takes the row whose number is exactly the reference (27-1 is not 27-10), then checks its project', async () => {
    get.mockImplementation(async (url?: string) => {
      calls.push(url);
      if (typeof url !== 'string') return undefined;
      if (url.endsWith('/construction/jobs/')) return { status: 200, data: { count: 2, next: null, results: [row('j10', '27-10'), row('j1', '27-1')] } };
      if (url.endsWith('/construction/jobs/j1/')) return { status: 200, data: { id: 'j1', job_number: '27-1', project_id: 'p1' } };
      return { status: 404, data: { detail: 'Not found.' } };
    });
    const found = await findProjectJob('27-1', 'p1', () => true);
    expect(found && 'job' in found ? found.job.id : found).toBe('j1');
    expect(calls).toEqual(['/api/accounting/construction/jobs/', '/api/accounting/construction/jobs/j1/']);
  });
  it('a number of another project, or part of one, is no job of this project', async () => {
    get.mockImplementation(async (url?: string) => {
      calls.push(url);
      if (typeof url !== 'string') return undefined;
      if (url.endsWith('/construction/jobs/')) return { status: 200, data: { count: 1, next: null, results: [row('j10', '27-10')] } };
      if (url.endsWith('/construction/jobs/j1/')) return { status: 200, data: { id: 'j1', job_number: '27-1', project_id: 'p9' } };
      return { status: 404, data: { detail: 'Not found.' } };
    });
    expect(await findProjectJob('27-1', 'p1', () => true)).toEqual({ none: true });
    get.mockImplementation(async (url?: string) => {
      calls.push(url);
      if (typeof url !== 'string') return undefined;
      if (url.endsWith('/construction/jobs/')) return { status: 200, data: { count: 1, next: null, results: [row('j1', '27-1')] } };
      return { status: 200, data: { id: 'j1', job_number: '27-1', project_id: 'p9' } };
    });
    expect(await findProjectJob('27-1', 'p1', () => true)).toEqual({ none: true });
  });
  it('a reference typed by hand that is no job number asks nothing; a failed read says so', async () => {
    expect(await findProjectJob('', 'p1', () => true)).toEqual({ none: true });
    expect(get).not.toHaveBeenCalled();
    get.mockResolvedValue({ status: 500, data: {} });
    expect(await findProjectJob('27-1', 'p1', () => true)).toEqual({ failed: true });
  });
});

// CON-7U — DENY: the project's page as it was before CON-7U for everyone but
// the owner with construction on and a job (the accountant, the reviewer,
// a role this screen does not know, construction off, a project without a
// job): its words byte for byte, its markup (sha256) and every request.
// The literals were taken from origin/main 4b8120f (this file passes there
// too: that is the proof that nothing changed for them).
import { act, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import api from '@/utils/api';
import { renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: JobWired;
let maple: ReturnType<typeof seedMapleJob>;
const CLIENT = 'c11e0000-0000-4000-8000-0000000000cc';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-30T18:00:00Z'));
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireJobs(mock, () => h.org.activeOrgId);
  maple = seedMapleJob(w, 'org-1');
  w.cs.today = '2026-12-30';
  w.es.of('org-1').clients.push({ id: CLIENT, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const accept = () => {
  const est = maple.e;
  const res = w.js.accept(est.id, {
    version_no: est.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
    start_date: '2026-12-01', crew_id: maple.crew!.id, foreman_id: maple.dave!.id, superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id,
  });
  expect(res.status).toBe(201);
  return w.js.of('org-1').jobs.at(-1)!;
};
// The project's id comes from a counter of the stand-in: written PROJECT.
const plain = (s: string) => s.replace(/pr0j0000-0000-4000-8000-[0-9a-f]{12}/g, 'PROJECT');
const seen = async (path: string) => {
  renderJobs({ path });
  await screen.findByRole('heading', { level: 1 });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 120));
  });
  // The page's own markup: the test router's location outputs and its hidden Back/Forward buttons are left out.
  const page = document.body.cloneNode(true) as HTMLElement;
  page.querySelectorAll('[data-testid="location"],[data-testid="navtype"],[data-testid^="browser-"]').forEach((n) => n.remove());
  const html = plain(page.innerHTML.replace(/:r[0-9a-z]+:/g, ':r:'));
  const calls = Object.entries(api as unknown as Record<string, { mock: { calls: unknown[][] } }>).flatMap(([m, fn]) => fn.mock.calls.map((c) => `${m} ${plain(String(c[0]))}`));
  return { text: plain(document.body.textContent ?? ''), sha: createHash('sha256').update(html).digest('hex'), calls };
};

const REPORT =
  'FromToFrom Jan 1, 2026 to Dec 30, 2026Revenue and direct costRevenue$0.00Direct costNo direct cost between these dates.Total direct cost$0.00Gross margin$0.00Held for this job (not yet cost)As at Dec 30, 2026Nothing is held for this job on this date.About these figuresRevenue and direct cost are the posted revenue and expense lines given to this project and dated within the window. A reversed entry and its reversal are both counted, on their own dates, and net to zero.Direct cost is every expense line given to a project, grouped by the job-cost category stored on each line — not by the account\'s default category today.Amounts held for this job are the balances of the asset, liability and equity lines given to this project, as at the end date of the window; the start date does not apply to them. They are not costs and are not part of the margin.Inventory is not valued and no percent complete is calculated: materials on hand, work in progress and deposits stay under the held heading until an entry moves them to revenue or expense.A held balance on the unusual side for its account is flagged: check classification.Year-end closing entries, and the entries that reverse them, are left out.Reassigned after close counts the changes to a line\'s project or category made after its period was closed, by entry date within the window; the first 50 are listed./accounting/projects/PROJECTPOP';
const MAPLE = (edit: boolean) => `← Projects1 · Maple St warehouse floor${edit ? 'Edit' : ''}Number1Reference26-001CustomerHarbourview Property GroupJob type—StatusActiveDatesDec 1, 2026 – —${REPORT}`;
const REPORT_GET = 'get /api/accounting/projects/PROJECT/report/';

describe('DENY: the project\'s page as before CON-7U', () => {
  const cases: [string, string, boolean, string][] = [
    ['accountant', 'accountant', true, 'c401612561731c26e8e92dd7251a769a5958f50d7cd577d70c2486c1cae9a40a'],
    ['reviewer', 'reviewer', false, 'ff98e9fb688ceddee0eab4b4f4a36c6bd9dcec385ec230598b53361951f54a87'],
    ['a role this screen does not know ("staff")', 'staff', false, 'ff98e9fb688ceddee0eab4b4f4a36c6bd9dcec385ec230598b53361951f54a87'],
  ];
  for (const [name, role, edit, sha] of cases) {
    it(`${name}: the words, the markup and the one request of today`, async () => {
      const job = accept();
      h.org.activeRole = role;
      const got = await seen(`/accounting/projects/${job.project.id}`);
      expect(got.text).toBe(MAPLE(edit));
      expect(got.sha).toBe(sha);
      expect(got.calls).toEqual([REPORT_GET]);
    });
  }

  it('construction off: the words, the markup; the settings read once and nothing else', async () => {
    const job = accept();
    w.cs.orgs['org-1'].settings = { available: true, enabled: false };
    const got = await seen(`/accounting/projects/${job.project.id}`);
    expect(got.text).toBe(MAPLE(true));
    expect(got.sha).toBe('c401612561731c26e8e92dd7251a769a5958f50d7cd577d70c2486c1cae9a40a');
    expect(got.calls).toEqual([REPORT_GET, 'get /api/accounting/construction/settings/']);
  });

  it('a project without a job: the words, the markup; the search and no other request (no preview, no days)', async () => {
    accept();
    const p = w.js.seedProject('org-1', { reference: 'WAREHOUSE', name: 'Warehouse fit-out' });
    const got = await seen(`/accounting/projects/${p.id}`);
    expect(got.text).toBe(`← Projects2 · Warehouse fit-outEditNumber2ReferenceWAREHOUSECustomer—Job type—StatusActiveDates— – —${REPORT}`);
    expect(got.sha).toBe('9ccb7a7f8cfddcd1c7d845ec83a1d86017102f81b8b4dfc3ed6d1e3394475f5e');
    expect(got.calls).toEqual([REPORT_GET, 'get /api/accounting/construction/settings/', 'get /api/accounting/construction/jobs/']);
  });
});

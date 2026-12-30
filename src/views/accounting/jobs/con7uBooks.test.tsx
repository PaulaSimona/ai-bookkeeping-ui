// CON-7U commit 3 — the books' page of a draft made from a job (AM-551 C 5,
// D, F). DENY first: an invoice without a project, a draft of the project
// made by hand, an issued progress invoice, the accountant, construction off,
// the reads failing, another business chosen meanwhile — the page as today,
// and no read where none is due. Then a progress draft: the project and the
// holdback with "Change the quantities on the job's page." (to the job's
// invoices); after "Make the draft": "Your draft is ready…", and the job's
// days when the books have no term for them.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, DROPPED, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: JobWired;
let maple: ReturnType<typeof seedMapleJob>;
const CLIENT = 'c11e0000-0000-4000-8000-0000000000cc';
const READY = 'Your draft is ready. Check it, then press Issue.';
const CHANGE = "Change the quantities on the job's page.";

beforeEach(() => {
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
  vi.restoreAllMocks();
});

const settle = (ms = 120) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const accept = (): StubJob => {
  const est = maple.e;
  const res = w.js.accept(est.id, {
    version_no: est.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
    start_date: '2026-12-28', crew_id: maple.crew!.id, foreman_id: maple.dave!.id, superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id,
  });
  expect(res.status).toBe(201);
  w.js.foremanLink = 'used';
  return w.js.of('org-1').jobs.at(-1)!;
};
const draftOf = (job: StubJob) => {
  const res = w.ps.make('org-1', job, { client_key: 'k-1', quantities: [{ job_item_id: String(job.items[0].id), quantity: '40' }] });
  expect(res.status).toBe(201);
  return (res.data as { id: string }).id;
};
const openBooks = async (invoiceId: string) => {
  const view = renderJobs({ path: `/accounting/invoices/${invoiceId}`, books: true });
  await screen.findByText('Customer');
  await settle();
  return view;
};
// The reads of the job's side made by the books' page.
const jobReads = () => w.sent().filter((s) => s.startsWith('GET /projects/') || s.includes('/construction/jobs') || s.includes('/progress-invoice/'));
const projectBox = () => screen.queryByText('Project')?.closest('div.grid') as HTMLElement | null;

describe('DENY: the books\' page as today', () => {
  it('an invoice without a project: nothing added, no read of the job\'s side', async () => {
    const job = accept();
    const id = draftOf(job);
    const inv = w.ps.of('org-1').invoices.find((i) => i.id === id)!;
    inv.project_id = null as never;
    await openBooks(id);
    expect(screen.queryByText(CHANGE)).toBeNull();
    expect(screen.queryByText('Project')).toBeNull();
    expect(jobReads()).toEqual([]);
  });

  it('a draft of the project made by hand: read, not named in the job\'s list, nothing added', async () => {
    const job = accept();
    draftOf(job);
    w.ps.seedByHand('org-1', job, '500.00');
    const byHand = w.ps.of('org-1').invoices.at(-1)!;
    byHand.status = 'draft';
    await openBooks(byHand.id);
    await waitFor(() => expect(jobReads()).toContain(`POST /construction/jobs/${job.id}/progress-invoice/preview/`));
    await settle();
    expect(screen.queryByText(CHANGE)).toBeNull();
  });

  it('an issued progress invoice: nothing added, no read', async () => {
    const job = accept();
    const id = draftOf(job);
    w.ps.issue('org-1', id);
    await openBooks(id);
    expect(screen.queryByText(CHANGE)).toBeNull();
    expect(jobReads()).toEqual([]);
  });

  it('the accountant: nothing added, no read of construction', async () => {
    const job = accept();
    const id = draftOf(job);
    h.org.activeRole = 'accountant';
    await openBooks(id);
    expect(screen.queryByText(CHANGE)).toBeNull();
    expect(jobReads()).toEqual([]);
    expect(w.sent().filter((s) => s.includes('/construction/'))).toEqual([]);
  });

  it('construction off: the settings read, nothing else, nothing added', async () => {
    const job = accept();
    const id = draftOf(job);
    w.cs.orgs['org-1'].settings = { available: true, enabled: false };
    await openBooks(id);
    expect(screen.queryByText(CHANGE)).toBeNull();
    expect(jobReads()).toEqual([]);
    expect(w.sent().filter((s) => s.includes('/construction/'))).toEqual(['GET /construction/settings/']);
  });

  for (const [name, method, match] of [
    ['the project', 'GET', (u: string) => /\/api\/accounting\/projects\/[^/]+\/$/.test(u)],
    ['the job', 'GET', (u: string) => u.includes('/construction/jobs/')],
    ['the preview', 'POST', (u: string) => u.endsWith('/progress-invoice/preview/')],
  ] as const) {
    it(`${name} cannot be read: the page as today`, async () => {
      const job = accept();
      const id = draftOf(job);
      w.answerNext(method, match, DROPPED);
      await openBooks(id);
      await settle();
      expect(screen.queryByText(CHANGE)).toBeNull();
      expect(screen.getByRole('button', { name: 'Issue' })).toBeTruthy();
    });
  }

  it('another business chosen while the job\'s side is read: nothing added', async () => {
    const job = accept();
    const id = draftOf(job);
    const release = w.holdNext('POST', (u) => u.endsWith('/progress-invoice/preview/'));
    const view = renderJobs({ path: `/accounting/invoices/${id}`, books: true });
    await screen.findByText('Customer');
    await waitFor(() => expect(jobReads().some((s) => s.includes('/construction/jobs/'))).toBe(true));
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle();
    expect(screen.queryByText(CHANGE)).toBeNull();
  });
});

describe('a draft made from a job', () => {
  it('the project and the holdback with the lines and the client; "Change the quantities on the job\'s page." opens the job\'s invoices', async () => {
    const job = accept();
    const id = draftOf(job);
    await openBooks(id);
    await screen.findByText(CHANGE);
    expect(within(projectBox()!).getByText('Maple St warehouse floor')).toBeTruthy();
    expect(within(projectBox()!).getByText('Holdback')).toBeTruthy();
    expect(within(projectBox()!).getByText('10%')).toBeTruthy();
    expect(jobReads()).toEqual([
      `GET /projects/${job.project.id}/`,
      'GET /construction/jobs/?page=1&page_size=200&q=26-001',
      `GET /construction/jobs/${job.id}/`,
      `POST /construction/jobs/${job.id}/progress-invoice/preview/`,
    ]);
    // The lines stand as the books hold them; Issue stays the books'.
    expect(screen.getAllByText(/^Slab on grade \(m2\)\. To date 40 of 400\.$/).length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Issue' })).toBeTruthy();
    expect(screen.queryByText(READY)).toBeNull();
    fireEvent.click(screen.getByRole('link', { name: CHANGE }));
    await findJobHeading('26-001');
    expect(screen.getByTestId('location').textContent).toBe(`/accounting/projects/${job.project.id}?row=invoices`);
    await waitFor(() => expect(screen.getAllByRole('button').find((b) => b.querySelector('span > span')?.textContent === 'Invoices')).toHaveAttribute('aria-expanded', 'true'));
  });

  it('from the job\'s page: "Make the draft", then "Your draft is ready. Check it, then press Issue." (no days line for a term the books have)', async () => {
    const job = accept();
    w.rs.seed('org-1', job, { day: '2026-12-28', items: [{ job_item_id: String(job.items[0].id), quantity: '40', crew_hours: '8' }], people: [{ person_id: maple.dave!.id, hours: '8' }] });
    renderJobs({ path: `/accounting/projects/${job.project.id}?invoice=new`, books: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Make the draft' }));
    // (The test router's <output> elements are statuses too: the words are found first.)
    const said = (await screen.findByText(READY)).closest('[role="status"]') as HTMLElement;
    expect(said.tagName).toBe('DIV');
    expect(said.textContent).toBe(READY);
    await screen.findByText(CHANGE);
  });

  it('a job of 45 days: "The job says 45 days. Choose the due date on the invoice."', async () => {
    const job = accept();
    job.payment_days = 45;
    renderJobs({ path: `/accounting/projects/${job.project.id}?invoice=new`, books: true });
    fireEvent.change(await screen.findByLabelText('Slab on grade: This invoice'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    const said = (await screen.findByText(READY)).closest('[role="status"]') as HTMLElement;
    expect(within(said).getByText('The job says 45 days. Choose the due date on the invoice.')).toBeTruthy();
  });

  it('opened again later (no state): no "Your draft is ready"', async () => {
    const job = accept();
    const id = draftOf(job);
    await openBooks(id);
    await screen.findByText(CHANGE);
    expect(screen.queryByText(READY)).toBeNull();
  });
});

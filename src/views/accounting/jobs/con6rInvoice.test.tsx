// CON-6R commit 3 (AM-556 D, E). D: the body of the draft always carries
// `seen`, the billed of each item as the preview on the screen says it (a
// draft changed: billed without that draft); another invoice made meanwhile:
// 409 job_moved_on, nothing made, the server's words, the preview asked again
// for what stands typed, the typed numbers kept. E: a closed job's preview
// answers with its figures: Contract, Invoiced and Left; the row "Invoices"
// with its fact and list; a draft that waits says "This job is closed. Reopen
// it to change this draft."; no "Make invoice", nothing to change or delete.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';
import { PI_WORDS } from '@/test/invoicesStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: JobWired;
let maple: ReturnType<typeof seedMapleJob>;
const CLIENT = 'c11e0000-0000-4000-8000-0000000000cc';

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

const settle = (ms = 60) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const quiet = () => settle(470);
const accept = (over: Record<string, unknown> = {}): StubJob => {
  const est = maple.e;
  const res = w.js.accept(est.id, {
    version_no: est.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
    start_date: '2026-12-28', crew_id: maple.crew!.id, foreman_id: maple.dave!.id, superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id, ...over,
  });
  expect(res.status).toBe(201);
  w.js.foremanLink = 'used';
  return w.js.of('org-1').jobs.at(-1)!;
};
const item = (job: StubJob, k: number) => String(job.items[k].id);
const report = (job: StubJob) => {
  w.rs.seed('org-1', job, { day: '2026-12-28', items: [{ job_item_id: item(job, 0), quantity: '40', crew_hours: '8' }], people: [{ person_id: maple.dave!.id, hours: '8' }] });
  w.rs.seed('org-1', job, { day: '2026-12-29', items: [{ job_item_id: item(job, 1), quantity: '90', crew_hours: '8' }], people: [{ person_id: maple.dave!.id, hours: '8' }] });
};
let keys = 0;
const madeAtServer = (job: StubJob, q: [number, string][]) => {
  const res = w.ps.make('org-1', job, { client_key: `k6r-${++keys}`, quantities: q.map(([k, quantity]) => ({ job_item_id: item(job, k), quantity })) });
  expect([200, 201]).toContain(res.status);
  return (res.data as { id: string }).id;
};
const openForm = async (job: StubJob, query = '?invoice=new') => {
  const view = renderJobs({ path: `/accounting/projects/${job.project.id}${query}` });
  await screen.findByRole('heading', { level: 1, name: /^Progress invoice for / });
  await screen.findByRole('button', { name: 'Make the draft' });
  return view;
};
const where = () => screen.getByTestId('location').textContent;
const head = (name: string) => screen.getAllByRole('button').find((b) => b.getAttribute('aria-expanded') !== null && b.querySelector('span > span')?.textContent === name)!;
const bodyOf = (name: string) => document.getElementById(head(name).getAttribute('aria-controls')!) as HTMLElement;
const field = (description: string) => screen.getByLabelText(`${description}: This invoice`) as HTMLInputElement;
const figure = (term: string) => screen.queryByText(term, { selector: 'dt' })?.nextElementSibling as HTMLElement | undefined;
const posts = (job: StubJob) => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith(`/jobs/${job.id}/progress-invoice/`));
const previews = (job: StubJob) => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith(`/jobs/${job.id}/progress-invoice/preview/`));
const billedNow = (job: StubJob, replaces?: string) =>
  ((w.ps.preview('org-1', job, replaces ? { replaces } : {}).data as { items: { job_item_id: string; billed: string }[] }).items).map((i) => ({ job_item_id: i.job_item_id, billed: i.billed }));
const headers = (job: StubJob) => w.ps.of('org-1').headers.filter((x) => x.job_id === job.id);

describe('D: seen', () => {
  it('always: the billed of each item as the preview says it', async () => {
    const job = accept();
    report(job);
    madeAtServer(job, [[0, '10']]);
    await openForm(job);
    const expected = billedNow(job);
    expect(expected.find((s) => s.job_item_id === item(job, 0))!.billed).toBe('10.000');
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await waitFor(() => expect(posts(job)).toHaveLength(1));
    expect((posts(job)[0].body as { seen: unknown }).seen).toEqual(expected);
    await waitFor(() => expect(where()).toMatch(/^\/accounting\/invoices\//));
  });

  it('a draft changed: billed without that draft, as in its preview; no refusal', async () => {
    const job = accept();
    report(job);
    const draft = madeAtServer(job, [[0, '10']]);
    await openForm(job, `?invoice=${draft}`);
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await waitFor(() => expect(posts(job)).toHaveLength(1));
    const seen = (posts(job)[0].body as { seen: { job_item_id: string; billed: string }[] }).seen;
    expect(seen.find((s) => s.job_item_id === item(job, 0))!.billed).toBe('0.000');
    expect(seen).toEqual(billedNow(job, draft));
    await waitFor(() => expect(where()).toMatch(/^\/accounting\/invoices\//));
  });

  it('another invoice made meanwhile: nothing made, the server\'s words, the preview again for what is typed (kept); then made', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    const description = String(job.items[0].description);
    fireEvent.change(field(description), { target: { value: '5' } });
    await quiet();
    const asked = previews(job).length;
    madeAtServer(job, [[0, '10']]); // another tab
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    expect(await screen.findByText(PI_WORDS.job_moved_on)).toBeTruthy();
    expect(posts(job)).toHaveLength(1);
    expect(headers(job)).toHaveLength(1);
    expect(field(description).value).toBe('5');
    await quiet();
    expect(previews(job)).toHaveLength(asked + 1);
    const again = previews(job).at(-1)!.body as { quantities: { job_item_id: string; quantity: string }[] };
    expect(again.quantities.find((q) => q.job_item_id === item(job, 0))!.quantity).toBe('5');
    expect(where()).not.toMatch(/^\/accounting\/invoices\//);
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await waitFor(() => expect(posts(job)).toHaveLength(2));
    expect((posts(job)[1].body as { seen: { job_item_id: string; billed: string }[] }).seen.find((s) => s.job_item_id === item(job, 0))!.billed).toBe('10.000');
    await waitFor(() => expect(where()).toMatch(/^\/accounting\/invoices\//));
    expect(headers(job)).toHaveLength(2);
  });

  it('after the refusal, each item says the numbers of the preview asked again: "Invoiced 10" and what is left, not the first answer\'s', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    const description = String(job.items[0].description);
    const soFar = () => document.getElementById(field(description).getAttribute('aria-describedby')!.split(' ')[0])!.textContent;
    expect(soFar()).toBe(`Reported 40 of ${Number(job.items[0].quantity)}${job.items[0].unit ? ` ${job.items[0].unit}` : ''} · Invoiced 0`);
    expect(screen.getByRole('button', { name: `All that is left (${Number(job.items[0].quantity)})` })).toBeTruthy();
    fireEvent.change(field(description), { target: { value: '5' } });
    await quiet();
    madeAtServer(job, [[0, '10']]); // another tab
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    expect(await screen.findByText(PI_WORDS.job_moved_on)).toBeTruthy();
    await quiet();
    expect(soFar()).toMatch(/^Reported 40 of .* · Invoiced 10$/);
    expect(screen.getByRole('button', { name: `All that is left (${Number(job.items[0].quantity) - 10})` })).toBeTruthy();
    expect(field(description).value).toBe('5');
  });
});

describe('E: a closed job', () => {
  it('its figures, the row "Invoices" with its fact and list, the draft that waits; no "Make invoice", nothing to change', async () => {
    const job = accept();
    report(job);
    madeAtServer(job, [[0, '10']]);
    Object.assign(job, { status: 'closed', close_reason: 'finished', closed_on: '2026-12-30' });
    const view = renderJobs({ path: `/accounting/projects/${job.project.id}` });
    await findJobHeading(job.job_number);
    await settle();
    expect(previews(job)).toHaveLength(1);
    expect(previews(job)[0].body).toEqual({});
    expect(figure('Contract')).toHaveTextContent('$80,452.00');
    expect(figure('Invoiced')?.textContent).toMatch(/^\$[\d,]+\.\d\d$/);
    expect(figure('Invoiced')).not.toHaveTextContent('$0.00');
    expect(figure('Left')?.textContent).toMatch(/^\$[\d,]+\.\d\d$/);
    expect(screen.queryByRole('heading', { level: 2, name: 'Needs you today' })).toBeNull();
    expect(head('Invoices').textContent).toContain('1 draft');
    openRow('Invoices');
    const row = bodyOf('Invoices');
    expect(within(row).getAllByRole('listitem')).toHaveLength(1);
    expect(within(row).getByText('This job is closed. Reopen it to change this draft.')).toBeTruthy();
    expect(within(row).queryByText(PI_WORDS.job_not_open)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Make invoice' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Change quantities' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Delete this draft' })).toBeNull();
    view.unmount();
    renderJobs({ path: `/accounting/projects/${job.project.id}?invoice=new` });
    await findJobHeading(job.job_number);
    await settle();
    expect(screen.queryByRole('heading', { name: /^Progress invoice for / })).toBeNull();
    expect(posts(job)).toEqual([]);
  });
});

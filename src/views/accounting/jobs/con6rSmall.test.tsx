// CON-6R commit 4 (AM-556 F): the small ones of the last reviews. con7u_review
// F-2 (nothing typed while the draft is made), F-3 (grey as soon as the
// figures are not the answer for what is typed), F-4 (a closed row with an
// error says it as its fact), F-5 (one blue button in "Needs you today"),
// F-6 (a draft deleted in the books), F-7 (the focus on the heading), F-8 (the
// way back one line, cut at its end); `over` while typing; and the three tests
// of con7u_review's surviving mutants: T-1 (a late preview never overwrites a
// newer one), T-2 ("1,5" and Enter in the field sends 1.5), T-3 (a message
// there at the first render opens its row).
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';
import { button2Cls, buttonCls } from '@/views/accounting/construction/parts';
import { Row, useRows } from './JobRows';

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
const accept = (over: Record<string, unknown> = {}, link = 'used'): StubJob => {
  const est = maple.e;
  const res = w.js.accept(est.id, {
    version_no: est.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
    start_date: '2026-12-30', crew_id: maple.crew!.id, foreman_id: maple.dave!.id, superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id, ...over,
  });
  expect(res.status).toBe(201);
  w.js.foremanLink = link as never;
  return w.js.of('org-1').jobs.at(-1)!;
};
const item = (job: StubJob, k: number) => String(job.items[k].id);
const report = (job: StubJob) => {
  w.rs.seed('org-1', job, { day: '2026-12-28', items: [{ job_item_id: item(job, 0), quantity: '40', crew_hours: '8' }], people: [{ person_id: maple.dave!.id, hours: '8' }] });
  w.rs.seed('org-1', job, { day: '2026-12-29', items: [{ job_item_id: item(job, 1), quantity: '90', crew_hours: '8' }], people: [{ person_id: maple.dave!.id, hours: '8' }] });
};
let keys = 0;
const madeAtServer = (job: StubJob, q: [number, string][]) => {
  const res = w.ps.make('org-1', job, { client_key: `k6s-${++keys}`, quantities: q.map(([k, quantity]) => ({ job_item_id: item(job, k), quantity })) });
  expect([200, 201]).toContain(res.status);
  return (res.data as { id: string }).id;
};
const openPage = async (job: StubJob) => {
  const view = renderJobs({ path: `/accounting/projects/${job.project.id}` });
  await findJobHeading(job.job_number);
  await settle();
  return view;
};
const openForm = async (job: StubJob, query = '?invoice=new') => {
  const view = renderJobs({ path: `/accounting/projects/${job.project.id}${query}` });
  await screen.findByRole('heading', { level: 1, name: /^Progress invoice for / });
  await screen.findByRole('button', { name: 'Make the draft' });
  return view;
};
const field = (description: string) => screen.getByLabelText(`${description}: This invoice`) as HTMLInputElement;
const figure = (term: string) => screen.getByText(term, { selector: 'dt' }).nextElementSibling as HTMLElement;
const posts = (job: StubJob) => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith(`/jobs/${job.id}/progress-invoice/`));
const previews = (job: StubJob) => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith(`/jobs/${job.id}/progress-invoice/preview/`));
const PREVIEW = (u: string) => u.endsWith('/progress-invoice/preview/');
const money = (s: string) => `$${Number(s).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const workFor = (job: StubJob, q: [number, string][]) =>
  (w.ps.preview('org-1', job, { quantities: job.items.map((_, k) => ({ job_item_id: item(job, k), quantity: q.find(([x]) => x === k)?.[1] ?? '0' })) }).data as { work: string }).work;
const needs = () => screen.queryByRole('heading', { level: 2, name: 'Needs you today' })?.closest('section') as HTMLElement | null;
const blueIn = (root: HTMLElement) => within(root).getAllByRole('button').filter((b) => b.className === buttonCls).map((b) => b.textContent);
const head = (name: string) => screen.getAllByRole('button').find((b) => b.getAttribute('aria-expanded') !== null && b.querySelector('span > span')?.textContent === name)!;

describe('Make invoice (con7u_review F-2, F-3, F-6, F-7, F-8; AM-556 F over)', () => {
  it('F-2: while the draft is made the fields take no typing; the draft is the number of the press', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    const user = userEvent.setup();
    fireEvent.change(field('Slab on grade'), { target: { value: '1' } });
    await quiet();
    const release = w.holdNext('POST', (u) => u.endsWith('/progress-invoice/'));
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await waitFor(() => expect(posts(job)).toHaveLength(1));
    expect(field('Slab on grade')).toHaveAttribute('readonly');
    await user.type(field('Slab on grade'), '0.5');
    fireEvent.change(field('Slab on grade'), { target: { value: '0.5' } });
    expect(field('Slab on grade').value).toBe('1');
    expect((posts(job)[0].body as { quantities: { quantity: string }[] }).quantities[0].quantity).toBe('1');
    release();
    await screen.findByTestId('books-invoice');
  });

  it('F-3: grey and aria-busy as soon as a number is typed, before the preview is asked; black with its answer', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    expect(figure('Work')).not.toHaveAttribute('aria-busy');
    fireEvent.change(field('Slab on grade'), { target: { value: '45' } });
    expect(figure('Work')).toHaveAttribute('aria-busy', 'true');
    expect(figure('Work').className).toContain('text-gray-400');
    expect(previews(job)).toHaveLength(1); // not asked yet
    await quiet();
    await waitFor(() => expect(figure('Work')).not.toHaveAttribute('aria-busy'));
    expect(figure('Work')).toHaveTextContent(money(workFor(job, [[0, '45'], [1, '90']])));
  });

  it('AM-556 F: an item the preview calls over says "This is more than the contract has left." at its field while typing', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    fireEvent.change(field('Slab on grade'), { target: { value: '500' } });
    await quiet();
    await waitFor(() => expect(field('Slab on grade')).toHaveAccessibleDescription(expect.stringContaining('This is more than the contract has left.')));
    expect(field('Slab on grade')).toHaveAttribute('aria-invalid', 'true');
    fireEvent.change(field('Slab on grade'), { target: { value: '50' } });
    await quiet();
    await waitFor(() => expect(screen.queryByText('This is more than the contract has left.')).toBeNull());
  });

  it('F-6: the draft deleted in the books meanwhile: "This draft was deleted in the books." and the way back; no "Make the draft"', async () => {
    const job = accept();
    report(job);
    const draft = madeAtServer(job, [[0, '10']]);
    await openForm(job, `?invoice=${draft}`);
    w.ps.of('org-1').invoices.find((i) => i.id === draft)!.status = 'deleted' as never;
    w.ps.of('org-1').headers.find((x) => x.invoice_id === draft)!.invoice_id = null as never;
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/^This draft was deleted in the books\.$/);
    expect(screen.queryByRole('button', { name: 'Make the draft' })).toBeNull();
    expect(screen.getByRole('button', { name: /^← / })).toBeTruthy();
  });

  it('F-6: opened on a draft already deleted: the same words', async () => {
    const job = accept();
    report(job);
    const draft = madeAtServer(job, [[0, '10']]);
    w.ps.of('org-1').headers.find((x) => x.invoice_id === draft)!.invoice_id = null as never;
    renderJobs({ path: `/accounting/projects/${job.project.id}?invoice=${draft}` });
    expect(await screen.findByRole('alert')).toHaveTextContent(/^This draft was deleted in the books\.$/);
  });

  it('F-7, F-8: the focus on the heading (tabIndex -1); the way back one line, cut at its end, at the left', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    const h1 = screen.getByRole('heading', { level: 1, name: /^Progress invoice for / });
    expect(h1).toHaveAttribute('tabindex', '-1');
    expect(document.activeElement).toBe(h1);
    const back = screen.getByRole('button', { name: /^← / });
    expect(back.className.split(' ')).toEqual(expect.arrayContaining(['block', 'truncate', 'text-left', 'max-w-full']));
  });
});

describe('the tests of the surviving mutants (con7u_review T-1, T-2)', () => {
  it('T-1: a late preview never overwrites a newer one', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    fireEvent.change(field('Slab on grade'), { target: { value: '1' } });
    const release = w.holdNext('POST', PREVIEW);
    await quiet(); // the first ask (1) is held
    fireEvent.change(field('Slab on grade'), { target: { value: '2' } });
    await quiet(); // the second ask (2) is answered
    const two = money(workFor(job, [[0, '2'], [1, '90']]));
    await waitFor(() => expect(figure('Work')).toHaveTextContent(two));
    release();
    await settle(120);
    expect(figure('Work')).toHaveTextContent(two);
    expect(figure('Work')).not.toHaveAttribute('aria-busy');
  });

  it('T-2: "1,5" and Enter in the field, without leaving it: 1.5 is sent', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    const user = userEvent.setup();
    await user.clear(field('Slab on grade'));
    await user.type(field('Slab on grade'), '1,5{Enter}');
    await waitFor(() => expect(posts(job)).toHaveLength(1));
    expect((posts(job)[0].body as { quantities: { job_item_id: string; quantity: string }[] }).quantities[0]).toEqual({ job_item_id: item(job, 0), quantity: '1.5' });
  });
});

describe('the job page (con7u_review F-4, F-5, T-3)', () => {
  it('F-4: two reads fail: "Invoices" opens; the closed "Daily reports" says its error as its fact', async () => {
    const job = accept({ start_date: '2026-12-28' });
    w.answerNext('GET', (u) => /\/construction\/jobs\/[^/]+\/reports\/$/.test(u), { status: 500, data: '' } as never);
    w.answerNext('POST', PREVIEW, { status: 500, data: '' } as never);
    await openPage(job);
    await waitFor(() => expect(head('Invoices')).toHaveAttribute('aria-expanded', 'true'));
    expect(head('Daily reports')).toHaveAttribute('aria-expanded', 'false');
    expect(head('Daily reports').textContent).toContain('Could not load the daily reports.');
    fireEvent.click(head('Daily reports'));
    expect(head('Daily reports').textContent).not.toContain('Could not load the daily reports.');
    expect(screen.getAllByText('Could not load the daily reports.').length).toBeGreaterThan(0);
  });

  it('F-5: one blue button always — the missing day alone: "Fill in" is blue', async () => {
    const job = accept({ start_date: '2026-12-29' });
    await openPage(job);
    expect(blueIn(needs()!)).toEqual(['Fill in']);
  });

  it('F-5: the link alone: its button is blue', async () => {
    const job = accept({}, 'none');
    await openPage(job);
    expect(blueIn(needs()!)).toEqual(['E-mail the link']);
  });

  it('F-5: with work ready: "Make invoice" alone is blue; with a draft and no work: "Open"', async () => {
    const job = accept({ start_date: '2026-12-28' }, 'none');
    report(job);
    const view = await openPage(job);
    expect(blueIn(needs()!)).toEqual(['Make invoice']);
    expect(within(needs()!).getByRole('button', { name: 'E-mail the link' }).className).toBe(button2Cls);
    view.unmount();
    madeAtServer(job, [[0, '40'], [1, '90']]);
    await openPage(job);
    expect(blueIn(needs()!)).toEqual(['Open']);
  });

  it('T-3: a message there at the first render opens its row', async () => {
    const Page = () => {
      const rows = useRows();
      return (
        <Row k="crew" rows={rows} title="Crew">
          <p role="status">Saved.</p>
        </Row>
      );
    };
    render(
      <MemoryRouter initialEntries={['/p']}>
        <Page />
      </MemoryRouter>,
    );
    await waitFor(() => expect(screen.getByRole('button', { name: /^Crew/ })).toHaveAttribute('aria-expanded', 'true'));
  });
});

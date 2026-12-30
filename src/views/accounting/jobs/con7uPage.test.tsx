// CON-7U commit 1 — the job's page (AM-550 B, C; AM-553 B): the head, "Needs
// you today" (every line alone, together, none; never on a closed or undone
// job; the link never read before a press), the three figures (the preview
// slow, failed, refused, then right: the server's numbers as they come), the
// rows (closed at first, one open at a time, the address remembers it: Back
// and Forward), a write keeps its row open, a message in a closed row opens it.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, DROPPED, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';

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
  // Wednesday Dec 30, 2026: Tuesday the 29th is the last past weekday.
  w.cs.today = '2026-12-30';
  w.es.of('org-1').clients.push({ id: CLIENT, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => undefined), write: vi.fn(async () => undefined) }, configurable: true });
  (window as unknown as { ClipboardItem?: unknown }).ClipboardItem = undefined;
});
afterEach(() => {
  vi.restoreAllMocks();
});

const settle = (ms = 60) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const accept = (over: Record<string, unknown> = {}, link: 'off' | 'none' | 'new' | 'used' | null | 'absent' = 'used'): StubJob => {
  const est = maple.e;
  const res = w.js.accept(est.id, {
    version_no: est.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
    start_date: '2026-12-30', crew_id: maple.crew!.id, foreman_id: maple.dave!.id, superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id, ...over,
  });
  expect(res.status).toBe(201);
  w.js.foremanLink = link === 'absent' ? undefined : link;
  return w.js.of('org-1').jobs.at(-1)!;
};
const openProject = async (job: StubJob, query = '') => {
  const view = renderJobs({ path: `/accounting/projects/${job.project.id}${query}` });
  await findJobHeading(job.job_number);
  await settle();
  return view;
};
const where = () => screen.getByTestId('location').textContent;
const navType = () => screen.getByTestId('navtype').textContent;
const needs = () => (screen.queryByRole('heading', { level: 2, name: 'Needs you today' })?.closest('section') ?? null) as HTMLElement | null;
const needLines = () => within(needs()!).getAllByRole('listitem').map((li) => li.textContent);
const head = (name: string) => screen.getAllByRole('button').find((b) => b.getAttribute('aria-expanded') !== null && b.querySelector('span > span')?.textContent === name)!;
// The body of a row without pressing its head (rowBody opens it).
const bodyOf = (name: string) => document.getElementById(head(name).getAttribute('aria-controls')!) as HTMLElement;
const expanded = (name: string) => head(name).getAttribute('aria-expanded') === 'true';
const rowNames = () => screen.getAllByRole('button').filter((b) => b.getAttribute('aria-controls')?.endsWith('-body')).map((b) => b.querySelector('span > span')?.textContent);
const previewCalls = (job: StubJob) => w.sent().filter((s) => s === `POST /construction/jobs/${job.id}/progress-invoice/preview/`);
const linkCalls = () => w.sent().filter((s) => s.includes('/link/'));
const figure = (term: string) => screen.queryByText(term, { selector: 'dt' })?.nextElementSibling as HTMLElement | null | undefined;

describe('the head', () => {
  it('the job\'s name, "Job 26-001 · client", its state; the rows closed, with their facts; no row in the address', async () => {
    const job = accept({ client_po: 'PO-77' });
    await openProject(job);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Maple St warehouse floor');
    expect(screen.getByText('Job 26-001 · Harbourview Property Group')).toBeTruthy();
    expect(within(screen.getByRole('heading', { level: 1 }).closest('section') as HTMLElement).getByText('Open')).toBeTruthy();
    expect(rowNames()).toEqual(['Daily reports', 'Invoices', "Crew and foreman's link", 'Work, prices and papers', 'Costs in the books']);
    // AM-555 B 6: a part that is 0 is left out; nothing at all: "None yet".
    expect(head('Invoices').querySelector('span > span + span')?.textContent).toBe('None yet');
    for (const name of rowNames()) expect(expanded(name!)).toBe(false);
    expect(head("Crew and foreman's link")).toHaveTextContent('Dave Miller');
    expect(head('Work, prices and papers')).toHaveTextContent(`${job.items.length} items, PO PO-77`);
    expect(head('Daily reports').querySelector('span > span + span')?.textContent).toBe('None yet');
    expect(head('Costs in the books').querySelector('span > span + span')?.textContent).toBe('None yet');
    expect(where()).toBe(`/accounting/projects/${job.project.id}`);
  });

  it('an open row says its name once: the inner "Daily reports" heading is for screen readers only', async () => {
    const job = accept();
    await openProject(job);
    openRow('Daily reports');
    const inner = within(bodyOf('Daily reports')).getByRole('heading', { level: 3, name: 'Daily reports' });
    expect(inner).toHaveClass('sr-only');
  });

  it('a job without a foreman: the crew row says "No foreman", no link line', async () => {
    const job = accept({ foreman_id: null, crew_id: null }, 'none');
    await openProject(job);
    expect(head("Crew and foreman's link")).toHaveTextContent('No foreman');
    expect(needs()).toBeNull();
  });
});

describe('Needs you today', () => {
  it('nothing to do: no part at all', async () => {
    const job = accept();
    await openProject(job);
    expect(needs()).toBeNull();
    expect(screen.queryByText('Needs you today')).toBeNull();
  });

  for (const link of ['off', 'used', null, 'absent'] as const) {
    it(`the link "${String(link)}": no line, the link never asked`, async () => {
      const job = accept({}, link);
      await openProject(job);
      expect(needs()).toBeNull();
      expect(linkCalls()).toEqual([]);
    });
  }

  it('one daily report missing: the day named; "Fill in" opens the row and the form of that day', async () => {
    const job = accept({ start_date: '2026-12-29' });
    await openProject(job);
    expect(needLines()).toEqual(['No daily report for Tuesday, Dec 29, 2026Fill in']);
    fireEvent.click(within(needs()!).getByRole('button', { name: 'Fill in' }));
    await screen.findByRole('form', { name: 'Fill in Tuesday, Dec 29, 2026' });
    expect(expanded('Daily reports')).toBe(true);
    expect(where()).toBe(`/accounting/projects/${job.project.id}?row=reports`);
    expect(navType()).toBe('PUSH');
  });

  it('several missing: how many (the server\'s count); "Fill in" opens the newest missing day', async () => {
    const job = accept({ start_date: '2026-12-24' });
    await openProject(job);
    // Thu 24, Fri 25, Mon 28, Tue 29 (the weekend is not counted, today is never in it).
    expect(needLines()).toEqual(['4 daily reports are missingFill in']);
    fireEvent.click(within(needs()!).getByRole('button', { name: 'Fill in' }));
    await screen.findByRole('form', { name: 'Fill in Tuesday, Dec 29, 2026' });
  });

  for (const link of ['none', 'new'] as const) {
    it(`the link "${link}": "Send Dave the link"; nothing asked before the press; Copy link asks it at the press (none yet: made)`, async () => {
      const job = accept({}, link);
      maple.o.persons.find((p) => p.id === maple.dave!.id)!.email = ''; // CON-6R (AM-556 C 2): Copy link when he has no address
      await openProject(job);
      expect(needLines()).toEqual(['Send Dave the linkCopy link']);
      expect(linkCalls()).toEqual([]);
      fireEvent.click(within(needs()!).getByRole('button', { name: 'Copy link' }));
      await waitFor(() => expect(within(needs()!).getByRole('status')).toBeTruthy());
      // The same as Copy link at his name (CON-6O): read, and made when there is none.
      expect(linkCalls()).toEqual([`GET /construction/persons/${maple.dave!.id}/link/`, `POST /construction/persons/${maple.dave!.id}/link/`]);
    });
  }

  it('both together: the missing day first, then the link', async () => {
    const job = accept({ start_date: '2026-12-29' }, 'none');
    await openProject(job);
    expect(needLines()).toEqual(['No daily report for Tuesday, Dec 29, 2026Fill in', 'Send Dave the linkE-mail the link']); // CON-6R (AM-556 C 2): he has an address
  });

  it('a closed job: no part, even with a day missing and no link', async () => {
    const job = accept({ start_date: '2026-12-29' }, 'none');
    Object.assign(job, { status: 'closed', close_reason: 'finished', closed_on: '2026-12-30' });
    await openProject(job);
    expect(needs()).toBeNull();
  });

  it('an undone job: no part, no days and no preview asked; the contract only', async () => {
    const job = accept({ start_date: '2026-12-29' }, 'none');
    job.status = 'undone';
    await openProject(job);
    expect(needs()).toBeNull();
    expect(previewCalls(job)).toEqual([]);
    expect(w.sent().filter((s) => s.includes('/reports/'))).toEqual([]);
    expect(figure('Contract')).toBeTruthy();
    expect(figure('Invoiced')).toBeFalsy();
    expect(figure('Left')).toBeFalsy();
  });
});

describe('the figures: the server\'s numbers', () => {
  it('slow: "…" while asked, then the numbers of the answer as they are; the preview asked once', async () => {
    const job = accept();
    const real = w.ps.preview('org-1', job, {}).data as Record<string, unknown>;
    w.answerNext('POST', (u) => u.endsWith('/progress-invoice/preview/'), { status: 200, data: { ...real, invoiced_total: '1234.50', left_total: '79217.51' } });
    const release = w.holdNext('POST', (u) => u.endsWith('/progress-invoice/preview/'));
    renderJobs({ path: `/accounting/projects/${job.project.id}` });
    await findJobHeading('26-001');
    expect(figure('Contract')).toHaveTextContent('$80,452.00');
    expect(figure('Invoiced')).toHaveTextContent('…');
    expect(figure('Invoiced')).toHaveAttribute('aria-busy', 'true');
    expect(figure('Left')).toHaveTextContent('…');
    release();
    await waitFor(() => expect(figure('Invoiced')).toHaveTextContent('$1,234.50'));
    // Not contract − invoiced (that would be $79,217.50): the server's own.
    expect(figure('Left')).toHaveTextContent('$79,217.51');
    expect(figure('Left')).not.toHaveAttribute('aria-busy');
    await settle();
    expect(previewCalls(job)).toHaveLength(1);
  });

  it('failed (a lost answer, a 500): the contract alone; the rest of the page stands', async () => {
    const job = accept();
    for (const answer of [DROPPED, { status: 500, data: {} }]) {
      w.answerNext('POST', (u) => u.endsWith('/progress-invoice/preview/'), answer as never);
      const view = await openProject(job);
      expect(figure('Contract')).toHaveTextContent('$80,452.00');
      expect(figure('Invoiced')).toBeFalsy();
      expect(figure('Left')).toBeFalsy();
      expect(rowNames()).toContain('Daily reports');
      view.unmount();
    }
  });

  it('refused (a closed job: 409 job_not_open): the contract alone', async () => {
    const job = accept();
    Object.assign(job, { status: 'closed', close_reason: 'finished', closed_on: '2026-12-30' });
    // CON-6R: the server before AM-556 E (a closed job's preview answers 200 since; con6rInvoice.test.tsx).
    w.answerNext('POST', (u) => u.endsWith('/progress-invoice/preview/'), { status: 409, data: { code: 'job_not_open', detail: 'Only an open job is invoiced. Reopen it first.' } } as never);
    await openProject(job);
    expect(previewCalls(job)).toHaveLength(1);
    expect(figure('Contract')).toBeTruthy();
    expect(figure('Invoiced')).toBeFalsy();
  });
});

describe('the rows and the address', () => {
  it('a press opens a row (pushed); one row at a time; a second press closes it', async () => {
    const job = accept();
    await openProject(job);
    fireEvent.click(head("Crew and foreman's link"));
    expect(expanded("Crew and foreman's link")).toBe(true);
    expect(where()).toBe(`/accounting/projects/${job.project.id}?row=crew`);
    expect(navType()).toBe('PUSH');
    fireEvent.click(head('Work, prices and papers'));
    expect(expanded('Work, prices and papers')).toBe(true);
    expect(expanded("Crew and foreman's link")).toBe(false);
    fireEvent.click(head('Work, prices and papers'));
    expect(expanded('Work, prices and papers')).toBe(false);
    expect(where()).toBe(`/accounting/projects/${job.project.id}`);
  });

  it('Back and Forward with an open row: the rows follow the address', async () => {
    const job = accept();
    await openProject(job);
    fireEvent.click(head("Crew and foreman's link"));
    fireEvent.click(head('Work, prices and papers'));
    fireEvent.click(screen.getByTestId('browser-back'));
    await waitFor(() => expect(expanded("Crew and foreman's link")).toBe(true));
    expect(expanded('Work, prices and papers')).toBe(false);
    fireEvent.click(screen.getByTestId('browser-back'));
    await waitFor(() => expect(expanded("Crew and foreman's link")).toBe(false));
    expect(where()).toBe(`/accounting/projects/${job.project.id}`);
    fireEvent.click(screen.getByTestId('browser-forward'));
    await waitFor(() => expect(expanded("Crew and foreman's link")).toBe(true));
    fireEvent.click(screen.getByTestId('browser-forward'));
    await waitFor(() => expect(expanded('Work, prices and papers')).toBe(true));
  });

  it('an address with ?row=work opens that row on arrival; an unknown row opens none', async () => {
    const job = accept();
    const view = await openProject(job, '?row=work');
    expect(expanded('Work, prices and papers')).toBe(true);
    view.unmount();
    await openProject(job, '?row=bogus');
    for (const name of rowNames()) expect(expanded(name!)).toBe(false);
  });

  it('what is typed in a row stays while it is closed', async () => {
    const job = accept();
    await openProject(job);
    openRow("Crew and foreman's link");
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    fireEvent.change(screen.getByLabelText('Finish'), { target: { value: '2027-02-01' } });
    fireEvent.click(head("Crew and foreman's link"));
    expect(expanded("Crew and foreman's link")).toBe(false);
    openRow("Crew and foreman's link");
    expect(screen.getByLabelText('Finish')).toHaveValue('2027-02-01');
  });

  it('a write keeps its row open while it is out; then the address rules again', async () => {
    const job = accept();
    await openProject(job);
    openRow("Crew and foreman's link");
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    fireEvent.change(screen.getByLabelText('Finish'), { target: { value: '2027-02-01' } });
    const release = w.holdNext('PATCH', (u) => u.endsWith(`/construction/jobs/${job.id}/`));
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }));
    await settle(20);
    fireEvent.click(head("Crew and foreman's link"));
    expect(expanded("Crew and foreman's link")).toBe(true);
    fireEvent.click(head('Work, prices and papers'));
    expect(expanded('Work, prices and papers')).toBe(true);
    expect(expanded("Crew and foreman's link")).toBe(true);
    release();
    // The saved words stand in the head (F-12), not in the row.
    await screen.findByText('The changes are saved.');
    await waitFor(() => expect(expanded("Crew and foreman's link")).toBe(false));
    expect(expanded('Work, prices and papers')).toBe(true);
  });

  it('a message in a closed row opens it: the e-mail refused after its row was left (replaced, not pushed)', async () => {
    const job = accept();
    await openProject(job);
    openRow("Crew and foreman's link");
    w.answerNext('POST', (u) => u.endsWith('/email/'), { status: 429, data: { detail: 'Request was throttled. Expected available in 3593 seconds.' } });
    const release = w.holdNext('POST', (u) => u.endsWith('/email/'));
    fireEvent.click(screen.getByRole('button', { name: 'Send the job by e-mail' }));
    await settle(20);
    fireEvent.click(head('Work, prices and papers'));
    expect(where()).toBe(`/accounting/projects/${job.project.id}?row=work`);
    release();
    await waitFor(() => expect(within(bodyOf("Crew and foreman's link")).getByRole('alert')).toHaveTextContent('Request was throttled.'));
    await waitFor(() => expect(where()).toBe(`/accounting/projects/${job.project.id}?row=crew`));
    expect(expanded("Crew and foreman's link")).toBe(true);
    expect(expanded('Work, prices and papers')).toBe(false);
    expect(navType()).toBe('REPLACE');
  });

  it('a message in a closed row opens it: the days could not be read', async () => {
    const job = accept({ start_date: '2026-12-29' });
    w.answerNext('GET', (u) => u.includes(`/construction/jobs/${job.id}/reports/`), DROPPED);
    await openProject(job);
    await waitFor(() => expect(expanded('Daily reports')).toBe(true));
    expect(within(bodyOf('Daily reports')).getByRole('alert')).toBeTruthy();
    expect(where()).toBe(`/accounting/projects/${job.project.id}?row=reports`);
    expect(navType()).toBe('REPLACE');
  });
});

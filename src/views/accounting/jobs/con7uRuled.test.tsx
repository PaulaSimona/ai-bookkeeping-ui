// CON-7U commit 5 — the pictures ruled by AM-550 B (AM-555 B 1–10). DENY
// first: no draft line without a draft, "← Projects" on the job's page, the
// project's own page as it was; then a draft that waits ("Needs you today",
// one or several, the blue button), the items with nothing new reported
// (closed together, typed into, refused, all of them), one way back from
// "Make invoice", "Left: <n>" only without "All that is left", "Make the draft"
// off at 0.00, the facts without a 0, the items and "Show planned costs",
// close · edit · undo in one place, the costs row, no card inside a card, and
// "invoices" said once.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';
import { PI_WORDS } from '@/test/invoicesStub';
import { button2Cls, buttonCls } from '@/views/accounting/construction/parts';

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
// Started Monday Dec 28: two past weekdays (28, 29). The link: used (no line).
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
const item = (job: StubJob, k: number) => String(job.items[k].id);
const reportDay = (job: StubJob, day: string, k: number, quantity: string) =>
  w.rs.seed('org-1', job, { day, items: [{ job_item_id: item(job, k), quantity, crew_hours: '8' }], people: [{ person_id: maple.dave!.id, hours: '8' }] });
// Both past days reported: slab 40 on the 28th, paint 90 on the 29th.
const report = (job: StubJob) => {
  reportDay(job, '2026-12-28', 0, '40');
  reportDay(job, '2026-12-29', 1, '90');
};
let keys = 0;
const madeAtServer = (job: StubJob, q: [number, string][]) => {
  const res = w.ps.make('org-1', job, { client_key: `k-${++keys}`, quantities: q.map(([k, quantity]) => ({ job_item_id: item(job, k), quantity })) });
  expect([200, 201]).toContain(res.status);
  return (res.data as { id: string }).id;
};
const openProject = async (job: StubJob, query = '') => {
  const view = renderJobs({ path: `/accounting/projects/${job.project.id}${query}` });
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
const where = () => screen.getByTestId('location').textContent;
const navType = () => screen.getByTestId('navtype').textContent;
const head = (name: string) => screen.getAllByRole('button').find((b) => b.getAttribute('aria-expanded') !== null && b.querySelector('span > span')?.textContent === name)!;
const fact = (name: string) => head(name).querySelector('span > span + span')?.textContent ?? null;
const bodyOf = (name: string) => document.getElementById(head(name).getAttribute('aria-controls')!) as HTMLElement;
const needs = () => (screen.queryByRole('heading', { level: 2, name: 'Needs you today' })?.closest('section') ?? null) as HTMLElement | null;
const needLines = () => within(needs()!).getAllByRole('listitem');
const field = (description: string) => screen.getByLabelText(`${description}: This invoice`) as HTMLInputElement;
const posts = (job: StubJob) => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith(`/jobs/${job.id}/progress-invoice/`));
const quiet = () => settle(470);
const type = (description: string, value: string) => fireEvent.change(field(description), { target: { value } });
const leave = (description: string) => fireEvent.blur(field(description));
const group = (words: RegExp) => screen.queryByRole('button', { name: words });
const backToProjects = () => screen.queryByRole('link', { name: '← Projects' });

describe('DENY: what stays as it was', () => {
  it('no draft line without a draft: an issued invoice, a deleted draft', async () => {
    const job = accept();
    report(job);
    const first = madeAtServer(job, [[0, '40']]);
    w.ps.issue('org-1', first, 'sent');
    const second = madeAtServer(job, [[1, '90']]);
    w.ps.handle('DELETE', `/api/accounting/sales-invoices/${second}/`);
    await openProject(job);
    expect(needLines().map((li) => li.textContent)).toEqual(['Work ready to invoice: $1,349.10Make invoice']);
  });

  // (A project without a job, the accountant's: con7uDeny pins them byte for byte.)
  it('"← Projects" stands on the job\'s page', async () => {
    const job = accept();
    await openProject(job);
    expect(backToProjects()).not.toBeNull();
  });
});

describe('1. a draft that waits, in "Needs you today"', () => {
  it('one draft, no work ready: its words, "Open" is the blue one and opens it in the books', async () => {
    const job = accept();
    report(job);
    const id = madeAtServer(job, [[0, '40'], [1, '90']]);
    await openProject(job);
    const [line] = needLines();
    expect(needLines()).toHaveLength(1);
    expect(line.firstElementChild!.textContent).toBe('Progress invoice 1 is a draft. Check it and issue it.');
    const open = within(line).getByRole('button', { name: 'Open' });
    expect(open.className).toBe(buttonCls);
    fireEvent.click(open);
    expect(screen.getByTestId('books-invoice').textContent).toBe(`/accounting/invoices/${id} null`);
    expect(navType()).toBe('PUSH');
  });

  it('two drafts: "2 progress invoices are drafts."; "Open" opens the row "Invoices"', async () => {
    const job = accept();
    report(job);
    madeAtServer(job, [[0, '40']]);
    madeAtServer(job, [[1, '90']]);
    await openProject(job);
    const [line] = needLines();
    expect(line.firstElementChild!.textContent).toBe('2 progress invoices are drafts.');
    fireEvent.click(within(line).getByRole('button', { name: 'Open' }));
    expect(head('Invoices').getAttribute('aria-expanded')).toBe('true');
    expect(where()).toBe(`/accounting/projects/${job.project.id}?row=invoices`);
    expect(navType()).toBe('PUSH');
  });

  it('all four in order: the missing day, the draft, the work, the link; "Make invoice" stays the blue one', async () => {
    const job = accept();
    reportDay(job, '2026-12-28', 0, '40');
    madeAtServer(job, [[0, '10']]);
    w.js.foremanLink = 'new';
    await openProject(job);
    const all = needLines();
    expect(all.map((li) => li.firstElementChild!.textContent)).toEqual([
      'No daily report for Tuesday, Dec 29, 2026',
      'Progress invoice 1 is a draft. Check it and issue it.',
      'Work ready to invoice: $4,705.50',
      'Send Dave the link',
    ]);
    expect(within(all[1]).getByRole('button', { name: 'Open' }).className).toBe(button2Cls);
    expect(within(all[2]).getByRole('button', { name: 'Make invoice' }).className).toBe(buttonCls);
    expect(within(needs()!).getAllByRole('button').filter((b) => b.className === buttonCls)).toHaveLength(1);
  });
});

describe('2. Make invoice: the items with nothing new reported', () => {
  it('closed together under the others: "<n> items with nothing new reported"; open, the cards as before', async () => {
    const job = accept();
    reportDay(job, '2026-12-28', 0, '40');
    await openForm(job);
    const row = group(/items? with nothing new reported$/)!;
    expect(row.textContent).toContain('2 items with nothing new reported');
    expect(row.getAttribute('aria-expanded')).toBe('false');
    expect(field('Slab on grade')).toBeVisible();
    expect(field('Paint')).not.toBeVisible();
    expect(field('Cleaning')).not.toBeVisible();
    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('true');
    expect(field('Paint')).toBeVisible();
    expect(field('Paint').value).toBe('0');
    expect(within(field('Paint').closest('li') as HTMLElement).getByRole('button', { name: 'All that is left (900)' })).toBeTruthy();
  });

  it('typed into: it stays under the hand while typed, and leaves the row when its field is left', async () => {
    const job = accept();
    reportDay(job, '2026-12-28', 0, '40');
    await openForm(job);
    fireEvent.click(group(/items with nothing new reported$/)!);
    const paint = field('Paint');
    paint.focus();
    type('Paint', '5');
    expect(field('Paint')).toBe(paint);
    expect(document.activeElement).toBe(paint);
    type('Paint', '0');
    leave('Paint');
    expect(group(/nothing new reported$/)!.textContent).toContain('1 item with nothing new reported');
    expect(field('Paint')).toBeVisible();
    expect(field('Cleaning')).toBeVisible(); // the row stays open
  });

  it('refused (over the contract) at an item of the row: it stands out with the server\'s words', async () => {
    const job = accept();
    reportDay(job, '2026-12-28', 0, '40');
    await openForm(job);
    w.answerNext('POST', (u) => u.endsWith('/progress-invoice/'), {
      status: 409,
      data: { code: 'over_contract', detail: PI_WORDS.over_contract, may_confirm: false, items: [{ job_item_id: item(job, 2), contract: '900.000', billed: '0.000', left: '900.000', asked: '0.000' }] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await waitFor(() => expect(field('Cleaning')).toHaveAttribute('aria-invalid', 'true'));
    expect(field('Cleaning')).toBeVisible();
    expect(group(/nothing new reported$/)!.textContent).toContain('1 item with nothing new reported');
  });

  it('every item such an item (nothing reported): they stand open, no such row', async () => {
    const job = accept();
    await openForm(job);
    expect(group(/nothing new reported$/)).toBeNull();
    for (const d of ['Slab on grade', 'Paint', 'Cleaning']) expect(field(d)).toBeVisible();
  });
});

describe('3. Make invoice has one way back', () => {
  it('the job\'s own "← Maple St warehouse floor"; no "← Projects"; back on the job it stands again', async () => {
    const job = accept();
    reportDay(job, '2026-12-28', 0, '40');
    await openForm(job);
    await waitFor(() => expect(backToProjects()).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: '← Maple St warehouse floor' }));
    await findJobHeading(job.job_number);
    await waitFor(() => expect(backToProjects()).not.toBeNull());
  });
});

describe('4. over the contract: "Left: <n>" only without "All that is left"', () => {
  it('an item with nothing left: the server\'s words and "Left: 0"', async () => {
    const job = accept();
    reportDay(job, '2026-12-28', 0, '40');
    const all = madeAtServer(job, [[0, '400']]);
    w.ps.issue('org-1', all, 'sent');
    await openForm(job);
    fireEvent.click(group(/fully invoiced$/)!);
    type('Slab on grade', '10');
    leave('Slab on grade');
    type('Paint', '10');
    leave('Paint');
    await quiet();
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await waitFor(() => expect(field('Slab on grade')).toHaveAttribute('aria-invalid', 'true'));
    expect(screen.getByText(`${PI_WORDS.over_contract} Left: 0`)).toBeTruthy();
  });
});

describe('5. "Make the draft" cannot be pressed while the server\'s work is 0.00', () => {
  it('work 0.00: the button is off and a press sends nothing; a quantity typed: on again', async () => {
    const job = accept();
    await openForm(job);
    const make = screen.getByRole('button', { name: 'Make the draft' });
    expect(make).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(make);
    fireEvent.submit(make.closest('form')!);
    await settle();
    expect(posts(job)).toHaveLength(0);
    type('Slab on grade', '10');
    expect(make).not.toHaveAttribute('aria-disabled');
    await quiet();
    expect(make).not.toHaveAttribute('aria-disabled');
    fireEvent.click(make);
    await screen.findByTestId('books-invoice');
    expect(posts(job)).toHaveLength(1);
  });
});

describe('6. the facts of the closed rows', () => {
  it('a part that is 0 is left out: "1 draft", "1 sent, 1 missing"; nothing: "None yet"', async () => {
    const job = accept();
    reportDay(job, '2026-12-28', 0, '40');
    madeAtServer(job, [[0, '40']]);
    await openProject(job);
    expect(fact('Invoices')).toBe('1 draft');
    expect(fact('Daily reports')).toBe('1 sent, 1 missing');
    expect(fact('Costs in the books')).toBe('None yet');
  });

  it('"1 sent" with no draft; the reports all in: "2 sent"', async () => {
    const job = accept();
    report(job);
    w.ps.issue('org-1', madeAtServer(job, [[0, '40']]), 'sent');
    await openProject(job);
    expect(fact('Invoices')).toBe('1 sent');
    expect(fact('Daily reports')).toBe('2 sent');
  });
});

describe('7. Work, prices and papers', () => {
  it('the items as the client sees them; on a phone "400 m2 × $156.85", the total, "Reported 40 m2"', async () => {
    const job = accept();
    reportDay(job, '2026-12-28', 0, '40');
    await openProject(job);
    openRow('Work, prices and papers');
    const body = bodyOf('Work, prices and papers');
    const table = within(body).getByRole('table');
    expect(within(table).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Item', 'Quantity', 'Reported to date', 'Unit price', 'Total']);
    const card = within(within(body).getByRole('heading', { level: 3, name: 'Items' }).parentElement as HTMLElement).getAllByRole('listitem')[0];
    expect([...card.querySelectorAll('p')].map((p) => p.textContent)).toEqual(['Slab on grade', '400 m2 × $156.85$62,740.00', 'Reported 40 m2']);
  });

  it('"Show planned costs" (closed) opens the hours and the costs with the private line; "Hide planned costs" closes them', async () => {
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers');
    const body = bodyOf('Work, prices and papers');
    const show = within(body).getByRole('button', { name: 'Show planned costs' });
    expect(show.getAttribute('aria-expanded')).toBe('false');
    expect(within(body).getByText('Your costs stay with you. The foreman and the client never see them.')).not.toBeVisible();
    expect(within(body).getAllByRole('table')).toHaveLength(1);
    fireEvent.click(show);
    expect(show.getAttribute('aria-expanded')).toBe('true');
    expect(show.textContent).toBe('Hide planned costs');
    expect(within(body).getByText('Your costs stay with you. The foreman and the client never see them.')).toBeVisible();
    const costs = within(body).getAllByRole('table')[1];
    expect(within(costs).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Item', 'Crew hours', 'Crew', 'Equipment', 'Materials', 'Subcontractor', 'All costs']);
    fireEvent.click(show);
    expect(show.textContent).toBe('Show planned costs');
    expect(within(body).getAllByRole('table')).toHaveLength(1);
  });

  it('the project\'s own block is left out; "Edit the project" stands beside "Close the job" and "Undo the acceptance", no card', async () => {
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers');
    const body = bodyOf('Work, prices and papers');
    expect(within(body).queryByRole('group', { name: 'Project details' })).toBeNull();
    expect(within(body).queryByRole('heading', { level: 3, name: /· Maple St warehouse floor$/ })).toBeNull();
    const close = within(body).getByRole('button', { name: 'Close the job' });
    const edit = within(body).getByRole('button', { name: 'Edit the project' });
    const undo = within(body).getByRole('button', { name: 'Undo the acceptance' });
    const place = edit.parentElement!;
    expect(place).toContainElement(close);
    expect(place).toContainElement(undo);
    expect(place.className).toContain('flex');
    expect(place.closest('.shadow-sm')).toBe(body.closest('.shadow-sm')); // only the rows' own card
    fireEvent.click(edit);
    expect(within(body).queryByRole('button', { name: 'Edit the project' })).toBeNull();
    expect(within(body).getByRole('button', { name: 'Cancel' })).toBeTruthy();
  });
});

describe('8. Costs in the books, on a job\'s page', () => {
  it('no "From … to …" line under the dates; "About these figures" closed until pressed', async () => {
    const job = accept();
    await openProject(job);
    openRow('Costs in the books');
    const body = bodyOf('Costs in the books');
    expect(within(body).queryByText(/^From .+ to .+$/)).toBeNull();
    const about = within(body).getByRole('button', { name: 'About these figures' });
    expect(about.getAttribute('aria-expanded')).toBe('false');
    const list = document.getElementById(about.getAttribute('aria-controls')!)!;
    expect(list).not.toBeVisible();
    fireEvent.click(about);
    expect(about.getAttribute('aria-expanded')).toBe('true');
    expect(list).toBeVisible();
    expect(within(list).getAllByRole('listitem').length).toBeGreaterThan(0);
  });
});

describe('9. no card inside a card', () => {
  it('Daily reports, Crew and foreman\'s link, Work: no frame and shadow of their own; "Send the job by e-mail" is the second kind', async () => {
    const job = accept();
    report(job);
    await openProject(job);
    for (const name of ['Daily reports', "Crew and foreman's link", 'Work, prices and papers']) {
      openRow(name);
      const body = bodyOf(name);
      expect(body.querySelectorAll('.shadow-sm, .rounded-2xl')).toHaveLength(0);
    }
    openRow("Crew and foreman's link");
    expect(within(bodyOf("Crew and foreman's link")).getByRole('button', { name: 'Send the job by e-mail' }).className).toBe(button2Cls);
  });
});

describe('10. the undo\'s refusal: "invoices" said once', () => {
  it('sales_invoices and progress_invoices: "Found: invoices, documents."', async () => {
    const job = accept();
    w.js.of('org-1').carried[job.id] = ['sales_invoices', 'progress_invoices', 'documents'];
    await openProject(job);
    openRow('Work, prices and papers');
    fireEvent.click(screen.getByRole('button', { name: 'Undo the acceptance' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Undo the acceptance' }));
    expect(await screen.findByText('Found: invoices, documents.')).toBeTruthy();
  });

  it('progress_invoices alone: "Found: invoices."', async () => {
    const job = accept();
    w.js.of('org-1').carried[job.id] = ['progress_invoices'];
    await openProject(job);
    openRow('Work, prices and papers');
    fireEvent.click(screen.getByRole('button', { name: 'Undo the acceptance' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Undo the acceptance' }));
    expect(await screen.findByText('Found: invoices.')).toBeTruthy();
  });
});

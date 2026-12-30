// CON-7U commit 2 — the row "Invoices" and "Make invoice" (AM-551 B–E,
// AM-553 B 1–2). DENY first (a closed job, an undone job, the preview failed);
// the list (newest first, a deleted draft hidden, a press opens the books, by
// hand); Delete this draft (asked first, refused, lost); "Work ready to
// invoice"; the page of its own: the start values, the preview after 400 ms of
// quiet (old figures grey), the server's figures, tax_problem, the date and
// the note, the fully invoiced items; the table of typed quantities (shown =
// sent); every refusal of AM-551 D at its place; one client_key a form, a lost
// answer sent again, two presses, another business; "Change quantities" (the
// draft's numbers, a draft issued meanwhile); 60 items and 12 invoices.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, DROPPED, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';
import { PI_WORDS } from '@/test/invoicesStub';
import { MAPLE } from '@/test/estimatesStub';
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
// Started on the day it was accepted, Monday Dec 28: two past weekdays (28, 29).
const accept = (over: Record<string, unknown> = {}, est = maple.e): StubJob => {
  const res = w.js.accept(est.id, {
    version_no: est.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
    start_date: '2026-12-28', crew_id: maple.crew!.id, foreman_id: maple.dave!.id, superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id, ...over,
  });
  expect(res.status).toBe(201);
  w.js.foremanLink = 'used';
  return w.js.of('org-1').jobs.at(-1)!;
};
const item = (job: StubJob, k: number) => String(job.items[k].id);
// The foreman's reports: 40 m2 of slab on the 28th, 90 m2 of paint on the 29th.
const report = (job: StubJob) => {
  w.rs.seed('org-1', job, { day: '2026-12-28', items: [{ job_item_id: item(job, 0), quantity: '40', crew_hours: '8' }], people: [{ person_id: maple.dave!.id, hours: '8' }] });
  w.rs.seed('org-1', job, { day: '2026-12-29', items: [{ job_item_id: item(job, 1), quantity: '90', crew_hours: '8' }], people: [{ person_id: maple.dave!.id, hours: '8' }] });
};
// A progress invoice made at the server (as another tab would).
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
const bodyOf = (name: string) => document.getElementById(head(name).getAttribute('aria-controls')!) as HTMLElement;
const invoices = () => bodyOf('Invoices');
const lines = () => within(invoices()).queryAllByRole('listitem').map((li) => li.querySelector('a, span')?.textContent);
const field = (description: string) => screen.getByLabelText(`${description}: This invoice`) as HTMLInputElement;
const figure = (term: string) => screen.getByText(term, { selector: 'dt' }).nextElementSibling as HTMLElement;
const posts = (job: StubJob) => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith(`/jobs/${job.id}/progress-invoice/`));
const previews = (job: StubJob) => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith(`/jobs/${job.id}/progress-invoice/preview/`));
const lastPreviewBody = (job: StubJob) => previews(job).at(-1)!.body as { quantities?: { job_item_id: string; quantity: string }[]; issue_date?: string; replaces?: string };
const quiet = () => settle(470);
const type = (description: string, value: string) => fireEvent.change(field(description), { target: { value } });
const leave = (description: string) => fireEvent.blur(field(description));

describe('DENY: no invoice where the server invoices none', () => {
  it('an undone job: no row "Invoices", no preview', async () => {
    const job = accept();
    job.status = 'undone';
    await openProject(job);
    expect(screen.queryByRole('button', { name: /^Invoices/ })).toBeNull();
    expect(previews(job)).toEqual([]);
  });

  // CON-6R: the server before AM-556 E (since, a closed job's preview answers 200 with its figures: con6rInvoice.test.tsx).
  it('a closed job: the server\'s words in the row, no Make invoice, no line in "Needs you today"; ?invoice=new shows the job\'s page', async () => {
    const job = accept();
    report(job);
    Object.assign(job, { status: 'closed', close_reason: 'finished', closed_on: '2026-12-30' });
    const refused = { status: 409, data: { code: 'job_not_open', detail: PI_WORDS.job_not_open } } as never;
    w.answerNext('POST', (u) => u.endsWith('/progress-invoice/preview/'), refused);
    const view = await openProject(job);
    openRow('Invoices');
    expect(within(invoices()).getByText(PI_WORDS.job_not_open)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Make invoice' })).toBeNull();
    expect(screen.queryByText(/^Work ready to invoice/)).toBeNull();
    view.unmount();
    w.answerNext('POST', (u) => u.endsWith('/progress-invoice/preview/'), refused);
    await openProject(job, '?invoice=new');
    expect(screen.queryByRole('heading', { name: /^Progress invoice for / })).toBeNull();
    expect(posts(job)).toEqual([]);
  });

  it('the preview failed: the row opens by itself with the words and "Try again"; Try again asks once more', async () => {
    const job = accept();
    madeAtServer(job, [[0, '10']]);
    w.answerNext('POST', (u) => u.endsWith('/progress-invoice/preview/'), DROPPED);
    await openProject(job);
    await waitFor(() => expect(head('Invoices').getAttribute('aria-expanded')).toBe('true'));
    expect(within(invoices()).getByRole('alert')).toHaveTextContent('Could not load the invoices of this job.');
    expect(navType()).toBe('REPLACE');
    expect(screen.queryByRole('button', { name: 'Make invoice' })).toBeNull();
    fireEvent.click(within(invoices()).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(lines()).toEqual(['Progress invoice 1 · Draft · $1,568.50']));
    expect(previews(job)).toHaveLength(2);
  });
});

describe('the row "Invoices"', () => {
  it('newest first, a deleted draft hidden, its fact; a press opens the invoice in the books', async () => {
    const job = accept();
    const first = madeAtServer(job, [[0, '40']]);
    w.ps.issue('org-1', first, 'sent');
    const second = madeAtServer(job, [[1, '90']]);
    w.ps.handle('DELETE', `/api/accounting/sales-invoices/${second}/`);
    madeAtServer(job, [[1, '100']]);
    await openProject(job);
    expect(head('Invoices')).toHaveTextContent('1 sent, 1 draft');
    openRow('Invoices');
    expect(lines()).toEqual(['Progress invoice 3 · Draft · $1,499.00', 'Progress invoice 1 · #1001 · Dec 30, 2026 · Sent · $6,274.00']);
    fireEvent.click(within(invoices()).getByRole('link', { name: /^Progress invoice 1 / }));
    expect(screen.getByTestId('books-invoice').textContent).toBe(`/accounting/invoices/${first} null`);
  });

  it('a draft: "Change quantities" and "Delete this draft"; an issued one has neither', async () => {
    const job = accept();
    const first = madeAtServer(job, [[0, '40']]);
    w.ps.issue('org-1', first);
    madeAtServer(job, [[1, '90']]);
    await openProject(job);
    openRow('Invoices');
    const [draft, issued] = within(invoices()).getAllByRole('listitem');
    expect(within(draft).getByRole('button', { name: 'Change quantities' })).toBeTruthy();
    expect(within(draft).getByRole('button', { name: 'Delete this draft' })).toBeTruthy();
    expect(within(issued).queryAllByRole('button')).toEqual([]);
  });

  it('Delete this draft: asked first ("Nothing was sent."); Cancel sends nothing; Delete: the words, the list read again', async () => {
    const job = accept();
    const draft = madeAtServer(job, [[0, '40']]);
    await openProject(job);
    openRow('Invoices');
    fireEvent.click(within(invoices()).getByRole('button', { name: 'Delete this draft' }));
    const dialog = screen.getByRole('dialog', { name: 'Delete this draft?' });
    expect(within(dialog).getByText('Nothing was sent.')).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(w.sent().filter((s) => s.startsWith('DELETE'))).toEqual([]);
    fireEvent.click(within(invoices()).getByRole('button', { name: 'Delete this draft' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete this draft' }));
    expect(await within(invoices()).findByRole('status')).toHaveTextContent('The draft is deleted.');
    await waitFor(() => expect(lines()).toEqual([]));
    expect(w.sent().filter((s) => s.startsWith('DELETE'))).toEqual([`DELETE /sales-invoices/${draft}/`]);
    expect(previews(job)).toHaveLength(2);
  });

  it('Delete refused (issued in another tab meanwhile): the server\'s words in the dialog; nothing else changes', async () => {
    const job = accept();
    const draft = madeAtServer(job, [[0, '40']]);
    await openProject(job);
    openRow('Invoices');
    w.ps.issue('org-1', draft);
    fireEvent.click(within(invoices()).getByRole('button', { name: 'Delete this draft' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete this draft' }));
    expect(await within(screen.getByRole('dialog')).findByText(PI_WORDS.only_drafts_deleted)).toBeTruthy();
  });

  it('Delete lost: the words; the list read again (as the books hold it now)', async () => {
    const job = accept();
    madeAtServer(job, [[0, '40']]);
    await openProject(job);
    openRow('Invoices');
    w.answerNext('DELETE', (u) => u.includes('/sales-invoices/'), DROPPED);
    fireEvent.click(within(invoices()).getByRole('button', { name: 'Delete this draft' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete this draft' }));
    expect(await within(invoices()).findByRole('alert')).toHaveTextContent('We did not hear back from the server. The list below is as the books hold it now.');
    await waitFor(() => expect(previews(job)).toHaveLength(2));
    expect(lines()).toEqual(['Progress invoice 1 · Draft · $6,274.00']);
  });

  it('invoices of the project made by hand: one line under Make invoice (one, then two)', async () => {
    const job = accept();
    w.ps.seedByHand('org-1', job, '1200.00');
    const view = await openProject(job);
    openRow('Invoices');
    expect(within(invoices()).getByText('1 other invoice of this project, $1,200.00, is not counted here.')).toBeTruthy();
    view.unmount();
    w.ps.seedByHand('org-1', job, '3000.00');
    await openProject(job);
    openRow('Invoices');
    expect(within(invoices()).getByText('2 other invoices of this project, $4,200.00, are not counted here.')).toBeTruthy();
  });

  it('60 items and 12 invoices stand in the row and on the page', async () => {
    const recipe = JSON.parse(JSON.stringify(MAPLE.v1_201));
    recipe.items = Array.from({ length: 60 }, (_, i) => ({ ...recipe.items[0], position: i + 1, description: `Item ${i + 1}` }));
    const big = w.es.createEstimate('org-1', { job_name: 'N'.repeat(200), client_name: 'Harbourview Property Group', client_contact: '', site_address: '' });
    w.es.storeVersion(big, recipe, 'screen');
    const job = accept({}, big);
    for (let k = 0; k < 12; k += 1) {
      const id = madeAtServer(job, [[k, '1']]);
      if (k < 11) w.ps.issue('org-1', id);
    }
    await openProject(job);
    expect(head('Invoices')).toHaveTextContent('11 sent, 1 draft');
    openRow('Invoices');
    expect(lines()).toHaveLength(12);
    expect(lines()[0]).toMatch(/^Progress invoice 12 · Draft · /);
    expect(lines()[11]).toMatch(/^Progress invoice 1 · #1001 · /);
    fireEvent.click(within(invoices()).getByRole('button', { name: 'Make invoice' }));
    await screen.findByRole('button', { name: 'Make the draft' });
    expect(screen.getAllByLabelText(/: This invoice$/)).toHaveLength(60);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(`Progress invoice for ${'N'.repeat(200)}`);
  });
});

describe('"Work ready to invoice" in "Needs you today"', () => {
  it('the server\'s proposed work, with Make invoice (blue); nothing proposed: no line', async () => {
    const job = accept();
    const view = await openProject(job);
    expect(screen.queryByText(/^Work ready to invoice/)).toBeNull();
    view.unmount();
    report(job);
    await openProject(job);
    const section = screen.getByRole('heading', { level: 2, name: 'Needs you today' }).closest('section') as HTMLElement;
    expect(within(section).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Work ready to invoice: $7,623.10Make invoice']);
    fireEvent.click(within(section).getByRole('button', { name: 'Make invoice' }));
    await screen.findByRole('heading', { level: 1, name: 'Progress invoice for Maple St warehouse floor' });
    expect(where()).toBe(`/accounting/projects/${job.project.id}?invoice=new`);
    expect(navType()).toBe('PUSH');
  });

  it('all three lines together: the missing day, the work, the link', async () => {
    const job = accept({ start_date: '2026-12-24' });
    w.js.foremanLink = 'none';
    report(job);
    await openProject(job);
    const section = screen.getByRole('heading', { level: 2, name: 'Needs you today' }).closest('section') as HTMLElement;
    expect(within(section).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '2 daily reports are missingFill in',
      'Work ready to invoice: $7,623.10Make invoice',
      'Send Dave the linkE-mail the link', // CON-6R (AM-556 C 2): he has an address
    ]);
  });
});

describe('the page "Make invoice"', () => {
  it('the head, the line, each item with what is reported and invoiced, the proposed numbers, the amounts and the four figures: the server\'s', async () => {
    const job = accept();
    report(job);
    const answer = w.ps.preview('org-1', job, {}).data as Record<string, string>;
    await openForm(job);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Progress invoice for Maple St warehouse floor');
    expect(screen.getByText('We filled in what your foreman reported and you have not invoiced yet. Change a number if you want.')).toBeTruthy();
    expect(screen.getByText('Reported 40 of 400 m2 · Invoiced 0')).toBeTruthy();
    expect(screen.getByText('Reported 90 of 900 m2 · Invoiced 0')).toBeTruthy();
    expect(field('Slab on grade').value).toBe('40');
    expect(field('Paint').value).toBe('90');
    expect(field('Cleaning').value).toBe('0');
    expect(screen.getByRole('button', { name: 'All that is left (400)' })).toBeTruthy();
    expect(screen.getByText('$6,274.00')).toBeTruthy();
    expect(screen.getByText('$1,349.10')).toBeTruthy();
    expect(figure('Work')).toHaveTextContent('$7,623.10');
    expect(figure('Holdback 10%')).toHaveTextContent(`$${Number(answer.holdback).toLocaleString('en-CA', { minimumFractionDigits: 2 })}`);
    expect(figure('GST')).toHaveTextContent(`$${Number(answer.tax_now).toLocaleString('en-CA', { minimumFractionDigits: 2 })}`);
    expect(figure('To pay now')).toHaveTextContent(`$${Number(answer.due_now).toLocaleString('en-CA', { minimumFractionDigits: 2 })}`);
    // One preview: the first answer is already the preview of the start values.
    await quiet();
    expect(previews(job)).toHaveLength(1);
    expect(previews(job)[0].body).toEqual({});
  });

  it('the figures are the server\'s, never a sum of the page', async () => {
    const job = accept();
    report(job);
    const real = w.ps.preview('org-1', job, {}).data as Record<string, unknown>;
    w.answerNext('POST', (u) => u.endsWith('/progress-invoice/preview/'), { status: 200, data: { ...real, work: '1.00', holdback: '2.00', tax_now: '3.00', due_now: '4.00' } });
    await openForm(job);
    expect(figure('Work')).toHaveTextContent('$1.00');
    expect(figure('Holdback 10%')).toHaveTextContent('$2.00');
    expect(figure('GST')).toHaveTextContent('$3.00');
    expect(figure('To pay now')).toHaveTextContent('$4.00');
  });

  it('nothing reported: "Nothing new was reported. Type what you want to invoice."; every field 0', async () => {
    const job = accept();
    await openForm(job);
    expect(screen.getByText('Nothing new was reported. Type what you want to invoice.')).toBeTruthy();
    expect(screen.queryByText(/^We filled in/)).toBeNull();
    expect(screen.getAllByLabelText(/: This invoice$/).map((f) => (f as HTMLInputElement).value)).toEqual(['0', '0', '0']);
  });

  it('typing: one preview after 400 ms of quiet, with the typed quantities; the old figures grey meanwhile; then the server\'s', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    type('Slab on grade', '4');
    type('Slab on grade', '45');
    await settle(200);
    expect(previews(job)).toHaveLength(1);
    const release = w.holdNext('POST', (u) => u.endsWith('/progress-invoice/preview/'));
    await quiet();
    expect(previews(job)).toHaveLength(2);
    expect(lastPreviewBody(job)).toEqual({ quantities: [{ job_item_id: item(job, 0), quantity: '45' }, { job_item_id: item(job, 1), quantity: '90' }, { job_item_id: item(job, 2), quantity: '0' }] });
    expect(figure('Work')).toHaveTextContent('$7,623.10');
    expect(figure('Work')).toHaveAttribute('aria-busy', 'true');
    release();
    await waitFor(() => expect(figure('Work')).toHaveTextContent('$8,407.35'));
    expect(figure('Work')).not.toHaveAttribute('aria-busy');
    expect(screen.getByText('$7,058.25')).toBeTruthy();
  });

  it('"All that is left (400)" puts the server\'s left in the field', async () => {
    const job = accept();
    madeAtServer(job, [[0, '40']]);
    const answer = w.ps.preview('org-1', job, {}).data as { items: { left: string }[] };
    expect(answer.items[0].left).toBe('360.000');
    w.ps.issue('org-1', w.ps.of('org-1').invoices[0].id);
    await openForm(job);
    fireEvent.click(screen.getByRole('button', { name: 'All that is left (360)' }));
    expect(field('Slab on grade').value).toBe('360');
  });

  it('items with nothing left are closed together: "1 item is fully invoiced"; opened, they stand as the others', async () => {
    const job = accept();
    w.ps.issue('org-1', madeAtServer(job, [[2, '900']]));
    await openForm(job);
    const group = screen.getByRole('button', { name: /^1 item is fully invoiced/ });
    expect(group).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('textbox', { name: 'Cleaning: This invoice' })).toBeNull();
    fireEvent.click(group);
    expect(screen.getByRole('textbox', { name: 'Cleaning: This invoice' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^All that is left \(0\)/ })).toBeNull();
  });

  it('without the key `left` (the server before CON-7b commit 4): no "All that is left", no group', async () => {
    const job = accept();
    w.ps.keys = false;
    w.ps.issue('org-1', madeAtServer(job, [[2, '900']]));
    await openForm(job);
    expect(screen.queryByRole('button', { name: /^All that is left/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /fully invoiced/ })).toBeNull();
    expect(screen.getAllByLabelText(/: This invoice$/)).toHaveLength(3);
  });

  it('tax_problem: its words in place of the figures; the draft can still be made', async () => {
    const job = accept();
    report(job);
    w.ps.taxProblem = { code: 'tax_unconfigured', detail: 'Set up sales tax for this company first.' };
    await openForm(job);
    expect(figure('Work')).toHaveTextContent('$7,623.10');
    expect(screen.queryByText('GST', { selector: 'dt' })).toBeNull();
    expect(screen.queryByText('To pay now', { selector: 'dt' })).toBeNull();
    expect(screen.getByText('Set up sales tax for this company first.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await waitFor(() => expect(screen.getByTestId('books-invoice')).toBeTruthy());
  });

  it('"Date and note": closed; the company\'s day; the date sent only when changed, the note only when written', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    const row = screen.getByRole('button', { name: /^Date and note/ });
    expect(row).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(row);
    expect(screen.getByLabelText('Date')).toHaveValue('2026-12-30');
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await waitFor(() => expect(posts(job)).toHaveLength(1));
    expect(Object.keys(posts(job)[0].body as object).sort()).toEqual(['client_key', 'quantities', 'seen']); // CON-6R (AM-556 D): seen always
  });

  it('a changed date and a note are sent; the date asks the preview again', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    fireEvent.click(screen.getByRole('button', { name: /^Date and note/ }));
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-31' } });
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Draw 1, PO-77' } });
    await quiet();
    expect(lastPreviewBody(job).issue_date).toBe('2026-12-31');
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await waitFor(() => expect(posts(job)).toHaveLength(1));
    expect(posts(job)[0].body).toMatchObject({ issue_date: '2026-12-31', notes: 'Draw 1, PO-77' });
  });
});

describe('the typed quantities: what is shown on leaving the field is what is sent (C 6)', () => {
  const table: [string, string][] = [
    ['1,234', '1234'],
    ['1,234.5', '1234.5'],
    ['0,500', '0.5'],
    ['1,5', '1.5'],
    ['1,23', '1.23'],
    ['01,234', '1.234'],
    ['12.5', '12.5'],
    ['12.500', '12.5'],
    [' 7 ', '7'],
    ['007', '7'],
    ['1.', '1'],
    ['', '0'],
  ];
  it('each typed form, left: the field shows the text the preview and the draft get', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    for (const [typed, shown] of table) {
      type('Paint', typed);
      leave('Paint');
      expect(field('Paint').value).toBe(shown);
      await quiet();
      expect(lastPreviewBody(job).quantities![1]).toEqual({ job_item_id: item(job, 1), quantity: shown });
    }
    type('Paint', '0,500');
    leave('Paint');
    const shown = field('Paint').value;
    expect(shown).toBe('0.5');
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await waitFor(() => expect(posts(job)).toHaveLength(1));
    expect((posts(job)[0].body as { quantities: unknown[] }).quantities[1]).toEqual({ job_item_id: item(job, 1), quantity: shown });
  }, 20000);

  const wrong: [string, string][] = [
    ['1.2345', 'Too many decimals.'],
    ['123456789', 'Too many digits.'],
    ['abc', 'Not valid.'],
    ['1,2,3', 'Not valid.'],
    ['-4', 'Not valid.'],
    ['.', 'Not valid.'],
  ];
  it('a wrong number: the words at the field on leaving it; no preview, no draft; the field takes the focus at the press', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    for (const [typed, words] of wrong) {
      type('Paint', typed);
      leave('Paint');
      expect(field('Paint')).toHaveAttribute('aria-invalid', 'true');
      expect(field('Paint').value).toBe(typed);
      expect(screen.getByText(words)).toBeTruthy();
    }
    await quiet();
    expect(previews(job)).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await settle();
    expect(posts(job)).toEqual([]);
    expect(document.activeElement).toBe(field('Paint'));
  });
});

describe('Make the draft', () => {
  it('one POST: a client_key and the quantities as shown; the books\' invoice opens in place of the form (Back: the job)', async () => {
    const job = accept();
    report(job);
    renderJobs({ path: `/accounting/projects/${job.project.id}`, history: [] });
    await findJobHeading('26-001');
    await settle();
    openRow('Invoices');
    fireEvent.click(within(invoices()).getByRole('button', { name: 'Make invoice' }));
    await screen.findByRole('button', { name: 'Make the draft' });
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    const shown = await screen.findByTestId('books-invoice');
    const made = w.ps.of('org-1').invoices[0];
    expect(shown.textContent).toBe(`/accounting/invoices/${made.id} {"progressDraft":{"days":null}}`);
    expect(posts(job)).toHaveLength(1);
    const body = posts(job)[0].body as { client_key: string; quantities: unknown[] };
    expect(body.client_key).toMatch(/^[0-9a-f-]{36}$/);
    expect(body.quantities).toEqual([{ job_item_id: item(job, 0), quantity: '40' }, { job_item_id: item(job, 1), quantity: '90' }, { job_item_id: item(job, 2), quantity: '0' }]);
    expect(navType()).toBe('REPLACE');
    fireEvent.click(screen.getByTestId('browser-back'));
    await findJobHeading('26-001');
    expect(where()).toBe(`/accounting/projects/${job.project.id}?row=invoices`);
  });

  it('a job of 45 days: the books\' invoice gets the days (its page says them, commit 3)', async () => {
    const job = accept();
    job.payment_days = 45;
    report(job);
    await openForm(job);
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    expect((await screen.findByTestId('books-invoice')).textContent).toMatch(/\{"progressDraft":\{"days":45\}\}$/);
  });

  it('over the contract: the server\'s words at each item with "Left: <n>"; the field takes the focus; nothing made', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    type('Slab on grade', '500');
    leave('Slab on grade');
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await waitFor(() => expect(field('Slab on grade')).toHaveAttribute('aria-invalid', 'true'));
    // AM-555 B 4: no "Left: 400" when "All that is left (400)" stands under the words.
    const words = screen.getByText(PI_WORDS.over_contract);
    expect(words.textContent).toBe(PI_WORDS.over_contract);
    expect(within(words.closest('li') as HTMLElement).getByRole('button', { name: 'All that is left (400)' })).toBeTruthy();
    expect(field('Paint')).not.toHaveAttribute('aria-invalid');
    expect(document.activeElement).toBe(field('Slab on grade'));
    expect(screen.queryByText(/credit note/)).toBeNull();
    expect(w.ps.of('org-1').invoices).toEqual([]);
  });

  it('may_confirm: "There is a credit note on this job. Invoice this work again?" No sends nothing; Yes sends again with confirm_over and the same key', async () => {
    const job = accept();
    report(job);
    w.ps.of('org-1').creditNote[job.id] = true;
    await openForm(job);
    type('Slab on grade', '500');
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    const ask = await screen.findByText('There is a credit note on this job. Invoice this work again?');
    fireEvent.click(within(ask.parentElement as HTMLElement).getByRole('button', { name: 'No' }));
    expect(screen.queryByText(/credit note/)).toBeNull();
    expect(posts(job)).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    fireEvent.click(within((await screen.findByText(/^There is a credit note/)).parentElement as HTMLElement).getByRole('button', { name: 'Yes' }));
    await screen.findByTestId('books-invoice');
    const [a, , c] = posts(job).map((p) => p.body as { client_key: string; confirm_over?: boolean });
    expect(c.confirm_over).toBe(true);
    expect(c.client_key).toBe(a.client_key);
    expect(a.confirm_over).toBeUndefined();
  });

  const refusals: [string, () => void | Promise<void>, string][] = [
    // AM-555 B 5: with the server's work at 0.00 the press sends nothing; the
    // server can still answer nothing_to_invoice (another tab invoiced meanwhile).
    ['nothing_to_invoice', () => void w.answerNext('POST', (u) => u.endsWith('/progress-invoice/'), { status: 409, data: { code: 'nothing_to_invoice', detail: PI_WORDS.nothing_to_invoice } }), PI_WORDS.nothing_to_invoice],
    ['revenue_account_missing', () => void (w.ps.of('org-1').revenueAccounts = 0), PI_WORDS.revenue_account_missing],
    ['holdback_too_high', () => void w.answerNext('POST', (u) => u.endsWith('/progress-invoice/'), { status: 409, data: { code: 'holdback_too_high', detail: PI_WORDS.holdback_too_high } }), PI_WORDS.holdback_too_high],
    ['client_key_used', () => void w.answerNext('POST', (u) => u.endsWith('/progress-invoice/'), { status: 409, data: { code: 'client_key_used', detail: PI_WORDS.client_key_used } }), PI_WORDS.client_key_used],
    ['429', () => void w.answerNext('POST', (u) => u.endsWith('/progress-invoice/'), { status: 429, data: { detail: 'Request was throttled. Expected available in 3593 seconds.' } }), 'Request was throttled. Expected available in 3593 seconds.'],
  ];
  for (const [name, arrange, words] of refusals) {
    it(`${name}: the server's words above the button; nothing made`, async () => {
      const job = accept();
      await openForm(job);
      // CON-7U (AM-555 B 5): work above 0.00 first, or the press sends nothing.
      type('Slab on grade', '10');
      await quiet();
      await arrange();
      fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
      expect(await screen.findByText(words)).toBeTruthy();
      expect(screen.queryByTestId('books-invoice')).toBeNull();
    });
  }

  it('job_not_open (closed in another tab while the form was open): the server\'s words; nothing made', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    Object.assign(job, { status: 'closed', close_reason: 'finished', closed_on: '2026-12-30' });
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    expect(await screen.findByText(PI_WORDS.job_not_open)).toBeTruthy();
    expect(w.ps.of('org-1').invoices).toEqual([]);
  });

  it('invalid_invoice at a quantity: the server\'s words at that item\'s field', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    w.answerNext('POST', (u) => u.endsWith('/progress-invoice/'), {
      status: 400, data: { code: 'invalid_invoice', detail: PI_WORDS.invalid_invoice, problems: [{ place: 'quantities 2', field: 'quantity', code: 'min_value', detail: 'Too small.' }] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await waitFor(() => expect(field('Paint')).toHaveAttribute('aria-invalid', 'true'));
    expect(within(field('Paint').closest('li') as HTMLElement).getByText('Too small.')).toBeTruthy();
    expect(document.activeElement).toBe(field('Paint'));
  });

  it('the revenue account only when the server asks for it: the picker opens in "Date and note" with the revenue accounts; the chosen one is sent', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    expect(screen.queryByLabelText('Revenue account')).toBeNull();
    expect(w.sent().filter((s) => s.includes('/accounts/'))).toEqual([]);
    w.answerNext('POST', (u) => u.endsWith('/progress-invoice/'), {
      status: 400, data: { code: 'invalid_invoice', detail: PI_WORDS.invalid_invoice, problems: [{ place: 'body', field: 'account', code: 'invalid', detail: 'Choose an active revenue account.' }] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    const picker = (await screen.findByLabelText('Revenue account')) as HTMLSelectElement;
    expect(screen.getByRole('button', { name: /^Date and note/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByText('Choose an active revenue account.')).toBeTruthy();
    await waitFor(() => expect(within(picker).getAllByRole('option').map((o) => o.textContent)).toEqual(['', '4000 · Contract revenue', '4100 · Change orders']));
    fireEvent.change(picker, { target: { value: 'acc00000-0000-4000-8000-000000004100' } });
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await screen.findByTestId('books-invoice');
    expect(posts(job)[1].body).toMatchObject({ account: 'acc00000-0000-4000-8000-000000004100' });
  });

  it('a lost answer: sent again once with the same key; one draft', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    w.answerNext('POST', (u) => u.endsWith('/progress-invoice/'), DROPPED);
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await screen.findByTestId('books-invoice');
    const [a, b] = posts(job).map((p) => p.body as { client_key: string });
    expect(posts(job)).toHaveLength(2);
    expect(b).toEqual(a);
    expect(w.ps.of('org-1').invoices).toHaveLength(1);
  });

  it('lost twice: the words; the next press sends the same key, and the server answers with the one draft', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    // The first press reaches the server and makes the draft, but both answers are lost.
    w.answerNext('POST', (u) => u.endsWith('/progress-invoice/'), { status: 502, data: {} });
    w.answerNext('POST', (u) => u.endsWith('/progress-invoice/'), DROPPED);
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    expect(await screen.findByText('We did not hear back from the server. Press "Make the draft" again: it will not make a second invoice.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await screen.findByTestId('books-invoice');
    expect(new Set(posts(job).map((p) => (p.body as { client_key: string }).client_key)).size).toBe(1);
    expect(w.ps.of('org-1').invoices).toHaveLength(1);
  });

  it('two presses in one moment: one POST', async () => {
    const job = accept();
    report(job);
    await openForm(job);
    const release = w.holdNext('POST', (u) => u.endsWith('/progress-invoice/'));
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    fireEvent.click(screen.getByRole('button', { name: 'Making the draft…' }));
    fireEvent.submit(screen.getByRole('button', { name: 'Making the draft…' }).closest('form')!);
    await settle(20);
    expect(posts(job)).toHaveLength(1);
    release();
    await screen.findByTestId('books-invoice');
    expect(posts(job)).toHaveLength(1);
  });

  it('another business chosen while the POST is out: silence (no page, no words)', async () => {
    const job = accept();
    report(job);
    const view = await openForm(job);
    const release = w.holdNext('POST', (u) => u.endsWith('/progress-invoice/'));
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    await settle(20);
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle(120);
    expect(screen.queryByTestId('books-invoice')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('Change quantities (a draft made from the job)', () => {
  it('opens the same page with the draft\'s numbers (in_draft); no "We filled in" line; the POST replaces the draft', async () => {
    const job = accept();
    report(job);
    const draft = madeAtServer(job, [[0, '12.5'], [1, '30']]);
    await openProject(job);
    openRow('Invoices');
    fireEvent.click(within(invoices()).getByRole('button', { name: 'Change quantities' }));
    await screen.findByRole('button', { name: 'Make the draft' });
    expect(where()).toBe(`/accounting/projects/${job.project.id}?row=invoices&invoice=${draft}`);
    expect(previews(job).at(-1)!.body).toEqual({ replaces: draft });
    expect(field('Slab on grade').value).toBe('12.5');
    expect(field('Paint').value).toBe('30');
    expect(field('Cleaning').value).toBe('0');
    expect(screen.queryByText(/^We filled in/)).toBeNull();
    expect(screen.queryByText(/^Nothing new was reported/)).toBeNull();
    await quiet();
    expect(lastPreviewBody(job)).toEqual({ quantities: [{ job_item_id: item(job, 0), quantity: '12.5' }, { job_item_id: item(job, 1), quantity: '30' }, { job_item_id: item(job, 2), quantity: '0' }], replaces: draft });
    type('Paint', '45');
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    expect((await screen.findByTestId('books-invoice')).textContent).toMatch(new RegExp(`^/accounting/invoices/${draft} `));
    expect(posts(job)[0].body).toMatchObject({ replaces: draft, quantities: [{ job_item_id: item(job, 0), quantity: '12.5' }, { job_item_id: item(job, 1), quantity: '45' }, { job_item_id: item(job, 2), quantity: '0' }] });
    expect(w.ps.of('org-1').invoices).toHaveLength(1);
  });

  it('without the key in_draft (the server before CON-7b commit 4): the fields start empty', async () => {
    const job = accept();
    const draft = madeAtServer(job, [[0, '12.5']]);
    w.ps.keys = false;
    await openForm(job, `?invoice=${draft}`);
    expect(screen.getAllByLabelText(/: This invoice$/).map((f) => (f as HTMLInputElement).value)).toEqual(['', '', '']);
  });

  it('the draft issued before the page opened: the server\'s words, no fields', async () => {
    const job = accept();
    const draft = madeAtServer(job, [[0, '12.5']]);
    w.ps.issue('org-1', draft);
    renderJobs({ path: `/accounting/projects/${job.project.id}?invoice=${draft}` });
    expect(await screen.findByText(PI_WORDS.not_a_draft)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Make the draft' })).toBeNull();
  });

  it('the draft issued meanwhile (another tab): the press gets the server\'s words; nothing changes in the books', async () => {
    const job = accept();
    const draft = madeAtServer(job, [[0, '12.5']]);
    await openForm(job, `?invoice=${draft}`);
    w.ps.issue('org-1', draft);
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    expect(await screen.findByText(PI_WORDS.not_a_draft)).toBeTruthy();
    expect(w.ps.of('org-1').invoices[0].lines).toHaveLength(1);
    expect(screen.queryByTestId('books-invoice')).toBeNull();
  });

  it('"← Maple St warehouse floor" goes back to the job\'s page (the form replaced)', async () => {
    const job = accept();
    await openForm(job);
    fireEvent.click(screen.getByRole('button', { name: '← Maple St warehouse floor' }));
    await findJobHeading('26-001');
    expect(where()).toBe(`/accounting/projects/${job.project.id}`);
    expect(navType()).toBe('REPLACE');
  });
});

// The browser walk (AM-550 B, Chrome at 1280 and 375 px): one blue button a
// screen, a link that looks like one without a mouse, and nothing that breaks
// or splits on a phone.
describe('the walk: one blue button, links that look like links, phone spacing', () => {
  const needsList = () => screen.getByRole('heading', { level: 2, name: 'Needs you today' }).closest('section')!.querySelector('ul')!;

  it('"Make invoice" is blue once: in "Needs you today"; the row\'s own is the second kind', async () => {
    const job = accept();
    report(job);
    await openProject(job);
    openRow('Invoices');
    const presses = screen.getAllByRole('button', { name: 'Make invoice' });
    expect(presses).toHaveLength(2);
    expect(presses.filter((b) => b.className === buttonCls)).toHaveLength(1);
    expect(needsList()).toContainElement(presses.find((b) => b.className === buttonCls)!);
    expect(within(invoices()).getByRole('button', { name: 'Make invoice' }).className).toBe(button2Cls);
  });

  it('a progress invoice in the row is underlined without a hover (a phone has none)', async () => {
    const job = accept();
    madeAtServer(job, [[0, '40']]);
    await openProject(job);
    openRow('Invoices');
    const link = within(invoices()).getByRole('link', { name: /^Progress invoice 1 / });
    expect(link).toHaveClass('underline');
    expect(link).not.toHaveClass('hover:underline');
  });

  it('a figure never breaks inside its amount: one a line on a phone, three side by side from 640 px', async () => {
    const job = accept();
    await openProject(job);
    await waitFor(() => expect(figure('Left').textContent).not.toBe('…'));
    for (const term of ['Contract', 'Invoiced', 'Left']) expect(figure(term)).toHaveClass('whitespace-nowrap');
    expect(figure('Contract').closest('dl')).toHaveClass('grid-cols-1', 'sm:grid-cols-3');
  });

  it('"Needs you today": each button stays beside its words', async () => {
    const job = accept();
    report(job);
    await openProject(job);
    const items = within(needsList()).getAllByRole('listitem');
    expect(items.length).toBeGreaterThan(0);
    for (const li of items) {
      expect(li).not.toHaveClass('flex-wrap');
      expect(within(li).getByRole('button').parentElement).toHaveClass('shrink-0');
    }
  });

  it('a daily report: "Open" and "Correct" stay together', async () => {
    const job = accept();
    report(job);
    await openProject(job);
    openRow('Daily reports');
    const body = bodyOf('Daily reports');
    const opens = within(body).getAllByRole('button', { name: /^Open/ });
    const corrects = within(body).getAllByRole('button', { name: /^Correct/ });
    expect(opens).toHaveLength(2);
    opens.forEach((b, i) => {
      expect(b.parentElement).toBe(corrects[i].parentElement);
      expect(b.parentElement).toHaveClass('shrink-0');
    });
  });
});

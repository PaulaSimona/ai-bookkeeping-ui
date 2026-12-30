// CON-6O commit 2 — the office fills in and corrects a day (AM-542 D 3, B 4 to
// B 7, AM-543): DENY first (a closed job, a weekend: nothing to fill in); Fill
// in with the crew first and the others from "Add a person" (commit 3), the items that have an id (five open, more from
// the list), other work, equipment, a note, the line before Save, 7,5 as 7.5;
// an item without an id has no quantity field; Correct with the stored
// numbers and a new key; the same client_key at every try; the first numbers
// that arrived; quantity_over; report_exists and report_changed; every refusal
// at its place; nothing filled in; two presses; another business while it
// saves; 40 people.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, rowFact, LOST, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';
import { seedMachine, seedPerson, seedPersonRate } from '@/test/constructionStub';
import { constructionOrg } from '@/test/estimatesHarness';
import { MAPLE } from '@/test/estimatesStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: JobWired;
let maple: ReturnType<typeof seedMapleJob>;
const CLIENT = 'c11e0000-0000-4000-8000-0000000000cc';
const TZ = process.env.TZ;

beforeEach(() => {
  process.env.TZ = 'UTC';
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireJobs(mock, () => h.org.activeOrgId);
  maple = seedMapleJob(w, 'org-1');
  w.cs.today = '2026-12-29';
  w.es.of('org-1').clients.push({ id: CLIENT, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
});
afterEach(() => {
  process.env.TZ = TZ;
  vi.restoreAllMocks();
});

const settle = (ms = 40) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const accept = (over: Record<string, unknown> = {}, est = maple.e): StubJob => {
  const res = w.js.accept(est.id, {
    version_no: est.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
    start_date: '2026-12-01', crew_id: maple.crew!.id, foreman_id: maple.dave!.id, superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id, ...over,
  });
  expect(res.status).toBe(201);
  return w.js.of('org-1').jobs.at(-1)!;
};
const openProject = async (job: StubJob) => {
  const view = renderJobs({ path: `/accounting/projects/${job.project.id}` });
  await findJobHeading(job.job_number);
  openRow('Daily reports'); // CON-7U: the part stands in this row
  await waitFor(() => expect(within(days()).queryByText('Loading the daily reports…')).toBeNull());
  return view;
};
const days = () => screen.getByRole('heading', { level: 3, name: 'Daily reports' }).closest('section') as HTMLElement;
const dayRow = (text: string) => within(days()).getAllByRole('listitem').find((li) => li.parentElement?.getAttribute('aria-labelledby') && li.textContent?.startsWith(text))!;
const form = () => screen.getByRole('form') as HTMLElement;
const fillIn = async (day: string) => {
  fireEvent.click(within(dayRow(day)).getByRole('button', { name: /^Fill in / }));
  const f = await screen.findByRole('form', { name: new RegExp(`^Fill in ${day}`) });
  await waitFor(() => expect(within(f).queryByText('Loading the people…')).toBeNull());
  await waitFor(() => expect(within(f).getByLabelText('Dave Miller')).toBeTruthy());
  return f;
};
const type = (label: string | RegExp, value: string, scope: HTMLElement = form()) => fireEvent.change(within(scope).getByLabelText(label), { target: { value } });
const save = (scope: HTMLElement = form()) => fireEvent.click(within(scope).getByRole('button', { name: 'Save' }));
const posts = () => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith('/construction/reports/'));
const lastBody = () => posts().at(-1)!.body as Record<string, any>;
const dave = () => maple.dave!;
const reports = () => w.rs.of('org-1').reports;
const itemCard = (description: string, scope: HTMLElement = form()) => within(scope).getAllByText(description).map((p) => p.parentElement as HTMLElement).find((d) => d.className.includes('rounded-lg'))!;

describe('DENY: nothing to fill in where nothing may be filled in', () => {
  it('a closed job: no Fill in, no Correct', async () => {
    const job = accept();
    w.rs.seed('org-1', job, { day: '2026-12-21', people: [{ person_id: dave().id, hours: '8' }] });
    job.status = 'closed';
    job.closed_on = '2026-12-22';
    job.close_reason = 'finished';
    job.closed_at = w.js.now;
    await openProject(job);
    expect(within(days()).queryByRole('button', { name: /^Fill in/ })).toBeNull();
    expect(within(days()).queryByRole('button', { name: /^Correct/ })).toBeNull();
    expect(within(days()).getAllByRole('button', { name: /^Open/ })).toHaveLength(1);
  });

  it('an open job: Fill in on a missing day only (not a weekend, not a sent day); Correct on a report', async () => {
    const job = accept();
    w.rs.seed('org-1', job, { day: '2026-12-29', people: [{ person_id: dave().id, hours: '8' }] });
    await openProject(job);
    expect(within(dayRow('Tuesday, Dec 29')).queryByRole('button', { name: /^Fill in/ })).toBeNull();
    expect(within(dayRow('Tuesday, Dec 29')).getByRole('button', { name: /^Correct Tuesday, Dec 29, 2026 Crew 1/ })).toBeTruthy();
    expect(within(dayRow('Monday, Dec 28')).getByRole('button', { name: 'Fill in Monday, Dec 28, 2026' })).toBeTruthy();
    expect(within(dayRow('Sunday, Dec 27')).queryByRole('button')).toBeNull();
  });
});

describe('Fill in (D 3)', () => {
  it('every active person, the items with an id, other work, equipment, a note; the line; Saved.; the days and the job read again', async () => {
    const job = accept();
    const gone = seedPerson(maple.o, { full_name: 'Old Hand', active: false });
    const loader = seedMachine(maple.o, 'Loader 3', 'owned', '68.37');
    seedMachine(maple.o, 'Old Truck', 'owned', '10.00', [], 'retired');
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    await waitFor(() => expect(document.activeElement).toBe(within(f).getByRole('heading', { level: 4, name: 'Fill in Monday, Dec 28, 2026' })));
    expect(within(f).queryByLabelText('Old Hand')).toBeNull();
    // Commit 3 (AM-546 2): the crew first; Sue, outside the crew, from "Add a person".
    expect(within(f).queryByLabelText('Sue Super')).toBeNull();
    const add = within(f).getByRole('combobox', { name: 'Add a person' }) as HTMLSelectElement;
    expect([...add.options].map((o) => o.text)).not.toContain('Old Hand');
    fireEvent.change(add, { target: { value: maple.sue!.id } });
    expect(within(f).getByLabelText('Sue Super')).toBeTruthy();
    const withId = job.items.filter((i) => i.id);
    expect(within(f).getAllByText(/ so far$/)).toHaveLength(Math.min(5, withId.length));
    const first = withId[0];
    expect(within(itemCard(String(first.description))).getByText(`0 of 400 ${first.unit} so far`)).toBeTruthy();
    type('Dave Miller', '7,5');
    type('Sue Super', '8');
    type(`Quantity (${first.unit})`, '12', itemCard(String(first.description)));
    // CON-6R (AM-556 A 2): People follows "Who worked" (2) until typed; Hours each.
    type('Hours each', '4', itemCard(String(first.description)));
    expect((within(itemCard(String(first.description))).getByLabelText('People') as HTMLInputElement).value).toBe('2');
    expect(within(itemCard(String(first.description))).getByText('Total 8 h')).toBeTruthy();
    type('People', '1', itemCard('Other work (travel, waiting)'));
    type('Hours each', '1.5', itemCard('Other work (travel, waiting)'));
    expect(within(itemCard('Other work (travel, waiting)')).getByText('Total 1.5 h')).toBeTruthy();
    fireEvent.click(within(f).getByRole('button', { name: 'Add equipment' }));
    const eq = within(f).getByRole('combobox', { name: 'Equipment' }) as HTMLSelectElement;
    expect([...eq.options].map((o) => o.text)).toEqual(['Choose equipment', 'Loader 3']);
    fireEvent.change(eq, { target: { value: loader.id } });
    type('Hours', '4');
    fireEvent.change(within(f).getByRole('combobox', { name: 'On' }), { target: { value: String(first.id) } });
    type('Note', 'Rain after 3.');
    expect(within(f).getByText('2 people, 15.5 h. 1 item, other work.')).toBeTruthy(); // AM-557 6
    save();
    const said = await within(days()).findByRole('status');
    expect(said).toHaveTextContent('Saved.');
    await waitFor(() => expect(document.activeElement).toBe(said));
    expect(posts()).toHaveLength(1);
    const body = lastBody();
    expect(Object.keys(body).sort()).toEqual(['client_key', 'day', 'items', 'job_id', 'machines', 'note', 'people']);
    expect(body).toMatchObject({
      job_id: job.id, day: '2026-12-28', note: 'Rain after 3.',
      people: [{ person_id: dave().id, hours: '7.5' }, { person_id: maple.sue!.id, hours: '8' }],
      items: [{ job_item_id: String(first.id), quantity: '12', workers: 2, hours_each: '4' }, { job_item_id: null, quantity: '0', workers: 1, hours_each: '1.5' }],
      machines: [{ machine_id: loader.id, job_item_id: String(first.id), hours: '4' }],
    });
    expect(body.client_key).toMatch(/^[0-9a-f-]{36}$/);
    // The saved report opened below its day; the day is Sent; the job shows what is reported.
    await screen.findByRole('heading', { level: 4, name: 'Report of Monday, Dec 28, 2026' });
    await waitFor(() => expect(dayRow('Monday, Dec 28').textContent).toMatch(/^Monday, Dec 28, 2026Sent/));
    // AM-557 4: the counts stand in the row's fact, without the parts that are 0; no line of counts inside.
    await waitFor(() => expect(rowFact('Daily reports')).toBe('1 sent, 19 missing'));
    expect(within(days()).queryByText(/^Sent \d+ · No work \d+ · Missing \d+$/)).toBeNull();
    openRow('Work, prices and papers'); // CON-7U: the items stand in this row
    const part = screen.getByRole('heading', { level: 1 }).closest('section') as HTMLElement;
    await waitFor(() => expect(within(within(part).getByRole('table')).getAllByRole('row')[1].textContent).toContain(`12 ${first.unit}`));
    void gone;
  });

  it('more than five items: the rest are chosen from a list', async () => {
    const recipe = JSON.parse(JSON.stringify(MAPLE.v1_201));
    recipe.items = Array.from({ length: 8 }, (_, i) => ({ ...recipe.items[0], position: i + 1, description: `Item ${i + 1}` }));
    const big = w.es.createEstimate('org-1', { job_name: 'Eight items', client_name: 'Harbourview Property Group', client_contact: '', site_address: '' });
    w.es.storeVersion(big, recipe, 'screen');
    const job = accept({}, big);
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    expect(within(f).getAllByText(/ so far$/)).toHaveLength(5);
    const add = within(f).getByRole('combobox', { name: 'Add an item' }) as HTMLSelectElement;
    expect([...add.options].map((o) => o.text)).toEqual(['Choose an item', 'Item 6', 'Item 7', 'Item 8']);
    fireEvent.change(add, { target: { value: String(job.items[6].id) } });
    expect(within(f).getAllByText(/ so far$/)).toHaveLength(6);
    type(`Quantity (${job.items[6].unit})`, '3', itemCard('Item 7'));
    save();
    await within(days()).findByRole('status');
    expect(lastBody().items).toEqual([{ job_item_id: String(job.items[6].id), quantity: '3', crew_hours: '0' }]);
  });

  it('AM-543: an item without an id has no quantity field (the server before CON-4b)', async () => {
    const job = accept();
    for (const i of job.items) delete (i as Record<string, unknown>).id;
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    expect(within(f).queryByText(/ so far$/)).toBeNull();
    expect(within(f).queryByRole('combobox', { name: 'Add an item' })).toBeNull();
    expect(within(itemCard('Other work (travel, waiting)', f)).getByLabelText('People')).toBeTruthy();
    expect(within(itemCard('Other work (travel, waiting)', f)).getByLabelText('Hours each')).toBeTruthy();
    type('Dave Miller', '8');
    save();
    await within(days()).findByRole('status');
    expect(lastBody().items).toEqual([]);
  });

  it('a day without work: the reason and why, nothing else sent', async () => {
    const job = accept();
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    type('Dave Miller', '8');
    fireEvent.click(within(f).getByRole('radio', { name: 'No work that day' }));
    expect(within(f).queryByLabelText('Dave Miller')).toBeNull();
    fireEvent.click(within(f).getByRole('radio', { name: 'Weather' }));
    fireEvent.change(within(f).getByRole('textbox', { name: 'Why' }), { target: { value: 'Snow' } });
    save();
    await within(days()).findByRole('status');
    expect(lastBody()).toEqual({ job_id: job.id, day: '2026-12-28', client_key: lastBody().client_key, note: '', no_work: true, no_work_reason: 'weather', no_work_note: 'Snow' });
    await waitFor(() => expect(dayRow('Monday, Dec 28').textContent).toMatch(/^Monday, Dec 28, 2026No work/));
  });

  it('nothing filled in: it says so and sends nothing', async () => {
    const job = accept();
    await openProject(job);
    await fillIn('Monday, Dec 28');
    save();
    expect(await within(form()).findByText('Fill in the people, the work or a note.')).toBeTruthy();
    expect(posts()).toHaveLength(0);
  });

  it('40 people: 40 fields, 40 rows sent', async () => {
    const job = accept();
    // Commit 3 (AM-546 2): the crew stands first; a crew of 40 (Dave and 39 workers).
    for (let i = 0; i < 39; i += 1) {
      const p = seedPerson(maple.o, { full_name: `Worker ${String(i + 1).padStart(2, '0')}` });
      seedPersonRate(maple.o, p.id, '50.00');
      maple.o.members.push({ id: `mem40${i}`, crew: maple.crew!.id, person_id: p.id, role: 'labourer', role_label: '', position: i + 1, active_from: '2026-03-02', active_to: null } as never);
    }
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    await waitFor(() => expect(within(f).getByLabelText('Worker 39')).toBeTruthy());
    const fields = within(within(f).getByRole('group', { name: 'Who worked' })).getAllByRole('textbox');
    expect(fields).toHaveLength(40);
    for (const field of fields) fireEvent.change(field, { target: { value: '8' } });
    expect(within(f).getByText('40 people, 320 h. 0 items.')).toBeTruthy();
    save();
    await within(days()).findByRole('status');
    expect(lastBody().people).toHaveLength(40);
  });

  it('Cancel: the form goes, nothing sent, the focus back on Fill in', async () => {
    const job = accept();
    await openProject(job);
    const button = within(dayRow('Monday, Dec 28')).getByRole('button', { name: /^Fill in/ });
    await fillIn('Monday, Dec 28');
    fireEvent.click(within(form()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('form')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(button));
    expect(posts()).toHaveLength(0);
  });
});

describe('never twice, never wrong (B 7)', () => {
  it('a lost answer: the words; Save again sends the same client_key; the report is stored once', async () => {
    const job = accept();
    await openProject(job);
    await fillIn('Monday, Dec 28');
    type('Dave Miller', '8');
    w.answerNext('POST', (u) => u.endsWith('/construction/reports/'), LOST);
    save();
    expect(await within(form()).findByText('No answer from the server. Press Save again: the report is stored only once.')).toBeTruthy();
    save();
    expect(await within(days()).findByRole('status')).toHaveTextContent('Saved.');
    expect(posts()).toHaveLength(2);
    expect((posts()[1].body as any).client_key).toBe((posts()[0].body as any).client_key);
    expect(reports()).toHaveLength(1);
  });

  it('the first numbers arrived: said, shown, and "Correct it with my numbers" sends a correction with a new key', async () => {
    const job = accept();
    await openProject(job);
    await fillIn('Monday, Dec 28');
    type('Dave Miller', '7.5');
    w.answerNext('POST', (u) => u.endsWith('/construction/reports/'), LOST);
    save();
    await within(form()).findByText(/No answer from the server/);
    type('Dave Miller', '9');
    save();
    const q = await within(form()).findByRole('alert');
    expect(q).toHaveTextContent('Your first numbers arrived.');
    await waitFor(() => expect(document.activeElement).toBe(q));
    const firstKey = (posts()[0].body as any).client_key;
    expect((posts()[1].body as any).client_key).toBe(firstKey);
    const shown = within(form()).getByRole('heading', { level: 4, name: 'Report of Monday, Dec 28, 2026' }).closest('section') as HTMLElement;
    expect(within(within(shown).getByRole('table', { name: 'People' })).getAllByRole('row')[1].textContent).toContain('7.50');
    fireEvent.click(within(form()).getByRole('button', { name: 'Correct it with my numbers' }));
    expect(within(form()).getByRole('heading', { level: 4, name: 'Correct the report of Monday, Dec 28, 2026' })).toBeTruthy();
    expect((within(form()).getByLabelText('Dave Miller') as HTMLInputElement).value).toBe('9');
    save();
    expect(await within(days()).findByRole('status')).toHaveTextContent('Saved.');
    const third = posts()[2].body as any;
    expect(third.replaces).toBe(reports()[0].id);
    expect(third.client_key).not.toBe(firstKey);
    expect(third.people).toEqual([{ person_id: dave().id, hours: '9' }]);
    await waitFor(() => expect(within(dayRow('Monday, Dec 28')).getByText('Corrected')).toBeTruthy());
  });

  it('the same numbers arrive again: Saved., nothing asked', async () => {
    const job = accept();
    await openProject(job);
    await fillIn('Monday, Dec 28');
    type('Dave Miller', '8');
    w.answerNext('POST', (u) => u.endsWith('/construction/reports/'), LOST);
    save();
    await within(form()).findByText(/No answer from the server/);
    type('Dave Miller', '8.00');
    save();
    expect(await within(days()).findByRole('status')).toHaveTextContent('Saved.');
  });
});

describe('Correct (D 3)', () => {
  it('the form opens with the stored numbers; Save sends replaces and a new key', async () => {
    const job = accept();
    const loader = seedMachine(maple.o, 'Loader 3', 'owned', '68.37');
    const item = String(job.items[0].id);
    const stored = w.rs.seed('org-1', job, {
      items: [{ job_item_id: item, quantity: '10', crew_hours: '8' }],
      people: [{ person_id: dave().id, hours: '8' }],
      machines: [{ machine_id: loader.id, job_item_id: item, hours: '4' }],
      note: 'From the phone.',
    });
    await openProject(job);
    fireEvent.click(within(dayRow('Tuesday, Dec 29')).getByRole('button', { name: /^Correct / }));
    const f = await screen.findByRole('form', { name: 'Correct the report of Tuesday, Dec 29, 2026' });
    await waitFor(() => expect(within(f).getByLabelText('Dave Miller')).toBeTruthy());
    // AM-557 3: a stored number as a person writes it.
    expect((within(f).getByLabelText('Dave Miller') as HTMLInputElement).value).toBe('8');
    expect((within(itemCard(String(job.items[0].description))).getByLabelText(/^Quantity/) as HTMLInputElement).value).toBe('10');
    expect((within(f).getByLabelText('Hours') as HTMLInputElement).value).toBe('4');
    expect((within(f).getByRole('combobox', { name: 'Equipment' }) as HTMLSelectElement).value).toBe(loader.id);
    expect((within(f).getByLabelText('Note') as HTMLTextAreaElement).value).toBe('From the phone.');
    const card = itemCard(String(job.items[0].description));
    expect((within(card).getByLabelText('People') as HTMLInputElement).value).toBe('');
    expect((within(card).getByLabelText('Hours each') as HTMLInputElement).value).toBe('');
    expect(within(card).getByText('All 8 h are on this item.')).toBeTruthy();
    type('Dave Miller', '9.5');
    expect(within(card).getByText('All 9.5 h are on this item.')).toBeTruthy();
    save();
    expect(await within(days()).findByRole('status')).toHaveTextContent('Saved.');
    const body = lastBody();
    expect(body.replaces).toBe(stored.id);
    expect(body.client_key).not.toBe(stored.client_key);
    expect(body.people).toEqual([{ person_id: dave().id, hours: '9.5' }]);
    // CON-6R (AM-556 A 2): one item, no other work, its hours all of the report's: it opens as the one item,
    // its two fields empty, and takes all the hours again (the server's one-item rule).
    expect(body.items).toEqual([{ job_item_id: item, quantity: '10', crew_hours: '9.5' }]);
    expect(body.machines).toEqual([{ machine_id: loader.id, job_item_id: item, hours: '4.00' }]);
    await waitFor(() => expect(within(dayRow('Tuesday, Dec 29')).getByText('Corrected')).toBeTruthy());
  });

  it('report_changed: the server\'s words, the report that counts, and a correction of it', async () => {
    const job = accept();
    const stored = w.rs.seed('org-1', job, { people: [{ person_id: dave().id, hours: '8' }] });
    await openProject(job);
    fireEvent.click(within(dayRow('Tuesday, Dec 29')).getByRole('button', { name: /^Correct / }));
    await screen.findByRole('form', { name: /^Correct the report/ });
    await waitFor(() => expect(within(form()).getByLabelText('Dave Miller')).toBeTruthy());
    const newer = w.rs.seed('org-1', job, { replaces: stored.id, people: [{ person_id: dave().id, hours: '10' }] });
    type('Dave Miller', '9');
    save();
    const q = await within(form()).findByRole('alert');
    expect(q).toHaveTextContent('This report was corrected in the meantime. Check the report that counts now.');
    fireEvent.click(within(form()).getByRole('button', { name: 'Correct it with my numbers' }));
    save();
    expect(await within(days()).findByRole('status')).toHaveTextContent('Saved.');
    expect(lastBody().replaces).toBe(newer.id);
    expect(lastBody().client_key).not.toBe((posts()[0].body as any).client_key);
  });
});

describe('the server\'s questions and refusals, each at its place', () => {
  it('quantity_over: the item and the question; Go back sends nothing; "Yes, save it" sends the same key with confirm_more', async () => {
    const job = accept();
    const first = job.items[0];
    await openProject(job);
    await fillIn('Monday, Dec 28');
    type(`Quantity (${first.unit})`, '500', itemCard(String(first.description)));
    save();
    const q = await within(form()).findByRole('alert');
    expect(q).toHaveTextContent('This is more than the job has. Is it extra work?');
    expect(within(form()).getByText(`${first.description}: 500 ${first.unit} on this day, 0 of 400 ${first.unit} so far`)).toBeTruthy();
    fireEvent.click(within(form()).getByRole('button', { name: 'Go back' }));
    expect(within(form()).queryByRole('alert')).toBeNull();
    expect(posts()).toHaveLength(1);
    save();
    await within(form()).findByRole('button', { name: 'Yes, save it' });
    fireEvent.click(within(form()).getByRole('button', { name: 'Yes, save it' }));
    expect(await within(days()).findByRole('status')).toHaveTextContent('Saved.');
    expect(posts()).toHaveLength(3);
    expect(new Set(posts().map((p) => (p.body as any).client_key)).size).toBe(1);
    expect(lastBody().confirm_more).toBe(true);
    expect((posts()[0].body as any).confirm_more).toBeUndefined();
    await waitFor(() => expect(within(dayRow('Monday, Dec 28')).getByText('More than the job has')).toBeTruthy());
  });

  it('report_exists: the server\'s words, the stored report, "Correct it with my numbers"', async () => {
    const job = accept();
    await openProject(job);
    await fillIn('Monday, Dec 28');
    const theirs = w.rs.seed('org-1', job, { day: '2026-12-28', people: [{ person_id: dave().id, hours: '6' }] });
    type('Dave Miller', '8');
    save();
    expect(await within(form()).findByRole('alert')).toHaveTextContent('A report for this crew, job and day was already sent. You can correct it with your numbers.');
    expect(within(form()).getByRole('heading', { level: 4, name: 'Report of Monday, Dec 28, 2026' })).toBeTruthy();
    fireEvent.click(within(form()).getByRole('button', { name: 'Correct it with my numbers' }));
    save();
    expect(await within(days()).findByRole('status')).toHaveTextContent('Saved.');
    expect(lastBody().replaces).toBe(theirs.id);
    expect(lastBody().client_key).not.toBe((posts()[0].body as any).client_key);
  });

  it('at a person: hours over the day, not active; at the equipment: retired; the focus on the first', async () => {
    const job = accept();
    const other = w.es.createEstimate('org-1', { job_name: 'Second job', client_name: 'Harbourview Property Group', client_contact: '', site_address: '' });
    w.es.storeVersion(other, MAPLE.v1_201, 'screen');
    const job2 = accept({}, other);
    w.rs.seed('org-1', job2, { day: '2026-12-28', people: [{ person_id: dave().id, hours: '20' }] });
    const loader = seedMachine(maple.o, 'Loader 3', 'owned', '68.37');
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    type('Dave Miller', '8');
    fireEvent.click(within(f).getByRole('button', { name: 'Add equipment' }));
    fireEvent.change(within(f).getByRole('combobox', { name: 'Equipment' }), { target: { value: loader.id } });
    type('Hours', '2');
    save();
    await within(f).findByText('Dave Miller already has 20 h that day.');
    expect(within(f).getByLabelText('Dave Miller')).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(document.activeElement).toBe(within(f).getByLabelText('Dave Miller')));
    // Sue made inactive and the loader retired while the form was open.
    type('Dave Miller', '2');
    fireEvent.change(within(f).getByRole('combobox', { name: 'Add a person' }), { target: { value: maple.sue!.id } });
    type('Sue Super', '4');
    maple.o.persons.find((p) => p.id === maple.sue!.id)!.active = false;
    maple.o.machines.find((m) => m.id === loader.id)!.status = 'retired';
    save();
    await within(f).findByText('This person is not active.');
    expect(within(f).getByLabelText('Sue Super')).toHaveAttribute('aria-invalid', 'true');
    expect(within(f).getByRole('combobox', { name: 'Equipment' })).toHaveAttribute('aria-invalid', 'true');
    expect(within(f).getByText('This equipment is retired.')).toBeTruthy();
    expect(within(f).queryByText('Dave Miller already has 20 h that day.')).toBeNull();
    expect(reports()).toHaveLength(1);
  });

  it('a day without work and no reason: the server\'s words at the reason', async () => {
    const job = accept();
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    fireEvent.click(within(f).getByRole('radio', { name: 'No work that day' }));
    save();
    expect(await within(f).findByText('Say why there was no work.')).toBeTruthy();
    expect(within(f).getByRole('radio', { name: 'Weather' })).toHaveAttribute('aria-invalid', 'true');
  });

  const banners: [string, (job: StubJob) => void, string][] = [
    ['job_not_open', (job) => (job.status = 'closed'), 'Only an open job takes a daily report. Reopen it first.'],
    ['day_out_of_range', (job) => (job.start_date = '2026-12-29'), "A report is for a day from the job's start to today."],
    ['job_has_no_crew', (job) => (job.crew_id = null), 'Choose a crew for this job first.'],
  ];
  for (const [code, change, words] of banners) {
    it(`${code}: the server's words`, async () => {
      const job = accept();
      await openProject(job);
      await fillIn('Monday, Dec 28');
      type('Dave Miller', '8');
      change(job);
      save();
      expect(await within(form()).findByText(words)).toBeTruthy();
      expect(reports()).toHaveLength(0);
    });
  }

  it('429: "Too many tries…"; a 404: the server\'s words', async () => {
    const job = accept();
    await openProject(job);
    await fillIn('Monday, Dec 28');
    type('Dave Miller', '8');
    w.answerNext('POST', (u) => u.endsWith('/construction/reports/'), { status: 429, data: { detail: 'Request was throttled.' } });
    save();
    expect(await within(form()).findByText('Too many tries. Wait a little and press Save again.')).toBeTruthy();
    w.answerNext('POST', (u) => u.endsWith('/construction/reports/'), { status: 404, data: { code: 'not_found', detail: 'Not found.' } });
    save();
    expect(await within(form()).findByText('Not found.')).toBeTruthy();
  });

  it('two presses: one request', async () => {
    const job = accept();
    await openProject(job);
    await fillIn('Monday, Dec 28');
    type('Dave Miller', '8');
    const release = w.holdNext('POST', (u) => u.endsWith('/construction/reports/'));
    const button = within(form()).getByRole('button', { name: 'Save' });
    fireEvent.click(button);
    fireEvent.click(button);
    await settle();
    expect(posts()).toHaveLength(1);
    expect(within(form()).getByRole('button', { name: 'Saving…' })).toHaveAttribute('aria-disabled', 'true');
    release();
    expect(await within(days()).findByRole('status')).toHaveTextContent('Saved.');
    expect(posts()).toHaveLength(1);
  });

  it('another business chosen while it saves: the answer is silence', async () => {
    w.cs.orgs['org-2'] = constructionOrg();
    const job = accept();
    const view = await openProject(job);
    await fillIn('Monday, Dec 28');
    type('Dave Miller', '8');
    const release = w.holdNext('POST', (u) => u.endsWith('/construction/reports/'));
    save();
    await settle();
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle(60);
    expect(screen.getByText('This project is in the business you had open before.')).toBeTruthy();
    expect(screen.queryByText('Saved.')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(w.sent().filter((s) => s.startsWith('GET') && s.includes('/reports/'))).toHaveLength(1);
  });
});

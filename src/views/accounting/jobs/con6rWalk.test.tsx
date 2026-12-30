// CON-6R commit 5 (AM-557 3 to 6), the office after the walk: a stored
// number shows as a person writes it (20, 8, 7.5) and an untouched one is sent
// as it was stored; the counts of the days stand in the row's fact, without
// the parts that are 0, and no line of counts stands inside; an open older
// version has one "Close", the one at its line; the summary says ", other
// work" as the phone does.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, rowFact, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';
import { seedMachine, seedPerson } from '@/test/constructionStub';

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

const accept = (over: Record<string, unknown> = {}): StubJob => {
  const est = maple.e;
  const res = w.js.accept(est.id, {
    version_no: est.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
    start_date: '2026-12-01', crew_id: maple.crew!.id, foreman_id: maple.dave!.id, superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id, ...over,
  });
  expect(res.status).toBe(201);
  return w.js.of('org-1').jobs.at(-1)!;
};
// Tomas and Ben join Crew 1 after Dave.
const crewOfThree = () => {
  const tomas = seedPerson(maple.o, { full_name: 'Tomas Reyes' });
  const ben = seedPerson(maple.o, { full_name: 'Ben Clarke' });
  [tomas, ben].forEach((p, i) =>
    maple.o.members.push({ id: `mem0000${i}`, crew: maple.crew!.id, person_id: p.id, role: i ? 'labourer' : 'operator', role_label: '', position: i + 1, active_from: '2026-03-02', active_to: null } as never),
  );
  return { tomas, ben };
};
const days = () => screen.getByRole('heading', { level: 3, name: 'Daily reports' }).closest('section') as HTMLElement;
const openProject = async (job: StubJob) => {
  const view = renderJobs({ path: `/accounting/projects/${job.project.id}` });
  await findJobHeading(job.job_number);
  openRow('Daily reports');
  await waitFor(() => expect(within(days()).queryByText('Loading the daily reports…')).toBeNull());
  return view;
};
const dayRow = (text: string) => within(days()).getAllByRole('listitem').find((li) => li.parentElement?.getAttribute('aria-labelledby') && li.textContent?.startsWith(text))!;
const form = () => screen.getByRole('form') as HTMLElement;
const fillIn = async (day: string) => {
  fireEvent.click(within(dayRow(day)).getByRole('button', { name: /^Fill in / }));
  const f = await screen.findByRole('form', { name: new RegExp(`^Fill in ${day}`) });
  await waitFor(() => expect(within(f).queryByText('Loading the people…')).toBeNull());
  await waitFor(() => expect(within(f).getByLabelText('Dave Miller')).toBeTruthy());
  return f;
};
const correct = async (day: string) => {
  fireEvent.click(within(dayRow(day)).getByRole('button', { name: /^Correct / }));
  const f = await screen.findByRole('form', { name: new RegExp(`^Correct the report of ${day}`) });
  await waitFor(() => expect(within(f).getByLabelText('Dave Miller')).toBeTruthy());
  return f;
};
const type = (label: string | RegExp, value: string, scope: HTMLElement = form()) => fireEvent.change(within(scope).getByLabelText(label), { target: { value } });
const save = (scope: HTMLElement = form()) => fireEvent.click(within(scope).getByRole('button', { name: 'Save' }));
const REPORTS = (u: string) => u.endsWith('/construction/reports/');
const posts = () => w.configs().filter((c) => c.method === 'POST' && REPORTS(c.url));
const lastBody = () => posts().at(-1)!.body as Record<string, any>;
const itemCard = (description: string, scope: HTMLElement = form()) => within(scope).getAllByText(description).map((p) => p.parentElement as HTMLElement).find((d) => d.className.includes('rounded-lg'))!;
const OTHER = 'Other work (travel, waiting)';
const val = (card: HTMLElement, label: string) => (within(card).getByLabelText(label) as HTMLInputElement).value;
const who = () => within(form()).getByRole('group', { name: 'Who worked' });
const addPerson = (id: string) => fireEvent.change(within(form()).getByRole('combobox', { name: 'Add a person' }), { target: { value: id } });

describe('AM-557 3: a stored number as a person writes it', () => {
  it('Correct: 7.5, 20 and 4, not 7.50, 20.000 and 4.00; only the note changed: every number goes as it was stored', async () => {
    const job = accept();
    const { tomas } = crewOfThree();
    const loader = seedMachine(maple.o, 'Loader 3', 'owned', '68.37');
    const item = String(job.items[0].id);
    w.rs.seed('org-1', job, {
      day: '2026-12-28',
      items: [{ job_item_id: item, quantity: '20', crew_hours: '15', workers: 2, hours_each: '7.5' } as never],
      people: [{ person_id: maple.dave!.id, hours: '7.5' }, { person_id: tomas.id, hours: '7.5' }],
      machines: [{ machine_id: loader.id, job_item_id: item, hours: '4' }],
      note: 'From the phone.',
    });
    await openProject(job);
    const f = await correct('Monday, Dec 28');
    expect(val(f, 'Dave Miller')).toBe('7.5');
    expect(val(f, 'Tomas Reyes')).toBe('7.5');
    const card = itemCard(String(job.items[0].description));
    expect(val(card, `Quantity (${job.items[0].unit})`)).toBe('20');
    expect(val(card, 'People')).toBe('2');
    expect(val(card, 'Hours each')).toBe('7.5');
    expect(val(f, 'Hours')).toBe('4');
    type('Note', 'From the phone. Checked.');
    save();
    expect(await within(days()).findByRole('status')).toHaveTextContent('Saved.');
    const body = lastBody();
    expect(body.people).toEqual([{ person_id: maple.dave!.id, hours: '7.50' }, { person_id: tomas.id, hours: '7.50' }]);
    expect(body.machines).toEqual([{ machine_id: loader.id, job_item_id: item, hours: '4.00' }]);
    expect(body.items).toEqual([{ job_item_id: item, quantity: '20', workers: 2, hours_each: '7.5' }]);
  });

  it('a number typed again is sent as typed: 8 for Dave, 4.5 for the loader', async () => {
    const job = accept();
    const loader = seedMachine(maple.o, 'Loader 3', 'owned', '68.37');
    const item = String(job.items[0].id);
    w.rs.seed('org-1', job, {
      day: '2026-12-28',
      items: [{ job_item_id: item, quantity: '20', crew_hours: '7.5' }],
      people: [{ person_id: maple.dave!.id, hours: '7.5' }],
      machines: [{ machine_id: loader.id, job_item_id: item, hours: '4' }],
    });
    await openProject(job);
    const f = await correct('Monday, Dec 28');
    type('Dave Miller', '8', f);
    type('Hours', '4.5', f);
    save();
    expect(await within(days()).findByRole('status')).toHaveTextContent('Saved.');
    expect(lastBody().people).toEqual([{ person_id: maple.dave!.id, hours: '8' }]);
    expect(lastBody().machines).toEqual([{ machine_id: loader.id, job_item_id: item, hours: '4.5' }]);
  });
});

describe('AM-557 4: one line of counts, the row\'s fact', () => {
  it('"1 sent, 1 no work, 1 missing" under "Daily reports"; the parts that are 0 left out; no "Sent · No work · Missing" inside', async () => {
    const job = accept({ start_date: '2026-12-24' });
    w.rs.seed('org-1', job, { day: '2026-12-24', people: [{ person_id: maple.dave!.id, hours: '8' }] });
    w.rs.seed('org-1', job, { day: '2026-12-25', no_work: true, no_work_reason: 'weather', no_work_note: 'Rain.' });
    await openProject(job);
    expect(rowFact('Daily reports')).toBe('1 sent, 1 no work, 1 missing');
    expect(screen.queryByText(/^Sent \d+ · No work \d+ · Missing \d+$/)).toBeNull();
    expect(days().textContent).not.toMatch(/No work \d/);
  });

  it('nothing missing and no day of no work: only "2 sent"', async () => {
    const job = accept({ start_date: '2026-12-25' });
    w.rs.seed('org-1', job, { day: '2026-12-25', people: [{ person_id: maple.dave!.id, hours: '8' }] });
    w.rs.seed('org-1', job, { day: '2026-12-28', people: [{ person_id: maple.dave!.id, hours: '8' }] });
    await openProject(job);
    expect(rowFact('Daily reports')).toBe('2 sent');
  });
});

describe('AM-557 5: one Close', () => {
  it('an open older version: its line\'s button says Close; inside the grey ground no Close; the line\'s button closes it', async () => {
    const job = accept();
    const first = w.rs.seed('org-1', job, { day: '2026-12-28', people: [{ person_id: maple.dave!.id, hours: '8' }], sent_at: '2026-12-28T23:00:00+00:00' });
    w.rs.seed('org-1', job, { day: '2026-12-28', replaces: first.id, filled_by_kind: 'owner', filled_by_person: null, people: [{ person_id: maple.dave!.id, hours: '9' }], sent_at: '2026-12-29T10:00:00+00:00' });
    await openProject(job);
    fireEvent.click(within(dayRow('Monday, Dec 28')).getByRole('button', { name: /^Open / }));
    const older = (await screen.findByRole('heading', { level: 4, name: 'Older versions' })).parentElement as HTMLElement;
    const line = within(older).getAllByRole('listitem')[0];
    fireEvent.click(within(line).getByRole('button', { name: 'Open' }));
    const grey = (await within(line).findByRole('heading', { level: 5 })).closest('section') as HTMLElement;
    expect(within(grey).queryAllByRole('button')).toEqual([]);
    const closes = within(older).getAllByRole('button', { name: 'Close' });
    expect(closes).toHaveLength(1);
    expect(closes[0]).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(closes[0]);
    await waitFor(() => expect(within(line).queryByRole('heading', { level: 5 })).toBeNull());
  });
});

describe('AM-557 6: the summary says other work', () => {
  it('"1 person, 8 h. Other work." with other work alone; "1 item, other work." with an item too', async () => {
    const job = accept();
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    type('Dave Miller', '8', f);
    type('Hours each', '2', itemCard(OTHER));
    expect(within(f).getByText('1 person, 8 h. Other work.')).toBeTruthy();
    const card = itemCard(String(job.items[0].description));
    type(`Quantity (${job.items[0].unit})`, '10', card);
    type('Hours each', '6', card);
    expect(within(f).getByText('1 person, 8 h. 1 item, other work.')).toBeTruthy();
    type('Hours each', '', itemCard(OTHER));
    expect(within(f).getByText(/^1 person, 8 h\. 1 item(, all 8 h)?\.$/)).toBeTruthy();
    expect(within(f).queryByText(/other work\.$/)).toBeNull();
  });
});

// CON-6O commit 3 (AM-546; AM-545 C, D, E): "Work hours", not "Crew hours", in
// a report, in Fill in and in Correct, with the hint; "<n> of <total> h
// placed."; one item alone takes all the hours. "Who worked": the job's crew
// first (read at the press), then "Add a person"; a person the stored report
// names stands there; the crew not read: every person, as before; "8 h for
// everybody" fills only the empty fields that stand there. Today without a
// report: "Not yet", quiet, and Fill in. "Link for daily reports" over the
// link's buttons. The missing-rate line names no rented equipment.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, rowFact, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';
import { seedMachine, seedPerson, seedPersonRate } from '@/test/constructionStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: JobWired;
let maple: ReturnType<typeof seedMapleJob>;
const CLIENT = 'c11e0000-0000-4000-8000-0000000000cc';
const TZ = process.env.TZ;
const HINT = "Work hours: everybody's hours on it, added up. 4 people for 2 hours is 8 h.";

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
// Tomas and Ben join Crew 1 after Dave (positions 1 and 2).
const crewOfThree = () => {
  const tomas = seedPerson(maple.o, { full_name: 'Tomas Reyes' });
  const ben = seedPerson(maple.o, { full_name: 'Ben Clarke' });
  [tomas, ben].forEach((p, i) =>
    maple.o.members.push({ id: `mem0000${i}`, crew: maple.crew!.id, person_id: p.id, role: i ? 'labourer' : 'operator', role_label: '', position: i + 1, active_from: '2026-03-02', active_to: null } as never),
  );
  return { tomas, ben };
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
const settle = (ms = 40) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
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
const crewReads = () => w.configs().filter((c) => c.method === 'GET' && c.url.endsWith(`/construction/crews/${maple.crew!.id}/`));
const dave = () => maple.dave!;
const itemCard = (description: string, scope: HTMLElement = form()) => within(scope).getAllByText(description).map((p) => p.parentElement as HTMLElement).find((d) => d.className.includes('rounded-lg'))!;
const who = (scope: HTMLElement = form()) => within(within(scope).getByRole('group', { name: 'Who worked' })).getAllByRole('textbox').map((t) => (t as HTMLInputElement).labels![0].textContent);
const addPerson = (scope: HTMLElement = form()) => within(scope).getByRole('combobox', { name: 'Add a person' }) as HTMLSelectElement;
const placed = (scope: HTMLElement = form()) => within(scope).queryByText(/ h placed\.$/)?.textContent ?? null;
const openButton = (dayText: string) => within(dayRow(dayText)).getAllByRole('button', { name: /^Open / })[0];
const reportSection = () => screen.getByRole('heading', { level: 4, name: /^Report of / }).closest('section') as HTMLElement;

describe('1. Work hours: everybody\'s hours on it, added up (AM-545 C, E)', () => {
  it('a stored report says "Work hours"; "crew hours" stands nowhere in it', async () => {
    const job = accept();
    const first = job.items.find((i) => i.id)!;
    w.rs.seed('org-1', job, { people: [{ person_id: dave().id, hours: '8' }], items: [{ job_item_id: String(first.id), quantity: '12.000', crew_hours: '8.00' }] });
    await openProject(job);
    fireEvent.click(openButton('Tuesday, Dec 29'));
    await screen.findByRole('heading', { level: 4, name: /^Report of / });
    const r = reportSection();
    expect(within(within(r).getByRole('table', { name: 'What was done' })).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Item', 'Quantity', 'Work hours', 'Labour', 'Equipment']);
    expect(within(within(r).getByRole('list', { name: 'What was done' })).getByText('Work hours')).toBeTruthy();
    expect(r.textContent).not.toMatch(/crew hours/i);
  });

  // CON-6R (AM-556 A 2): "Work hours" became "People" and "Hours each"; the hint goes.
  it('Fill in: "People" and "Hours each" at each item and at other work; the hint gone; "crew hours" nowhere', async () => {
    const job = accept();
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    const first = job.items.find((i) => i.id)!;
    for (const card of [itemCard(String(first.description)), itemCard('Other work (travel, waiting)')]) {
      expect(within(card).getByLabelText('People')).toBeTruthy();
      expect(within(card).getByLabelText('Hours each')).toBeTruthy();
      expect(within(card).queryByLabelText('Work hours')).toBeNull();
    }
    expect(f.textContent).not.toContain(HINT);
    expect(f.textContent).not.toMatch(/crew hours/i);
  });

  it('"<n> of <total> h placed." once a person has hours and an item is filled in; never a refusal', async () => {
    const job = accept();
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    const [a, b] = job.items.filter((i) => i.id);
    type('Dave Miller', '8');
    expect(placed()).toBeNull();
    type(`Quantity (${a.unit})`, '12', itemCard(String(a.description)));
    type('Hours each', '3', itemCard(String(a.description)));
    type(`Quantity (${b.unit})`, '2', itemCard(String(b.description)));
    expect((within(itemCard(String(a.description))).getByLabelText('People') as HTMLInputElement).value).toBe('1');
    expect(placed()).toBe('3 of 8 h placed.');
    type('Hours each', '1.5', itemCard('Other work (travel, waiting)'));
    expect(placed()).toBe('4.5 of 8 h placed.');
    expect(within(f).getByText('4.5 of 8 h placed.')).not.toHaveAttribute('role');
    save();
    await within(days()).findByRole('status');
    expect(lastBody().items).toEqual([
      { job_item_id: String(a.id), quantity: '12', workers: 1, hours_each: '3' },
      { job_item_id: String(b.id), quantity: '2', crew_hours: '0' },
      { job_item_id: null, quantity: '0', workers: 1, hours_each: '1.5' },
    ]);
  });

  it('one item, no other work, its two fields empty: all the hours are its, said in a quiet line and sent', async () => {
    const job = accept();
    const { tomas } = crewOfThree();
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    const a = job.items.find((i) => i.id)!;
    type('Dave Miller', '8');
    type('Tomas Reyes', '7,5');
    type(`Quantity (${a.unit})`, '12', itemCard(String(a.description)));
    const card = itemCard(String(a.description));
    expect((within(card).getByLabelText('People') as HTMLInputElement).value).toBe('');
    expect((within(card).getByLabelText('Hours each') as HTMLInputElement).value).toBe('');
    expect(within(card).getByText('All 15.5 h are on this item.')).not.toHaveAttribute('role');
    expect(within(f).getByText('2 people, 15.5 h. 1 item, all 15.5 h.')).toBeTruthy();
    expect(placed()).toBe('15.5 of 15.5 h placed.');
    save();
    await within(days()).findByRole('status');
    expect(lastBody().items).toEqual([{ job_item_id: String(a.id), quantity: '12', crew_hours: '15.5' }]);
    expect(lastBody().people).toEqual([{ person_id: dave().id, hours: '8' }, { person_id: tomas.id, hours: '7.5' }]);
  });

  it('a typed number, a second item or other work: only what is typed counts', async () => {
    const job = accept();
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    const [a, b] = job.items.filter((i) => i.id);
    const card = itemCard(String(a.description));
    type('Dave Miller', '8');
    type(`Quantity (${a.unit})`, '12', card);
    expect(within(card).getByText('All 8 h are on this item.')).toBeTruthy();
    type('Hours each', '5', card);
    expect(within(card).queryByText(/are on this item\.$/)).toBeNull();
    expect(within(card).getByText('Total 5 h')).toBeTruthy();
    expect(within(f).getByText('1 person, 8 h. 1 item.')).toBeTruthy();
    expect(placed()).toBe('5 of 8 h placed.');
    type('Hours each', '', card);
    expect(within(card).getByText('All 8 h are on this item.')).toBeTruthy();
    expect(within(f).getByText('1 person, 8 h. 1 item, all 8 h.')).toBeTruthy();
    type('Hours each', '1', itemCard('Other work (travel, waiting)'));
    // CON-6S (AM-560 1): with other work, the item takes what is left.
    expect(within(card).getByText(/are on this item\.$/).textContent).toBe('The other 7 h are on this item.');
    expect(within(f).getByText('1 person, 8 h. 1 item, other work.')).toBeTruthy(); // AM-557 6
    type('Hours each', '', itemCard('Other work (travel, waiting)'));
    type(`Quantity (${b.unit})`, '2', itemCard(String(b.description)));
    expect(within(card).queryByText(/are on this item\.$/)).toBeNull();
    expect(within(f).getByText('1 person, 8 h. 2 items.')).toBeTruthy();
    save();
    await within(days()).findByRole('status');
    expect(lastBody().items).toEqual([
      { job_item_id: String(a.id), quantity: '12', crew_hours: '0' },
      { job_item_id: String(b.id), quantity: '2', crew_hours: '0' },
    ]);
  });
});

describe('2. Who worked: the crew first, then "Add a person" (AM-546 2)', () => {
  it('the crew is read at the press and stands first, by its order; the others come from "Add a person"', async () => {
    const job = accept();
    crewOfThree();
    seedPerson(maple.o, { full_name: 'Old Hand', active: false });
    await openProject(job);
    expect(crewReads()).toHaveLength(0);
    const f = await fillIn('Monday, Dec 28');
    expect(crewReads()).toHaveLength(1);
    await waitFor(() => expect(who()).toEqual(['Dave Miller', 'Tomas Reyes', 'Ben Clarke']));
    expect([...addPerson().options].map((o) => o.text)).toEqual(['Choose a person', 'Pat Manager', 'Sue Super']);
    fireEvent.change(addPerson(), { target: { value: maple.sue!.id } });
    expect(who()).toEqual(['Dave Miller', 'Tomas Reyes', 'Ben Clarke', 'Sue Super']);
    expect([...addPerson().options].map((o) => o.text)).toEqual(['Choose a person', 'Pat Manager']);
    type('Sue Super', '4');
    type('Dave Miller', '8');
    save();
    await within(days()).findByRole('status');
    expect(lastBody().people).toEqual([{ person_id: dave().id, hours: '8' }, { person_id: maple.sue!.id, hours: '4' }]);
    expect(f).toBeTruthy();
  });

  it('the crew could not be read: every active person, as before, and nobody left to add', async () => {
    const job = accept();
    crewOfThree();
    w.answerNext('GET', (url) => url.endsWith(`/construction/crews/${maple.crew!.id}/`), { status: 500, data: {} });
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    await waitFor(() => expect(who(f)).toEqual(['Ben Clarke', 'Dave Miller', 'Pat Manager', 'Sue Super', 'Tomas Reyes']));
    expect(within(f).queryByRole('combobox', { name: 'Add a person' })).toBeNull();
  });

  it('Correct: a person the stored report names stands there, outside the crew too', async () => {
    const job = accept();
    crewOfThree();
    w.rs.seed('org-1', job, { day: '2026-12-28', people: [{ person_id: dave().id, hours: '8' }, { person_id: maple.pat!.id, hours: '3' }] });
    await openProject(job);
    fireEvent.click(within(dayRow('Monday, Dec 28')).getByRole('button', { name: /^Correct / }));
    const f = await screen.findByRole('form', { name: /^Correct the report of Monday, Dec 28/ });
    await waitFor(() => expect(who(f)).toEqual(['Dave Miller', 'Tomas Reyes', 'Ben Clarke', 'Pat Manager']));
    expect((within(f).getByLabelText('Pat Manager') as HTMLInputElement).value).toBe('3'); // AM-557 3
    expect([...addPerson(f).options].map((o) => o.text)).toEqual(['Choose a person', 'Sue Super']);
  });

  it('"8 h for everybody" fills only the empty fields that stand there', async () => {
    const job = accept();
    const { tomas, ben } = crewOfThree();
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    await waitFor(() => expect(who()).toEqual(['Dave Miller', 'Tomas Reyes', 'Ben Clarke']));
    type('Tomas Reyes', '10');
    fireEvent.click(within(f).getByRole('button', { name: '8 h for everybody' }));
    expect(['Dave Miller', 'Tomas Reyes', 'Ben Clarke'].map((n) => (within(f).getByLabelText(n) as HTMLInputElement).value)).toEqual(['8', '10', '8']);
    expect(within(f).getByText('3 people, 26 h. 0 items.')).toBeTruthy();
    save();
    await within(days()).findByRole('status');
    expect(lastBody().people).toEqual([{ person_id: dave().id, hours: '8' }, { person_id: tomas.id, hours: '10' }, { person_id: ben.id, hours: '8' }]);
  });
});

describe('3. Today without a report: "Not yet" (AM-546 3)', () => {
  it('today says "Not yet", quiet, with Fill in; the days before say "Missing"; the count leaves today out', async () => {
    const job = accept();
    await openProject(job);
    const today = dayRow('Tuesday, Dec 29');
    expect(today.textContent).toBe('Tuesday, Dec 29, 2026Not yetFill in');
    const words = within(today).getByText('Not yet');
    expect(words.className).not.toContain('rounded-full');
    expect(words.className).toContain('text-gray-500');
    expect(within(today).getByRole('button', { name: 'Fill in Tuesday, Dec 29, 2026' })).toBeTruthy();
    expect(dayRow('Monday, Dec 28').textContent).toBe('Monday, Dec 28, 2026MissingFill in');
    expect(rowFact('Daily reports')).toBe('20 missing'); // AM-557 4
    expect(within(days()).queryByText(/^Sent \d+ · No work \d+ · Missing \d+$/)).toBeNull();
  });
});

describe('4. The foreman\'s link: its label (AM-546 4)', () => {
  it('"Link for daily reports" over the buttons, naming their group', async () => {
    const job = accept();
    await openProject(job);
    openRow("Crew and foreman's link"); // CON-7U: the link stands in this row
    const group = screen.getByRole('group', { name: 'Link for daily reports' });
    expect(within(group).getByRole('button', { name: 'Copy link' })).toBeTruthy();
    const label = document.getElementById(group.getAttribute('aria-labelledby')!)!;
    expect(label.textContent).toBe('Link for daily reports');
    expect(label.className).toContain('text-xs');
    expect(label.nextElementSibling).toBe(group);
    expect(w.configs().filter((c) => c.url.includes('/link/'))).toHaveLength(0);
  });
});

describe('5. The missing-rate line names no rented equipment (AM-546 5)', () => {
  it('a rented machine without a rate is not named; the others are', async () => {
    const job = accept();
    const tomas = seedPerson(maple.o, { full_name: 'Tomas Reyes' });
    const pump = seedMachine(maple.o, 'Pump 2', 'owned');
    const lift = seedMachine(maple.o, 'Rented lift', 'rented');
    w.rs.seed('org-1', job, { people: [{ person_id: dave().id, hours: '8' }, { person_id: tomas.id, hours: '8' }], machines: [{ machine_id: pump.id, hours: '2' }, { machine_id: lift.id, hours: '3' }] });
    await openProject(job);
    fireEvent.click(openButton('Tuesday, Dec 29'));
    await screen.findByRole('heading', { level: 4, name: /^Report of / });
    expect(within(reportSection()).getByRole('note')).toHaveTextContent('No rate on this day for Pump 2 and Tomas Reyes. Add it in Settings → Construction, then correct the report.');
  });

  it('only rented equipment without a rate: no line at all', async () => {
    const job = accept();
    const lift = seedMachine(maple.o, 'Rented lift', 'rented');
    seedPersonRate(maple.o, dave().id, '58.00');
    w.rs.seed('org-1', job, { people: [{ person_id: dave().id, hours: '8' }], machines: [{ machine_id: lift.id, hours: '3' }] });
    await openProject(job);
    fireEvent.click(openButton('Tuesday, Dec 29'));
    await screen.findByRole('heading', { level: 4, name: /^Report of / });
    await settle();
    expect(within(reportSection()).getByText("rented, the supplier's invoice is the cost")).toBeTruthy();
    expect(within(reportSection()).queryByRole('note')).toBeNull();
  });
});

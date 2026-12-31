// CON-6R commit 2 (AM-556 A 2 to A 4, B; con6q_review F-Q1): the office's
// Fill in and Correct take, at each item and at other work, "People" and
// "Hours each"; People follows "Who worked" until typed into; "Total 28 h" once
// both are there; one item alone keeps all the hours; a report sent before
// without a pair opens split by its people when exact, else with its total
// kept; a wrong number is refused at its field. A report opened says
// "4 people × 7 h" under an item's work hours and names the row of no item
// "Other work". The days say people and hours of each report. An older version
// opens under its own line, grey, with what changed.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';
import { seedPerson } from '@/test/constructionStub';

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
const NOT_STORED = { status: 502, data: '<html><body>502 Bad Gateway</body></html>' };
const settle = (ms = 40) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const openButton = (dayText: string) => within(dayRow(dayText)).getAllByRole('button', { name: /^Open / })[0];
const reportSection = () => screen.getByRole('heading', { level: 4, name: /^Report of / }).closest('section') as HTMLElement;
const reportGets = (id: string) => w.configs().filter((c) => c.method === 'GET' && c.url.endsWith(`/construction/reports/${id}/`));

describe('A 2: the office form, People and Hours each', () => {
  it('People follows "Who worked" as people are added and taken out, until typed into; then it stays; the body is the pair', async () => {
    const job = accept();
    const { tomas, ben } = crewOfThree();
    await openProject(job);
    await fillIn('Monday, Dec 28');
    const [a, b] = job.items.filter((i) => i.id);
    const ca = itemCard(String(a.description));
    type('Dave Miller', '8');
    type('Tomas Reyes', '8');
    type(`Quantity (${a.unit})`, '12', ca);
    type(`Quantity (${b.unit})`, '3', itemCard(String(b.description)));
    type('Hours each', '7', ca);
    expect(val(ca, 'People')).toBe('2');
    expect(within(ca).getByText('Total 14 h')).toBeTruthy();
    expect(within(who()).getByText('2 people, 16 h')).toBeTruthy();
    type('Ben Clarke', '8'); // added after: People follows
    expect(val(ca, 'People')).toBe('3');
    expect(within(ca).getByText('Total 21 h')).toBeTruthy();
    addPerson(maple.sue!.id);
    type('Sue Super', '9');
    expect(val(ca, 'People')).toBe('4');
    expect(within(who()).getByText('4 people, 33 h')).toBeTruthy();
    type('Tomas Reyes', ''); // taken out: People follows
    expect(val(ca, 'People')).toBe('3');
    type('Tomas Reyes', '0');
    expect(val(ca, 'People')).toBe('3');
    type('People', '2', ca); // typed: his from now on
    type('Ben Clarke', '');
    type('Tomas Reyes', '8');
    expect(val(ca, 'People')).toBe('2');
    expect(within(ca).getByText('Total 14 h')).toBeTruthy();
    expect(val(itemCard(String(b.description)), 'People')).toBe('3');
    save();
    await within(days()).findByRole('status');
    expect(lastBody().items).toEqual([
      { job_item_id: String(a.id), quantity: '12', workers: 2, hours_each: '7' },
      { job_item_id: String(b.id), quantity: '3', crew_hours: '0' },
    ]);
    expect(lastBody().people.map((p: { person_id: string }) => p.person_id)).toEqual([maple.dave!.id, tomas.id, maple.sue!.id]);
    expect(ben).toBeTruthy();
  });

  it('other work: People and Hours each, its total; sent as no item with the pair', async () => {
    const job = accept();
    crewOfThree();
    await openProject(job);
    await fillIn('Monday, Dec 28');
    const other = itemCard(OTHER);
    type('Dave Miller', '8');
    type('Tomas Reyes', '8');
    type('Hours each', '1,5', other);
    expect(val(other, 'People')).toBe('2');
    expect(within(other).getByText('Total 3 h')).toBeTruthy();
    save();
    await within(days()).findByRole('status');
    expect(lastBody().items).toEqual([{ job_item_id: null, quantity: '0', workers: 2, hours_each: '1.5' }]);
  });

  it('one item, no other work: the two fields empty, "All 33 h are on this item.", the total sent as today', async () => {
    const job = accept();
    crewOfThree();
    await openProject(job);
    await fillIn('Monday, Dec 28');
    const a = job.items.find((i) => i.id)!;
    const ca = itemCard(String(a.description));
    type('Dave Miller', '9');
    type('Tomas Reyes', '8');
    type('Ben Clarke', '8');
    addPerson(maple.sue!.id);
    type('Sue Super', '8');
    type(`Quantity (${a.unit})`, '40', ca);
    expect(val(ca, 'People')).toBe('');
    expect(val(ca, 'Hours each')).toBe('');
    expect(within(ca).getByText('All 33 h are on this item.')).toBeTruthy();
    expect(within(who()).getByText('4 people, 33 h')).toBeTruthy();
    save();
    await within(days()).findByRole('status');
    expect(lastBody().items).toEqual([{ job_item_id: String(a.id), quantity: '40', crew_hours: '33' }]);
  });

  for (const mode of ['typed, then Tab', 'typed, then Save at once', 'pasted, then Save at once'] as const) {
    it(`${mode}: what People and Hours each show is what is sent`, async () => {
      const job = accept();
      crewOfThree();
      await openProject(job);
      const f = await fillIn('Monday, Dec 28');
      const user = userEvent.setup();
      const [a, b] = job.items.filter((i) => i.id);
      const ca = itemCard(String(a.description), f);
      type('Dave Miller', '8');
      type('Tomas Reyes', '8');
      type(`Quantity (${b.unit})`, '1', itemCard(String(b.description)));
      await user.type(within(ca).getByLabelText(`Quantity (${a.unit})`), '12');
      const people = within(ca).getByLabelText('People') as HTMLInputElement;
      const each = within(ca).getByLabelText('Hours each') as HTMLInputElement;
      await user.tripleClick(people);
      if (mode.startsWith('pasted')) await user.paste('3');
      else await user.keyboard('3');
      await user.click(each);
      if (mode.startsWith('pasted')) await user.paste('7,5');
      else await user.keyboard('7,5');
      if (mode.endsWith('Tab')) {
        await user.tab();
        expect(document.activeElement).not.toBe(each);
      }
      const release = w.holdNext('POST', REPORTS);
      await user.click(within(f).getByRole('button', { name: 'Save' }));
      await waitFor(() => expect(posts()).toHaveLength(1));
      // At the moment it is sent: People 3 and 7,5 (the comma the decimal mark, as everywhere in hours) = 3 × 7.5 = 22.5 h.
      expect([people.value, each.value, within(ca).getByText(/^Total /).textContent]).toEqual(['3', '7,5', 'Total 22.5 h']);
      expect(lastBody().items[0]).toEqual({ job_item_id: String(a.id), quantity: '12', workers: 3, hours_each: '7.5' });
      release();
      await within(days()).findByRole('status');
    });
  }

  it('wrong numbers are refused at their field, nothing is sent', async () => {
    const job = accept();
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    const [a, b] = job.items.filter((i) => i.id);
    const ca = itemCard(String(a.description));
    type(`Quantity (${a.unit})`, '12', ca);
    type(`Quantity (${b.unit})`, '2', itemCard(String(b.description)));
    type('Hours each', '7', ca); // nobody has hours: People is empty
    save();
    expect(await within(ca).findByText('Type how many people.')).toBeTruthy();
    for (const [people, each, words, at] of [
      ['0', '7', 'Type a whole number from 1 to 60.', 'People'],
      ['61', '7', 'Type a whole number from 1 to 60.', 'People'],
      ['2.5', '7', 'Type a whole number from 1 to 60.', 'People'],
      ['2', '25', 'At most 24 h.', 'Hours each'],
      ['2', '7.555', 'At most 2 decimals.', 'Hours each'],
      ['2', '7 h', 'Type a number, like 7.5.', 'Hours each'],
    ]) {
      type('People', people, ca);
      type('Hours each', each, ca);
      save();
      await waitFor(() => expect(within(ca).getByLabelText(at)).toHaveAccessibleDescription(words));
      expect(within(ca).getByLabelText(at)).toHaveAttribute('aria-invalid', 'true');
    }
    expect(posts()).toHaveLength(0);
    type('Hours each', '7', ca);
    save();
    await within(days()).findByRole('status');
    expect(lastBody().items[0]).toEqual({ job_item_id: String(a.id), quantity: '12', workers: 2, hours_each: '7' });
    expect(f).toBeTruthy();
  });

  it('F-Q1: Enter in a quantity: the field shows the number as read when it is sent', async () => {
    const job = accept();
    job.items[0].quantity = '50000.000';
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    const user = userEvent.setup();
    const ca = itemCard(String(job.items[0].description), f);
    const q = within(ca).getByLabelText(/^Quantity/) as HTMLInputElement;
    type('Dave Miller', '8');
    const release = w.holdNext('POST', REPORTS);
    await user.type(q, '12,500{Enter}');
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(q.value).toBe('12500');
    expect(lastBody().items[0].quantity).toBe('12500');
    release();
    await within(days()).findByRole('status');
  });
});

describe('A 2: a report sent before, without a pair, in Correct', () => {
  it('its total divides by its people: the pair stands; corrected without touching hours, the same total', async () => {
    const job = accept();
    const { tomas } = crewOfThree();
    const [a, b] = job.items.filter((i) => i.id);
    w.rs.seed('org-1', job, {
      day: '2026-12-28',
      people: [{ person_id: maple.dave!.id, hours: '8' }, { person_id: tomas.id, hours: '8' }],
      items: [{ job_item_id: String(a.id), quantity: '10.000', crew_hours: '16.00' }, { job_item_id: String(b.id), quantity: '2.000', crew_hours: '0.00' }],
    } as never);
    await openProject(job);
    await correct('Monday, Dec 28');
    const ca = itemCard(String(a.description));
    expect([val(ca, 'People'), val(ca, 'Hours each')]).toEqual(['2', '8']);
    expect(within(ca).getByText('Total 16 h')).toBeTruthy();
    type('Note', 'Corrected the note only.');
    save();
    await within(days()).findByRole('status');
    expect(lastBody().items).toEqual([
      { job_item_id: String(a.id), quantity: '10', workers: 2, hours_each: '8' },
      { job_item_id: String(b.id), quantity: '2', crew_hours: '0' },
    ]);
  });

  it('it does not divide: the fields empty, "Total 29 h", the total sent until he types into one of the two', async () => {
    const job = accept();
    const { tomas, ben } = crewOfThree();
    const [a, b] = job.items.filter((i) => i.id);
    w.rs.seed('org-1', job, {
      day: '2026-12-28',
      people: [{ person_id: maple.dave!.id, hours: '10' }, { person_id: tomas.id, hours: '10' }, { person_id: ben.id, hours: '9' }],
      items: [{ job_item_id: String(a.id), quantity: '10.000', crew_hours: '29.00' }, { job_item_id: String(b.id), quantity: '2.000', crew_hours: '0.00' }],
    } as never);
    await openProject(job);
    await correct('Monday, Dec 28');
    const ca = itemCard(String(a.description));
    expect([val(ca, 'People'), val(ca, 'Hours each')]).toEqual(['', '']);
    expect(within(ca).getByText('Total 29 h')).toBeTruthy();
    const release = w.holdNext('POST', REPORTS);
    save();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(lastBody().items[0]).toEqual({ job_item_id: String(a.id), quantity: '10', crew_hours: '29' });
    release();
    await within(days()).findByRole('status');
    fireEvent.click(within(dayRow('Monday, Dec 28')).getByRole('button', { name: /^Correct / }));
    await screen.findByRole('form', { name: /^Correct the report of Monday, Dec 28/ });
    await waitFor(() => expect(within(form()).getByLabelText('Dave Miller')).toBeTruthy());
    const again = itemCard(String(a.description));
    type('Hours each', '9', again);
    expect(val(again, 'People')).toBe('3');
    expect(within(again).getByText('Total 27 h')).toBeTruthy();
    save();
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(lastBody().items[0]).toEqual({ job_item_id: String(a.id), quantity: '10', workers: 3, hours_each: '9' });
  });
});

describe('A 3, A 4: a report opened and the days', () => {
  it('"4 people × 7 h" under an item\'s work hours; the row of no item is "Other work", its quantity empty', async () => {
    const job = accept();
    const a = job.items.find((i) => i.id)!;
    w.rs.seed('org-1', job, {
      people: [{ person_id: maple.dave!.id, hours: '8' }],
      items: [
        { job_item_id: String(a.id), quantity: '12.000', crew_hours: '28.00', workers: 4, hours_each: '7.00', description: String(a.description) },
        { job_item_id: null, quantity: '0.000', crew_hours: '1.50', workers: null, hours_each: null, description: 'No item' },
      ],
    } as never);
    await openProject(job);
    fireEvent.click(openButton('Tuesday, Dec 29'));
    await screen.findByRole('heading', { level: 4, name: /^Report of / });
    const r = reportSection();
    const table = within(r).getByRole('table', { name: 'What was done' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows[0].textContent).toContain('4 people × 7 h');
    expect(within(rows[1]).getAllByRole('cell')[0].textContent).toBe('Other work');
    expect(within(rows[1]).getAllByRole('cell')[1].textContent).toBe('');
    expect(r.textContent).not.toContain('No item');
    expect(within(within(r).getByRole('list', { name: 'What was done' })).getByText('4 people × 7 h')).toBeTruthy();
  });

  it('the days: "Crew 1 · 4 people · 33 h · by Dave Miller, 12:04 pm"', async () => {
    const job = accept();
    const { tomas, ben } = crewOfThree();
    w.rs.seed('org-1', job, {
      day: '2026-12-28',
      sent_at: '2026-12-28T12:04:00+00:00',
      people: [{ person_id: maple.dave!.id, hours: '9' }, { person_id: tomas.id, hours: '8' }, { person_id: ben.id, hours: '8' }, { person_id: maple.sue!.id, hours: '8' }],
    });
    await openProject(job);
    expect(dayRow('Monday, Dec 28').textContent).toContain('Crew 1 · 4 people · 33 h · by Dave Miller, 12:04 pm');
  });
});

describe('B: an older version opens in its own place', () => {
  const threeVersions = (job: StubJob) => {
    const a = job.items.find((i) => i.id)!;
    const v1 = w.rs.seed('org-1', job, { no_work: true, no_work_reason: 'weather', sent_at: '2026-12-29T12:01:00+00:00' });
    const v2 = w.rs.seed('org-1', job, {
      replaces: v1.id, sent_at: '2026-12-29T15:20:00+00:00', note: 'Slab poured.',
      people: [{ person_id: maple.dave!.id, hours: '8' }],
      items: [{ job_item_id: String(a.id), quantity: '10.000', crew_hours: '8.00', workers: null, hours_each: null, description: String(a.description) }],
    } as never);
    const v3 = w.rs.seed('org-1', job, {
      replaces: v2.id, filled_by_kind: 'owner', filled_by_person: null, sent_at: '2026-12-29T22:10:00+00:00', note: 'Slab poured, then rain.',
      people: [{ person_id: maple.dave!.id, hours: '9' }],
      items: [{ job_item_id: String(a.id), quantity: '40.000', crew_hours: '9.00', workers: 1, hours_each: '9.00', description: String(a.description) }],
    } as never);
    return { a, v1, v2, v3 };
  };
  const olderList = () => within(within(reportSection()).getByRole('heading', { level: 4, name: 'Older versions' }).parentElement as HTMLElement).getAllByRole('listitem').filter((li) => li.parentElement?.parentElement?.querySelector('h4'));
  const openReport = async () => {
    fireEvent.click(openButton('Tuesday, Dec 29'));
    await screen.findByRole('heading', { level: 4, name: /^Report of / });
  };

  it('what changed against the version after it, one line each; the report that counts never listed; one open at a time', async () => {
    const job = accept();
    const { a } = threeVersions(job);
    await openProject(job);
    await openReport();
    const lines = olderList();
    expect(lines.map((li) => li.textContent?.replace(/(Open|Close)$/, ''))).toEqual(['By Dave Miller, Dec 29, 2026, 3:20 pm', 'By Dave Miller, Dec 29, 2026, 12:01 pm']);
    fireEvent.click(within(lines[0]).getByRole('button', { name: 'Open' }));
    const two = (await within(lines[0]).findByRole('heading', { level: 5, name: 'Older version, 3:20 pm. It no longer counts.' })).closest('section') as HTMLElement;
    await waitFor(() => expect(document.activeElement).toBe(within(two).getByRole('heading', { level: 5 })));
    expect(within(within(two).getByRole('list', { name: 'What changed' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      `${a.description}: 10 ${a.unit} → 40 ${a.unit}`,
      `${a.description}: 8 h → 9 h`,
      'Dave Miller: 8 h → 9 h',
      'Note changed',
    ]);
    expect(two.textContent).toContain('Slab poured.');
    fireEvent.click(within(lines[1]).getByRole('button', { name: 'Open' }));
    const one = (await within(lines[1]).findByRole('heading', { level: 5, name: 'Older version, 12:01 pm. It no longer counts.' })).closest('section') as HTMLElement;
    expect(within(lines[0]).queryByRole('heading', { level: 5 })).toBeNull();
    expect(within(lines[0]).getByRole('button', { name: 'Open' })).toHaveAttribute('aria-expanded', 'false');
    const said = within(within(one).getByRole('list', { name: 'What changed' })).getAllByRole('listitem').map((li) => li.textContent);
    // CON-6S (AM-560 4): no work → worked is one line, with why (weather, no note), and nothing else.
    expect(said).toEqual(['No work: Weather → Worked']);
    expect(one.textContent).toContain('No work that day');
  });

  it('opened after a correction the page had not read: it no longer counts; the one that counts is not listed under Older versions', async () => {
    const job = accept();
    const { v1, v3 } = threeVersions(job);
    w.rs.seed('org-1', job, { replaces: v3.id, sent_at: '2026-12-29T23:00:00+00:00', people: [{ person_id: maple.dave!.id, hours: '10' }] });
    // The days were read when v3 counted: put the page's Open on v3 by reading the days before the fourth version.
    const four = w.rs.of('org-1').reports.at(-1)!;
    w.rs.of('org-1').current[`${four.job_id}|${four.crew_id}|${four.day}`] = v3.id;
    await openProject(job);
    w.rs.of('org-1').current[`${four.job_id}|${four.crew_id}|${four.day}`] = four.id;
    await openReport();
    const r = reportSection();
    expect(within(r).getByRole('button', { name: 'Show the report that counts' })).toBeTruthy();
    expect(olderList().map((li) => li.textContent?.replace(/(Open|Close)$/, ''))).toEqual(['By Dave Miller, Dec 29, 2026, 3:20 pm', 'By Dave Miller, Dec 29, 2026, 12:01 pm']);
    expect(v1).toBeTruthy();
  });

  it('open while the days are read again: it stays, not read again; corrected meanwhile: what changed stays against the version after it', async () => {
    const job = accept({ start_date: '2026-09-01' });
    const { v2, v3 } = threeVersions(job);
    await openProject(job);
    await openReport();
    const lines = olderList();
    fireEvent.click(within(lines[0]).getByRole('button', { name: 'Open' }));
    await within(lines[0]).findByRole('heading', { level: 5, name: 'Older version, 3:20 pm. It no longer counts.' });
    expect(reportGets(v2.id)).toHaveLength(1);
    const daysReads = () => w.configs().filter((c) => c.method === 'GET' && /\/construction\/jobs\/[^/]+\/reports\/$/.test(c.url)).length;
    const before = daysReads();
    while (daysReads() === before) {
      fireEvent.click(within(days()).getByRole('button', { name: 'Show more' }));
      await settle();
    }
    await settle(80);
    expect(within(lines[0]).getByRole('heading', { level: 5 })).toBeTruthy();
    expect(reportGets(v2.id)).toHaveLength(1);
    // Corrected meanwhile on the phone: a fourth version replaces the third on the server.
    w.rs.seed('org-1', job, { replaces: v3.id, sent_at: '2026-12-29T23:00:00+00:00', people: [{ person_id: maple.dave!.id, hours: '10' }] });
    fireEvent.click(within(lines[1]).getByRole('button', { name: 'Open' }));
    const one = (await within(lines[1]).findByRole('heading', { level: 5, name: 'Older version, 12:01 pm. It no longer counts.' })).closest('section') as HTMLElement;
    await waitFor(() => expect(within(one).getByRole('list', { name: 'What changed' })).toBeTruthy());
    // CON-6S (AM-560 4): no work → worked is one line; that the base stays the version after it is
    // held by con6sSmall "compared with the version after it" (three worked versions).
    expect(within(within(one).getByRole('list', { name: 'What changed' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['No work: Weather → Worked']);
    expect(within(lines[0]).queryByRole('heading', { level: 5 })).toBeNull();
  });
});

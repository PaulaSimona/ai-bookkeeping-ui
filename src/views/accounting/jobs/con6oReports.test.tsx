// CON-6O commit 1 — the office reads the daily reports (AM-542 D 1, 2, 4, 6):
// DENY first (an accountant, a reviewer, staff, construction off, no job: no
// request and no word); the days (the counts, newest first, 14 at once, Show
// more, the server's next page after 60 days, a weekend quiet, who and when,
// Corrected, More than the job has); a report opened (40 people and 60 items,
// overtime over two jobs, a rate missing, rented equipment, the cost by your
// rates and the line under it, the older versions); a closed job read; another
// business chosen while a report loads; "Reported to date" in the items'
// table; never the other word for a cost.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, rowFact, DROPPED, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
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
  w.cs.today = '2026-12-29'; // a Tuesday
  w.es.of('org-1').clients.push({ id: CLIENT, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
});
afterEach(() => {
  process.env.TZ = TZ;
  vi.useRealTimers();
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
  await screen.findByRole('heading', { level: 3, name: 'Daily reports' });
  await waitFor(() => expect(screen.queryByText('Loading the daily reports…')).toBeNull());
  return view;
};
const reportsCalls = () => w.sent().filter((s) => s.includes('/reports/') || s.includes('/link/'));
const days = () => screen.getByRole('heading', { level: 3, name: 'Daily reports' }).closest('section') as HTMLElement;
const dayItems = () => within(within(days()).getByRole('list', { name: 'Daily reports' })).getAllByRole('listitem').filter((li) => li.parentElement?.getAttribute('aria-labelledby'));
const openButton = (dayText: RegExp | string) => {
  const li = dayItems().find((x) => (typeof dayText === 'string' ? x.textContent?.includes(dayText) : dayText.test(x.textContent ?? '')))!;
  return within(li).getAllByRole('button', { name: /^Open / })[0];
};
const reportSection = () => screen.getByRole('heading', { level: 4, name: /^Report of / }).closest('section') as HTMLElement;
const cellsOf = (table: HTMLElement, row: number) => within(within(table).getAllByRole('row')[row]).getAllByRole('cell').map((c) => c.textContent);
const dave = () => maple.dave!;

describe('DENY: the daily reports are the owner\'s, with construction on and a job', () => {
  for (const role of ['accountant', 'reviewer', 'staff']) {
    it(`${role}: no request of a report or a link, no word`, async () => {
      const job = accept();
      w.rs.seed('org-1', job, { people: [{ person_id: dave().id, hours: '8' }] });
      h.org.activeRole = role;
      renderJobs({ path: `/accounting/projects/${job.project.id}` });
      await screen.findByRole('heading', { level: 1 });
      await settle(80);
      expect(reportsCalls()).toEqual([]);
      expect(screen.queryByText('Daily reports')).toBeNull();
      expect(screen.queryByText(/Sent \d/)).toBeNull();
    });
  }

  it('construction off: no request, no word', async () => {
    const job = accept();
    w.cs.orgs['org-1'].settings = { available: true, enabled: false };
    renderJobs({ path: `/accounting/projects/${job.project.id}` });
    await screen.findByRole('heading', { level: 1 });
    await settle(80);
    expect(reportsCalls()).toEqual([]);
    expect(screen.queryByText('Daily reports')).toBeNull();
  });

  it('a project without a job: no request, no word', async () => {
    accept();
    const p = w.js.seedProject('org-1', { reference: 'WAREHOUSE', name: 'Hand-made' });
    renderJobs({ path: `/accounting/projects/${p.id}` });
    await screen.findByRole('heading', { level: 1, name: /Hand-made$/ });
    await settle(80);
    expect(reportsCalls()).toEqual([]);
    expect(screen.queryByText('Daily reports')).toBeNull();
  });

  it('an undone job: no request, no word', async () => {
    const job = accept();
    expect(w.js.action(job.id, 'undo', {}).status).toBe(200);
    renderJobs({ path: `/accounting/projects/${job.project.id}` });
    await findJobHeading(job.job_number);
    await settle(80);
    expect(reportsCalls()).toEqual([]);
    expect(screen.queryByText('Daily reports')).toBeNull();
  });
});

describe('the days (D 1)', () => {
  it('the counts; newest first, 14 at once; a weekend quiet; who and when; Corrected; More than the job has', async () => {
    const job = accept();
    const first = w.rs.seed('org-1', job, { day: '2026-12-29', people: [{ person_id: dave().id, hours: '8' }], sent_at: '2026-12-29T17:30:00+00:00' });
    w.rs.seed('org-1', job, { day: '2026-12-29', replaces: first.id, filled_by_kind: 'owner', filled_by_person: null, people: [{ person_id: dave().id, hours: '9.5' }] });
    w.rs.seed('org-1', job, { day: '2026-12-24', no_work: true, no_work_reason: 'weather', sent_at: '2026-12-24T15:05:00+00:00' });
    w.rs.seed('org-1', job, { day: '2026-12-23', more_than_job: true, people: [{ person_id: dave().id, hours: '7' }], sent_at: '2026-12-23T23:59:00+00:00' });
    expect(new Date('2026-12-23T23:59:00+00:00').getHours()).toBe(23); // the zone of this run is UTC, so the words are known
    await openProject(job);
    // 2026-12-01 to 2026-12-28: 20 weekdays; 2 with a report (18 missing); today is never in the counts.
    expect(rowFact('Daily reports')).toBe('2 sent, 1 no work, 18 missing'); // AM-557 4
    expect(within(days()).queryByText(/^Sent \d+ · No work \d+ · Missing \d+$/)).toBeNull();
    const items = dayItems();
    expect(items).toHaveLength(14);
    expect(items[0].textContent).toMatch(/^Tuesday, Dec 29, 2026Sent/);
    expect(items[0].textContent).toContain('Crew 1 · 1 person · 9.5 h · filled in by your office'); // CON-6R (AM-556 A 4): people and hours of the server
    expect(within(items[0]).getByText('Corrected')).toBeTruthy();
    expect(items[1].textContent).toBe('Monday, Dec 28, 2026MissingFill in');
    // A weekend without a report: only the day.
    expect(items[2].textContent).toBe('Sunday, Dec 27, 2026');
    expect(items[3].textContent).toBe('Saturday, Dec 26, 2026');
    expect(within(items[5]).getByText('No work')).toBeTruthy();
    expect(items[5].textContent).toContain('Crew 1 · by Dave Miller, 3:05 pm');
    expect(items[6].textContent).toContain('by Dave Miller, 11:59 pm');
    expect(within(items[6]).getByText('More than the job has')).toBeTruthy();
    expect(within(items[6]).queryByText('Corrected')).toBeNull();
    // Show more: 14 more, then the last one; then no Show more.
    fireEvent.click(within(days()).getByRole('button', { name: 'Show more' }));
    expect(dayItems()).toHaveLength(28);
    fireEvent.click(within(days()).getByRole('button', { name: 'Show more' }));
    expect(dayItems()).toHaveLength(29);
    expect(dayItems().at(-1)!.textContent).toBe('Tuesday, Dec 1, 2026MissingFill in');
    expect(within(days()).queryByRole('button', { name: 'Show more' })).toBeNull();
    expect(reportsCalls().filter((s) => s.includes(`/jobs/${job.id}/reports/`))).toEqual([`GET /construction/jobs/${job.id}/reports/?page=1`]);
  });

  it('90 days: the server\'s 60, then its next page when Show more needs it', async () => {
    const job = accept({ start_date: '2026-10-01' });
    await openProject(job);
    const pageCalls = () => reportsCalls().filter((s) => s.includes(`/jobs/${job.id}/reports/`));
    for (let n = 1; n <= 3; n += 1) fireEvent.click(within(days()).getByRole('button', { name: 'Show more' }));
    expect(dayItems()).toHaveLength(56);
    expect(pageCalls()).toHaveLength(1);
    fireEvent.click(within(days()).getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(dayItems()).toHaveLength(70));
    expect(pageCalls()).toEqual([`GET /construction/jobs/${job.id}/reports/?page=1`, `GET /construction/jobs/${job.id}/reports/?page=2`]);
    expect(dayItems()[60].textContent).toBe('Friday, Oct 30, 2026MissingFill in');
    fireEvent.click(within(days()).getByRole('button', { name: 'Show more' }));
    fireEvent.click(within(days()).getByRole('button', { name: 'Show more' }));
    expect(dayItems()).toHaveLength(90);
    expect(dayItems().at(-1)!.textContent).toBe('Thursday, Oct 1, 2026MissingFill in');
    expect(within(days()).queryByRole('button', { name: 'Show more' })).toBeNull();
    expect(pageCalls()).toHaveLength(2);
  });

  it('the days could not be read: the words and Try again', async () => {
    const job = accept();
    w.answerNext('GET', (u) => u.endsWith('/reports/'), DROPPED);
    renderJobs({ path: `/accounting/projects/${job.project.id}` });
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load the daily reports.');
    fireEvent.click(within(days()).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(dayItems().length).toBeGreaterThan(0));
    expect(screen.queryByText('Could not load the daily reports.')).toBeNull();
  });

  it('a job that starts after today: no day yet', async () => {
    const job = accept({ start_date: '2027-01-04' });
    await openProject(job);
    expect(within(days()).getByText('No days yet: the job starts later.')).toBeTruthy();
  });
});

describe('a report opened (D 2)', () => {
  it('what was done, the people, the equipment, the note, the cost by your rates, the line under it; the focus', async () => {
    const job = accept();
    const tomas = seedPerson(maple.o, { full_name: 'Tomas Reyes' });
    seedPersonRate(maple.o, tomas.id, '68.37');
    seedPersonRate(maple.o, dave().id, '68.00', '2026-06-01');
    const loader = seedMachine(maple.o, 'Loader 3', 'owned', '68.37');
    const item = String(job.items[0].id);
    w.rs.seed('org-1', job, {
      items: [{ job_item_id: item, quantity: '10', crew_hours: '8' }],
      people: [{ person_id: dave().id, hours: '9.5' }, { person_id: tomas.id, hours: '8' }],
      machines: [{ machine_id: loader.id, job_item_id: item, hours: '4' }],
      note: 'Pour went well.',
    });
    await openProject(job);
    const open = openButton('Tuesday, Dec 29');
    fireEvent.click(open);
    const title = await screen.findByRole('heading', { level: 4, name: 'Report of Tuesday, Dec 29, 2026' });
    await waitFor(() => expect(document.activeElement).toBe(title));
    const r = reportSection();
    const answer = w.rs.ownerReport('org-1', w.rs.of('org-1').reports[0]);
    // The server's own strings, to the cent (con6's real example: 697.00 + 546.96 = 1243.96; 273.48).
    expect(answer.cost_by_rates).toEqual({ labour: '1243.96', equipment: '273.48', total: '1517.44' });
    expect(cellsOf(within(r).getByRole('table', { name: 'What was done' }), 1)).toEqual([job.items[0].description, `10 ${job.items[0].unit}`, '8.00', '$1,243.96', '$273.48']);
    expect(cellsOf(within(r).getByRole('table', { name: 'People' }), 1)).toEqual(['Dave Miller', '9.50', '8.00', '1.50', '0.00', '$68.00', '$697.00']);
    expect(cellsOf(within(r).getByRole('table', { name: 'People' }), 2)).toEqual(['Tomas Reyes', '8.00', '8.00', '0.00', '0.00', '$68.37', '$546.96']);
    const eq = within(within(r).getByRole('list', { name: 'Equipment' })).getAllByRole('listitem')[0];
    expect(eq.textContent).toBe('Loader 3Hours4.00Rate$68.37Amount$273.48');
    expect(within(r).getByText('Pour went well.')).toBeTruthy();
    const cost = within(r).getByRole('heading', { level: 4, name: 'Cost by your rates' }).parentElement as HTMLElement;
    expect(cost.textContent).toContain('Labour$1,243.96Equipment$273.48Total$1,517.44');
    expect(within(r).getByText('This is the cost of the job by your rates. It is not an entry in your books.')).toBeTruthy();
    expect(within(r).queryByRole('note')).toBeNull();
    // Close: the report goes, the focus goes back to Open.
    fireEvent.click(within(r).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('heading', { level: 4, name: /^Report of / })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(open));
  });

  it('40 people and 60 items stand in the report', async () => {
    const recipe = JSON.parse(JSON.stringify(MAPLE.v1_201));
    recipe.items = Array.from({ length: 60 }, (_, i) => ({ ...recipe.items[0], position: i + 1, description: `Item ${i + 1}` }));
    const big = w.es.createEstimate('org-1', { job_name: 'Big job', client_name: 'Harbourview Property Group', client_contact: '', site_address: '' });
    w.es.storeVersion(big, recipe, 'screen');
    const job = accept({}, big);
    const people = Array.from({ length: 40 }, (_, i) => seedPerson(maple.o, { full_name: `Worker ${String(i + 1).padStart(2, '0')}` }));
    people.forEach((p) => seedPersonRate(maple.o, p.id, '50.00'));
    w.rs.seed('org-1', job, {
      items: job.items.map((i) => ({ job_item_id: String(i.id), quantity: '1', crew_hours: '1' })),
      people: people.map((p) => ({ person_id: p.id, hours: '8' })),
    });
    await openProject(job);
    fireEvent.click(openButton('Tuesday, Dec 29'));
    await screen.findByRole('heading', { level: 4, name: /^Report of / });
    const r = reportSection();
    expect(within(within(r).getByRole('table', { name: 'What was done' })).getAllByRole('row')).toHaveLength(61);
    expect(within(within(r).getByRole('table', { name: 'People' })).getAllByRole('row')).toHaveLength(41);
    expect(within(within(r).getByRole('list', { name: 'People' })).getAllByRole('listitem')).toHaveLength(40);
    const answer = w.rs.ownerReport('org-1', w.rs.of('org-1').reports[0]);
    expect(answer.cost_by_rates.labour).toBe('16000.00');
    expect((within(r).getByRole('heading', { level: 4, name: 'Cost by your rates' }).parentElement as HTMLElement).textContent).toContain('Labour$16,000.00');
  });

  it('overtime over two jobs: the split of the whole day, the server\'s amounts to the cent', async () => {
    const job = accept();
    const other = w.es.createEstimate('org-1', { job_name: 'Second job', client_name: 'Harbourview Property Group', client_contact: '', site_address: '' });
    w.es.storeVersion(other, MAPLE.v1_201, 'screen');
    const job2 = accept({}, other);
    seedPersonRate(maple.o, dave().id, '68.00', '2026-06-01');
    w.rs.seed('org-1', job2, { people: [{ person_id: dave().id, hours: '5' }] });
    w.rs.seed('org-1', job, { people: [{ person_id: dave().id, hours: '6' }] });
    const answer = w.rs.ownerReport('org-1', w.rs.of('org-1').reports[1]);
    expect(answer.people[0]).toMatchObject({ hours: '6.00', whole_day_hours: '11.00', regular: '4.36', overtime: '1.64' });
    await openProject(job);
    fireEvent.click(openButton('Tuesday, Dec 29'));
    await screen.findByRole('heading', { level: 4, name: /^Report of / });
    const p = answer.people[0];
    expect(cellsOf(within(reportSection()).getByRole('table', { name: 'People' }), 1)).toEqual(['Dave Miller', '6.00', '4.36', '1.64', '0.00', '$68.00', `$${p.cost_by_rates}`]);
    expect(p.cost_by_rates).toBe('463.64');
  });

  it('a rate missing: "No rate" and the line that says where to add it', async () => {
    const job = accept();
    const tomas = seedPerson(maple.o, { full_name: 'Tomas Reyes' });
    const pump = seedMachine(maple.o, 'Pump 2', 'owned');
    w.rs.seed('org-1', job, { people: [{ person_id: dave().id, hours: '8' }, { person_id: tomas.id, hours: '8' }], machines: [{ machine_id: pump.id, hours: '2' }] });
    await openProject(job);
    fireEvent.click(openButton('Tuesday, Dec 29'));
    await screen.findByRole('heading', { level: 4, name: /^Report of / });
    const r = reportSection();
    expect(within(r).getByRole('note')).toHaveTextContent('No rate on this day for Pump 2 and Tomas Reyes. Add it in Settings → Construction, then correct the report.');
    expect(cellsOf(within(r).getByRole('table', { name: 'People' }), 2)).toEqual(['Tomas Reyes', '8.00', '', '', '', 'No rate', '']);
    expect(within(within(r).getByRole('list', { name: 'Equipment' })).getAllByRole('listitem')[0].textContent).toBe('Pump 2Hours2.00RateNo rateAmountNo rate');
  });

  it('rented equipment: the supplier\'s invoice is the cost, the amount expected by its rate; not in the cost', async () => {
    const job = accept();
    const crane = seedMachine(maple.o, 'Crane 40t', 'rented', '210.00');
    const lift = seedMachine(maple.o, 'Rented lift', 'rented');
    w.rs.seed('org-1', job, { people: [{ person_id: dave().id, hours: '8' }], machines: [{ machine_id: crane.id, hours: '3' }, { machine_id: lift.id, hours: '2' }] });
    await openProject(job);
    fireEvent.click(openButton('Tuesday, Dec 29'));
    await screen.findByRole('heading', { level: 4, name: /^Report of / });
    const r = reportSection();
    const eq = within(within(r).getByRole('list', { name: 'Equipment' })).getAllByRole('listitem')[0];
    expect(eq.textContent).toBe("Crane 40trented, the supplier's invoice is the costHours3.00Rate$210.00Expected$630.00");
    // Without a rate there is no amount to expect: no empty "Expected" (browser walk, 28 Dec).
    const noRate = within(within(r).getByRole('list', { name: 'Equipment' })).getAllByRole('listitem')[1];
    expect(noRate.textContent).toBe("Rented liftrented, the supplier's invoice is the costHours2.00RateNo rate");
    expect((within(r).getByRole('heading', { level: 4, name: 'Cost by your rates' }).parentElement as HTMLElement).textContent).toContain('Equipment$0.00Total$464.00');
  });

  it('a day without work: the reason and the note, no cost', async () => {
    const job = accept();
    w.rs.seed('org-1', job, { no_work: true, no_work_reason: 'waiting', no_work_note: 'Concrete truck late.' });
    await openProject(job);
    fireEvent.click(openButton('Tuesday, Dec 29'));
    await screen.findByRole('heading', { level: 4, name: /^Report of / });
    const r = reportSection();
    expect(r.textContent).toContain('No work that dayWaitingConcrete truck late.');
    expect(within(r).queryByText('Cost by your rates')).toBeNull();
  });

  // CON-6R (AM-556 B): Open opens the older version under its own line, grey, with what changed; the report that counts stays.
  it('the older versions, each with who and when; one opened says it no longer counts', async () => {
    const job = accept();
    const first = w.rs.seed('org-1', job, { people: [{ person_id: dave().id, hours: '8' }], sent_at: '2026-12-29T13:51:00+00:00' });
    w.rs.seed('org-1', job, { replaces: first.id, filled_by_kind: 'owner', filled_by_person: null, people: [{ person_id: dave().id, hours: '9' }], sent_at: '2026-12-29T22:10:00+00:00' });
    await openProject(job);
    fireEvent.click(openButton('Tuesday, Dec 29'));
    await screen.findByRole('heading', { level: 4, name: /^Report of / });
    let r = reportSection();
    expect(r.textContent).toContain('Crew 1 · filled in by your office · Corrected');
    const older = within(r).getByRole('heading', { level: 4, name: 'Older versions' }).parentElement as HTMLElement;
    expect(within(older).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['By Dave Miller, Dec 29, 2026, 1:51 pmOpen']);
    const line = within(older).getAllByRole('listitem')[0];
    const open = within(line).getByRole('button', { name: 'Open' });
    fireEvent.click(open);
    const old = (await within(line).findByRole('heading', { level: 5, name: 'Older version, 1:51 pm. It no longer counts.' })).closest('section') as HTMLElement;
    expect(old.className).toContain('bg-gray-100');
    expect(open).toHaveTextContent('Close');
    expect(open).toHaveAttribute('aria-expanded', 'true');
    expect(within(within(old).getByRole('list', { name: 'What changed' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual(['Dave Miller: 8 h → 9 h']);
    expect(cellsOf(within(old).getByRole('table', { name: 'People' }), 1).slice(0, 2)).toEqual(['Dave Miller', '8.00']);
    expect(within(old).queryByRole('heading', { name: 'Older versions' })).toBeNull();
    r = reportSection();
    expect(screen.queryByText('An older version. It no longer counts.')).toBeNull();
    const counts = within(r).getAllByRole('table', { name: 'People' }).find((t) => !old.contains(t))!;
    expect(cellsOf(counts, 1).slice(0, 2)).toEqual(['Dave Miller', '9.00']);
    // AM-557 5: one "Close", the button at its line; none inside the grey ground.
    expect(within(old).queryByRole('button', { name: 'Close' })).toBeNull();
    expect(within(line).getAllByRole('button', { name: 'Close' })).toEqual([open]);
    fireEvent.click(open);
    await waitFor(() => expect(within(line).queryByRole('heading', { level: 5 })).toBeNull());
    expect(open).toHaveTextContent('Open');
    expect(open).toHaveAttribute('aria-expanded', 'false');
    expect(document.activeElement).toBe(open);
  });

  it('a report that could not be read: the words, Try again', async () => {
    const job = accept();
    w.rs.seed('org-1', job, { people: [{ person_id: dave().id, hours: '8' }] });
    await openProject(job);
    w.answerNext('GET', (u) => /\/construction\/reports\/[^/]+\/$/.test(u), { status: 500, data: {} });
    fireEvent.click(openButton('Tuesday, Dec 29'));
    expect(await screen.findByText('Could not load the report.')).toBeTruthy();
    fireEvent.click(within(days()).getByRole('button', { name: 'Try again' }));
    await screen.findByRole('heading', { level: 4, name: /^Report of / });
  });
});

describe('a closed job (D 6), another business, the items\' table (D 4), the words', () => {
  it('a closed job: the days and a report to read', async () => {
    const job = accept();
    w.rs.seed('org-1', job, { day: '2026-12-22', people: [{ person_id: dave().id, hours: '8' }] });
    job.status = 'closed';
    job.closed_on = '2026-12-22';
    job.close_reason = 'finished';
    job.closed_at = w.js.now;
    await openProject(job);
    // The days end on the day it closed.
    expect(dayItems()[0].textContent).toMatch(/^Tuesday, Dec 22, 2026Sent/);
    fireEvent.click(openButton('Tuesday, Dec 22'));
    await screen.findByRole('heading', { level: 4, name: 'Report of Tuesday, Dec 22, 2026' });
  });

  it('another business chosen while a report loads: the answer is silence', async () => {
    w.cs.orgs['org-2'] = constructionOrg();
    const job = accept();
    w.rs.seed('org-1', job, { people: [{ person_id: dave().id, hours: '8' }] });
    const view = await openProject(job);
    const release = w.holdNext('GET', (u) => /\/construction\/reports\/[^/]+\/$/.test(u));
    fireEvent.click(openButton('Tuesday, Dec 29'));
    await settle();
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle(60);
    expect(screen.getByText('This project is in the business you had open before.')).toBeTruthy();
    expect(screen.queryByText('Daily reports')).toBeNull();
    expect(screen.queryByText(/Report of/)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('another business chosen while the days load: silence, no further read', async () => {
    w.cs.orgs['org-2'] = constructionOrg();
    const job = accept();
    const release = w.holdNext('GET', (u) => u.endsWith('/reports/'));
    const view = renderJobs({ path: `/accounting/projects/${job.project.id}` });
    await screen.findByText('Loading the daily reports…');
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle(60);
    expect(screen.queryByText('Daily reports')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(reportsCalls()).toHaveLength(1);
  });

  it('"Reported to date" in the items\' table, from the server', async () => {
    const job = accept();
    w.rs.seed('org-1', job, { items: [{ job_item_id: String(job.items[0].id), quantity: '12.5', crew_hours: '8' }], people: [{ person_id: dave().id, hours: '8' }] });
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the items stand in this row
    const part = screen.getByRole('heading', { level: 1 }).closest('section') as HTMLElement;
    const table = within(part).getByRole('table');
    expect(within(table).getAllByRole('columnheader').map((c) => c.textContent).slice(0, 3)).toEqual(['Item', 'Quantity', 'Reported to date']);
    expect(cellsOf(table, 1).slice(1, 3)).toEqual([`400 ${job.items[0].unit}`, `12.5 ${job.items[0].unit}`]);
    expect(cellsOf(table, 2)[2]).toBe(`0 ${job.items[1].unit}`);
    // CON-7U: "Needs you today" now stands first in the job's section: the items' own cards.
    const items = within(part).getByRole('heading', { level: 3, name: 'Items' }).parentElement as HTMLElement;
    const card = within(items).getAllByRole('listitem')[0];
    // CON-7U (AM-555 B 7): on a phone, "400 m2 × $156.85", the total, "Reported 12.5 m2".
    expect(card.textContent).toBe(`${job.items[0].description}400 ${job.items[0].unit} × $156.85$62,740.00Reported 12.5 ${job.items[0].unit}`);
  });

  it('the other word for a cost is nowhere: not on the screens, not in the files', async () => {
    const job = accept();
    const crane = seedMachine(maple.o, 'Crane 40t', 'rented', '210.00');
    w.rs.seed('org-1', job, { people: [{ person_id: dave().id, hours: '8' }], machines: [{ machine_id: crane.id, hours: '3' }] });
    await openProject(job);
    fireEvent.click(openButton('Tuesday, Dec 29'));
    await screen.findByRole('heading', { level: 4, name: /^Report of / });
    expect(days().textContent!.toLowerCase()).not.toContain('expense');
    const sources = import.meta.glob(['/src/views/accounting/jobs/{DailyReports,ReportView,ReportForm,ForemanLink,reportTexts}.{ts,tsx}', '/src/hooks/{useDailyReports,useForemanLink}.ts'], {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;
    expect(Object.keys(sources).length).toBeGreaterThanOrEqual(4);
    for (const [file, text] of Object.entries(sources)) expect([file, /expense/i.test(text)]).toEqual([file, false]);
  });
});

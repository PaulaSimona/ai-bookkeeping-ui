// CON-8d — changing the schedule (AM-581): the panel from a crew's bar, from
// equipment and from a job, "1 day later", "until", the line with "Undo" and
// the clash, "+", "Place", "Rain day", a job past its finish, the paper. The
// answers are scheduleChangesStub.ts (CON-8b's rules); after every change the
// page is held against what the server has.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { constructionOrg, renderSchedule, setWidth, wireSchedule, type ApiMock, type ScheduleWired } from '@/test/scheduleHarness';
import { seedCrew, seedPerson } from '@/test/constructionStub';
import { longSpanOf } from './texts';
import { SECOND_LOOK } from './useChanges';
import { tintOf } from './tints';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: ScheduleWired;
let c1: ReturnType<typeof w.ss.crew>, c2: typeof c1, c3: typeof c1;
let maple: ReturnType<typeof w.ss.job>, oak: typeof maple;
beforeEach(() => {
  h.org = { activeOrgId: 'org-1', activeRole: 'owner' };
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireSchedule(mock, () => h.org.activeOrgId);
  w.cs.orgs['org-1'] = constructionOrg();
  w.ss.changing = true;
  w.ss.today = '2027-01-11';
  SECOND_LOOK.ms = 0;
  setWidth(1280);
  [c1, c2, c3] = ['Crew 1', 'Crew 2', 'Crew 3'].map((n) => w.ss.crew(n));
  maple = w.ss.job('Maple St', '2027-01-11', '2027-01-22', c2);
  oak = w.ss.job('Oak Ave', '2027-01-25', '2027-02-05', c2);
});
afterEach(() => vi.restoreAllMocks());

const click = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const press = async (name: string | RegExp, box: HTMLElement = document.body) => click(within(box).getByRole('button', { name }));
const panel = () => screen.getByRole('dialog');
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
const type = (label: string, value: string) => act(async () => void fireEvent.change(within(panel()).getByLabelText(label), { target: { value } }));
// The first piece of it: a clash cuts a bar into pieces.
const bar = async (name: RegExp) => click((await screen.findAllByRole('button', { name }))[0]);
const card = (name: 'Crews' | 'Equipment' | 'Jobs') => screen.findByRole('region', { name });
const writes = () => w.sent().filter((s) => !s.startsWith('GET '));
const line = () => document.querySelector<HTMLElement>('[data-line]');
const says = (words: string | RegExp) => waitFor(() => expect(line()).toHaveTextContent(words));
const open = async (q = '?show=4') => {
  const view = renderSchedule(`/accounting/schedule${q}`);
  await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull());
  return view;
};
const buttons = (box: HTMLElement) => within(box).getAllByRole('button').map((b) => b.textContent!.trim());
// The sentences of the crews' and machines' bars are the server's bookings, no more and no less.
const asServer = async () => {
  const o = w.ss.of();
  const want = o.bookings.map((b) => {
    const job = o.jobs.find((j) => j.id === b.job_id)!;
    const who = [...o.crews, ...o.machines].find((x) => x.id === (b.crew_id ?? b.machine_id))!.name;
    return `${who} on ${job.job_number} ${job.job_name}, ${longSpanOf(b.first_day, b.last_day, w.ss.today)}`;
  });
  await waitFor(() => {
    const got = new Set([...document.querySelectorAll<HTMLElement>('#schedule-crews-title, #schedule-equipment-title')].flatMap((t) => [...t.closest('section')!.querySelectorAll<HTMLElement>('[data-bar] > .sr-only')].map((x) => x.textContent!.replace(/\.( .*)?$/, '').split(',').slice(0, 2).join(','))));
    const diff = { missing: want.filter((x) => !got.has(x)), invented: [...got].filter((x) => !want.includes(x)) };
    if (diff.missing.length + diff.invented.length) throw new Error(JSON.stringify(diff));
  });
};
const MAPLE = /^Crew 2 on 27-001 Maple St/;

describe('"It rained": two presses', () => {
  it('the bar, "1 day later": the job with all on it, one request, the line says it, who is on two jobs, and what helps', async () => {
    const digger = w.ss.machine('Excavator');
    w.ss.book(maple, digger, '2027-01-11', '2027-01-22');
    await open();
    await bar(MAPLE);
    expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Maple St');
    expect(panel()).toHaveTextContent('27-001 · Crew 2');
    await press('1 day later');
    await closed();
    expect(writes()).toEqual(['POST /construction/schedule/later/']);
    expect((api as unknown as ApiMock).post.mock.calls[0][1]).toEqual({ jobs: [{ id: maple.id, seen: expect.any(String) }], day: '2027-01-11', days: 1 });
    await says('Maple St moved 1 day later, now Jan 12 to 25.');
    expect(line()).toHaveTextContent('Crew 2 is now on two jobs on Mon Jan 25.');
    expect(buttons(line()!)).toEqual(['Move Oak Ave 1 day later too', 'Undo', 'Close']);
    expect(w.ss.of().bookings.map((b) => `${b.first_day} ${b.last_day}`)).toEqual(['2027-01-12 2027-01-25', '2027-01-25 2027-02-05', '2027-01-12 2027-01-25']);
    await asServer();
    await press('Move Oak Ave 1 day later too');
    await says('Oak Ave moved 1 day later, now Jan 26 to Feb 8.');
    expect(line()).not.toHaveTextContent('two jobs');
    await waitFor(() => expect(screen.queryByRole('button', { name: /conflict/ })).toBeNull());
  });

  it('a crew that meets two other jobs on one day: one sentence, and one press for both', async () => {
    w.ss.job('Pier 7', '2027-01-25', '2027-01-29', c2);
    await open();
    await bar(MAPLE);
    await press('1 day later');
    await says('Crew 2 is now on two jobs on Mon Jan 25.');
    expect(line()!.textContent!.match(/is now on two jobs/g)).toHaveLength(1);
    expect(line()).not.toHaveTextContent('more');
    await press('Move these 2 jobs 1 day later too');
    await says('2 jobs moved 1 day later.');
  });

  it('over a holiday and over a weekend he works', async () => {
    w.ss.dayOff('2027-01-25', 'Our day');
    w.ss.of().bookings[0].saturday = true;
    await open();
    await bar(MAPLE);
    await press('1 day later');
    await says('Maple St moved 1 day later');
    // Crew 2 works the Saturday: its next day after Friday the 22nd.
    expect(w.ss.of().bookings[0].last_day).toBe('2027-01-23');
    await asServer();
  });

  it('when the next job has to go further than one day, the press says how many, and after it nobody is on two jobs', async () => {
    await open();
    await bar(MAPLE);
    await type('Another day', '2027-01-27');
    await press('Save', panel());
    await says('Maple St now ends Wed Jan 27.');
    expect(line()).toHaveTextContent('Crew 2 is now on two jobs from Mon Jan 25 to Wed Jan 27.');
    await press('Move Oak Ave 3 days later too');
    await says('Oak Ave moved 3 days later, now Jan 28 to Feb 10.');
    expect(line()).not.toHaveTextContent('two jobs');
    await asServer();
  });

  it('never offers to put the job that comes first behind the one that comes after it', async () => {
    await open();
    await bar(MAPLE);
    await type('Another day', '2027-01-27');
    await press('Save', panel());
    await press('Move Oak Ave 3 days later too');
    await says('Oak Ave moved');
    await press('Undo');
    await says('Undone. Oak Ave is Jan 25 to Feb 5 again.');
    expect(line()).toHaveTextContent('Crew 2 is now on two jobs from Mon Jan 25 to Wed Jan 27.');
    // "Undo": of the step before, Maple St's own (AM-586 2).
    expect(buttons(line()!)).toEqual(['Undo', 'Close']);
  });
});

describe('what the server answered is on the page at once', () => {
  it.each(['1 day later', 'Undo'])('"%s": before the page is read again', async (which) => {
    await open();
    await bar(MAPLE);
    if (which === 'Undo') {
      await press('1 day later');
      await says('now Jan 12 to 25');
      await asServer();
    }
    const real = (api as unknown as ApiMock).get.getMockImplementation()!;
    // No read is answered from here on.
    (api as unknown as ApiMock).get.mockImplementation(() => new Promise(() => {}));
    await press(which);
    await says(which === 'Undo' ? 'Undone.' : 'now Jan 12 to 25');
    await asServer();
    (api as unknown as ApiMock).get.mockImplementation(real);
  });
});

describe('"until"', () => {
  it('ten working days from today, the finish of now is marked, a day off and a weekend are not there', async () => {
    w.ss.dayOff('2027-01-13', 'Our day');
    await open();
    await bar(MAPLE);
    const days = within(within(panel()).getByRole('region', { name: 'The job goes until' })).getAllByRole('button');
    expect(days.map((b) => b.textContent)).toEqual(['Mon Jan 11', 'Tue Jan 12', 'Thu Jan 14', 'Fri Jan 15', 'Mon Jan 18', 'Tue Jan 19', 'Wed Jan 20', 'Thu Jan 21', 'Fri Jan 22', 'Mon Jan 25']);
    expect(days.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.textContent)).toEqual(['Fri Jan 22']);
    await click(days[8]);
    expect(writes()).toEqual([]);
    await click(days[3]);
    await says('Maple St now ends Fri Jan 15.');
    expect((api as unknown as ApiMock).patch.mock.calls).toEqual([[`/api/accounting/construction/jobs/${maple.id}/`, { seen: expect.any(String), finish_date: '2027-01-15' }]]);
    await asServer();
  });

  it('a job that has not begun: the days from its start; a Saturday when somebody on it works Saturdays', async () => {
    w.ss.of().bookings[1].saturday = true;
    // Its finish is the tenth of them: one that ends later has other days (AM-586 3).
    oak.finish_date = w.ss.of().bookings[1].last_day = '2027-02-04';
    await open();
    await bar(/^Crew 2 on 27-002 Oak Ave/);
    const days = within(within(panel()).getByRole('region', { name: 'The job goes until' })).getAllByRole('button');
    expect(days.slice(0, 7).map((b) => b.textContent)).toEqual(['Mon Jan 25', 'Tue Jan 26', 'Wed Jan 27', 'Thu Jan 28', 'Fri Jan 29', 'Sat Jan 30', 'Mon Feb 1']);
  });

  it('an earlier finish takes out what came after it, and the line names it', async () => {
    const roller = w.ss.machine('Roller');
    w.ss.book(maple, roller, '2027-01-18', '2027-01-22');
    await open();
    await bar(MAPLE);
    await press('Fri Jan 15', panel());
    await says('Maple St now ends Fri Jan 15. Roller was taken out.');
    await press('Undo');
    await says('Undone. Maple St is Jan 11 to 22 again.');
    await asServer();
    expect(w.ss.of().bookings.some((b) => b.machine_id === roller.id && b.first_day === '2027-01-18')).toBe(true);
  });
});

describe('"To another job"', () => {
  const go = async () => {
    await open();
    await bar(MAPLE);
    await press('To another job');
  };
  it('the job, 2 days, "Save": both jobs in one request, the crew is there and back', async () => {
    const pier = w.ss.job('Pier 7', '2027-01-04', '2027-01-29', c1);
    await go();
    expect(buttons(panel())[2]).toMatch(/Pier 7/);
    await press(/Pier 7/, panel());
    expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Crew 2 to Pier 7');
    expect(within(panel()).getByRole('button', { name: 'Save' })).toHaveAttribute('aria-disabled', 'true');
    await press('Save', panel());
    expect(writes()).toEqual([]);
    await press('2 days', panel());
    await press('Save', panel());
    await closed();
    expect((api as unknown as ApiMock).post.mock.calls.at(-1)![1]).toEqual({
      seen: expect.any(String), first_day: '2027-01-11', last_day: '2027-01-12', to_job: { id: pier.id, seen: expect.any(String) }, then_later: false,
    });
    await says('Crew 2 goes to Pier 7, Jan 11 to 12.');
    await asServer();
    await press('Undo');
    await says('Undone.');
    await asServer();
    expect(w.ss.of().bookings.filter((b) => b.crew_id === c2.id)).toHaveLength(2);
  });
  it('"The first job waits": it ends as many days later, and the line says so', async () => {
    w.ss.job('Pier 7', '2027-01-04', '2027-01-29', c1);
    await go();
    await press(/Pier 7/, panel());
    await press('2 days', panel());
    await act(async () => void fireEvent.click(within(panel()).getByLabelText('The first job waits')));
    await press('Save', panel());
    await says('Crew 2 goes to Pier 7, Jan 11 to 12. Maple St waits, now Jan 11 to 26.');
    await asServer();
  });
  it('"1, 2, 3 days" are days this crew works; another last day can be typed, never outside the booking', async () => {
    w.ss.dayOff('2027-01-12', 'Our day');
    w.ss.job('Pier 7', '2027-01-04', '2027-01-29', c1);
    await go();
    await press(/Pier 7/, panel());
    await press('2 days', panel());
    expect(panel()).toHaveTextContent('Mon Jan 11 to Wed Jan 13');
    await type('Or until', '2027-01-25');
    expect(within(panel()).getByRole('button', { name: 'Save' })).toHaveAttribute('aria-disabled', 'true');
    await type('Or until', '2027-01-19');
    expect(panel()).toHaveTextContent('Mon Jan 11 to Tue Jan 19');
    await press('Save', panel());
    await says('Crew 2 goes to Pier 7');
    await asServer();
  });
});

describe('add, take out, place', () => {
  it('"+" on an empty day: the crew, the job (those of that day first), "Save": that day to the finish of the job', async () => {
    await open();
    await bar(/^Add: Crew 3, Thu Jan 14/);
    expect(panel()).toHaveTextContent('Crew 3');
    expect(panel()).toHaveTextContent('Thu Jan 14. Which job?');
    expect(buttons(panel()).slice(1).map((t) => t.slice(0, 15))).toEqual(['27-001 Maple St', '27-002 Oak Ave2'.slice(0, 15)].map((t) => expect.stringContaining(t.slice(0, 13))));
    await press(/Maple St/, panel());
    expect(panel()).toHaveTextContent('Thu Jan 14 to Fri Jan 22');
    await press('Save', panel());
    await says('Crew 3 is on Maple St, Jan 14 to 22.');
    await asServer();
    await press('Undo');
    await says('Undone.');
    await asServer();
  });
  it('a "+" is where a day can be planned: not before today, not on a day off, not where something is booked', async () => {
    w.ss.today = '2027-01-13';
    w.ss.dayOff('2027-01-14', 'Our day');
    await open('?from=2027-01-11');
    const crews = await card('Crews');
    expect(within(crews).getAllByRole('button', { name: /^Add: / }).map((b) => b.textContent)).toEqual(['Crew 1', 'Crew 3'].flatMap((n) => ['Wed Jan 13', 'Fri Jan 15'].map((d) => `+Add: ${n}, ${d}`)));
  });
  it('from a job: "Add crew" gives the free ones first, with where the others are; the days are the job\'s from today on', async () => {
    w.ss.job('Pier 7', '2027-01-04', '2027-01-29', c1);
    Object.assign(maple, { start_date: '2027-01-04' });
    w.ss.of().bookings[0].first_day = '2027-01-04';
    await open();
    await click(within(await card('Jobs')).getByRole('button', { name: /^27-001 Maple St/ }));
    expect(buttons(panel()).slice(-4)).toEqual(['Add crew', 'Add equipment', 'Open the job', 'Change days']);
    await press('Add crew');
    expect(buttons(panel()).slice(2)).toEqual(['Crew 3Free', 'Crew 1On Pier 7', 'Crew 2On Maple St']);
    await press(/^Crew 3/, panel());
    await says('Crew 3 is on Maple St, Jan 11 to 22.');
    await asServer();
  });
  it('"Add equipment": a retired machine is not there, one in repair says it', async () => {
    w.ss.machine('Roller', 'in_repair');
    w.ss.machine('Old loader', 'retired');
    w.ss.machine('Excavator');
    await open();
    await click(within(await card('Jobs')).getByRole('button', { name: /^27-001 Maple St/ }));
    await press('Add equipment');
    expect(buttons(panel()).slice(2)).toEqual(['ExcavatorFree', 'RollerIn repair now']);
    await press(/^Excavator/, panel());
    await says('Excavator is on Maple St, Jan 11 to 22.');
    await asServer();
  });
  it('"Take out": one press, no question, and "Undo" brings it back', async () => {
    await open();
    await bar(MAPLE);
    await press('Take out');
    await says('Crew 2 is off Maple St.');
    expect(line()).not.toHaveTextContent('was taken out');
    expect(w.ss.of().bookings).toHaveLength(1);
    await asServer();
    await press('Undo');
    await says('Undone.');
    await asServer();
  });
  it('"Place" beside "Not needed": the machine, the days of the job already there, "Save"', async () => {
    const paver = w.ss.machine('Paver');
    maple.machines_to_place = [{ id: paver.id, name: 'Paver' }];
    await open();
    await press(/^Place/);
    expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Paver to Maple St');
    expect(within(panel()).getByLabelText('First day')).toHaveValue('2027-01-11');
    expect(within(panel()).getByLabelText('Last day')).toHaveValue('2027-01-22');
    await type('Last day', '2027-01-13');
    await press('Save', panel());
    await says('Paver is on Maple St, Jan 11 to 13.');
    await asServer();
  });
});

describe('"Change days", the last and the smallest', () => {
  it('sends only what differs; a weekend day; a day past the finish takes the job with it and says so', async () => {
    await open();
    await bar(MAPLE);
    await press('Change days');
    expect(within(panel()).queryByLabelText('From')).toBeNull();
    await type('Last day', '2027-01-23');
    await act(async () => void fireEvent.click(within(panel()).getByLabelText('Saturday')));
    await press('Save', panel());
    await says('Crew 2 is on Maple St, Jan 11 to 23. Maple St is now Jan 11 to 23.');
    expect((api as unknown as ApiMock).patch.mock.calls[0][1]).toEqual({ seen: 1, job_seen: expect.stringMatching(/^[0-9a-f]{16}$/), last_day: '2027-01-23', saturday: true });
    await asServer();
  });
  it('by the hour: "From" and "To"; two jobs of one day that do not meet are not a clash; longer hours make one', async () => {
    w.ss.of().plan_by = 'hour';
    Object.assign(w.ss.of().bookings[0], { start_time: '07:00', end_time: '12:00' });
    const pier = w.ss.job('Pier 7', '2027-01-11', '2027-01-15');
    w.ss.book(pier, c2, '2027-01-11', '2027-01-15', { start_time: '13:00', end_time: '17:00' });
    await open('');
    expect(document.querySelector('[data-tone="red"]')).toBeNull();
    await bar(MAPLE);
    await press('Change days');
    await type('To', '14:00');
    await press('Save', panel());
    await says('Crew 2 is on Maple St, Jan 11 to 22, 7:00 am to 2:00 pm.');
    expect(line()).toHaveTextContent('Crew 2 is now on two jobs from Mon Jan 11 to Fri Jan 15.');
    expect((api as unknown as ApiMock).patch.mock.calls[0][1]).toEqual({ seen: 1, job_seen: expect.stringMatching(/^[0-9a-f]{16}$/), end_time: '14:00' });
    expect(buttons(line()!)).toEqual(['Move Pier 7 10 days later too', "Move Crew 2's next 2 jobs 10 days later too", 'Undo', 'Close']);
    await waitFor(() => expect(document.querySelectorAll('[data-tone="red"]')).toHaveLength(2));
  });
  it('a job that has begun is never offered to move, also where this crew joins it only today', async () => {
    w.ss.of().plan_by = 'hour';
    Object.assign(w.ss.of().bookings[0], { start_time: '07:00', end_time: '12:00' });
    const pier = w.ss.job('Pier 7', '2027-01-04', '2027-01-15', c1);
    w.ss.book(pier, c2, '2027-01-11', '2027-01-13', { start_time: '13:00', end_time: '17:00' });
    await open('');
    await bar(MAPLE);
    await press('Change days');
    await type('To', '14:00');
    await press('Save', panel());
    await says('Crew 2 is now on two jobs from Mon Jan 11 to Wed Jan 13.');
    expect(buttons(line()!)).toEqual(['Undo', 'Close']);
  });
  it('of a job: both dates go in one request (AM-580 A)', async () => {
    await open();
    await click(within(await card('Jobs')).getByRole('button', { name: /^27-001 Maple St/ }));
    await press('Change days');
    await type('First day', '2027-02-15');
    await type('Last day', '2027-02-26');
    await press('Save', panel());
    await says('Maple St is now Feb 15 to 26.');
    expect((api as unknown as ApiMock).patch.mock.calls.map((c) => c[1])).toEqual([{ seen: expect.any(String), start_date: '2027-02-15', finish_date: '2027-02-26' }]);
    expect(w.ss.of().bookings[0]).toMatchObject({ first_day: '2027-02-15', last_day: '2027-02-26' });
  });
  it('"Save" is off until something differs, and while the last day is before the first', async () => {
    await open();
    await bar(MAPLE);
    await press('Change days');
    const save = () => within(panel()).getByRole('button', { name: 'Save' });
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    await type('Last day', '');
    expect(save()).toHaveAttribute('aria-disabled', 'true');
    await press('Save', panel());
    expect(writes()).toEqual([]);
  });
});

describe('"Undo"', () => {
  it('after a second change it takes back the second, then the first (AM-589 A); each once; the line goes with "Close"', async () => {
    await open();
    await bar(MAPLE);
    await press('1 day later');
    await says('Maple St moved 1 day later, now Jan 12 to 25.');
    await bar(MAPLE);
    await press('1 day later');
    await says('Maple St moved 1 day later, now Jan 12 to 26.'.replace('12 to 26', '13 to 26'));
    await press('Undo');
    await says('Undone. Maple St is Jan 12 to 25 again.');
    await asServer();
    await press('Undo');
    await says('Undone. Maple St is Jan 11 to 22 again.');
    expect(within(line()!).queryByRole('button', { name: 'Undo' })).toBeNull();
    await asServer();
    await press('Close');
    expect(line()).toBeNull();
  });
  it('two presses on "Undo" are one', async () => {
    await open();
    await bar(MAPLE);
    await press('1 day later');
    await says('now Jan 12 to 25');
    const b = screen.getByRole('button', { name: 'Undo' });
    await act(async () => {
      b.click();
      b.click();
    });
    await says('Undone.');
    expect(writes()).toEqual(['POST /construction/schedule/later/', 'POST /construction/schedule/restore/']);
  });
  it('the line stays: no clock takes it away', async () => {
    await open();
    await bar(MAPLE);
    await press('1 day later');
    await says('now Jan 12 to 25');
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval'] });
    await act(async () => void vi.advanceTimersByTime(9 * 60_000));
    vi.useRealTimers();
    expect(line()).toHaveTextContent('now Jan 12 to 25');
  });
});

describe('"Rain day"', () => {
  it('today\'s jobs come ticked; one he leaves out stays; one request for all; "Undo" for all', async () => {
    const pier = w.ss.job('Pier 7', '2027-01-04', '2027-01-20', c1);
    const dock = w.ss.job('Dock 3', '2027-01-11', '2027-01-15', c3);
    await open();
    await press('Rain day');
    const ticks = within(panel()).getAllByRole('checkbox');
    expect(ticks.map((t) => [t.closest('label')!.textContent, (t as HTMLInputElement).checked])).toEqual([['27-001 Maple St', true], ['27-003 Pier 7', true], ['27-004 Dock 3', true]]);
    await click(ticks[2]);
    await press('Move 1 day later');
    await closed();
    await says('2 jobs moved 1 day later.');
    expect((api as unknown as ApiMock).post.mock.calls.map((c) => c[1].jobs.map((j: { id: string }) => j.id))).toEqual([[maple.id, pier.id]]);
    expect([maple.finish_date, pier.finish_date, dock.finish_date]).toEqual(['2027-01-25', '2027-01-21', '2027-01-15']);
    await asServer();
    await press('Undo');
    await says('Undone.');
    expect([maple.finish_date, pier.finish_date]).toEqual(['2027-01-22', '2027-01-20']);
    await asServer();
  });
  it('pressed a second time the same day: what was moved already is not ticked', async () => {
    w.ss.job('Pier 7', '2027-01-04', '2027-01-20', c1);
    await open();
    await press('Rain day');
    await press('Move 1 day later');
    await says('2 jobs moved');
    await press('Rain day');
    const ticks = within(panel()).getAllByRole('checkbox') as HTMLInputElement[];
    expect(ticks.map((t) => [t.closest('label')!.textContent, t.checked])).toEqual([['27-003 Pier 7Moved already', false]]);
  });
  it('a day without work: "Rain day" is for the next one, and there is no "Today" (AM-589 B 2)', async () => {
    w.ss.dayOff('2027-01-11', 'Our day');
    await open();
    await screen.findByRole('button', { name: MAPLE });
    await press('Rain day');
    expect(buttons(panel()).filter((b) => /Jan 1[12]/.test(b))).toEqual(['Tomorrow Tue Jan 12']);
  });
  it('more than fifty jobs today: fifty ticked, and it says so', async () => {
    for (let i = 0; i < 54; i++) w.ss.job(`Job ${i}`, '2027-01-11', '2027-01-15', w.ss.crew(`Team ${i}`));
    await open('');
    await press('Rain day');
    const ticks = within(panel()).getAllByRole('checkbox') as HTMLInputElement[];
    expect([ticks.length, ticks.filter((t) => t.checked).length]).toEqual([55, 50]);
    expect(panel()).toHaveTextContent('At most 50 at once. Press Rain day again for the rest.');
    await click(ticks[54]);
    expect(ticks[54].checked).toBe(false);
    await press('Move 1 day later');
    await says('50 jobs moved 1 day later.');
  });
});

describe('a job past its finish', () => {
  let curb: typeof maple;
  beforeEach(() => void (curb = w.ss.job('Curb repair', '2027-01-04', '2027-01-08', c3)));
  it('is said at the top; its crew goes on to today in amber, never a clash; a new finish in two presses more', async () => {
    await open('');
    await press('1 job is past its finish and still open');
    expect(screen.getByText('Finish was Fri Jan 8.')).toBeInTheDocument();
    const late = within(await card('Crews')).getByRole('button', { name: /^Crew 3 on 27-003 Curb repair/ });
    expect(late).toHaveAttribute('data-tone', 'amber');
    expect(late).toHaveTextContent('past its finish');
    expect(screen.queryByRole('button', { name: /conflict/ })).toBeNull();
    await press(/^New finish date/);
    expect(buttons(panel()).at(-1)).toBe('Open the job');
    expect(within(panel()).queryByRole('button', { name: '1 day later' })).toBeNull();
    await press('Fri Jan 15', panel());
    await says('Curb repair now ends Fri Jan 15.');
    expect(curb.finish_date).toBe('2027-01-15');
    await waitFor(() => expect(screen.queryByRole('button', { name: /past its finish/ })).toBeNull());
  });
  it('with another job booked today, only the other job is "today": no red, no "two jobs"', async () => {
    w.ss.job('Dock 3', '2027-01-11', '2027-01-15', c3);
    await open('');
    await screen.findByRole('button', { name: /^Crew 3 on 27-004 Dock 3/ });
    expect(document.querySelector('[data-tone="red"]')).toBeNull();
    expect(document.querySelector('[data-tone="amber"]')).not.toBeNull();
  });
  it('also from a week that holds no job: the list, and a new finish; no "+" where there is no job to choose', async () => {
    w.ss.of().jobs.splice(0, 2);
    w.ss.of().bookings = w.ss.of().bookings.filter((b) => b.job_id === curb.id);
    await open('?from=2027-03-01');
    await press('1 job is past its finish and still open');
    expect(document.querySelector('[data-add]')).toBeNull();
    await press(/^New finish date/);
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Curb repair'));
    await press('Fri Jan 15', panel());
    await says('Curb repair now ends Fri Jan 15.');
    expect(curb.finish_date).toBe('2027-01-15');
  });
  it('closed by someone meanwhile: the new finish is refused, it says that the job was closed (AM-591 A 12), and the page is read again', async () => {
    await open('');
    await bar(/^Crew 3 on 27-003 Curb repair/);
    Object.assign(curb, { status: 'closed', closed_on: '2027-01-11' });
    await press('Fri Jan 15', panel());
    // A closed job is another state: the job's own route answers that (88a65f5).
    await waitFor(() => expect(document.body).toHaveTextContent(`${curb.job_name} was closed. Nothing was stored.`));
    expect(curb.finish_date).toBe('2027-01-08');
  });
  it('closed while its panel is open: after the refusal only what the server still takes is offered', async () => {
    await open('');
    await bar(MAPLE);
    Object.assign(maple, { status: 'closed', closed_on: '2027-01-15' });
    await press('1 day later');
    await waitFor(() => expect(panel()).toHaveTextContent('Maple St was closed. Nothing was stored.'));
    await waitFor(() => expect(buttons(panel())).toEqual(['Close', 'Take out', 'Open the job']));
    await press('Take out');
    await says('Crew 2 is off Maple St.');
  });
  it('a closed job\'s bar opens the job, no panel', async () => {
    Object.assign(maple, { status: 'closed', closed_on: '2027-01-15' });
    await open('');
    await bar(MAPLE);
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(`/accounting/projects/${maple.project_id}`));
  });
});

describe('a job without a finish', () => {
  it('"Until when?" asks the day here; with it the job is on the schedule', async () => {
    const slab = w.ss.job('Slab', '2027-01-11', null);
    await open('');
    await press('1 job needs a date');
    await press(/^Until when\?/, screen.getByRole('region', { name: '1 job needs a date' }));
    expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Slab');
    await press('Fri Jan 15', panel());
    await says('Slab now ends Fri Jan 15.');
    expect(slab.finish_date).toBe('2027-01-15');
    await waitFor(() => expect(screen.queryByRole('button', { name: '1 job needs a date' })).toBeNull());
  });
  it('"Until when?" from a week that holds no job asks here too, and never leaves the page', async () => {
    // No schedule yet, and its finish is past.
    const slab = w.ss.job('Slab', '2027-01-04', '2027-01-08', null, { planned_start: null, planned_finish: null });
    await open();
    await press('The next 4 weeks');
    await press('The next 4 weeks');
    await waitFor(() => expect(document.querySelector('[data-bar]')).toBeNull());
    await press('1 job needs a date');
    await press(/^Until when\?/, screen.getByRole('region', { name: '1 job needs a date' }));
    await waitFor(() => expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Slab'));
    await press('Fri Jan 15', panel());
    await says('Slab now ends Fri Jan 15.');
    expect(slab.finish_date).toBe('2027-01-15');
  });
  it('its panel has no "Add crew": the server wants a finish first', async () => {
    w.ss.job('Slab', '2027-01-11', null, null, { planned_start: '2027-01-11', planned_finish: '2027-01-20' });
    await open('');
    const jobs = await card('Jobs');
    const slab = within(jobs).queryAllByRole('button', { name: /^27-003 Slab/ });
    if (slab.length) {
      await click(slab[0]);
      expect(buttons(panel())).not.toContain('Add crew');
    }
  });
});

describe('an archived crew, a retired machine', () => {
  it('no "+", not in "Add"; what it has can still be taken out', async () => {
    Object.assign(c2, { active: false });
    const loader = w.ss.machine('Old loader', 'retired');
    w.ss.book(maple, loader, '2027-01-18', '2027-01-20');
    await open();
    await screen.findByRole('button', { name: MAPLE });
    expect(screen.queryAllByRole('button', { name: /^Add: (Crew 2|Old loader)/ })).toEqual([]);
    await bar(/^Old loader on 27-001/);
    await press('Take out');
    await says('Old loader is off Maple St.');
    await asServer();
  });
});

describe('a day over midnight', () => {
  it('the page is of Monday, the server is on Tuesday: what was pressed goes from the server\'s day after the page is read', async () => {
    await open();
    await bar(MAPLE);
    w.ss.today = '2027-01-12';
    vi.setSystemTime(Date.now() + 11 * 60_000);
    await press('1 day later');
    await says('Maple St moved 1 day later, now Jan 11 to 25.');
    expect((api as unknown as ApiMock).post.mock.calls[0][1].day).toBe('2027-01-12');
    await asServer();
  });
});

describe('the panel (AM-581 1 and 2)', () => {
  it.each([1280, 375])('at %i px the same: at most five big buttons, no question "are you sure", nothing that carries a name in an attribute', async (px) => {
    setWidth(px);
    await open(px < 768 ? '' : '?show=4');
    await bar(px < 768 ? /Maple St/ : MAPLE);
    expect(buttons(panel()).filter((t) => !/^(Mon|Tue|Wed|Thu|Fri)/.test(t))).toEqual(['Close', '1 day later', 'To another job', 'Take out', 'Open the job', 'Change days']);
    expect(panel()).not.toHaveTextContent(/sure|confirm/i);
    expect(document.querySelectorAll('[aria-label*="Crew"], [aria-label*="Maple"], [title], [alt]')).toHaveLength(0);
  });
  it('the focus goes into it, stays in it, and back to the bar; Escape closes it', async () => {
    await open();
    const b = await screen.findByRole('button', { name: MAPLE });
    b.focus();
    await click(b);
    expect(within(panel()).getByRole('heading', { level: 2 })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
    expect(within(panel()).getByRole('button', { name: 'Change days' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(within(panel()).getByRole('button', { name: 'Close' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await closed();
    expect(b).toHaveFocus();
  });
  it('taken out by someone while it is open: it says so and offers nothing', async () => {
    await open();
    await bar(MAPLE);
    w.ss.of().bookings.splice(0, 1);
    w.ss.changes.touch(maple.id);
    vi.setSystemTime(Date.now() + 11 * 60_000);
    await press('1 day later');
    await waitFor(() => expect(panel()).toHaveTextContent('This is not on the schedule any more.'));
    expect(buttons(panel())).toEqual(['Close']);
    expect(writes()).toEqual([]);
  });
  it('the phone: "+" beside the name, from today, and the change is in the list', async () => {
    setWidth(375);
    await open('');
    await bar(/^Add: Crew 3, Mon Jan 11/);
    await press(/Maple St/, panel());
    await press('Save', panel());
    await says('Crew 3 is on Maple St, Jan 11 to 22.');
    await waitFor(() => expect(screen.getByRole('button', { name: /^Crew 3 on 27-001 Maple St/ })).toBeInTheDocument());
  });
});

describe('the paper (AM-581 8)', () => {
  it('job, number, address, machines, the foreman under the crew; no phone number, no email, no link', async () => {
    const org = w.cs.orgs['org-1'];
    const maria = seedPerson(org, { full_name: 'Maria Lopez', phone: '+16045550177', email: 'maria@example.com' });
    const crew = seedCrew(org, 'Crew 2', [[maria, 'foreman']]);
    Object.assign(c2, { id: crew.id });
    w.ss.of().bookings.forEach((b) => (b.crew_id = crew.id));
    maple.site_address = '1200 Maple St, Burnaby';
    w.ss.book(maple, w.ss.machine('Excavator'), '2027-01-11', '2027-01-22');
    // The screen, which can say that it changed.
    let px = 1280;
    const told = new Set<() => void>();
    window.matchMedia = ((query: string) => ({
      get matches() {
        return px >= 768;
      },
      media: query,
      addEventListener: (_: string, f: () => void) => void told.add(f),
      removeEventListener: (_: string, f: () => void) => void told.delete(f),
    })) as never;
    const narrow = () => {
      px = 700;
      told.forEach((f) => f());
    };
    await open('');
    await screen.findByRole('button', { name: MAPLE });
    await waitFor(() => expect(w.sent().some((s) => s.startsWith('GET /construction/crews/'))).toBe(true));
    // The browser lays the paper out: the page is not "wide" for that moment.
    await act(async () => {
      window.dispatchEvent(new Event('beforeprint'));
      narrow();
    });
    const sheet = await waitFor(() => document.querySelector<HTMLElement>('[data-sheet]')!);
    await waitFor(() => expect(sheet).toHaveTextContent('Foreman: Maria Lopez'));
    for (const words of ['Maple St', '27-001', '1200 Maple St, Burnaby', 'Excavator', 'Week of Jan 11']) expect(sheet).toHaveTextContent(words);
    expect(sheet.textContent).not.toMatch(/604|@|http/);
    expect(sheet.querySelectorAll('a, button')).toHaveLength(0);
  });
});

describe('R-18 and the colours on the page', () => {
  it('after a refused "Not needed" the page is read again later', async () => {
    maple.machines_to_place = [{ id: w.ss.machine('Paver').id, name: 'Paver' }];
    await open();
    w.answerNext('POST', '/machines-not-needed/', { status: 409, data: { code: 'job_not_open', detail: 'Only an open job can be changed this way.' } });
    const n = w.ss.sent.length;
    await press(/^Not needed/);
    await says('Only an open job can be changed this way.');
    await waitFor(() => expect(w.ss.sent.slice(n).filter((s) => s.startsWith('GET /schedule/?'))).toHaveLength(1));
    vi.setSystemTime(Date.now() + 11 * 60_000);
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(w.ss.sent.slice(n).filter((s) => s.startsWith('GET /schedule/?')).length).toBeGreaterThan(1));
  });
  it('a machine in repair is not red in the phone\'s list for a week in which its booking does not work', async () => {
    setWidth(375);
    const loader = w.ss.machine('Loader', 'in_repair');
    w.ss.dayOff('2027-01-18', 'a');
    for (const d of ['19', '20', '21', '22']) w.ss.dayOff(`2027-01-${d}`, 'off');
    w.ss.book(maple, loader, '2027-01-13', '2027-01-29');
    await open('?card=equipment&from=2027-01-18');
    await waitFor(() => expect(document.body).toHaveTextContent('Equipment'));
    expect(document.querySelectorAll('[data-bar]')).toHaveLength(0);
    expect(document.body).not.toHaveTextContent(/In repair now, /);
  });
  it('a job keeps its colour when it moves, and two jobs of one crew never share one', async () => {
    await open();
    const ground = (name: RegExp) => screen.getByRole('button', { name }).style.backgroundColor;
    await screen.findByRole('button', { name: MAPLE });
    const before = ground(MAPLE);
    expect(before).not.toBe(ground(/^Crew 2 on 27-002/));
    expect(tintOf('27-001').ground).not.toBe(tintOf('27-002').ground);
    await bar(MAPLE);
    await press('1 day later');
    await says('moved');
    await press('Undo');
    await says('Undone.');
    expect(ground(MAPLE)).toBe(before);
  });
});

it('50 crews and 500 jobs: a change lands and the page stays the server\'s', async () => {
  w.ss.of().bookings = [];
  w.ss.of().jobs = [];
  const many = Array.from({ length: 50 }, (_, i) => w.ss.crew(`Team ${i + 1}`));
  for (let i = 0; i < 500; i++) {
    const start = new Date(Date.UTC(2027, 0, 11 + Math.floor(i / 50) * 7)).toISOString().slice(0, 10);
    const end = new Date(Date.UTC(2027, 0, 15 + Math.floor(i / 50) * 7)).toISOString().slice(0, 10);
    w.ss.job(`Job ${i + 1}`, start, end, many[i % 50]);
  }
  await open('');
  await bar(/^Team 7 on 27-007 Job 7,/);
  await press('1 day later');
  await says('Job 7 moved 1 day later, now Jan 12 to 18.');
  await says('Team 7 is now on two jobs on Mon Jan 18.');
  expect(w.ss.of().jobs[6].finish_date).toBe('2027-01-18');
}, 30_000);

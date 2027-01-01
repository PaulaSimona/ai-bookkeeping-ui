// CON-8d, the additions (AM-586) — several jobs in a row in one press, "Undo"
// step by step, a long job, rain tomorrow, and what the server says since its
// repair (4c5b093). What must NOT happen stands first in each part. The
// answers are scheduleChangesStub.ts; after each change the page is held
// against what the server has.
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { constructionOrg, DROPPED, renderSchedule, setWidth, wireSchedule, type ApiMock, type ScheduleWired } from '@/test/scheduleHarness';
import { longSpanOf } from './texts';
import { ROW_WAIT, SECOND_LOOK } from './useChanges';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: ScheduleWired;
let mock: ApiMock;
let crews: ReturnType<typeof w.ss.crew>[];
type Job = ReturnType<typeof w.ss.job>;
beforeEach(() => {
  h.org = { activeOrgId: 'org-1', activeRole: 'owner' };
  mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireSchedule(mock, () => h.org.activeOrgId);
  w.cs.orgs['org-1'] = constructionOrg();
  w.ss.changing = true;
  w.ss.today = '2027-01-11';
  SECOND_LOOK.ms = 0;
  ROW_WAIT.ms = 2500;
  setWidth(1280);
  crews = ['Crew 1', 'Crew 2', 'Crew 3'].map((n) => w.ss.crew(n));
});
afterEach(() => vi.restoreAllMocks());

const click = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const press = async (name: string | RegExp, box: HTMLElement = document.body) => click(within(box).getByRole('button', { name }));
const panel = () => screen.getByRole('dialog');
const bar = async (name: RegExp) => click((await screen.findAllByRole('button', { name }))[0]);
const line = () => document.querySelector<HTMLElement>('[data-line]');
const says = (words: string | RegExp) => waitFor(() => expect(line()).toHaveTextContent(words));
const buttons = (box: HTMLElement) => within(box).getAllByRole('button').map((b) => b.textContent!.trim());
const presses = () => buttons(line()!);
const writes = () => w.sent().filter((s) => !s.startsWith('GET '));
const open = async (q = '?show=4') => {
  const view = renderSchedule(`/accounting/schedule${q}`);
  await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull());
  return view;
};
const plus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
// Jobs of one week each, one after the other, from Monday January 11.
const NAMES = ['Maple St', 'Oak Ave', 'Pine Rd', 'Elm Ct', 'Birch Way'];
const row = (n: number, crew = crews[1]) => Array.from({ length: n }, (_, i) => w.ss.job(NAMES[i] ?? `Lot ${i + 1}`, plus('2027-01-11', 7 * i), plus('2027-01-15', 7 * i), crew));
const days = (...jobs: Job[]) => jobs.map((j) => `${j.start_date.slice(5)} ${j.finish_date!.slice(5)}`);
const rain = async (name = /^Crew 2 on 27-001 Maple St/) => {
  await bar(name);
  await press('1 day later');
  await says('moved 1 day later');
};
const lastBody = () => mock.post.mock.calls.at(-1)![1] as Record<string, any>;
// The bars of crews and machines in the four weeks shown are the server's.
const asServer = async () => {
  const o = w.ss.of();
  const want = o.bookings
    .filter((b) => b.first_day <= '2027-02-05' && b.last_day >= '2027-01-11')
    .map((b) => {
      const job = o.jobs.find((j) => j.id === b.job_id)!;
      const who = [...o.crews, ...o.machines].find((x) => x.id === (b.crew_id ?? b.machine_id))!.name;
      return `${who} on ${job.job_number} ${job.job_name}, ${longSpanOf(b.first_day, b.last_day, w.ss.today)}`;
    });
  await waitFor(() => {
    const got = [...document.querySelectorAll<HTMLElement>('#schedule-crews-title, #schedule-equipment-title')].flatMap((t) => [...t.closest('section')!.querySelectorAll<HTMLElement>('[data-bar] > .sr-only')].map((x) => x.textContent!.replace(/\.( .*)?$/, '').split(',').slice(0, 2).join(',')));
    expect([...new Set(got)].sort()).toEqual([...new Set(want)].sort());
  });
};

describe('several jobs in a row: one press for all of them (AM-586 1)', () => {
  it('one next job only: the press of today alone', async () => {
    row(2);
    await open();
    await rain();
    expect(presses()).toEqual(['Move Oak Ave 1 day later too', 'Undo', 'Close']);
  });
  it('a gap: the row ends where nobody is met', async () => {
    const [, , pine] = row(3);
    Object.assign(pine, { start_date: '2027-01-27', finish_date: '2027-01-29' });
    Object.assign(w.ss.of().bookings[2], { first_day: '2027-01-27', last_day: '2027-01-29' });
    await open();
    await rain();
    expect(presses()).toEqual(['Move Oak Ave 1 day later too', 'Undo', 'Close']);
  });
  it('a gap later on: only those before it', async () => {
    const jobs = row(5);
    Object.assign(jobs[3], { start_date: '2027-02-02' });
    w.ss.of().bookings[3].first_day = '2027-02-02';
    await open();
    await rain();
    expect(presses()).toContain('Move both next jobs of Crew 2 1 day later too');
    await press(/^Move both/);
    await says('2 jobs moved 1 day later.');
    expect(days(...jobs)).toEqual(['01-12 01-18', '01-19 01-25', '01-26 02-01', '02-02 02-05', '02-08 02-12']);
    expect(line()).not.toHaveTextContent('two jobs');
  });
  it('a job that has begun is never in it, nor what comes only after that one', async () => {
    const jobs = row(4);
    // Pine Rd has been worked on by Crew 3 since last week; Crew 2 joins it on the 25th.
    jobs[2].start_date = '2027-01-04';
    w.ss.book(jobs[2], crews[2], '2027-01-04', '2027-01-08');
    await open();
    await rain();
    expect(presses()).toEqual(['Move Oak Ave 1 day later too', 'Undo', 'Close']);
    await press('Move Oak Ave 1 day later too');
    await says('Crew 2 is now on two jobs on Mon Jan 25.');
    expect(presses()).toEqual(['Undo', 'Close']);
  });
  it('the days cannot be read, or not soon: no row is offered, and the rest stays as it is', async () => {
    row(5);
    await open();
    const get = mock.get.getMockImplementation()!;
    const far = (a: unknown[]) => (a[1] as { params?: { days?: number } })?.params?.days === 182;
    for (const answer of [async () => undefined, async () => Promise.reject(new Error('cut')), async () => ({ status: 500, data: '' }), () => new Promise(() => {})]) {
      ROW_WAIT.ms = 30;
      mock.get.mockImplementation((...a: unknown[]) => (far(a) ? answer() : get(...a)));
      await rain();
      expect(presses()).toEqual(['Move Oak Ave 1 day later too', 'Undo', 'Close']);
      await press('Undo');
      await says('Undone.');
    }
  });
  it('refused as too much: the server\'s words, nothing moves, and the press for the first is still there', async () => {
    const jobs = row(5);
    await open();
    await rain();
    w.answerNext('POST', '/schedule/later/', { status: 400, data: { code: 'bad_move', detail: 'Too much at once. Choose fewer jobs.' } });
    await press('Move all 4 next jobs of Crew 2 1 day later too');
    await says('Too much at once. Choose fewer jobs.');
    expect(days(...jobs).slice(1)).toEqual(['01-18 01-22', '01-25 01-29', '02-01 02-05', '02-08 02-12']);
    expect(presses()).toEqual(['Move Oak Ave 1 day later too', 'Move all 4 next jobs of Crew 2 1 day later too', 'Undo', 'Close']);
  });
  it('someone else changed one of them: none moves', async () => {
    const jobs = row(4);
    await open();
    await rain();
    w.ss.changes.touch(jobs[2].id);
    await press(/^Move all 3/);
    await says('Someone changed this in the meantime. Nothing was stored.');
    expect(days(...jobs).slice(1)).toEqual(['01-18 01-22', '01-25 01-29', '02-01 02-05']);
  });
  it('two presses on it are one request', async () => {
    row(4);
    await open();
    await rain();
    const b = within(line()!).getByRole('button', { name: /^Move all 3/ });
    await act(async () => {
      b.click();
      b.click();
    });
    await says('3 jobs moved 1 day later.');
    expect(writes()).toHaveLength(2);
  });

  it.each([3, 5, 12])('%i jobs in a row: the press for the next, beside it one for all; one request; nobody is on two jobs after it', async (n) => {
    const jobs = row(n);
    await open();
    await rain();
    const all = n === 3 ? 'Move both next jobs of Crew 2 1 day later too' : `Move all ${n - 1} next jobs of Crew 2 1 day later too`;
    expect(presses()).toEqual(['Move Oak Ave 1 day later too', all, 'Undo', 'Close']);
    await press(all);
    await says(`${n - 1} jobs moved 1 day later.`);
    expect(writes()).toEqual(['POST /construction/schedule/later/', 'POST /construction/schedule/later/']);
    expect(lastBody()).toEqual({ jobs: jobs.slice(1).map((j) => ({ id: j.id, seen: expect.any(String) })), day: '2027-01-11', days: 1 });
    expect(days(...jobs)).toEqual(jobs.map((_, i) => `${plus('2027-01-12', 7 * i).slice(5)} ${plus('2027-01-18', 7 * i).slice(5)}`));
    expect(line()).not.toHaveTextContent('two jobs');
    expect(presses()).toEqual(['Undo', 'Close']);
    await asServer();
  });
  it('as many days as clear the first clash, the same for each', async () => {
    const jobs = row(4);
    await open();
    await bar(/^Crew 2 on 27-001 Maple St/);
    await press('Wed Jan 20', panel());
    await says('Crew 2 is now on two jobs from Mon Jan 18 to Wed Jan 20.');
    expect(presses()).toEqual(['Move Oak Ave 3 days later too', 'Move all 3 next jobs of Crew 2 3 days later too', 'Undo', 'Close']);
    await press(/^Move all 3/);
    await says('3 jobs moved 3 days later.');
    expect(days(...jobs)).toEqual(['01-11 01-20', '01-21 01-27', '01-28 02-03', '02-04 02-10']);
    await asServer();
  });
  it('a machine in the row: what only the machine meets goes too, and then no crew is named', async () => {
    const jobs = row(3);
    const dock = w.ss.job('Dock 3', '2027-01-25', '2027-01-29', crews[2]);
    const digger = w.ss.machine('Excavator');
    w.ss.book(jobs[1], digger, '2027-01-18', '2027-01-22');
    w.ss.book(dock, digger, '2027-01-25', '2027-01-29');
    await open();
    await rain();
    expect(presses()).toEqual(['Move Oak Ave 1 day later too', 'Move all 3 next jobs 1 day later too', 'Undo', 'Close']);
    await press(/^Move all 3/);
    await says('3 jobs moved 1 day later.');
    expect(dock.start_date).toBe('2027-01-26');
    expect(line()).not.toHaveTextContent('two jobs');
  });
  it('a row of a machine alone is named by the machine', async () => {
    const digger = w.ss.machine('Excavator');
    const jobs = [0, 1, 2].map((i) => w.ss.job(NAMES[i], plus('2027-01-11', 7 * i), plus('2027-01-15', 7 * i), crews[i]));
    jobs.forEach((j) => w.ss.book(j, digger, j.start_date, j.finish_date!));
    await open();
    await rain(/^Crew 1 on 27-001 Maple St/);
    expect(presses()).toContain('Move both next jobs of Excavator 1 day later too');
  });
  it('by the hour: a job of the other half of the day is not in the row', async () => {
    w.ss.of().plan_by = 'hour';
    const jobs = row(4);
    w.ss.of().bookings.forEach((b) => Object.assign(b, { start_time: '07:00', end_time: '12:00' }));
    Object.assign(w.ss.of().bookings[3], { start_time: '13:00', end_time: '17:00' });
    await open();
    await rain();
    await press('Move both next jobs of Crew 2 1 day later too');
    await says('2 jobs moved 1 day later.');
    expect(line()).not.toHaveTextContent('two jobs');
    expect(jobs[3].start_date).toBe('2027-02-01');
  });
  it('a rain day with several crews: one press for all their next jobs', async () => {
    row(3);
    row(4, crews[0]);
    await open();
    await press('Rain day');
    await press('Move 1 day later');
    await says('2 jobs moved 1 day later.');
    expect(presses()).toEqual(['Move these 2 jobs 1 day later too', 'Move all 5 next jobs 1 day later too', 'Undo', 'Close']);
  });
  it('more than fifty: the next fifty, and it does not say "all"; then the rest', async () => {
    const many = Array.from({ length: 30 }, (_, i) => w.ss.crew(`Team ${i}`));
    const jobs = many.flatMap((c) => row(3, c));
    await open();
    await press('Rain day');
    await press('Move 1 day later');
    await says('30 jobs moved 1 day later.');
    expect(presses()).toContain('Move the next 50 jobs 1 day later too');
    await press('Move the next 50 jobs 1 day later too');
    await says('50 jobs moved 1 day later.');
    expect(lastBody().jobs).toHaveLength(50);
    await press(/^Move these 10 jobs 1 day later too/);
    await says('10 jobs moved 1 day later.');
    expect(line()).not.toHaveTextContent('two jobs');
    expect(jobs.filter((j) => j.start_date.slice(5) > '01-18').length).toBe(60);
  }, 30_000);
});

describe('"Undo" step by step (AM-586 2)', () => {
  // Three steps on three jobs: Maple St later, Pier 7's crew away, Dock 3 shorter.
  let maple: Job, pier: Job, dock: Job;
  beforeEach(() => {
    maple = w.ss.job('Maple St', '2027-01-11', '2027-01-15', crews[1]);
    pier = w.ss.job('Pier 7', '2027-01-11', '2027-01-20', crews[0]);
    dock = w.ss.job('Dock 3', '2027-01-11', '2027-01-20', crews[2]);
  });
  const three = async () => {
    await open();
    await rain();
    await bar(/^Crew 1 on 27-002 Pier 7/);
    await press('Take out');
    await says('Crew 1 is off Pier 7.');
    await bar(/^Crew 3 on 27-003 Dock 3/);
    await press('Fri Jan 15', panel());
    await says('Dock 3 now ends Fri Jan 15.');
  };
  const restores = () => mock.post.mock.calls.map((c, i) => [c, i] as const).filter(([c]) => String(c[0]).endsWith('/restore/'));
  const offered = () => within(line()!).queryByRole('button', { name: 'Undo' }) !== null;
  const other = (job: Job) => w.ss.changes.touch(job.id);
  const again = async () => {
    vi.setSystemTime(Date.now() + 11 * 60_000);
    const n = w.sent().length;
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(w.sent().length).toBeGreaterThan(n));
  };

  it('a stack broken by someone else: once the page is read, no "Undo", and nothing is sent', async () => {
    await three();
    other(maple);
    await again();
    await waitFor(() => expect(offered()).toBe(false));
    expect(line()).toHaveTextContent('Dock 3 now ends Fri Jan 15.');
    expect(restores()).toHaveLength(0);
  });
  it('broken, and not read yet: the server refuses it, it says so, and the steps before it are gone too', async () => {
    await three();
    other(dock);
    await press('Undo');
    await says('Someone changed this in the meantime. Nothing was stored.');
    expect(offered()).toBe(false);
    expect([dock.finish_date, maple.finish_date]).toEqual(['2027-01-15', '2027-01-18']);
  });
  it('someone else changed a job that is not his: his steps stay', async () => {
    const birch = w.ss.job('Birch Way', '2027-01-11', '2027-01-15');
    await three();
    other(birch);
    await again();
    await press('Undo');
    await says('Undone. Dock 3 is Jan 11 to 20 again.');
    expect(offered()).toBe(true);
  });
  it('a refused one in the middle: its words, no "Undo" any more, no second request', async () => {
    await three();
    await press('Undo');
    await says('Undone. Dock 3');
    w.answerNext('POST', '/restore/', { status: 400, data: { code: 'bad_undo', detail: 'This cannot be undone. Nothing was stored.' } });
    await press('Undo');
    await says('This cannot be undone. Nothing was stored.');
    expect(offered()).toBe(false);
    expect(restores()).toHaveLength(2);
    expect(maple.finish_date).toBe('2027-01-18');
  });
  it('told to wait (429) in the middle: it can be pressed again', async () => {
    await three();
    await press('Undo');
    await says('Undone. Dock 3');
    w.answerNext('POST', '/restore/', { status: 429, data: { detail: 'Request was throttled. Expected available in 30 seconds.' } });
    await press('Undo');
    await says('Request was throttled.');
    await press('Undo');
    await says('Undone. Crew 1 is on Pier 7 again.');
    await press('Undo');
    await says('Undone. Maple St is Jan 11 to 15 again.');
  });
  it('a lost answer in the middle that was stored: said, and the step before it is next', async () => {
    await three();
    await press('Undo');
    await says('Undone. Dock 3');
    const post = mock.post.getMockImplementation()!;
    mock.post.mockImplementationOnce(async (...a: unknown[]) => (await post(...a), undefined));
    await press('Undo');
    await says('No answer came. It was saved. Undone. Crew 1 is on Pier 7 again.');
    await asServer();
    // The next one is lost too, and never came there: only that is said of it.
    w.answerNext('POST', '/restore/', DROPPED);
    await press('Undo');
    await says('It was not saved.');
    expect(line()).not.toHaveTextContent('It was saved.');
    await press('Undo');
    await says('Undone. Maple St is Jan 11 to 15 again.');
    expect(offered()).toBe(false);
    await asServer();
  });
  it('the same after a move whose answer was lost: never "saved" and "not saved" at once', async () => {
    await open();
    const post = mock.post.getMockImplementation()!;
    mock.post.mockImplementationOnce(async (...a: unknown[]) => (await post(...a), undefined));
    await bar(/^Crew 2 on 27-001 Maple St/);
    await press('1 day later');
    await says('No answer came. It was saved.');
    expect(presses()).toEqual(['Close']);
  });
  it('a lost answer that was not stored: said, and the same step is pressed again', async () => {
    await three();
    w.answerNext('POST', '/restore/', DROPPED);
    await press('Undo');
    await says('No answer came. It was not saved.');
    await press('Undo');
    await says('Undone. Dock 3 is Jan 11 to 20 again.');
    const [a, b] = restores().map(([c]) => c[1]);
    expect(b).toBe(a);
  });
  it('a change whose answer was lost has no "Undo", nor have the steps before it', async () => {
    await three();
    const post = mock.post.getMockImplementation()!;
    mock.post.mockImplementationOnce(async (...a: unknown[]) => (await post(...a), undefined));
    await bar(/^Crew 2 on 27-001 Maple St/);
    await press('1 day later');
    await says('No answer came. It was saved.');
    expect(offered()).toBe(false);
  });
  it('the same job changed twice: one step back, and no "Undo" that the server would refuse', async () => {
    await open();
    await rain();
    await rain();
    await says('now Jan 13 to 19');
    await press('Undo');
    await says('Undone. Maple St is Jan 12 to 18 again.');
    expect(offered()).toBe(false);
    expect(line()!.querySelector('[role=alert]')).toBeNull();
  });
  it('the page is left: forgotten', async () => {
    await three();
    cleanup();
    await open();
    expect(line()).toBeNull();
    await rain();
    await press('Undo');
    await says('Undone. Maple St');
    expect(offered()).toBe(false);
  });
  it('a move that moved nothing is no step', async () => {
    await open('');
    // 200, and the job is as it was.
    w.answerNext('POST', '/schedule/later/', { status: 200, data: { ...done([maple]), not_moved: [maple.id], undo: { jobs: [], sign: 'x' } } });
    await press('Rain day');
    await press('Move 1 day later');
    await says('Nothing moved: Maple St has no day left.');
    expect(offered()).toBe(false);
  });
  const done = (jobs: Job[]) => ({ jobs: jobs.map((j) => w.ss.jobAnswer(j)), bookings: w.ss.of().bookings.filter((b) => jobs.some((j) => j.id === b.job_id)), taken_out: [], collides: [], collides_more: 0 });

  it('three steps back, each says what it took back; the server\'s `undo` goes back as the same object, sign and all', async () => {
    const start = JSON.stringify(w.ss.of().jobs.map((j) => [j.start_date, j.finish_date]));
    await three();
    const answers = async () => Promise.all([...mock.post.mock.results, ...mock.delete.mock.results, ...mock.patch.mock.results].map((r) => r.value as Promise<{ data: any }>));
    const undos = (await answers()).map((a) => a.data.schedule?.undo ?? a.data.undo);
    const text = undos.map((u) => JSON.stringify(u));
    expect(undos.every((u) => /^.{43}$/.test(u.sign))).toBe(true);
    for (const words of ['Undone. Dock 3 is Jan 11 to 20 again.', 'Undone. Crew 1 is on Pier 7 again.', 'Undone. Maple St is Jan 11 to 15 again.']) {
      await press('Undo');
      await says(words);
      await asServer();
    }
    expect(offered()).toBe(false);
    expect(presses()).toEqual(['Close']);
    const sent = restores().map(([c]) => c[1]);
    // maple (POST), pier (DELETE), dock (PATCH): back in the other order.
    expect(sent[0]).toBe(undos[2]);
    expect(sent[1]).toBe(undos[1]);
    expect(sent[2]).toBe(undos[0]);
    expect(sent.map((u) => JSON.stringify(u))).toEqual([text[2], text[1], text[0]]);
    expect(JSON.stringify(w.ss.of().jobs.map((j) => [j.start_date, j.finish_date]))).toBe(start);
    expect(pier.finish_date).toBe('2027-01-20');
  });
  it('a server before the repair (no `sign`): the same, with what it sent', async () => {
    w.ss.changes.signs = false;
    await three();
    for (const words of ['Undone. Dock 3', 'Undone. Crew 1', 'Undone. Maple St']) {
      await press('Undo');
      await says(words);
    }
    expect(Object.keys(restores()[0][0][1] as object)).toEqual(['jobs', 'bookings', 'made', 'taken_out']);
  });
  it('a row of jobs is one step; the line says how many went back', async () => {
    w.ss.job('Oak Ave', '2027-01-18', '2027-01-22', crews[1]);
    w.ss.job('Pine Rd', '2027-01-25', '2027-01-29', crews[1]);
    w.ss.job('Elm Ct', '2027-02-01', '2027-02-05', crews[1]);
    await open();
    await rain();
    await press('Move all 3 next jobs of Crew 2 1 day later too');
    await says('3 jobs moved 1 day later.');
    await press('Undo');
    await says('Undone. 3 jobs are 1 day earlier again.');
    expect(line()).toHaveTextContent('Crew 2 is now on two jobs on Mon Jan 18.');
    await press('Undo');
    await says('Undone. Maple St is Jan 11 to 15 again.');
    expect(line()).not.toHaveTextContent('two jobs');
    await asServer();
  });
  it('ten steps at most', async () => {
    const jobs = Array.from({ length: 11 }, (_, i) => w.ss.job(`Lot ${i}`, '2027-01-11', '2027-01-15', w.ss.crew(`Team ${String(i).padStart(2, '0')}`)));
    await open();
    for (let i = 0; i < 11; i++) {
      await rain(new RegExp(`^Team ${String(i).padStart(2, '0')} on `));
      await says(`Lot ${i} moved`);
    }
    for (let i = 10; i > 0; i--) {
      expect(offered()).toBe(true);
      await press('Undo');
      await says(`Undone. Lot ${i} is`);
    }
    expect(offered()).toBe(false);
    expect(jobs.map((j) => j.finish_date)).toEqual(['2027-01-18', ...Array(10).fill('2027-01-15')]);
  }, 20_000);
  it('closed in between: the next change still has the steps before it', async () => {
    await open();
    await rain();
    await press('Close');
    expect(line()).toBeNull();
    await bar(/^Crew 1 on 27-002 Pier 7/);
    await press('Take out');
    await press('Undo');
    await says('Undone. Crew 1 is on Pier 7 again.');
    await press('Undo');
    await says('Undone. Maple St is Jan 11 to 15 again.');
  });
  it('the crew that the platform booked stays after "Undo": the page shows the answer and never says "as before"', async () => {
    const digger = w.ss.machine('Excavator');
    dock.machines_to_place = [{ id: digger.id, name: 'Excavator' }];
    w.ss.of().bookings = w.ss.of().bookings.filter((b) => b.job_id !== dock.id);
    await open();
    await press(/^Place/);
    await press('Save', panel());
    await says('Excavator is on Dock 3, Jan 11 to 20.');
    // The first schedule: Crew 3, made by the server on the way.
    w.ss.of().bookings = w.ss.of().bookings.filter((b) => b.job_id !== dock.id);
    w.ss.book(dock, crews[2], '2027-01-11', '2027-01-20');
    other(dock);
    w.answerNext('POST', '/restore/', { status: 200, data: done([dock]) });
    await press('Undo');
    await says('Undone. Excavator is off Dock 3 again.');
    expect(document.body).not.toHaveTextContent(/as before|as it was/i);
    await asServer();
    expect(screen.getByRole('button', { name: /^Crew 3 on 27-003 Dock 3/ })).toBeInTheDocument();
  });
  it('"Rain day" ticks again what was taken back', async () => {
    await open();
    await press('Rain day');
    await press('Move 1 day later');
    await press('Undo');
    await says('Undone. 3 jobs are 1 day earlier again.');
    await press('Rain day');
    expect((within(panel()).getAllByRole('checkbox') as HTMLInputElement[]).map((t) => t.checked)).toEqual([true, true, true]);
    expect(panel()).not.toHaveTextContent('Moved already');
  });
});

describe('a long job gets longer (AM-586 3)', () => {
  const strip = async () => {
    const box = within(panel()).getByRole('region', { name: 'The job goes until' });
    await waitFor(() => expect(box).not.toHaveTextContent('Loading…'));
    return within(box).queryAllByRole('button');
  };
  const at = async (finish: string, start = '2027-01-11') => {
    w.ss.job('Maple St', start, finish, crews[1]);
    await open();
    await bar(/^Crew 2 on 27-001 Maple St/);
    return (await strip()).map((b) => b.textContent);
  };
  const NEXT = ['Mon Jan 11', 'Tue Jan 12', 'Wed Jan 13', 'Thu Jan 14', 'Fri Jan 15', 'Mon Jan 18', 'Tue Jan 19', 'Wed Jan 20', 'Thu Jan 21', 'Fri Jan 22'];
  it.each([['today', '2027-01-11'], ['in 3 working days', '2027-01-14'], ['on the tenth', '2027-01-22']])('it ends %s: the next ten, as before', async (_, finish) => {
    expect(await at(finish)).toEqual(NEXT);
    expect(w.sent().filter((s) => /days=1\d\d|days=9/.test(s))).toEqual([]);
  });
  it('it ends on the eleventh: four before, the finish, five after', async () => {
    expect(await at('2027-01-25')).toEqual(['Tue Jan 19', 'Wed Jan 20', 'Thu Jan 21', 'Fri Jan 22', 'Mon Jan 25', 'Tue Jan 26', 'Wed Jan 27', 'Thu Jan 28', 'Fri Jan 29', 'Mon Feb 1']);
    const now = (await strip()).filter((b) => b.getAttribute('aria-pressed') === 'true');
    expect(now.map((b) => b.textContent)).toEqual(['Mon Jan 25']);
    await press('Thu Jan 28', panel());
    await says('Maple St now ends Thu Jan 28.');
  });
  it('in 200 working days, across days off that the page does not hold: they are read first, and never stand there', async () => {
    for (const d of ['2027-10-11', '2027-10-20', '2027-10-21']) w.ss.dayOff(d, 'Our day');
    expect(await at('2027-10-15')).toEqual(['Fri Oct 8', 'Tue Oct 12', 'Wed Oct 13', 'Thu Oct 14', 'Fri Oct 15', 'Mon Oct 18', 'Tue Oct 19', 'Fri Oct 22', 'Mon Oct 25', 'Tue Oct 26']);
    await press('Fri Oct 22', panel());
    await says('Maple St now ends Fri Oct 22.');
  });
  it('those days cannot be read: no strip that could be wrong; "Another day" is there', async () => {
    w.ss.job('Maple St', '2027-01-11', '2027-10-15', crews[1]);
    await open();
    const get = mock.get.getMockImplementation()!;
    mock.get.mockImplementation(async (...a: unknown[]) => ((a[1] as { params?: { from?: string } })?.params?.from ?? '').startsWith('2027-08') ? undefined : get(...a));
    await bar(/^Crew 2 on 27-001 Maple St/);
    expect(await strip()).toEqual([]);
    await act(async () => void fireEvent.change(within(panel()).getByLabelText('Another day'), { target: { value: '2027-10-22' } }));
    await press('Save', panel());
    await says('Maple St now ends Fri Oct 22.');
  });
});

describe('rain tomorrow (AM-586 4)', () => {
  let maple: Job, oak: Job;
  beforeEach(() => {
    maple = w.ss.job('Maple St', '2027-01-11', '2027-01-15', crews[1]);
    oak = w.ss.job('Oak Ave', '2027-01-18', '2027-01-22', crews[1]);
  });
  const choices = () => within(panel()).getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed')).map((b) => [b.textContent, b.getAttribute('aria-pressed')]);
  const jobs = () => within(panel()).queryAllByRole('checkbox').map((t) => t.closest('label')!.textContent);

  it('"Today" is chosen, and by itself nothing changes', async () => {
    await open();
    await press('Rain day');
    expect(choices()).toEqual([['Today Mon Jan 11', 'true'], ['Tomorrow Tue Jan 12', 'false']]);
    vi.setSystemTime(Date.now() + 8 * 3_600_000);
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    expect(choices()[0][1]).toBe('true');
    await press('Move 1 day later');
    await says('Maple St moved 1 day later, now Jan 12 to 18.');
    expect(lastBody().day).toBe('2027-01-11');
  });
  it('a day on which nobody works: it says so, and nothing can be sent', async () => {
    w.ss.today = '2027-01-15';
    Object.assign(oak, { start_date: '2027-01-19' });
    w.ss.of().bookings[1].first_day = '2027-01-19';
    await open();
    await press('Rain day');
    await press(/^Tomorrow/);
    expect(panel()).toHaveTextContent('No jobs on this day.');
    await press('Move 1 day later');
    expect(writes()).toEqual([]);
  });
  it('"Tomorrow": the jobs of that day, from that day on', async () => {
    const dock = w.ss.job('Dock 3', '2027-01-12', '2027-01-14', crews[2]);
    const pier = w.ss.job('Pier 7', '2027-01-11', '2027-01-11', crews[0]);
    await open();
    await press('Rain day');
    expect(jobs()).toEqual(['27-001 Maple St', '27-004 Pier 7']);
    await press(/^Tomorrow/);
    expect(jobs()).toEqual(['27-001 Maple St', '27-003 Dock 3']);
    await press('Move 1 day later');
    await says('2 jobs moved 1 day later.');
    expect(lastBody()).toMatchObject({ day: '2027-01-12', days: 1 });
    // Today is worked as planned: Maple St begins when it did.
    expect(days(maple, dock, pier)).toEqual(['01-11 01-18', '01-13 01-15', '01-11 01-11']);
    await asServer();
  });
  it('on a Friday it is Monday; before a day off the day after it', async () => {
    w.ss.today = '2027-01-15';
    await open();
    await press('Rain day');
    expect(choices()[1][0]).toBe('Tomorrow Mon Jan 18');
    await press(/^Tomorrow/);
    expect(jobs()).toEqual(['27-002 Oak Ave']);
    await press('Close', panel());
    w.ss.dayOff('2027-01-18', 'Our day');
    vi.setSystemTime(Date.now() + 11 * 60_000);
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    await press('Rain day');
    await waitFor(() => expect(choices()[1][0]).toBe('Tomorrow Tue Jan 19'));
  });
  it('what was moved for today is not "moved already" for tomorrow, and the other way round', async () => {
    await open();
    await press('Rain day');
    await press(/^Tomorrow/);
    await press('Move 1 day later');
    await says('Maple St moved 1 day later, now Jan 11 to 18.');
    await press('Rain day');
    expect(panel()).not.toHaveTextContent('Moved already');
    expect((within(panel()).getByRole('checkbox') as HTMLInputElement).checked).toBe(true);
    await press(/^Tomorrow/);
    expect(panel()).toHaveTextContent('Moved already');
    expect((within(panel()).getByRole('checkbox') as HTMLInputElement).checked).toBe(false);
  });
  it('at the company\'s midnight: "Tomorrow" stays the day he chose, and is "Today" then', async () => {
    await open();
    await press('Rain day');
    await press(/^Tomorrow/);
    w.ss.today = '2027-01-12';
    vi.setSystemTime(Date.now() + 11 * 60_000);
    await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
    await waitFor(() => expect(choices()).toEqual([['Today Tue Jan 12', 'true'], ['Tomorrow Wed Jan 13', 'false']]));
    await press('Move 1 day later');
    await says('Maple St moved 1 day later, now Jan 11 to 18.');
    expect(lastBody().day).toBe('2027-01-12');
  });
  it('the same when midnight passes before the press and the page is read at the press', async () => {
    await open();
    await press('Rain day');
    await press(/^Tomorrow/);
    w.ss.today = '2027-01-12';
    vi.setSystemTime(Date.now() + 11 * 60_000);
    await press('Move 1 day later');
    await says('Maple St moved 1 day later');
    expect(lastBody().day).toBe('2027-01-12');
  });
});

describe('what the server says since its repair (AM-586 5)', () => {
  const clash = (i: number, other: Job, mine: Job) => ({
    kind: 'crew_twice', crew_id: crews[i].id, machine_id: null, job_id: mine.id, first_day: '2027-01-18', last_day: '2027-01-18', booking_ids: [], other_job: { id: other.id, job_number: other.job_number, job_name: other.job_name },
  });
  it.each([
    [1, 0, null],
    [1, 12, 'And 12 more.'],
    [3, 12, 'And 13 more.'],
  ])('%i named and %i more that it does not name', async (named, more, words) => {
    const jobs = row(2);
    await open();
    await bar(/^Crew 2 on 27-001 Maple St/);
    w.answerNext('POST', '/schedule/later/', {
      status: 200,
      data: { jobs: [w.ss.jobAnswer(jobs[0])], bookings: [w.ss.of().bookings[0]], taken_out: [], collides: crews.slice(0, named).map((_, i) => clash(i, jobs[1], jobs[0])), collides_more: more, not_moved: [] },
    });
    await press('1 day later');
    await says('two jobs on Mon Jan 18.');
    if (words) expect(line()).toHaveTextContent(words);
    else expect(line()).not.toHaveTextContent('more');
  });
  it('fifty are named and the rest is counted', async () => {
    const many = Array.from({ length: 54 }, (_, i) => w.ss.machine(`Machine ${i}`));
    const [maple, oak] = row(2);
    for (const x of many) [maple, oak].forEach((j) => w.ss.book(j, x, j.start_date, j.finish_date!));
    await open('');
    await rain();
    // Crew 2 and 54 machines are 55 clashes: two are said, 53 more.
    expect(line()).toHaveTextContent('And 53 more.');
  });
});

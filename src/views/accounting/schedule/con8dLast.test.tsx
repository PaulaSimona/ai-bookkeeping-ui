// CON-8d, the last three points (AM-589 B) — the words of the press for
// several jobs, "Rain day" for the next day the company works, and "Undo" of
// the same job step by step, which the server takes since 88a65f5. The answers
// are scheduleChangesStub.ts.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { constructionOrg, renderSchedule, setWidth, wireSchedule, type ApiMock, type ScheduleWired } from '@/test/scheduleHarness';
import { ROW_WAIT, SECOND_LOOK } from './useChanges';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: ScheduleWired;
let mock: ApiMock;
let crews: ReturnType<typeof w.ss.crew>[];
type Job = ReturnType<typeof w.ss.job>;
beforeEach(() => {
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
const presses = () => within(line()!).getAllByRole('button').map((b) => b.textContent!.trim());
const offered = () => within(line()!).queryByRole('button', { name: 'Undo' }) !== null;
const writes = () => w.sent().filter((s) => !s.startsWith('GET '));
const open = async (q = '?show=4') => {
  const view = renderSchedule(`/accounting/schedule${q}`);
  await waitFor(() => expect(screen.queryByText('Loading…')).toBeNull());
  return view;
};
const plus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const weeks = (n: number, crew: (typeof crews)[number] | null) => Array.from({ length: n }, (_, i) => w.ss.job(`Lot ${i + 1}`, plus('2027-01-11', 7 * i), plus('2027-01-15', 7 * i), crew));
const later = async (name: RegExp) => {
  await bar(name);
  await press('1 day later');
  await says('moved 1 day later');
};
const readAgain = async () => {
  vi.setSystemTime(Date.now() + 11 * 60_000);
  const n = w.sent().length;
  await act(async () => void document.dispatchEvent(new Event('visibilitychange')));
  await waitFor(() => expect(w.sent().length).toBeGreaterThan(n));
};

describe('the words of the press for several jobs (AM-589 B 1)', () => {
  it('a crew: "Move Crew 2\'s next 4 jobs 1 day later too"', async () => {
    weeks(5, crews[1]);
    await open();
    await later(/^Crew 2 on 27-001/);
    expect(presses()).toEqual(['Move Lot 2 1 day later too', "Move Crew 2's next 4 jobs 1 day later too", 'Undo', 'Close']);
    await press("Move Crew 2's next 4 jobs 1 day later too");
    await says('4 jobs moved 1 day later.');
  });
  it('a machine', async () => {
    const digger = w.ss.machine('Excavator');
    weeks(4, null).forEach((j, i) => {
      w.ss.book(j, crews[i % 3], j.start_date, j.finish_date!);
      w.ss.book(j, digger, j.start_date, j.finish_date!);
    });
    await open();
    await later(/^Crew 1 on 27-001/);
    expect(presses()).toEqual(['Move Lot 2 1 day later too', "Move Excavator's next 3 jobs 1 day later too", 'Undo', 'Close']);
  });
  it('two jobs', async () => {
    weeks(3, crews[1]);
    await open();
    await later(/^Crew 2 on 27-001/);
    expect(presses()).toEqual(['Move Lot 2 1 day later too', "Move Crew 2's next 2 jobs 1 day later too", 'Undo', 'Close']);
  });
  it('several crews: none is named', async () => {
    weeks(3, crews[1]);
    weeks(4, crews[0]);
    await open();
    await press('Rain day');
    await press('Move 1 day later');
    await says('2 jobs moved 1 day later.');
    expect(presses()).toEqual(['Move these 2 jobs 1 day later too', 'Move the next 5 jobs 1 day later too', 'Undo', 'Close']);
  });
  it('over fifty: fifty at once, and the rest is offered after it', async () => {
    let day = '2027-01-11';
    const jobs: Job[] = [];
    while (jobs.length < 60) {
      if (new Date(`${day}T00:00:00Z`).getUTCDay() % 6) jobs.push(w.ss.job(`Lot ${jobs.length + 1}`, day, day, crews[1]));
      day = plus(day, 1);
    }
    await open();
    await later(/^Crew 2 on 27-001/);
    expect(presses()).toEqual(['Move Lot 2 1 day later too', "Move Crew 2's next 50 jobs 1 day later too", 'Undo', 'Close']);
    await press(/next 50 jobs/);
    await says('50 jobs moved 1 day later.');
    expect(mock.post.mock.calls.at(-1)![1].jobs).toEqual(jobs.slice(1, 51).map((j) => ({ id: j.id, seen: expect.any(String) })));
    expect(presses()).toEqual(['Move Lot 52 1 day later too', "Move Crew 2's next 9 jobs 1 day later too", 'Undo', 'Close']);
  }, 30_000);
});

describe('"Rain day" for today or the next day the company works (AM-589 B 2)', () => {
  const button = () => screen.queryByRole('button', { name: 'Rain day' });
  const choices = () => within(panel()).getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed')).map((b) => [b.textContent, b.getAttribute('aria-pressed')]);
  const jobs = () => within(panel()).queryAllByRole('checkbox').map((t) => [t.closest('label')!.textContent, (t as HTMLInputElement).checked]);
  const maple = (first = '2027-01-11', last = '2027-01-15') => w.ss.job('Maple St', first, last, crews[1]);
  const shown = async () => {
    await open();
    await waitFor(() => expect(button()).toBeInTheDocument());
    await press('Rain day');
  };

  it('no job on either day: no button, also with jobs the day after that', async () => {
    w.ss.today = '2027-01-17';
    const pier = w.ss.job('Pier 7', '2027-01-04', '2027-01-29');
    w.ss.book(pier, crews[1], '2027-01-19', '2027-01-29');
    await open();
    await screen.findAllByRole('button', { name: /^Crew 2 on 27-001/ });
    expect(button()).toBeNull();
  });
  it('a later week is shown, so nobody knows of today: no button', async () => {
    w.ss.today = '2027-01-15';
    maple('2027-01-18', '2027-01-22');
    await open('?from=2027-01-18');
    await screen.findAllByRole('button', { name: /^Crew 2 on 27-001/ });
    expect(button()).toBeNull();
  });
  it('a server of 8a has no button on a Sunday either', async () => {
    w.ss.changing = false;
    w.ss.today = '2027-01-17';
    maple('2027-01-18', '2027-01-22');
    await open();
    await screen.findAllByText(/Maple St/);
    expect(button()).toBeNull();
  });
  it('a Monday with jobs: today, and tomorrow beside it', async () => {
    maple();
    await shown();
    expect(choices()).toEqual([['Today Mon Jan 11', 'true'], ['Tomorrow Tue Jan 12', 'false']]);
    await press('Move 1 day later');
    await says('Maple St moved 1 day later, now Jan 12 to 18.');
    expect(mock.post.mock.calls.at(-1)![1].day).toBe('2027-01-11');
  });
  it('a Sunday with jobs on Monday only: it opens on tomorrow, without "Today"; the days stored are Monday\'s', async () => {
    w.ss.today = '2027-01-17';
    const job = maple('2027-01-18', '2027-01-22');
    await shown();
    expect(choices()).toEqual([['Tomorrow Mon Jan 18', 'true']]);
    expect(jobs()).toEqual([['27-001 Maple St', true]]);
    await press('Move 1 day later');
    await says('Maple St moved 1 day later, now Jan 19 to 25.');
    expect(mock.post.mock.calls.at(-1)![1]).toEqual({ jobs: [{ id: job.id, seen: expect.any(String) }], day: '2027-01-18', days: 1 });
    await press('Undo');
    await says('Undone. Maple St is Jan 18 to 22 again.');
  });
  it('before a holiday: the day\'s own name, and never "Tomorrow"', async () => {
    w.ss.today = '2027-01-14';
    w.ss.dayOff('2027-01-15', 'Our day');
    maple('2027-01-11', '2027-01-22');
    await shown();
    expect(choices()).toEqual([['Today Thu Jan 14', 'true'], ['Monday Jan 18', 'false']]);
    await press(/^Monday/);
    await press('Move 1 day later');
    await says('moved 1 day later');
    expect(mock.post.mock.calls.at(-1)![1].day).toBe('2027-01-18');
  });
  it('on the holiday itself, with jobs the day after', async () => {
    w.ss.today = '2027-01-14';
    w.ss.dayOff('2027-01-14', 'Our day');
    maple();
    await shown();
    expect(choices()).toEqual([['Tomorrow Fri Jan 15', 'true']]);
  });
  it('work on Saturday: on Friday that is tomorrow; on that Saturday it is today, and Monday has its name', async () => {
    w.ss.today = '2027-01-15';
    const job = maple('2027-01-11', '2027-01-22');
    w.ss.of().bookings[0].saturday = true;
    await shown();
    expect(choices()).toEqual([['Today Fri Jan 15', 'true'], ['Tomorrow Sat Jan 16', 'false']]);
    await press('Close', panel());
    w.ss.today = '2027-01-16';
    await readAgain();
    await press('Rain day');
    await waitFor(() => expect(choices()).toEqual([['Today Sat Jan 16', 'true'], ['Monday Jan 18', 'false']]));
    expect(job.status).toBe('open');
  });
  it('a Saturday nobody works: it opens on Monday', async () => {
    w.ss.today = '2027-01-16';
    maple('2027-01-18', '2027-01-22');
    await shown();
    expect(choices()).toEqual([['Monday Jan 18', 'true']]);
    expect(jobs()).toEqual([['27-001 Maple St', true]]);
  });
  it('open on today while someone else takes today\'s jobs away: it does not jump to the other day', async () => {
    const job = maple('2027-01-11', '2027-01-15');
    w.ss.job('Oak Ave', '2027-01-12', '2027-01-15', crews[0]);
    await shown();
    Object.assign(job, { start_date: '2027-01-13' });
    w.ss.of().bookings[0].first_day = '2027-01-13';
    await readAgain();
    await waitFor(() => expect(panel()).toHaveTextContent('No jobs on this day.'));
    expect(choices()).toEqual([['Today Mon Jan 11', 'true'], ['Tomorrow Tue Jan 12', 'false']]);
    await press('Move 1 day later');
    expect(writes()).toEqual([]);
  });
  it('open on Monday when midnight of Sunday passes: still Monday, which is "Today" then', async () => {
    w.ss.today = '2027-01-17';
    maple('2027-01-18', '2027-01-22');
    await shown();
    w.ss.today = '2027-01-18';
    await readAgain();
    await waitFor(() => expect(choices()).toEqual([['Today Mon Jan 18', 'true'], ['Tomorrow Tue Jan 19', 'false']]));
    await press('Move 1 day later');
    await says('Maple St moved 1 day later, now Jan 19 to 25.');
    expect(mock.post.mock.calls.at(-1)![1].day).toBe('2027-01-18');
  });
});

describe('"Undo" of the same job, step by step (AM-589 B 3)', () => {
  let maple: Job, oak: Job;
  beforeEach(() => {
    maple = w.ss.job('Maple St', '2027-01-11', '2027-01-15', crews[1]);
    oak = w.ss.job('Oak Ave', '2027-01-11', '2027-01-15', crews[0]);
  });
  // All that a person can see of the jobs and their bookings.
  const state = () => JSON.stringify([w.ss.of().jobs, w.ss.of().bookings.map(({ seen: _, ...b }) => b).sort((a, b) => a.id.localeCompare(b.id))]);
  const MAPLE = /^Crew 2 on 27-001 Maple St/;
  const OAK = /^Crew 1 on 27-002 Oak Ave/;
  const back = async (states: string[]) => {
    while (states.length) {
      expect(offered()).toBe(true);
      await press('Undo');
      await says('Undone.');
      await waitFor(() => expect(state()).toBe(states.at(-1)));
      expect(line()!.querySelector('[role=alert]')).toBeNull();
      states.pop();
    }
    expect(presses()).toEqual(['Close']);
  };

  it('moved five times, undone five times: each state as it was', async () => {
    const states: string[] = [];
    await open();
    for (let i = 0; i < 5; i++) {
      states.push(state());
      await later(MAPLE);
      await waitFor(() => expect(state()).not.toBe(states.at(-1)));
    }
    expect([maple.start_date, maple.finish_date]).toEqual(['2027-01-18', '2027-01-22']);
    await back(states);
    expect([maple.start_date, maple.finish_date]).toEqual(['2027-01-11', '2027-01-15']);
    expect(writes()).toHaveLength(10);
  });
  it('two jobs in turn', async () => {
    const states: string[] = [];
    await open();
    for (const name of [MAPLE, OAK, MAPLE, OAK, MAPLE]) {
      states.push(state());
      await later(name);
      await waitFor(() => expect(state()).not.toBe(states.at(-1)));
    }
    expect([maple.start_date, oak.start_date]).toEqual(['2027-01-14', '2027-01-13']);
    await back(states);
  });
  it('taken out after it was moved: the crew comes back as itself, and the move can be undone too', async () => {
    const states = [state()];
    await open();
    await later(MAPLE);
    states.push(state());
    const was = { ...w.ss.of().bookings[0] };
    await bar(MAPLE);
    await press('Take out');
    await says('Crew 2 is off Maple St.');
    await press('Undo');
    await says('Undone. Crew 2 is on Maple St again.');
    const now = w.ss.of().bookings.find((b) => b.id === was.id)!;
    expect(now.seen).toBeGreaterThan(was.seen);
    expect(state()).toBe(states.pop());
    await back(states);
  });
  it('someone else in between: once the page is read, no "Undo", and nothing is sent', async () => {
    await open();
    await later(MAPLE);
    await later(MAPLE);
    w.ss.changes.touch(maple.id);
    await readAgain();
    await waitFor(() => expect(offered()).toBe(false));
    expect(writes()).toHaveLength(2);
  });
  it('someone else in between, after one step back: no "Undo" for the step before', async () => {
    await open();
    await later(MAPLE);
    await later(MAPLE);
    await press('Undo');
    await says('Undone. Maple St is Jan 12 to 18 again.');
    expect(offered()).toBe(true);
    w.ss.changes.touch(maple.id);
    await readAgain();
    await waitFor(() => expect(offered()).toBe(false));
    expect(writes()).toHaveLength(3);
  });
  it('"Undo" left the job other than the step before did: that one is not offered', async () => {
    await open();
    await later(MAPLE);
    await later(MAPLE);
    const post = mock.post.getMockImplementation()!;
    mock.post.mockImplementationOnce(async (...a: unknown[]) => {
      w.ss.changes.touch(maple.id);
      const undo = (await mock.post.mock.results[1].value).data.undo;
      const res = await post(a[0], { ...undo });
      return res.status === 409 ? { status: 200, data: { ...res.data, taken_out: [], collides: [], collides_more: 0 } } : res;
    });
    await press('Undo');
    await says('Undone.');
    expect(offered()).toBe(false);
    expect(line()!.querySelector('[role=alert]')).toBeNull();
  });
});

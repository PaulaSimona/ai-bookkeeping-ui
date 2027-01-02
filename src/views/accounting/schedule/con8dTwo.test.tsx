// CON-8d, AM-591 A: two people at once. What the other one does comes in by a
// quiet read, or only with the server's answer, each with and without a
// refusal of his own mistake before it. In every panel: what he chose stays
// what he chose, the press is refused until he was shown what it is now, and
// the next press goes on top of that. And what would have sent him back to a
// sheet of paper: the line that says only what is true, "+" on the job's own
// days, a crew that is off without another job.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { constructionOrg, renderSchedule, setWidth, wireSchedule, type ApiMock, type ScheduleWired } from '@/test/scheduleHarness';
import { SECOND_LOOK } from './useChanges';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

const WORDS = 'Someone changed this in the meantime. Nothing was stored.';
const mock = api as unknown as ApiMock;
type Job = ReturnType<ScheduleWired['ss']['job']>;
let w: ScheduleWired;
let maple: Job, oak: Job;
let crews: ReturnType<typeof w.ss.crew>[];
let paver: ReturnType<typeof w.ss.machine>, roller: ReturnType<typeof w.ss.machine>;
beforeEach(() => {
  h.org = { activeOrgId: 'org-1', activeRole: 'owner' };
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireSchedule(mock, () => h.org.activeOrgId);
  w.cs.orgs['org-1'] = constructionOrg();
  w.ss.changing = true;
  w.ss.today = '2027-01-11';
  SECOND_LOOK.ms = 0;
  setWidth(1280);
  crews = ['Crew 1', 'Crew 2', 'Crew 3'].map((n) => w.ss.crew(n));
  [paver, roller] = ['Paver', 'Roller'].map((n) => w.ss.machine(n));
  maple = w.ss.job('Maple St', '2027-01-11', '2027-01-22', crews[1]);
  oak = w.ss.job('Oak Ave', '2027-01-25', '2027-02-05', crews[0]);
});
afterEach(() => vi.restoreAllMocks());

const click = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const press = (name: string | RegExp, box: HTMLElement = document.body) => click(within(box).getByRole('button', { name }));
const panel = () => screen.getByRole('dialog');
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
const type = (label: string, value: string) => act(async () => void fireEvent.change(within(panel()).getByLabelText(label), { target: { value } }));
const field = (label: string) => (within(panel()).getByLabelText(label) as HTMLInputElement).value;
const bar = async (name: RegExp) => click(await screen.findByRole('button', { name }));
const line = () => document.querySelector<HTMLElement>('[data-line]');
const says = (words: string) => waitFor(() => expect(line()).toHaveTextContent(words));
const presses = () => within(line()!).getAllByRole('button').map((b) => b.textContent);
const buttons = (box: HTMLElement) => within(box).getAllByRole('button').map((b) => b.textContent!);
const now = () => [...panel().querySelectorAll('[data-now]')].map((x) => x.textContent);
const writes = () => w.sent().filter((s) => !s.startsWith('GET '));
const body = () => [mock.post, mock.patch].flatMap((m) => m.mock.calls.map((c, i) => [m.mock.invocationCallOrder[i], c[1]] as const)).sort((a, b) => a[0] - b[0]).at(-1)![1];
const copyOf = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const stored = () => JSON.stringify([w.ss.of().jobs, w.ss.of().bookings]);
const booking = (job: Job) => w.ss.of().bookings.find((b) => b.job_id === job.id)!;
const open = (path = '?show=4') => renderSchedule(`/accounting/schedule${path}`);
// He comes back to the page after six minutes: it reads itself, quietly.
const readAgain = async () => {
  const n = w.ss.sent.length;
  vi.setSystemTime(Date.now() + 6 * 60_000);
  await act(async () => void window.dispatchEvent(new Event('focus')));
  await waitFor(() => expect(w.ss.sent.length).toBeGreaterThan(n));
  await act(async () => new Promise((r) => setTimeout(r, 0)));
};
// Someone else gives a job other days, its crew with it.
const other = (job: Job, start: string, finish: string) => {
  const b = booking(job);
  Object.assign(job, { start_date: start, finish_date: finish });
  Object.assign(b, { first_day: start, last_day: finish, seen: b.seen + 1 });
};
const mistake = (method: string, part: string) => w.answerNext(method, part, { status: 400, data: { code: 'bad_booking', detail: 'This booking has problems. Nothing was stored.', problems: [{ place: 'booking', field: 'last_day', code: 'x', detail: 'His own mistake.' }] } });

const MAPLE = /^Crew 2 on 27-001 Maple St/;
interface Case {
  // Up to the press that sends it.
  ready: () => Promise<void>;
  press: () => Promise<void>;
  method: string;
  part: () => string;
  other: () => void;
  // Under the title, after it was refused.
  now: string;
  // What he chose and typed, still there.
  his?: () => void;
  // What is sent in the end, beside `seen`; and what stands then.
  sent: () => Record<string, unknown>;
  then: () => unknown;
  is: unknown;
}
const save = () => press('Save', panel());
const mapleDays = () => [maple.start_date, maple.finish_date];
const later = () => other(maple, '2027-01-13', '2027-01-26');
const CASES: Record<string, Case> = {
  '1 day later': {
    ready: () => bar(MAPLE), press: () => press('1 day later'), method: 'POST', part: () => '/schedule/later/', other: later,
    now: 'Now: Wed Jan 13 to Tue Jan 26, Crew 2', sent: () => ({ day: '2027-01-11', days: 1 }), then: mapleDays, is: ['2027-01-14', '2027-01-27'],
  },
  'another finish': {
    ready: () => bar(MAPLE), press: () => press('Fri Jan 15', panel()), method: 'PATCH', part: () => `/jobs/${maple.id}/`, other: later,
    now: 'Now: Wed Jan 13 to Tue Jan 26, Crew 2', sent: () => ({ finish_date: '2027-01-15' }), then: mapleDays, is: ['2027-01-13', '2027-01-15'],
  },
  'Take out': {
    ready: () => bar(MAPLE), press: () => press('Take out'), method: 'DELETE', part: () => `/schedule/bookings/${booking(maple)?.id}/?seen=1`, other: later,
    now: 'Now: Wed Jan 13 to Tue Jan 26, Crew 2', sent: () => ({}), then: () => w.ss.of().bookings.filter((b) => b.job_id === maple.id), is: [],
  },
  '"Change days" of a crew': {
    ready: async () => (await bar(MAPLE), await press('Change days'), await type('Last day', '2027-01-20')), press: save, method: 'PATCH', part: () => `/schedule/bookings/${booking(maple).id}/`, other: later,
    now: 'Now: Wed Jan 13 to Tue Jan 26, Crew 2', his: () => expect([field('First day'), field('Last day')]).toEqual(['2027-01-13', '2027-01-20']),
    sent: () => ({ job_seen: expect.any(String), last_day: '2027-01-20' }), then: () => [booking(maple).first_day, booking(maple).last_day], is: ['2027-01-13', '2027-01-20'],
  },
  '"Change days" of a job': {
    ready: async () => (await bar(/^27-001 Maple St/), await press('Change days'), await type('Last day', '2027-01-20')), press: save, method: 'PATCH', part: () => `/jobs/${maple.id}/`, other: () => other(maple, '2027-01-12', '2027-02-12'),
    now: 'Now: Tue Jan 12 to Fri Feb 12, Crew 2', his: () => expect([field('First day'), field('Last day')]).toEqual(['2027-01-12', '2027-01-20']),
    sent: () => ({ finish_date: '2027-01-20' }), then: mapleDays, is: ['2027-01-12', '2027-01-20'],
  },
  '"To another job", the first one changed': {
    ready: async () => (await bar(MAPLE), await press('To another job'), await press(/Oak Ave/, panel()), await type('Or until', '2027-01-14')), press: save, method: 'POST', part: () => '/away/', other: later,
    now: 'Now: Maple St, Wed Jan 13 to Tue Jan 26, Crew 2',
    his: () => {
      expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Crew 2 to Oak Ave');
      // The 11th does not fit any more, the 14th does.
      expect([field('From'), field('Or until')]).toEqual(['2027-01-13', '2027-01-14']);
    },
    sent: () => ({ first_day: '2027-01-13', last_day: '2027-01-14', to_job: { id: oak.id, seen: expect.any(String) }, then_later: false }),
    then: () => w.ss.of().bookings.filter((b) => b.job_id === oak.id && b.crew_id === crews[1].id).map((b) => [b.first_day, b.last_day]), is: [['2027-01-13', '2027-01-14']],
  },
  '"To another job", the other one changed': {
    ready: async () => (await bar(MAPLE), await press('To another job'), await press(/Oak Ave/, panel()), await press('2 days', panel())), press: save, method: 'POST', part: () => '/away/', other: () => other(oak, '2027-01-27', '2027-02-09'),
    now: 'Now: Oak Ave, Wed Jan 27 to Tue Feb 9, Crew 1',
    his: () => {
      expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Crew 2 to Oak Ave');
      expect([field('From'), field('Or until')]).toEqual(['2027-01-11', '2027-01-12']);
    },
    sent: () => ({ first_day: '2027-01-11', last_day: '2027-01-12', to_job: { id: oak.id, seen: expect.any(String) }, then_later: false }),
    then: () => oak.finish_date, is: '2027-02-09',
  },
  '"No other job"': {
    ready: async () => (await bar(MAPLE), await press('To another job'), await press(/^No other job/, panel()), await type('Or until', '2027-01-14')), press: save, method: 'POST', part: () => '/away/', other: later,
    now: 'Now: Maple St, Wed Jan 13 to Tue Jan 26, Crew 2', his: () => expect([field('From'), field('Or until')]).toEqual(['2027-01-13', '2027-01-14']),
    sent: () => ({ first_day: '2027-01-13', last_day: '2027-01-14', then_later: false }),
    then: () => w.ss.of().bookings.filter((b) => b.job_id === maple.id).map((b) => [b.first_day, b.last_day]), is: [['2027-01-15', '2027-01-26']],
  },
  'Rain day': {
    ready: async () => (await screen.findByRole('button', { name: MAPLE }), await press('Rain day')), press: () => press('Move 1 day later', panel()), method: 'POST', part: () => '/schedule/later/', other: () => other(maple, '2027-01-11', '2027-01-25'),
    now: 'Now: Maple St, Mon Jan 11 to Mon Jan 25, Crew 2', his: () => expect(within(panel()).getByRole('checkbox', { name: /Maple St/ })).toBeChecked(),
    sent: () => ({ day: '2027-01-11', days: 1 }), then: mapleDays, is: ['2027-01-12', '2027-01-26'],
  },
  '"+"': {
    ready: async () => (await bar(/^Add: Crew 3, Thu Jan 14/), await press(/Maple St/, panel())), press: save, method: 'POST', part: () => '/schedule/bookings/', other: () => other(maple, '2027-01-11', '2027-01-20'),
    now: 'Now: Mon Jan 11 to Wed Jan 20, Crew 2', his: () => expect(panel()).toHaveTextContent('Crew 3 to Maple St'),
    sent: () => ({ job_id: maple.id, crew_id: crews[2].id, first_day: '2027-01-14', last_day: '2027-01-20' }), then: mapleDays, is: ['2027-01-11', '2027-01-20'],
  },
  'Add crew': {
    ready: async () => (await bar(/^27-001 Maple St/), await press('Add crew')), press: () => press(/^Crew 3/, panel()), method: 'POST', part: () => '/schedule/bookings/', other: () => other(maple, '2027-01-11', '2027-01-20'),
    now: 'Now: Mon Jan 11 to Wed Jan 20, Crew 2', sent: () => ({ job_id: maple.id, crew_id: crews[2].id, first_day: '2027-01-11', last_day: '2027-01-20' }), then: mapleDays, is: ['2027-01-11', '2027-01-20'],
  },
  'Add equipment': {
    ready: async () => (await bar(/^27-001 Maple St/), await press('Add equipment')), press: () => press(/^Paver/, panel()), method: 'POST', part: () => '/schedule/bookings/', other: () => other(maple, '2027-01-11', '2027-01-20'),
    now: 'Now: Mon Jan 11 to Wed Jan 20, Crew 2', sent: () => ({ job_id: maple.id, machine_id: paver.id, first_day: '2027-01-11', last_day: '2027-01-20' }), then: mapleDays, is: ['2027-01-11', '2027-01-20'],
  },
  Place: {
    ready: async () => (await press(/^Place/), await press(/^Paver/, panel())), press: save, method: 'POST', part: () => '/schedule/bookings/', other: () => other(maple, '2027-01-11', '2027-01-20'),
    now: 'Now: Mon Jan 11 to Wed Jan 20, Crew 2', his: () => expect(panel()).toHaveTextContent('Paver to Maple St'),
    sent: () => ({ job_id: maple.id, machine_id: paver.id, first_day: '2027-01-11', last_day: '2027-01-20' }), then: mapleDays, is: ['2027-01-11', '2027-01-20'],
  },
};
const WAYS = [
  ['a quiet read', true, false],
  ['a quiet read, after his own mistake', true, true],
  ['the server\'s answer', false, false],
  ['the server\'s answer, after his own mistake', false, true],
] as const;

describe('in every panel: refused until he was shown what it is now, then on top of that (A 1 to 3)', () => {
  for (const [name, c] of Object.entries(CASES))
    it.each(WAYS)(`${name}, by %s`, async (_, quiet, first400) => {
      maple.machines_to_place = [paver, roller].map(({ id, name: n }) => ({ id, name: n }));
      open();
      await screen.findByRole('button', { name: MAPLE });
      await c.ready();
      if (first400) {
        mistake(c.method, c.part());
        await c.press();
        await waitFor(() => expect(panel()).toHaveTextContent('His own mistake.'));
      }
      c.other();
      if (quiet) await readAgain();
      expect(now()).toEqual([]);
      const before = stored();
      const n = writes().length;
      await c.press();
      await waitFor(() => expect(panel()).toHaveTextContent(WORDS));
      expect(stored()).toBe(before);
      expect(writes()).toHaveLength(n + 1);
      expect(now()).toEqual([c.now]);
      c.his?.();
      await c.press();
      await closed();
      expect(writes()).toHaveLength(n + 2);
      if (c.method !== 'DELETE') expect(body()).toEqual({ ...c.sent(), ...(name.includes('later') || name === 'Rain day' ? { jobs: [{ id: maple.id, seen: expect.any(String) }] } : { seen: expect.anything() }) });
      expect(c.then()).toEqual(c.is);
    });

  it('a third change after he was shown the second: refused once more', async () => {
    open();
    await CASES['"Change days" of a job'].ready();
    other(maple, '2027-01-12', '2027-02-12');
    await save();
    await waitFor(() => expect(now()).toEqual(['Now: Tue Jan 12 to Fri Feb 12, Crew 2']));
    other(maple, '2027-01-12', '2027-02-19');
    await readAgain();
    await save();
    await waitFor(() => expect(now()).toEqual(['Now: Tue Jan 12 to Fri Feb 19, Crew 2']));
    expect(maple.finish_date).toBe('2027-02-19');
    await save();
    await closed();
    expect(maple.finish_date).toBe('2027-01-20');
  });
  it('an own mistake after he was shown it: the form stays on what he was shown', async () => {
    open();
    await CASES['"Change days" of a job'].ready();
    later();
    await save();
    await waitFor(() => expect(now()).toHaveLength(1));
    mistake('PATCH', `/jobs/${maple.id}/`);
    await save();
    await waitFor(() => expect(panel()).toHaveTextContent('His own mistake.'));
    await save();
    await closed();
    expect(maple.finish_date).toBe('2027-01-20');
  });
  it('moved out of the days of the page: the form stays, and its "Save" works', async () => {
    open('');
    await CASES['"Change days" of a crew'].ready();
    other(maple, '2027-06-07', '2027-06-18');
    await save();
    await waitFor(() => expect(now()).toEqual(['Now: Mon Jun 7 to Fri Jun 18, Crew 2']));
    await readAgain();
    expect(field('Last day')).toBe('2027-01-20');
    await type('Last day', '2027-06-16');
    await save();
    await closed();
    expect([booking(maple).first_day, booking(maple).last_day]).toEqual(['2027-06-07', '2027-06-16']);
  });
  it('two of the jobs of a rain day were moved by the other one: all are told, none moves twice unseen', async () => {
    const jobs = Array.from({ length: 5 }, (_, i) => w.ss.job(`Job ${i}`, '2027-01-11', '2027-01-15', w.ss.crew(`Crew ${i + 4}`)));
    open();
    await screen.findByRole('button', { name: MAPLE });
    await press('Rain day');
    for (const j of jobs) Object.assign(j, { finish_date: '2027-01-18' });
    await readAgain();
    await press('Move 1 day later', panel());
    await waitFor(() => expect(panel()).toHaveTextContent(WORDS));
    expect(now()).toEqual([...[0, 1, 2].map((i) => `Now: Job ${i}, Mon Jan 11 to Mon Jan 18, Crew ${i + 4}`), 'And 2 more.']);
    for (const i of [3, 4]) expect(within(panel()).getByText(`27-00${i + 3} Job ${i}`).parentElement).toHaveTextContent(`Now: Mon Jan 11 to Mon Jan 18, Crew ${i + 4}`);
    expect(jobs.map((j) => j.start_date)).toEqual(Array(5).fill('2027-01-11'));
  });
});

describe('what he chose is never another one (A 1)', () => {
  const place = (x: { id: string; name: string }) => {
    maple.machines_to_place = maple.machines_to_place.filter((m) => m.id !== x.id);
    w.ss.book(maple, x as never, maple.start_date, maple.finish_date!);
  };
  beforeEach(() => void (maple.machines_to_place = [paver, roller].map(({ id, name }) => ({ id, name }))));
  it.each([['by a quiet read', true], ['at the press', false]])('two machines, he picked the Paver, the other one places it, %s: the list, the sentence, never the Roller', async (_, quiet) => {
    open();
    await screen.findByRole('button', { name: MAPLE });
    await press(/^Place/);
    await press(/^Paver/, panel());
    place(paver);
    if (quiet) await readAgain();
    else {
      // An old page is read at the press.
      vi.setSystemTime(Date.now() + 11 * 60_000);
      await save();
    }
    await waitFor(() => expect(panel()).toHaveTextContent(WORDS));
    expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Place equipment');
    expect(now()).toEqual(['Now: Mon Jan 11 to Fri Jan 22, Crew 2, Paver']);
    expect(buttons(panel())).toEqual(['Close', 'Roller']);
    expect(writes()).toEqual([]);
    await press('Roller', panel());
    await save();
    await closed();
    expect(body()).toMatchObject({ machine_id: roller.id });
  });
  it('the only one from the start is shown at once; gone, it is not replaced by a new one', async () => {
    maple.machines_to_place = [{ id: paver.id, name: 'Paver' }];
    open();
    await screen.findByRole('button', { name: MAPLE });
    await press(/^Place/);
    expect(panel()).toHaveTextContent('Paver to Maple St');
    place(paver);
    maple.machines_to_place = [{ id: roller.id, name: 'Roller' }];
    await readAgain();
    await waitFor(() => expect(panel()).toHaveTextContent(WORDS));
    expect(panel()).not.toHaveTextContent('Roller to Maple St');
    expect(buttons(panel())).toContain('Roller');
  });
  it('the other one gives the job another crew: what was open for Crew 2 is not done to Crew 3', async () => {
    open();
    await bar(MAPLE);
    await press('To another job');
    await press(/Oak Ave/, panel());
    await press('2 days', panel());
    Object.assign(booking(maple), { crew_id: crews[2].id, seen: 2 });
    await readAgain();
    await waitFor(() => expect(panel()).toHaveTextContent(WORDS));
    expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Maple St');
    expect(now()).toEqual(['Now: Mon Jan 11 to Fri Jan 22, Crew 3']);
    expect(within(panel()).queryByRole('button', { name: 'Save' })).toBeNull();
    expect(writes()).toEqual([]);
  });
  it('the same while "Save" is on its way to a 409', async () => {
    open();
    await CASES['"To another job", the first one changed'].ready();
    Object.assign(booking(maple), { crew_id: crews[2].id, seen: 2 });
    await save();
    await waitFor(() => expect(now()).toEqual(['Now: Mon Jan 11 to Fri Jan 22, Crew 3']));
    expect(panel()).toHaveTextContent(WORDS);
    expect(panel()).not.toHaveTextContent('to Oak Ave');
  });
  describe('a job that was closed is named (A 12)', () => {
    const shut = (job: Job) => Object.assign(job, { status: 'closed', closed_on: '2027-01-11', start_date: '2027-01-11' });
    it.each([['by a quiet read', true], ['at the press', false]])('"To another job", %s: back to the list; the days he chose stay', async (_, quiet) => {
      w.ss.job('Pier 7', '2027-01-04', '2027-01-29');
      open();
      await bar(MAPLE);
      await press('To another job');
      await press(/Oak Ave/, panel());
      await press('2 days', panel());
      shut(oak);
      if (quiet) await readAgain();
      else await save();
      await waitFor(() => expect(panel()).toHaveTextContent('Oak Ave was closed. Choose another job.'));
      expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent('Which job?');
      expect(buttons(panel()).some((b) => b.includes('Oak Ave'))).toBe(false);
      await press(/Pier 7/, panel());
      expect(panel()).not.toHaveTextContent('was closed');
      expect(field('Or until')).toBe('2027-01-12');
      await save();
      await says('Crew 2 goes to Pier 7, Jan 11 to 12.');
    });
    it.each([['by a quiet read', true], ['at the press', false]])('"+", %s: back to the list', async (_, quiet) => {
      open();
      await bar(/^Add: Crew 3, Thu Jan 14/);
      await press(/Maple St/, panel());
      shut(maple);
      if (quiet) await readAgain();
      else await save();
      await waitFor(() => expect(panel()).toHaveTextContent('Maple St was closed. Choose another job.'));
      expect(buttons(panel()).some((b) => b.includes('Maple St'))).toBe(false);
      expect(w.ss.of().bookings).toHaveLength(2);
    });
    it.each(['1 day later', '"Change days" of a crew', '"To another job", the first one changed', '"No other job"', 'another finish'])('the job itself, %s', async (name) => {
      open();
      await CASES[name].ready();
      shut(maple);
      await CASES[name].press();
      await waitFor(() => expect(panel()).toHaveTextContent('Maple St was closed. Nothing was stored.'));
    });
  });
});

describe('the line says only what is true (A 4)', () => {
  const moved = async () => {
    // Crew 2 has Oak Ave next.
    booking(oak).crew_id = crews[1].id;
    open();
    await bar(MAPLE);
    await press('1 day later');
    await says('Crew 2 is now on two jobs on Mon Jan 25.');
    expect(presses()).toEqual(['Move Oak Ave 1 day later too', 'Undo', 'Close']);
  };
  it('"Undo" refused: only that sentence', async () => {
    await moved();
    other(maple, '2027-01-14', '2027-01-27');
    await press('Undo');
    await waitFor(() => expect(line()!.querySelector('p')).toHaveTextContent(WORDS));
    expect(line()!.querySelectorAll('p')).toHaveLength(1);
    expect(presses()).toEqual(['Close']);
  });
  it.each([['not read yet', false], ['read', true]])('"Move Oak Ave too" after someone changed Oak Ave, %s: only that sentence, and it moves nothing', async (_, quiet) => {
    await moved();
    // Another foreman: the clash is still there.
    w.ss.changes.touch(oak.id);
    if (quiet) await readAgain();
    await press('Move Oak Ave 1 day later too');
    await waitFor(() => expect(line()!.querySelector('p')).toHaveTextContent(WORDS));
    expect(presses()).toEqual(['Close']);
    expect(oak.start_date).toBe('2027-01-25');
  });
  it('the clash is cleared by someone else: its words and its press go, the change and its "Undo" stay', async () => {
    await moved();
    other(oak, '2027-01-27', '2027-02-09');
    await readAgain();
    await waitFor(() => expect(presses()).toEqual(['Undo', 'Close']));
    expect(line()).toHaveTextContent('Maple St moved 1 day later, now Jan 12 to 25.');
    expect(line()).not.toHaveTextContent('two jobs');
  });
  it('someone changed Oak Ave and the clash still stands: so does the press', async () => {
    await moved();
    other(oak, '2027-01-25', '2027-02-09');
    await readAgain();
    expect(presses()).toEqual(['Move Oak Ave 1 day later too', 'Undo', 'Close']);
    expect(line()).toHaveTextContent('two jobs');
  });
});

describe('the line stays where nothing of the schedule changed (A 5)', () => {
  beforeEach(() => void (maple.machines_to_place = [{ id: paver.id, name: 'Paver' }]));
  const step = async () => {
    open();
    await bar(MAPLE);
    await press('1 day later');
    await says('Maple St moved 1 day later');
  };
  it('"Not needed": the line and its "Undo"', async () => {
    await step();
    await press(/^Not needed/);
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Not needed/ })).toBeNull());
    expect(line()).toHaveTextContent('Maple St moved 1 day later, now Jan 12 to 25.');
    await press('Undo');
    await says('Undone. Maple St is Jan 11 to 22 again.');
  });
  it('"Not needed" that failed: said in the line, the "Undo" stays', async () => {
    await step();
    w.answerNext('POST', '/machines-not-needed/', { status: 500, data: '' });
    await press(/^Not needed/);
    await says('Could not save this.');
    expect(line()).toHaveTextContent('Maple St moved 1 day later');
    expect(presses()).toContain('Undo');
  });
  it('a job far ahead that is opened from a list', async () => {
    w.ss.job('Long Rd', '2028-03-01', null as never);
    await step();
    const needs = screen.queryByRole('button', { name: /needs a date/ });
    if (needs) await click(needs);
    await click(screen.getAllByRole('button', { name: /^Until when\?/ })[0]);
    await waitFor(() => expect(panel()).toHaveTextContent('Long Rd'));
    await click(within(panel()).getByRole('button', { name: 'Close' }));
    expect(line()).toHaveTextContent('Maple St moved 1 day later');
    expect(presses()).toContain('Undo');
  });
  it('without a change before it the words are said as before', async () => {
    open();
    await screen.findByRole('button', { name: MAPLE });
    await press(/^Not needed/);
    await says('Maple St: no more machines needed.');
  });
});

describe('the focus (A 6)', () => {
  const title = () => screen.getByRole('heading', { level: 1 });
  it('the bar is gone after "Take out": the line; the line closed: the title', async () => {
    open();
    const b = await screen.findByRole('button', { name: MAPLE });
    b.focus();
    await click(b);
    await press('Take out');
    await closed();
    await waitFor(() => expect(line()).toHaveFocus());
    const close = within(line()!).getByRole('button', { name: 'Close' });
    close.focus();
    await click(close);
    await waitFor(() => expect(title()).toHaveFocus());
  });
  it('"Undo" that goes away with its press: the line', async () => {
    open();
    await bar(MAPLE);
    await press('1 day later');
    await says('moved');
    const b = within(line()!).getByRole('button', { name: 'Undo' });
    b.focus();
    await click(b);
    await says('Undone.');
    await waitFor(() => expect(line()).toHaveFocus());
  });
  it('the bar is still there: back to it', async () => {
    open();
    const b = await screen.findByRole('button', { name: MAPLE });
    b.focus();
    await click(b);
    await click(within(panel()).getByRole('button', { name: 'Close' }));
    expect(b).toHaveFocus();
  });
});

describe('"+" and a job that begins later (A 7)', () => {
  it.each([1280, 375])('at %i px: the job\'s own days; an earlier first day says so before "Save"', async (px) => {
    setWidth(px);
    open(px < 768 ? '' : '?show=4');
    await bar(/^Add: Crew 3, Mon Jan 11/);
    await press(/Oak Ave/, panel());
    expect(panel()).toHaveTextContent('Mon Jan 25 to Fri Feb 5');
    expect(panel()).not.toHaveTextContent('will begin');
    await press('Other days');
    await type('First day', '2027-01-11');
    expect(panel()).toHaveTextContent('Oak Ave will begin Mon Jan 11.');
    await type('First day', '2027-01-26');
    expect(panel()).not.toHaveTextContent('will begin');
    await type('First day', '2027-01-25');
    await save();
    await says('Crew 3 is on Oak Ave, Jan 25 to Feb 5.');
    expect(oak.start_date).toBe('2027-01-25');
  });
  it('a job that has begun: from the day pressed', async () => {
    open();
    await bar(/^Add: Crew 3, Thu Jan 14/);
    await press(/Maple St/, panel());
    expect(panel()).toHaveTextContent('Thu Jan 14 to Fri Jan 22');
    expect(panel()).not.toHaveTextContent('will begin');
  });
});

describe('"No other job": off, or in repair (A 10)', () => {
  const WHO = { crew: ['Crew 2', MAPLE], machine: ['Paver', /^Paver on 27-001 Maple St/] } as const;
  const go = async (who: keyof typeof WHO) => {
    w.ss.book(maple, paver, maple.start_date, maple.finish_date!);
    open();
    await bar(WHO[who][1]);
    await press('To another job');
    expect(buttons(panel()).at(-1)).toBe('No other jobOff, or in repair');
    await press(/^No other job/, panel());
    expect(within(panel()).getByRole('heading', { level: 2 })).toHaveTextContent(`${WHO[who][0]} is off Maple St`);
  };
  const mine = (who: keyof typeof WHO) => w.ss.of().bookings.filter((b) => b.job_id === maple.id && (who === 'crew' ? b.crew_id : b.machine_id)).map((b) => [b.first_day, b.last_day]).sort();
  const days: [string, string, string, string][] = [
    ['one day', '2027-01-12', '2027-01-12', 'Jan 12'],
    ['two days', '2027-01-12', '2027-01-13', 'Jan 12 to 13'],
    ['the whole stay', '2027-01-11', '2027-01-22', 'Jan 11 to 22'],
  ];
  for (const who of ['crew', 'machine'] as const)
    it.each(days)(`a ${who}, %s: no other job in the request, the line, "Undo"`, async (_, first, last, words) => {
      await go(who);
      await type('From', first);
      await type('Or until', last);
      const before = mine(who);
      await save();
      await says(`${WHO[who][0]} is off Maple St, ${words}.`);
      expect(body()).toEqual({ seen: expect.any(String), first_day: first, last_day: last, then_later: false });
      expect(mine(who)).toEqual([['2027-01-11', '2027-01-11'], [last === '2027-01-12' ? '2027-01-13' : '2027-01-14', '2027-01-22']].slice(0, words.startsWith('Jan 11') ? 0 : 2));
      await press('Undo');
      await says(`Undone. ${WHO[who][0]} is on Maple St again.`);
      expect(mine(who)).toEqual(before);
      expect([maple.start_date, maple.finish_date]).toEqual(['2027-01-11', '2027-01-22']);
    });
  it('"The job waits": it ends as many days later, and the line says so', async () => {
    await go('crew');
    await press('2 days', panel());
    await click(within(panel()).getByLabelText('The job waits'));
    await save();
    await says('Crew 2 is off Maple St, Jan 11 to 12. Maple St waits, now Jan 11 to 26.');
    expect(body()).toMatchObject({ then_later: true });
    await press('Undo');
    await says('Undone.');
    expect(maple.finish_date).toBe('2027-01-22');
  });
  it.each([['stored', true], ['not stored', false]])('the answer is lost, %s', async (_, did) => {
    await go('crew');
    await press('1 day', panel());
    const real = mock.post.getMockImplementation()!;
    mock.post.mockImplementation(async (...args: unknown[]) => {
      if (did) await real(...args);
      return undefined;
    });
    await save();
    if (did) await says('No answer came. It was saved.');
    else await waitFor(() => expect(panel()).toHaveTextContent('No answer came. It was not saved.'));
  });
  it('it is the last row also when a word is searched for', async () => {
    Array.from({ length: 12 }, (_, i) => w.ss.job(`Lane ${i}`, '2027-01-11', '2027-01-15'));
    await go('crew');
    await press('Back');
    await type('Find', 'Lane 3');
    expect(buttons(panel()).slice(-2)).toEqual([expect.stringContaining('Lane 3'), 'No other jobOff, or in repair']);
  });
});

it('the room under the page is as high as the line (A 11)', async () => {
  const real = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get(this: HTMLElement) { return this.hasAttribute('data-line') ? 228 : 0; } });
  try {
    open();
    await bar(MAPLE);
    await press('1 day later');
    await says('moved');
    expect(parseFloat(document.querySelector<HTMLElement>('[data-room]')!.style.height)).toBeGreaterThanOrEqual(228 + 12);
  } finally {
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', real);
  }
});

describe('a new booking never stretches a job unseen (AM-592)', () => {
  const plus = async () => (await bar(/^Add: Crew 3, Thu Jan 21/), await press(/Maple St/, panel()));
  const shorter = () => other(maple, '2027-01-11', '2027-01-20');
  it('"+" past the finish that the other one just gave: refused, his days stay, and only his next "Save" takes the job along', async () => {
    open();
    await plus();
    await press('Other days');
    await type('Last day', '2027-01-25');
    shorter();
    await save();
    await waitFor(() => expect(panel()).toHaveTextContent(WORDS));
    expect(now()).toEqual(['Now: Mon Jan 11 to Wed Jan 20, Crew 2']);
    expect([field('First day'), field('Last day')]).toEqual(['2027-01-21', '2027-01-25']);
    expect([maple.finish_date, w.ss.of().bookings.length]).toEqual(['2027-01-20', 2]);
    await save();
    await says('Crew 3 is on Maple St, Jan 21 to 25. Maple St is now Jan 11 to 25.');
  });
  it('"Place": changed between the panel and the machine he picks: refused all the same', async () => {
    maple.machines_to_place = [paver, roller].map(({ id, name }) => ({ id, name }));
    open();
    await screen.findByRole('button', { name: MAPLE });
    await press(/^Place/);
    shorter();
    await readAgain();
    await press(/^Paver/, panel());
    await save();
    await waitFor(() => expect(now()).toEqual(['Now: Mon Jan 11 to Wed Jan 20, Crew 2']));
    expect(panel()).toHaveTextContent('Paver to Maple St');
    expect(w.ss.of().bookings).toHaveLength(2);
    await save();
    await closed();
    expect(body()).toMatchObject({ machine_id: paver.id, last_day: '2027-01-20' });
  });
  it('"+": the job was closed, as the server\'s "Someone changed this" says it: back to the list, by its name', async () => {
    open();
    await plus();
    Object.assign(maple, { status: 'closed', closed_on: '2027-01-11' });
    w.answerNext('POST', '/schedule/bookings/', { status: 409, data: { code: 'schedule_moved_on', detail: WORDS, jobs: [w.ss.jobAnswer(maple)], bookings: [booking(maple)] } });
    await save();
    await waitFor(() => expect(panel()).toHaveTextContent('Maple St was closed. Choose another job.'));
    expect(within(panel()).queryByRole('button', { name: /Maple St/ })).toBeNull();
  });
});

describe('an equal word does not say that nothing changed (AM-592 B 2, R-2)', () => {
  const word = () => w.ss.jobAnswer(maple).seen;
  beforeEach(() => void (maple.machines_to_place = [paver, roller].map(({ id, name }) => ({ id, name }))));
  it('"Not needed" and a first schedule of the other one: the page shows them after a quiet read', async () => {
    oak.planned_start = null;
    open();
    await waitFor(() => expect(document.body).toHaveTextContent('Not placed: Paver, Roller'));
    expect(document.body).toHaveTextContent('1 job without a schedule');
    const [was, oaks] = [word(), w.ss.jobAnswer(oak).seen];
    maple.machines_to_place = [];
    oak.planned_start = oak.start_date;
    expect([word(), w.ss.jobAnswer(oak).seen]).toEqual([was, oaks]);
    await readAgain();
    await waitFor(() => expect(document.body).not.toHaveTextContent('Not placed'));
    expect(document.body).not.toHaveTextContent('without a schedule');
  });
  it('"Place" on an old page, and the machine is not needed any more: nothing is sent, and it is said', async () => {
    open();
    await screen.findByRole('button', { name: MAPLE });
    await press(/^Place/);
    await press(/^Paver/, panel());
    const was = word();
    maple.machines_to_place = [];
    expect(word()).toBe(was);
    vi.setSystemTime(Date.now() + 11 * 60_000);
    await save();
    await waitFor(() => expect(panel()).toHaveTextContent(WORDS));
    expect(now()).toEqual(['Now: Mon Jan 11 to Fri Jan 22, Crew 2']);
    expect(panel()).not.toHaveTextContent('Paver to Maple St');
    expect(writes()).toEqual([]);
  });
  it('from now on by the hour: the clash goes from the line with its press, under the same words', async () => {
    booking(oak).crew_id = crews[1].id;
    Object.assign(booking(maple), { start_time: '07:00', end_time: '12:00' });
    Object.assign(booking(oak), { start_time: '13:00', end_time: '17:00' });
    open();
    await bar(MAPLE);
    await press('1 day later');
    await says('Crew 2 is now on two jobs on Mon Jan 25.');
    const was = word();
    w.ss.of().plan_by = 'hour';
    expect(word()).toBe(was);
    await readAgain();
    await waitFor(() => expect(line()).not.toHaveTextContent('two jobs'));
    expect(presses()).toEqual(['Undo', 'Close']);
  });
});

describe('an "Undo" that answered 200 is never sent again (AM-592 B 2, R-3)', () => {
  const restores = () => mock.post.mock.calls.filter((c) => String(c[0]).includes('/restore/')).map((c) => JSON.stringify(c[1]));
  const dayLater = async () => (await bar(MAPLE), await press('1 day later'), await says('Maple St moved 1 day later'));
  it('the other one makes the same change again: no "Undo" of his own comes back', async () => {
    open();
    await dayLater();
    const moved = copyOf(maple);
    await press('Undo', line()!);
    await says('Undone.');
    expect(presses()).toEqual(['Close']);
    other(maple, moved.start_date, moved.finish_date!);
    await readAgain();
    expect(within(document.body).queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(restores()).toHaveLength(1);
  });
  it('pressed twice at once, and his own same change made again: each is taken back once, by its own', async () => {
    open();
    await dayLater();
    const button = within(line()!).getByRole('button', { name: 'Undo' });
    await act(async () => (fireEvent.click(button), void fireEvent.click(button)));
    await says('Undone.');
    expect(restores()).toHaveLength(1);
    await dayLater();
    await press('Undo', line()!);
    await says('Undone.');
    expect(presses()).toEqual(['Close']);
    expect(restores()).toHaveLength(2);
    expect(mapleDays()).toEqual(['2027-01-11', '2027-01-22']);
  });
});

describe('changing a booking never stretches its job unseen (AM-593)', () => {
  let pump: ReturnType<typeof w.ss.book>;
  const shorter = () => other(maple, '2027-01-11', '2027-01-20');
  const ready = async (last = '2027-01-22') => (await bar(/^Paver on 27-001 Maple St/), await press('Change days'), await type('Last day', last));
  const patches = () => mock.patch.mock.calls.map((c) => c[1]);
  beforeEach(() => void (pump = w.ss.book(maple, paver, '2027-01-18', '2027-01-19')));
  it.each(WAYS)('the other one gave the job an earlier finish, by %s: refused, both are shown, his day stays, and only the next "Save" takes the job along', async (_, quiet, first400) => {
    open();
    await ready();
    if (first400) {
      mistake('PATCH', `/schedule/bookings/${pump.id}/`);
      await save();
      await waitFor(() => expect(panel()).toHaveTextContent('His own mistake.'));
    }
    shorter();
    if (quiet) await readAgain();
    const before = stored();
    await save();
    await waitFor(() => expect(panel()).toHaveTextContent(WORDS));
    expect(now()).toEqual(['Now: Mon Jan 18 to Tue Jan 19, Paver', 'Now: Maple St, Mon Jan 11 to Wed Jan 20, Crew 2, Paver']);
    expect([field('First day'), field('Last day')]).toEqual(['2027-01-18', '2027-01-22']);
    expect(stored()).toBe(before);
    await save();
    await says('Paver is on Maple St, Jan 18 to 22. Maple St is now Jan 11 to 22.');
    const [one, two] = patches().slice(-2);
    expect([one, two]).toEqual([1, 2].map(() => ({ seen: 1, job_seen: expect.any(String), last_day: '2027-01-22' })));
    expect(one.job_seen).not.toBe(two.job_seen);
  });
  it('changed between the panel and "Change days": the word is the one of the panel', async () => {
    open();
    await bar(/^Paver on 27-001 Maple St/);
    shorter();
    await readAgain();
    await press('Change days');
    await type('Last day', '2027-01-22');
    await save();
    await waitFor(() => expect(panel()).toHaveTextContent(WORDS));
    expect(maple.finish_date).toBe('2027-01-20');
    await save();
    await closed();
    expect(maple.finish_date).toBe('2027-01-22');
  });
  it('on an old page: nothing is sent, the job is shown', async () => {
    open();
    await ready();
    shorter();
    vi.setSystemTime(Date.now() + 11 * 60_000);
    await save();
    await waitFor(() => expect(now()).toEqual(['Now: Mon Jan 18 to Tue Jan 19, Paver', 'Now: Maple St, Mon Jan 11 to Wed Jan 20, Crew 2, Paver']));
    expect(writes()).toEqual([]);
    await save();
    await closed();
    expect(maple.finish_date).toBe('2027-01-22');
  });
  it('the booking was changed and changed back, the job\'s word is the same: the server answers the booking alone', async () => {
    open();
    await ready('2027-01-20');
    pump.seen += 2;
    await save();
    await waitFor(() => expect(now()).toEqual(['Now: Mon Jan 18 to Tue Jan 19, Paver']));
    await save();
    await closed();
    expect(pump.last_day).toBe('2027-01-20');
  });
});

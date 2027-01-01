// CON-8d, DENY first — what the page does when a change is NOT stored, or when
// nobody knows: every route of the changes with every refusal of the server's
// table, a lost answer that was stored and one that was not, two presses, an
// old page, someone else in between, an older server. The page never shows
// what the server did not say.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { CANCELLED, constructionOrg, DROPPED, renderSchedule, setWidth, wireSchedule, type ApiMock, type ScheduleWired } from '@/test/scheduleHarness';
import { SECOND_LOOK } from './useChanges';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: ScheduleWired;
let maple: ReturnType<typeof w.ss.job>;
let oak: ReturnType<typeof w.ss.job>;
let crews: ReturnType<typeof w.ss.crew>[];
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
  crews = ['Crew 1', 'Crew 2', 'Crew 3'].map((n) => w.ss.crew(n));
  maple = w.ss.job('Maple St', '2027-01-11', '2027-01-22', crews[1]);
  oak = w.ss.job('Oak Ave', '2027-01-25', '2027-02-05', crews[0]);
});
afterEach(() => vi.restoreAllMocks());

const click = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const press = async (name: string | RegExp, box: HTMLElement = document.body) => click(within(box).getByRole('button', { name }));
const panel = () => screen.getByRole('dialog');
const type = (label: string, value: string) => act(async () => void fireEvent.change(within(panel()).getByLabelText(label), { target: { value } }));
const bar = async (name: RegExp) => click(await screen.findByRole('button', { name }));
// What stands on the grids, in words.
const drawn = () => [...document.querySelectorAll<HTMLElement>('[data-bar] > .sr-only')].map((x) => x.textContent);
const writes = () => w.sent().filter((s) => !s.startsWith('GET '));
const reads = () => w.ss.sent.filter((s) => s.startsWith('GET /schedule/?'));
const line = () => document.querySelector<HTMLElement>('[data-line]');

const MAPLE = /^Crew 2 on 27-001 Maple St/;
// Every change: how it is pressed, and its address.
const ROUTES: Record<string, { method: string; part: () => string; go: () => Promise<void>; inLine?: boolean }> = {
  'later/': { method: 'POST', part: () => '/schedule/later/', go: async () => (await bar(MAPLE), await press('1 day later')) },
  'bookings/ POST': {
    method: 'POST',
    part: () => '/schedule/bookings/',
    go: async () => (await bar(/^Add: Crew 3, Tue Jan 12/), await press(/Maple St/, panel()), await press('Save', panel())),
  },
  'bookings/<id>/ PATCH': {
    method: 'PATCH',
    part: () => `/schedule/bookings/${w.ss.of().bookings[0].id}/`,
    go: async () => (await bar(MAPLE), await press('Change days'), await type('Last day', '2027-01-20'), await press('Save', panel())),
  },
  'bookings/<id>/ DELETE': { method: 'DELETE', part: () => `/schedule/bookings/${w.ss.of().bookings[0].id}/?seen=1`, go: async () => (await bar(MAPLE), await press('Take out')) },
  'bookings/<id>/away/': {
    method: 'POST',
    part: () => '/away/',
    go: async () => (await bar(MAPLE), await press('To another job'), await press(/Oak Ave/, panel()), await press('2 days', panel()), await press('Save', panel())),
  },
  'jobs/<id>/ PATCH': { method: 'PATCH', part: () => `/construction/jobs/${maple.id}/`, go: async () => (await bar(MAPLE), await press('Fri Jan 15', panel())) },
  'restore/': {
    method: 'POST',
    part: () => '/schedule/restore/',
    inLine: true,
    go: async () => {
      await bar(MAPLE);
      await press('1 day later');
      await waitFor(() => expect(line()).toHaveTextContent('Maple St moved 1 day later, now Jan 12 to 25.'));
      await press('Undo');
    },
  },
};
const names = Object.keys(ROUTES);
// Where it says why: in the panel, or in the line for "Undo".
const saidIn = (name: string) => (ROUTES[name].inLine ? line()! : panel());

const BOOKING = ['bookings/ POST', 'bookings/<id>/ PATCH', 'bookings/<id>/away/'];
const bad = (field: string, code: string, detail: string) => ({ code: 'bad_booking', detail: 'This booking has problems. Nothing was stored.', problems: [{ place: 'booking', field, code, detail }] });
// The table of con8b_report.md: [status, body, what he reads, routes].
const TABLE: [number, Record<string, unknown>, string, string[]][] = [
  [400, bad('first_day', 'required', 'This field is required.'), 'This field is required.', [...BOOKING, 'bookings/<id>/ DELETE']],
  [400, bad('job_id', 'finish', 'Give this job a finish first.'), 'Give this job a finish first.', BOOKING],
  [400, bad('job_id', 'too_long', 'Give this job a finish within two years of its start first.'), 'Give this job a finish within two years of its start first.', BOOKING],
  [400, bad('to_job', 'same_job', 'Choose another job.'), 'Choose another job.', ['bookings/<id>/away/']],
  [400, bad('crew_id', 'not_this_kind', 'This booking is for equipment.'), 'This booking is for equipment.', ['bookings/<id>/ PATCH']],
  [400, bad('last_day', 'before_first', 'The last day is before the first day.'), 'The last day is before the first day.', BOOKING],
  [400, { code: 'crew_archived', detail: 'This crew is archived. Choose an active crew.' }, 'This crew is archived. Choose an active crew.', BOOKING],
  [400, { code: 'machine_retired', detail: 'This equipment is retired. Choose another one.' }, 'This equipment is retired. Choose another one.', BOOKING],
  [400, { code: 'too_many_bookings', detail: 'At most 200 bookings on one job.' }, 'At most 200 bookings on one job.', BOOKING],
  [400, { code: 'bad_move', detail: 'Choose 1 to 50 jobs, a day, and 1 to 30 working days.' }, 'Choose 1 to 50 jobs, a day, and 1 to 30 working days.', ['later/']],
  [400, { code: 'bad_move', detail: 'Too much at once. Choose fewer jobs.' }, 'Too much at once. Choose fewer jobs.', ['later/']],
  [400, bad('crew_id', 'reported', 'Crew 1 has sent its reports for these days. Nothing was changed.'), 'Crew 1 has sent its reports for these days. Nothing was changed.', ['bookings/<id>/ PATCH']],
  [400, { code: 'outside_booking', detail: 'Choose days inside this booking, with a day it works in them.' }, 'Choose days inside this booking, with a day it works in them.', ['bookings/<id>/away/']],
  [400, { code: 'bad_undo', detail: 'This cannot be undone. Nothing was stored.' }, 'This cannot be undone. Nothing was stored.', ['restore/']],
  [400, { finish_date: ['The finish is before the start.'] }, 'The finish is before the start.', ['jobs/<id>/ PATCH']],
  [404, { detail: 'Not found.' }, 'Not found.', names],
  [409, { code: 'job_not_open', detail: 'Only an open job can be changed this way.' }, 'Only an open job can be changed this way.', names.filter((n) => n !== 'bookings/<id>/ DELETE')],
  [409, { code: 'job_undone', detail: 'This job was undone.' }, 'This job was undone.', names],
  [409, { code: 'already_on_job', detail: 'It is already on this job on these days.' }, 'It is already on this job on these days.', BOOKING],
  [403, { detail: 'Only the organization owner can use construction setup.' }, 'Only the organization owner can use construction setup.', names],
  [429, { detail: 'Request was throttled. Expected available in 30 seconds.' }, 'Request was throttled. Expected available in 30 seconds.', names],
];

describe('a refusal: nothing moves, the words are the server\'s, one request', () => {
  for (const [status, data, words, routes] of TABLE)
    it.each(routes)(`${status} ${(data.code as string) ?? ''} "${words}" at %s`, async (name) => {
      const route = ROUTES[name];
      renderSchedule('/accounting/schedule?show=4');
      await screen.findByRole('button', { name: MAPLE });
      w.answerNext(route.method, route.part(), { status, data });
      const at = drawn();
      await route.go();
      await waitFor(() => expect(saidIn(name)).toHaveTextContent(words));
      const mine = writes().filter((s) => s.startsWith(route.method) && s.endsWith(route.part().replace('/construction/jobs', '/jobs')));
      expect(mine).toHaveLength(1);
      // Said once, also for a screen reader.
      expect(within(saidIn(name).parentElement!).queryAllByRole('alert')).toHaveLength(1);
      if (route.inLine) expect(drawn().some((s) => /Maple St, Tue Jan 12 to Mon Jan 25/.test(s!))).toBe(true);
      else {
        expect(drawn()).toEqual(at);
        expect(line()).toBeNull();
      }
    });
});

describe('409 schedule_moved_on: the page as it is now, the words, and the next press is on top of it', () => {
  // Someone else put Maple St off while this page was open.
  const other = () => {
    Object.assign(maple, { start_date: '2027-01-13', finish_date: '2027-01-26' });
    Object.assign(w.ss.of().bookings[0], { first_day: '2027-01-13', last_day: '2027-01-26', seen: 2 });
    w.ss.changes.touch(maple.id);
  };
  const WORDS = 'Someone changed this in the meantime. Nothing was stored.';
  it.each(names.filter((n) => !['restore/', 'bookings/ POST'].includes(n)))('%s', async (name) => {
    renderSchedule('/accounting/schedule?show=4');
    await screen.findByRole('button', { name: MAPLE });
    other();
    const before = JSON.stringify(w.ss.of());
    if (name === 'bookings/<id>/ DELETE') {
      await bar(MAPLE);
      await press('Take out');
    } else await ROUTES[name].go();
    await waitFor(() => expect(saidIn(name)).toHaveTextContent(WORDS));
    expect(JSON.stringify(w.ss.of())).toBe(before);
    await waitFor(() => expect(drawn().some((s) => /^Crew 2 on 27-001 Maple St, Wed Jan 13 to Tue Jan 26/.test(s!))).toBe(true));
    expect(writes()).toHaveLength(1);
  });

  it('"Undo" after someone else: refused, said in the line, no second "Undo", and the page shows theirs', async () => {
    renderSchedule('/accounting/schedule?show=4');
    await bar(MAPLE);
    await press('1 day later');
    await waitFor(() => expect(line()).toHaveTextContent('now Jan 12 to 25'));
    other();
    await press('Undo');
    await waitFor(() => expect(line()).toHaveTextContent(WORDS));
    expect(within(line()!).queryByRole('button', { name: 'Undo' })).toBeNull();
    expect(maple.start_date).toBe('2027-01-13');
    await waitFor(() => expect(drawn().some((s) => /Maple St, Wed Jan 13 to Tue Jan 26/.test(s!))).toBe(true));
  });

  it('what he typed stays, and the next "Save" goes with what the server says now', async () => {
    renderSchedule('/accounting/schedule?show=4');
    await bar(MAPLE);
    await press('Change days');
    await type('Last day', '2027-01-28');
    other();
    await press('Save', panel());
    await waitFor(() => expect(panel()).toHaveTextContent(WORDS));
    expect(within(panel()).getByLabelText('Last day')).toHaveValue('2027-01-28');
    await press('Save', panel());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(w.ss.of().bookings[0].last_day).toBe('2027-01-28');
  });
});

describe('no answer came', () => {
  // The server did it, its answer is lost.
  const stored = (how: 'dropped' | '502') => {
    const mock = api as unknown as ApiMock;
    for (const m of ['post', 'patch', 'delete'] as const) {
      const real = mock[m].getMockImplementation()!;
      mock[m].mockImplementation(async (...args: unknown[]) => {
        await real(...args);
        return how === 'dropped' ? undefined : { status: 502, data: '<h1>Bad gateway</h1>' };
      });
    }
  };
  it.each(names.filter((n) => n !== 'restore/').flatMap((n) => [[n, 'dropped'], [n, '502']] as const))('%s, %s: it was saved, and the page shows it', async (name, how) => {
    renderSchedule('/accounting/schedule?show=4');
    await screen.findByRole('button', { name: MAPLE });
    const at = drawn();
    stored(how);
    await ROUTES[name].go();
    await waitFor(() => expect(line()).toHaveTextContent('No answer came. It was saved.'));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(writes()).toHaveLength(1);
    expect(drawn()).not.toEqual(at);
    expect(within(line()!).queryByRole('button', { name: 'Undo' })).toBeNull();
  });
  it('"Undo", stored: said, and the page shows it', async () => {
    renderSchedule('/accounting/schedule?show=4');
    await bar(MAPLE);
    await press('1 day later');
    await waitFor(() => expect(line()).toHaveTextContent('now Jan 12 to 25'));
    stored('dropped');
    await press('Undo');
    await waitFor(() => expect(line()).toHaveTextContent('No answer came. It was saved.'));
    expect(drawn().some((s) => /Maple St, Mon Jan 11 to Fri Jan 22/.test(s!))).toBe(true);
  });

  it.each(names)('%s: it was not saved, nothing moves, and the press works again', async (name) => {
    renderSchedule('/accounting/schedule?show=4');
    await screen.findByRole('button', { name: MAPLE });
    w.answerNext(ROUTES[name].method, ROUTES[name].part(), DROPPED);
    await ROUTES[name].go();
    await waitFor(() => expect(saidIn(name)).toHaveTextContent('No answer came. It was not saved.'));
    const n = writes().length;
    if (ROUTES[name].inLine) await press('Undo');
    else if (['bookings/ POST', 'bookings/<id>/ PATCH', 'bookings/<id>/away/'].includes(name)) await press('Save', panel());
    else if (name === 'later/') await press('1 day later');
    else if (name === 'jobs/<id>/ PATCH') await press('Fri Jan 15', panel());
    else await press('Take out');
    await waitFor(() => expect(writes()).toHaveLength(n + 1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('one that is still under way at the first look is found at the second', async () => {
    renderSchedule('/accounting/schedule?show=4');
    await bar(MAPLE);
    w.answerNext('POST', '/schedule/later/', DROPPED);
    SECOND_LOOK.ms = 30;
    const mock = api as unknown as ApiMock;
    const seen = w.ss.changes.word(maple.id);
    setTimeout(() => void mock.post.getMockImplementation()!('/api/accounting/construction/schedule/later/', { jobs: [{ id: maple.id, seen }], day: '2027-01-11', days: 1 }), 10);
    await press('1 day later');
    await waitFor(() => expect(line()).toHaveTextContent('No answer came. It was saved.'));
  });

  it('nor can the page be read: it says so, and never that it was or was not saved', async () => {
    renderSchedule('/accounting/schedule?show=4');
    await bar(MAPLE);
    const mock = api as unknown as ApiMock;
    mock.get.mockImplementation(async () => undefined);
    mock.post.mockImplementation(async () => undefined);
    await press('1 day later');
    await waitFor(() => expect(within(panel()).getAllByRole('alert').length).toBeGreaterThan(0));
    expect(panel()).toHaveTextContent('No answer came');
    expect(panel()).not.toHaveTextContent(/It was (not )?saved/);
  });

  it('a request cut because he switched the business says nothing', async () => {
    renderSchedule('/accounting/schedule?show=4');
    await bar(MAPLE);
    w.answerNext('POST', '/schedule/later/', CANCELLED);
    await press('1 day later');
    expect(line()).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('two presses, an old page', () => {
  it.each(names)('%s: a second press while the answer is on its way sends nothing', async (name) => {
    renderSchedule('/accounting/schedule?show=4');
    await screen.findByRole('button', { name: MAPLE });
    const release = w.holdNext(ROUTES[name].method, ROUTES[name].part());
    await ROUTES[name].go();
    const n = writes().length;
    const box = ROUTES[name].inLine ? line()! : panel();
    for (const b of within(box).getAllByRole('button')) if (b.textContent !== 'Close') await click(b);
    expect(writes()).toHaveLength(n);
    if (!ROUTES[name].inLine) await click(within(box).getByRole('button', { name: 'Close' }));
    if (!ROUTES[name].inLine) expect(screen.getByRole('dialog')).toBeInTheDocument();
    await release();
    await waitFor(() => expect(line()).toBeInTheDocument());
    expect(writes()).toHaveLength(n);
  });

  it('two presses in one moment are one request', async () => {
    renderSchedule('/accounting/schedule?show=4');
    await bar(MAPLE);
    const b = screen.getByRole('button', { name: '1 day later' });
    await act(async () => {
      b.click();
      b.click();
    });
    await waitFor(() => expect(line()).toHaveTextContent('Maple St moved 1 day later'));
    expect(writes()).toHaveLength(1);
    expect(maple.finish_date).toBe('2027-01-25');
  });

  const sleep = async () => {
    vi.setSystemTime(Date.now() + 11 * 60_000);
  };
  it('an old page is read first; nothing else has changed: then it is sent, once', async () => {
    renderSchedule('/accounting/schedule?show=4');
    await bar(MAPLE);
    const n = reads().length;
    await sleep();
    await press('1 day later');
    await waitFor(() => expect(line()).toHaveTextContent('now Jan 12 to 25'));
    const order = w.ss.sent.filter((s) => s.startsWith('GET /schedule/?') || s.startsWith('POST'));
    expect(order.indexOf('POST /schedule/later/')).toBeGreaterThan(n);
    expect(writes()).toHaveLength(1);
  });
  it.each(names.filter((n) => n !== 'restore/'))('an old page, and someone changed this job: %s sends nothing and says so', async (name) => {
    renderSchedule('/accounting/schedule?show=4');
    await screen.findByRole('button', { name: MAPLE });
    const real = w.ss.changes;
    // The change of someone else, and the time, come before the last press.
    const mock = api as unknown as ApiMock;
    const get = mock.get.getMockImplementation()!;
    let late = false;
    mock.get.mockImplementation(async (...args: unknown[]) => {
      if (late) {
        late = false;
        Object.assign(maple, { start_date: '2027-01-13' });
        Object.assign(w.ss.of().bookings[0], { first_day: '2027-01-13', seen: 2 });
        real.touch(maple.id);
      }
      return get(...args);
    });
    const go = ROUTES[name].go;
    late = true;
    await sleep();
    await go();
    await waitFor(() => expect(panel()).toHaveTextContent('Someone changed this in the meantime. Nothing was stored.'));
    expect(writes()).toEqual([]);
    expect(drawn().some((s) => /Maple St, Wed Jan 13/.test(s!))).toBe(true);
  });
  it('an old page that cannot be read: nothing is sent', async () => {
    renderSchedule('/accounting/schedule?show=4');
    await bar(MAPLE);
    await sleep();
    (api as unknown as ApiMock).get.mockImplementation(async () => undefined);
    await press('1 day later');
    await waitFor(() => expect(panel()).toHaveTextContent('Nothing was sent.'));
    expect(writes()).toEqual([]);
  });
});

describe('an older server (no `seen`): the page reads, and nothing changes anything', () => {
  beforeEach(() => void (w.ss.changing = false));
  it.each([1280, 375])('at %i px: no "+", no "Rain day", no "Place"; a bar opens its job; no other request', async (px) => {
    setWidth(px);
    maple.machines_to_place = [{ id: w.ss.machine('Paver').id, name: 'Paver' }];
    renderSchedule(`/accounting/schedule${px < 768 ? '?card=jobs' : ''}`);
    await waitFor(() => expect(document.querySelector('[data-bar]')).not.toBeNull());
    expect(document.querySelector('[data-add]')).toBeNull();
    for (const name of ['Rain day', /^Place/, '1 day later']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.getByRole('button', { name: /^Not needed/ })).toBeInTheDocument();
    expect(w.sent().some((s) => s.startsWith('GET /construction/crews/'))).toBe(false);
    await click(document.querySelector<HTMLElement>('[data-bar]')!);
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(`/accounting/projects/${maple.project_id}`));
    expect(writes()).toEqual([]);
  });
});

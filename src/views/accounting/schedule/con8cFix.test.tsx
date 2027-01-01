// CON-8c, the repairs after the review (AM-577 A): red only on the days that
// are wrong, heads one can read in "All", a page that is never old, and the
// week it opens on. The answers are scheduleStub.ts (CON-8a's rules).
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { DROPPED, constructionOrg, renderSchedule, setWidth, wireSchedule, type ApiMock, type ScheduleWired } from '@/test/scheduleHarness';
import { plusDays } from './days';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: ScheduleWired;
beforeEach(() => {
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireSchedule(mock, () => h.org.activeOrgId);
  w.cs.orgs['org-1'] = constructionOrg();
  setWidth(1280);
});
afterEach(() => {
  vi.restoreAllMocks();
  see('visible');
});

const card = (name: 'Crews' | 'Equipment' | 'Jobs') => screen.findByRole('region', { name });
const where = () => screen.getByTestId('where').textContent;
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const reads = () => w.sent().filter((s) => s.startsWith('GET /construction/schedule/')).map((s) => s.replace('/construction', ''));
const row = (box: HTMLElement, name: string | RegExp) => within(box).getByRole('rowheader', { name }).closest('tbody') as HTMLElement;
const bars = (box: HTMLElement) => within(box).queryAllByRole('button').filter((b) => b.dataset.bar);
// Each bar: the day (or week) it begins on, how many columns, its colour.
const drawn = (box: HTMLElement) => {
  const heads = [...box.closest('table')!.querySelectorAll<HTMLElement>('thead tr:last-child th')].filter((x) => !x.querySelector('.sr-only') || /\d/.test(x.textContent!)).map((x) => x.textContent!.replace('Today', '').trim());
  return bars(box).map((b) => {
    const td = b.closest('td')!;
    let at = 0;
    for (let x = td.previousElementSibling; x; x = x.previousElementSibling) if (x.tagName === 'TD') at += (x as HTMLTableCellElement).colSpan;
    return `${heads[at]} +${td.colSpan} ${b.dataset.tone}`;
  });
};
const print = () => act(() => void window.dispatchEvent(new Event('beforeprint')));
const sheets = () => [...document.querySelectorAll<HTMLElement>('[data-sheet]')];

// ── The window that is looked at again ──
const see = (state: 'visible' | 'hidden') => Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
const leave = () => {
  see('hidden');
  act(() => void document.dispatchEvent(new Event('visibilitychange')));
};
// A browser says it twice: the tab is seen, and the window has the focus.
const comeBack = async () => {
  see('visible');
  await act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
  });
};
// The browser's own day and hour (local, so the test holds in every zone).
const clock = (day: number, hour: number, minute = 0) => new Date(2027, 0, day, hour, minute);
const at = (time: Date) => void vi.setSystemTime(time);
const start = (time: Date) => void vi.useFakeTimers({ now: time, toFake: ['Date'] });

describe('A 1: red only on the days on which two of the bookings work', () => {
  // On two jobs on Friday and on Monday; the server names one stretch.
  const seed = (who: 'crew' | 'machine', saturdays: [boolean, boolean]) => {
    w.ss.today = '2027-01-04';
    const one = who === 'crew' ? w.ss.crew('Unit 1') : w.ss.machine('Unit 1');
    const maple = w.ss.job('Maple St', '2027-01-04', '2027-01-13');
    const pine = w.ss.job('Pine Rd', '2027-01-08', '2027-01-12');
    w.ss.book(maple, one, '2027-01-04', '2027-01-13', { saturday: saturdays[0] });
    w.ss.book(pine, one, '2027-01-08', '2027-01-12', { saturday: saturdays[1] });
  };
  for (const [who, name] of [['crew', 'Crews'], ['machine', 'Equipment']] as const) {
    it(`a ${who}: Saturday on one of the jobs is not red; Friday is`, async () => {
      seed(who, [true, false]);
      renderSchedule();
      const box = row(await card(name), /^Unit 1/);
      expect(drawn(box)).toEqual(['Mon 4 +4 plain', 'Fri 8 +1 red', 'Sat 9 +1 plain', 'Fri 8 +1 red']);
      expect(bars(box)[2]).not.toHaveTextContent('2 jobs');
      await press('The next week');
      await screen.findByText('Week of Jan 11');
      expect(drawn(row(await card(name), /^Unit 1/))).toEqual(['Mon 11 +2 red', 'Wed 13 +1 plain', 'Mon 11 +2 red']);
    });
    it(`a ${who}: Saturday on both is red, on none has no column`, async () => {
      seed(who, [true, true]);
      const view = renderSchedule();
      expect(drawn(row(await card(name), /^Unit 1/))).toEqual(['Mon 4 +4 plain', 'Fri 8 +2 red', 'Fri 8 +2 red']);
      view.unmount();
      w.ss.of().bookings.forEach((b) => (b.saturday = false));
      renderSchedule();
      const box = await card(name);
      expect(drawn(row(box, /^Unit 1/))).toEqual(['Mon 4 +4 plain', 'Fri 8 +1 red', 'Fri 8 +1 red']);
      expect(within(box).queryByRole('columnheader', { name: /^Sat/ })).toBeNull();
    });
  }
  it('a machine in repair over a weekend: red on each day it is booked and worked, and only there', async () => {
    seed('crew', [true, false]);
    const digger = w.ss.machine('Excavator', 'in_repair');
    const b = w.ss.book(w.ss.of().jobs[0], digger, '2027-01-08', '2027-01-11');
    const view = renderSchedule('/accounting/schedule?show=4');
    const box = row(await card('Equipment'), /^Excavator/);
    expect(bars(box).map((x) => [x.dataset.tone, x.closest('td')!.colSpan])).toEqual([['red', 1], ['red', 1]]);
    view.unmount();
    b.saturday = true;
    renderSchedule('/accounting/schedule?show=4');
    expect(bars(row(await card('Equipment'), /^Excavator/)).map((x) => [x.dataset.tone, x.closest('td')!.colSpan])).toEqual([['red', 3]]);
  });
  it('a machine in repair that nobody has booked this week is grey, also between two weeks that have', async () => {
    const digger = w.ss.machine('Excavator', 'in_repair');
    const maple = w.ss.job('Maple St', '2027-01-04', '2027-01-29');
    w.ss.book(maple, digger, '2027-01-06', '2027-01-06');
    w.ss.book(maple, digger, '2027-01-20', '2027-01-20');
    renderSchedule('/accounting/schedule?from=2027-01-11');
    const box = await card('Equipment');
    await userEvent.click(within(box).getByRole('button', { name: 'Show all 1' }));
    expect(within(row(box, /^Excavator/)).getByText('In repair now').className).not.toMatch(/red/);
  });
});

describe('A 2: "All" over 18 weeks has the month once and the day number below', () => {
  const heads = (table: Element) => [...table.querySelectorAll('thead tr')].map((tr) => [...tr.querySelectorAll<HTMLElement>('th[scope="col"], th[scope="colgroup"]')].filter((x) => !/^(Crew|Job|Machine)$/.test(x.textContent!)));
  const seed = (weeks: number) => w.ss.job('Maple St', '2027-01-04', plusDays('2027-01-04', weeks * 7 - 3), w.ss.crew('Crew 1'));
  it('18 weeks: one line, the month at every day', async () => {
    seed(18);
    renderSchedule('/accounting/schedule?show=all');
    const lines = heads(within(await card('Crews')).getByRole('table'));
    expect(lines).toHaveLength(1);
    expect(lines[0].map((x) => x.textContent)).toHaveLength(18);
    expect(lines[0].slice(0, 2).map((x) => x.textContent)).toEqual(['Jan 4Today', 'Jan 11']);
  });
  for (const weeks of [19, 26])
    it(`${weeks} weeks: on the screen and on paper`, async () => {
      seed(weeks);
      renderSchedule('/accounting/schedule?show=all');
      const screenTable = within(await card('Crews')).getByRole('table');
      print();
      const months = weeks === 19 ? ['Jan 4', 'Feb 4', 'Mar 5', 'Apr 4', 'May 2'] : ['Jan 4', 'Feb 4', 'Mar 5', 'Apr 4', 'May 5', 'Jun 4'];
      for (const table of [screenTable, sheets()[0].querySelector('table')!]) {
        const lines = heads(table).filter((l) => l.length);
        expect(lines).toHaveLength(2);
        expect(lines[0].map((x) => `${x.textContent} ${(x as HTMLTableCellElement).colSpan}`)).toEqual(months);
        const numbers = lines[1].map((x) => x.textContent!.replace('Today', '').trim());
        expect(numbers).toHaveLength(weeks);
        expect(numbers.slice(0, 6)).toEqual(['4', '11', '18', '25', '1', '8']);
      }
      // The stronger line stands where a month begins.
      expect(heads(screenTable).at(-1)!.map((x) => x.className.includes('border-l-2')).slice(0, 5)).toEqual([true, false, false, false, true]);
    });
});

describe('A 3: a page that is never old', () => {
  it('looked at again after 4 minutes: no read; after 6: one, though the browser says it twice; what is new is drawn', async () => {
    start(clock(6, 10));
    const one = w.ss.crew('Crew 1');
    renderSchedule();
    await card('Crews');
    w.ss.job('Maple St', '2027-01-04', '2027-01-08', one);
    leave();
    at(clock(6, 10, 4));
    await comeBack();
    expect(reads()).toHaveLength(1);
    leave();
    at(clock(6, 10, 6));
    expect(reads()).toHaveLength(1);
    await comeBack();
    expect(reads()).toEqual(['GET /schedule/?from=2027-01-04&days=35', 'GET /schedule/?from=2027-01-04&days=35']);
    await waitFor(() => expect(bars(document.body)).toHaveLength(2));
  });

  it('left open over midnight: read again after 4 minutes too, and "Today" goes on', async () => {
    start(clock(6, 23, 58));
    w.ss.crew('Crew 1');
    renderSchedule();
    expect(within(await card('Crews')).getByRole('columnheader', { current: 'date' })).toHaveTextContent('Wed 6');
    leave();
    at(clock(7, 0, 2));
    w.ss.today = '2027-01-07';
    await comeBack();
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Crews' })).getByRole('columnheader', { current: 'date' })).toHaveTextContent('Thu 7'));
    expect(reads()).toHaveLength(2);
  });

  it('nobody leaves the page and the day turns: read once then; a tab that nobody sees is not read', async () => {
    start(clock(6, 23, 58));
    const timers = vi.spyOn(window, 'setTimeout');
    w.ss.crew('Crew 1');
    renderSchedule();
    await card('Crews');
    // One timer, to a moment after midnight; nothing that comes back.
    const long = timers.mock.calls.filter(([, ms]) => (ms ?? 0) >= 60_000 && (ms ?? 0) < 86_400_000);
    expect(long).toHaveLength(1);
    expect(long[0][1]).toBeGreaterThan(2 * 60_000);
    expect(long[0][1]).toBeLessThanOrEqual(5 * 60_000);
    at(clock(7, 0, 3));
    w.ss.today = '2027-01-07';
    see('hidden');
    await act(async () => (long[0][0] as () => void)());
    expect(reads()).toHaveLength(1);
    see('visible');
    await act(async () => (long[0][0] as () => void)());
    expect(reads()).toHaveLength(2);
  });

  for (const show of ['1', '4', 'all'] as const)
    it(`left open over a week (${show}): it goes to the new week in one step, nothing closes, nothing loads in between`, async () => {
      start(clock(6, 10));
      const [one, two] = [w.ss.crew('Crew 1'), w.ss.crew('Crew 2')];
      w.ss.machine('Roller');
      w.ss.job('Maple St', '2027-01-04', '2027-02-26', one);
      w.ss.job('Oak Rd', '2027-01-04', '2027-02-26', two);
      w.ss.job('Pine Rd', '2027-01-21', '2027-01-22', one);
      renderSchedule(`/accounting/schedule${show === '1' ? '' : `?show=${show}`}`);
      await card('Crews');
      await press('1 conflict');
      await press('Show all 1');
      leave();
      at(clock(20, 7));
      w.ss.today = '2027-01-20';
      const release = w.holdNext('GET', 'schedule/');
      await comeBack();
      // The old days stand until the new ones are there.
      expect(screen.queryByText('Loading…')).toBeNull();
      const title = show === '1' ? 'Week of Jan 4' : show === '4' ? 'Jan 4 to 29' : 'Jan 4 to Feb 26';
      expect(screen.getAllByText(title)[0]).toHaveAttribute('aria-live', 'polite');
      expect(screen.getAllByRole('columnheader', { current: 'date' })[0]).toHaveTextContent(show === 'all' ? 'Jan 4' : show === '4' ? 'Wed 6' : 'Wed 6Today');
      await release();
      const heading = await screen.findByText(show === '1' ? 'Week of Jan 18' : show === '4' ? 'Jan 18 to Feb 12' : 'Jan 18 to Feb 26');
      expect(heading).toBeInTheDocument();
      expect(screen.queryByText('Loading…')).toBeNull();
      expect(screen.getByRole('button', { name: 'Crew 1 on two jobs, Thu Jan 21 to Fri Jan 22' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Show only the booked ones' })).toBeInTheDocument();
      expect(reads().slice(1).map((s) => s.split('?')[1].split('&')[0])).toEqual(['from=2027-01-04', 'from=2027-01-18']);
      expect(where()).toBe(`/accounting/schedule${show === '1' ? '' : `?show=${show}`}`);
    });

  it('the week he chose himself stays his', async () => {
    start(clock(6, 10));
    w.ss.crew('Crew 1');
    renderSchedule('/accounting/schedule?from=2027-01-11');
    await card('Crews');
    at(clock(20, 7));
    w.ss.today = '2027-01-20';
    await comeBack();
    await waitFor(() => expect(reads()).toHaveLength(2));
    expect(screen.getByText('Week of Jan 11')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'This week' })).toBeInTheDocument();
  });

  for (const [name, answer] of [['500', { status: 500, data: {} }], ['no answer', DROPPED]] as const)
    it(`the second read fails (${name}): what he sees stays, a small line says so, and the next good one takes it away`, async () => {
      start(clock(6, 10));
      const one = w.ss.crew('Crew 1');
      w.ss.job('Maple St', '2027-01-04', '2027-01-08', one);
      w.ss.job('Pine Rd', '2027-01-07', '2027-01-07', one);
      renderSchedule();
      await card('Crews');
      await press('1 conflict');
      at(clock(6, 11));
      w.answerNext('GET', 'schedule/', answer as never);
      await comeBack();
      expect(await screen.findByText('Could not read this page again. It may be old.')).toHaveAttribute('role', 'status');
      expect(screen.queryByText('Could not load this page.')).toBeNull();
      expect(screen.queryByRole('alert')).toBeNull();
      expect(bars(await card('Crews'))).toHaveLength(4);
      expect(screen.getByRole('button', { name: 'Crew 1 on two jobs, Thu Jan 7' })).toBeInTheDocument();
      await comeBack();
      await waitFor(() => expect(screen.queryByText('Could not read this page again. It may be old.')).toBeNull());
      expect(reads()).toHaveLength(3);
      expect(bars(await card('Crews'))).toHaveLength(4);
    });

  it('one read at a time', async () => {
    start(clock(6, 10));
    w.ss.crew('Crew 1');
    renderSchedule();
    await card('Crews');
    at(clock(6, 11));
    const release = w.holdNext('GET', 'schedule/');
    await comeBack();
    at(clock(6, 12));
    await comeBack();
    expect(reads()).toHaveLength(2);
    await release();
    at(clock(6, 13));
    await comeBack();
    expect(reads()).toHaveLength(3);
  });

  it('no read while an answer of his is on its way; it comes after it', async () => {
    start(clock(6, 10));
    w.ss.job('Maple St', '2027-01-04', '2027-01-08', w.ss.crew('Crew 1'), { machines_to_place: [{ id: 'm1', name: 'Roller' }] });
    renderSchedule();
    await card('Jobs');
    const release = w.holdNext('POST', 'machines-not-needed/');
    at(clock(6, 11));
    fireEvent.click(screen.getByRole('button', { name: 'Not needed 27-001 Maple St' }));
    await comeBack();
    expect(reads()).toHaveLength(1);
    await release();
    await waitFor(() => expect(reads()).toHaveLength(2));
    expect(screen.queryByText(/^Not placed/)).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('no more machines needed');
  });

  it('he presses while the second read is on its way: its older answer does not undo his press', async () => {
    start(clock(6, 10));
    w.ss.job('Maple St', '2027-01-04', '2027-01-08', w.ss.crew('Crew 1'), { machines_to_place: [{ id: 'm1', name: 'Roller' }] });
    renderSchedule();
    await card('Jobs');
    at(clock(6, 11));
    // Asked for before the press, answered after it.
    const release = w.holdNext('GET', 'schedule/');
    await comeBack();
    await press('Not needed 27-001 Maple St');
    await waitFor(() => expect(screen.queryByText(/^Not placed/)).toBeNull());
    const seen: string[] = [];
    const watch = new MutationObserver(() => seen.push(document.body.textContent!));
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    await release();
    await waitFor(() => expect(reads()).toHaveLength(3));
    await act(async () => undefined);
    watch.disconnect();
    expect(seen.filter((x) => x.includes('Not placed'))).toEqual([]);
  });

  it('a week he asked for that could not be read is not read again behind his back', async () => {
    start(clock(6, 10));
    w.ss.crew('Crew 1');
    w.answerNext('GET', 'schedule/', { status: 500, data: {} });
    renderSchedule();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load this page.');
    at(clock(6, 11));
    await comeBack();
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load this page.');
    expect(reads()).toHaveLength(1);
  });
});

describe('A 4 and A 5: the small ones', () => {
  it('R-5: the words that are not seen stay inside the table\'s own box', async () => {
    w.ss.dayOff('2027-01-08', 'Family Day');
    w.ss.crew('Crew 1');
    renderSchedule('/accounting/schedule?show=4');
    const table = within(await card('Crews')).getByRole('table');
    expect(table.parentElement!.className).toMatch(/(^| )relative( |$)/);
    expect(table.parentElement!.className).toMatch(/max-xl:overflow-x-auto/);
  });

  it('R-7: a job on the schedule whose finish was taken away is counted, and stands in the list', async () => {
    w.ss.job('Pine Rd', '2027-01-04', null, null, { planned_start: '2027-01-04', planned_finish: '2027-01-08' });
    const view = renderSchedule();
    await userEvent.click(await screen.findByRole('button', { name: '1 job needs a date' }));
    expect(within(screen.getByRole('region', { name: '1 job needs a date' })).getByRole('button', { name: 'Until when? 27-001 Pine Rd' })).toBeInTheDocument();
    view.unmount();
    // With one that has no schedule yet: two, each once.
    w.ss.job('Oak Rd', '2027-01-04', null);
    renderSchedule();
    await userEvent.click(await screen.findByRole('button', { name: '2 jobs need a date' }));
    expect(within(screen.getByRole('region', { name: '2 jobs need a date' })).getAllByRole('button').map((b) => b.closest('li')!.textContent)).toEqual([expect.stringContaining('Oak Rd'), expect.stringContaining('Pine Rd')]);
  });
  it('R-7: a closed job without a finish needs no date', async () => {
    w.ss.job('Pine Rd', '2027-01-04', null, null, { planned_start: '2027-01-04', planned_finish: '2027-01-08', status: 'closed', closed_on: '2027-01-05' });
    renderSchedule();
    await card('Jobs');
    expect(screen.queryByRole('button', { name: /needs? a date/ })).toBeNull();
  });

  it('R-8: on paper the title stands in the head of the table, which every sheet repeats', async () => {
    w.ss.job('Maple St', '2027-01-04', '2027-01-08', w.ss.crew('Crew 1'));
    renderSchedule('/accounting/schedule?show=4');
    await card('Crews');
    print();
    expect(sheets().map((s) => s.querySelector('table > thead h1')?.textContent)).toEqual(['Crews: Week of Jan 4', 'Crews: Week of Jan 11', 'Crews: Week of Jan 18', 'Crews: Week of Jan 25']);
    expect(sheets().every((s) => s.querySelectorAll('h1').length === 1)).toBe(true);
    const cell = sheets()[0].querySelector('thead h1')!.closest('td')!;
    expect(cell.colSpan).toBe(6);
  });

  // R-16 moved the sentence out of the box that scrolls: no longer a set of
  // classes, so the two ways to it are held against each other as they show.
  it('R-10: the whole sentence shows under the focus of the keyboard too', async () => {
    w.ss.job('Maple St', '2027-01-04', '2027-01-08', w.ss.crew('Crew 1'));
    renderSchedule();
    const bar = bars(await card('Crews'))[0];
    const beside = () => document.querySelector<HTMLElement>('[data-tip]');
    expect(beside()).toBeNull();
    fireEvent.pointerEnter(bar, { pointerType: 'mouse' });
    const [words, cls] = [beside()!.textContent, beside()!.className];
    expect(words).toMatch(/^Crew 1 on 27-001 Maple St, Mon Jan 4 to Fri Jan 8/);
    fireEvent.pointerLeave(bar);
    expect(beside()).toBeNull();
    // The keyboard: the browser says :focus-visible.
    const real = bar.matches.bind(bar);
    bar.matches = (q: string) => q === ':focus-visible' || real(q);
    fireEvent.focus(bar);
    expect([beside()!.textContent, beside()!.className]).toEqual([words, cls]);
    // R-16: on the page itself, in no box that could cut it.
    expect(beside()!.parentElement).toBe(document.body);
    expect(cls.split(' ')).toEqual(expect.arrayContaining(['fixed', 'bg-gray-900', 'pointer-events-none', 'no-print']));
    fireEvent.scroll(window);
    expect(beside()).toBeNull();
    fireEvent.focus(bar);
    fireEvent.blur(bar);
    expect(beside()).toBeNull();
  });

  it('R-12: a booking whose first days nobody works has no "‹", and the phone does not list it in the week before', async () => {
    const one = w.ss.crew('Crew 1');
    const digger = w.ss.machine('Excavator', 'in_repair');
    const maple = w.ss.job('Maple St', '2027-01-10', '2027-01-15');
    w.ss.book(maple, one, '2027-01-10', '2027-01-15');
    w.ss.book(maple, digger, '2027-01-10', '2027-01-15');
    const view = renderSchedule('/accounting/schedule?from=2027-01-11');
    expect(bars(await card('Crews'))[0]).not.toHaveTextContent('‹');
    view.unmount();
    // The other end: a booking that ends on a Sunday nobody works.
    w.ss.of().bookings.forEach((b) => Object.assign(b, { first_day: '2027-01-11', last_day: '2027-01-17' }));
    const wide = renderSchedule('/accounting/schedule?from=2027-01-11');
    expect(bars(await card('Crews'))[0]).not.toHaveTextContent('›');
    wide.unmount();
    w.ss.of().bookings.forEach((b) => Object.assign(b, { first_day: '2027-01-10', last_day: '2027-01-15' }));
    setWidth(375);
    renderSchedule();
    const crews = await card('Crews');
    expect(within(crews).getByText('Nothing booked')).toBeInTheDocument();
    expect(bars(crews)).toEqual([]);
    await press('Equipment');
    const equipment = await card('Equipment');
    expect(equipment).toHaveTextContent('No machine booked in these days.');
    await press('Show all 1');
    expect(bars(equipment)).toEqual([]);
    expect(within(equipment).getByText('In repair now').className).not.toMatch(/red/);
  });
  it('R-12: "‹" and "›" stand where the crew really works before and after', async () => {
    const one = w.ss.crew('Crew 1');
    w.ss.book(w.ss.job('Maple St', '2027-01-08', '2027-01-18'), one, '2027-01-08', '2027-01-18');
    renderSchedule('/accounting/schedule?from=2027-01-11');
    const [bar] = bars(await card('Crews'));
    expect(bar).toHaveTextContent('‹');
    expect(bar.querySelector('[aria-hidden]')!.textContent).toMatch(/›$/);
  });

  it('R-14: in a bar of one narrow column only the number; the whole sentence says the rest', async () => {
    const one = w.ss.crew('Crew 1');
    for (const n of ['Maple St', 'Pine Rd']) w.ss.job(n, '2027-01-07', '2027-01-07', one);
    w.ss.job('Oak Rd', '2027-01-07', '2027-01-07', one, { status: 'closed', closed_on: '2027-01-07' });
    w.ss.job('Elm Ave', '2027-01-11', '2027-01-12', w.ss.crew('Crew 2'), { status: 'closed', closed_on: '2027-01-12' });
    const view = renderSchedule('/accounting/schedule?show=4');
    const shown = (b: HTMLElement) => b.querySelector('[aria-hidden]')!.textContent;
    let crews = await card('Crews');
    expect(bars(row(crews, /^Crew 1/)).map(shown)).toEqual(['Maple St 27-0013', 'Pine Rd 27-0023', 'Oak Rd 27-0033']);
    expect(bars(row(crews, /^Crew 1/))[2]).toHaveAccessibleName('Crew 1 on 27-003 Oak Rd, Thu Jan 7, closed. Crew 1 on three jobs, Thu Jan 7.');
    // Two columns have room for the word.
    expect(shown(bars(row(crews, /^Crew 2/))[0])).toBe('Elm Ave 27-004Closed');
    view.unmount();
    renderSchedule();
    crews = await card('Crews');
    expect(bars(row(crews, /^Crew 1/)).map((b) => b.textContent!.includes('3 jobs'))).toEqual([true, true, true]);
  });
});

describe('A 6: what the tests did not hold (R-11)', () => {
  it('two bookings that overlap in part stand on two lines, both drawn', async () => {
    const one = w.ss.crew('Crew 1');
    w.ss.job('Maple St', '2027-01-04', '2027-01-07', one);
    w.ss.job('Pine Rd', '2027-01-06', '2027-01-08', one);
    renderSchedule();
    const box = row(await card('Crews'), /^Crew 1/);
    expect(drawn(box)).toEqual(['Mon 4 +2 plain', 'Wed 6 +2 red', 'Wed 6 +2 red', 'Fri 8 +1 plain']);
    expect(box.querySelectorAll('tr')).toHaveLength(2);
  });
  it('an archived crew with work keeps its row and says so; one without work has none', async () => {
    const [old, gone] = [w.ss.crew('Crew 8', { active: false }), w.ss.crew('Crew 9', { active: false })];
    w.ss.job('Maple St', '2027-01-04', '2027-01-08', old);
    w.ss.job('Pine Rd', '2027-01-18', '2027-01-22', gone);
    renderSchedule();
    const crews = await card('Crews');
    expect(row(crews, /^Crew 8/)).toHaveTextContent('Archived');
    expect(bars(row(crews, /^Crew 8/))).toHaveLength(1);
    expect(within(crews).queryByRole('rowheader', { name: /^Crew 9/ })).toBeNull();
  });
  it('one "Not needed" puts away the machines of that job only', async () => {
    for (const n of ['Maple St', 'Pine Rd']) w.ss.job(n, '2027-01-04', '2027-01-08', w.ss.crew(`Crew ${n}`), { machines_to_place: [{ id: 'm1', name: 'Roller' }] });
    renderSchedule();
    const jobs = await card('Jobs');
    await press('Not needed 27-001 Maple St');
    await waitFor(() => expect(row(jobs, /^Maple St/)).not.toHaveTextContent('Not placed'));
    expect(row(jobs, /^Pine Rd/)).toHaveTextContent('Not placed: Roller');
  });
});

describe('A 7: the week it opens on', () => {
  const seed = (today: string, works: boolean, weekend: 'saturday' | 'sunday') => {
    w.ss.today = today;
    const one = w.ss.crew('Crew 1');
    w.ss.book(w.ss.job('Maple St', '2027-01-04', '2027-01-22'), one, '2027-01-04', '2027-01-22', { [weekend]: works });
  };
  for (const [name, day, weekend] of [['Saturday', '2027-01-09', 'saturday'], ['Sunday', '2027-01-10', 'sunday']] as const) {
    it(`${name}, no crew at work: the week that comes; "Back" shows the one that is over, and on again`, async () => {
      seed(day, false, weekend);
      renderSchedule();
      expect(await screen.findByText('Week of Jan 11')).toBeInTheDocument();
      expect(drawn(row(await card('Crews'), /^Crew 1/))).toEqual(['Mon 11 +5 plain']);
      expect(where()).toBe('/accounting/schedule');
      expect(screen.queryByRole('button', { name: 'This week' })).toBeNull();
      await press('The week before');
      expect(await screen.findByText('Week of Jan 4')).toBeInTheDocument();
      expect(where()).toBe('/accounting/schedule?from=2027-01-04');
      await card('Crews');
      await press('The next week');
      expect(await screen.findByText('Week of Jan 11')).toBeInTheDocument();
      expect(where()).toBe('/accounting/schedule');
    });
    it(`${name}, a crew at work: today's week, with its column`, async () => {
      seed(day, true, weekend);
      renderSchedule();
      expect(within(await card('Crews')).getByRole('columnheader', { current: 'date' })).toHaveTextContent(name.slice(0, 3));
      expect(screen.getByText('Week of Jan 4')).toBeInTheDocument();
    });
    it(`${name} that is a day off: nobody works, whatever the booking says; a machine alone is no crew`, async () => {
      seed(day, true, weekend);
      w.ss.dayOff(day, 'Off');
      const view = renderSchedule();
      expect(await screen.findByText('Week of Jan 11')).toBeInTheDocument();
      view.unmount();
      w.ss.of().days_off = [];
      w.ss.of().bookings = [];
      w.ss.book(w.ss.of().jobs[0], w.ss.machine('Pump'), '2027-01-04', '2027-01-22', { saturday: true, sunday: true });
      renderSchedule();
      expect(await screen.findByText('Week of Jan 11')).toBeInTheDocument();
    });
    it(`${name}, and Monday is a day off: still the week that comes`, async () => {
      seed(day, false, weekend);
      w.ss.dayOff('2027-01-11', 'Family Day');
      renderSchedule();
      expect(await screen.findByText('Week of Jan 11')).toBeInTheDocument();
      expect(drawn(row(await card('Crews'), /^Crew 1/))).toEqual(['Tue 12 +4 plain']);
    });
  }
  for (const [name, off] of [['a crew at work', false], ['a day off', true]] as const)
    it(`Monday, ${name}: this week`, async () => {
      seed('2027-01-11', false, 'saturday');
      if (off) w.ss.dayOff('2027-01-11', 'Family Day');
      renderSchedule();
      expect(await screen.findByText('Week of Jan 11')).toBeInTheDocument();
      await card('Crews');
      expect(reads()).toEqual(['GET /schedule/?from=2027-01-11&days=35']);
    });
  it('Saturday in "4 weeks" and "All": from the Monday that comes, and conflicts keep their names', async () => {
    seed('2027-01-09', false, 'saturday');
    w.ss.job('Long Rd', '2027-01-04', '2027-12-31', w.ss.crew('Crew 2'));
    w.ss.job('Pine Rd', '2027-01-12', '2027-01-12', w.ss.of().crews[0]);
    renderSchedule('/accounting/schedule?show=4');
    expect(await screen.findByText('Jan 11 to Feb 5')).toBeInTheDocument();
    await press('1 conflict');
    expect(screen.getByRole('button', { name: 'Crew 1 on two jobs, Tue Jan 12' })).toBeInTheDocument();
    await press('All');
    expect(await screen.findByText(/^Jan 11 to Jul/)).toBeInTheDocument();
    const crews = await card('Crews');
    expect(screen.queryByText('Loading…')).toBeNull();
    expect(row(crews, /^Crew 2/).querySelector('[colspan="25"]')).not.toBeNull();
    await press('1 conflict');
    expect(screen.getByRole('button', { name: 'Crew 1 on two jobs, Tue Jan 12' })).toBeInTheDocument();
  });
});

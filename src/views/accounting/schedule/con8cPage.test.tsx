// CON-8c — the page "Schedule" on a wide screen: what it asks the server for,
// the three cards, every kind of conflict in words, the presses, a read that
// fails or is slow, paper. The answers are scheduleStub.ts (CON-8a's rules).
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { CANCELLED, constructionOrg, DROPPED, renderSchedule, setWidth, wireSchedule, type ApiMock, type ScheduleWired } from '@/test/scheduleHarness';
import { seedCrew, seedPerson } from '@/test/constructionStub';
import { tintOf } from './tints';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: ScheduleWired;
beforeEach(() => {
  h.org = { activeOrgId: 'org-1', activeRole: 'owner' };
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireSchedule(mock, () => h.org.activeOrgId);
  w.cs.orgs['org-1'] = constructionOrg();
  setWidth(1280);
});
afterEach(() => vi.restoreAllMocks());

const card = (name: 'Crews' | 'Equipment' | 'Jobs') => screen.findByRole('region', { name });
const where = () => screen.getByTestId('where').textContent;
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }));
const reads = () => w.ss.sent.filter((s) => s.startsWith('GET /schedule/'));
const row = (box: HTMLElement, name: string | RegExp) => within(box).getByRole('rowheader', { name }).closest('tbody') as HTMLElement;
// The line of buttons above the cards, and a press on one of them.
const needs = () => screen.findByRole('group', { name: 'What needs you' });
const press2 = async (name: string) => userEvent.click(within(await needs()).getByRole('button', { name }));
// The colour of a job, as the browser says it back.
const tint = (jobNumber: string) => {
  const probe = document.createElement('i');
  probe.style.backgroundColor = tintOf(jobNumber).ground;
  return probe.style.backgroundColor;
};
const bars = (box: HTMLElement) => within(box).queryAllByRole('button').filter((b) => b.dataset.bar);

describe('what is shown', () => {
  it('one week by default, from the Monday of the server\'s today, never the browser\'s', async () => {
    vi.useFakeTimers({ now: new Date('2027-03-20T12:00:00Z'), toFake: ['Date'] });
    try {
      w.ss.crew('Crew 1');
      renderSchedule();
      expect(await screen.findByText('Week of Jan 4')).toBeInTheDocument();
      expect(reads()).toEqual(['GET /schedule/?from=2027-01-04&days=35']);
      const crews = await card('Crews');
      const heads = within(crews).getAllByRole('columnheader').slice(1);
      expect(heads.map((x) => x.textContent)).toEqual(['Mon 4', 'Tue 5', 'Wed 6Today', 'Thu 7', 'Fri 8']);
      expect(heads.filter((x) => x.getAttribute('aria-current') === 'date').map((x) => x.textContent)).toEqual(['Wed 6Today']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('the week before, the next one, "This week"; 4 weeks; All: the days asked for and the address', async () => {
    w.ss.crew('Crew 1');
    renderSchedule();
    await card('Crews');
    await press('The next week');
    expect(await screen.findByText('Week of Jan 11')).toBeInTheDocument();
    expect(where()).toBe('/accounting/schedule?from=2027-01-11');
    await press('This week');
    expect(where()).toBe('/accounting/schedule');
    expect(screen.queryByRole('button', { name: 'This week' })).toBeNull();
    await press('The week before');
    expect(await screen.findByText('Week of Dec 28')).toBeInTheDocument();
    await press('This week');
    await press('4 weeks');
    expect(await screen.findByText('Jan 4 to 29')).toBeInTheDocument();
    expect(within(await card('Crews')).getAllByRole('columnheader', { name: /^Week of/ })).toHaveLength(4);
    await press('The next 4 weeks');
    expect(where()).toBe('/accounting/schedule?show=4&from=2027-02-01');
    await press('All');
    await waitFor(() => expect(reads().at(-1)).toBe('GET /schedule/?from=2027-02-01&days=182'));
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('an address that names no real day shows this week', async () => {
    w.ss.crew('Crew 1');
    renderSchedule('/accounting/schedule?from=2027-02-30&show=9&card=x');
    expect(await screen.findByText('Week of Jan 4')).toBeInTheDocument();
  });

  it('a bar is a button that says the whole sentence; the free crew has its row; the grid is a table', async () => {
    const one = w.ss.crew('Crew 1');
    w.ss.crew('Crew 10', { people: 1 });
    w.ss.crew('Crew 2');
    w.ss.job('Maple St', '2027-01-04', '2027-01-15', one);
    renderSchedule();
    const crews = await card('Crews');
    expect(within(crews).getByRole('table')).toBeInTheDocument();
    expect(within(crews).getAllByRole('rowheader').map((x) => x.textContent)).toEqual(['Crew 14 people', 'Crew 24 people', 'Crew 101 person']);
    const bar = within(crews).getByRole('button', { name: 'Crew 1 on 27-001 Maple St, Mon Jan 4 to Fri Jan 15.' });
    expect(bar.closest('td')).toHaveAttribute('colspan', '5');
    expect(bar).toHaveTextContent('›');
    expect(bar).not.toHaveTextContent('‹');
    expect(bar).toHaveAttribute('data-tone', 'plain');
    // R-4: no name in an attribute that Sentry keeps.
    expect(document.querySelectorAll('[aria-label*="Crew 1"], [title]')).toHaveLength(0);
  });

  it('a crew without a name takes its label from crews/, read once and only then', async () => {
    const org = w.cs.orgs['org-1'];
    const dave = seedPerson(org, { full_name: 'Dave Miller', phone: '+16045550101', email: 'd@example.com' });
    const crew = seedCrew(org, '', [[dave, 'foreman']]);
    w.ss.crew('', { id: crew.id });
    renderSchedule();
    expect(await screen.findByRole('rowheader', { name: /^Dave Miller/ })).toBeInTheDocument();
    expect(w.sent().filter((s) => s.includes('/crews/'))).toHaveLength(1);
  });
  it('every crew has a name: crews/ is not asked', async () => {
    w.ss.crew('Crew 1');
    renderSchedule();
    await card('Crews');
    expect(w.sent().filter((s) => s.includes('/crews/'))).toEqual([]);
  });

  it('a day off is grey with its name, and the bar is cut there', async () => {
    const one = w.ss.crew('Crew 1');
    w.ss.job('Maple St', '2027-01-04', '2027-01-08', one);
    w.ss.dayOff('2027-01-06', 'Family Day');
    renderSchedule();
    const crews = await card('Crews');
    expect(within(crews).getByRole('columnheader', { name: /Wed 6/ })).toHaveTextContent('Family Day');
    expect(bars(crews).map((b) => b.closest('td')!.colSpan)).toEqual([2, 2]);
  });

  it('a bar that goes on after the days shown says so, also when the last of them is a day off', async () => {
    const [one, two] = [w.ss.crew('Crew 1'), w.ss.crew('Crew 2')];
    w.ss.job('Maple St', '2026-12-30', '2027-01-15', one);
    w.ss.job('Pine Rd', '2027-01-04', '2027-01-08', two);
    w.ss.dayOff('2027-01-06', 'Family Day');
    w.ss.dayOff('2027-01-08', 'Closed');
    renderSchedule();
    const crews = await card('Crews');
    const ends = (name: RegExp) => bars(row(crews, name)).map((b) => [b.textContent!.startsWith('‹'), b.querySelector('[aria-hidden]')!.textContent!.endsWith('›')]);
    expect(ends(/^Crew 1/)).toEqual([[true, false], [false, true]]);
    expect(ends(/^Crew 2/)).toEqual([[false, false], [false, false]]);
  });

  it('4 weeks: the day over its number, "Off" for a day off with its name for a screen reader, the job\'s name before its number', async () => {
    w.ss.job('Maple St', '2027-01-04', '2027-01-08', w.ss.crew('Crew 1'));
    w.ss.dayOff('2027-01-08', 'Family Day');
    renderSchedule('/accounting/schedule?show=4');
    const crews = await card('Crews');
    expect([...within(crews).getByRole('columnheader', { name: /^Mon 4/ }).children].map((x) => x.textContent!.trim())).toEqual(['Mon', '4']);
    expect(within(crews).getByRole('columnheader', { name: /^Fri 8/ })).toHaveTextContent('Fri 8 Off: Family Day');
    expect(bars(crews)[0].querySelector('[aria-hidden]')).toHaveTextContent('Maple St 27-001');
  });

  for (const n of [0, 5, 50]) {
    it(`${n} crews`, async () => {
      for (let i = 1; i <= n; i += 1) w.ss.job(`Job ${i}`, '2027-01-04', '2027-01-08', w.ss.crew(`Crew ${i}`));
      renderSchedule();
      const crews = await card('Crews');
      expect(bars(crews)).toHaveLength(n);
      expect(within(crews).queryAllByRole('rowheader')).toHaveLength(n);
      if (n === 0) expect(within(crews).getByRole('link', { name: 'Add your crews' })).toHaveAttribute('href', '/settings?tab=construction');
      else expect(within(crews).queryByText(/No crew yet/)).toBeNull();
    });
  }

  it('a new company: one sentence and the way to the estimates, no red, no amber', async () => {
    renderSchedule();
    expect(await screen.findByRole('heading', { name: 'No job in these weeks' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to Estimates' })).toHaveAttribute('href', '/accounting/estimates');
    expect(screen.queryByRole('group', { name: 'What needs you' })).toBeNull();
    expect(screen.queryByText(/conflict|without|need/)).toBeNull();
    expect(screen.queryByText('No job in these days.')).toBeNull();
  });
});

describe('every kind of conflict in words', () => {
  // Crew 1 on two jobs, Crew 2 empty, Crew 3 without a foreman, the roller
  // twice, the excavator in repair, Oak Rd without a crew.
  const seed = () => {
    const [one, two, three] = [w.ss.crew('Crew 1'), w.ss.crew('Crew 2', { people: 0, has_foreman: false }), w.ss.crew('Crew 3', { has_foreman: false })];
    const [roller, digger] = [w.ss.machine('Roller'), w.ss.machine('Excavator', 'in_repair')];
    const maple = w.ss.job('Maple St', '2027-01-04', '2027-01-15', one);
    const pine = w.ss.job('Pine Rd', '2027-01-07', '2027-01-08', one);
    w.ss.job('Elm Ave', '2027-01-06', '2027-01-06', two);
    w.ss.job('Birch Ln', '2027-01-07', '2027-01-07', three);
    w.ss.job('Oak Rd', '2027-01-06', '2027-01-08', null);
    w.ss.book(maple, roller, '2027-01-07', '2027-01-07');
    w.ss.book(pine, roller, '2027-01-07', '2027-01-07');
    w.ss.book(maple, digger, '2027-01-06', '2027-01-06');
    return { one, maple, pine };
  };

  it('red for two places at once and a machine in repair, amber for what is missing, each with its words', async () => {
    seed();
    renderSchedule();
    const line = await needs();
    expect(within(line).getAllByRole('button').map((b) => b.textContent)).toEqual(['3 conflicts', '1 job without a crew', '1 crew with nobody in it', '1 crew without a foreman']);
    // Closed until one is pressed: the crews stand right under the line.
    expect(within(line).getAllByRole('button').map((b) => b.getAttribute('aria-expanded'))).toEqual(['false', 'false', 'false', 'false']);
    expect(screen.queryByRole('region', { name: /next 4 weeks/ })).toBeNull();
    await press('3 conflicts');
    const red = screen.getByRole('region', { name: '3 conflicts In the next 4 weeks' });
    expect(within(red).getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Excavator is in repair now, booked Wed Jan 6',
      'Crew 1 on two jobs, Thu Jan 7 to Fri Jan 8',
      'Roller on two jobs, Thu Jan 7',
    ]);
    // One list at a time.
    const lists: string[][] = [];
    for (const name of ['1 job without a crew', '1 crew with nobody in it', '1 crew without a foreman']) {
      await press(name);
      const list = screen.getByRole('region', { name: /next 4 weeks/ });
      expect(list).toHaveAccessibleName(`${name} In the next 4 weeks`);
      lists.push(within(list).getAllByRole('button').map((b) => b.textContent!));
    }
    expect(lists).toEqual([['27-005 Oak Rd: no crew, Wed Jan 6 to Fri Jan 8'], ['Crew 2: nobody in it, booked Wed Jan 6'], ['Crew 3: no foreman, booked Thu Jan 7']]);
  });

  it('a second press closes the list; what is 0 is not in the line, and with nothing there is no line', async () => {
    const one = w.ss.crew('Crew 1');
    w.ss.job('Maple St', '2027-01-04', '2027-01-15', one);
    const view = renderSchedule();
    await card('Crews');
    expect(screen.queryByRole('group', { name: 'What needs you' })).toBeNull();
    view.unmount();
    w.ss.job('Pine Rd', '2027-01-07', '2027-01-07', one);
    renderSchedule();
    const line = await needs();
    const button = within(line).getByRole('button');
    expect(button).toHaveTextContent('1 conflict');
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: 'Crew 1 on two jobs, Thu Jan 7' })).toBeInTheDocument();
    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('button', { name: 'Crew 1 on two jobs, Thu Jan 7' })).toBeNull();
  });

  it('a job with two gaps is one job without a crew', async () => {
    const job = w.ss.job('Maple St', '2027-01-04', '2027-01-15', null);
    w.ss.book(job, w.ss.crew('Crew 1'), '2027-01-07', '2027-01-08');
    renderSchedule();
    await press2('1 job without a crew');
    expect(within(screen.getByRole('region', { name: /next 4 weeks/ })).getAllByRole('button')).toHaveLength(2);
  });

  it('on the bars and the rows: red never without a word, amber at the name', async () => {
    seed();
    renderSchedule();
    const crews = await card('Crews');
    const reds = bars(crews).filter((b) => b.dataset.tone === 'red');
    expect(reds).toHaveLength(2);
    // Red only on Thursday and Friday; Maple St from Monday to Wednesday is not wrong.
    expect(bars(row(crews, /^Crew 1/)).map((b) => [b.dataset.tone, b.closest('td')!.colSpan])).toEqual([['plain', 3], ['red', 2], ['red', 2]]);
    reds.forEach((b) => expect(b).toHaveTextContent('2 jobs'));
    expect(reds[0]).toHaveAccessibleName('Crew 1 on 27-001 Maple St, Mon Jan 4 to Fri Jan 15. Crew 1 on two jobs, Thu Jan 7 to Fri Jan 8.');
    expect(row(crews, /^Crew 2/)).toHaveTextContent('Nobody in it');
    expect(row(crews, /^Crew 3/)).toHaveTextContent('No foreman');
    // The amber box is only for a job without a crew or a date.
    ['Nobody in it', 'No foreman'].forEach((x) => expect(within(crews).getByText(x).className).not.toMatch(/border|bg-/));
    const equipment = await card('Equipment');
    expect(row(equipment, /^Excavator/)).toHaveTextContent('In repair now');
    expect(bars(equipment).map((b) => [b.dataset.tone, b.textContent!.includes('2 jobs') || b.textContent!.includes('In repair now')])).toEqual([['red', true], ['red', true], ['red', true]]);
    expect(row(await card('Jobs'), /^Oak Rd/)).toHaveTextContent('No crew yet');
  });

  it('a week without the conflict has no red bar', async () => {
    seed();
    renderSchedule('/accounting/schedule?from=2027-01-11');
    const crews = await card('Crews');
    expect(bars(crews).map((b) => b.dataset.tone)).toEqual(['plain']);
  });

  it('some days of a job without a crew: the days are said', async () => {
    const one = w.ss.crew('Crew 1');
    const job = w.ss.job('Maple St', '2027-01-04', '2027-01-15', null);
    w.ss.book(job, one, '2027-01-04', '2027-01-06');
    renderSchedule();
    const jobs = await card('Jobs');
    expect(within(jobs).getByText('No crew Jan 7 to 8')).toBeInTheDocument();
  });

  it('a press on a chip: the window goes there and the first of its bars has the focus', async () => {
    const one = w.ss.crew('Crew 1');
    w.ss.job('Maple St', '2027-01-04', '2027-01-29', one);
    w.ss.job('Pine Rd', '2027-01-25', '2027-01-25', one);
    renderSchedule();
    await press2('1 conflict');
    await press('Crew 1 on two jobs, Mon Jan 25');
    expect(await screen.findByText('Week of Jan 25')).toBeInTheDocument();
    const crews = await card('Crews');
    await waitFor(() => expect(bars(crews)).toContain(document.activeElement));
    expect(document.activeElement).toHaveAttribute('data-tone', 'red');
  });

  it('far from today the server\'s short list is said, without a name', async () => {
    seed();
    renderSchedule('/accounting/schedule?from=2027-06-07');
    await press2('3 conflicts');
    const red = screen.getByRole('region', { name: /next 4 weeks/ });
    expect(within(red).getByRole('button', { name: 'A crew on two jobs, Thu Jan 7 to Fri Jan 8' })).toBeInTheDocument();
  });

  it('more than four: the rest at one press', async () => {
    for (let i = 1; i <= 6; i += 1) w.ss.job(`Job ${i}`, '2027-01-06', '2027-01-06', null);
    renderSchedule();
    await press2('6 jobs without a crew');
    const amber = screen.getByRole('region', { name: /next 4 weeks/ });
    expect(within(amber).getAllByRole('button')).toHaveLength(5);
    await press('Show 2 more');
    expect(within(amber).getAllByRole('button')).toHaveLength(6);
  });

  it('by the day two jobs on one day are red; by the hour only hours that meet are, and the hours are said', async () => {
    const one = w.ss.crew('Crew 1');
    const a = w.ss.job('Maple St', '2027-01-06', '2027-01-07', null);
    const b = w.ss.job('Pine Rd', '2027-01-06', '2027-01-07', null);
    w.ss.book(a, one, '2027-01-06', '2027-01-06', { start_time: '08:00', end_time: '10:00' });
    w.ss.book(b, one, '2027-01-06', '2027-01-06', { start_time: '10:00', end_time: '12:00' });
    const view = renderSchedule();
    let crews = await card('Crews');
    expect(bars(crews).map((x) => x.dataset.tone)).toEqual(['red', 'red']);
    expect(crews).not.toHaveTextContent('8:00');
    view.unmount();
    w.ss.of().plan_by = 'hour';
    renderSchedule();
    crews = await card('Crews');
    expect(bars(crews).map((x) => x.dataset.tone)).toEqual(['plain', 'plain']);
    expect(within(crews).getByRole('button', { name: 'Crew 1 on 27-001 Maple St, Wed Jan 6, 8:00 am to 10:00 am.' })).toBeInTheDocument();
  });
});

describe('the jobs', () => {
  it('without a finish, and longer than two years: "Needs a date", "Until when?" opens the job at its dates', async () => {
    const pine = w.ss.job('Pine Rd', '2027-01-04', null);
    w.ss.job('Tower', '2027-01-04', '2029-06-01', null, { planned_start: null, planned_finish: null });
    renderSchedule();
    const jobs = await card('Jobs');
    expect(within(jobs).getByRole('heading', { name: 'Needs a date' })).toBeInTheDocument();
    expect(jobs).toHaveTextContent('This job is longer than two years. Give it a nearer finish.');
    // Named once: not among the bars too.
    expect(within(jobs).queryByRole('table')).toBeNull();
    await press('2 jobs need a date');
    const list = screen.getByRole('region', { name: '2 jobs need a date' });
    expect(list).toHaveTextContent('This job is longer than two years. Give it a nearer finish.');
    await userEvent.click(within(list).getByRole('button', { name: 'Until when? 27-001 Pine Rd' }));
    await waitFor(() => expect(where()).toBe(`/accounting/projects/${pine.project_id}?row=crew`));
  });

  it('a job on the schedule whose finish was taken away is asked for it too', async () => {
    w.ss.job('Pine Rd', '2027-01-04', null, null, { planned_start: '2027-01-04', planned_finish: '2027-01-08' });
    renderSchedule();
    expect(await screen.findByRole('button', { name: 'Until when? 27-001 Pine Rd' })).toBeInTheDocument();
  });

  it('the first plan in grey beside the days of now, only when it differs, no word of late', async () => {
    const one = w.ss.crew('Crew 1');
    w.ss.job('Maple St', '2027-01-06', '2027-01-19', one, { planned_start: '2027-01-04', planned_finish: '2027-01-15' });
    w.ss.job('Pine Rd', '2027-01-04', '2027-01-08', w.ss.crew('Crew 2'));
    renderSchedule();
    const jobs = await card('Jobs');
    expect(row(jobs, /^Maple St/)).toHaveTextContent('planned Jan 4 to 15');
    expect(within(jobs).getAllByText(/^planned/)).toHaveLength(1);
    expect(document.body.textContent).not.toMatch(/late|behind|overdue/i);
    expect(within(row(jobs, /^Maple St/)).getByRole('button')).toHaveAttribute('data-tone', 'plain');
  });

  it('machines not placed: small plain words with their names, no box; "Not needed" puts them away; not in the line', async () => {
    const job = w.ss.job('Maple St', '2027-01-04', '2027-01-08', w.ss.crew('Crew 1'), { machines_to_place: [{ id: 'm1', name: 'Excavator' }, { id: 'm2', name: 'Roller' }] });
    renderSchedule();
    const jobs = await card('Jobs');
    const words = within(jobs).getByText('Not placed: Excavator, Roller');
    expect(words.className).not.toMatch(/amber|border|bg-/);
    expect(screen.getByRole('button', { name: 'Not needed 27-001 Maple St' }).className).not.toMatch(/border|bg-/);
    expect(screen.queryByRole('group', { name: 'What needs you' })).toBeNull();
    await press('Not needed 27-001 Maple St');
    await waitFor(() => expect(within(jobs).queryByText(/not placed/i)).toBeNull());
    expect(w.ss.sent.filter((s) => s.startsWith('POST'))).toEqual([`POST /schedule/jobs/${job.id}/machines-not-needed/`]);
    expect(screen.getByRole('status')).toHaveTextContent('27-001 Maple St: no more machines needed.');
  });

  it('"Not needed" refused, and without an answer: the words, and the page is read again', async () => {
    w.ss.job('Maple St', '2027-01-04', '2027-01-08', w.ss.crew('Crew 1'), { machines_to_place: [{ id: 'm1', name: 'Excavator' }] });
    renderSchedule();
    await card('Jobs');
    w.answerNext('POST', 'machines-not-needed/', { status: 409, data: { code: 'job_not_open', detail: 'Only an open job can be changed this way.' } });
    await press('Not needed 27-001 Maple St');
    expect(await screen.findByRole('alert')).toHaveTextContent('Only an open job can be changed this way.');
    await waitFor(() => expect(reads()).toHaveLength(2));
    w.answerNext('POST', 'machines-not-needed/', DROPPED);
    await press('Not needed 27-001 Maple St');
    expect(await screen.findByText('No answer came. Look at the page, then try again.')).toBeInTheDocument();
    expect(screen.getByText('Not placed: Excavator')).toBeInTheDocument();
  });

  it('a closed job keeps its colour and says "Closed"', async () => {
    w.ss.job('Maple St', '2027-01-04', '2027-01-15', w.ss.crew('Crew 1'), { status: 'closed', closed_on: '2027-01-06' });
    renderSchedule();
    const bar = within(await card('Jobs')).getByRole('button', { name: '27-001 Maple St, Mon Jan 4 to Wed Jan 6, Crew 1, Closed.' });
    expect(bar.style.backgroundColor).toBe(tint('27-001'));
    expect(bar).toHaveTextContent('Closed');
    expect(bars(await card('Crews'))[0]).toHaveTextContent('Closed');
    expect(bar.closest('td')).toHaveAttribute('colspan', '3');
  });
});

describe('a colour for each job', () => {
  // Maple St on Crew 1 and the roller, Pine Rd on Crew 2, a clash on Friday.
  const seed = () => {
    const [one, two] = [w.ss.crew('Crew 1'), w.ss.crew('Crew 2')];
    const maple = w.ss.job('Maple St', '2027-01-04', '2027-01-08', one);
    w.ss.job('Pine Rd', '2027-01-04', '2027-01-08', two);
    w.ss.job('Oak Rd', '2027-01-08', '2027-01-08', one);
    w.ss.book(maple, w.ss.machine('Roller'), '2027-01-05', '2027-01-06');
  };
  const colours = (box: HTMLElement) => bars(box).map((b) => [b.textContent!.match(/Maple|Pine|Oak/)![0], b.dataset.tone, b.style.backgroundColor]);
  it('the same in Crews, Equipment and Jobs; a conflict stays red whatever the job', async () => {
    seed();
    renderSchedule();
    expect(colours(await card('Crews'))).toEqual([['Maple', 'plain', tint('27-001')], ['Maple', 'red', ''], ['Oak', 'red', ''], ['Pine', 'plain', tint('27-002')]]);
    expect(colours(await card('Equipment'))).toEqual([['Maple', 'plain', tint('27-001')]]);
    expect(colours(await card('Jobs'))).toEqual([['Maple', 'plain', tint('27-001')], ['Pine', 'plain', tint('27-002')], ['Oak', 'plain', tint('27-003')]]);
    expect(tint('27-001')).not.toBe(tint('27-002'));
  });
  it('the same on paper', async () => {
    seed();
    renderSchedule();
    await card('Crews');
    act(() => void window.dispatchEvent(new Event('beforeprint')));
    const boxes = [...document.querySelectorAll<HTMLElement>('[data-sheet] [data-tone]')].map((b) => [b.dataset.tone, b.style.backgroundColor]);
    expect(boxes).toEqual([['plain', tint('27-001')], ['red', ''], ['red', ''], ['plain', tint('27-002')]]);
    act(() => void window.dispatchEvent(new Event('afterprint')));
  });
  it('the same on the phone', async () => {
    setWidth(375);
    seed();
    renderSchedule();
    expect(colours(await card('Crews'))).toEqual([['Maple', 'red', ''], ['Oak', 'red', ''], ['Pine', 'plain', tint('27-002')]]);
    await press('Equipment');
    expect(colours(await card('Equipment'))).toEqual([['Maple', 'plain', tint('27-001')]]);
    await press('Jobs');
    expect(colours(await card('Jobs'))).toEqual([['Maple', 'plain', tint('27-001')], ['Pine', 'plain', tint('27-002')], ['Oak', 'plain', tint('27-003')]]);
  });
});

describe('the presses', () => {
  it('a bar opens the job, once for two quick presses, and Back finds the same week', async () => {
    const job = w.ss.job('Maple St', '2027-01-11', '2027-01-15', w.ss.crew('Crew 1'));
    renderSchedule('/accounting/schedule?from=2027-01-11');
    const [bar] = bars(await card('Crews'));
    const release = w.holdNext('GET', `/jobs/${job.id}/`);
    fireEvent.click(bar);
    fireEvent.click(bar);
    expect(await screen.findByRole('status')).toHaveTextContent('Opening the job…');
    await release();
    await waitFor(() => expect(where()).toBe(`/accounting/projects/${job.project_id}`));
    expect(w.sent().filter((s) => s.includes('/jobs/'))).toHaveLength(1);
    act(() => screen.getByTestId('back').click());
    expect(await screen.findByText('Week of Jan 11')).toBeInTheDocument();
  });

  it('a job that cannot be read: the words, and the page stays', async () => {
    const job = w.ss.job('Maple St', '2027-01-04', '2027-01-08', w.ss.crew('Crew 1'));
    renderSchedule();
    w.answerNext('GET', `/jobs/${job.id}/`, { status: 500, data: {} });
    fireEvent.click(bars(await card('Crews'))[0]);
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not open this job. Try again.');
    expect(where()).toBe('/accounting/schedule');
    await press('Close');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('"Make the first schedule": one press, one request, the words, the page read again', async () => {
    for (const n of ['Maple St', 'Pine Rd']) w.ss.job(n, '2027-01-04', '2027-01-08', null, { planned_start: null, planned_finish: null });
    renderSchedule();
    await press2('2 jobs without a schedule');
    expect(screen.getByText('2 open jobs have no schedule yet.')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: 'Make the first schedule' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByText('2 jobs are on the schedule now.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Make the first schedule' })).toBeNull());
    expect(w.ss.sent.filter((s) => s.startsWith('POST'))).toEqual(['POST /schedule/first/']);
  });

  it('"Make the first schedule" with more to make, refused (429) and without an answer', async () => {
    w.ss.job('Maple St', '2027-01-04', '2027-01-08', null, { planned_start: null, planned_finish: null });
    renderSchedule();
    await press2('1 job without a schedule');
    expect(screen.getByText('1 open job has no schedule yet.')).toBeInTheDocument();
    w.answerNext('POST', 'first/', { status: 200, data: { made: 100, more: true } });
    await press('Make the first schedule');
    expect(await screen.findByText('100 jobs are on the schedule now. Press again for the rest.')).toBeInTheDocument();
    w.answerNext('POST', 'first/', { status: 429, data: { detail: 'Too many. Wait a minute.' } });
    await press('Make the first schedule');
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many. Wait a minute.');
    w.answerNext('POST', 'first/', DROPPED);
    await press('Make the first schedule');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('No answer came.'));
  });

  it('jobs that only need a date have no "Make the first schedule"', async () => {
    w.ss.job('Pine Rd', '2027-01-04', null);
    renderSchedule();
    expect(await screen.findByRole('button', { name: '1 job needs a date' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /without a schedule/ })).toBeNull();
  });

  it('"How do you plan your crews?" stands until it is answered; a refusal says why', async () => {
    w.ss.of().plan_by = '';
    renderSchedule();
    const box = await screen.findByRole('region', { name: 'How do you plan your crews?' });
    w.answerNext('PATCH', 'settings/', { status: 403, data: { code: 'construction_not_available', detail: "Construction is not part of this business's plan." } });
    await userEvent.click(within(box).getByRole('button', { name: 'By the hour' }));
    expect(await within(box).findByRole('alert')).toHaveTextContent("Construction is not part of this business's plan.");
    await userEvent.click(within(box).getByRole('button', { name: 'By the hour' }));
    await waitFor(() => expect(screen.queryByRole('region', { name: 'How do you plan your crews?' })).toBeNull());
    expect(w.ss.of().plan_by).toBe('hour');
  });

  it('Equipment: only what is booked; "Show all" brings the rest; a machine in repair that nobody booked is grey', async () => {
    const job = w.ss.job('Maple St', '2027-01-04', '2027-01-08', w.ss.crew('Crew 1'));
    w.ss.book(job, w.ss.machine('Roller'), '2027-01-04', '2027-01-08');
    w.ss.machine('Excavator', 'in_repair');
    renderSchedule();
    const equipment = await card('Equipment');
    expect(within(equipment).getAllByRole('rowheader')).toHaveLength(1);
    await userEvent.click(within(equipment).getByRole('button', { name: 'Show all 2' }));
    expect(within(equipment).getAllByRole('rowheader').map((x) => x.textContent)).toEqual(['ExcavatorIn repair now', 'Roller']);
    expect(within(equipment).getByText('In repair now').className).not.toMatch(/red/);
  });
});

describe('the read', () => {
  it('fails: "Could not load this page.", and "Try again" reads it', async () => {
    w.ss.crew('Crew 1');
    w.answerNext('GET', 'schedule/', { status: 500, data: {} });
    renderSchedule();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load this page.');
    expect(screen.queryByRole('region', { name: 'Crews' })).toBeNull();
    await press('Try again');
    expect(await card('Crews')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('drops: the same words', async () => {
    w.answerNext('GET', 'schedule/', DROPPED);
    renderSchedule();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load this page.');
  });
  it('is slow: "Loading…", and the days can already be changed; the late answer of the old days is not drawn', async () => {
    w.ss.job('Maple St', '2027-01-04', '2027-01-08', w.ss.crew('Crew 1'));
    w.ss.job('Pine Rd', '2027-05-03', '2027-05-07', w.ss.crew('Crew 2'));
    const release = w.holdNext('GET', 'schedule/');
    renderSchedule('/accounting/schedule?from=2027-05-03');
    await screen.findByRole('heading', { level: 1, name: 'Schedule' });
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    await press('This week');
    const crews = await card('Crews');
    await release();
    expect(bars(crews)).toHaveLength(1);
    expect(within(crews).getByRole('button', { name: /Maple St/ })).toBeInTheDocument();
    expect(within(crews).queryByRole('button', { name: /Pine Rd/ })).toBeNull();
  });
  it('a cancelled read says nothing', async () => {
    w.answerNext('GET', 'schedule/', CANCELLED);
    renderSchedule();
    await screen.findByRole('heading', { level: 1, name: 'Schedule' });
    await act(async () => new Promise((r) => setTimeout(r, 30)));
    expect(screen.getByRole('status')).toHaveTextContent('Loading…');
    expect(screen.queryByRole('alert')).toBeNull();
  });
  it('another company: nothing of the first one is drawn', async () => {
    w.ss.job('Maple St', '2027-01-04', '2027-01-08', w.ss.crew('Crew 1'));
    w.cs.orgs['org-2'] = constructionOrg();
    const view = renderSchedule();
    await card('Crews');
    h.org = { activeOrgId: 'org-2', activeRole: 'owner' };
    view.rerenderSame();
    expect(await screen.findByRole('heading', { name: 'No job in these weeks' })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Maple|Crew 1/);
  });
});

describe('paper', () => {
  const sheets = () => [...document.querySelectorAll<HTMLElement>('[data-sheet]')];
  it('"Print" prints; one landscape sheet a week with the crews as plain text; nothing of it stays on the screen', async () => {
    const one = w.ss.crew('Crew 1');
    w.ss.job('Maple St', '2027-01-04', '2027-01-15', one);
    w.ss.job('Pine Rd', '2027-01-07', '2027-01-07', one);
    renderSchedule();
    await card('Crews');
    window.print = vi.fn(() => {
      window.dispatchEvent(new Event('beforeprint'));
      expect(sheets().map((s) => s.querySelector('h1')!.textContent)).toEqual(['Crews: Week of Jan 4']);
      expect(sheets()[0].querySelectorAll('button')).toHaveLength(0);
      expect(sheets()[0].textContent).toContain('2 jobs');
      expect(sheets()[0].textContent).not.toContain('Today');
      window.dispatchEvent(new Event('afterprint'));
    });
    await press('Print');
    expect(window.print).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(sheets()).toEqual([]));
    expect(document.querySelector('style')!.textContent).toContain('size: landscape');
    await press('4 weeks');
    act(() => void window.dispatchEvent(new Event('beforeprint')));
    expect(sheets().map((s) => s.dataset.sheet)).toEqual(['2027-01-04', '2027-01-11', '2027-01-18', '2027-01-25']);
    expect(sheets().slice(1).every((s) => s.className.includes('break-before-page'))).toBe(true);
  });
});

describe('under 768 px', () => {
  beforeEach(() => setWidth(375));
  it('three tabs, one card at a time, a list and no table; the tab stands in the address', async () => {
    const one = w.ss.crew('Crew 1');
    w.ss.crew('Crew 2');
    const maple = w.ss.job('Maple St', '2027-01-04', '2027-01-15', one);
    w.ss.job('Pine Rd', '2027-01-07', '2027-01-07', one);
    w.ss.book(maple, w.ss.machine('Roller'), '2027-01-05', '2027-01-06');
    renderSchedule();
    const crews = await card('Crews');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Print' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Jobs' })).toBeNull();
    expect(within(crews).getByRole('button', { name: /^Crew 1 on 27-001 Maple St/ })).toHaveTextContent('2 jobs, Thu Jan 7');
    expect(within(crews).getByText('Nothing booked')).toBeInTheDocument();
    await press('Equipment');
    expect(within(await card('Equipment')).getByRole('button', { name: 'Roller on 27-001 Maple St, Tue Jan 5 to Wed Jan 6.' })).toBeInTheDocument();
    await press('Jobs');
    expect(where()).toBe('/accounting/schedule?card=jobs');
    expect(within(await card('Jobs')).getByRole('button', { name: /^27-001 Maple St, Mon Jan 4 to Fri Jan 15, Crew 1/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Crews' })).toBeNull();
  });
  it('the same line; a conflict of a machine opens the tab Equipment; "needs a date" opens its list', async () => {
    const job = w.ss.job('Maple St', '2027-01-04', '2027-01-08', w.ss.crew('Crew 1'));
    w.ss.job('Pine Rd', '2027-01-04', null);
    w.ss.book(job, w.ss.machine('Excavator', 'in_repair'), '2027-01-06', '2027-01-06');
    renderSchedule();
    await press2('1 conflict');
    await press('Excavator is in repair now, booked Wed Jan 6');
    const equipment = await card('Equipment');
    await waitFor(() => expect(bars(equipment)[0]).toHaveFocus());
    await press('1 job needs a date');
    expect(within(screen.getByRole('region', { name: '1 job needs a date' })).getByRole('button', { name: 'Until when? 27-002 Pine Rd' })).toBeInTheDocument();
  });
});

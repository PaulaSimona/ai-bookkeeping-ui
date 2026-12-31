// CON-8c — the days, the columns and the bars (days.ts), and the words
// (texts.ts), without a browser: the window's edges, weekends, days off, a
// bar over two weeks, over a day off and on a Saturday, the hours.
import { describe, expect, it } from 'vitest';
import type { Booking, Conflict, ScheduleJob, ScheduleWindow } from '@/hooks/useSchedule';
import { askDays, bookingPieces, columnsOf, conflictsAhead, cutAt, daysOffOf, isDay, jobPieces, lanesOf, mondayOf, plusDays, redOf, shownSpan } from './days';
import * as T from './texts';
import { INK, TINTS, tintOf } from './tints';

const booking = (over: Partial<Booking>): Booking => ({
  id: 'b1', job_id: 'j1', crew_id: 'c1', machine_id: null, first_day: '2027-01-04', last_day: '2027-01-08', saturday: false, sunday: false, start_time: null, end_time: null, seen: 1, ...over,
});
const job = (over: Partial<ScheduleJob>): ScheduleJob => ({
  id: 'j1', job_number: '27-001', job_name: 'Maple St', start_date: '2027-01-04', finish_date: '2027-01-15', planned_start: '2027-01-04', planned_finish: '2027-01-15', status: 'open', closed_on: null, machines_to_place: [], ...over,
});
const window = (over: Partial<ScheduleWindow>): ScheduleWindow => ({
  today: '2027-01-06', from: '2027-01-04', to: '2027-02-07', plan_by: 'day', days_off: [], crews: [], machines: [], jobs: [], bookings: [], conflicts: [], ahead: [], asked: [], first: { without: 0, ready: 0 }, ...over,
});
const WEEK = { from: '2027-01-04', to: '2027-01-10' };
const FOUR = { from: '2027-01-04', to: '2027-01-31' };
const heads = (data: ScheduleWindow, span = WEEK) => columnsOf(data, span, false).map((c) => c.first.slice(8));

describe('the days', () => {
  it('the Monday of a week, over a month and a year', () => {
    expect(['2027-01-04', '2027-01-06', '2027-01-10', '2027-01-01', '2028-03-01'].map(mondayOf)).toEqual(['2027-01-04', '2027-01-04', '2027-01-04', '2026-12-28', '2028-02-28']);
  });
  it('only a real day of 2000 to 2099 is taken from the address', () => {
    expect(['2027-01-04', '2027-02-30', '1999-12-31', '27-1-4', '', null, '2027-01-04x'].map(isDay)).toEqual([true, false, false, false, false, false, false]);
  });
  it('one week and four weeks end on a Sunday; five weeks are asked for, so the next 4 weeks are always held', () => {
    expect(shownSpan('1', '2027-01-04', null)).toEqual(WEEK);
    expect(shownSpan('4', '2027-01-04', null)).toEqual(FOUR);
    expect([askDays('1'), askDays('4'), askDays('all')]).toEqual([35, 35, 182]);
    // The worst day: today is the Sunday of the week.
    expect(plusDays('2027-01-04', 34) >= plusDays('2027-01-10', 27)).toBe(true);
  });
  it('"All" ends with the last week that holds something: at least 4, at most 26 weeks; a job without a finish does not stretch it', () => {
    const to = (data: ScheduleWindow) => shownSpan('all', '2027-01-04', data).to;
    expect(to(window({}))).toBe('2027-01-31');
    expect(to(window({ jobs: [job({ finish_date: '2027-03-10' })] }))).toBe('2027-03-14');
    expect(to(window({ jobs: [job({ finish_date: '2028-12-01' })] }))).toBe('2027-07-04');
    expect(to(window({ jobs: [job({ finish_date: null })] }))).toBe('2027-01-31');
  });
});

describe('the columns', () => {
  it('Monday to Friday; Saturday only where a booking works it, Sunday only where one does', () => {
    expect(heads(window({ bookings: [booking({ last_day: '2027-01-20' })] }))).toEqual(['04', '05', '06', '07', '08']);
    expect(heads(window({ bookings: [booking({ last_day: '2027-01-20', saturday: true })] }))).toEqual(['04', '05', '06', '07', '08', '09']);
    expect(heads(window({ bookings: [booking({ last_day: '2027-01-20', sunday: true })] }))).toEqual(['04', '05', '06', '07', '08', '10']);
  });
  it('a Saturday that is a day off has no column', () => {
    expect(heads(window({ bookings: [booking({ last_day: '2027-01-20', saturday: true })], days_off: [{ day: '2027-01-09', name: 'Off' }] }))).toHaveLength(5);
  });
  it('a job of one Saturday has its column; a job that only begins on one waits for Monday', () => {
    expect(heads(window({ jobs: [job({ start_date: '2027-01-09', finish_date: '2027-01-09' })] }))).toEqual(['04', '05', '06', '07', '08', '09']);
    expect(heads(window({ jobs: [job({ start_date: '2027-01-09', finish_date: '2027-01-12' })] }))).toHaveLength(5);
  });
  it('today is the answer\'s; a day off carries its name', () => {
    const columns = columnsOf(window({ days_off: [{ day: '2027-01-08', name: 'Snow day' }] }), WEEK, false);
    expect(columns.filter((c) => c.today).map((c) => c.first)).toEqual(['2027-01-06']);
    expect(columns.map((c) => c.off)).toEqual([null, null, null, null, 'Snow day']);
  });
});

describe('the bars', () => {
  const four = columnsOf(window({}), FOUR, false);
  it('a bar over two weeks is one piece: the weekend has no column', () => {
    expect(bookingPieces(booking({ first_day: '2027-01-06', last_day: '2027-01-13' }), four, new Map())).toEqual([{ at: 2, wide: 6 }]);
  });
  it('a bar over a day off is cut there', () => {
    const data = window({ days_off: [{ day: '2027-01-06', name: 'Off' }] });
    expect(bookingPieces(booking({}), columnsOf(data, WEEK, false), daysOffOf(data))).toEqual([{ at: 0, wide: 2 }, { at: 3, wide: 2 }]);
  });
  it('a bar on a Saturday; a crew that does not work it is cut there', () => {
    const sat = booking({ id: 'b2', first_day: '2027-01-09', last_day: '2027-01-09', saturday: true });
    const data = window({ bookings: [sat] });
    const columns = columnsOf(data, FOUR, false);
    expect(bookingPieces(sat, columns, new Map())).toEqual([{ at: 5, wide: 1 }]);
    expect(bookingPieces(booking({ last_day: '2027-01-15' }), columns, new Map())).toEqual([{ at: 0, wide: 5 }, { at: 6, wide: 5 }]);
  });
  it('the edges: the last day before and the first day after are not drawn', () => {
    const week = columnsOf(window({}), WEEK, false);
    expect(bookingPieces(booking({ first_day: '2026-12-01', last_day: '2027-01-03' }), week, new Map())).toEqual([]);
    expect(bookingPieces(booking({ first_day: '2027-01-11', last_day: '2027-01-12' }), week, new Map())).toEqual([]);
    expect(bookingPieces(booking({ first_day: '2026-12-01', last_day: '2027-01-04' }), week, new Map())).toEqual([{ at: 0, wide: 1 }]);
    expect(bookingPieces(booking({ first_day: '2027-01-08', last_day: '2027-05-01' }), week, new Map())).toEqual([{ at: 4, wide: 1 }]);
  });
  it('a job runs from its start to its finish, over the days off too; a closed one ends on its closing day; without a finish to the edge', () => {
    const week = columnsOf(window({ days_off: [{ day: '2027-01-06', name: 'Off' }] }), WEEK, false);
    expect(jobPieces(job({}), week)).toEqual([{ at: 0, wide: 5 }]);
    expect(jobPieces(job({ status: 'closed', closed_on: '2027-01-05' }), week)).toEqual([{ at: 0, wide: 2 }]);
    expect(jobPieces(job({ start_date: '2027-01-07', finish_date: null }), week)).toEqual([{ at: 3, wide: 2 }]);
  });
  it('two bookings on one day stand one under the other, in the order of the hours; two that follow share a line', () => {
    const week = columnsOf(window({}), WEEK, false);
    const late = booking({ id: 'a', first_day: '2027-01-04', last_day: '2027-01-04', start_time: '13:00', end_time: '15:00' });
    const early = booking({ id: 'z', first_day: '2027-01-04', last_day: '2027-01-04', start_time: '08:00', end_time: '10:00' });
    const next = booking({ id: 'n', first_day: '2027-01-05', last_day: '2027-01-05' });
    expect(lanesOf([late, next, early], week, new Map()).map((l) => l.map((b) => b.booking.id))).toEqual([['z', 'n'], ['a']]);
  });
  it('a bar is cut where its red days begin and end', () => {
    expect(cutAt({ at: 1, wide: 5 }, (i) => i === 3 || i === 4)).toEqual([{ at: 1, wide: 2 }, { at: 3, wide: 2 }, { at: 5, wide: 1 }]);
    expect(cutAt({ at: 0, wide: 3 }, () => false)).toEqual([{ at: 0, wide: 3 }]);
    expect(cutAt({ at: 0, wide: 3 }, () => true)).toEqual([{ at: 0, wide: 3 }]);
  });
  it('red: two places at once and a machine in repair, on the days it is true, and nothing else', () => {
    const c = (kind: Conflict['kind']): Conflict => ({ kind, crew_id: null, machine_id: null, job_id: null, first_day: '2027-01-12', last_day: '2027-01-12', booking_ids: ['b1', 'b3'] });
    const [b1, b2, b3] = ['b1', 'b2', 'b3'].map((id) => booking({ id, last_day: '2027-01-15' }));
    const red = (b: Booking, span: typeof WEEK) => redOf(all, b, span, [b1, b2, b3], new Map()).map((x) => x.kind);
    const all = (['crew_twice', 'machine_twice', 'machine_in_repair', 'job_no_crew', 'crew_nobody', 'crew_no_foreman'] as const).map(c);
    expect(red(b1, FOUR)).toEqual(['crew_twice', 'machine_twice', 'machine_in_repair']);
    expect(red(b1, WEEK)).toEqual([]);
    expect(red(b2, FOUR)).toEqual([]);
  });
  it('the next four weeks: by name while they are held, else the server\'s short list', () => {
    const one: Conflict = { kind: 'crew_twice', crew_id: 'c1', machine_id: null, job_id: null, first_day: '2027-02-02', last_day: '2027-02-02', booking_ids: [] };
    const later = { ...one, first_day: '2027-02-03', last_day: '2027-02-03' };
    const data = window({ conflicts: [one, later], ahead: [{ kind: 'crew_twice', first_day: '2027-02-02', last_day: '2027-02-02' }] });
    expect(conflictsAhead(data).named).toEqual([one]);
    expect(conflictsAhead({ ...data, from: '2027-03-01', to: '2027-04-04' })).toEqual({ named: null, all: data.ahead });
  });
});

describe('the words', () => {
  const now = '2027-01-06';
  it('days: no year, unless the day is more than 11 months away (AM-575 4)', () => {
    expect(T.spanOf('2027-01-04', '2027-01-15', now)).toBe('Jan 4 to 15');
    expect(T.spanOf('2027-01-28', '2027-02-03', now)).toBe('Jan 28 to Feb 3');
    expect(T.spanOf('2026-12-28', '2027-01-08', now)).toBe('Dec 28 to Jan 8');
    expect(['2027-12-06', '2027-12-07', '2026-02-06', '2026-02-05'].map((d) => T.dayOf(d, now))).toEqual(['Dec 6', 'Dec 7, 2027', 'Feb 6', 'Feb 5, 2026']);
    expect(T.dayOf('2028-03-01', '2027-03-31')).toBe('Mar 1, 2028');
    expect(T.dayOf('2028-02-29', '2027-03-31')).toBe('Feb 29');
    expect(T.weekOf('2026-12-28', now)).toBe('Week of Dec 28');
  });
  it('two days of one year say it once, at the end, when either of them is that far', () => {
    expect(T.spanOf('2028-01-04', '2028-01-15', now)).toBe('Jan 4 to 15, 2028');
    expect(T.spanOf('2028-01-04', '2028-02-15', now)).toBe('Jan 4 to Feb 15, 2028');
    expect(T.spanOf('2027-02-01', '2027-12-20', now)).toBe('Feb 1 to Dec 20, 2027');
    expect(T.spanOf('2026-02-01', '2026-02-20', now)).toBe('Feb 1 to 20, 2026');
    expect(T.spanOf('2028-12-28', '2029-01-08', now)).toBe('Dec 28, 2028 to Jan 8, 2029');
    expect(T.spanOf('2026-12-28', '2028-01-08', now)).toBe('Dec 28 to Jan 8, 2028');
    expect(T.longSpanOf('2027-01-25', '2027-01-25', now)).toBe('Mon Jan 25');
    expect(T.longSpanOf('2026-12-31', '2027-01-05', now)).toBe('Thu Dec 31 to Tue Jan 5');
    expect(T.longSpanOf('2028-01-05', '2028-01-07', now)).toBe('Wed Jan 5 to Fri Jan 7, 2028');
  });
  it('the title of the days shown', () => {
    expect(T.windowTitle('1', WEEK, now)).toBe('Week of Jan 4');
    expect(T.windowTitle('4', FOUR, now)).toBe('Jan 4 to 29');
  });
  it('the hours only when the company plans by the hour', () => {
    const b = booking({ start_time: '08:00', end_time: '13:30' });
    expect(T.hoursOf(b, true)).toBe('8:00 am to 1:30 pm');
    expect(T.hoursOf(booking({ start_time: '00:15', end_time: '12:00' }), true)).toBe('12:15 am to 12:00 pm');
    expect(T.hoursOf(b, false)).toBeNull();
    expect(T.hoursOf(booking({}), true)).toBeNull();
  });
  it('the first plan is said only when it differs, and never as late or over', () => {
    expect(T.plannedWords(job({}), now)).toBeNull();
    expect(T.plannedWords(job({ finish_date: '2027-01-19' }), now)).toBe('planned Jan 4 to 15');
    expect(T.plannedWords(job({ planned_start: null, planned_finish: null }), now)).toBeNull();
  });
});

describe('a colour for each job (AM-575 5)', () => {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const light = (hex: string) => {
    const [r, g, b] = rgb(hex).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [light(a), light(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const hue = (hex: string) => {
    const [r, g, b] = rgb(hex);
    const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
    const h = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
    return { degrees: (h * 60 + 360) % 360, spread: max - min };
  };
  it('every tint is readable with the dark text (4.5 to 1) and with the grey of the small text', () => {
    TINTS.forEach((t) => {
      expect(contrast(t.ground, INK)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(t.ground, '#374151')).toBeGreaterThanOrEqual(4.5);
    });
  });
  it('no red, no amber, no grey, and no two the same', () => {
    TINTS.forEach((t) => {
      const { degrees, spread } = hue(t.ground);
      expect(degrees).toBeGreaterThan(70);
      expect(degrees).toBeLessThan(320);
      expect(spread).toBeGreaterThan(0.12);
    });
    expect(new Set(TINTS.map((t) => t.ground)).size).toBe(TINTS.length);
  });
  it('from the job\'s own number, with an area or without: the same each time, another one for the next job', () => {
    expect(tintOf('27-001')).toBe(tintOf('27-001'));
    expect(tintOf('GVA-01.27')).toBe(tintOf('27-001'));
    for (let n = 1; n < 40; n += 1) {
      const [a, b] = [n, n + 1].map((x) => String(x).padStart(3, '0'));
      expect(tintOf(`27-${a}`)).not.toBe(tintOf(`27-${b}`));
      expect(tintOf(`GVA-${a}.27`)).not.toBe(tintOf(`GVA-${b}.27`));
    }
    expect(TINTS).toContain(tintOf(''));
  });
});

// CON-8d — the rules of days behind the panel and the colours (AM-581 2, 4, 5,
// 6, 10), each held against a slow count of its own, over many made-up jobs.
import { describe, expect, it } from 'vitest';
import type { Booking, ScheduleJob, ScheduleWindow } from '@/hooks/useSchedule';
import { daysToClear, jobsToday, lateBookings, nextWorkDays, redOf, workDaysOf } from './days';
import { TINTS, tintOf, tintsFor } from './tints';

const DAY = 86_400_000;
const at = (n: number) => new Date(Date.UTC(2027, 0, 4) + n * DAY).toISOString().slice(0, 10);
const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
// A random number that is the same on every run.
const dice = (seed: number) => () => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return seed / 2147483648;
};
const pick = (r: () => number, n: number) => Math.floor(r() * n);
const booking = (over: Partial<Booking>): Booking => ({ id: 'b', job_id: 'j', crew_id: 'c', machine_id: null, first_day: at(0), last_day: at(0), saturday: false, sunday: false, start_time: null, end_time: null, seen: 1, ...over });
const job = (over: Partial<ScheduleJob>): ScheduleJob => ({ id: 'j', job_number: '27-001', job_name: 'J', start_date: at(0), finish_date: at(11), planned_start: at(0), planned_finish: at(11), status: 'open', closed_on: null, machines_to_place: [], seen: 'x', ...over }) as ScheduleJob;
const data = (over: Partial<ScheduleWindow>): ScheduleWindow => ({ today: at(7), from: at(0), to: at(60), plan_by: 'day', days_off: [], crews: [], machines: [], jobs: [], bookings: [], conflicts: [], ahead: [], asked: [], first: { without: 0, ready: 0 }, ...over }) as ScheduleWindow;
// Does it work that day? Said once more, by the calendar.
const works = (b: Pick<Booking, 'first_day' | 'last_day' | 'saturday' | 'sunday'>, d: string, off: string[]) => {
  const w = weekdayOf(d);
  return d >= b.first_day && d <= b.last_day && !off.includes(d) && (w === 6 ? b.saturday : w === 0 ? b.sunday : true);
};

it('the strip: ten days somebody on the job can work, none left out, none too many', () => {
  const r = dice(1);
  for (let i = 0; i < 300; i++) {
    const off = Array.from({ length: pick(r, 6) }, () => at(pick(r, 40)));
    const j = job({ start_date: at(pick(r, 25)), finish_date: at(30) });
    const b = booking({ last_day: at(30), saturday: r() < 0.3, sunday: r() < 0.3 });
    const d = data({ today: at(pick(r, 20)), days_off: [...new Set(off)].map((day) => ({ day, name: 'x' })), jobs: [j], bookings: [b] });
    const from = j.start_date > d.today ? j.start_date : d.today;
    const want = Array.from({ length: 90 }, (_, n) => at(n)).filter((x) => x >= from && works({ ...b, first_day: from, last_day: '2099-01-01' }, x, off));
    expect(nextWorkDays(d, j, 10)).toEqual(want.slice(0, 10));
    const all = Array.from({ length: 90 }, (_, n) => at(n)).filter((x) => x >= from && works(b, x, off));
    expect(workDaysOf(b, from, 3, new Map(off.map((x) => [x, 'x'])))).toEqual(all.slice(0, 3));
  }
});

it('"Move … n days later too": the smallest number of working days after which the two no longer meet', () => {
  const r = dice(2);
  let offered = 0;
  for (let i = 0; i < 600; i++) {
    const off = [...new Set(Array.from({ length: pick(r, 4) }, () => at(8 + pick(r, 30))))];
    const mine = booking({ id: 'mine', job_id: 'a', first_day: at(pick(r, 14)), last_day: at(14 + pick(r, 10)), saturday: r() < 0.3 });
    const first = pick(r, 22);
    const other = booking({ id: 'other', job_id: 'b', first_day: at(first), last_day: at(first + 1 + pick(r, 14)), saturday: r() < 0.3 });
    const d = data({ today: at(7), days_off: off.map((day) => ({ day, name: 'x' })), bookings: [mine, other] });
    const both = Array.from({ length: 60 }, (_, n) => at(n)).filter((x) => x >= d.today && works(mine, x, off) && works(other, x, off));
    if (!both.length) continue;
    const clash = { kind: 'crew_twice' as const, crew_id: 'c', machine_id: null, job_id: 'a', first_day: both[0], last_day: both.at(-1)!, booking_ids: ['mine', 'other'] };
    const n = daysToClear(d, clash, 'b', ['a']);
    if (other.first_day < d.today || other.first_day < mine.first_day) {
      expect(n).toBe(0);
      continue;
    }
    offered += 1;
    // Its first day, n of its own working days later, by counting on the calendar.
    const later = (k: number) => {
      let day = other.first_day;
      // As the server: a first day it does not work counts as the day it begins.
      while (!works(other, day, off)) day = new Date(Date.parse(`${day}T00:00:00Z`) + DAY).toISOString().slice(0, 10);
      for (let left = k; left > 0; ) {
        day = new Date(Date.parse(`${day}T00:00:00Z`) + DAY).toISOString().slice(0, 10);
        if (works({ ...other, first_day: '2000-01-01', last_day: '2099-01-01' }, day, off)) left -= 1;
      }
      return day;
    };
    const meets = (k: number) => Array.from({ length: 60 }, (_, m) => at(m)).some((x) => x >= later(k) && works(mine, x, off) && works({ ...other, first_day: later(k), last_day: '2099-01-01' }, x, off));
    expect(n).toBeGreaterThan(0);
    expect(meets(n)).toBe(false);
    if (n > 1) expect(meets(n - 1)).toBe(true);
  }
  expect(offered).toBeGreaterThan(100);
});

it('"Rain day": the open jobs somebody works on today, by number; none on a day off, none when today is not held', () => {
  const jobs = [job({ id: 'j10', job_number: '27-010' }), job({ id: 'j2', job_number: '27-002' }), job({ id: 'shut', status: 'closed', closed_on: at(8) }), job({ id: 'free' })];
  const bookings = ['j10', 'j2', 'shut'].map((id) => booking({ id, job_id: id, last_day: at(11) }));
  expect(jobsToday(data({ jobs, bookings })).map((j) => j.id)).toEqual(['j2', 'j10']);
  expect(jobsToday(data({ jobs, bookings, days_off: [{ day: at(7), name: 'x' }] }))).toEqual([]);
  expect(jobsToday(data({ jobs, bookings, from: at(14) }))).toEqual([]);
  expect(jobsToday(data({ jobs: jobs.map(({ seen: _, ...j }) => j as ScheduleJob), bookings }))).toEqual([]);
});

it('past its finish: from the day after to today, the crews only, under the id of their booking', () => {
  const bookings = [booking({ id: 'crew', last_day: at(4) }), booking({ id: 'digger', crew_id: null, machine_id: 'm', last_day: at(4) }), booking({ id: 'early', crew_id: 'd', last_day: at(2) })];
  const d = data({ bookings, asked: [{ job_id: 'j', job_number: '27-001', job_name: 'J', ask: 'past_finish', finish_date: at(4), booking_ids: ['crew', 'digger'] }] });
  expect(lateBookings(d).map((b) => [b.id, b.first_day, b.last_day])).toEqual([['crew', at(5), at(7)]]);
});

it('R-19: by the hour, only the jobs whose hours meet are red', () => {
  const on = (id: string, start_time: string | null, end_time: string | null) => booking({ id, job_id: id, start_time, end_time, last_day: at(4) });
  const all = [on('a', '07:00', '12:00'), on('b', '11:00', '14:00'), on('c', '15:00', '17:00')];
  const clash = { kind: 'crew_twice' as const, crew_id: 'c', machine_id: null, job_id: null, first_day: at(0), last_day: at(4), booking_ids: ['a', 'b', 'c'] };
  const red = (byHour: boolean) => all.filter((b) => redOf([clash], b, { from: at(0), to: at(6) }, all, new Map(), byHour).length > 0).map((b) => b.id);
  expect(red(true)).toEqual(['a', 'b']);
  expect(red(false)).toEqual(['a', 'b', 'c']);
  expect(redOf([clash], on('a', null, null), { from: at(0), to: at(6) }, all, new Map(), true)).toHaveLength(1);
});

describe('the twelve colours', () => {
  const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const light = (hex: string) => {
    const [r, g, b] = rgb(hex).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const hue = (hex: string) => {
    const [r, g, b] = rgb(hex);
    const [max, min] = [Math.max(r, g, b), Math.min(r, g, b)];
    const h = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
    return (h * 60 + 360) % 360;
  };
  it('twelve, all different, in the order of the numbers, none red, none amber', () => {
    expect(new Set(TINTS.map((t) => t.ground)).size).toBe(12);
    expect(Array.from({ length: 12 }, (_, i) => tintOf(`27-0${String(i + 1).padStart(2, '0')}`))).toEqual([...TINTS.slice(1), TINTS[0]]);
    for (const { ground } of TINTS) expect(hue(ground), ground).toSatisfy((h: number) => h > 60 && h < 320);
  });
  it('two that follow each other differ on a grey printer too', () => {
    TINTS.forEach((t, i) => {
      const [a, b] = [light(t.ground), light(TINTS[(i + 1) % 12].ground)].sort((x, y) => y - x);
      expect((a + 0.05) / (b + 0.05), `${t.ground} and the next`).toBeGreaterThan(1.25);
    });
  });
  it('jobs 1 and 13 on one crew: never the same; on two crews each keeps its own', () => {
    const jobs = [1, 13, 25, 2].map((n) => ({ id: `j${n}`, job_number: `27-0${String(n).padStart(2, '0')}` }));
    const on = (who: string, ids: string[]) => ids.map((job_id) => ({ job_id, crew_id: who, machine_id: null }));
    const one = tintsFor(jobs, on('c', ['j1', 'j13', 'j25', 'j2']));
    expect(new Set(['j1', 'j13', 'j25', 'j2'].map((id) => one.get(id)!.ground)).size).toBe(4);
    const two = tintsFor(jobs, [...on('c', ['j1']), ...on('d', ['j13'])]);
    expect([two.get('j1'), two.get('j13')]).toEqual([tintOf('27-001'), tintOf('27-001')]);
  });
});

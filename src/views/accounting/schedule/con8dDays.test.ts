// CON-8d — the rules of days behind the panel and the colours (AM-581 2, 4, 5,
// 6, 10), each held against a slow count of its own, over many made-up jobs.
import { describe, expect, it } from 'vitest';
import type { Booking, ScheduleJob, ScheduleWindow } from '@/hooks/useSchedule';
import { daysToClear, jobsInARow, jobsToday, lateBookings, movedLater, nextCompanyDay, nextWorkDays, rainOpensOn, redOf, stripDays, stripGaps, workDaysOf } from './days';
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

// ── AM-586 ──
const calendar = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, n) => at(from + n));

it('the strip of a long job: four working days before its finish, the finish, five after; else the next ten', () => {
  const r = dice(3);
  const seen = { around: 0, next: 0 };
  for (let i = 0; i < 400; i++) {
    const off = [...new Set(Array.from({ length: pick(r, 14) }, () => at(pick(r, 300))))];
    const today = pick(r, 10);
    const start = pick(r, 20);
    const finish = Math.max(start, today) + pick(r, r() < 0.5 ? 16 : 280);
    const j = job({ start_date: at(start), finish_date: at(finish) });
    const b = booking({ first_day: at(start), last_day: at(finish), saturday: r() < 0.3, sunday: r() < 0.3 });
    const d = data({ today: at(today), to: at(600), days_off: off.map((day) => ({ day, name: 'x' })), jobs: [j], bookings: [b] });
    const can = calendar(Math.max(start, today), 420).filter((x) => works({ ...b, first_day: at(0), last_day: at(999) }, x, off));
    if (can[9] >= at(finish)) {
      seen.next += 1;
      expect(stripDays(d, j)).toEqual(can.slice(0, 10));
    } else {
      seen.around += 1;
      expect(stripDays(d, j)).toEqual([...can.filter((x) => x < at(finish)).slice(-4), at(finish), ...can.filter((x) => x > at(finish)).slice(0, 5)]);
    }
    expect(stripGaps(d, j)).toEqual([]);
  }
  expect(Math.min(seen.around, seen.next)).toBeGreaterThan(100);
});
it('the strip asks for the days it does not hold, and only then', () => {
  const held = (finish: number, start = 0) => stripGaps(data({ today: at(7), to: at(34), jobs: [] }), job({ start_date: at(start), finish_date: at(finish) }));
  expect(held(18)).toEqual([]);
  expect(held(24)).toEqual([]);
  // Five days after the finish lie beyond the days held.
  for (const gaps of [held(31), held(300)]) {
    expect(gaps).toHaveLength(1);
    expect(gaps[0].days).toBeLessThanOrEqual(182);
  }
  expect(held(300)[0].from < at(300 - 20)).toBe(true);
  expect(held(300, 40)).toHaveLength(2);
});

it('a row of jobs: exactly those that one after the other would newly meet, by a slow count on the calendar', () => {
  const r = dice(4);
  const sizes = new Map<number, number>();
  for (let i = 0; i < 500; i++) {
    const hour = r() < 0.3;
    const off = [...new Set(Array.from({ length: pick(r, 5) }, () => at(pick(r, 60))))];
    const count = 3 + pick(r, 7);
    const jobs: ScheduleJob[] = [];
    const bookings: Booking[] = [];
    let day = 7;
    for (let n = 0; n < count; n++) {
      const first = Math.max(0, day + pick(r, 5) - 2);
      const last = first + 1 + pick(r, 6);
      day = last + 1;
      jobs.push(job({ id: `j${n}`, job_number: `27-00${n}`, start_date: at(first), finish_date: at(last), status: r() < 0.07 ? 'closed' : 'open', closed_on: at(last) }));
      const hours = hour && r() < 0.7 ? (r() < 0.5 ? { start_time: '07:00', end_time: '12:00' } : { start_time: '12:00', end_time: '17:00' }) : {};
      if (r() < 0.9) bookings.push(booking({ id: `c${n}`, job_id: `j${n}`, crew_id: r() < 0.85 ? 'crew' : 'other', first_day: at(first), last_day: at(last), saturday: r() < 0.25, ...hours }));
      if (r() < 0.4) bookings.push(booking({ id: `m${n}`, job_id: `j${n}`, crew_id: null, machine_id: 'digger', first_day: at(first), last_day: at(last) }));
    }
    const d = data({ today: at(7), plan_by: hour ? 'hour' : 'day', to: at(200), days_off: off.map((x) => ({ day: x, name: 'x' })), jobs, bookings });
    const n = 1 + pick(r, 4);
    const firsts = jobs.filter((j) => j.status === 'open' && j.start_date >= d.today).slice(0, 1).map((j) => j.id);
    if (!firsts.length) continue;
    const still = ['j0'].filter((id) => !firsts.includes(id));
    // The days of a booking moved n of its own days: each day counted off.
    const shifted = (b: Booking) => {
      const own = calendar(0, 199).filter((x) => works({ ...b, first_day: at(0), last_day: at(999) }, x, off));
      const lastAt = own.filter((x) => x <= b.last_day).length - 1;
      // The server's _both_ends: one without a day of work is counted from where it stands.
      const first = Math.min(own.findIndex((x) => x >= b.first_day), lastAt < 0 || own[lastAt] < b.first_day ? lastAt : Infinity);
      return new Set(own.slice(first + n, Math.max(lastAt, first) + n + 1));
    };
    const meet = (a: Booking, b: Booking) => d.plan_by !== 'hour' || !a.start_time || !b.start_time || a.start_time === b.start_time;
    const want = new Set(firsts);
    for (let grew = true; grew; ) {
      grew = false;
      for (const b of bookings.filter((x) => want.has(x.job_id)))
        for (const o of bookings) {
          const j = jobs.find((x) => x.id === o.job_id)!;
          if (want.has(o.job_id) || still.includes(o.job_id) || (o.crew_id ?? o.machine_id) !== (b.crew_id ?? b.machine_id) || j.status !== 'open' || j.start_date < d.today || o.first_day < b.first_day || !meet(b, o)) continue;
          if ([...shifted(b)].some((x) => works(o, x, off) && !works(b, x, off))) grew = !!want.add(o.job_id);
        }
    }
    const got = jobsInARow(d, firsts, n, still);
    expect(new Set(got.ids)).toEqual(want);
    expect(got.ids.map((id) => jobs.find((j) => j.id === id)!.start_date)).toEqual([...got.ids.map((id) => jobs.find((j) => j.id === id)!.start_date)].sort());
    expect(got.whole).toBe(true);
    sizes.set(want.size, (sizes.get(want.size) ?? 0) + 1);
    for (const b of bookings) if (calendar(0, 199).some((x) => works(b, x, off))) expect([...shifted(b)].every((x) => works(movedLater(b, n, new Map(off.map((o) => [o, 'x']))), x, off))).toBe(true);
  }
  for (const size of [1, 2, 3, 4, 5]) expect(sizes.get(size) ?? 0, `rows of ${size}`).toBeGreaterThan(5);
});
it('a row that goes on beyond the days held says so', () => {
  const jobs = [0, 1, 2].map((n) => job({ id: `j${n}`, start_date: at(7 + 7 * n), finish_date: at(11 + 7 * n) }));
  const bookings = jobs.map((j, n) => booking({ id: `b${n}`, job_id: j.id, first_day: j.start_date, last_day: j.finish_date! }));
  expect(jobsInARow(data({ to: at(40), jobs, bookings }), ['j1'], 3, ['j0'])).toEqual({ ids: ['j1', 'j2'], whole: true });
  expect(jobsInARow(data({ to: at(25), jobs, bookings }), ['j1'], 3, ['j0']).whole).toBe(false);
  expect(jobsInARow(data({ to: at(40), jobs: jobs.slice(0, 1), bookings }), ['j1'], 3, ['j0']).whole).toBe(false);
});

it('"Tomorrow": the next day the company works', () => {
  // Monday the 11th is at(7).
  const on = (today: number, over: Partial<ScheduleWindow> = {}) => nextCompanyDay(data({ today: at(today), ...over }));
  expect(on(7)).toBe(at(8));
  expect(on(11)).toBe(at(14));
  expect(on(12)).toBe(at(14));
  expect(on(11, { days_off: [{ day: at(14), name: 'x' }, { day: at(15), name: 'y' }] })).toBe(at(16));
  // A crew works this Saturday: that is the next day; not when its job is closed.
  const saturday = { jobs: [job({ finish_date: at(13) })], bookings: [booking({ last_day: at(13), saturday: true })] };
  expect(on(11, saturday)).toBe(at(12));
  expect(on(11, { ...saturday, jobs: [job({ finish_date: at(13), status: 'closed', closed_on: at(13) })] })).toBe(at(14));
  expect(on(11, { to: at(13) })).toBeNull();
});

it('"Rain day" opens on today, else on the next day the company works, else not at all: against a slow count', () => {
  const r = dice(589);
  const got = { today: 0, next: 0, none: 0 };
  for (let i = 0; i < 1500; i++) {
    const off = Array.from({ length: pick(r, 4) }, () => at(pick(r, 21)));
    const today = at(7 + pick(r, 7));
    const jobs = [0, 1].map((n) => job({ id: `j${n}`, status: pick(r, 4) ? 'open' : 'closed' }));
    const bookings = jobs.map((j, n) => {
      const first = pick(r, 20);
      return booking({ id: `b${n}`, job_id: j.id, first_day: at(first), last_day: at(first + pick(r, 4)), saturday: !pick(r, 3), sunday: !pick(r, 4) });
    });
    const busy = (d: string) => bookings.some((b) => jobs.find((j) => j.id === b.job_id)!.status === 'open' && works(b, d, off));
    // The next day on which the company works, by the calendar.
    let n = 1;
    const after = () => new Date(Date.parse(today) + n * DAY).toISOString().slice(0, 10);
    while (!busy(after()) && (off.includes(after()) || [0, 6].includes(weekdayOf(after())))) n += 1;
    const want = busy(today) ? today : busy(after()) ? after() : null;
    got[want === today ? 'today' : want ? 'next' : 'none'] += 1;
    const window = data({ today, jobs, bookings, days_off: off.map((day) => ({ day, name: 'x' })) });
    expect(rainOpensOn(window)).toBe(want);
    // Today is not among the days that are held: nobody knows.
    expect(rainOpensOn({ ...window, from: at(14) })).toBeNull();
  }
  expect(Math.min(got.today, got.next, got.none)).toBeGreaterThan(100);
});

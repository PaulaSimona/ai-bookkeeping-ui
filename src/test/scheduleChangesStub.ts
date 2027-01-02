// A stand-in for the changes of the schedule (CON-8b, con/con8b-schedule-
// changes 88a65f5), for tests only: the six routes of its report's "FOR THE
// SCREENS", with its codes and its words, and the job's own PATCH with `seen`.
// The days are moved as the server's rules say them (trace 3.2, AM-580 A); the
// reports of a day are left out. scheduleStub.ts hands them over when
// `changing` is on; off = the server of 8a, which knows none of this.
import type { Booking, Collision, Done } from '@/hooks/useSchedule';
import { plusDays, weekday, worksOn } from '@/views/accounting/schedule/days';
import type { Answer } from './constructionStub';
import type { ScheduleOrg, ScheduleStub, StubJob } from './scheduleStub';

const MOVED_ON = 'Someone changed this in the meantime. Nothing was stored.';
const BAD = 'This booking has problems. Nothing was stored.';
const FIELDS = ['crew_id', 'machine_id', 'first_day', 'last_day', 'saturday', 'sunday', 'start_time', 'end_time'] as const;
const no = (status: number, code: string, detail: string, more: object = {}): Answer => ({ status, data: { code, detail, ...more } });
const bad = (field: string, detail: string): Answer => no(400, 'bad_booking', BAD, { problems: [{ place: 'booking', field, code: 'invalid', detail }] });
const gone: Answer = { status: 404, data: { detail: 'Not found.' } };
const copy = <V>(v: V): V => JSON.parse(JSON.stringify(v)) as V;
type Body = Record<string, any>;
// What the server's own `undo` holds; the page knows nothing of it.
export interface StubUndo {
  jobs: { id: string; seen: string; start_date: string; finish_date: string | null }[];
  bookings: { id: string }[];
  made: string[];
  taken_out: unknown[];
  sign?: string;
}
const hashOf = (text: string) => {
  let [a, b] = [7, 11];
  for (const c of text) [a, b] = [(a * 31 + c.charCodeAt(0)) % 2147483647, (b * 37 + c.charCodeAt(0)) % 2147483629];
  return [a, b];
};
// The sign stands for every byte of the other four parts, in their order.
const signOf = ({ sign: _, ...parts }: StubUndo) => {
  const [a, b] = hashOf(JSON.stringify(parts));
  return `${a.toString(36)}-${b.toString(36)}`.padEnd(43, '_');
};
const MOST_COLLIDES = 50;

export class ScheduleChanges {
  // What someone else did to a job that this page does not show (its foreman).
  private others = new Map<string, number>();
  // Every write: no booking ever had a higher version (highest_version).
  private writes = 0;
  // false: 8b before its repair (6081681): no `sign`, no `collides_more`.
  signs = true;
  constructor(private ss: ScheduleStub) {}

  // What the job and its bookings ARE, not how often they were written
  // (job_seen, AM-589 A 1): the same state again = the same word again.
  word(jobId: string): string {
    const o = this.ss.of();
    const job = o.jobs.find((j) => j.id === jobId);
    const mine = o.bookings.filter((b) => b.job_id === jobId).sort((a, b) => a.id.localeCompare(b.id));
    return hashOf(JSON.stringify([job?.status, job?.start_date, job?.finish_date, this.others.get(jobId), mine.map((b) => [b.id, ...FIELDS.map((f) => b[f])])]))
      .map((n) => n.toString(16).padStart(8, '0'))
      .join('');
  }
  // Someone else did something to this job.
  touch(jobId: string) {
    this.others.set(jobId, (this.others.get(jobId) ?? 0) + 1);
  }

  private off(o: ScheduleOrg) {
    return new Map(o.days_off.map((d) => [d.day, d.name]));
  }
  private step(o: ScheduleOrg, day: string, n: number, { saturday, sunday } = { saturday: false, sunday: false }) {
    const works = { first_day: '2000-01-01', last_day: '2099-12-31', saturday, sunday };
    const way = n < 0 ? -1 : 1;
    let at = day;
    for (let left = Math.abs(n); left > 0; ) {
      at = plusDays(at, way);
      if (worksOn(works, at, this.off(o))) left -= 1;
    }
    return at;
  }

  // Who is on two jobs on a day, as pairs: "booking,booking" → days.
  private pairs(o: ScheduleOrg) {
    const off = this.off(o);
    const out = new Map<string, string[]>();
    const hours = (b: Booking) => (o.plan_by === 'hour' && b.start_time ? [b.start_time, b.end_time!] : ['00:00', '24:00']);
    o.bookings.forEach((a, i) =>
      o.bookings.slice(i + 1).forEach((b) => {
        if (a.job_id === b.job_id || (a.crew_id ?? a.machine_id) !== (b.crew_id ?? b.machine_id) || !(hours(a)[0] < hours(b)[1] && hours(b)[0] < hours(a)[1])) return;
        const days: string[] = [];
        for (let d = [a.first_day, b.first_day, this.ss.today].sort()[2]; d <= a.last_day && d <= b.last_day; d = plusDays(d, 1)) if (worksOn(a, d, off) && worksOn(b, d, off)) days.push(d);
        if (days.length) out.set(`${a.id},${b.id}`, days);
      }),
    );
    return out;
  }

  // The window's own shape of these jobs.
  private asNow(ids: string[]) {
    const o = this.ss.of();
    return { jobs: ids.map((id) => this.ss.jobAnswer(o.jobs.find((j) => j.id === id)!)), bookings: copy(o.bookings.filter((b) => ids.includes(b.job_id))) };
  }
  private movedOn(ids: string[]) {
    return no(409, 'schedule_moved_on', MOVED_ON, this.asNow(ids));
  }

  // Runs a change on these jobs and answers it as the server does.
  private change(ids: string[], act: (o: ScheduleOrg) => void, more: object = {}, undo = true): Answer {
    const o = this.ss.of();
    const jobs = copy(o.jobs.filter((j) => ids.includes(j.id)));
    const was = copy(o.bookings.filter((b) => ids.includes(b.job_id)));
    const before = this.pairs(o);
    act(o);
    const now = o.bookings.filter((b) => ids.includes(b.job_id));
    const same = (a: Booking, b: Booking) => FIELDS.every((f) => a[f] === b[f]);
    for (const b of now) {
      const old = was.find((x) => x.id === b.id);
      if (old && !same(old, b)) b.seen = old.seen + 1;
    }
    this.writes += 1;
    const row = (b: Booking) => Object.fromEntries(FIELDS.map((f) => [f, b[f]]));
    const collides: Collision[] = [];
    for (const [key, days] of this.pairs(o)) {
      const fresh = days.filter((d) => !before.get(key)?.includes(d));
      const two = key.split(',').map((id) => o.bookings.find((b) => b.id === id)!);
      const mine = two.find((b) => ids.includes(b.job_id));
      if (!fresh.length || !mine) continue;
      const other = o.jobs.find((j) => j.id === two.find((b) => b !== mine)!.job_id)!;
      collides.push({
        kind: mine.crew_id ? 'crew_twice' : 'machine_twice', crew_id: mine.crew_id, machine_id: mine.machine_id, job_id: mine.job_id,
        first_day: fresh[0], last_day: fresh[fresh.length - 1], booking_ids: two.map((b) => b.id).sort(), other_job: { id: other.id, job_number: other.job_number, job_name: other.job_name },
      });
    }
    const done: Done = {
      ...this.asNow(ids),
      taken_out: was.filter((b) => !now.some((x) => x.id === b.id)).map((b) => b.id),
      collides: collides.sort((a, b) => a.first_day.localeCompare(b.first_day)).slice(0, this.signs ? MOST_COLLIDES : undefined),
      ...(this.signs ? { collides_more: Math.max(0, collides.length - MOST_COLLIDES) } : {}),
      ...more,
    };
    if (undo) {
      const parts: StubUndo = copy({
        jobs: jobs.map((j) => ({ id: j.id, seen: this.word(j.id), reports: 0, start_date: j.start_date, finish_date: j.finish_date, crew_id: null, foreman_id: null, machines_not_needed: false })),
        bookings: was.filter((b) => now.some((x) => x.id === b.id && !same(x, b))).map((b) => ({ id: b.id, ...row(b) })),
        made: now.filter((b) => !was.some((x) => x.id === b.id)).map((b) => b.id),
        taken_out: was.filter((b) => !now.some((x) => x.id === b.id)).map((b) => ({ id: b.id, job_id: b.job_id, ...row(b), version: b.seen })),
      });
      done.undo = { ...parts, ...(this.signs ? { sign: signOf(parts) } : {}) };
    }
    return { status: 200, data: copy(done) };
  }

  // A booking past the job's dates takes them with it (trace 2.7).
  private stretch(job: StubJob, b: Pick<Booking, 'first_day' | 'last_day'>) {
    if (b.first_day < job.start_date) job.start_date = b.first_day;
    if (job.finish_date !== null && b.last_day > job.finish_date) job.finish_date = b.last_day;
  }
  private notOpen(job: StubJob) {
    return job.status !== 'open' ? no(409, 'job_not_open', 'Only an open job can be changed this way.') : null;
  }
  private there(o: ScheduleOrg, jobId: string, who: { crew_id?: string | null; machine_id?: string | null }, first: string, last: string, not?: string) {
    return o.bookings.find((b) => b.job_id === jobId && b.id !== not && (who.crew_id ? b.crew_id === who.crew_id : b.machine_id === who.machine_id) && b.first_day <= last && b.last_day >= first);
  }

  private add(body: Body): Answer {
    const o = this.ss.of();
    const job = o.jobs.find((j) => j.id === body.job_id);
    const crew = o.crews.find((c) => c.id === body.crew_id);
    const machine = o.machines.find((m) => m.id === body.machine_id);
    if (!job || (!crew && !machine)) return gone;
    const shut = this.notOpen(job);
    if (shut) return shut;
    // AM-592 A 1: given and other, 409; not given, as before it.
    if (body.seen !== undefined && body.seen !== this.word(job.id)) return this.movedOn([job.id]);
    if (crew && !crew.active) return no(400, 'crew_archived', 'This crew is archived. Choose an active crew.');
    if (machine?.status === 'retired') return no(400, 'machine_retired', 'This equipment is retired. Choose another one.');
    if (body.last_day < body.first_day) return bad('last_day', 'The last day is before the first day.');
    const two = this.there(o, job.id, body, body.first_day, body.last_day);
    if (two) return no(409, 'already_on_job', 'It is already on this job on these days.', { booking: copy(two) });
    const made = { ...copy(this.ss.book(job, (crew ?? machine)!, body.first_day, body.last_day)) };
    o.bookings.pop();
    const a = this.change([job.id], () => (o.bookings.push(made), this.stretch(job, made)), { booking_id: made.id });
    return { ...a, status: 201 };
  }

  private patch(b: Booking, body: Body): Answer {
    const o = this.ss.of();
    const job = o.jobs.find((j) => j.id === b.job_id)!;
    const shut = this.notOpen(job);
    if (shut) return shut;
    // AM-593 A: the job's word first; not given, as before it.
    if (body.job_seen !== undefined && body.job_seen !== this.word(job.id)) return this.movedOn([job.id]);
    if (body.seen !== b.seen) return no(409, 'schedule_moved_on', MOVED_ON, { booking: copy(b) });
    const { seen: _, job_seen: __, ...fields } = body;
    const next = { ...b, ...fields };
    if (next.last_day < next.first_day) return bad('last_day', 'The last day is before the first day.');
    if ((next.start_time === null) !== (next.end_time === null)) return bad('end_time', 'Give both hours, or none.');
    const two = this.there(o, job.id, next, next.first_day, next.last_day, b.id);
    if (two) return no(409, 'already_on_job', 'It is already on this job on these days.', { booking: copy(two) });
    return this.change([job.id], () => (Object.assign(b, fields), this.stretch(job, b)), { booking_id: b.id });
  }

  private later(body: Body): Answer {
    const o = this.ss.of();
    const jobs = (body.jobs as { id: string; seen: string }[]).map((x) => ({ ...x, job: o.jobs.find((j) => j.id === x.id) }));
    if (jobs.length < 1 || jobs.length > 50 || !(body.days >= 1 && body.days <= 30)) return no(400, 'bad_move', 'Choose 1 to 50 jobs, a day, and 1 to 30 working days.');
    if (jobs.some((x) => !x.job)) return gone;
    const shut = jobs.map((x) => this.notOpen(x.job!)).find(Boolean);
    if (shut) return shut;
    const old = jobs.filter((x) => x.seen !== this.word(x.id)).map((x) => x.id);
    if (old.length) return this.movedOn(old);
    const still: string[] = [];
    return this.change(
      jobs.map((x) => x.id),
      () => {
        for (const { job } of jobs) {
          const mine = o.bookings.filter((b) => b.job_id === job!.id && b.last_day >= body.day);
          if (!mine.length && (job!.finish_date === null || job!.finish_date < body.day)) {
            still.push(job!.id);
            continue;
          }
          for (const b of mine) {
            if (b.first_day >= body.day) {
              // A first day it does not work counts as the day it begins.
              while (b.first_day < b.last_day && !worksOn(b, b.first_day, this.off(o))) b.first_day = plusDays(b.first_day, 1);
              b.first_day = this.step(o, b.first_day, body.days, b);
            }
            b.last_day = this.step(o, b.last_day, body.days, b);
          }
          if (job!.start_date >= body.day) job!.start_date = this.step(o, job!.start_date, body.days);
          if (job!.finish_date) job!.finish_date = this.step(o, job!.finish_date, body.days);
          mine.forEach((b) => this.stretch(job!, b));
        }
      },
      { not_moved: still },
    );
  }

  private away(b: Booking, body: Body): Answer {
    const o = this.ss.of();
    const job = o.jobs.find((j) => j.id === b.job_id)!;
    const to = body.to_job ? o.jobs.find((j) => j.id === body.to_job.id) : undefined;
    if (body.to_job && !to) return gone;
    const shut = this.notOpen(job) ?? (to && this.notOpen(to));
    if (shut) return shut;
    const old = [body.seen !== this.word(job.id) && job.id, to && body.to_job.seen !== this.word(to.id) && to.id].filter((x): x is string => !!x);
    if (old.length) return this.movedOn(old);
    if (body.first_day < b.first_day || body.last_day > b.last_day || body.last_day < body.first_day) return no(400, 'outside_booking', 'Choose days inside this booking, with a day it works in them.');
    if (to?.id === job.id) return bad('to_job', 'Choose another job.');
    const two = to && this.there(o, to.id, b, body.first_day, body.last_day);
    if (two) return no(409, 'already_on_job', 'It is already on this job on these days.', { booking: copy(two) });
    return this.change([job.id, ...(to ? [to.id] : [])], () => {
      const at = o.bookings.indexOf(b);
      const parts = [
        { ...b, last_day: plusDays(body.first_day, -1) },
        { ...b, first_day: plusDays(body.last_day, 1) },
      ].filter((x) => x.first_day <= x.last_day);
      if (parts.length === 2) parts[1].id = this.ss.newId();
      o.bookings.splice(at, 1, ...parts);
      if (body.then_later) {
        let n = 0;
        for (let d = body.first_day; d <= body.last_day; d = plusDays(d, 1)) if (worksOn(b, d, this.off(o))) n += 1;
        for (const x of o.bookings.filter((y) => y.job_id === job.id && y.last_day >= body.first_day)) x.last_day = this.step(o, x.last_day, n, x);
        if (job.finish_date) job.finish_date = this.step(o, job.finish_date, n);
      }
      if (to) {
        const made = { ...copy(b), id: this.ss.newId(), job_id: to.id, first_day: body.first_day, last_day: body.last_day, seen: 1 };
        o.bookings.push(made);
        this.stretch(to, made);
      }
    });
  }

  private restore(body: Body): Answer {
    const o = this.ss.of();
    const undo = body as unknown as StubUndo;
    if (Object.keys(body).sort().join() !== `bookings,jobs,made,${this.signs ? 'sign,' : ''}taken_out` || (this.signs && undo.sign !== signOf(undo))) return no(400, 'bad_undo', 'This cannot be undone. Nothing was stored.');
    const ids = undo.jobs.map((j) => j.id);
    const old = undo.jobs.filter((j) => j.seen !== this.word(j.id)).map((j) => j.id);
    if (old.length) return this.movedOn(old);
    const shut = ids.map((id) => this.notOpen(o.jobs.find((j) => j.id === id)!)).find(Boolean);
    if (shut) return shut;
    // Back as itself: its own id, and a version it never had (_put_back).
    const out = undo.taken_out as (Omit<Booking, 'seen'> & { version: number })[];
    if (out.some((row) => o.bookings.some((b) => b.id === row.id))) return no(400, 'bad_undo', 'This cannot be undone. Nothing was stored.');
    return this.change(
      ids,
      () => {
        o.bookings = o.bookings.filter((b) => !undo.made.includes(b.id));
        for (const row of undo.bookings as unknown as Booking[]) Object.assign(o.bookings.find((b) => b.id === row.id)!, row);
        for (const { version, ...row } of out) o.bookings.push({ ...row, seen: Math.max(1 + this.writes, version) + 1 });
        for (const row of undo.jobs) Object.assign(o.jobs.find((j) => j.id === row.id)!, { start_date: row.start_date, finish_date: row.finish_date });
      },
      {},
      false,
    );
  }

  // The job's own PATCH with `seen`: its dates, and the bookings with them.
  private dates(job: StubJob, body: Body): Answer {
    const o = this.ss.of();
    if (body.seen !== this.word(job.id)) return this.movedOn([job.id]);
    const shut = this.notOpen(job);
    if (shut) return shut;
    const start: string = body.start_date ?? job.start_date;
    const finish: string | null = body.finish_date ?? job.finish_date;
    if (finish !== null && finish < start) return { status: 400, data: { finish_date: ['The finish is before the start.'] } };
    const whole = body.start_date && body.finish_date && job.finish_date && body.start_date > job.start_date === body.finish_date > job.finish_date;
    const a = this.change([job.id], () => {
      const was = { start: job.start_date, finish: job.finish_date };
      let n = 0;
      if (whole) for (let d = was.start; d < start; d = plusDays(d, 1)) if (weekday(d) < 5) n += 1;
      for (const b of o.bookings.filter((x) => x.job_id === job.id)) {
        if (whole) Object.assign(b, { first_day: this.step(o, b.first_day, n, b), last_day: this.step(o, b.last_day, n, b) });
        else if (b.last_day === was.finish && finish) b.last_day = finish;
        if (b.first_day === was.start && !whole) b.first_day = start;
        if (finish && b.last_day > finish) b.last_day = finish;
        if (b.first_day < start) b.first_day = start;
      }
      o.bookings = o.bookings.filter((b) => b.first_day <= b.last_day);
      Object.assign(job, { start_date: start, finish_date: finish, planned_start: job.planned_start ?? start, planned_finish: job.planned_finish ?? finish });
    });
    return { status: 200, data: { id: job.id, job_number: job.job_number, project_id: job.project_id, schedule: a.data } };
  }

  // null: not one of these addresses.
  handle(method: string, path: string, body: Body): Answer | null {
    const o = this.ss.of();
    let m: RegExpMatchArray | null;
    if (path === '/schedule/bookings/' && method === 'POST') return this.add(body);
    if (path === '/schedule/later/' && method === 'POST') return this.later(body);
    if (path === '/schedule/restore/' && method === 'POST') return this.restore(body);
    if ((m = path.match(/^\/schedule\/bookings\/([^/]+)\/away\/$/)) && method === 'POST') {
      const b = o.bookings.find((x) => x.id === m![1]);
      return b ? this.away(b, body) : gone;
    }
    if ((m = path.match(/^\/schedule\/bookings\/([^/?]+)\/(?:\?seen=(\d+))?$/))) {
      const b = o.bookings.find((x) => x.id === m![1]);
      if (!b) return gone;
      if (method === 'PATCH') return this.patch(b, body);
      if (method !== 'DELETE') return null;
      if (!m[2]) return bad('seen', 'Say which version you saw.');
      if (Number(m[2]) !== b.seen) return no(409, 'schedule_moved_on', MOVED_ON, { booking: copy(b) });
      return this.change([b.job_id], () => (o.bookings = o.bookings.filter((x) => x !== b)));
    }
    if ((m = path.match(/^\/jobs\/([^/]+)\/$/)) && method === 'PATCH' && 'seen' in body) {
      const job = o.jobs.find((j) => j.id === m![1]);
      return job ? this.dates(job, body) : gone;
    }
    return null;
  }
}

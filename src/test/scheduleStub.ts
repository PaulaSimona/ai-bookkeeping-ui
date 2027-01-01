// A stand-in for the schedule's routes (CON-8a, con/con8a-schedule-data
// 9080755), for tests and pictures only: schedule_service.py (the window, the
// six kinds, what is asked), schedule_serializers.py (the answer's keys and
// bad_window), setup_views.py (days-off/) and settings/ with plan_by. It
// wraps the construction stand-in: every other address is answered there.
// `on = false` is an older server: 404, and no plan_by in the settings.
// `changing = true` is the server of CON-8b (scheduleChangesStub.ts).
import type { AskedJob, Booking, Conflict, ConflictKind, ScheduleCrew, ScheduleJob, ScheduleMachine } from '@/hooks/useSchedule';
import type { ConstructionStub, Answer } from './constructionStub';
import { ScheduleChanges } from './scheduleChangesStub';
import { plusDays, touches, weekday, worksOn, type Span } from '@/views/accounting/schedule/days';

export type StubBooking = Booking;
export interface StubJob extends ScheduleJob {
  project_id: string;
}
export interface ScheduleOrg {
  plan_by: string;
  crews: ScheduleCrew[];
  machines: ScheduleMachine[];
  jobs: StubJob[];
  bookings: Booking[];
  days_off: { id: string; day: string; name: string }[];
}

let seq = 0;
const uuid = (head: string) => `${head.padEnd(8, '0').slice(0, 8)}-0000-4000-8000-${String(++seq).padStart(12, '0')}`;
const KINDS: ConflictKind[] = ['crew_twice', 'machine_twice', 'machine_in_repair', 'job_no_crew', 'crew_nobody', 'crew_no_foreman'];
const refusal = (status: number, code: string, detail: string): Answer => ({ status, data: { code, detail } });

export class ScheduleStub {
  on = true;
  changing = false;
  changes = new ScheduleChanges(this);
  today = '2027-01-06';
  // Every request of the schedule's own: "GET /schedule/?from=…&days=…".
  sent: string[] = [];
  orgs: Record<string, ScheduleOrg> = {};

  constructor(
    private cs: ConstructionStub,
    private activeOrg: () => string | null,
  ) {}

  of(orgId = this.activeOrg() ?? 'org-1'): ScheduleOrg {
    this.orgs[orgId] ??= { plan_by: 'day', crews: [], machines: [], jobs: [], bookings: [], days_off: [] };
    return this.orgs[orgId];
  }

  crew(name: string, over: Partial<ScheduleCrew> = {}) {
    const crew = { id: uuid('c4e0'), name, active: true, people: 4, has_foreman: true, ...over };
    this.of().crews.push(crew);
    return crew;
  }
  machine(name: string, status: ScheduleMachine['status'] = 'available') {
    const machine = { id: uuid('3ac0'), name, status };
    this.of().machines.push(machine);
    return machine;
  }
  newId() {
    return uuid('b00c');
  }
  // A job in the window's shape.
  jobAnswer({ project_id: _, ...job }: StubJob): ScheduleJob {
    return this.changing ? { ...job, site_address: job.site_address ?? '', seen: this.changes.word(job.id) } : job;
  }
  // `crew`: booked from the start to the finish, as the first schedule does.
  job(name: string, start: string, finish: string | null, crew?: ScheduleCrew | null, over: Partial<StubJob> = {}) {
    const n = this.of().jobs.length + 1;
    const job: StubJob = {
      id: uuid('10b0'), project_id: uuid('9801'), job_number: `27-${String(n).padStart(3, '0')}`, job_name: name, start_date: start, finish_date: finish,
      planned_start: finish ? start : null, planned_finish: finish, status: 'open', closed_on: null, machines_to_place: [], ...over,
    };
    this.of().jobs.push(job);
    if (crew && finish) this.book(job, crew, start, finish);
    return job;
  }
  book(job: StubJob, who: ScheduleCrew | ScheduleMachine, first: string, last: string, over: Partial<Booking> = {}) {
    const machine = 'status' in who;
    const b: Booking = {
      id: uuid('b00c'), job_id: job.id, crew_id: machine ? null : who.id, machine_id: machine ? who.id : null, first_day: first, last_day: last,
      saturday: false, sunday: false, start_time: null, end_time: null, seen: 1, ...over,
    };
    this.of().bookings.push(b);
    return b;
  }
  dayOff(day: string, name: string) {
    const row = { id: uuid('0ff0'), day, name };
    this.of().days_off.push(row);
    return row;
  }

  private off(o: ScheduleOrg) {
    return new Map(o.days_off.map((d) => [d.day, d.name]));
  }

  // schedule_service.conflicts
  private conflicts(o: ScheduleOrg, span: Span): Conflict[] {
    const off = this.off(o);
    const first = span.from > this.today ? span.from : this.today;
    const calendar: string[] = [];
    for (let d = first; d <= span.to; d = plusDays(d, 1)) calendar.push(d);
    const out: Conflict[] = [];
    const add = (kind: ConflictKind, days: [string, string], ids: string[], who: Partial<Conflict>) =>
      out.push({ kind, crew_id: null, machine_id: null, job_id: null, first_day: days[0], last_day: days[1], booking_ids: ids, ...who });
    const plain = { first_day: '0000-01-01', last_day: '9999-12-31', saturday: false, sunday: false };
    const stretches = (days: string[]) => {
      const list: [string, string][] = [];
      for (const day of days) {
        const last = list[list.length - 1];
        if (last) {
          let between = plusDays(last[1], 1);
          while (between < day && !worksOn(plain, between, off)) between = plusDays(between, 1);
          if (between === day) {
            last[1] = day;
            continue;
          }
        }
        list.push([day, day]);
      }
      return list;
    };
    const hours = (b: Booking) => (o.plan_by === 'hour' && b.start_time ? [b.start_time, b.end_time!] : ['00:00', '24:00']);
    for (const what of [...o.crews, ...o.machines]) {
      const machine = 'status' in what;
      const mine = o.bookings.filter((b) => (machine ? b.machine_id : b.crew_id) === what.id);
      const who = machine ? { machine_id: what.id } : { crew_id: what.id };
      const groups = new Map<string, string[]>();
      const worked = calendar.filter((d) => mine.some((b) => worksOn(b, d, off)));
      for (const day of worked) {
        let group: string[] = [];
        let end = '';
        const close = () => {
          if (group.length > 1) {
            const key = [...group].sort().join();
            groups.set(key, [...(groups.get(key) ?? []), day]);
          }
        };
        for (const b of mine.filter((x) => worksOn(x, day, off)).sort((a, c) => hours(a)[0].localeCompare(hours(c)[0]) || a.id.localeCompare(c.id))) {
          const [s, e] = hours(b);
          if (group.length && s < end) {
            group.push(b.id);
            if (e > end) end = e;
          } else {
            close();
            group = [b.id];
            end = e;
          }
        }
        close();
      }
      for (const [key, days] of groups) for (const s of stretches(days)) add(machine ? 'machine_twice' : 'crew_twice', s, key.split(','), who);
      const kind = machine ? (what.status !== 'available' ? 'machine_in_repair' : null) : !what.people ? 'crew_nobody' : !what.has_foreman ? 'crew_no_foreman' : null;
      if (kind && worked.length) add(kind, [worked[0], worked[worked.length - 1]], mine.filter((b) => calendar.some((d) => worksOn(b, d, off))).map((b) => b.id).sort(), who);
    }
    for (const job of o.jobs) {
      if (job.status !== 'open' || !job.planned_start) continue;
      const mine = o.bookings.filter((b) => b.job_id === job.id);
      const days = calendar.filter(
        (d) => mine.some((b) => worksOn(b, d, off)) || (job.finish_date !== null && worksOn({ ...plain, first_day: job.start_date, last_day: job.finish_date }, d, off)),
      );
      for (const s of stretches(days.filter((d) => !mine.some((b) => b.crew_id && worksOn(b, d, off))))) add('job_no_crew', s, [], { job_id: job.id });
    }
    return out.sort((a, b) => a.first_day.localeCompare(b.first_day) || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind));
  }

  private window(params: Record<string, unknown>): Answer {
    const from = String(params.from ?? '');
    const days = Number(params.days);
    if (!/^20\d{2}-\d{2}-\d{2}$/.test(from) || !(days >= 1 && days <= 182)) return refusal(400, 'bad_window', 'Ask for a first day and 1 to 182 days.');
    const o = this.of();
    const span = { from, to: plusDays(from, days - 1) };
    const bookings = o.bookings
      .map((b) => {
        const job = o.jobs.find((j) => j.id === b.job_id)!;
        return job.status === 'closed' && job.closed_on! < b.last_day ? { ...b, last_day: job.closed_on! } : b;
      })
      .filter((b) => b.last_day >= b.first_day && touches(b.first_day, b.last_day, span));
    const without = o.jobs.filter((j) => j.status === 'open' && !j.planned_start);
    const why = (j: StubJob) =>
      j.finish_date === null || j.finish_date < this.today ? ('finish' as const) : (Date.parse(j.finish_date) - Date.parse(j.start_date)) / 86_400_000 >= 731 ? ('too_long' as const) : null;
    const asked = without.filter((j) => why(j)).map((j) => ({ job_id: j.id, job_number: j.job_number, job_name: j.job_name, ask: why(j) as AskedJob['ask'], ...({} as Partial<AskedJob>) }));
    // CON-8b: an open job past its finish is never silent.
    if (this.changing)
      for (const j of o.jobs.filter((x) => x.status === 'open' && x.planned_start && x.finish_date !== null && x.finish_date < this.today))
        asked.push({
          job_id: j.id, job_number: j.job_number, job_name: j.job_name, ask: 'past_finish', finish_date: j.finish_date!,
          booking_ids: o.bookings.filter((b) => b.job_id === j.id && b.last_day >= j.finish_date!).map((b) => b.id),
        });
    const soon = { from: this.today, to: plusDays(this.today, 27) };
    return {
      status: 200,
      data: JSON.parse(
        JSON.stringify({
          today: this.today, from: span.from, to: span.to, plan_by: o.plan_by,
          days_off: o.days_off.filter((d) => touches(d.day, d.day, span)).map(({ day, name }) => ({ day, name })),
          crews: o.crews.filter((c) => c.active || bookings.some((b) => b.crew_id === c.id)),
          machines: o.machines.filter((m) => m.status !== 'retired' || bookings.some((b) => b.machine_id === m.id)),
          jobs: o.jobs
            .filter((j) => touches(j.start_date, j.status === 'closed' ? j.closed_on : j.finish_date, span) || bookings.some((b) => b.job_id === j.id))
            .map((j) => this.jobAnswer(j)),
          bookings,
          conflicts: this.conflicts(o, span),
          ahead: this.conflicts(o, soon).map(({ kind, first_day, last_day }) => ({ kind, first_day, last_day })),
          asked,
          first: { without: without.length, ready: without.length - asked.filter((a) => a.ask !== 'past_finish').length },
        }),
      ),
    };
  }

  // null: not one of the schedule's addresses.
  handle(method: string, url: string, body: Record<string, unknown> = {}, params: Record<string, unknown> = {}): Answer | null {
    const path = url.replace(/^\/api\/accounting\/construction/, '');
    if (path === '/settings/') {
      const plan = body.plan_by;
      if (this.on && method === 'PATCH' && 'plan_by' in body && plan !== 'day' && plan !== 'hour') return { status: 400, data: { plan_by: ['Not a valid choice.'] } };
      const a = this.cs.handle(method, url, body, params);
      if (!this.on || a.status !== 200 || this.cs.orgs[this.activeOrg() ?? 'org-1']?.role !== 'owner') return a;
      if (method === 'PATCH' && typeof plan === 'string') this.of().plan_by = plan;
      return { status: 200, data: { ...(a.data as object), plan_by: this.of().plan_by, today: this.today } };
    }
    const jobsOwn = this.changing && method === 'PATCH' && /^\/jobs\/[^/]+\/$/.test(path);
    if (!/^\/(schedule|days-off)\//.test(path) && !jobsOwn) return null;
    const q = new URLSearchParams(params as Record<string, string>).toString();
    this.sent.push(`${method} ${path}${q ? `?${q}` : ''}`);
    if (!this.on) return { status: 404, data: { detail: 'Not found.' } };
    const org = this.cs.orgs[this.activeOrg() ?? 'org-1'];
    if (org?.role !== 'owner' || !org.settings?.enabled) return { status: 403, data: { detail: 'Only the organization owner can use construction setup.' } };
    const o = this.of();
    const change = this.changing ? this.changes.handle(method, path, body) : null;
    if (change) return change;
    let m: RegExpMatchArray | null;
    if (path === '/schedule/' && method === 'GET') return this.window(params);
    if (path === '/schedule/first/' && method === 'POST') {
      const { asked } = this.window({ from: this.today, days: 1 }).data as { asked: { job_id: string }[] };
      const ready = o.jobs.filter((j) => j.status === 'open' && !j.planned_start && !asked.some((a) => a.job_id === j.id));
      ready.forEach((j) => Object.assign(j, { planned_start: j.start_date, planned_finish: j.finish_date }));
      return { status: 200, data: { made: ready.length, more: false } };
    }
    if ((m = path.match(/^\/schedule\/jobs\/([^/]+)\/machines-not-needed\/$/)) && method === 'POST') {
      const job = o.jobs.find((j) => j.id === m![1]);
      if (!job) return refusal(404, 'not_found', 'Not found.');
      if (job.status !== 'open') return refusal(409, 'job_not_open', 'Only an open job can be changed this way.');
      job.machines_to_place = [];
      return { status: 200, data: { job_id: job.id, machines_to_place: [] } };
    }
    if (path === '/days-off/' && method === 'GET') {
      const results = [...o.days_off].sort((a, b) => a.day.localeCompare(b.day));
      return { status: 200, data: { count: results.length, next: null, previous: null, results } };
    }
    if (path === '/days-off/' && method === 'POST') {
      const errors: Record<string, string[]> = {};
      const day = String(body.day ?? '');
      const name = String(body.name ?? '').trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(weekday(day))) errors.day = ['Date has wrong format. Use one of these formats instead: YYYY-MM-DD.'];
      if (!name) errors.name = ['This field may not be blank.'];
      if (Object.keys(errors).length) return { status: 400, data: errors };
      if (o.days_off.length >= 500) return refusal(409, 'day_off_limit', 'At most 500 days.');
      if (o.days_off.some((d) => d.day === day)) return refusal(409, 'day_off_taken', 'This day is on the list already.');
      return { status: 201, data: this.dayOff(day, name) };
    }
    if ((m = path.match(/^\/days-off\/([^/]+)\/$/)) && method === 'DELETE') {
      const i = o.days_off.findIndex((d) => d.id === m![1]);
      if (i < 0) return refusal(404, 'not_found', 'Not found.');
      o.days_off.splice(i, 1);
      return { status: 204, data: '' };
    }
    return { status: 404, data: { detail: 'Not found.' } };
  }
}

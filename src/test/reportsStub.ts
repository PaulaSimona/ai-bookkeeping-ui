// A stand-in for CON-6's owner routes of the daily report and CON-5's
// foreman's link (CON-6O tests only). Answers, codes and words copied from the
// backend: origin/con/con6-daily-report 4f08043 — construction/office_report_views.py
// (the routes, gate → body → service), report_serializers.py (ReportInput's
// keys, owner_report, owner_day, owner_history_row, the fixed problem words),
// report_service.py (store's order of checks, WORDS, PROBLEM_WORDS,
// page_of_days, day_states, report_counts, reported_to_date, costs,
// hours_words) and calc.py (person_day_share: the split of the WHOLE day, this
// report's share by its hours; spread_by_crew_hours) — and origin/main's
// link_views.py / link_service.py (the link's answer, 503
// links_not_configured, 404 no_link, 409 person_inactive).
//
// CON-6R: AM-556 A 1 (CON-7C, built in another tab; its report wins where a key
// differs): a row of `items` carries `workers` (whole, 1 to 60) and
// `hours_each` (0.01 to 24.00), or `crew_hours`; both kinds in one row, or one
// of the pair alone: 400 at that row, "Send people and hours each, or the
// total."; crew_hours = workers × hours_each, made here. The answers give each
// row's workers and hours_each (null when not sent); the days give each
// report's people_count and people_hours. C 1: POST persons/<id>/link/email/.
//
// It shares the businesses with ConstructionStub (people, rates, crews,
// equipment) and the jobs with JobsStub. Amounts are computed here only so
// the screens have the server's strings to show; the screens never compute.
import type { Answer, StubOrg } from './constructionStub';
import type { JobsStub, StubJob } from './jobsStub';

type Body = Record<string, unknown>;
const refusal = (status: number, code: string, detail: string, extra: Body = {}): Answer => ({ status, data: { code, detail, ...extra } });
const notFound = () => refusal(404, 'not_found', 'Not found.');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DEC = /^\d+(\.\d+)?$/;

export const REPORT_WORDS = {
  job_not_open: 'Only an open job takes a daily report. Reopen it first.',
  job_has_no_crew: 'Choose a crew for this job first.',
  day_out_of_range: "A report is for a day from the job's start to today.",
  report_exists: 'A report for this crew, job and day was already sent. You can correct it with your numbers.',
  report_changed: 'This report was corrected in the meantime. Check the report that counts now.',
  correction_keeps_day: 'A correction is for the job and the day of the report it corrects.',
  quantity_over: 'This is more than the job has. Is it extra work?',
  invalid_report: 'The report has problems. Nothing was stored.',
} as const;
export const PROBLEM_WORDS = { not_found: 'Not found.', not_active: 'This person is not active.', retired: 'This equipment is retired.', twice: 'This is named twice in the report.' } as const;
export const LINK_WORDS = {
  links_not_configured: "Foremen's links are not set up yet.",
  no_link: 'This person has no link.',
  person_inactive: 'This person is not active. Only an active person gets a link.',
} as const;
export const LINK_ADDRESS = 'https://www.ai-bookkeeping.ai/f';
const REPORT_KEYS = ['job_id', 'day', 'client_key', 'replaces', 'no_work', 'no_work_reason', 'no_work_note', 'note', 'confirm_more', 'confirm_other_crew', 'items', 'people', 'machines'];
const ITEM_KEYS = ['job_item_id', 'quantity', 'crew_hours', 'workers', 'hours_each'];
export const PAIR_WORDS = { pair: 'Send people and hours each, or the total.' } as const;
const PERSON_KEYS = ['person_id', 'hours'];
const MACHINE_KEYS = ['machine_id', 'job_item_id', 'hours'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export interface StubReport {
  id: string;
  job_id: string;
  crew_id: string;
  day: string;
  no_work: boolean;
  no_work_reason: string;
  no_work_note: string;
  note: string;
  more_than_job: boolean;
  replaces: string | null;
  client_key: string;
  filled_by_kind: 'foreman_link' | 'owner';
  filled_by_person: string | null;
  for_person: string | null;
  sent_at: string;
  items: { job_item_id: string | null; quantity: string; crew_hours: string; workers?: number | null; hours_each?: string | null }[];
  people: { person_id: string; name: string; hours: string; rate: string | null }[];
  machines: { machine_id: string; name: string; ownership: string; job_item_id: string | null; hours: string; rate: string | null }[];
}
interface StubLink { id: string; person_id: string; secret: string; created_at: string; cancelled: boolean }
export interface ReportsOrg {
  reports: StubReport[];
  // job|crew|day → the report that counts now.
  current: Record<string, string>;
  links: StubLink[];
}

let n = 0;
// Real UUIDs (ReportInput's UUIDField refuses anything else): the prefix as hex digits.
const rid = (prefix: string) => `${[...prefix].map((c) => (c.charCodeAt(0) % 16).toString(16)).join('').padEnd(8, '0').slice(0, 8)}-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const addDay = (iso: string, days: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};
const weekdayOf = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};
const isWeekday = (iso: string) => ![0, 6].includes(weekdayOf(iso));
const f2 = (v: number) => (Math.round(v * 100 + Number.EPSILON * 100) / 100).toFixed(2);
const f3 = (v: number) => (Math.round(v * 1000) / 1000).toFixed(3);
const hoursWords = (v: number) => f2(v).replace(/0+$/, '').replace(/\.$/, '') || '0';

export class ReportsStub {
  data: Record<string, ReportsOrg> = {};
  calls: [string, string, unknown, string | null][] = [];
  // FIELD_LINK_KEY set on the server (false: 503 links_not_configured).
  linksOn = true;
  // The company's day (business_date): the settings' day unless a test sets
  // its own; and the moment of a store.
  private ownToday: string | null = null;
  get today(): string {
    return this.ownToday ?? (this.js.cs as unknown as { today?: string }).today ?? '2026-12-29';
  }
  set today(day: string) {
    this.ownToday = day;
  }
  now = '2026-12-29T21:51:57.178308+00:00';

  constructor(
    public js: JobsStub,
    private activeOrg: () => string | null,
  ) {
    // CON-6 (AM-532 H) on CON-4's owner answer: reported to date per item, the counts.
    js.ownerExtra = (orgId, job) => ({ reported: this.reportedToDate(orgId, job.id), reports: this.counts(orgId, job) });
  }

  of(orgId: string): ReportsOrg {
    if (!this.data[orgId]) this.data[orgId] = { reports: [], current: {}, links: [] };
    return this.data[orgId];
  }

  private gate() {
    return this.js.es.gate(['owner']);
  }

  // ── Which reports count now ────────────────────────────────────────────────
  isCurrent(orgId: string, r: StubReport) {
    return this.of(orgId).current[`${r.job_id}|${r.crew_id}|${r.day}`] === r.id;
  }
  currentOf(orgId: string, where: (r: StubReport) => boolean) {
    return this.of(orgId).reports.filter((r) => this.isCurrent(orgId, r) && where(r));
  }
  reportedToDate(orgId: string, jobId: string, exclude?: string): Record<string, number> {
    const out: Record<string, number> = {};
    for (const r of this.currentOf(orgId, (x) => x.job_id === jobId && x.id !== exclude)) {
      for (const i of r.items) if (i.job_item_id) out[i.job_item_id] = (out[i.job_item_id] ?? 0) + Number(i.quantity);
    }
    return out;
  }
  dayStates(orgId: string, jobId: string) {
    const found: Record<string, { state: 'sent' | 'no_work'; reports: StubReport[] }> = {};
    const rows = this.currentOf(orgId, (r) => r.job_id === jobId).sort((a, b) => (a.day + a.sent_at + a.id < b.day + b.sent_at + b.id ? -1 : 1));
    for (const r of rows) {
      const e = (found[r.day] ??= { state: 'no_work', reports: [] });
      e.reports.push(r);
      if (!r.no_work) e.state = 'sent';
    }
    return found;
  }
  counts(orgId: string, job: StubJob) {
    const states = this.dayStates(orgId, job.id);
    let end = addDay(this.today, -1);
    if (job.closed_on && job.closed_on < end) end = job.closed_on;
    const inRange = Object.entries(states).filter(([d]) => d >= job.start_date && d <= this.today);
    let missing = 0;
    for (let d = job.start_date; d <= end; d = addDay(d, 1)) if (isWeekday(d) && !states[d]) missing += 1;
    return { sent: inRange.filter(([, v]) => v.state === 'sent').length, no_work: inRange.filter(([, v]) => v.state === 'no_work').length, missing };
  }
  pageOfDays(job: StubJob, page: number) {
    const last = job.closed_on && job.closed_on < this.today ? job.closed_on : this.today;
    if (last < job.start_date) return { days: [] as string[], pages: 1 };
    let total = 0;
    for (let d = job.start_date; d <= last; d = addDay(d, 1)) total += 1;
    const pages = Math.max(1, Math.ceil(total / 60));
    const top = addDay(last, -(page - 1) * 60);
    const days = Array.from({ length: 60 }, (_, k) => addDay(top, -k)).filter((d) => d >= job.start_date && d <= last);
    return { days, pages };
  }

  // ── Answers ────────────────────────────────────────────────────────────────
  private filled(r: StubReport) {
    return { filled_by_kind: r.filled_by_kind, filled_by_person: r.filled_by_person, for_person: r.for_person, sent_at: r.sent_at };
  }
  private crewLabel(o: StubOrg, crewId: string) {
    return o.crews.find((c) => c.id === crewId)?.name ?? '';
  }
  history(orgId: string, r: StubReport) {
    const d = this.of(orgId);
    // Every version of the day, newest first (report_service.history: the chain).
    const chain: StubReport[] = [];
    const latest = d.reports.find((x) => x.id === d.current[`${r.job_id}|${r.crew_id}|${r.day}`]) ?? r;
    let at: StubReport | undefined = latest;
    while (at) {
      chain.push(at);
      const prev: string | null = at.replaces;
      at = prev ? d.reports.find((x) => x.id === prev) : undefined;
    }
    return chain.map((x) => ({ id: x.id, replaces: x.replaces, no_work: x.no_work, ...this.filled(x) }));
  }
  ownerReport(orgId: string, r: StubReport) {
    const o = this.js.cs.orgs[orgId];
    const job = this.js.of(orgId).jobs.find((j) => j.id === r.job_id)!;
    const settings = { ot: 8, dt: 12, m1: 1.5, m2: 2 };
    const missing: string[] = [];
    // The person's WHOLE day: the hours of every current report of that day.
    const whole = (personId: string) =>
      this.currentOf(orgId, (x) => x.day === r.day && x.id !== r.id).reduce((s, x) => s + x.people.filter((p) => p.person_id === personId).reduce((t, p) => t + Number(p.hours), 0), 0);
    const people = r.people.map((p) => {
      const h = Number(p.hours);
      const w = h + (this.isCurrent(orgId, r) ? whole(p.person_id) : 0);
      const base = { person_id: p.person_id, name: p.name, hours: f2(h), whole_day_hours: f2(w) };
      if (p.rate === null) {
        missing.push(p.name);
        return { ...base, regular: null, overtime: null, double: null, rate: null, cost_by_rates: null, amount: 0 };
      }
      const reg = Math.min(w, settings.ot);
      const ot = Math.min(Math.max(w - settings.ot, 0), settings.dt - settings.ot);
      const dt = Math.max(w - settings.dt, 0);
      const share = h === 0 ? 0 : h / w;
      const amount = Number(f2(Number(p.rate) * (reg + ot * settings.m1 + dt * settings.m2) * share));
      return { ...base, regular: f2(reg * share), overtime: f2(ot * share), double: f2(dt * share), rate: p.rate, cost_by_rates: f2(amount), amount };
    });
    const labour = people.reduce((s, p) => s + p.amount, 0);
    const machines = r.machines.map((m) => {
      if (m.rate === null) missing.push(m.name);
      const value = m.rate === null ? null : f2(Number(m.rate) * Number(m.hours));
      return { machine_id: m.machine_id, name: m.name, ownership: m.ownership, job_item_id: m.job_item_id, hours: f2(Number(m.hours)), rate: m.rate, cost_by_rates: m.ownership === 'owned' ? value : null, expected: m.ownership === 'rented' ? value : null };
    });
    const equipment = machines.reduce((s, m) => s + (m.cost_by_rates ? Number(m.cost_by_rates) : 0), 0);
    // Per item (formula 19): the labour by crew hours, the last item with hours takes the cents left.
    const desc = (id: string | null) => (id ? String(job.items.find((i) => i.id === id)?.description ?? '') : 'No item');
    const entries = new Map<string | null, { row: StubReport['items'][number] | null; labour: number; equipment: number }>();
    for (const i of r.items) entries.set(i.job_item_id, { row: i, labour: 0, equipment: 0 });
    const hoursSum = r.items.reduce((s, i) => s + Number(i.crew_hours), 0);
    if (hoursSum === 0) {
      if (labour !== 0) entries.set(null, { ...(entries.get(null) ?? { row: null, labour: 0, equipment: 0 }), labour });
    } else {
      let left = labour;
      const withHours = r.items.filter((i) => Number(i.crew_hours) > 0);
      withHours.forEach((i, k) => {
        const part = k === withHours.length - 1 ? Number(f2(left)) : Number(f2((labour * Number(i.crew_hours)) / hoursSum));
        left -= part;
        entries.get(i.job_item_id)!.labour = part;
      });
    }
    for (const m of machines) {
      if (!m.cost_by_rates) continue;
      const e = entries.get(m.job_item_id) ?? { row: null, labour: 0, equipment: 0 };
      e.equipment += Number(m.cost_by_rates);
      entries.set(m.job_item_id, e);
    }
    return {
      id: r.id, job_id: r.job_id, job_number: job.job_number, crew: { id: r.crew_id, label: this.crewLabel(o, r.crew_id) }, day: r.day,
      no_work: r.no_work, no_work_reason: r.no_work_reason || null, no_work_note: r.no_work_note, note: r.note, more_than_job: r.more_than_job,
      replaces: r.replaces, current: this.isCurrent(orgId, r), client_key: r.client_key, ...this.filled(r),
      overtime_numbers: { ot_multiplier: '1.50', dt_multiplier: '2.00', ot_after_day_hours: '8.00', dt_after_day_hours: '12.00', ot_after_week_hours: '40.00' },
      items: [...entries.entries()].map(([key, e]) => ({
        job_item_id: key, description: desc(key), quantity: f3(e.row ? Number(e.row.quantity) : 0), crew_hours: f2(e.row ? Number(e.row.crew_hours) : 0),
        workers: e.row?.workers ?? null, hours_each: e.row?.hours_each != null ? f2(Number(e.row.hours_each)) : null,
        labour_cost_by_rates: f2(e.labour), equipment_cost_by_rates: f2(e.equipment),
      })),
      people: people.map(({ amount: _a, ...p }) => p),
      machines,
      crew_hours: f2(r.items.reduce((s, i) => s + Number(i.crew_hours), 0)),
      people_hours: f2(r.people.reduce((s, p) => s + Number(p.hours), 0)),
      cost_by_rates: { labour: f2(labour), equipment: f2(equipment), total: f2(labour + equipment) },
      rate_missing: [...new Set(missing)].sort(),
      history: this.history(orgId, r),
    };
  }
  ownerDay(orgId: string, day: string, state: string | null, reports: StubReport[]) {
    const o = this.js.cs.orgs[orgId];
    return {
      day, weekday: WEEKDAYS[weekdayOf(day)], state,
      reports: reports.map((r) => ({
        id: r.id, crew: { id: r.crew_id, label: this.crewLabel(o, r.crew_id) }, no_work: r.no_work, more_than_job: r.more_than_job, corrected: r.replaces !== null, ...this.filled(r),
        people_count: r.people.filter((p) => Number(p.hours) > 0).length, people_hours: f2(r.people.reduce((s, p) => s + Number(p.hours), 0)),
      })),
    };
  }

  // ── Seeding (a foreman's report as the phone sends it, or the office's) ────
  rateOn(list: { owner: string; rate: string; effective_from: string }[], owner: string, day: string): string | null {
    const rows = list.filter((x) => x.owner === owner && x.effective_from <= day).sort((a, b) => (a.effective_from < b.effective_from ? 1 : -1));
    return rows[0]?.rate ?? null;
  }
  seed(orgId: string, job: StubJob, over: Omit<Partial<StubReport>, 'people' | 'machines'> & { people?: { person_id: string; hours: string }[]; machines?: { machine_id: string; job_item_id?: string | null; hours: string }[] } = {}) {
    const o = this.js.cs.orgs[orgId];
    const d = this.of(orgId);
    const day = over.day ?? this.today;
    const foreman = o.persons.find((p) => p.id === job.foreman_id);
    const r: StubReport = {
      id: rid('rep0'), job_id: job.id, crew_id: job.crew_id!, day, no_work: false, no_work_reason: '', no_work_note: '', note: '', more_than_job: false,
      replaces: null, client_key: rid('key0'), filled_by_kind: 'foreman_link', filled_by_person: foreman?.full_name ?? null, for_person: foreman?.full_name ?? null,
      sent_at: this.now, items: [], ...over,
      people: (over.people ?? []).map((p) => ({ person_id: p.person_id, name: o.persons.find((x) => x.id === p.person_id)!.full_name, hours: p.hours, rate: this.rateOn(o.personRates, p.person_id, day) })),
      machines: (over.machines ?? []).map((m) => {
        const mm = o.machines.find((x) => x.id === m.machine_id)!;
        return { machine_id: mm.id, name: mm.name, ownership: mm.ownership, job_item_id: m.job_item_id ?? null, hours: m.hours, rate: this.rateOn(o.machineRates, mm.id, day) };
      }),
    };
    d.reports.push(r);
    d.current[`${r.job_id}|${r.crew_id}|${r.day}`] = r.id;
    return r;
  }

  // ── The routes ─────────────────────────────────────────────────────────────
  handle(method: string, url: string, body?: unknown, params?: Body): Answer | null {
    const path = url.replace(/^\/api\/accounting/, '').replace(/\?.*$/, '');
    let m: RegExpMatchArray | null;
    const log = () => this.calls.push([method, path, method === 'GET' ? params ?? {} : body ?? {}, this.activeOrg()]);
    if ((m = path.match(/^\/construction\/jobs\/([^/]+)\/reports\/$/)) && method === 'GET') {
      log();
      const g = this.gate();
      if ('status' in g) return g;
      const job = this.js.of(g.id).jobs.find((j) => j.id === m![1]);
      if (!job) return notFound();
      const page = Number(params?.page ?? 1);
      if (!Number.isInteger(page) || page < 1 || page > 10000) return refusal(400, 'invalid', 'The filter has problems.', { problems: [{ place: 'report', field: 'page', code: 'invalid', detail: 'Not valid.' }] });
      const { days, pages } = this.pageOfDays(job, page);
      const states = this.dayStates(g.id, job.id);
      return {
        status: 200,
        data: {
          job_id: job.id, job_number: job.job_number, today: this.today, offer_day: this.today, start_date: job.start_date, page, pages,
          reports: this.counts(g.id, job),
          days: days.map((d) => (states[d] ? this.ownerDay(g.id, d, states[d].state, states[d].reports) : this.ownerDay(g.id, d, isWeekday(d) ? 'missing' : null, []))),
        },
      };
    }
    if ((m = path.match(/^\/construction\/reports\/([^/]+)\/$/)) && method === 'GET') {
      log();
      const g = this.gate();
      if ('status' in g) return g;
      const r = this.of(g.id).reports.find((x) => x.id === m![1]);
      return r ? { status: 200, data: this.ownerReport(g.id, r) } : notFound();
    }
    if (path === '/construction/reports/' && method === 'POST') {
      log();
      return this.store((body ?? {}) as Body);
    }
    if ((m = path.match(/^\/construction\/persons\/([^/]+)\/link\/$/))) {
      log();
      return this.link(method, m[1]);
    }
    if ((m = path.match(/^\/construction\/persons\/([^/]+)\/link\/email\/$/))) {
      log();
      return this.linkEmail(method, m[1], body);
    }
    return null;
  }

  // report_service.store, in its order.
  store(b: Body): Answer {
    const g = this.gate();
    if ('status' in g) return g;
    const orgId = g.id;
    const o = g.org;
    const d = this.of(orgId);
    // ReportInput: unknown keys, types, then validate().
    const problems: Body[] = [];
    const prob = (place: string, field: string, code: string, detail: string) => problems.push({ place, field, code, detail });
    for (const k of Object.keys(b)) if (!REPORT_KEYS.includes(k)) prob('report', k, 'invalid', 'This field is not part of the body.');
    for (const k of ['job_id', 'client_key']) if (typeof b[k] !== 'string' || !UUID.test(b[k] as string)) prob('report', k, b[k] === undefined ? 'required' : 'invalid', b[k] === undefined ? 'This field is required.' : 'Not valid.');
    if (typeof b.day !== 'string' || !DAY.test(b.day)) prob('report', 'day', 'invalid', 'Not a valid date.');
    if (b.replaces !== undefined && b.replaces !== null && (typeof b.replaces !== 'string' || !UUID.test(b.replaces))) prob('report', 'replaces', 'invalid', 'Not valid.');
    const rows = (key: string, keys: string[], place: string, max: number) => {
      const list = (b[key] ?? []) as Body[];
      if (!Array.isArray(list)) return prob('report', key, 'not_a_list', 'Must be a list.');
      if (list.length > max) prob('report', key, 'max_length', 'Too long.');
      list.forEach((row, k) => {
        for (const x of Object.keys(row)) if (!keys.includes(x)) prob(`${place} ${k + 1}`, x, 'invalid', 'This field is not part of the body.');
        for (const x of ['quantity', 'crew_hours', 'hours', 'hours_each']) {
          if (!keys.includes(x) || row[x] === undefined) continue;
          if (typeof row[x] !== 'string' || !DEC.test(row[x] as string)) prob(`${place} ${k + 1}`, x, 'invalid', 'Not valid.');
          else if ((x === 'hours' || x === 'hours_each') && Number(row[x]) > 24) prob(`${place} ${k + 1}`, x, 'max_value', 'Too large.');
          else if (x === 'hours_each' && (Number(row[x]) < 0.01 || !/^\d+(\.\d{1,2})?$/.test(row[x] as string))) prob(`${place} ${k + 1}`, x, 'invalid', 'Not valid.');
        }
        if (key === 'items') {
          const hasW = row.workers !== undefined && row.workers !== null;
          const hasE = row.hours_each !== undefined && row.hours_each !== null;
          if (hasW && (!Number.isInteger(row.workers) || (row.workers as number) < 1 || (row.workers as number) > 60)) prob(`${place} ${k + 1}`, 'workers', 'invalid', 'Not valid.');
          if (hasW !== hasE || ((hasW || hasE) && row.crew_hours !== undefined)) prob(`${place} ${k + 1}`, 'crew_hours', 'pair', PAIR_WORDS.pair);
        }
      });
    };
    rows('items', ITEM_KEYS, 'item', 200);
    rows('people', PERSON_KEYS, 'person', 60);
    rows('machines', MACHINE_KEYS, 'equipment', 60);
    const noWork = b.no_work === true;
    if (!problems.length) {
      if (noWork) {
        if (!b.no_work_reason) prob('report', 'no_work_reason', 'invalid', 'Say why there was no work.');
        else if (((b.items ?? []) as unknown[]).length || ((b.people ?? []) as unknown[]).length || ((b.machines ?? []) as unknown[]).length) prob('report', 'no_work', 'invalid', 'A day without work has no hours, quantities or equipment.');
      } else if (b.no_work_reason || b.no_work_note) prob('report', 'no_work_reason', 'invalid', 'Only a day without work has a reason.');
    }
    if (problems.length) return refusal(400, 'invalid_report', REPORT_WORDS.invalid_report, { problems });

    const stored = d.reports.find((r) => r.client_key === b.client_key);
    if (stored) return { status: 200, data: this.ownerReport(orgId, stored) };
    const job = this.js.of(orgId).jobs.find((j) => j.id === b.job_id);
    if (!job) return notFound();
    if (job.status !== 'open') return refusal(409, 'job_not_open', REPORT_WORDS.job_not_open);
    const day = b.day as string;
    let replaced: StubReport | undefined;
    let crewId: string;
    if (b.replaces) {
      replaced = d.reports.find((r) => r.id === b.replaces);
      if (!replaced) return notFound();
      if (replaced.job_id !== job.id || replaced.day !== day) return refusal(400, 'correction_keeps_day', REPORT_WORDS.correction_keeps_day);
      crewId = replaced.crew_id;
    } else {
      if (!job.crew_id) return refusal(409, 'job_has_no_crew', REPORT_WORDS.job_has_no_crew);
      crewId = job.crew_id;
      if (day > this.today || day < job.start_date) return refusal(400, 'day_out_of_range', REPORT_WORDS.day_out_of_range);
    }
    const key = `${job.id}|${crewId}|${day}`;
    const currentId = d.current[key];
    const current = currentId ? d.reports.find((r) => r.id === currentId) : undefined;
    if (!replaced && current) return refusal(409, 'report_exists', REPORT_WORDS.report_exists, { report: this.ownerReport(orgId, current) });
    if (replaced && currentId !== replaced.id) return refusal(409, 'report_changed', REPORT_WORDS.report_changed, { report: this.ownerReport(orgId, current ?? replaced) });

    // _check_rows (the owner: a problem at its place).
    const keptPeople = new Set(replaced?.people.map((p) => p.person_id) ?? []);
    const keptMachines = new Set(replaced?.machines.map((m) => m.machine_id) ?? []);
    const jobItems = new Map(job.items.map((i) => [String(i.id), i]));
    const out: Body[] = [];
    const items: StubReport['items'] = [];
    const seenItems = new Set<string | null>();
    ((b.items ?? []) as Body[]).forEach((row, k) => {
      const itemId = (row.job_item_id ?? null) as string | null;
      if (itemId !== null && !jobItems.has(itemId)) return void out.push({ place: `item ${k + 1}`, field: 'job_item_id', code: 'not_found', detail: PROBLEM_WORDS.not_found });
      if (seenItems.has(itemId)) return void out.push({ place: `item ${k + 1}`, field: 'job_item_id', code: 'twice', detail: PROBLEM_WORDS.twice });
      seenItems.add(itemId);
      // AM-556 A 1: crew_hours = workers × hours_each, made here, exact (hundredths).
      const pair = row.workers != null ? { workers: row.workers as number, hours_each: String(row.hours_each) } : null;
      const crew = pair ? f2((pair.workers * Math.round(Number(pair.hours_each) * 100)) / 100) : String(row.crew_hours ?? '0');
      items.push({ job_item_id: itemId, quantity: String(row.quantity ?? '0'), crew_hours: crew, workers: pair?.workers ?? null, hours_each: pair?.hours_each ?? null });
    });
    const people: StubReport['people'] = [];
    const seenPeople = new Set<string>();
    ((b.people ?? []) as Body[]).forEach((row, k) => {
      const p = o.persons.find((x) => x.id === row.person_id);
      if (!p || (!p.active && !keptPeople.has(p.id))) return void out.push({ place: `person ${k + 1}`, field: 'person_id', code: p ? 'not_active' : 'not_found', detail: p ? PROBLEM_WORDS.not_active : PROBLEM_WORDS.not_found });
      if (seenPeople.has(p.id)) return void out.push({ place: `person ${k + 1}`, field: 'person_id', code: 'twice', detail: PROBLEM_WORDS.twice });
      seenPeople.add(p.id);
      people.push({ person_id: p.id, name: p.full_name, hours: String(row.hours), rate: this.rateOn(o.personRates, p.id, day) });
    });
    const machines: StubReport['machines'] = [];
    const seenMachines = new Set<string>();
    ((b.machines ?? []) as Body[]).forEach((row, k) => {
      const mm = o.machines.find((x) => x.id === row.machine_id);
      if (!mm || (mm.status === 'retired' && !keptMachines.has(mm.id))) return void out.push({ place: `equipment ${k + 1}`, field: 'machine_id', code: mm ? 'retired' : 'not_found', detail: mm ? PROBLEM_WORDS.retired : PROBLEM_WORDS.not_found });
      const itemId = (row.job_item_id ?? null) as string | null;
      if (itemId !== null && !jobItems.has(itemId)) return void out.push({ place: `equipment ${k + 1}`, field: 'job_item_id', code: 'not_found', detail: PROBLEM_WORDS.not_found });
      const k2 = `${mm.id}|${itemId}`;
      if (seenMachines.has(k2)) return void out.push({ place: `equipment ${k + 1}`, field: 'machine_id', code: 'twice', detail: PROBLEM_WORDS.twice });
      seenMachines.add(k2);
      machines.push({ machine_id: mm.id, name: mm.name, ownership: mm.ownership, job_item_id: itemId, hours: String(row.hours), rate: this.rateOn(o.machineRates, mm.id, day) });
    });
    if (out.length) return refusal(400, 'invalid_report', REPORT_WORDS.invalid_report, { problems: out });
    // _check_day_hours: at most 24 h a person over the day's current reports.
    const dayProblems: Body[] = [];
    people.forEach((p, k) => {
      const before = this.currentOf(orgId, (x) => x.day === day && x.id !== replaced?.id).reduce((s, x) => s + x.people.filter((y) => y.person_id === p.person_id).reduce((t, y) => t + Number(y.hours), 0), 0);
      if (before + Number(p.hours) > 24) dayProblems.push({ place: `person ${k + 1}`, field: 'hours', code: 'hours_over_day', detail: `${p.name} already has ${hoursWords(before)} h that day.` });
    });
    if (dayProblems.length) return refusal(400, 'invalid_report', REPORT_WORDS.invalid_report, { problems: dayProblems });
    // _check_quantities.
    const toDate = this.reportedToDate(orgId, job.id, replaced?.id);
    const over = items
      .filter((i) => i.job_item_id && (toDate[i.job_item_id] ?? 0) + Number(i.quantity) > Number(jobItems.get(i.job_item_id)!.quantity))
      .map((i) => {
        const ji = jobItems.get(i.job_item_id!)!;
        return { job_item_id: i.job_item_id, description: ji.description, unit: ji.unit, quantity: f3(Number(ji.quantity)), to_date: f3(toDate[i.job_item_id!] ?? 0), today: f3(Number(i.quantity)) };
      });
    if (over.length && b.confirm_more !== true) return refusal(409, 'quantity_over', REPORT_WORDS.quantity_over, { items: over });
    const foreman = o.persons.find((p) => p.id === job.foreman_id);
    const r: StubReport = {
      id: rid('rep0'), job_id: job.id, crew_id: crewId, day, no_work: noWork, no_work_reason: noWork ? String(b.no_work_reason) : '', no_work_note: noWork ? String(b.no_work_note ?? '') : '',
      note: String(b.note ?? ''), more_than_job: over.length > 0, replaces: replaced?.id ?? null, client_key: b.client_key as string, filled_by_kind: 'owner', filled_by_person: null,
      for_person: replaced ? replaced.for_person : foreman?.full_name ?? null, sent_at: this.now, items, people, machines,
    };
    d.reports.push(r);
    d.current[key] = r.id;
    return { status: 201, data: this.ownerReport(orgId, r) };
  }

  // link_views.PersonLinkView.
  link(method: string, personId: string): Answer {
    const g = this.gate();
    if ('status' in g) return g;
    if (!this.linksOn) return refusal(503, 'links_not_configured', LINK_WORDS.links_not_configured);
    const person = g.org.persons.find((p) => p.id === personId);
    if (!person) return notFound();
    const d = this.of(g.id);
    const live = d.links.find((l) => l.person_id === personId && !l.cancelled);
    const answer = (l: StubLink) => {
      const opens = person.active && this.js.of(g.id).jobs.some((j) => j.status === 'open' && j.foreman_id === personId);
      return { link: `${LINK_ADDRESS}#${l.secret}`, created_at: l.created_at, last_used_at: null, opens_now: opens, note: opens ? null : `${person.full_name.split(' ')[0]} has no open job, so the link shows nothing yet.` };
    };
    if (method === 'GET') return live ? { status: 200, data: answer(live) } : refusal(404, 'no_link', LINK_WORDS.no_link);
    if (method === 'DELETE') {
      if (!live) return refusal(404, 'no_link', LINK_WORDS.no_link);
      live.cancelled = true;
      return { status: 204, data: '' };
    }
    if (method === 'POST') {
      if (!person.active) return refusal(409, 'person_inactive', LINK_WORDS.person_inactive);
      if (live) live.cancelled = true;
      const l: StubLink = { id: rid('link'), person_id: personId, secret: this.nextSecret(), created_at: this.now, cancelled: false };
      d.links.push(l);
      return { status: 201, data: { ...answer(l), replaced: !!live } };
    }
    return { status: 405, data: { detail: 'Method not allowed.' } };
  }
  // AM-556 C 1: POST persons/<id>/link/email/. The live link, or a first one
  // (never a new one in place of a live one); to the person's stored address
  // only (an unknown key is refused); 10 an hour for the user, 5 a day for one
  // person; 202 without the link.
  mails: { person_id: string; to: string; link: string }[] = [];
  linkEmail(method: string, personId: string, body: unknown): Answer {
    if (method !== 'POST') return { status: 405, data: { detail: 'Method not allowed.' } };
    const g = this.gate();
    if ('status' in g) return g;
    if (!this.linksOn) return refusal(503, 'links_not_configured', LINK_WORDS.links_not_configured);
    const person = g.org.persons.find((p) => p.id === personId);
    if (!person) return notFound();
    const keys = Object.keys((body ?? {}) as object);
    if (keys.length) return refusal(400, 'unknown_field', `Unknown field: ${keys[0]}.`);
    if (!person.active) return refusal(409, 'person_inactive', LINK_WORDS.person_inactive);
    if (!person.email) return refusal(400, 'person_has_no_email', `${person.full_name} has no e-mail address. Add it in Settings, Construction.`);
    // As DRF says it: the longest wait of the limits passed (CON-6S, F-R1): the person's day, else the user's hour.
    if (this.mails.filter((x) => x.person_id === personId).length >= 5) return { status: 429, data: { detail: 'Request was throttled. Expected available in 86389 seconds.' } };
    if (this.mails.length >= 10) return { status: 429, data: { detail: 'Request was throttled. Expected available in 3599 seconds.' } };
    const d = this.of(g.id);
    let live = d.links.find((l) => l.person_id === personId && !l.cancelled);
    if (!live) {
      live = { id: rid('link'), person_id: personId, secret: this.nextSecret(), created_at: this.now, cancelled: false };
      d.links.push(live);
    }
    this.mails.push({ person_id: personId, to: person.email, link: `${LINK_ADDRESS}#${live.secret}` });
    return { status: 202, data: { status: 'sending', detail: 'The e-mail is on its way.' } };
  }
  // 22 characters of base64url; a test may set the next one (a canary).
  secrets: string[] = [];
  private nextSecret() {
    return this.secrets.shift() ?? `S3cr3t${String(++n).padStart(16, '0')}`.slice(0, 22);
  }
}

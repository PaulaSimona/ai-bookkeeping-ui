// CON-6P — the report as the server knows it (construction/report_serializers:
// field_job, field_report, ReportInput) and as the page builds it from a draft
// (AM-542 B 4, 5, 7). Nothing here renders; FieldApp and ReportForm do.
import type { Draft, MachineRow } from './draft';
import { CREW_HOURS, DAY_HOURS, QUANTITY, parse, serverUnits, unitsText, type Rule } from './numbers';
import { W } from './words';

export type Person = { id: string; name: string };
export type Item = { id: string; position: number; description: string; unit: string; quantity: string; reported_to_date: string };
export type Machine = { id: string; name: string };
export type DayState = 'sent' | 'no_work' | 'missing' | null;
export type DayRow = { day: string; state: DayState; reports: string[] };
export type JobDetail = {
  id: string;
  job_number: string;
  job_name: string;
  site_address: string;
  start_date: string;
  note: string;
  today: string;
  offer_day: string;
  people: Person[];
  items: Item[];
  equipment: Machine[];
  days: DayRow[];
};
export type StoredReport = {
  id: string;
  day: string;
  no_work: boolean;
  no_work_reason: string | null;
  no_work_note: string;
  note: string;
  may_correct: boolean;
  items: { job_item_id: string | null; description: string; quantity: string; crew_hours: string }[];
  people: { person_id: string; name: string; hours: string }[];
  machines: { machine_id: string; name: string; job_item_id: string | null; hours: string }[];
};

export const OPEN_ITEMS = 5;
export const REASONS = ['weather', 'waiting', 'other'] as const;

const isText = (v: unknown): v is string => typeof v === 'string';
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isDay = (v: unknown): v is string => isText(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);
const listOf = <T>(v: unknown, one: (x: Record<string, unknown>) => T | null): T[] | null => {
  if (!Array.isArray(v)) return null;
  const out: T[] = [];
  for (const x of v) {
    const y = isObj(x) ? one(x) : null;
    if (y === null) return null;
    out.push(y);
  }
  return out;
};

export function asJobDetail(v: unknown): JobDetail | null {
  if (!isObj(v)) return null;
  const { id, job_number, job_name, site_address, start_date, note, today, offer_day } = v;
  if (!isText(id) || !isText(job_number) || !isText(job_name) || !isText(site_address) || !isDay(today) || !isDay(offer_day)) return null;
  const people = listOf(v.people, (p) => (isText(p.id) && isText(p.name) ? { id: p.id, name: p.name } : null));
  const items = listOf(v.items, (i) =>
    isText(i.id) && isText(i.description) && isText(i.unit) && isText(i.quantity) && isText(i.reported_to_date)
      ? { id: i.id, position: Number(i.position) || 0, description: i.description, unit: i.unit, quantity: i.quantity, reported_to_date: i.reported_to_date }
      : null,
  );
  const equipment = listOf(v.equipment, (m) => (isText(m.id) && isText(m.name) ? { id: m.id, name: m.name } : null));
  const days = listOf(v.days, (d) =>
    isDay(d.day) && (d.state === null || d.state === 'sent' || d.state === 'no_work' || d.state === 'missing') && Array.isArray(d.reports)
      ? { day: d.day, state: d.state as DayState, reports: d.reports.filter(isText) }
      : null,
  );
  if (!people || !items || !equipment || !days) return null;
  items.sort((a, b) => a.position - b.position);
  return {
    id,
    job_number,
    job_name,
    site_address,
    start_date: isText(start_date) ? start_date : '',
    note: isText(note) ? note : '',
    today,
    offer_day,
    people,
    items,
    equipment,
    days,
  };
}

export function asStored(v: unknown): StoredReport | null {
  if (!isObj(v) || !isText(v.id) || !isDay(v.day) || typeof v.no_work !== 'boolean') return null;
  const items = listOf(v.items, (i) =>
    (i.job_item_id === null || isText(i.job_item_id)) && isText(i.quantity) && isText(i.crew_hours)
      ? { job_item_id: i.job_item_id as string | null, description: isText(i.description) ? i.description : '', quantity: i.quantity, crew_hours: i.crew_hours }
      : null,
  );
  const people = listOf(v.people, (p) =>
    isText(p.person_id) && isText(p.hours) ? { person_id: p.person_id, name: isText(p.name) ? p.name : '', hours: p.hours } : null,
  );
  const machines = listOf(v.machines, (m) =>
    isText(m.machine_id) && isText(m.hours) && (m.job_item_id === null || isText(m.job_item_id))
      ? { machine_id: m.machine_id, name: isText(m.name) ? m.name : '', job_item_id: m.job_item_id as string | null, hours: m.hours }
      : null,
  );
  if (!items || !people || !machines) return null;
  return {
    id: v.id,
    day: v.day,
    no_work: v.no_work,
    no_work_reason: isText(v.no_work_reason) ? v.no_work_reason : null,
    no_work_note: isText(v.no_work_note) ? v.no_work_note : '',
    note: isText(v.note) ? v.note : '',
    may_correct: v.may_correct === true,
    items,
    people,
    machines,
  };
}

/** A new client_key (a version 4 UUID). */
export function newKey(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export function emptyDraft(link: string, job: string, day: string, now: number): Draft {
  return {
    v: 1,
    link,
    job,
    day,
    saved: now,
    key: newKey(),
    replaces: null,
    worked: null,
    reason: '',
    why: '',
    note: '',
    people: {},
    items: {},
    opened: [],
    other: '',
    machines: [],
  };
}

/** The form opened with a stored report's numbers (B 9), as a correction with a new key. */
export function draftFromStored(stored: StoredReport, job: JobDetail, link: string, now: number): Draft {
  const d = emptyDraft(link, job.id, stored.day, now);
  d.replaces = stored.id;
  d.worked = stored.no_work ? 'no' : 'yes';
  d.reason = stored.no_work_reason ?? '';
  d.why = stored.no_work_note;
  d.note = stored.note;
  for (const p of stored.people) d.people[p.person_id] = unitsText(serverUnits(p.hours, 2), 2);
  const firstFive = new Set(job.items.slice(0, OPEN_ITEMS).map((i) => i.id));
  for (const i of stored.items) {
    const q = serverUnits(i.quantity, 3);
    const h = serverUnits(i.crew_hours, 2);
    if (i.job_item_id === null) {
      d.other = h ? unitsText(h, 2) : '';
      continue;
    }
    d.items[i.job_item_id] = { q: q ? unitsText(q, 3) : '', h: h ? unitsText(h, 2) : '' };
    if (!firstFive.has(i.job_item_id)) d.opened.push(i.job_item_id);
  }
  d.machines = stored.machines.map((m, n) => ({ row: `s${n}`, id: m.machine_id, item: m.job_item_id, h: unitsText(serverUnits(m.hours, 2), 2) }));
  return d;
}

export type Body = {
  job_id: string;
  day: string;
  client_key: string;
  replaces?: string;
  no_work?: true;
  no_work_reason?: string;
  no_work_note?: string;
  note?: string;
  confirm_more?: true;
  confirm_other_crew?: true;
  items?: { job_item_id: string | null; quantity: string; crew_hours: string }[];
  people?: { person_id: string; hours: string }[];
  machines?: { machine_id: string; job_item_id: string | null; hours: string }[];
};

export type Built = {
  body: Body;
  /** Errors by field key: p:<person>, iq:<item>, ih:<item>, ih:other, mh:<row>, mi:<row>, reason. */
  errors: Record<string, string>;
  /** A server problem's place ("person 2", "item 1", "equipment 1") → its field keys. */
  places: Record<string, { main: string; byField: Record<string, string> }>;
  empty: boolean;
  people: number;
  peopleUnits: number;
  items: number;
  machineUnits: number;
  /** AM-545 D 2: the hours at the items and at Other work, added up (with D 3's hours). */
  placedUnits: number;
  /** AM-545 D 3: the one item that holds all the people's hours, when that is so. */
  allHours: string | null;
};

export type Confirm = { more: boolean; otherCrew: boolean };

function read(raw: string, rule: Rule, key: string, errors: Record<string, string>): number {
  const p = parse(raw, rule);
  if (p.kind === 'error') {
    errors[key] = p.error;
    return 0;
  }
  return p.kind === 'ok' ? p.units : 0;
}

export function build(d: Draft, job: JobDetail, confirm: Confirm): Built {
  const errors: Record<string, string> = {};
  const places: Built['places'] = {};
  const body: Body = { job_id: job.id, day: d.day, client_key: d.key };
  if (d.replaces) body.replaces = d.replaces;
  if (confirm.more) body.confirm_more = true;
  if (confirm.otherCrew) body.confirm_other_crew = true;
  const out: Built = { body, errors, places, empty: false, people: 0, peopleUnits: 0, items: 0, machineUnits: 0, placedUnits: 0, allHours: null };

  if (d.worked === 'no') {
    body.no_work = true;
    body.no_work_reason = d.reason;
    if (!REASONS.includes(d.reason as (typeof REASONS)[number])) errors.reason = W.sayWhy;
    const why = d.why.trim();
    if (why) body.no_work_note = why;
    return out;
  }

  // The note is for a day with work only (AM-544 3); typed before "No work that day", it stays in the draft unsent.
  const note = d.note.trim();
  if (note) body.note = note;

  const people: NonNullable<Body['people']> = [];
  for (const p of job.people) {
    const units = read(d.people[p.id] ?? '', DAY_HOURS, `p:${p.id}`, errors);
    if (units > 0) {
      people.push({ person_id: p.id, hours: unitsText(units, 2) });
      places[`person ${people.length}`] = { main: `p:${p.id}`, byField: {} };
      out.peopleUnits += units;
    }
  }
  const items: NonNullable<Body['items']> = [];
  const itemIds = new Set(job.items.map((i) => i.id));
  let typedHours = false;
  for (const i of job.items) {
    const typed = d.items[i.id] ?? { q: '', h: '' };
    const q = read(typed.q, QUANTITY, `iq:${i.id}`, errors);
    const h = read(typed.h, CREW_HOURS, `ih:${i.id}`, errors);
    if (typed.h.trim()) typedHours = true;
    if (q > 0 || h > 0) {
      items.push({ job_item_id: i.id, quantity: unitsText(q, 3), crew_hours: unitsText(h, 2) });
      places[`item ${items.length}`] = { main: `iq:${i.id}`, byField: { crew_hours: `ih:${i.id}` } };
      out.placedUnits += h;
    }
  }
  // AM-545 D 3: exactly one item filled in, no Other work, its work hours empty: all the people's hours are its own.
  if (items.length === 1 && !typedHours && !d.other.trim() && out.peopleUnits > 0) {
    items[0].crew_hours = unitsText(out.peopleUnits, 2);
    out.placedUnits = out.peopleUnits;
    out.allHours = items[0].job_item_id;
  }
  const other = read(d.other, CREW_HOURS, 'ih:other', errors);
  out.placedUnits += other;
  if (other > 0) {
    items.push({ job_item_id: null, quantity: '0', crew_hours: unitsText(other, 2) });
    places[`item ${items.length}`] = { main: 'ih:other', byField: {} };
  }
  const machines: NonNullable<Body['machines']> = [];
  const machineIds = new Set(job.equipment.map((m) => m.id));
  for (const m of d.machines) {
    if (!machineIds.has(m.id)) continue;
    const units = read(m.h, DAY_HOURS, `mh:${m.row}`, errors);
    if (units > 0) {
      machines.push({ machine_id: m.id, job_item_id: m.item && itemIds.has(m.item) ? m.item : null, hours: unitsText(units, 2) });
      places[`equipment ${machines.length}`] = { main: `mh:${m.row}`, byField: { job_item_id: `mi:${m.row}` } };
      out.machineUnits += units;
    }
  }
  if (people.length) body.people = people;
  if (items.length) body.items = items;
  if (machines.length) body.machines = machines;
  out.people = people.length;
  out.items = items.length;
  out.empty = !people.length && !items.length && !machines.length && !note;
  return out;
}

/** The one line before Send (B 5). */
export function summary(b: Built, d: Draft): string {
  if (d.worked === 'no') return b.errors.reason ? `${W.noWorkThatDay}.` : W.summaryNoWork(W.reasons[d.reason as (typeof REASONS)[number]]);
  if (b.empty) return W.fillSomething;
  const parts: string[] = [];
  if (b.people) parts.push(W.summaryPeople(b.people, unitsText(b.peopleUnits, 2)));
  // AM-552 B 5: the job's items are counted; other work is said as "other work".
  const rows = b.body.items ?? [];
  if (b.items) parts.push(b.allHours ? W.summaryAllHours(unitsText(b.peopleUnits, 2)) : W.summaryWork(rows.filter((i) => i.job_item_id !== null).length, rows.some((i) => i.job_item_id === null)));
  if (b.machineUnits) parts.push(W.summaryEquipment(unitsText(b.machineUnits, 2)));
  if (!parts.length) parts.push(W.summaryNote);
  return parts.join(' ');
}

/** True when what the server stored is what this body says (B 7: "Your first numbers arrived"). */
export function sameAsSent(stored: StoredReport, body: Body): boolean {
  if (stored.no_work !== (body.no_work === true)) return false;
  if ((stored.no_work_reason ?? '') !== (body.no_work_reason ?? '')) return false;
  if (stored.no_work_note !== (body.no_work_note ?? '')) return false;
  if (stored.note !== (body.note ?? '')) return false;
  const key = (...parts: (string | number | null)[]) => parts.map((p) => (p === null ? '-' : String(p))).join('|');
  const a = [
    ...stored.people.map((p) => key('p', p.person_id, serverUnits(p.hours, 2))),
    ...stored.items.map((i) => key('i', i.job_item_id, serverUnits(i.quantity, 3), serverUnits(i.crew_hours, 2))),
    ...stored.machines.map((m) => key('m', m.machine_id, m.job_item_id, serverUnits(m.hours, 2))),
  ].sort();
  const b = [
    ...(body.people ?? []).map((p) => key('p', p.person_id, serverUnits(p.hours, 2))),
    ...(body.items ?? []).map((i) => key('i', i.job_item_id, serverUnits(i.quantity, 3), serverUnits(i.crew_hours, 2))),
    ...(body.machines ?? []).map((m) => key('m', m.machine_id, m.job_item_id, serverUnits(m.hours, 2))),
  ].sort();
  return a.length === b.length && a.every((x, n) => x === b[n]);
}

export const machineRow = (id: string, n: number): MachineRow => ({ row: `r${n}`, id, item: null, h: '' });

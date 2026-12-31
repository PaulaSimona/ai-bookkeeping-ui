// CON-6P — the report as the server knows it (construction/report_serializers:
// field_job, field_report, ReportInput) and as the page builds it from a draft
// (AM-542 B 4, 5, 7). Nothing here renders; FieldApp and ReportForm do.
import type { Draft, ItemTyped, MachineRow, PairTyped } from './draft';
import { CREW_HOURS, DAY_HOURS, HOURS_EACH, QUANTITY, parse, parsePeople, serverUnits, splitTotal, unitsText, type Rule } from './numbers';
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
  // AM-556 A 1: workers and hours_each of a row sent with them, else null.
  items: { job_item_id: string | null; description: string; quantity: string; crew_hours: string; workers: number | null; hours_each: string | null }[];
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
      ? {
          job_item_id: i.job_item_id as string | null,
          description: isText(i.description) ? i.description : '',
          quantity: i.quantity,
          crew_hours: i.crew_hours,
          workers: Number.isInteger(i.workers) ? (i.workers as number) : null,
          hours_each: isText(i.hours_each) ? i.hours_each : null,
        }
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
    pairs: 1,
  };
}

/** AM-556 A 2: a total (hundredths) of a report sent before: the pair when it divides by its people, else the total kept. */
function fromTotal(units: number, people: number): { h: string; w?: string; e?: string } {
  const each = splitTotal(units, people);
  if (each !== null) return { h: '', w: String(people), e: unitsText(each, 2) };
  return { h: units > 0 ? unitsText(units, 2) : '' };
}
const withOther = (d: Draft, t: { h: string; w?: string; e?: string }) => {
  d.other = t.h;
  if (t.w !== undefined) d.otherPair = { w: t.w, e: t.e };
};

/** The people with hours above 0 in "Who worked", as the page reads them. */
export function peopleWithHours(d: Draft, job: JobDetail): number {
  return job.people.filter((p) => {
    const r = parse(d.people[p.id] ?? '', DAY_HOURS);
    return r.kind === 'ok' && r.units > 0;
  }).length;
}

/** A draft of the old kind (its `h` and `other` are totals) read as a report sent before (AM-556 A 2); a new draft as it is. */
export function readOldDraft(d: Draft, job: JobDetail): Draft {
  if (d.pairs === 1) return d;
  const people = peopleWithHours(d, job);
  const total = (raw: string) => {
    const r = parse(raw, CREW_HOURS);
    return r.kind === 'ok' ? r.units : 0;
  };
  const out: Draft = { ...d, items: {}, other: '', pairs: 1 };
  for (const [id, x] of Object.entries(d.items)) out.items[id] = { q: x.q, ...fromTotal(total(x.h), people) };
  withOther(out, fromTotal(total(d.other), people));
  return out;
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
  // AM-556 A 2: a row sent with People and Hours each opens with them; a total of
  // a report sent before is split by its people when it divides, else it stands.
  // One item alone, no other work, all the people's hours on it: opened as one
  // item alone is typed (nothing asked; its hours follow "Who worked").
  // AM-560 1: one item and other work, the item holding what other work leaves: the same.
  const people = stored.people.filter((p) => serverUnits(p.hours, 2) > 0);
  const peopleUnits = people.reduce((n, p) => n + serverUnits(p.hours, 2), 0);
  const rows = stored.items.filter((i) => serverUnits(i.quantity, 3) > 0 || serverUnits(i.crew_hours, 2) > 0);
  const onItems = rows.filter((i) => i.job_item_id !== null);
  const otherUnits = rows.filter((i) => i.job_item_id === null).reduce((n, i) => n + serverUnits(i.crew_hours, 2), 0);
  const alone =
    onItems.length === 1 && onItems[0].workers === null && peopleUnits > 0 && serverUnits(onItems[0].crew_hours, 2) === Math.max(0, peopleUnits - otherUnits) ? onItems[0] : null;
  for (const i of stored.items) {
    const q = serverUnits(i.quantity, 3);
    const h = serverUnits(i.crew_hours, 2);
    const typed =
      i.workers !== null && i.hours_each !== null
        ? { h: '', w: String(i.workers), e: unitsText(serverUnits(i.hours_each, 2), 2) }
        : i === alone
          ? { h: '' }
          : fromTotal(h, people.length);
    if (i.job_item_id === null) {
      withOther(d, typed);
      continue;
    }
    d.items[i.job_item_id] = { q: q ? unitsText(q, 3) : '', ...typed };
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
  // AM-556 A 1: People × Hours each, or the total (crew_hours) as before; never both.
  items?: BodyItem[];
  people?: { person_id: string; hours: string }[];
  machines?: { machine_id: string; job_item_id: string | null; hours: string }[];
};
export type BodyItem = { job_item_id: string | null; quantity: string } & ({ workers: number; hours_each: string } | { crew_hours: string });

/** What a row of "What was done" shows (AM-556 A 2), by item id or 'other'. */
export type RowShown = {
  /** The text "People" shows: as typed, or the people of "Who worked" while it follows them. */
  people: string;
  /** True while People follows "Who worked" (nothing typed into it). */
  following: boolean;
  /** "Total 28 h": People × Hours each once both are there, or the total kept. */
  total: number | null;
};

export type Built = {
  body: Body;
  /** Errors by field key: p:<person>, iq:<item>, iw:<item>, ie:<item>, iw:other, ie:other, mh:<row>, mi:<row>, reason. */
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
  /** AM-545 D 3, AM-556 A 2: the one item that holds all the people's hours, when that is so. */
  allHours: string | null;
  /** AM-560 1: the one item that holds what Other work leaves of the people's hours, and those hours (0 when nothing is left). */
  restOn: string | null;
  restUnits: number;
  rows: Record<string, RowShown>;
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
  const out: Built = { body, errors, places, empty: false, people: 0, peopleUnits: 0, items: 0, machineUnits: 0, placedUnits: 0, allHours: null, restOn: null, restUnits: 0, rows: {} };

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
  const peopleCount = people.length;
  const items: BodyItem[] = [];
  const itemIds = new Set(job.items.map((i) => i.id));
  const kept = (raw: string | undefined) => {
    const r = parse(raw ?? '', CREW_HOURS);
    return r.kind === 'ok' ? r.units : 0;
  };
  // A pair typed into (or a total kept) anywhere: the one-item rule is off.
  const touched = (x: PairTyped & { h?: string }) => x.w !== undefined || (x.e ?? '').trim() !== '' || kept(x.h) > 0;
  const typedOf = (id: string): ItemTyped => d.items[id] ?? { q: '', h: '' };
  const otherTyped = { ...(d.otherPair ?? {}), h: d.other };
  const withQuantity = job.items.filter((i) => {
    const r = parse(typedOf(i.id).q, QUANTITY);
    return r.kind === 'ok' && r.units > 0;
  });
  // AM-545 D 3, AM-556 A 2: one item only, nothing typed in a pair: its two fields
  // stay empty and all the people's hours are its own (sent as crew_hours).
  // AM-560 1: with hours at Other work, the item takes what is left of them.
  const alone = withQuantity.length === 1 && out.peopleUnits > 0 && !job.items.some((i) => touched(typedOf(i.id))) ? withQuantity[0].id : null;
  // While the item stands alone and Other work is not typed into, no row's People follows (AM-556 A 2);
  // with Other work typed into, every row but the item follows as usual.
  const quiet = (row: string) => alone !== null && (row === alone || !touched(otherTyped));
  // One row's People × Hours each, or its total kept (sent again until he types into the pair).
  const hoursOf = (row: string, x: PairTyped & { h: string }) => {
    const keyW = `iw:${row}`;
    const each = read(x.e ?? '', HOURS_EACH, `ie:${row}`, errors);
    const keptUnits = x.w === undefined && !(x.e ?? '').trim() ? kept(x.h) : 0;
    let w = 0;
    let shown = '';
    const following = x.w === undefined;
    if (!following) {
      const p = parsePeople(x.w!);
      if (p.kind === 'error') errors[keyW] = p.error;
      w = p.kind === 'ok' ? p.units : 0;
      shown = x.w!;
    } else if (!quiet(row) && !keptUnits && peopleCount > 0) {
      w = peopleCount;
      shown = String(peopleCount);
    }
    if (each > 0 && w === 0 && !errors[keyW]) errors[keyW] = W.errPeopleMissing;
    const pair = each > 0 && w > 0 ? { workers: w, hours_each: unitsText(each, 2) } : null;
    const units = pair ? w * each : keptUnits;
    out.rows[row] = { people: shown, following, total: pair || keptUnits ? units : null };
    return { pair, units };
  };
  // Other work first: the item alone takes what it leaves (AM-560 1), in hundredths, never below 0.
  const other = hoursOf('other', otherTyped);
  for (const i of job.items) {
    const typed = typedOf(i.id);
    const q = read(typed.q, QUANTITY, `iq:${i.id}`, errors);
    const { pair, units: own } = hoursOf(i.id, typed);
    const rest = Math.max(0, out.peopleUnits - other.units);
    const units = !pair && !own && alone === i.id ? rest : own;
    if (q > 0 || units > 0) {
      const quantity = unitsText(q, 3);
      items.push(pair ? { job_item_id: i.id, quantity, ...pair } : { job_item_id: i.id, quantity, crew_hours: unitsText(units, 2) });
      places[`item ${items.length}`] = { main: `iq:${i.id}`, byField: { workers: `iw:${i.id}`, hours_each: `ie:${i.id}`, crew_hours: `ie:${i.id}` } };
      out.placedUnits += units;
      if (alone === i.id && other.units > 0) {
        out.restOn = i.id;
        out.restUnits = units;
      } else if (alone === i.id) out.allHours = i.id;
    }
  }
  out.placedUnits += other.units;
  if (other.units > 0) {
    items.push(other.pair ? { job_item_id: null, quantity: '0', ...other.pair } : { job_item_id: null, quantity: '0', crew_hours: unitsText(other.units, 2) });
    places[`item ${items.length}`] = { main: 'ie:other', byField: { workers: 'iw:other', hours_each: 'ie:other', crew_hours: 'ie:other' } };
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
    // AM-556 A 1: the total the server made; the pair too when the server gives it back.
    ...stored.items.map((i) => key('i', i.job_item_id, serverUnits(i.quantity, 3), serverUnits(i.crew_hours, 2), i.workers === null ? '' : i.workers, i.workers === null ? '' : serverUnits(i.hours_each, 2))),
    ...stored.machines.map((m) => key('m', m.machine_id, m.job_item_id, serverUnits(m.hours, 2))),
  ].sort();
  const b = [
    ...(body.people ?? []).map((p) => key('p', p.person_id, serverUnits(p.hours, 2))),
    ...(body.items ?? []).map((i) => {
      const back = stored.items.find((x) => x.job_item_id === i.job_item_id);
      const pairBack = !!back && back.workers !== null;
      if ('workers' in i) return key('i', i.job_item_id, serverUnits(i.quantity, 3), i.workers * serverUnits(i.hours_each, 2), pairBack ? i.workers : '', pairBack ? serverUnits(i.hours_each, 2) : '');
      return key('i', i.job_item_id, serverUnits(i.quantity, 3), serverUnits(i.crew_hours, 2), pairBack ? 'pair' : '', '');
    }),
    ...(body.machines ?? []).map((m) => key('m', m.machine_id, m.job_item_id, serverUnits(m.hours, 2))),
  ].sort();
  return a.length === b.length && a.every((x, n) => x === b[n]);
}

export const machineRow = (id: string, n: number): MachineRow => ({ row: `r${n}`, id, item: null, h: '' });

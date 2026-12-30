// CON-6O commit 2 — "Fill in" a missing day and "Correct" any other, for an
// open job (AM-542 D 3, with B 4 to B 7): did the crew work (Yes / No work that
// day: Weather · Waiting · Other, and why); who worked (commit 3, AM-546 2: the
// job's crew first, read when the form opens, then "Add a person" with the
// company's other active people; a person the stored report names stands
// there; the crew not read: every active person; "8 h for everybody" fills the
// empty fields that stand there); what was done (the job's items that have an
// id, AM-543: the quantity with its unit, the work hours, "12 of 400 m2 so
// far"; five stand open, more are chosen from a list; "Other work (travel,
// waiting)" has work hours only). Work hours (AM-545 C, D, E): everybody's
// hours on it, added up, with the hint; "<n> of <total> h placed."; one item
// alone, its work hours empty: all the hours are its, or with other work what
// other work leaves (AM-560 1; said in the line, sent). The equipment (chosen from the list,
// hours, an item or the whole job); a note. One line sums it up before Save;
// nothing filled in: it says so and sends nothing.
//
// Never twice, never wrong (B 7): one client_key per typed report, the same at
// every try, also after a number changed; the server's 200 with what it stored
// first, when it differs from what is typed: "Your first numbers arrived." and
// "Correct it with my numbers" (a correction, a new key). quantity_over: the
// items and the server's question, "Yes, save it" (the same key) or "Go back".
// report_exists / report_changed: the server's words, the report that counts,
// "Correct it with my numbers". A refusal at a person, an item or a piece of
// equipment stands at it; the rest are the server's words. One write at a
// time; an answer after another business was chosen does nothing.
import { useEffect, useId, useMemo, useRef, useState, type FC, type FormEvent } from 'react';
import { Card } from '@/components/t2/Card';
import { MACHINES_URL, PERSONS_URL, useConstructionList, type Machine, type Person } from '@/hooks/useConstructionSetup';
import {
  NO_WORK_REASONS,
  isReport,
  newClientKey,
  sendReport,
  useCrewPeople,
  type NoWorkReason,
  type OverItem,
  type Report,
  type ReportBody,
  type ReportBodyItem,
} from '@/hooks/useDailyReports';
import type { Res } from '@/hooks/useEstimates';
import { codeOf, detailOf, lostAnswer, problemsOf, type Job } from '@/hooks/useJobs';
import { useOrgNow } from '@/hooks/useOrgNow';
import { Banner, button2Cls, buttonCls, fieldCls, labelCls, useFocusFirstError, useOneWrite } from '@/views/accounting/construction/parts';
import { ReportView } from './ReportView';
import * as R from './reportTexts';

const OPEN_ITEMS = 5;
const OTHER = 'other';

type MachineRow = { key: string; machineId: string; itemId: string; hours: string };
export interface Typed {
  worked: 'yes' | 'no';
  reason: NoWorkReason | '';
  why: string;
  hours: Record<string, string>;
  qty: Record<string, string>;
  // AM-556 A 2, by item id or OTHER: `crew` a total kept from a report sent
  // before that did not divide by its people (sent again until People or Hours
  // each is typed); `workers` People as typed (absent: it follows "Who
  // worked"); `each` Hours each as typed.
  crew: Record<string, string>;
  workers: Record<string, string>;
  each: Record<string, string>;
  open: string[];
  // People added with "Add a person" (AM-546 2), in the order chosen.
  added: string[];
  machines: MachineRow[];
  note: string;
  // AM-557 3: the stored texts of a report opened to correct ("h:<person>",
  // "m:<row>"): the field shows "8", an untouched field still sends "8.00".
  stored?: Record<string, string>;
}
// What was confirmed with the body that got the question (AM-552 B 7: another crew's day too).
type Confirm = { more?: boolean; otherCrew?: boolean };
type Question =
  | { kind: 'over'; items: OverItem[]; words: string; conf: Confirm }
  | { kind: 'otherCrew'; words: string; conf: Confirm }
  | { kind: 'exists'; report: Report; words: string }
  | { kind: 'first'; report: Report }
  | null;

let rowSeq = 0;
const rowKey = () => `m${++rowSeq}`;
// 7,5 and 7.5 are the same hours; spaces go.
const typedNumber = (s: string) => s.trim().replace(',', '.');
// AM-552 B 1, a quantity's commas (the phone's src/field/numbers.ts has the
// same rule, written again: the phone page imports nothing of the app). One
// comma, then exactly three digits at the end or before a dot, and something
// other than 0 before it: a thousand ("1,234" = 1234, "1,234.5" = 1234.5).
// Every other single comma is the decimal mark ("7,5", "1,23", "0,250"). Two
// commas or more are thousands when the groups are right ("1,234,567"), else
// refused (null). A dot is always the decimal mark.
const quantityCommas = (t: string): string | null => {
  const commas = t.split(',').length - 1;
  if (commas === 0) return t;
  if (commas === 1) {
    const m = /^(\d*),(\d{3})(\.\d*)?$/.exec(t);
    return m && /[1-9]/.test(m[1]) ? `${m[1]}${m[2]}${m[3] ?? ''}` : t.replace(',', '.');
  }
  const m = /^([1-9]\d{0,2})((?:,\d{3})+)(\.\d*)?$/.exec(t);
  return m ? `${m[1]}${m[2].replace(/,/g, '')}${m[3] ?? ''}` : null;
};
// A quantity as it is read and sent ("1,234" → "1234", "7,50" → "7.5"); what
// cannot be read is returned as typed (readsAsQuantity says whether it reads).
export const readQuantity = (s: string): string => {
  const t = s.trim();
  const c = quantityCommas(t);
  const m = c === null ? null : /^(\d*)(?:\.(\d*))?$/.exec(c);
  if (!m || (m[1] === '' && (m[2] ?? '') === '')) return t;
  const whole = m[1].replace(/^0+(?=\d)/, '') || '0';
  const frac = (m[2] ?? '').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole;
};
// con6q_review F-Q2: a text the rule cannot read ("1e3", "1,23,456") is refused at its field, as on the phone.
const readsAsQuantity = (s: string): boolean => /^\d+(\.\d+)?$/.test(readQuantity(s));

// AM-556 A 1, 2: People (a whole number, 1 to 60) and Hours each (0.01 to 24,
// two decimals; 0 is nothing), read as the phone reads them (7,5 = 7.5).
const MAX_PEOPLE = 60;
type Read = { kind: 'empty' } | { kind: 'error'; error: string } | { kind: 'ok'; units: number; text: string };
const readPeople = (s: string): Read => {
  const t = s.trim();
  if (t === '') return { kind: 'empty' };
  const n = /^\d{1,3}$/.test(t) ? Number(t) : NaN;
  return n >= 1 && n <= MAX_PEOPLE ? { kind: 'ok', units: n, text: String(n) } : { kind: 'error', error: R.T_PEOPLE_WRONG };
};
const readHours = (s: string): Read => {
  const t = typedNumber(s);
  if (t === '') return { kind: 'empty' };
  const m = /^(\d*)(?:\.(\d*))?$/.exec(t);
  if (!m || (m[1] === '' && (m[2] ?? '') === '')) return { kind: 'error', error: R.T_NOT_A_NUMBER };
  const whole = m[1].replace(/^0+(?=\d)/, '') || '0';
  const frac = (m[2] ?? '').replace(/0+$/, '');
  if (frac.length > 2) return { kind: 'error', error: R.T_DECIMALS_2 };
  const units = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (whole.length > 2 || units > 2400) return { kind: 'error', error: R.T_OVER_24 };
  return { kind: 'ok', units, text: frac ? `${whole}.${frac}` : whole };
};
// A total of a report sent before, split by its people when exact to the hundredth and at most 24 h each.
const splitTotal = (units: number, people: number): number | null =>
  units > 0 && people >= 1 && people <= MAX_PEOPLE && units % people === 0 && units / people <= 2400 ? units / people : null;
const filled = (s: string | undefined) => !!s && typedNumber(s) !== '';
// "8", "8.0" and "8.00" are the same number (never through a float).
const same = (a: string, b: string) => {
  const n = (s: string) => {
    const t = typedNumber(s).replace(/^0+(?=\d)/, '');
    return t.includes('.') ? t.replace(/0+$/, '').replace(/\.$/, '') : t;
  };
  return n(a) === n(b);
};
// Hundredths, for the sum of the hours in the line before Save (no float).
const hundredths = (s: string): number | null => {
  const m = /^(\d+)(?:\.(\d{0,2}))?$/.exec(typedNumber(s));
  return m ? Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : null;
};
// AM-557 3: a stored number as a person writes it, "20.000" → "20", "7.50" → "7.5" (the same number).
const plainText = (s: string) => {
  const t = s.trim();
  return /^\d+\.\d+$/.test(t) ? t.replace(/0+$/, '').replace(/\.$/, '') : t;
};
// The text a field sends: the stored text while it is still the same number (AM-557 3: what is sent does not change).
const asStored = (v: Typed, key: string, out: string) => {
  const was = v.stored?.[key];
  return was !== undefined && same(was, out) ? was : out;
};
const hoursText = (h: number) => `${Math.floor(h / 100)}${h % 100 ? `.${String(h % 100).padStart(2, '0').replace(/0$/, '')}` : ''}`;

// A row of the server's answer that was typed: the answer also lists "No item"
// for labour without crew hours, and an item that only had equipment on it.
type AnyRow = { quantity: string; crew_hours?: string; workers?: number | null; hours_each?: string | null };
// A row's work hours in hundredths: the server's total (crew_hours), or People × Hours each of a body.
const rowUnits = (i: AnyRow) => (typeof i.crew_hours === 'string' ? hundredths(i.crew_hours) ?? 0 : (i.workers ?? 0) * (hundredths(i.hours_each ?? '') ?? 0));
const typedRow = (i: AnyRow) => Number(i.quantity) !== 0 || rowUnits(i) !== 0;

const fromReport = (job: Job, report: Report): Typed => {
  const r = { ...report, items: report.items.filter(typedRow) };
  const withId = job.items.filter((i) => i.id);
  const reported = r.items.filter((i) => i.job_item_id).map((i) => i.job_item_id as string);
  const open = [...withId.slice(0, OPEN_ITEMS).map((i) => i.id as string), ...reported.filter((id) => !withId.slice(0, OPEN_ITEMS).some((i) => i.id === id))];
  // AM-556 A 2: a row sent with People and Hours each opens with them; a total
  // of a report sent before is split by its people when it divides, else it
  // stands and is sent again; one item alone with all the people's hours opens
  // as one item alone (its two fields empty); so does one item and other work
  // with what other work leaves on the item (AM-560 1).
  const crew: Record<string, string> = {};
  const workers: Record<string, string> = {};
  const each: Record<string, string> = {};
  const people = r.people.filter((p) => (hundredths(p.hours) ?? 0) > 0);
  const peopleUnits = people.reduce((n, p) => n + (hundredths(p.hours) ?? 0), 0);
  const onItems = r.items.filter((i) => i.job_item_id);
  const otherUnits = r.items.filter((i) => !i.job_item_id).reduce((n, i) => n + (hundredths(i.crew_hours) ?? 0), 0);
  const aloneRow =
    onItems.length === 1 && onItems[0].workers == null && peopleUnits > 0 && hundredths(onItems[0].crew_hours) === Math.max(0, peopleUnits - otherUnits) ? onItems[0] : null;
  for (const i of r.items) {
    const key = i.job_item_id ?? OTHER;
    const units = hundredths(i.crew_hours) ?? 0;
    if (i.workers != null && i.hours_each != null) {
      workers[key] = String(i.workers);
      each[key] = hoursText(hundredths(i.hours_each) ?? 0);
    } else if (i !== aloneRow) {
      const split = splitTotal(units, people.length);
      if (split !== null) {
        workers[key] = String(people.length);
        each[key] = hoursText(split);
      } else if (units > 0) crew[key] = hoursText(units);
    }
  }
  const machines = r.machines.map((m) => ({ key: rowKey(), machineId: m.machine_id, itemId: m.job_item_id ?? '', hours: plainText(m.hours) }));
  return {
    worked: r.no_work ? 'no' : 'yes',
    reason: r.no_work_reason ?? '',
    why: r.no_work_note,
    hours: Object.fromEntries(r.people.map((p) => [p.person_id, plainText(p.hours)])),
    qty: Object.fromEntries(r.items.filter((i) => i.job_item_id).map((i) => [i.job_item_id as string, plainText(i.quantity)])),
    crew,
    workers,
    each,
    open,
    added: [],
    machines,
    note: r.note,
    stored: { ...Object.fromEntries(r.people.map((p) => [`h:${p.person_id}`, p.hours])), ...Object.fromEntries(machines.map((m, k) => [`m:${m.key}`, r.machines[k].hours])) },
  };
};
export const emptyTyped = (job: Job): Typed => ({
  worked: 'yes', reason: '', why: '', hours: {}, qty: {}, crew: {}, workers: {}, each: {}, added: [],
  open: job.items.filter((i) => i.id).slice(0, OPEN_ITEMS).map((i) => i.id as string), machines: [], note: '',
});

// A pair typed into, or a total kept, at a row (AM-556 A 2).
const touched = (v: Typed, key: string) => v.workers[key] !== undefined || filled(v.each[key]) || filled(v.crew[key]);
// The one item that takes the work hours when it stands alone (AM-545 D 3, AM-556 A 2):
// exactly one item with a quantity, nothing typed in an item's pair, and people's hours.
// With hours at Other work it takes what they leave (AM-560 1, worked out in bodyOf).
const aloneItem = (v: Typed): { id: string; peopleUnits: number } | null => {
  const peopleUnits = Object.values(v.hours).reduce((n, h) => n + (filled(h) ? hundredths(h) ?? 0 : 0), 0);
  const items = v.open.filter((id) => filled(v.qty[id]));
  if (peopleUnits <= 0 || items.length !== 1 || v.open.some((id) => touched(v, id))) return null;
  return { id: items[0], peopleUnits };
};
// What the item alone holds: all the hours ("All 33 h are on this item.") or, with
// hours at Other work, what is left ("The other 31 h are on this item."; 0 when nothing is).
export type Alone = { id: string; units: number; rest: boolean };

// What a row of "What was done" shows and sends (AM-556 A 2). `count`: the
// people with hours above 0 in "Who worked"; People follows it until typed.
export type PairShown = {
  people: string;
  following: boolean;
  pair: { workers: number; hours_each: string } | null;
  // The row's work hours in hundredths: the pair's product, or the total kept.
  units: number;
  // "Total 28 h" stands (both are there, or a total is kept).
  total: boolean;
  errW?: string;
  errE?: string;
};
// `quiet`: People does not follow "Who worked" at this row (the item alone; every row while Other work is not typed into).
const pairOf = (v: Typed, key: string, count: number, quiet: boolean): PairShown => {
  const typedW = v.workers[key];
  const following = typedW === undefined;
  const eText = v.each[key] ?? '';
  const kept = following && !filled(eText) ? hundredths(v.crew[key] ?? '') ?? 0 : 0;
  const e = readHours(eText);
  let w = 0;
  let people = '';
  let errW: string | undefined;
  if (!following) {
    const p = readPeople(typedW);
    people = typedW;
    if (p.kind === 'ok') w = p.units;
    if (p.kind === 'error') errW = p.error;
  } else if (!quiet && !kept && count > 0) {
    w = count;
    people = String(count);
  }
  const eu = e.kind === 'ok' ? e.units : 0;
  if (eu > 0 && w === 0 && !errW) errW = R.T_PEOPLE_MISSING;
  const pair = eu > 0 && w > 0 && e.kind === 'ok' ? { workers: w, hours_each: e.text } : null;
  return { people, following, pair, units: pair ? w * eu : kept, total: !!pair || kept > 0, errW, errE: e.kind === 'error' ? e.error : undefined };
};

// The body, and what each row of it stands for (a problem's place: "person 2").
// `order`: the people as they stand on the form.
const bodyOf = (job: Job, day: string, key: string, replaces: string | null, v: Typed, conf: Confirm, order: string[] = []) => {
  const places: Record<string, string> = {};
  const shown: Record<string, PairShown> = {};
  let alone: Alone | null = null;
  const body: ReportBody = { job_id: job.id, day, client_key: key, note: v.note.trim() };
  if (replaces) body.replaces = replaces;
  if (conf.more) body.confirm_more = true;
  if (conf.otherCrew) body.confirm_other_crew = true;
  if (v.worked === 'no') {
    body.no_work = true;
    body.no_work_reason = v.reason;
    body.no_work_note = v.why.trim();
    return { body, places, shown, alone };
  }
  const ids = [...order.filter((id) => id in v.hours), ...Object.keys(v.hours).filter((id) => !order.includes(id))];
  body.people = ids.filter((id) => filled(v.hours[id])).map((person_id) => ({ person_id, hours: asStored(v, `h:${person_id}`, typedNumber(v.hours[person_id])) }));
  const one = aloneItem(v);
  const quiet = (key: string) => !!one && (key === one.id || !touched(v, OTHER));
  body.people.forEach((p, k) => (places[`person ${k + 1}`] = `person:${p.person_id}`));
  const count = body.people.filter((p) => {
    const r = readHours(p.hours);
    return r.kind === 'ok' && r.units > 0;
  }).length;
  const items: ReportBodyItem[] = [];
  const row = (id: string | null, quantity: string, st: PairShown, units: number): ReportBodyItem =>
    st.pair ? { job_item_id: id, quantity, ...st.pair } : { job_item_id: id, quantity, crew_hours: units ? hoursText(units) : '0' };
  // Other work first: the item alone takes what it leaves, in hundredths, never below 0 (AM-560 1).
  const other = pairOf(v, OTHER, count, quiet(OTHER));
  shown[OTHER] = other;
  for (const id of v.open) {
    const st = pairOf(v, id, count, quiet(id));
    shown[id] = st;
    if (one?.id === id) alone = { id, units: Math.max(0, one.peopleUnits - other.units), rest: other.units > 0 };
    const units = st.units || (alone?.id === id ? alone.units : 0);
    if (filled(v.qty[id]) || units > 0) items.push(row(id, filled(v.qty[id]) ? readQuantity(v.qty[id]) : '0', st, units));
  }
  if (other.units > 0) items.push(row(null, '0', other, other.units));
  body.items = items;
  items.forEach((i, k) => (places[`item ${k + 1}`] = `item:${i.job_item_id ?? OTHER}`));
  const rows = v.machines.filter((m) => m.machineId && filled(m.hours));
  body.machines = rows.map((m) => ({ machine_id: m.machineId, job_item_id: m.itemId || null, hours: asStored(v, `m:${m.key}`, typedNumber(m.hours)) }));
  rows.forEach((m, k) => (places[`equipment ${k + 1}`] = `machine:${m.key}`));
  return { body, places, shown, alone };
};
// The refusals the form says itself before Save, at their fields (AM-556 A 2; con6q_review F-Q2).
const ownErrors = (v: Typed, shown: Record<string, PairShown>): Record<string, string> => {
  const at: Record<string, string> = {};
  if (v.worked !== 'yes') return at;
  for (const id of v.open) if (filled(v.qty[id]) && !readsAsQuantity(v.qty[id])) at[`item:${id}`] = R.T_NOT_A_NUMBER;
  for (const [key, st] of Object.entries(shown)) {
    if (st.errW) at[`w:${key}`] = st.errW;
    if (st.errE) at[`e:${key}`] = st.errE;
  }
  return at;
};
const isEmpty = (b: ReportBody) => !b.no_work && !b.people?.length && !b.items?.length && !b.machines?.length && !b.note;

// F-R2: the split too, as the phone compares it: another split of the same
// total is not the same, nor a total typed where a pair is stored; a pair typed
// where an older server stored only the total is (its product is compared).
const sameSplit = (stored: AnyRow, typed: AnyRow) =>
  stored.workers == null || (typed.workers != null && stored.workers === typed.workers && same(stored.hours_each ?? '', typed.hours_each ?? ''));
// What the server stored first is what is typed now (B 7).
const sameAsTyped = (r: Report, b: ReportBody) => {
  if (r.no_work !== !!b.no_work || (r.note ?? '') !== (b.note ?? '')) return false;
  if (b.no_work) return (r.no_work_reason ?? '') === (b.no_work_reason ?? '') && r.no_work_note === (b.no_work_note ?? '');
  const people = b.people ?? [];
  if (people.length !== r.people.length || people.some((p) => !r.people.some((x) => x.person_id === p.person_id && same(x.hours, p.hours)))) return false;
  const items = (b.items ?? []).filter(typedRow);
  const stored = r.items.filter(typedRow);
  if (items.length !== stored.length || items.some((i) => !stored.some((x) => x.job_item_id === i.job_item_id && same(x.quantity, i.quantity) && rowUnits(x) === rowUnits(i) && sameSplit(x, i)))) return false;
  const machines = b.machines ?? [];
  return machines.length === r.machines.length && machines.every((m) => r.machines.some((x) => x.machine_id === m.machine_id && (x.job_item_id ?? null) === m.job_item_id && same(x.hours, m.hours)));
};

const Hours: FC<{
  id: string;
  label: string;
  value: string;
  error?: string;
  busy: boolean;
  onChange: (v: string) => void;
  onBlur?: () => void;
  onFocus?: (el: HTMLInputElement) => void;
  wide?: boolean;
  placeholder?: string;
  whole?: boolean;
}> = ({ id, label, value, error, busy, onChange, onBlur, onFocus, wide, placeholder, whole }) => (
  <div className="min-w-0">
    <label htmlFor={id} className={labelCls}>
      {label}
    </label>
    <input
      id={id}
      type="text"
      inputMode={whole ? 'numeric' : 'decimal'}
      autoComplete="off"
      className={`${fieldCls} mt-1 text-base ${wide ? '' : 'sm:max-w-[8rem]'}`}
      value={value}
      placeholder={placeholder}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-error` : undefined}
      aria-disabled={busy}
      onChange={(e) => !busy && onChange(e.target.value)}
      onBlur={onBlur}
      onFocus={onFocus ? (e) => onFocus(e.currentTarget) : undefined}
    />
    {error && (
      <p id={`${id}-error`} className="mt-1 text-xs text-red-600">
        {error}
      </p>
    )}
  </div>
);

export const ReportForm: FC<{
  job: Job;
  day: string;
  weekday: string;
  base: Report | null;
  onStored: (report: Report) => void;
  onCancel: () => void;
}> = ({ job, day, weekday, base, onStored, onCancel }) => {
  const orgRef = useOrgNow();
  const uid = useId();
  const persons = useConstructionList<Person>(PERSONS_URL, true);
  const crew = useCrewPeople(job.crew?.id ?? null);
  const machinesList = useConstructionList<Machine>(MACHINES_URL, true);
  const [v, setV] = useState<Typed>(() => (base ? fromReport(job, base) : emptyTyped(job)));
  // One key per typed report; a correction offered after an answer takes a new one.
  const [key, setKey] = useState(newClientKey);
  const [replaces, setReplaces] = useState<string | null>(base?.id ?? null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question>(null);
  const { busy, run } = useOneWrite();
  const formRef = useFocusFirstError(fields);
  const bannerRef = useRef<HTMLDivElement>(null);
  const questionRef = useRef<HTMLParagraphElement>(null);
  const focusLater = (el: () => HTMLElement | null | undefined) => window.setTimeout(() => el()?.focus(), 0);
  // The form's heading takes the focus when it opens.
  useEffect(() => {
    formRef.current?.querySelector<HTMLElement>('h4')?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const items = job.items.filter((i) => i.id);
  const shownItems = v.open.map((id) => items.find((i) => i.id === id)).filter(Boolean) as typeof items;
  const more = items.filter((i) => !v.open.includes(i.id as string));
  const active = useMemo(() => persons.items.filter((p) => p.active).map((p) => ({ id: p.id, name: p.full_name })), [persons.items]);
  // Who stands on the form: the crew first, the stored report's people, those
  // added; the crew not read (or no crew): every active person, as before.
  const people = useMemo(() => {
    const named = (base?.people ?? []).map((p) => ({ id: p.person_id, name: p.name }));
    if (crew.kind === 'loading') return [];
    if (crew.kind === 'failed') return [...active, ...named.filter((n) => !active.some((a) => a.id === n.id))];
    const out = [...crew.people];
    for (const n of named) if (!out.some((o) => o.id === n.id)) out.push(n);
    for (const id of v.added) {
      const a = active.find((x) => x.id === id);
      if (a && !out.some((o) => o.id === id)) out.push(a);
    }
    return out;
  }, [crew, active, base, v.added]);
  const toAdd = crew.kind === 'crew' ? active.filter((a) => !people.some((p) => p.id === a.id)).sort((a, b) => a.name.localeCompare(b.name)) : [];
  const order = people.map((p) => p.id);
  const machines = useMemo(() => {
    const usable = machinesList.items.filter((m) => m.status !== 'retired').map((m) => ({ id: m.id, name: m.name }));
    const kept = (base?.machines ?? []).filter((m) => !usable.some((u) => u.id === m.machine_id)).map((m) => ({ id: m.machine_id, name: m.name }));
    return [...usable, ...kept];
  }, [machinesList.items, base]);

  const set = (next: Partial<Typed>) => !busy && setV((prev) => ({ ...prev, ...next }));
  const { body, shown, alone } = bodyOf(job, day, key, replaces, v, {}, order);
  const total = (body.people ?? []).reduce((s, p) => s + (hundredths(p.hours) ?? 0), 0);
  const sum = (() => {
    if (v.worked === 'no' || isEmpty(body)) return null;
    return R.summary(body.people?.length ?? 0, hoursText(total), (body.items ?? []).filter((i) => i.job_item_id).length, alone && !alone.rest ? hoursText(alone.units) : undefined, (body.items ?? []).some((i) => !i.job_item_id));
  })();
  // AM-545 D 2: the hours placed at the items, quiet, never a refusal.
  const placed =
    v.worked === 'yes' && total > 0 && (body.items ?? []).some((i) => i.job_item_id)
      ? R.placedLine(hoursText((body.items ?? []).reduce((s, i) => s + rowUnits(i), 0)), hoursText(total))
      : null;
  // AM-556 A 2: under "Who worked", the total.
  const peopleWithHours = (body.people ?? []).filter((p) => {
    const r = readHours(p.hours);
    return r.kind === 'ok' && r.units > 0;
  });
  const eightForAll = () => set({ hours: { ...v.hours, ...Object.fromEntries(people.filter((p) => !filled(v.hours[p.id])).map((p) => [p.id, '8'])) } });

  const send = async (conf: Confirm) => {
    if (busy) return;
    // con6q_review F-Q1: Save by Enter shows the quantities as they are read, as leaving the field does.
    const asRead = Object.fromEntries(Object.entries(v.qty).map(([id, q]) => [id, readsAsQuantity(q) ? readQuantity(q) : q]));
    const typed = Object.entries(asRead).some(([id, q]) => q !== v.qty[id]) ? { ...v, qty: asRead } : v;
    if (typed !== v) setV(typed);
    const { body: b, places, shown: rows } = bodyOf(job, day, key, replaces, typed, conf, order);
    const own = ownErrors(typed, rows);
    if (Object.keys(own).length) {
      setBanner(null);
      setQuestion(null);
      setFields(own);
      return;
    }
    if (isEmpty(b)) {
      setFields({});
      setBanner(R.T_NOTHING);
      focusLater(() => bannerRef.current);
      return;
    }
    setFields({});
    setBanner(null);
    setQuestion(null);
    const org = orgRef.current;
    const res = (await run(() => sendReport(b))) as Res | 'busy';
    if (res === 'busy' || res === null || orgRef.current !== org) return;
    const said = (words: string | null) => {
      setBanner(words ?? R.T_SAVE_FAILED);
      focusLater(() => bannerRef.current);
    };
    if (res?.status === 201 && isReport(res.data)) return onStored(res.data);
    if (res?.status === 200 && isReport(res.data)) {
      if (sameAsTyped(res.data, b)) return onStored(res.data);
      setQuestion({ kind: 'first', report: res.data });
      focusLater(() => questionRef.current);
      return;
    }
    if (lostAnswer(res)) return said(R.T_LOST);
    if (res?.status === 429) return said(R.T_TOO_MANY);
    const code = codeOf(res);
    if (code === 'quantity_over' && Array.isArray(res?.data?.items)) {
      setQuestion({ kind: 'over', items: res!.data.items as OverItem[], words: detailOf(res) ?? '', conf });
      focusLater(() => questionRef.current);
      return;
    }
    // AM-552 B 7 (CON-6b): another crew of the job sent this day; the server's words, "Yes, save it" or "Go back".
    if (code === 'other_crew_sent') {
      setQuestion({ kind: 'otherCrew', words: detailOf(res) ?? '', conf });
      focusLater(() => questionRef.current);
      return;
    }
    if ((code === 'report_exists' || code === 'report_changed') && isReport(res?.data?.report)) {
      setQuestion({ kind: 'exists', report: res!.data.report as Report, words: detailOf(res) ?? '' });
      focusLater(() => questionRef.current);
      return;
    }
    if (code === 'invalid_report') {
      const at: Record<string, string> = {};
      const rest: string[] = [];
      for (const p of problemsOf(res)) {
        if (typeof p.detail !== 'string') continue;
        // AM-552 B 6 (F-O2): an item's hours and a machine's hours stand at their own field
        // (AM-556 A 2: People at People; Hours each, or the total kept, at Hours each).
        const at0 = p.place ? places[p.place] : undefined;
        const place =
          at0?.startsWith('item:') && p.field === 'workers'
            ? `w:${at0.slice(5)}`
            : at0?.startsWith('item:') && (p.field === 'hours_each' || p.field === 'crew_hours')
              ? `e:${at0.slice(5)}`
              : at0?.startsWith('machine:') && p.field === 'hours'
                ? `hours:${at0.slice(8)}`
                : at0;
        const target = place ?? (p.place === 'report' && p.field === 'no_work_reason' ? 'reason' : p.place === 'report' && p.field === 'note' ? 'note' : null);
        if (target && !at[target]) at[target] = p.detail;
        else rest.push(p.detail);
      }
      setFields(at);
      if (rest.length || !Object.keys(at).length) said([detailOf(res), ...rest].filter(Boolean).join(' '));
      return;
    }
    said(detailOf(res));
  };

  // "Correct it with my numbers": a correction of the report that counts, with a new key.
  const correctWithMine = (report: Report) => {
    setReplaces(report.id);
    setKey(newClientKey());
    setQuestion(null);
    setBanner(null);
    focusLater(() => formRef.current?.querySelector<HTMLElement>('h4'));
  };

  // A quantity, on leaving the field: the number as it is read, "1,234" → "1234" (AM-552 B 1).
  const quantityAsRead = (id: string) => {
    const typed = v.qty[id] ?? '';
    const read = readQuantity(typed);
    if (read !== typed) set({ qty: { ...v.qty, [id]: read } });
  };

  // AM-556 A 2: People follows "Who worked" until typed into; typing into People or Hours each makes the pair his (a total kept goes).
  const setPair = (key: string, part: 'workers' | 'each', text: string) => {
    const crew = { ...v.crew };
    delete crew[key];
    set({ crew, [part]: { ...v[part], [key]: text } } as Partial<Typed>);
  };
  const pairFields = (key: string) => {
    const st = shown[key];
    return (
      <>
        <Hours
          id={`${uid}-w-${key}`}
          label={R.T_PEOPLE}
          value={st?.people ?? ''}
          error={fields[`w:${key}`]}
          busy={busy}
          whole
          onChange={(t) => setPair(key, 'workers', t)}
          onFocus={(el) => st?.following && st.people && el.select()}
          wide
        />
        <Hours
          id={`${uid}-e-${key}`}
          label={R.T_HOURS_EACH}
          value={v.each[key] ?? ''}
          error={fields[`e:${key}`] ?? (key === OTHER ? fields[`item:${OTHER}`] : undefined)}
          busy={busy}
          onChange={(t) => setPair(key, 'each', t)}
          wide
        />
      </>
    );
  };
  // Under a row: "Total 28 h" once both are there (or the total kept); one item alone: "All 33 h are on this item.";
  // one item and other work: "The other 31 h are on this item." (AM-560 1), nothing when nothing is left.
  const rowLine = (key: string) => {
    if (alone?.id === key && !alone.rest) return <p className="mt-2 text-sm text-gray-700">{R.allOnItem(hoursText(alone.units))}</p>;
    if (alone?.id === key) return alone.units > 0 ? <p className="mt-2 text-sm text-gray-700">{R.restOnItem(hoursText(alone.units))}</p> : null;
    const st = shown[key];
    return st?.total ? <p className="mt-2 text-sm text-gray-700">{R.rowTotal(hoursText(st.units))}</p> : null;
  };

  const title = replaces ? R.correctTitle(weekday, day) : R.fillTitle(weekday, day);
  return (
    <Card padding className="mt-3 border border-gray-200">
      <form ref={formRef} noValidate aria-labelledby={`${uid}-title`} className="space-y-5" onSubmit={(e: FormEvent) => (e.preventDefault(), void send({}))}>
        <h4 id={`${uid}-title`} tabIndex={-1} className="text-base font-semibold text-gray-900 focus:outline-none">
          {title}
        </h4>

        <fieldset>
          <legend className={labelCls}>{R.T_DID_WORK}</legend>
          <div className="mt-1 flex flex-wrap gap-4">
            {(['yes', 'no'] as const).map((w) => (
              <label key={w} className="flex min-h-11 items-center gap-2 text-sm text-gray-900">
                <input type="radio" name={`${uid}-worked`} className="h-5 w-5" checked={v.worked === w} onChange={() => set({ worked: w })} />
                {w === 'yes' ? R.T_YES : R.T_NO_WORK_DAY}
              </label>
            ))}
          </div>
        </fieldset>

        {v.worked === 'no' ? (
          <>
            <fieldset>
              <legend className={labelCls}>{R.T_WHY}</legend>
              <div className="mt-1 flex flex-wrap gap-4">
                {NO_WORK_REASONS.map((r) => (
                  <label key={r} className="flex min-h-11 items-center gap-2 text-sm text-gray-900">
                    <input
                      type="radio"
                      name={`${uid}-reason`}
                      className="h-5 w-5"
                      checked={v.reason === r}
                      aria-invalid={fields.reason ? true : undefined}
                      aria-describedby={fields.reason ? `${uid}-reason-error` : undefined}
                      onChange={() => set({ reason: r })}
                    />
                    {R.REASON_WORDS[r]}
                  </label>
                ))}
              </div>
              {fields.reason && (
                <p id={`${uid}-reason-error`} className="mt-1 text-xs text-red-600">
                  {fields.reason}
                </p>
              )}
            </fieldset>
            <div>
              <label htmlFor={`${uid}-why`} className={labelCls}>
                {R.T_WHY}
              </label>
              <input id={`${uid}-why`} type="text" maxLength={200} className={`${fieldCls} mt-1 text-base`} value={v.why} aria-disabled={busy} onChange={(e) => set({ why: e.target.value })} />
            </div>
          </>
        ) : (
          <>
            <fieldset>
              <legend className="text-sm font-semibold text-gray-900">{R.T_WHO_WORKED}</legend>
              {(persons.isLoading || crew.kind === 'loading') && <p className="mt-1 text-sm text-gray-500">{R.T_PEOPLE_LOADING}</p>}
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {people.map((p) => (
                  <Hours
                    key={p.id}
                    id={`${uid}-p-${p.id}`}
                    label={p.name}
                    value={v.hours[p.id] ?? ''}
                    error={fields[`person:${p.id}`]}
                    busy={busy}
                    onChange={(h) => set({ hours: { ...v.hours, [p.id]: h } })}
                  />
                ))}
              </div>
              {peopleWithHours.length > 0 && <p className="mt-2 text-sm text-gray-800">{R.peopleTotal(peopleWithHours.length, hoursText(total))}</p>}
              <div className="mt-3 flex flex-wrap items-end gap-3">
                {people.length > 0 && (
                  <button type="button" className={button2Cls} aria-disabled={busy} onClick={eightForAll}>
                    {R.T_EIGHT_FOR_ALL}
                  </button>
                )}
                {toAdd.length > 0 && (
                  <div className="w-full sm:max-w-xs">
                    <label htmlFor={`${uid}-add-person`} className={labelCls}>
                      {R.T_ADD_PERSON}
                    </label>
                    <select
                      id={`${uid}-add-person`}
                      className={`${fieldCls} mt-1 text-base`}
                      value=""
                      aria-disabled={busy}
                      onChange={(e) => e.target.value && set({ added: [...v.added, e.target.value] })}
                    >
                      <option value="">{R.T_CHOOSE_PERSON}</option>
                      {toAdd.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-sm font-semibold text-gray-900">{R.T_WHAT_DONE}</legend>
              <div className="mt-2 space-y-3">
                {shownItems.map((i) => {
                  const id = i.id as string;
                  return (
                    <div key={id} className="rounded-lg border border-gray-200 p-3">
                      <p id={`${uid}-i-${id}`} className="break-words text-sm font-medium text-gray-900">
                        {i.description}
                      </p>
                      <p className="text-xs text-gray-600">{R.soFar(i.reported_to_date ?? '0', i.quantity, i.unit)}</p>
                      <div className="mt-2 grid grid-cols-2 gap-3 sm:max-w-xl sm:grid-cols-3">
                        <div className="col-span-2 sm:col-span-1">
                          <Hours
                            id={`${uid}-q-${id}`}
                            label={`${R.T_QUANTITY} (${i.unit})`}
                            value={v.qty[id] ?? ''}
                            error={fields[`item:${id}`]}
                            busy={busy}
                            onChange={(q) => set({ qty: { ...v.qty, [id]: q } })}
                            onBlur={() => quantityAsRead(id)}
                            wide
                          />
                        </div>
                        {pairFields(id)}
                      </div>
                      {rowLine(id)}
                    </div>
                  );
                })}
                {more.length > 0 && (
                  <div className="sm:max-w-md">
                    <label htmlFor={`${uid}-add-item`} className={labelCls}>
                      {R.T_ADD_ITEM}
                    </label>
                    <select
                      id={`${uid}-add-item`}
                      className={`${fieldCls} mt-1 text-base`}
                      value=""
                      aria-disabled={busy}
                      onChange={(e) => e.target.value && set({ open: [...v.open, e.target.value] })}
                    >
                      <option value="">{R.T_CHOOSE_ITEM}</option>
                      {more.map((i) => (
                        <option key={i.id} value={i.id}>
                          {i.description}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="rounded-lg border border-gray-200 p-3">
                  <p id={`${uid}-i-${OTHER}`} className="break-words text-sm font-medium text-gray-900">
                    {R.T_OTHER_WORK}
                  </p>
                  <div className="mt-2 grid grid-cols-2 gap-3 sm:max-w-md">{pairFields(OTHER)}</div>
                  {rowLine(OTHER)}
                </div>
                {placed && <p className="text-sm text-gray-600">{placed}</p>}
              </div>
            </fieldset>

            <fieldset>
              <legend className="text-sm font-semibold text-gray-900">{R.T_EQUIPMENT}</legend>
              <div className="mt-2 space-y-3">
                {v.machines.map((m) => (
                  <div key={m.key} className="grid grid-cols-1 gap-3 rounded-lg border border-gray-200 p-3 sm:grid-cols-[2fr_1fr_2fr_auto] sm:items-end">
                    <div className="min-w-0">
                      <label htmlFor={`${uid}-m-${m.key}`} className={labelCls}>
                        {R.T_EQUIPMENT}
                      </label>
                      <select
                        id={`${uid}-m-${m.key}`}
                        className={`${fieldCls} mt-1 text-base`}
                        value={m.machineId}
                        aria-invalid={fields[`machine:${m.key}`] ? true : undefined}
                        aria-describedby={fields[`machine:${m.key}`] ? `${uid}-m-${m.key}-error` : undefined}
                        aria-disabled={busy}
                        onChange={(e) => set({ machines: v.machines.map((x) => (x.key === m.key ? { ...x, machineId: e.target.value } : x)) })}
                      >
                        <option value="">{R.T_CHOOSE_EQUIPMENT}</option>
                        {machines.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                      {fields[`machine:${m.key}`] && (
                        <p id={`${uid}-m-${m.key}-error`} className="mt-1 text-xs text-red-600">
                          {fields[`machine:${m.key}`]}
                        </p>
                      )}
                    </div>
                    <Hours id={`${uid}-mh-${m.key}`} label={R.T_HOURS} value={m.hours} error={fields[`hours:${m.key}`]} busy={busy} onChange={(h) => set({ machines: v.machines.map((x) => (x.key === m.key ? { ...x, hours: h } : x)) })} wide />
                    <div className="min-w-0">
                      <label htmlFor={`${uid}-mi-${m.key}`} className={labelCls}>
                        {R.T_ON}
                      </label>
                      <select
                        id={`${uid}-mi-${m.key}`}
                        className={`${fieldCls} mt-1 text-base`}
                        value={m.itemId}
                        aria-disabled={busy}
                        onChange={(e) => set({ machines: v.machines.map((x) => (x.key === m.key ? { ...x, itemId: e.target.value } : x)) })}
                      >
                        <option value="">{R.T_WHOLE_JOB}</option>
                        {items.map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.description}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button type="button" className={button2Cls} aria-disabled={busy} onClick={() => set({ machines: v.machines.filter((x) => x.key !== m.key) })}>
                      {R.T_REMOVE}
                    </button>
                  </div>
                ))}
                <button type="button" className={button2Cls} aria-disabled={busy} onClick={() => set({ machines: [...v.machines, { key: rowKey(), machineId: '', itemId: '', hours: '' }] })}>
                  {R.T_ADD_EQUIPMENT}
                </button>
              </div>
            </fieldset>
          </>
        )}

        <div>
          <label htmlFor={`${uid}-note`} className={labelCls}>
            {R.T_NOTE}
          </label>
          <textarea
            id={`${uid}-note`}
            maxLength={500}
            rows={2}
            className={`${fieldCls} mt-1 text-base`}
            value={v.note}
            aria-invalid={fields.note ? true : undefined}
            aria-disabled={busy}
            onChange={(e) => set({ note: e.target.value })}
          />
          {fields.note && <p className="mt-1 text-xs text-red-600">{fields.note}</p>}
        </div>

        {(persons.error || machinesList.error) && <Banner text={R.T_LISTS_FAILED} />}
        {sum && <p className="text-sm text-gray-800">{sum}</p>}
        <div ref={bannerRef} tabIndex={-1} className="focus:outline-none">
          <Banner text={banner} className="" />
        </div>

        {question && (
          <div className="rounded-lg bg-amber-50 p-3">
            <p ref={questionRef} tabIndex={-1} role="alert" className="text-sm font-medium text-gray-900 focus:outline-none">
              {question.kind === 'first' ? R.T_FIRST_ARRIVED : question.words}
            </p>
            {question.kind === 'over' && (
              <>
                <ul className="mt-2 list-disc pl-5 text-sm text-gray-800">
                  {question.items.map((i) => (
                    <li key={i.job_item_id}>{R.overLine(i.description, i.today, i.to_date, i.quantity, i.unit)}</li>
                  ))}
                </ul>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className={buttonCls} aria-disabled={busy} onClick={() => void send({ ...question.conf, more: true })}>
                    {R.T_YES_SAVE}
                  </button>
                  <button type="button" className={button2Cls} onClick={() => setQuestion(null)}>
                    {R.T_GO_BACK}
                  </button>
                </div>
              </>
            )}
            {question.kind === 'otherCrew' && (
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" className={buttonCls} aria-disabled={busy} onClick={() => void send({ ...question.conf, otherCrew: true })}>
                  {R.T_YES_SAVE}
                </button>
                <button type="button" className={button2Cls} onClick={() => setQuestion(null)}>
                  {R.T_GO_BACK}
                </button>
              </div>
            )}
            {(question.kind === 'exists' || question.kind === 'first') && (
              <>
                <ReportView job={job} reportId={question.report.id} weekday={weekday} handed={question.report} takeFocus={false} onOpen={() => {}} onClose={() => setQuestion(null)} />
                <button type="button" className={`${buttonCls} mt-3`} onClick={() => correctWithMine(question.report)}>
                  {R.T_CORRECT_MINE}
                </button>
              </>
            )}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button type="submit" className={buttonCls} aria-disabled={busy}>
            {busy ? R.T_SAVING : R.T_SAVE}
          </button>
          <button type="button" className={button2Cls} aria-disabled={busy} onClick={() => !busy && onCancel()}>
            {R.T_CANCEL}
          </button>
        </div>
      </form>
    </Card>
  );
};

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
// alone, no other work and its work hours empty: all the hours are its (shown
// in grey, said in the line, sent). The equipment (chosen from the list,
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
  crew: Record<string, string>;
  open: string[];
  // People added with "Add a person" (AM-546 2), in the order chosen.
  added: string[];
  machines: MachineRow[];
  note: string;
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
// cannot be read is sent as typed, and the server's refusal stands at the field.
export const readQuantity = (s: string): string => {
  const t = s.trim();
  const c = quantityCommas(t);
  const m = c === null ? null : /^(\d*)(?:\.(\d*))?$/.exec(c);
  if (!m || (m[1] === '' && (m[2] ?? '') === '')) return t;
  const whole = m[1].replace(/^0+(?=\d)/, '') || '0';
  const frac = (m[2] ?? '').replace(/0+$/, '');
  return frac ? `${whole}.${frac}` : whole;
};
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
const hoursText = (h: number) => `${Math.floor(h / 100)}${h % 100 ? `.${String(h % 100).padStart(2, '0').replace(/0$/, '')}` : ''}`;

// A row of the server's answer that was typed: the answer also lists "No item"
// for labour without crew hours, and an item that only had equipment on it.
const typedRow = (i: { quantity: string; crew_hours: string }) => Number(i.quantity) !== 0 || Number(i.crew_hours) !== 0;

const fromReport = (job: Job, report: Report): Typed => {
  const r = { ...report, items: report.items.filter(typedRow) };
  const withId = job.items.filter((i) => i.id);
  const reported = r.items.filter((i) => i.job_item_id).map((i) => i.job_item_id as string);
  const open = [...withId.slice(0, OPEN_ITEMS).map((i) => i.id as string), ...reported.filter((id) => !withId.slice(0, OPEN_ITEMS).some((i) => i.id === id))];
  const other = r.items.find((i) => !i.job_item_id);
  return {
    worked: r.no_work ? 'no' : 'yes',
    reason: r.no_work_reason ?? '',
    why: r.no_work_note,
    hours: Object.fromEntries(r.people.map((p) => [p.person_id, p.hours])),
    qty: Object.fromEntries(r.items.filter((i) => i.job_item_id).map((i) => [i.job_item_id as string, i.quantity])),
    crew: { ...Object.fromEntries(r.items.filter((i) => i.job_item_id).map((i) => [i.job_item_id as string, i.crew_hours])), ...(other ? { [OTHER]: other.crew_hours } : {}) },
    open,
    added: [],
    machines: r.machines.map((m) => ({ key: rowKey(), machineId: m.machine_id, itemId: m.job_item_id ?? '', hours: m.hours })),
    note: r.note,
  };
};
export const emptyTyped = (job: Job): Typed => ({
  worked: 'yes', reason: '', why: '', hours: {}, qty: {}, crew: {}, added: [],
  open: job.items.filter((i) => i.id).slice(0, OPEN_ITEMS).map((i) => i.id as string), machines: [], note: '',
});

// The work hours one item takes when it stands alone (AM-545 D 3): exactly one
// item filled in, no other work, its own work hours empty, and people's hours.
const allHoursItem = (v: Typed): { id: string; total: string } | null => {
  const total = Object.values(v.hours).reduce((n, h) => n + (filled(h) ? hundredths(h) ?? 0 : 0), 0);
  const items = v.open.filter((id) => filled(v.qty[id]) || filled(v.crew[id]));
  if (total <= 0 || items.length !== 1 || filled(v.crew[OTHER]) || filled(v.crew[items[0]])) return null;
  return { id: items[0], total: hoursText(total) };
};

// The body, and what each row of it stands for (a problem's place: "person 2").
// `order`: the people as they stand on the form.
const bodyOf = (job: Job, day: string, key: string, replaces: string | null, v: Typed, conf: Confirm, order: string[] = []) => {
  const places: Record<string, string> = {};
  const body: ReportBody = { job_id: job.id, day, client_key: key, note: v.note.trim() };
  if (replaces) body.replaces = replaces;
  if (conf.more) body.confirm_more = true;
  if (conf.otherCrew) body.confirm_other_crew = true;
  if (v.worked === 'no') {
    body.no_work = true;
    body.no_work_reason = v.reason;
    body.no_work_note = v.why.trim();
    return { body, places };
  }
  const ids = [...order.filter((id) => id in v.hours), ...Object.keys(v.hours).filter((id) => !order.includes(id))];
  body.people = ids.filter((id) => filled(v.hours[id])).map((person_id) => ({ person_id, hours: typedNumber(v.hours[person_id]) }));
  const alone = allHoursItem(v);
  body.people.forEach((p, k) => (places[`person ${k + 1}`] = `person:${p.person_id}`));
  const items = v.open
    .filter((id) => filled(v.qty[id]) || filled(v.crew[id]))
    .map((id) => ({ job_item_id: id as string | null, quantity: filled(v.qty[id]) ? readQuantity(v.qty[id]) : '0', crew_hours: filled(v.crew[id]) ? typedNumber(v.crew[id]) : alone?.id === id ? alone.total : '0' }));
  if (filled(v.crew[OTHER])) items.push({ job_item_id: null, quantity: '0', crew_hours: typedNumber(v.crew[OTHER]) });
  body.items = items;
  items.forEach((i, k) => (places[`item ${k + 1}`] = `item:${i.job_item_id ?? OTHER}`));
  const rows = v.machines.filter((m) => m.machineId && filled(m.hours));
  body.machines = rows.map((m) => ({ machine_id: m.machineId, job_item_id: m.itemId || null, hours: typedNumber(m.hours) }));
  rows.forEach((m, k) => (places[`equipment ${k + 1}`] = `machine:${m.key}`));
  return { body, places };
};
const isEmpty = (b: ReportBody) => !b.no_work && !b.people?.length && !b.items?.length && !b.machines?.length && !b.note;

// What the server stored first is what is typed now (B 7).
const sameAsTyped = (r: Report, b: ReportBody) => {
  if (r.no_work !== !!b.no_work || (r.note ?? '') !== (b.note ?? '')) return false;
  if (b.no_work) return (r.no_work_reason ?? '') === (b.no_work_reason ?? '') && r.no_work_note === (b.no_work_note ?? '');
  const people = b.people ?? [];
  if (people.length !== r.people.length || people.some((p) => !r.people.some((x) => x.person_id === p.person_id && same(x.hours, p.hours)))) return false;
  const items = (b.items ?? []).filter(typedRow);
  const stored = r.items.filter(typedRow);
  if (items.length !== stored.length || items.some((i) => !stored.some((x) => x.job_item_id === i.job_item_id && same(x.quantity, i.quantity) && same(x.crew_hours, i.crew_hours)))) return false;
  const machines = b.machines ?? [];
  return machines.length === r.machines.length && machines.every((m) => r.machines.some((x) => x.machine_id === m.machine_id && (x.job_item_id ?? null) === m.job_item_id && same(x.hours, m.hours)));
};

const Hours: FC<{ id: string; label: string; value: string; error?: string; busy: boolean; onChange: (v: string) => void; onBlur?: () => void; wide?: boolean; placeholder?: string }> = ({
  id,
  label,
  value,
  error,
  busy,
  onChange,
  onBlur,
  wide,
  placeholder,
}) => (
  <div className="min-w-0">
    <label htmlFor={id} className={labelCls}>
      {label}
    </label>
    <input
      id={id}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      className={`${fieldCls} mt-1 text-base ${wide ? '' : 'sm:max-w-[8rem]'}`}
      value={value}
      placeholder={placeholder}
      aria-invalid={error ? true : undefined}
      aria-describedby={error ? `${id}-error` : undefined}
      aria-disabled={busy}
      onChange={(e) => !busy && onChange(e.target.value)}
      onBlur={onBlur}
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
  const { body } = bodyOf(job, day, key, replaces, v, {}, order);
  const alone = v.worked === 'yes' ? allHoursItem(v) : null;
  const total = (body.people ?? []).reduce((s, p) => s + (hundredths(p.hours) ?? 0), 0);
  const sum = (() => {
    if (v.worked === 'no' || isEmpty(body)) return null;
    return R.summary(body.people?.length ?? 0, hoursText(total), (body.items ?? []).filter((i) => i.job_item_id).length, alone?.total);
  })();
  // AM-545 D 2: the hours placed at the items, quiet, never a refusal.
  const placed =
    v.worked === 'yes' && total > 0 && (body.items ?? []).some((i) => i.job_item_id)
      ? R.placedLine(hoursText((body.items ?? []).reduce((s, i) => s + (hundredths(i.crew_hours) ?? 0), 0)), hoursText(total))
      : null;
  const eightForAll = () => set({ hours: { ...v.hours, ...Object.fromEntries(people.filter((p) => !filled(v.hours[p.id])).map((p) => [p.id, '8'])) } });

  const send = async (conf: Confirm) => {
    if (busy) return;
    const { body: b, places } = bodyOf(job, day, key, replaces, v, conf, order);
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
        // AM-552 B 6 (F-O2): an item's work hours and a machine's hours stand at their own field.
        const at0 = p.place ? places[p.place] : undefined;
        const place =
          at0?.startsWith('item:') && at0 !== `item:${OTHER}` && p.field === 'crew_hours'
            ? `crew:${at0.slice(5)}`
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
              <p className="mt-1 text-xs text-gray-600">{R.T_WORK_HINT}</p>
              <div className="mt-2 space-y-3">
                {shownItems.map((i) => {
                  const id = i.id as string;
                  return (
                    <div key={id} className="rounded-lg border border-gray-200 p-3">
                      <p id={`${uid}-i-${id}`} className="break-words text-sm font-medium text-gray-900">
                        {i.description}
                      </p>
                      <p className="text-xs text-gray-600">{R.soFar(i.reported_to_date ?? '0', i.quantity, i.unit)}</p>
                      <div className="mt-2 grid grid-cols-2 gap-3 sm:max-w-md">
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
                        <Hours
                          id={`${uid}-c-${id}`}
                          label={R.T_WORK_HOURS}
                          value={v.crew[id] ?? ''}
                          error={fields[`crew:${id}`]}
                          placeholder={alone?.id === id ? alone.total : undefined}
                          busy={busy}
                          onChange={(c) => set({ crew: { ...v.crew, [id]: c } })}
                          wide
                        />
                      </div>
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
                  <p className="break-words text-sm font-medium text-gray-900">{R.T_OTHER_WORK}</p>
                  <div className="mt-2 sm:max-w-[12rem]">
                    <Hours id={`${uid}-other`} label={R.T_WORK_HOURS} value={v.crew[OTHER] ?? ''} error={fields[`item:${OTHER}`]} busy={busy} onChange={(c) => set({ crew: { ...v.crew, [OTHER]: c } })} wide />
                  </div>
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

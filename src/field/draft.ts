// CON-6P — the draft (AM-542 B 8; CON-T2 6.8): one per job and day, kept in
// this phone's storage at every change, taken away when the report is stored
// and after 7 days. It is kept under a name made from a hash of the secret,
// never the secret, and holds ids, hours, quantities, the notes and the
// client_key: no name, no job name. Storage that throws, is full or holds a
// broken value: the page works without it (every call here is guarded).
import { sha256Hex } from './sha256';

export const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const PREFIX = 'con6p.draft.';
const ID = /^[0-9a-f-]{36}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export type MachineRow = { row: string; id: string; item: string | null; h: string };
/**
 * An item as typed (AM-556 A 2): `q` the quantity; `w` "People", present only
 * once he typed into it (absent: it follows "Who worked"); `e` "Hours each";
 * `h` a total kept from a report sent before, or from a draft of the old kind,
 * that did not divide into a pair: sent again until he types People or Hours each.
 */
export type ItemTyped = { q: string; h: string; w?: string; e?: string };
/** Other work as typed: the same pair, no quantity (`h` of the old kind lives in Draft.other). */
export type PairTyped = { w?: string; e?: string };

export type Draft = {
  v: 1;
  link: string; // the tag of the link (hash), never the secret
  job: string;
  day: string;
  saved: number;
  key: string; // the client_key, one per typed report (B 7)
  replaces: string | null;
  worked: 'yes' | 'no' | null;
  reason: string;
  why: string;
  note: string;
  people: Record<string, string>;
  items: Record<string, ItemTyped>;
  opened: string[]; // the items opened beyond the first five
  other: string; // "Other work (travel, waiting)": a total kept (see ItemTyped.h)
  otherPair?: PairTyped; // Other work's People and Hours each (AM-556 A 2)
  machines: MachineRow[];
  // AM-556 A 2: 1 = items hold People × Hours each. Absent: a draft of the old
  // kind, whose `h` and `other` are totals (read once by report.ts readOldDraft).
  pairs?: 1;
};

/** The tag of a link: a hash of the secret, under its own label (so it is never the server's stored hash). */
export function linkTag(secret: string): string {
  return sha256Hex(`ai-bookkeeping field draft v1|${secret}`).slice(0, 32);
}

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const nameOf = (tag: string, job: string, day: string) => `${PREFIX}${tag}.${job}.${day}`;

const isText = (v: unknown): v is string => typeof v === 'string';
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A stored value as a Draft, or null when it is broken in any way. */
export function asDraft(v: unknown): Draft | null {
  if (!isObj(v) || v.v !== 1) return null;
  const { link, job, day, saved, key, replaces, worked, reason, why, note, people, items, opened, other, otherPair, pairs, machines } = v;
  if (!isText(link) || !isText(job) || !ID.test(job) || !isText(day) || !DAY.test(day)) return null;
  if (typeof saved !== 'number' || !Number.isFinite(saved) || !isText(key) || !ID.test(key)) return null;
  if (!(replaces === null || (isText(replaces) && ID.test(replaces)))) return null;
  if (!(worked === null || worked === 'yes' || worked === 'no')) return null;
  if (!isText(reason) || !isText(why) || !isText(note) || !isText(other)) return null;
  if (!isObj(people) || !Object.entries(people).every(([k, x]) => ID.test(k) && isText(x))) return null;
  const pairOk = (x: Record<string, unknown>) => (x.w === undefined || isText(x.w)) && (x.e === undefined || isText(x.e));
  if (!isObj(items) || !Object.entries(items).every(([k, x]) => ID.test(k) && isObj(x) && isText(x.q) && isText(x.h) && pairOk(x))) return null;
  if (!(otherPair === undefined || (isObj(otherPair) && pairOk(otherPair)))) return null;
  if (!(pairs === undefined || pairs === 1)) return null;
  if (!Array.isArray(opened) || !opened.every((x) => isText(x) && ID.test(x))) return null;
  if (!Array.isArray(machines)) return null;
  for (const m of machines) {
    if (!isObj(m) || !isText(m.row) || !isText(m.id) || !ID.test(m.id) || !isText(m.h)) return null;
    if (!(m.item === null || (isText(m.item) && ID.test(m.item)))) return null;
  }
  return v as unknown as Draft;
}

export function loadDraft(tag: string, job: string, day: string, now: number): Draft | null {
  const st = store();
  if (!st) return null;
  const name = nameOf(tag, job, day);
  try {
    const raw = st.getItem(name);
    if (raw === null) return null;
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
    const d = asDraft(parsed);
    if (!d || d.link !== tag || d.job !== job || d.day !== day || now - d.saved > MAX_AGE_MS || d.saved > now + MAX_AGE_MS) {
      st.removeItem(name);
      return null;
    }
    return d;
  } catch {
    return null;
  }
}

export function saveDraft(d: Draft): void {
  const st = store();
  if (!st) return;
  try {
    st.setItem(nameOf(d.link, d.job, d.day), JSON.stringify(d));
  } catch {
    // Full or refused: the page works without it.
  }
}

export function removeDraft(tag: string, job: string, day: string): void {
  const st = store();
  if (!st) return;
  try {
    st.removeItem(nameOf(tag, job, day));
  } catch {
    // nothing to do
  }
}

/** The days of a job with a live draft of this link; and every draft past 7 days (or broken) taken away. */
export function draftDays(tag: string, job: string, now: number): Set<string> {
  return new Set(draftsOf(tag, job, now).keys());
}

/** The live drafts of a job of this link, by day (AM-552 B 4: what each one corrects); the rest as draftDays. */
export function draftsOf(tag: string, job: string, now: number): Map<string, Draft> {
  const days = new Map<string, Draft>();
  const st = store();
  if (!st) return days;
  try {
    const names: string[] = [];
    for (let i = 0; i < st.length; i++) {
      const k = st.key(i);
      if (k && k.startsWith(PREFIX)) names.push(k);
    }
    for (const name of names) {
      let d: Draft | null = null;
      try {
        d = asDraft(JSON.parse(st.getItem(name) ?? 'null'));
      } catch {
        d = null;
      }
      if (!d || now - d.saved > MAX_AGE_MS || d.saved > now + MAX_AGE_MS || name !== nameOf(d.link, d.job, d.day)) {
        st.removeItem(name);
        continue;
      }
      if (d.link === tag && d.job === job) days.set(d.day, d);
    }
  } catch {
    // The page works without it.
  }
  return days;
}

// CON-6S commit 1 — the office form (AM-560 1), the same as the phone: one item
// with a quantity, its "People" and "Hours each" empty, hours at "Other work":
// the item gets what is left and says "The other 31 h are on this item."; that
// number is the crew_hours sent. Nothing left, or more placed than worked: 0
// for the item and "34 of 33 h placed.". Typing into the item's two fields, or
// a second item with a quantity: AM-556 A 2. The 40 days are the phone's own
// (src/field/con6s.days.testkit.json, read as data: the page's guard).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';
import { seedPerson } from '@/test/constructionStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: JobWired;
let maple: ReturnType<typeof seedMapleJob>;
const CLIENT = 'c11e0000-0000-4000-8000-0000000000cc';
const TZ = process.env.TZ;

beforeEach(() => {
  process.env.TZ = 'UTC';
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireJobs(mock, () => h.org.activeOrgId);
  maple = seedMapleJob(w, 'org-1');
  w.cs.today = '2026-12-29';
  w.es.of('org-1').clients.push({ id: CLIENT, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
});
afterEach(() => {
  process.env.TZ = TZ;
  vi.restoreAllMocks();
});

const accept = (): StubJob => {
  const est = maple.e;
  const res = w.js.accept(est.id, {
    version_no: est.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
    start_date: '2026-12-01', crew_id: maple.crew!.id, foreman_id: maple.dave!.id, superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id,
  });
  expect(res.status).toBe(201);
  return w.js.of('org-1').jobs.at(-1)!;
};
const crewOfThree = () => {
  const tomas = seedPerson(maple.o, { full_name: 'Tomas Reyes' });
  const ben = seedPerson(maple.o, { full_name: 'Ben Clarke' });
  [tomas, ben].forEach((p, i) =>
    maple.o.members.push({ id: `mem0000${i}`, crew: maple.crew!.id, person_id: p.id, role: i ? 'labourer' : 'operator', role_label: '', position: i + 1, active_from: '2026-03-02', active_to: null } as never),
  );
  return { tomas, ben };
};
const days = () => screen.getByRole('heading', { level: 3, name: 'Daily reports' }).closest('section') as HTMLElement;
const openProject = async (job: StubJob) => {
  renderJobs({ path: `/accounting/projects/${job.project.id}` });
  await findJobHeading(job.job_number);
  openRow('Daily reports');
  await waitFor(() => expect(within(days()).queryByText('Loading the daily reports…')).toBeNull());
};
const dayRow = (text: string) => within(days()).getAllByRole('listitem').find((li) => li.parentElement?.getAttribute('aria-labelledby') && li.textContent?.startsWith(text))!;
const form = () => screen.getByRole('form') as HTMLElement;
const fillIn = async (day: string) => {
  fireEvent.click(within(dayRow(day)).getByRole('button', { name: /^Fill in / }));
  const f = await screen.findByRole('form', { name: new RegExp(`^Fill in ${day}`) });
  await waitFor(() => expect(within(f).getByLabelText('Dave Miller')).toBeTruthy());
  return f;
};
const correct = async (day: string) => {
  fireEvent.click(within(dayRow(day)).getByRole('button', { name: /^Correct / }));
  const f = await screen.findByRole('form', { name: new RegExp(`^Correct the report of ${day}`) });
  await waitFor(() => expect(within(f).getByLabelText('Dave Miller')).toBeTruthy());
  return f;
};
const type = (label: string | RegExp, value: string, scope: HTMLElement = form()) => fireEvent.change(within(scope).getByLabelText(label), { target: { value } });
const save = (scope: HTMLElement = form()) => fireEvent.click(within(scope).getByRole('button', { name: 'Save' }));
const posts = () => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith('/construction/reports/'));
const lastBody = () => posts().at(-1)!.body as Record<string, any>;
const itemCard = (description: string, scope: HTMLElement = form()) => within(scope).getAllByText(description).map((p) => p.parentElement as HTMLElement).find((d) => d.className.includes('rounded-lg'))!;
const OTHER = 'Other work (travel, waiting)';
const val = (card: HTMLElement, label: string) => (within(card).getByLabelText(label) as HTMLInputElement).value;
const placed = () => within(form()).queryByText(/ h placed\.$/)?.textContent ?? null;
// The line under a row: "The other …", "All …" or "Total …", or none.
const lineOf = (card: HTMLElement) => within(card).queryByText(/(are on this item\.|^Total [\d.]+ h)$/)?.textContent ?? null;

// ── The 40 days: the test's own reading of the rule, in hundredths ──────────
type Day = { n: number; why: string; people: Record<string, string>; qty: string; other: { w: string | null; e: string }; twists: { kind: string; who?: string; value?: string }[] };
const DAYS = JSON.parse(readFileSync(resolve(__dirname, '../../../field/con6s.days.testkit.json'), 'utf8')) as Day[];
const NAMES: Record<string, string> = { dave: 'Dave Miller', tomas: 'Tomas Reyes', ben: 'Ben Clarke' };
const units = (t: string) => (t.trim() === '' ? 0 : Math.round(Number(t.trim().replace(',', '.')) * 100));
const hoursText = (u: number) => String(u / 100);
const qtyText = (t: string) => String(Number(t.trim().replace(',', '.')));
const expectedOf = (d: Day, ids: { a: string; b: string }) => {
  const people: Record<string, string> = { ...d.people };
  let qty = d.qty;
  let second = '';
  for (const t of d.twists) {
    if (t.kind === 'late') people[t.who!] = t.value!;
    if (t.kind === 'qty') qty = t.value!;
    if (t.kind === 'second') second = t.value!;
  }
  const hours = Object.values(people).map(units).filter((u) => u > 0);
  const peopleUnits = hours.reduce((s, u) => s + u, 0);
  const workers = d.other.w === null ? hours.length : Number(d.other.w);
  const each = units(d.other.e);
  const otherUnits = workers * each;
  const filled = [qty && units(qty) > 0 ? { id: ids.a, q: qty } : null, second && units(second) > 0 ? { id: ids.b, q: second } : null].filter((x) => x !== null);
  const alone = filled.length === 1 ? filled[0].id : null;
  const rest = Math.max(0, peopleUnits - otherUnits);
  const items: unknown[] = filled.map((x) => ({ job_item_id: x.id, quantity: qtyText(x.q), crew_hours: x.id === alone ? hoursText(rest) : '0' }));
  if (otherUnits > 0) items.push({ job_item_id: null, quantity: '0', workers, hours_each: hoursText(each) });
  const line = (id: string) => (id === alone && rest > 0 ? `The other ${hoursText(rest)} h are on this item.` : null);
  const peopleField = (id: string) => (id === alone ? '' : String(hours.length));
  return {
    items, lineA: line(ids.a), lineB: line(ids.b), peopleA: peopleField(ids.a), peopleB: peopleField(ids.b), people: hours.length,
    placed: filled.length ? `${hoursText((alone ? rest : 0) + otherUnits)} of ${hoursText(peopleUnits)} h placed.` : null,
  };
};

describe('AM-560 1: the office form, the same 40 days as the phone', () => {
  it.each(DAYS.map((d) => [d.n, d.why, d] as const))('day %i (%s): what is said is what is sent', async (_n, _why, d) => {
    const job = accept();
    crewOfThree();
    await openProject(job);
    await fillIn('Monday, Dec 28');
    const [a, b] = job.items.filter((i) => i.id);
    const ca = () => itemCard(String(a.description));
    const cb = () => itemCard(String(b.description));
    for (const [who, hrs] of Object.entries(d.people)) if (hrs) type(NAMES[who], hrs);
    const typeOther = () => {
      if (d.other.w !== null) type('People', d.other.w, itemCard(OTHER));
      type('Hours each', d.other.e, itemCard(OTHER));
    };
    const otherFirst = d.twists.some((t) => t.kind === 'otherFirst');
    if (otherFirst) typeOther();
    type(`Quantity (${a.unit})`, d.qty, ca());
    if (!otherFirst) typeOther();
    for (const t of d.twists) {
      if (t.kind === 'late') type(NAMES[t.who!], t.value!);
      if (t.kind === 'qty') type(`Quantity (${a.unit})`, t.value!, ca());
      if (t.kind === 'second') type(`Quantity (${b.unit})`, t.value!, cb());
    }
    const e = expectedOf(d, { a: String(a.id), b: String(b.id) });
    expect(lineOf(ca())).toBe(e.lineA);
    expect(lineOf(cb())).toBe(e.lineB);
    expect(val(ca(), 'People')).toBe(e.peopleA);
    expect(val(cb(), 'People')).toBe(e.peopleB);
    expect(val(ca(), 'Hours each')).toBe('');
    if (e.placed) expect(placed()).toBe(e.placed);
    save();
    await waitFor(() => expect(posts()).toHaveLength(1));
    const body = lastBody();
    expect(body.items).toEqual(e.items);
    expect(body.people.filter((p: { hours: string }) => Number(p.hours) > 0)).toHaveLength(e.people);
    for (const [row, line] of [[String(a.id), e.lineA], [String(b.id), e.lineB]] as const) {
      if (line === null) continue;
      const sent = body.items.find((i: { job_item_id: string }) => i.job_item_id === row);
      expect(Number(/The other ([\d.]+) h/.exec(line)![1]) * 100).toBe(Math.round(Number(sent.crew_hours) * 100));
      expect(Object.keys(sent)).toEqual(['job_item_id', 'quantity', 'crew_hours']);
    }
  });
});

describe('AM-560 1: the office form, the words and the edges', () => {
  const ready = async () => {
    const job = accept();
    crewOfThree();
    await openProject(job);
    await fillIn('Monday, Dec 28');
    const [a, b] = job.items.filter((i) => i.id);
    type('Dave Miller', '9');
    type('Tomas Reyes', '8');
    type('Ben Clarke', '8');
    type(`Quantity (${a.unit})`, '40', itemCard(String(a.description)));
    return { a, b, ca: () => itemCard(String(a.description)) };
  };

  it('25 h, other work 1 × 2 h: "The other 23 h are on this item.", quiet, the fields empty, 23 sent; the summary says other work', async () => {
    const { a, ca } = await ready();
    expect(lineOf(ca())).toBe('All 25 h are on this item.');
    type('People', '1', itemCard(OTHER));
    type('Hours each', '2', itemCard(OTHER));
    expect(lineOf(ca())).toBe('The other 23 h are on this item.');
    expect(within(ca()).getByText('The other 23 h are on this item.')).not.toHaveAttribute('role');
    expect(lineOf(itemCard(OTHER))).toBe('Total 2 h');
    expect([val(ca(), 'People'), val(ca(), 'Hours each')]).toEqual(['', '']);
    expect(placed()).toBe('25 of 25 h placed.');
    expect(within(form()).getByText('3 people, 25 h. 1 item, other work.')).toBeTruthy();
    save();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(lastBody().items).toEqual([
      { job_item_id: String(a.id), quantity: '40', crew_hours: '23' },
      { job_item_id: null, quantity: '0', workers: 1, hours_each: '2' },
    ]);
  });

  it.each([
    ['more placed than worked', '2', '13', '26 of 25 h placed.'],
    ['nothing left', '5', '5', '25 of 25 h placed.'],
  ])('%s: 0 for the item, no line under it, "%s"', async (_what, people, each, line) => {
    const { a, ca } = await ready();
    type('People', people, itemCard(OTHER));
    type('Hours each', each, itemCard(OTHER));
    expect(lineOf(ca())).toBeNull();
    expect(placed()).toBe(line);
    save();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(lastBody().items[0]).toEqual({ job_item_id: String(a.id), quantity: '40', crew_hours: '0' });
  });

  it.each([
    ['he types People at the item', (c: HTMLElement) => type('People', '2', c), null],
    ['he types Hours each at the item', (c: HTMLElement) => type('Hours each', '3', c), 'Total 9 h'],
  ])('as soon as %s, the rules of AM-556 A 2 stand', async (_what, act2, total) => {
    const { ca } = await ready();
    type('Hours each', '0.5', itemCard(OTHER));
    expect(lineOf(ca())).toBe('The other 23.5 h are on this item.');
    act2(ca());
    expect(lineOf(ca())).toBe(total);
  });

  it('a second item with a quantity: AM-556 A 2 (0 for both, People follows)', async () => {
    const { a, b, ca } = await ready();
    type('Hours each', '0.5', itemCard(OTHER));
    type(`Quantity (${b.unit})`, '3', itemCard(String(b.description)));
    expect(lineOf(ca())).toBeNull();
    expect(val(ca(), 'People')).toBe('3');
    save();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(lastBody().items.slice(0, 2)).toEqual([
      { job_item_id: String(a.id), quantity: '40', crew_hours: '0' },
      { job_item_id: String(b.id), quantity: '3', crew_hours: '0' },
    ]);
  });
});

describe('AM-560 1: a stored report of this kind in Correct', () => {
  it.each([
    ['other work as a pair', { crew_hours: '2.00', workers: 1, hours_each: '2.00' }, '22.00', 'Total 2 h', { workers: 1, hours_each: '2' }, '22'],
    ['other work as a total that does not divide', { crew_hours: '2.00', workers: null, hours_each: null }, '22.00', 'Total 2 h', { crew_hours: '2' }, '22'],
    ['more placed than worked', { crew_hours: '30.00', workers: 3, hours_each: '10.00' }, '0.00', 'Total 30 h', { workers: 3, hours_each: '10' }, '0'],
  ])('%s: it opens as one item and other work; corrected without touching it, the same hours go', async (_what, other, slabHours, otherLine, otherSent, slabSent) => {
    const job = accept();
    const { tomas, ben } = crewOfThree();
    const [a] = job.items.filter((i) => i.id);
    w.rs.seed('org-1', job, {
      day: '2026-12-28',
      people: [{ person_id: maple.dave!.id, hours: '8' }, { person_id: tomas.id, hours: '8' }, { person_id: ben.id, hours: '8' }],
      items: [{ job_item_id: String(a.id), quantity: '10.000', crew_hours: slabHours, workers: null, hours_each: null }, { job_item_id: null, quantity: '0.000', ...other }],
    } as never);
    await openProject(job);
    await correct('Monday, Dec 28');
    const ca = itemCard(String(a.description));
    expect([val(ca, 'People'), val(ca, 'Hours each')]).toEqual(['', '']);
    expect(lineOf(ca)).toBe(slabSent === '0' ? null : `The other ${slabSent} h are on this item.`);
    expect(lineOf(itemCard(OTHER))).toBe(otherLine);
    type('Note', 'Corrected the note only.');
    save();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(lastBody().items).toEqual([
      { job_item_id: String(a.id), quantity: '10', crew_hours: slabSent },
      { job_item_id: null, quantity: '0', ...otherSent },
    ]);
  });
});

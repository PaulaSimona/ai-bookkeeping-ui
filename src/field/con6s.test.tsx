// CON-6S commit 1 — the phone (AM-560 1): one item with a quantity, nothing
// typed in its "People" and "Hours each", and hours at "Other work": the item
// gets what is left of the people's hours and says it ("The other 31 h are on
// this item."). What is said is what is sent (crew_hours of that item, from
// hundredths). Nothing left, or more placed than worked: 0 for the item, the
// line "34 of 33 h placed.". As soon as he types into the item's two fields,
// or a second item has a quantity, the rules of AM-556 A 2 stand.
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { linkTag } from './draft';
import { FakeServer } from './fake.testkit';
import { ID, JOB, JOB_ID, S, SECRET, drafts, hoursEach, openPage, openToday, peopleOf, person, posts, quantity, reply, sendButton, setHash, world } from './world.testkit';
import { W } from './words';
import DAYS from './con6s.days.testkit.json';

let server: FakeServer;
const NAME = `con6p.draft.${linkTag(SECRET)}.${JOB_ID}.2026-12-29`;
const totalOf = (row: string) => {
  const name = screen.getByText(row === 'other' ? W.otherWork : row, { selector: '.fp-name' });
  return name.closest('.fp-item')!.querySelector('.fp-total')?.textContent ?? null;
};
const placed = () => document.querySelector('.fp-placed')?.textContent ?? null;
const set = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

beforeEach(() => {
  server = new FakeServer();
  vi.stubGlobal('fetch', server.fetch);
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setHash('');
});

// ── The 40 days: the test's own reading of the rule, in hundredths ──────────
type Day = (typeof DAYS)[number];
const NAMES: Record<string, string> = { dave: 'Dave Miller', tomas: 'Tomas Reyes', ben: 'Ben Clarke' };
const units = (t: string) => (t.trim() === '' ? 0 : Math.round(Number(t.trim().replace(',', '.')) * 100));
const hoursText = (u: number) => String(u / 100);
const qtyText = (t: string) => String(Number(t.trim().replace(',', '.')));
const finalOf = (d: Day) => {
  const people: Record<string, string> = { ...d.people };
  let qty = d.qty;
  let second = '';
  for (const t of d.twists as { kind: string; who?: string; value?: string }[]) {
    if (t.kind === 'late') people[t.who!] = t.value!;
    if (t.kind === 'qty') qty = t.value!;
    if (t.kind === 'second') second = t.value!;
  }
  return { people, qty, second };
};
const expectedOf = (d: Day, ids: { a: string; b: string }) => {
  const f = finalOf(d);
  const hours = Object.values(f.people).map(units).filter((u) => u > 0);
  const peopleUnits = hours.reduce((s, u) => s + u, 0);
  const workers = d.other.w === null ? hours.length : Number(d.other.w);
  const each = units(d.other.e);
  const otherUnits = workers * each;
  const filled = [f.qty && units(f.qty) > 0 ? { id: ids.a, q: f.qty } : null, f.second && units(f.second) > 0 ? { id: ids.b, q: f.second } : null].filter((x) => x !== null);
  const alone = filled.length === 1 ? filled[0].id : null;
  const rest = Math.max(0, peopleUnits - otherUnits);
  const items: unknown[] = filled.map((x) => ({ job_item_id: x.id, quantity: qtyText(x.q), crew_hours: x.id === alone ? hoursText(rest) : '0' }));
  if (otherUnits > 0) items.push({ job_item_id: null, quantity: '0', workers, hours_each: hoursText(each) });
  const line = (id: string) => (id === alone && rest > 0 ? `The other ${hoursText(rest)} h are on this item.` : null);
  const placedUnits = (alone ? rest : 0) + otherUnits;
  const peopleField = (id: string) => (id === alone ? '' : String(hours.length));
  return { items, lineA: line(ids.a), lineB: line(ids.b), peopleA: peopleField(ids.a), peopleB: peopleField(ids.b), placed: filled.length ? `${hoursText(placedUnits)} of ${hoursText(peopleUnits)} h placed.` : null, people: hours.length };
};

describe('AM-560 1: the phone, 40 made-up days with one item and other work', () => {
  it('the 40 days are what the prompt asks for (half hours, commas, more placed than worked, late hours, quantity out, second item in and out)', () => {
    const all = DAYS as Day[];
    expect(all).toHaveLength(40);
    const kinds = all.flatMap((d) => (d.twists as { kind: string; value?: string }[]).map((t) => `${t.kind}${t.value === '' ? ' out' : ''}`));
    for (const k of ['late', 'qty out', 'second', 'second out']) expect(kinds).toContain(k);
    expect(all.some((d) => Object.values(d.people).some((h) => h.includes(',')))).toBe(true);
    expect(all.some((d) => Object.values(d.people).some((h) => /[.,]5$/.test(h)))).toBe(true);
    const over = all.filter((d) => {
      const line = expectedOf(d, { a: 'a', b: 'b' }).placed;
      if (!line) return false;
      const [placedHours, worked] = line.split(' of ').map(parseFloat);
      return placedHours > worked;
    });
    expect(over.length).toBeGreaterThan(2);
  });

  it.each((DAYS as Day[]).map((d) => [d.n, d.why, d] as const))('day %i (%s): what is said is what is sent', async (_n, _why, d) => {
    world(server);
    server.on('POST', '/api/field/reports/', reply('stored_201'));
    const { user } = await openPage();
    await openToday(user);
    for (const [who, h] of Object.entries(d.people)) if (h) set(person(NAMES[who]), h);
    const typeOther = () => {
      if (d.other.w !== null) set(peopleOf(W.otherWork), d.other.w);
      set(hoursEach(W.otherWork), d.other.e);
    };
    const otherFirst = d.twists.some((t) => t.kind === 'otherFirst');
    if (otherFirst) typeOther();
    set(quantity('Slab on grade'), d.qty);
    if (!otherFirst) typeOther();
    for (const t of d.twists as { kind: string; who?: string; value?: string }[]) {
      if (t.kind === 'late') set(person(NAMES[t.who!]), t.value!);
      if (t.kind === 'qty') set(quantity('Slab on grade'), t.value!);
      if (t.kind === 'second') set(quantity('Paint'), t.value!);
    }
    const e = expectedOf(d, { a: ID.slab, b: ID.paint });
    // What is said: the line under each item, today's line.
    expect(totalOf('Slab on grade')).toBe(e.lineA);
    expect(totalOf('Paint')).toBe(e.lineB);
    if (e.placed) expect(placed()).toBe(e.placed);
    // The item that takes the rest keeps its two fields empty; any other row's People follows "Who worked".
    expect(peopleOf('Slab on grade')).toHaveValue(e.peopleA);
    expect(peopleOf('Paint')).toHaveValue(e.peopleB);
    expect(hoursEach('Slab on grade')).toHaveValue('');
    // What is sent.
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    const [body] = posts(server);
    expect(body.items).toEqual(e.items);
    expect(body.people).toHaveLength(e.people);
    // The number said is the number sent.
    for (const [row, line] of [[ID.slab, e.lineA], [ID.paint, e.lineB]] as const) {
      if (line === null) continue;
      const sent = body.items.find((i: any) => i.job_item_id === row);
      expect(Number(/The other ([\d.]+) h/.exec(line)![1]) * 100).toBe(Math.round(Number(sent.crew_hours) * 100));
      expect(Object.keys(sent)).toEqual(['job_item_id', 'quantity', 'crew_hours']);
    }
  });
});

describe('AM-560 1: the phone, the words and the edges', () => {
  const fourPeople = async () => {
    world(server);
    server.on('POST', '/api/field/reports/', reply('stored_201'));
    const { user } = await openPage();
    await openToday(user);
    for (const name of ['Ben Clarke', 'Ivan Petrov', 'Tomas Reyes']) set(person(name), '8');
    set(person('Dave Miller'), '9');
    set(quantity('Slab on grade'), '40');
    return user;
  };

  it('33 h, other work 2 h: "The other 31 h are on this item.", the fields stay empty, 31 is sent; "33 of 33 h placed."', async () => {
    const user = await fourPeople();
    expect(totalOf('Slab on grade')).toBe('All 33 h are on this item.');
    set(peopleOf(W.otherWork), '1');
    set(hoursEach(W.otherWork), '2');
    expect(totalOf('Slab on grade')).toBe('The other 31 h are on this item.');
    expect(totalOf('other')).toBe('Total 2 h');
    expect(peopleOf('Slab on grade')).toHaveValue('');
    expect(hoursEach('Slab on grade')).toHaveValue('');
    expect(placed()).toBe('33 of 33 h placed.');
    expect(screen.getByText('4 people, 33 h. 1 item, other work.')).toBeInTheDocument();
    const line = screen.getByText('The other 31 h are on this item.');
    expect(line.closest('[role="status"], [role="alert"]')).toBeNull();
    expect(line).not.toHaveClass('fp-err');
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    expect(posts(server)[0].items).toEqual([
      { job_item_id: ID.slab, quantity: '40', crew_hours: '31' },
      { job_item_id: null, quantity: '0', workers: 1, hours_each: '2' },
    ]);
  });

  it('Other work follows "Who worked" while the item takes the rest: 4 × 0.25 h, 32 h on the item', async () => {
    const user = await fourPeople();
    set(hoursEach(W.otherWork), '0,25');
    expect(peopleOf(W.otherWork)).toHaveValue('4');
    expect(totalOf('Slab on grade')).toBe('The other 32 h are on this item.');
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    expect(posts(server)[0].items).toEqual([
      { job_item_id: ID.slab, quantity: '40', crew_hours: '32' },
      { job_item_id: null, quantity: '0', workers: 4, hours_each: '0.25' },
    ]);
  });

  it.each([
    ['more placed than worked', '2', '17', '34 of 33 h placed.'],
    ['nothing left', '3', '11', '33 of 33 h placed.'],
  ])('%s: 0 for the item, no line under it, today\'s line says it ("%s")', async (_what, w, each, line) => {
    const user = await fourPeople();
    set(peopleOf(W.otherWork), w);
    set(hoursEach(W.otherWork), each);
    expect(totalOf('Slab on grade')).toBeNull();
    expect(placed()).toBe(line);
    expect(screen.queryByText(/are on this item\.$/)).toBeNull();
    expect(peopleOf('Slab on grade')).toHaveValue('');
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    expect(posts(server)[0].items[0]).toEqual({ job_item_id: ID.slab, quantity: '40', crew_hours: '0' });
  });

  it.each([
    ['he types People at the item', () => set(peopleOf('Slab on grade'), '2'), { job_item_id: ID.slab, quantity: '40', crew_hours: '0' }, null],
    ['he types Hours each at the item', () => set(hoursEach('Slab on grade'), '3'), { job_item_id: ID.slab, quantity: '40', workers: 4, hours_each: '3' }, 'Total 12 h'],
    ['a second item has a quantity', () => set(quantity('Paint'), '5'), { job_item_id: ID.slab, quantity: '40', crew_hours: '0' }, null],
  ])('as soon as %s, the rules of AM-556 A 2 stand', async (_what, act2, slab, total) => {
    const user = await fourPeople();
    set(hoursEach(W.otherWork), '0,5');
    expect(totalOf('Slab on grade')).toBe('The other 31 h are on this item.');
    act2();
    expect(totalOf('Slab on grade')).toBe(total);
    expect(screen.queryByText(/are on this item\.$/)).toBeNull();
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    expect(posts(server)[0].items[0]).toEqual(slab);
  });

  it('a draft closed and opened: the same fields, the same line, the same hours sent', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', reply('stored_201'));
    let { user } = await openPage();
    await openToday(user);
    set(person('Dave Miller'), '8');
    set(person('Tomas Reyes'), '7,5');
    set(quantity('Slab on grade'), '10');
    set(hoursEach(W.otherWork), '0,75');
    expect(totalOf('Slab on grade')).toBe('The other 14 h are on this item.');
    expect(drafts()[NAME]).toBeTruthy();
    cleanup();
    ({ user } = await openPage());
    await user.click(screen.getByRole('button', { name: /Today's report/ }));
    await screen.findByText(W.didCrewWork);
    expect(totalOf('Slab on grade')).toBe('The other 14 h are on this item.');
    expect(peopleOf('Slab on grade')).toHaveValue('');
    expect(peopleOf(W.otherWork)).toHaveValue('2');
    expect(hoursEach(W.otherWork)).toHaveValue('0,75');
    expect(placed()).toBe('15.5 of 15.5 h placed.');
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    expect(posts(server)[0].items).toEqual([
      { job_item_id: ID.slab, quantity: '10', crew_hours: '14' },
      { job_item_id: null, quantity: '0', workers: 2, hours_each: '0.75' },
    ]);
  });
});

describe('AM-560 1: a stored report of this kind, corrected without touching it', () => {
  const sent23 = JOB.days.find((d: any) => d.day === '2026-12-23').reports[0] as string;
  const stored = (other: Record<string, unknown>, slabHours: string) => ({
    ...S.read_report.body,
    id: sent23,
    day: '2026-12-23',
    may_correct: true,
    people: [ID.dave, ID.tomas, ID.ben].map((id) => ({ person_id: id, name: JOB.people.find((p: any) => p.id === id).name, hours: '8.00' })),
    items: [
      { job_item_id: ID.slab, description: 'Slab on grade', quantity: '10.000', crew_hours: slabHours, workers: null, hours_each: null },
      { job_item_id: null, description: 'No item', quantity: '0.000', ...other },
    ],
    machines: [],
  });
  it.each([
    ['other work as a pair', { crew_hours: '2.00', workers: 1, hours_each: '2.00' }, '22.00', 'Total 2 h', { workers: 1, hours_each: '2' }, '22'],
    ['other work as a total that does not divide', { crew_hours: '2.00', workers: null, hours_each: null }, '22.00', 'Total 2 h', { crew_hours: '2' }, '22'],
    ['more placed than worked', { crew_hours: '30.00', workers: 3, hours_each: '10.00' }, '0.00', 'Total 30 h', { workers: 3, hours_each: '10' }, '0'],
  ])('%s: it opens as one item and other work, and the same hours go again', async (_what, other, slabHours, otherLine, otherSent, slabSent) => {
    world(server);
    server.on('GET', `/api/field/reports/${sent23}/`, { status: 200, body: stored(other, slabHours) });
    const { user } = await openPage();
    await user.click(screen.getByRole('button', { name: `Wednesday 23 December ${W.sent}` }));
    await user.click(await screen.findByRole('button', { name: W.correct }));
    await screen.findByText(W.didCrewWork);
    expect(peopleOf('Slab on grade')).toHaveValue('');
    expect(hoursEach('Slab on grade')).toHaveValue('');
    expect(totalOf('Slab on grade')).toBe(slabSent === '0' ? null : `The other ${slabSent} h are on this item.`);
    expect(totalOf('other')).toBe(otherLine);
    await user.type(screen.getByRole('textbox', { name: W.note }), 'Rebar delivered.');
    server.on('POST', '/api/field/reports/', reply('correction_201'));
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    const [body] = posts(server);
    expect(body.replaces).toBe(sent23);
    expect(body.items).toEqual([
      { job_item_id: ID.slab, quantity: '10', crew_hours: slabSent },
      { job_item_id: null, quantity: '0', ...otherSent },
    ]);
  });

  // INV-5W (AM-564 B 10; F-S3): the item stored with fewer hours than are left keeps
  // them: 10 h, not the 24 h (or the 22 h beside other work) of "Who worked".
  it.each([
    ['one item, no other work', [], '10 of 24 h placed.', []],
    ['one item and other work', [{ job_item_id: null, description: 'No item', quantity: '0.000', crew_hours: '2.00', workers: 1, hours_each: '2.00' }], '12 of 24 h placed.', [{ job_item_id: null, quantity: '0', workers: 1, hours_each: '2' }]],
  ])('%s, stored with fewer hours than are left: it keeps its 10 h', async (_what, others, line, othersSent) => {
    world(server);
    const body = stored({}, '10.00');
    server.on('GET', `/api/field/reports/${sent23}/`, { status: 200, body: { ...body, items: [body.items[0], ...others] } });
    const { user } = await openPage();
    await user.click(screen.getByRole('button', { name: `Wednesday 23 December ${W.sent}` }));
    await user.click(await screen.findByRole('button', { name: W.correct }));
    await screen.findByText(W.didCrewWork);
    expect(totalOf('Slab on grade')).toBe('Total 10 h');
    expect(placed()).toBe(line);
    await user.type(screen.getByRole('textbox', { name: W.note }), 'Rebar delivered.');
    server.on('POST', '/api/field/reports/', reply('correction_201'));
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    expect(posts(server)[0].items).toEqual([{ job_item_id: ID.slab, quantity: '10', crew_hours: '10' }, ...othersSent]);
  });
});

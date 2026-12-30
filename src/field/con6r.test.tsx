// CON-6R commit 1 — the phone: people and hours each (AM-556 A 2, A 3). Each
// item and Other work: "Today", "People", "Hours each", "Total 28 h" under them
// once both are there; People follows "Who worked" until he types into it; one
// item alone keeps the server's rule; a report sent before (and a draft of the
// old kind) opens with its pair when its total divides, else with its total.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { linkTag } from './draft';
import { FakeServer } from './fake.testkit';
import { ID, JOB, JOB_ID, S, SECRET, drafts, hoursEach, openPage, openToday, peopleOf, person, posts, quantity, reply, sendButton, setHash, world } from './world.testkit';
import { W } from './words';

let server: FakeServer;
const NAME = `con6p.draft.${linkTag(SECRET)}.${JOB_ID}.2026-12-29`;
const NOT_STORED = { status: 500, body: {} };
const totalOf = (row: string) => {
  const name = row === 'other' ? screen.getByText(W.otherWork, { selector: '.fp-name' }) : screen.getByText(row, { selector: '.fp-name' });
  return name.closest('.fp-item')!.querySelector('.fp-total')?.textContent ?? null;
};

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

describe('A 2: People and Hours each at each item and at Other work', () => {
  it('Today, People, Hours each; "Total 28 h" once both are there; the pair is sent, never a total of the page', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', NOT_STORED);
    const { user } = await openPage();
    await openToday(user);
    for (const name of ['Ben Clarke', 'Dave Miller', 'Ivan Petrov', 'Tomas Reyes']) await user.type(person(name), name === 'Dave Miller' ? '9' : '8');
    await user.type(quantity('Slab on grade'), '40');
    await user.type(quantity('Paint'), '12');
    expect(peopleOf('Slab on grade')).toHaveValue('4');
    expect(hoursEach('Slab on grade')).toHaveValue('');
    expect(totalOf('Slab on grade')).toBeNull();
    await user.type(hoursEach('Slab on grade'), '7');
    expect(totalOf('Slab on grade')).toBe('Total 28 h');
    await user.type(hoursEach('Paint'), '1,25');
    expect(totalOf('Paint')).toBe('Total 5 h');
    expect(screen.getByText('4 people, 33 h', { selector: '.fp-total' })).toBeInTheDocument();
    expect(document.querySelector('.fp-placed')?.textContent).toBe('33 of 33 h placed.');
    await user.click(sendButton());
    await screen.findByText(W.notSent);
    expect(posts(server)[0].items).toEqual([
      { job_item_id: ID.slab, quantity: '40', workers: 4, hours_each: '7' },
      { job_item_id: ID.paint, quantity: '12', workers: 4, hours_each: '1.25' },
    ]);
    expect(posts(server)[0].items.some((i: any) => 'crew_hours' in i)).toBe(false);
  });

  it('Other work: People, Hours each and its total; its row is sent with the pair', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', NOT_STORED);
    const { user } = await openPage();
    await openToday(user);
    await user.type(person('Dave Miller'), '8');
    await user.type(person('Tomas Reyes'), '8');
    await user.type(quantity('Slab on grade'), '10');
    await user.type(hoursEach('Slab on grade'), '7');
    expect(peopleOf(W.otherWork)).toHaveValue('2');
    await user.clear(peopleOf(W.otherWork));
    await user.type(peopleOf(W.otherWork), '1');
    await user.type(hoursEach(W.otherWork), '2');
    expect(totalOf('other')).toBe('Total 2 h');
    expect(document.querySelector('.fp-placed')?.textContent).toBe('16 of 16 h placed.');
    await user.click(sendButton());
    await screen.findByText(W.notSent);
    expect(posts(server)[0].items).toEqual([
      { job_item_id: ID.slab, quantity: '10', workers: 2, hours_each: '7' },
      { job_item_id: null, quantity: '0', workers: 1, hours_each: '2' },
    ]);
  });

  it('People follows "Who worked" (people with hours above 0) until he types into it; then it is his, whoever is added or taken out', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', NOT_STORED);
    const { user } = await openPage();
    await openToday(user);
    await user.type(quantity('Slab on grade'), '10');
    await user.type(quantity('Paint'), '5');
    expect(peopleOf('Slab on grade')).toHaveValue(''); // nobody has hours yet
    await user.type(person('Dave Miller'), '8');
    await user.type(person('Tomas Reyes'), '8');
    expect(peopleOf('Slab on grade')).toHaveValue('2');
    await user.type(person('Ben Clarke'), '8'); // added before People was typed
    expect(peopleOf('Slab on grade')).toHaveValue('3');
    await user.clear(person('Tomas Reyes')); // taken out before
    expect(peopleOf('Slab on grade')).toHaveValue('2');
    await user.type(person('Tomas Reyes'), '0'); // 0 h is not a person who worked
    expect(peopleOf('Slab on grade')).toHaveValue('2');
    await user.clear(peopleOf('Slab on grade'));
    await user.type(peopleOf('Slab on grade'), '4');
    await user.type(person('Ivan Petrov'), '8'); // added after People was typed
    expect(peopleOf('Slab on grade')).toHaveValue('4');
    expect(peopleOf('Paint')).toHaveValue('3');
    await user.clear(person('Ben Clarke')); // taken out after
    expect(peopleOf('Slab on grade')).toHaveValue('4');
    expect(peopleOf('Paint')).toHaveValue('2');
    await user.type(hoursEach('Slab on grade'), '2');
    await user.type(hoursEach('Paint'), '2');
    expect(totalOf('Slab on grade')).toBe('Total 8 h');
    expect(totalOf('Paint')).toBe('Total 4 h');
    await user.click(sendButton());
    await screen.findByText(W.notSent);
    expect(posts(server)[0].items).toEqual([
      { job_item_id: ID.slab, quantity: '10', workers: 4, hours_each: '2' },
      { job_item_id: ID.paint, quantity: '5', workers: 2, hours_each: '2' },
    ]);
    const saved = JSON.parse(drafts()[NAME]);
    expect(saved.items[ID.slab]).toEqual({ q: '10', h: '', w: '4', e: '2' });
    expect(saved.items[ID.paint]).toEqual({ q: '5', h: '', e: '2' }); // still follows
  });

  it('one item only and no other work: both fields empty, "All 33 h are on this item.", nothing asked; the body as today', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', NOT_STORED);
    const { user } = await openPage();
    await openToday(user);
    for (const name of ['Ben Clarke', 'Ivan Petrov', 'Tomas Reyes']) await user.type(person(name), '8');
    await user.type(person('Dave Miller'), '9');
    await user.type(quantity('Slab on grade'), '40');
    expect(peopleOf('Slab on grade')).toHaveValue('');
    expect(hoursEach('Slab on grade')).toHaveValue('');
    expect(peopleOf(W.otherWork)).toHaveValue('');
    expect(totalOf('Slab on grade')).toBe('All 33 h are on this item.');
    expect(screen.queryByText(W.errPeopleMissing)).toBeNull();
    await user.click(sendButton());
    await screen.findByText(W.notSent);
    expect(posts(server)[0].items).toEqual([{ job_item_id: ID.slab, quantity: '40', crew_hours: '33' }]);
  });

  // CON-6S (AM-560 1): with Other work typed, the one item takes what is left and says it.
  it('one item and Other work typed: the item\'s fields stay empty, it takes what is left ("The other 14 h are on this item.")', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', NOT_STORED);
    const { user } = await openPage();
    await openToday(user);
    await user.type(person('Dave Miller'), '8');
    await user.type(person('Tomas Reyes'), '8');
    await user.type(quantity('Slab on grade'), '40');
    expect(totalOf('Slab on grade')).toBe('All 16 h are on this item.');
    await user.type(hoursEach(W.otherWork), '1');
    expect(totalOf('Slab on grade')).toBe('The other 14 h are on this item.');
    expect(peopleOf('Slab on grade')).toHaveValue('');
    await user.click(sendButton());
    await screen.findByText(W.notSent);
    expect(posts(server)[0].items).toEqual([
      { job_item_id: ID.slab, quantity: '40', crew_hours: '14' },
      { job_item_id: null, quantity: '0', workers: 2, hours_each: '1' },
    ]);
  });

  it('a wrong number is refused at its field and nothing is sent: People 4.5, 0, 61, "a"; Hours each 25; Hours each without People', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', NOT_STORED);
    const { user } = await openPage();
    await openToday(user);
    await user.type(quantity('Slab on grade'), '10');
    await user.type(hoursEach('Slab on grade'), '7');
    expect(peopleOf('Slab on grade')).toHaveAccessibleDescription(W.errPeopleMissing);
    for (const typed of ['4.5', '0', '61', 'a', '-2']) {
      await user.clear(peopleOf('Slab on grade'));
      await user.type(peopleOf('Slab on grade'), typed);
      expect(peopleOf('Slab on grade')).toHaveAccessibleDescription(W.errPeople);
      expect(totalOf('Slab on grade')).toBeNull();
    }
    await user.click(sendButton());
    expect(peopleOf('Slab on grade')).toHaveFocus();
    await user.clear(peopleOf('Slab on grade'));
    await user.type(peopleOf('Slab on grade'), '60');
    await user.clear(hoursEach('Slab on grade'));
    await user.type(hoursEach('Slab on grade'), '25');
    expect(hoursEach('Slab on grade')).toHaveAccessibleDescription(W.errOver24);
    await user.click(sendButton());
    expect(hoursEach('Slab on grade')).toHaveFocus();
    expect(posts(server)).toEqual([]);
    await user.clear(hoursEach('Slab on grade'));
    await user.type(hoursEach('Slab on grade'), '24');
    expect(totalOf('Slab on grade')).toBe('Total 1440 h');
    await user.click(sendButton());
    await screen.findByText(W.notSent);
    expect(posts(server)[0].items).toEqual([{ job_item_id: ID.slab, quantity: '10', workers: 60, hours_each: '24' }]);
  });
});

describe('A 2: what the fields show is what is sent (Tab, Send at once, pasted)', () => {
  const HOURS: [string, string][] = [
    ['7', '7'],
    ['7.5', '7.5'],
    ['7,5', '7.5'],
    [',5', '0.5'],
    ['7.', '7'],
    ['07,25', '7.25'],
  ];
  const modes = [
    { name: 'typed, then Tab', paste: false, tab: true },
    { name: 'typed, then Send at once', paste: false, tab: false },
    { name: 'pasted, then Send at once', paste: true, tab: false },
  ];
  for (const mode of modes) {
    it(`${mode.name}: Hours each and People as shown are the pair sent, and "Total" is their product`, async () => {
      world(server);
      server.on('POST', '/api/field/reports/', NOT_STORED);
      const { user } = await openPage();
      await openToday(user);
      await user.type(quantity('Slab on grade'), '10');
      await user.type(quantity('Paint'), '5');
      const seen: [string, string, string, unknown, unknown, string | null][] = [];
      for (const [k, [typed, read]] of HOURS.entries()) {
        const people = String(k + 2);
        for (const [field, text] of [
          [peopleOf('Slab on grade'), people],
          [hoursEach('Slab on grade'), typed],
        ] as const) {
          await user.clear(field);
          if (mode.paste) {
            await user.click(field);
            await user.paste(text);
          } else await user.type(field, text);
        }
        if (mode.tab) await user.tab();
        const before = posts(server).length;
        await user.click(sendButton());
        await waitFor(() => expect(posts(server)).toHaveLength(before + 1));
        await waitFor(() => expect(sendButton()).toBeEnabled());
        const row = posts(server).at(-1).items[0];
        seen.push([(peopleOf('Slab on grade') as HTMLInputElement).value, (hoursEach('Slab on grade') as HTMLInputElement).value, read, row.workers, row.hours_each, totalOf('Slab on grade')]);
      }
      // People as shown is sent; Hours each is shown as typed (as every hour on the phone) and sent as that number.
      expect(seen).toEqual(
        HOURS.map(([typed, read], k) => {
          const each = Math.round(Number(read) * 100);
          const total = (each * (k + 2)) / 100;
          return [String(k + 2), typed, read, k + 2, read, `Total ${total} h`];
        }),
      );
    }, 30_000);
  }
});

describe('A 2: a report sent before, and a draft of the old kind', () => {
  const sent23 = JOB.days.find((d: any) => d.day === '2026-12-23').reports[0] as string;
  const before = (items: any[], people = [ID.dave, ID.tomas, ID.ben]) => ({
    ...S.read_report.body,
    id: sent23,
    day: '2026-12-23',
    may_correct: true,
    people: people.map((id) => ({ person_id: id, name: JOB.people.find((p: any) => p.id === id).name, hours: '8.00' })),
    items,
    machines: [],
  });
  const openSent = async (body: any) => {
    world(server);
    server.on('GET', `/api/field/reports/${sent23}/`, { status: 200, body });
    const { user } = await openPage();
    await user.click(screen.getByRole('button', { name: `Wednesday 23 December ${W.sent}` }));
    await user.click(await screen.findByRole('button', { name: W.correct }));
    await screen.findByText(W.didCrewWork);
    return user;
  };

  it('opens with the pair where the total divides by its people (at most 24 h), else empty fields and "Total 10 h"; corrected without touching the hours: the same totals go', async () => {
    const user = await openSent(
      before([
        { job_item_id: ID.slab, description: 'Slab on grade', quantity: '10.000', crew_hours: '12.00' },
        { job_item_id: ID.paint, description: 'Paint', quantity: '5.000', crew_hours: '10.00' },
        { job_item_id: null, description: 'No item', quantity: '0.000', crew_hours: '2.00' },
      ]),
    );
    expect(peopleOf('Slab on grade')).toHaveValue('3');
    expect(hoursEach('Slab on grade')).toHaveValue('4');
    expect(totalOf('Slab on grade')).toBe('Total 12 h');
    expect(peopleOf('Paint')).toHaveValue('');
    expect(hoursEach('Paint')).toHaveValue('');
    expect(totalOf('Paint')).toBe('Total 10 h');
    expect(peopleOf(W.otherWork)).toHaveValue('');
    expect(totalOf('other')).toBe('Total 2 h');
    expect(document.querySelector('.fp-placed')?.textContent).toBe('24 of 24 h placed.');
    await user.type(screen.getByRole('textbox', { name: W.note }), 'Rebar delivered.');
    server.on('POST', '/api/field/reports/', reply('correction_201'));
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    const [body] = posts(server);
    expect(body.replaces).toBe(sent23);
    expect(body.items).toEqual([
      { job_item_id: ID.slab, quantity: '10', workers: 3, hours_each: '4' },
      { job_item_id: ID.paint, quantity: '5', crew_hours: '10' },
      { job_item_id: null, quantity: '0', crew_hours: '2' },
    ]);
  });

  it('its total is sent again until he types into People or Hours each; then the pair is his', async () => {
    const user = await openSent(before([{ job_item_id: ID.paint, description: 'Paint', quantity: '5.000', crew_hours: '10.00' }, { job_item_id: ID.slab, description: 'Slab on grade', quantity: '1.000', crew_hours: '14.00' }]));
    expect(totalOf('Paint')).toBe('Total 10 h');
    await user.type(peopleOf('Paint'), '2');
    expect(totalOf('Paint')).toBeNull();
    expect(hoursEach('Paint')).toHaveValue('');
    await user.type(hoursEach('Paint'), '4,5');
    expect(totalOf('Paint')).toBe('Total 9 h');
    await user.type(hoursEach('Slab on grade'), '5'); // People of the slab now follows "Who worked" (3)
    expect(peopleOf('Slab on grade')).toHaveValue('3');
    server.on('POST', '/api/field/reports/', NOT_STORED);
    await user.click(sendButton());
    await screen.findByText(W.notSent);
    expect(posts(server)[0].items).toEqual([
      { job_item_id: ID.slab, quantity: '1', workers: 3, hours_each: '5' },
      { job_item_id: ID.paint, quantity: '5', workers: 2, hours_each: '4.5' },
    ]);
  });

  it('a report sent with the pair opens with it; one item alone with all the hours opens as one item alone', async () => {
    let user = await openSent(before([{ job_item_id: ID.slab, description: 'Slab on grade', quantity: '10.000', crew_hours: '15.00', workers: 2, hours_each: '7.50' }]));
    expect(peopleOf('Slab on grade')).toHaveValue('2');
    expect(hoursEach('Slab on grade')).toHaveValue('7.5');
    expect(totalOf('Slab on grade')).toBe('Total 15 h');
    cleanup();
    server = new FakeServer();
    vi.stubGlobal('fetch', server.fetch);
    user = await openSent(before([{ job_item_id: ID.slab, description: 'Slab on grade', quantity: '10.000', crew_hours: '24.00' }]));
    expect(peopleOf('Slab on grade')).toHaveValue('');
    expect(hoursEach('Slab on grade')).toHaveValue('');
    expect(totalOf('Slab on grade')).toBe('All 24 h are on this item.');
    server.on('POST', '/api/field/reports/', NOT_STORED);
    await user.click(sendButton());
    await screen.findByText(W.notSent);
    expect(posts(server)[0].items).toEqual([{ job_item_id: ID.slab, quantity: '10', crew_hours: '24' }]);
  });

  it('a draft of the old kind on this phone is read the same way; the draft after this page holds the pair', async () => {
    const old = {
      v: 1,
      link: linkTag(SECRET),
      job: JOB_ID,
      day: '2026-12-29',
      saved: Date.now(),
      key: '0b7d2c1e-1a2b-4c3d-8e4f-000000000001',
      replaces: null,
      worked: 'yes',
      reason: '',
      why: '',
      note: '',
      people: { [ID.dave]: '8', [ID.tomas]: '8', [ID.ben]: '8' },
      items: { [ID.slab]: { q: '10', h: '12' }, [ID.paint]: { q: '5', h: '10' } },
      opened: [],
      other: '1',
      machines: [],
    };
    window.localStorage.setItem(NAME, JSON.stringify(old));
    world(server);
    server.on('POST', '/api/field/reports/', NOT_STORED);
    const { user } = await openPage();
    await user.click(screen.getByRole('button', { name: /Today's report/ }));
    await screen.findByText(W.didCrewWork);
    expect(peopleOf('Slab on grade')).toHaveValue('3');
    expect(hoursEach('Slab on grade')).toHaveValue('4');
    expect(totalOf('Paint')).toBe('Total 10 h');
    expect(totalOf('other')).toBe('Total 1 h');
    await user.click(sendButton());
    await screen.findByText(W.notSent);
    expect(posts(server)[0].items).toEqual([
      { job_item_id: ID.slab, quantity: '10', workers: 3, hours_each: '4' },
      { job_item_id: ID.paint, quantity: '5', crew_hours: '10' },
      { job_item_id: null, quantity: '0', crew_hours: '1' },
    ]);
    expect(posts(server)[0].client_key).toBe(old.key);
    await user.type(hoursEach(W.otherWork), '0,5');
    const saved = JSON.parse(drafts()[NAME]);
    expect(saved.pairs).toBe(1);
    expect(saved.items[ID.slab]).toEqual({ q: '10', h: '', w: '3', e: '4' });
    expect(saved.items[ID.paint]).toEqual({ q: '5', h: '10' });
    expect(saved.other).toBe('');
    expect(saved.otherPair).toEqual({ e: '0,5' });
    expect(saved.key).toBe(old.key);
  });

  it('a draft of the old kind: its people are those with hours above 0 (0 h and empty are not)', async () => {
    const old = {
      v: 1, link: linkTag(SECRET), job: JOB_ID, day: '2026-12-29', saved: Date.now(), key: '0b7d2c1e-1a2b-4c3d-8e4f-000000000002', replaces: null,
      worked: 'yes', reason: '', why: '', note: '',
      people: { [ID.dave]: '8', [ID.tomas]: '8', [ID.ben]: '0' },
      items: { [ID.slab]: { q: '10', h: '12' } }, opened: [], other: '', machines: [],
    };
    window.localStorage.setItem(NAME, JSON.stringify(old));
    world(server);
    const { user } = await openPage();
    await user.click(screen.getByRole('button', { name: /Today's report/ }));
    await screen.findByText(W.didCrewWork);
    expect(peopleOf('Slab on grade')).toHaveValue('2');
    expect(hoursEach('Slab on grade')).toHaveValue('6');
    expect(totalOf('Slab on grade')).toBe('Total 12 h');
  });
});

describe('A 3: the report sent says the pair under the item\'s work hours', () => {
  it('"2 people × 4 h" under "Total 8 h"; a row sent with a total says nothing more', async () => {
    world(server);
    const body = {
      ...S.stored_201.body,
      items: [
        { ...S.stored_201.body.items[0], workers: 2, hours_each: '4.00' },
        { job_item_id: null, description: 'No item', quantity: '0.000', crew_hours: '1.50', workers: null, hours_each: null },
      ],
    };
    server.on('POST', '/api/field/reports/', { status: 201, body });
    const { user } = await openPage();
    await openToday(user);
    await user.type(person('Dave Miller'), '8');
    await user.type(person('Tomas Reyes'), '7,5');
    await user.type(quantity('Slab on grade'), '10');
    await user.type(hoursEach('Slab on grade'), '4');
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    const slab = screen.getByText('Slab on grade · 10 m2 · Total 8 h').closest('li')!;
    expect(within(slab).getByText('2 people × 4 h')).toBeInTheDocument();
    const other = screen.getByText(`${W.otherWork} · Total 1.5 h`).closest('li')!;
    expect(other.textContent).toBe(`${W.otherWork} · Total 1.5 h`);
  });
});

describe('the page holds no word of money', () => {
  it('none of its words names money, a rate, a cost, a price or an amount', () => {
    const words: string[] = [];
    const walk = (v: unknown) => {
      if (typeof v === 'string') words.push(v);
      else if (typeof v === 'function') words.push(String((v as (...a: unknown[]) => string)(4, '7', 'm2', '1')));
      else if (v && typeof v === 'object') Object.values(v).forEach(walk);
    };
    walk(W);
    const money = /\$|\b(cost|costs|price|prices|rate|rates|amount|amounts|invoice|invoices|labour|money|dollars?|contract|wages?|paid|pay)\b/i;
    expect(words.filter((w) => money.test(w))).toEqual([]);
  });
});

// CON-6R commit 5 (AM-557 1, 2): People and Hours each stay together on a
// phone (W-1); a mistake at one of them: the two fields stay level and the
// words stand under both, outside both cells.
describe('AM-557: the pair on a phone', () => {
  it('a mistake at Hours each or at People: the words stand under both fields, in no cell; the field still points at them', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', NOT_STORED);
    const { user } = await openPage();
    await openToday(user);
    await user.type(quantity('Slab on grade'), '10');
    await user.type(peopleOf('Slab on grade'), '2');
    await user.type(hoursEach('Slab on grade'), '25');
    const together = hoursEach('Slab on grade').closest('.fp-together')!;
    expect(together).toBe(peopleOf('Slab on grade').closest('.fp-together'));
    const words = screen.getByText(W.errOver24);
    expect(hoursEach('Slab on grade')).toHaveAccessibleDescription(W.errOver24);
    expect(words.closest('.fp-cell')).toBeNull();
    expect(together.contains(words)).toBe(false);
    expect(words.parentElement).toBe(together.parentElement);
    expect(together.compareDocumentPosition(words) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Each cell holds only its label and its field: the two fields stay level.
    for (const cell of together.querySelectorAll('.fp-cell')) expect(cell.querySelector('.fp-err')).toBeNull();
    await user.clear(hoursEach('Slab on grade'));
    await user.type(hoursEach('Slab on grade'), '7');
    await user.clear(peopleOf('Slab on grade'));
    await user.type(peopleOf('Slab on grade'), '61');
    const peopleWords = screen.getByText(W.errPeople);
    expect(peopleOf('Slab on grade')).toHaveAccessibleDescription(W.errPeople);
    expect(peopleWords.closest('.fp-cell')).toBeNull();
    expect(peopleWords.parentElement).toBe(together.parentElement);
    // Other work: the same.
    await user.type(hoursEach(W.otherWork), '30');
    const otherWords = screen.getAllByText(W.errOver24).find((e) => e !== words)!;
    expect(hoursEach(W.otherWork)).toHaveAccessibleDescription(W.errOver24);
    expect(otherWords.closest('.fp-cell')).toBeNull();
    expect(otherWords.parentElement).toBe(hoursEach(W.otherWork).closest('.fp-together')!.parentElement);
  });

  it('W-1: at each item People and Hours each stand in one group that does not wrap, so they move to the next line together', async () => {
    world(server);
    const { user } = await openPage();
    await openToday(user);
    const shownItems = (JOB.items as { description: string }[]).map((i) => i.description).filter((d: string) => screen.queryByText(d, { selector: '.fp-name' }));
    expect(shownItems.length).toBeGreaterThan(1);
    for (const row of [...shownItems, W.otherWork]) {
      const group = hoursEach(row).closest('.fp-together');
      expect(group).not.toBeNull();
      expect(group).toBe(peopleOf(row).closest('.fp-together'));
      if (row !== W.otherWork) expect(group!.contains(quantity(row))).toBe(false);
    }
    const css = readFileSync(resolve(__dirname, 'field.css'), 'utf8');
    expect(css).toMatch(/\.fp-together\s*\{\s*flex-wrap:\s*nowrap;\s*\}/);
  });
});

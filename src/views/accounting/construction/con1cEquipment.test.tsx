// CON-1c commit 2 — equipment, one box and one button; the word everywhere
// (AM-487 B 4, D-5, AM-489 B 4). The box adds and edits in the same order;
// one press saves the equipment, then its cost, never one twice (a refusal
// and a lost answer at each step, then the next press). The row on one line:
// "Excavator 5 t · Owned · $120.00 an hour · Available", "In repair" yellow.
// The costs: one read per row without `rate` in the list, none with it, at
// most 4 at a time; a refused read says so in its row. No "machine" in a
// text a person reads, in the sources and on the page with every box open;
// the server's own sentences that still say it until CON-4 are listed.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { LOST, renderSetup, wireApi, type ApiMock, type Wired } from '@/test/constructionHarness';
import { emptyOrg, seedMachine, seedPerson, seedPersonRate, type StubOrg } from '@/test/constructionStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: Wired;
let org: StubOrg;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 27, 10, 0, 0));
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireApi(mock, () => h.org.activeOrgId);
  org = emptyOrg();
  w.stub.orgs['org-1'] = org;
  const dana = seedPerson(org, { full_name: 'Dana Ruiz', phone: '+16045550101', email: 'dana@example.com' });
  seedPersonRate(org, dana.id, '52.10');
  seedMachine(org, 'CAT 320 excavator', 'owned', '95.00', ['320']);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const ready = async (equipment = 1) => {
  await screen.findByRole('heading', { level: 2, name: 'Construction' });
  await screen.findByText(equipment === 0 ? 'Equipment: none yet' : `Equipment: ${equipment} added`);
  await waitFor(() => expect(screen.queryByText(/^(People|Costs|Crews|Equipment): checking…$/)).toBeNull());
  await waitFor(() => expect(within(screen.getByRole('region', { name: 'Equipment' })).queryByText('Loading the cost…')).toBeNull());
};
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
const form = (name: string) => screen.getByRole('form', { name });
const region = () => screen.getByRole('region', { name: 'Equipment' });
const describedText = (el: HTMLElement) =>
  (el.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' | ');
const alertsWith = (text: string, root: HTMLElement | Document = document) =>
  Array.from(root.querySelectorAll('[role="alert"]')).filter((a) => a.textContent === text);
const writes = () =>
  w
    .sent()
    .filter((s) => !s.startsWith('GET'))
    .map((s) => s.replace(/\/(persons|crews|members|machines)\/[^/]+(?=\/)/g, '/$1/:id'));
const bodyOf = (method: string, part: string) => w.stub.calls.filter(([m, url]) => m === method && url.includes(part)).map(([, , b]) => b);
const machineRateReads = () => w.sent().filter((s) => /^GET \/machines\/[^/]+\/rates\//.test(s));
// The row's line as it reads: its parts joined by the dots.
const rowLine = (name: string) => {
  const m = org.machines.find((x) => x.name === name)!;
  const line = document.getElementById(`equipment-${m.id}`)!.querySelector('[data-row-line]')!;
  return Array.from(line.children)
    .map((c) => c.textContent)
    .join(' ');
};
const lineOf = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('[role="status"]'))
    .map((x) => x.textContent)
    .find((t) => t && / saved/.test(t)) ?? null;

const CHAIN = ['POST /machines/', 'POST /machines/:id/rates/'];
const fillExcavator = async (user: ReturnType<typeof userEvent.setup>, cost = '120') => {
  const add = form('Add equipment');
  await user.type(within(add).getByLabelText('Name'), 'Excavator 5 t');
  if (cost) await user.type(within(add).getByLabelText('Cost per hour'), cost);
  return add;
};
const press = (user: ReturnType<typeof userEvent.setup>, add: HTMLElement) =>
  user.click(within(add).getByRole('button', { name: 'Add the equipment' }));
const savedOnce = () => {
  const found = org.machines.filter((m) => m.name === 'Excavator 5 t');
  expect(found).toHaveLength(1);
  expect(org.machineRates.filter((r) => r.owner === found[0].id)).toHaveLength(1);
};

describe('one box, one button (AM-487 B 4)', () => {
  it('Name, Owned or rented, Cost per hour; Status (Available) and the first cost\'s day under "More"', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = form('Add equipment');
    const labels = () =>
      Array.from(add.querySelectorAll('input, select'))
        .map((el) => ((el as HTMLInputElement).labels?.[0]?.textContent ?? '').trim())
        .filter(Boolean);
    expect(labels()).toEqual(['Name', 'Owned or rented', 'Cost per hour']);
    await user.click(within(add).getByRole('button', { name: 'More' }));
    expect(labels()).toEqual(['Name', 'Owned or rented', 'Cost per hour', 'Status', 'The cost counts from']);
    expect(within(add).getByLabelText('Status')).toHaveValue('available');
    expect(within(add).getByLabelText('The cost counts from')).toHaveValue('2025-12-27');
  });

  it('one press: the equipment, then its cost from one year back; the row on one line; the box empty, the focus in Name', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillExcavator(user);
    await press(user, add);
    await within(add).findByText('Excavator 5 t is added.');
    expect(writes()).toEqual(CHAIN);
    expect(bodyOf('POST', '/machines/').filter((b) => 'name' in (b as object))).toEqual([{ name: 'Excavator 5 t', ownership: 'owned', status: 'available' }]);
    expect(bodyOf('POST', '/rates/')).toEqual([{ rate: '120', effective_from: '2025-12-27' }]);
    savedOnce();
    await waitFor(() => expect(rowLine('Excavator 5 t')).toBe('Excavator 5 t · Owned · $120.00 an hour · Available'));
    expect(within(add).getByLabelText('Name')).toHaveValue('');
    expect(within(add).getByLabelText('Name')).toHaveFocus();
    expect(machineRateReads().filter((s) => s.includes(org.machines.find((m) => m.name === 'Excavator 5 t')!.id))).toEqual([]);
  });

  it('rented: the cost says what it is for', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = form('Add equipment');
    const cost = within(add).getByLabelText('Cost per hour');
    expect(describedText(cost)).toContain('What an hour of this equipment costs you when it works on a job.');
    await user.selectOptions(within(add).getByLabelText('Owned or rented'), 'rented');
    expect(describedText(cost)).toContain('In a job, a rented piece of equipment costs its bill. This cost is for estimates.');
  });

  it('"In repair" is a yellow tag; "Retired" a grey one; no cost is a yellow "No cost yet"', async () => {
    seedMachine(org, 'Roller', 'rented', undefined, [], 'in_repair');
    seedMachine(org, 'Old truck', 'owned', '10.00', [], 'retired');
    renderSetup();
    await ready(3);
    const roller = document.getElementById(`equipment-${org.machines.find((m) => m.name === 'Roller')!.id}`)!;
    expect(within(roller).getByText('In repair').className).toContain('bg-amber-100');
    expect(within(roller).getByText('No cost yet').className).toContain('bg-amber-100');
    expect(rowLine('Roller')).toBe('Roller · Rented · No cost yet · In repair');
    expect(rowLine('Old truck')).toBe('Old truck · Owned · $10.00 an hour · Retired');
  });

  it('the equipment refused: the banner; the next press sends both', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillExcavator(user);
    w.answerNext('POST', (url) => url.endsWith('/machines/'), { status: 409, data: { code: 'machine_limit', detail: 'At most 1,000 machines.' } });
    await press(user, add);
    await waitFor(() => expect(alertsWith('At most 1,000 machines.', add)).toHaveLength(1));
    expect(lineOf(add)).toBeNull();
    await press(user, add);
    await within(add).findByText('Excavator 5 t is added.');
    expect(writes()).toEqual(['POST /machines/', ...CHAIN]);
    savedOnce();
  });

  it('the cost refused: "Excavator 5 t is saved. The cost is not saved yet."; the next press sends the cost only', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillExcavator(user);
    w.answerNext('POST', (url) => url.endsWith('/rates/'), { status: 400, data: { rate: ['A valid number is required.'] } });
    await press(user, add);
    await waitFor(() => expect(describedText(within(add).getByLabelText('Cost per hour'))).toContain('A valid number is required.'));
    expect(lineOf(add)).toBe('Excavator 5 t is saved. The cost is not saved yet.');
    await waitFor(() => expect(within(add).getByLabelText('Cost per hour')).toHaveFocus());
    await press(user, add);
    await within(add).findByText('Excavator 5 t is added.');
    expect(writes()).toEqual([...CHAIN, 'POST /machines/:id/rates/']);
    expect(org.machines.filter((m) => m.name === 'Excavator 5 t')).toHaveLength(1);
  });

  // AM-491 B 1 (restated R5, R6): a lost answer stops the chain; the page
  // reads what the server has and says it.
  it('the equipment saved but its answer lost: the page reads the list and finds it; the next press sends the cost, every write once', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillExcavator(user);
    w.answerNext('POST', (url) => url.endsWith('/machines/'), LOST);
    await press(user, add);
    await waitFor(() => expect(lineOf(add)).toBe('Excavator 5 t is saved. The cost is not saved yet.'));
    expect(within(add).queryAllByRole('alert')).toHaveLength(0);
    await press(user, add);
    await within(add).findByText('Excavator 5 t is added.');
    expect(writes()).toEqual(CHAIN);
    savedOnce();
  });

  it('the cost saved but its answer lost: "The cost may not be saved."; the next press sends the typed cost again (the new rule)', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillExcavator(user);
    w.answerNext('POST', (url) => url.endsWith('/rates/'), LOST);
    await press(user, add);
    await waitFor(() => expect(lineOf(add)).toBe('Excavator 5 t is saved. The cost may not be saved.'));
    expect(within(add).queryAllByRole('alert')).toHaveLength(0);
    await press(user, add);
    await within(add).findByText('Excavator 5 t is added.');
    expect(writes()).toEqual([...CHAIN, 'POST /machines/:id/rates/']);
    expect(org.machines.filter((m) => m.name === 'Excavator 5 t')).toHaveLength(1);
  });

  it('two presses in one moment send one chain', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillExcavator(user);
    const release = w.holdNext('POST', (url) => url.endsWith('/machines/'));
    fireEvent.submit(add);
    fireEvent.submit(add);
    await act(async () => release());
    await within(add).findByText('Excavator 5 t is added.');
    expect(writes()).toEqual(CHAIN);
  });
});

describe('editing equipment', () => {
  it('the same box: Name, Owned or rented, Cost per hour, then Status; a changed cost asks from when', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit CAT 320 excavator' }));
    const box = form('Edit CAT 320 excavator');
    const labels = Array.from(box.querySelectorAll('input, select'))
      .map((el) => ((el as HTMLInputElement).labels?.[0]?.textContent ?? '').trim())
      .filter(Boolean);
    expect(labels).toEqual(['Name', 'Owned or rented', 'Cost per hour', 'Status']);
    expect(within(box).getByLabelText('Cost per hour')).toHaveValue('95.00');
    expect(within(box).getByLabelText('Name')).toHaveFocus();
    await user.clear(within(box).getByLabelText('Cost per hour'));
    await user.type(within(box).getByLabelText('Cost per hour'), '99');
    expect(within(box).getByLabelText('From today')).toBeChecked();
    await user.selectOptions(within(box).getByLabelText('Status'), 'in_repair');
    await user.click(within(box).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(rowLine('CAT 320 excavator')).toBe('CAT 320 excavator · Owned · $99.00 an hour · In repair'));
    expect(writes()).toEqual(['PATCH /machines/:id/', 'POST /machines/:id/rates/']);
    expect(bodyOf('PATCH', '/machines/')).toEqual([{ status: 'in_repair' }]);
    expect(bodyOf('POST', '/rates/')).toEqual([{ rate: '99' }]);
    // R-14: the focus goes to the row.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit CAT 320 excavator' })).toHaveFocus());
  });

  it('the older costs and the other names stand under "More"', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit CAT 320 excavator' }));
    expect(screen.queryByRole('form', { name: 'Add another name for CAT 320 excavator' })).toBeNull();
    await user.click(within(form('Edit CAT 320 excavator')).getByRole('button', { name: 'More' }));
    expect(await screen.findByRole('table', { name: 'All costs, newest first' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Other names of CAT 320 excavator' })).toBeInTheDocument();
    expect(screen.getByRole('form', { name: 'Add another name for CAT 320 excavator' })).toBeInTheDocument();
  });

  it('a first cost asks no date and counts from one year before', async () => {
    seedMachine(org, 'Roller', 'rented');
    const user = userEvent.setup();
    renderSetup();
    await ready(2);
    await user.click(screen.getByRole('button', { name: 'Edit Roller' }));
    const box = form('Edit Roller');
    await user.type(within(box).getByLabelText('Cost per hour'), '0');
    expect(within(box).queryByLabelText('From today')).toBeNull();
    await user.click(within(box).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(bodyOf('POST', '/rates/')).toEqual([{ rate: '0', effective_from: '2025-12-27' }]));
    await waitFor(() => expect(rowLine('Roller')).toBe('Roller · Rented · $0.00 an hour · Available'));
  });
});

describe('D-5 / AM-489 B 4: the costs of the rows', () => {
  const many = (n: number) => {
    for (let i = 1; i <= n; i += 1) seedMachine(org, `Unit ${String(i).padStart(2, '0')}`, 'owned', `${100 + i}.00`);
  };

  it('without `rate` in the list: one read per row, at most 4 at a time, none twice', async () => {
    many(9);
    const releases = Array.from({ length: 10 }, () => w.holdNext('GET', (url) => /\/machines\/[^/]+\/rates\//.test(url)));
    renderSetup();
    await screen.findByText('Equipment: 10 added');
    await settle();
    expect(machineRateReads()).toHaveLength(4);
    await act(async () => releases.forEach((r) => r()));
    await ready(10);
    expect(machineRateReads()).toHaveLength(10);
    expect(new Set(machineRateReads()).size).toBe(10);
    expect(rowLine('Unit 09')).toBe('Unit 09 · Owned · $109.00 an hour · Available');
  });

  it('with `rate` in the list: no read', async () => {
    many(3);
    w.stub.listRates = true;
    renderSetup();
    await ready(4);
    await settle();
    expect(machineRateReads()).toEqual([]);
    expect(rowLine('Unit 02')).toBe('Unit 02 · Owned · $102.00 an hour · Available');
  });

  it('a refused read (429): "Could not load the cost." and Try again in that row, never "No cost yet"', async () => {
    const cat = org.machines[0];
    w.answerNext('GET', (url) => url.includes(`/machines/${cat.id}/rates/`), { status: 429, data: { detail: 'Request was throttled.' } });
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const row = document.getElementById(`equipment-${cat.id}`)!;
    expect(within(row).getByText('Could not load the cost.')).toBeInTheDocument();
    expect(within(row).queryByText('No cost yet')).toBeNull();
    await user.click(within(row).getByRole('button', { name: 'Try again the cost of CAT 320 excavator' }));
    await waitFor(() => expect(rowLine('CAT 320 excavator')).toBe('CAT 320 excavator · Owned · $95.00 an hour · Available'));
    expect(machineRateReads()).toHaveLength(2);
  });
});

// The server's own sentences that still say "machine" (setup_service.py at
// f6f4a27); they follow with the backend's CON-4 (AM-487 C).
const SERVER_SENTENCES = [
  'A machine with this name exists.', // machine_name_taken
  'This name is another name of a machine.', // name_is_alias
  'At most 1,000 machines.', // machine_limit
  'This is the name of a machine.', // alias_is_name
  'At most 20 other names a machine.', // alias_limit
];

describe('the word: equipment, never "machine" in a text a person reads', () => {
  const sources = import.meta.glob(
    ['./*.tsx', '!./*.test.tsx', '/src/views/settings/ConstructionSettingsCard.tsx', '/src/hooks/useConstructionSetup.ts'],
    { query: '?raw', import: 'default', eager: true },
  ) as Record<string, string>;

  it('in the sources: no string or JSX text says it (codes and addresses aside)', () => {
    expect(Object.keys(sources).length).toBeGreaterThanOrEqual(9);
    const found: string[] = [];
    for (const [file, raw] of Object.entries(sources)) {
      const text = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
      const literals = [...text.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`/g)].map((m) => m[1] ?? m[2] ?? m[3]);
      const jsxText = [...text.matchAll(/>([^<>{}]+)</g)].map((m) => m[1]).filter((t) => /[A-Za-z]/.test(t) && !/[()=;[\]&|]/.test(t));
      // The ${…} of a template text is code.
      for (const piece of [...literals, ...jsxText].map((t) => t.replace(/\$\{[^}]*\}/g, ''))) {
        // A lower-case piece without a space is a code, an id or an address.
        if (/^[a-z0-9_\-/.:#?=&]*$/.test(piece.trim())) continue;
        if (/\bmachines?\b/i.test(piece)) found.push(`${file}: ${piece.trim()}`);
      }
    }
    expect(found).toEqual([]);
  });

  it('on the page, with every box open and the equipment refusals shown: only the server\'s own sentences', async () => {
    seedMachine(org, 'Roller', 'rented', '0.00');
    const user = userEvent.setup();
    renderSetup();
    await ready(2);
    // The add box with More, a refusal of each kind the server words.
    const add = form('Add equipment');
    await user.click(within(add).getByRole('button', { name: 'More' }));
    await user.type(within(add).getByLabelText('Name'), 'cat 320 excavator');
    await user.click(within(add).getByRole('button', { name: 'Add the equipment' }));
    await waitFor(() => expect(describedText(within(add).getByLabelText('Name'))).toContain('A machine with this name exists.'));
    // An edit box with More (the older costs, the other names).
    await user.click(screen.getByRole('button', { name: 'Edit Roller' }));
    await user.click(within(form('Edit Roller')).getByRole('button', { name: 'More' }));
    await screen.findByRole('table', { name: 'All costs, newest first' });
    const texts = [
      document.body.textContent ?? '',
      ...Array.from(document.querySelectorAll('[aria-label], [title], [placeholder]')).flatMap((el) => [
        el.getAttribute('aria-label') ?? '',
        el.getAttribute('title') ?? '',
        el.getAttribute('placeholder') ?? '',
      ]),
      document.title,
    ].map((t) => SERVER_SENTENCES.reduce((acc, s) => acc.split(s).join(''), t));
    expect(texts.filter((t) => /machine/i.test(t))).toEqual([]);
    expect(screen.getByRole('heading', { level: 2, name: 'Equipment' })).toBeInTheDocument();
  });

  it('the Construction card and its switch say "equipment"', async () => {
    renderSetup();
    await ready();
    expect(screen.getByText('Your people, crews and equipment, and what an hour of each costs you. Only you see this.')).toBeInTheDocument();
    expect(document.body.textContent).toContain('the fuel and repairs of your own equipment');
  });
});

describe('a business switch with an equipment box open', () => {
  it('the box of the first business goes; nothing of it stands in the second', async () => {
    const other = emptyOrg();
    w.stub.orgs['org-2'] = other;
    seedPerson(other, { full_name: 'Ola Berg', phone: '+16045550201' });
    const user = userEvent.setup();
    const { rerenderSame } = renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit CAT 320 excavator' }));
    await user.type(within(form('Add equipment')).getByLabelText('Name'), 'Excavator 5 t');
    h.org.activeOrgId = 'org-2';
    rerenderSame();
    await screen.findByText('Ola Berg');
    expect(screen.queryByRole('form', { name: /^Edit / })).toBeNull();
    expect(screen.queryByText(/CAT 320/)).toBeNull();
    expect(screen.queryByDisplayValue('Excavator 5 t')).toBeNull();
    expect(within(region()).getByText('No equipment yet.')).toBeInTheDocument();
  });
});

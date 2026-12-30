// CON-1c commit 1 — a person in one box with one button (AM-487 B 1–3, B 5;
// AM-489 B; D-1, D-4, D-6; R-10, R-14). One press saves what is missing in
// the order new crew → person → cost → place in the crew, never one twice: a
// refusal at each of the four calls and a lost answer at each are followed by
// a second press that sends only what is missing. Two presses in one moment,
// a page closed in the middle and a business switched in the middle make
// nothing twice. Editing: a changed cost asks from when; a changed role, a
// move and "No crew". The costs of the rows: one read per person, at most 4
// at a time. Lists that failed. What is done and what is missing.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { DROPPED, LOST, renderSetup, wireApi, type ApiMock, type Wired } from '@/test/constructionHarness';
import { emptyOrg, seedCrew, seedMachine, seedPerson, seedPersonRate, type StubOrg, type StubPerson } from '@/test/constructionStub';

// CON-1D (AM-549 B): a crew stands as a closed row at first; its row opens it.
const openCrew = async (name: string) => {
  const card = await screen.findByRole('listitem', { name });
  await userEvent.click(within(card).getByRole('button', { expanded: false }));
};

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: Wired;
let org: StubOrg;
let dana: StubPerson;
let sam: StubPerson;
let lee: StubPerson;
let kim: StubPerson;

// The browser's clock only (timers stay real, so user-event works).
const today = (y: number, m: number, d: number) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(y, m - 1, d, 10, 0, 0));
};

beforeEach(() => {
  today(2026, 12, 27);
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireApi(mock, () => h.org.activeOrgId);
  org = emptyOrg();
  w.stub.orgs['org-1'] = org;
  dana = seedPerson(org, { full_name: 'Dana Ruiz', phone: '+16045550101', email: 'dana@example.com', text_consent: true });
  seedPersonRate(org, dana.id, '52.10');
  sam = seedPerson(org, { full_name: 'Sam Lee', phone: '+16045550102' });
  seedPersonRate(org, sam.id, '41.20');
  lee = seedPerson(org, { full_name: 'Lee Park', phone: '+16045550103' });
  kim = seedPerson(org, { full_name: 'Kim Wong', phone: '+16045550104', email: 'kim@example.com' });
  seedPersonRate(org, kim.id, '38.00');
  seedCrew(org, 'Paving', [[dana, 'foreman'], [sam, 'operator', 'Paver']]);
  seedCrew(org, 'Grading');
  seedMachine(org, 'CAT 320 excavator', 'owned', '95.00', ['320']);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const ready = async (people = 4) => {
  await screen.findByRole('heading', { level: 2, name: 'Construction' });
  await screen.findByText(`People: ${people} added`);
  await waitFor(() => expect(screen.queryByText(/^(People|Costs|Crews|Equipment): checking…$/)).toBeNull());
};
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
const form = (name: string) => screen.getByRole('form', { name });
const crewCard = (name: string) => screen.getByRole('listitem', { name });
const rowOf = (id: string) => document.getElementById(`person-${id}`)!;
const describedText = (el: HTMLElement) =>
  (el.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' | ');
const alertsWith = (text: string, root: HTMLElement | Document = document) =>
  Array.from(root.querySelectorAll('[role="alert"]')).filter((a) => a.textContent === text);
// Writes with their ids masked: "POST /crews/:id/members/".
const writes = () =>
  w
    .sent()
    .filter((s) => !s.startsWith('GET'))
    .map((s) => s.replace(/\/(persons|crews|members|machines)\/[^/]+(?=\/)/g, '/$1/:id'));
const bodyOf = (method: string, part: string) => w.stub.calls.filter(([m, url]) => m === method && url.includes(part)).map(([, , b]) => b);
const named = (name: string) => org.persons.filter((p) => p.full_name === name);
const crewsNamed = (name: string) => org.crews.filter((c) => c.name === name);
const openMembersOf = (crewName: string) => {
  const crew = crewsNamed(crewName)[0];
  return crew ? org.members.filter((m) => m.crew === crew.id && m.active_to === null) : [];
};
const lineOf = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('[role="status"]'))
    .map((x) => x.textContent)
    .find((t) => t && / saved/.test(t)) ?? null;

const CHAIN = ['POST /crews/', 'POST /persons/', 'POST /persons/:id/rates/', 'POST /crews/:id/members/'];

// Dave Miller, $68 an hour, in a new crew "Night" (or in a crew, or none).
const fillDave = async (user: ReturnType<typeof userEvent.setup>, crew: 'new' | 'none' | string = 'new', cost = '68') => {
  const add = form('Add a person');
  await user.type(within(add).getByLabelText('Name'), 'Dave Miller');
  if (cost) await user.type(within(add).getByLabelText('Cost per hour'), cost);
  if (crew === 'new') {
    await user.selectOptions(within(add).getByLabelText('Crew'), 'New crew…');
    await user.type(within(add).getByLabelText('Name of the new crew'), 'Night');
  } else if (crew !== 'none') {
    await user.selectOptions(within(add).getByLabelText('Crew'), crew);
  }
  return add;
};
const press = async (user: ReturnType<typeof userEvent.setup>, add: HTMLElement) =>
  user.click(within(add).getByRole('button', { name: 'Add the person' }));
const allSavedOnce = () => {
  expect(named('Dave Miller')).toHaveLength(1);
  expect(crewsNamed('Night')).toHaveLength(1);
  expect(org.personRates.filter((r) => r.owner === named('Dave Miller')[0].id)).toHaveLength(1);
  expect(openMembersOf('Night').map((m) => m.person_id)).toEqual([named('Dave Miller')[0].id]);
};

describe('one press saves everything in order: new crew, person, cost, place (AM-487 B 1)', () => {
  it('the four calls go in that order, once each; the first cost counts from one year before the company\'s day', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillDave(user);
    await press(user, add);
    await within(add).findByText('Dave Miller is added.');
    expect(writes()).toEqual(CHAIN);
    allSavedOnce();
    expect(bodyOf('POST', '/rates/')).toEqual([{ rate: '68', effective_from: '2025-12-27' }]);
    expect(bodyOf('POST', '/members/')).toEqual([{ person_id: named('Dave Miller')[0].id, role: 'labourer' }]);
    // R-10: the box empty and open, the crew kept, the role back to Labourer, the focus in Name.
    expect(within(add).getByLabelText('Name')).toHaveValue('');
    expect(within(add).getByLabelText('Name')).toHaveFocus();
    expect(within(add).getByLabelText('Cost per hour')).toHaveValue('');
    expect((within(add).getByLabelText('Crew') as HTMLSelectElement).selectedOptions[0].textContent).toBe('Night');
    expect(within(add).getByLabelText('Role in the crew')).toHaveValue('labourer');
    expect(within(add).queryByLabelText('Name of the new crew')).toBeNull();
    // The row in the list, with its role, crew and cost, without a read.
    const row = (await within(screen.getByRole('list', { name: 'People' })).findByText('Dave Miller')).closest('li')!;
    expect(row.textContent).toContain('Labourer, Night');
    expect(row.textContent).toContain('$68.00 an hour');
    expect(w.sent().filter((s) => s.startsWith(`GET /persons/${named('Dave Miller')[0].id}/rates/`))).toEqual([]);
  });

  const refusals: {
    step: string;
    method: string;
    match: (url: string) => boolean;
    answer: { status: number; data: unknown };
    at: (add: HTMLElement) => void;
    line: string | null;
    next: string[];
    // What the Crew field shows after the refusal: the saved crew by its name.
    crew: string;
  }[] = [
    {
      step: 'the new crew',
      method: 'POST',
      match: (url) => url.endsWith('/crews/'),
      answer: { status: 409, data: { code: 'crew_limit', detail: 'At most 200 active crews.' } },
      at: (add) => expect(alertsWith('At most 200 active crews.', add)).toHaveLength(1),
      line: null,
      next: CHAIN,
      crew: 'New crew…',
    },
    {
      step: 'the person',
      method: 'POST',
      match: (url) => url.endsWith('/persons/'),
      answer: { status: 400, data: { full_name: ['Ensure this field has no more than 200 characters.'] } },
      at: (add) => expect(describedText(within(add).getByLabelText('Name'))).toContain('Ensure this field has no more than 200 characters.'),
      line: 'The crew Night is saved. Dave Miller, the cost and the place in Night are not saved yet.',
      next: CHAIN.slice(1),
      crew: 'Night',
    },
    {
      step: 'the cost',
      method: 'POST',
      match: (url) => url.endsWith('/rates/'),
      answer: { status: 400, data: { rate: ['A valid number is required.'] } },
      at: (add) => expect(describedText(within(add).getByLabelText('Cost per hour'))).toContain('A valid number is required.'),
      line: 'The crew Night and Dave Miller are saved. The cost and the place in Night are not saved yet.',
      next: CHAIN.slice(2),
      crew: 'Night',
    },
    {
      step: 'the place in the crew',
      method: 'POST',
      match: (url) => url.endsWith('/members/'),
      answer: { status: 409, data: { code: 'crew_full', detail: 'At most 30 people a crew.' } },
      at: (add) => expect(alertsWith('At most 30 people a crew.', add)).toHaveLength(1),
      line: 'The crew Night, Dave Miller and the cost are saved. The place in Night is not saved yet.',
      next: CHAIN.slice(3),
      crew: 'Night',
    },
  ];
  it.each(refusals.map((r) => [r.step, r] as const))('%s refused: what is saved stays, the box says so, the next press sends only what is missing', async (_s, r) => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillDave(user);
    w.answerNext(r.method, r.match, r.answer);
    await press(user, add);
    await waitFor(() => r.at(add));
    expect(lineOf(add)).toBe(r.line);
    // The box stays open with everything typed.
    expect(within(add).getByLabelText('Name')).toHaveValue('Dave Miller');
    expect(within(add).getByLabelText('Cost per hour')).toHaveValue('68');
    // Once the crew is saved the box names it, and asks no new crew's name.
    expect((within(add).getByLabelText('Crew') as HTMLSelectElement).selectedOptions[0].textContent).toBe(r.crew);
    if (r.crew === 'Night') expect(within(add).queryByLabelText('Name of the new crew')).toBeNull();
    else expect(within(add).getByLabelText('Name of the new crew')).toHaveValue('Night');
    const before = writes().length;
    await press(user, add);
    await within(add).findByText('Dave Miller is added.');
    expect(writes().slice(before)).toEqual(r.next);
    allSavedOnce();
  });

  it('"Dave Miller is saved. The cost is not saved yet." when only the cost is refused', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillDave(user, 'none');
    w.answerNext('POST', (url) => url.endsWith('/rates/'), { status: 400, data: { rate: ['A valid number is required.'] } });
    await press(user, add);
    await waitFor(() => expect(lineOf(add)).toBe('Dave Miller is saved. The cost is not saved yet.'));
    // The first field in error takes the focus (R-14).
    await waitFor(() => expect(within(add).getByLabelText('Cost per hour')).toHaveFocus());
    // The row already stands, and says what is missing.
    const row = (await within(screen.getByRole('list', { name: 'People' })).findByText('Dave Miller')).closest('li')!;
    expect(within(row).getByText('No cost yet')).toBeInTheDocument();
    expect(row.textContent).toContain('No crew');
    await press(user, add);
    await within(add).findByText('Dave Miller is added.');
    expect(writes()).toEqual(['POST /persons/', 'POST /persons/:id/rates/', 'POST /persons/:id/rates/']);
    expect(named('Dave Miller')).toHaveLength(1);
  });

  // AM-491 B 1 (restated R1–R4): a lost answer stops the chain. The page
  // reads what the server has and says it; it never guesses.
  it('the new crew saved but its answer lost: the page reads the crews, finds Night and chooses it; the next press sends the rest, every write once', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillDave(user);
    w.answerNext('POST', (url) => url.endsWith('/crews/'), LOST);
    await press(user, add);
    await waitFor(() => expect(lineOf(add)).toBe('The crew Night is saved. Dave Miller, the cost and the place in Night are not saved yet.'));
    expect(within(add).queryAllByRole('alert')).toHaveLength(0);
    expect(within(add).getByLabelText('Crew')).toHaveDisplayValue('Night');
    expect(writes()).toEqual(['POST /crews/']);
    await press(user, add);
    await within(add).findByText('Dave Miller is added.');
    expect(writes()).toEqual(CHAIN);
    allSavedOnce();
  });

  it('the person saved but its answer lost: the box asks, sends nothing before the answer, and "Yes, this one" gives him the cost and the place', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillDave(user);
    w.answerNext('POST', (url) => url.endsWith('/persons/'), LOST);
    await press(user, add);
    const ask = await within(add).findByRole('group', { name: 'Dave Miller is on the list. Is this the person you just added?' });
    const yes = await within(ask).findByRole('button', { name: 'Yes, this one Dave Miller No crew added just now' });
    expect(within(ask).getByText('No cost yet')).toBeInTheDocument();
    expect(within(ask).getByRole('button', { name: 'No, add another Dave Miller' })).toBeInTheDocument();
    expect(within(add).getByRole('button', { name: 'Add the person' })).toHaveAttribute('aria-disabled', 'true');
    await press(user, add);
    await settle();
    expect(writes()).toEqual(['POST /crews/', 'POST /persons/']);
    await user.click(yes);
    await within(add).findByText('Dave Miller is added.');
    expect(writes()).toEqual(CHAIN);
    allSavedOnce();
  });

  it('the cost saved but its answer lost: "The cost may not be saved."; the next press sends the typed cost again, then the place (the new rule)', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillDave(user);
    w.answerNext('POST', (url) => url.endsWith('/rates/'), LOST);
    await press(user, add);
    await waitFor(() => expect(lineOf(add)).toBe('The crew Night and Dave Miller are saved. The cost may not be saved. The place in Night is not saved yet.'));
    expect(within(add).queryAllByRole('alert')).toHaveLength(0);
    await press(user, add);
    await within(add).findByText('Dave Miller is added.');
    expect(writes()).toEqual([...CHAIN.slice(0, 3), 'POST /persons/:id/rates/', 'POST /crews/:id/members/']);
    expect(bodyOf('POST', '/rates/').map((b) => (b as { rate: string }).rate)).toEqual(['68', '68']);
    expect(named('Dave Miller')).toHaveLength(1);
    expect(crewsNamed('Night')).toHaveLength(1);
    expect(openMembersOf('Night').map((m) => m.person_id)).toEqual([named('Dave Miller')[0].id]);
    const list = screen.getByRole('list', { name: 'People' });
    expect(within(within(list).getByText('Dave Miller').closest('li')!).getByText('$68.00 an hour')).toBeInTheDocument();
  });

  it('the place in the crew saved but its answer lost: the page reads his place, finds him in Night, and the same press ends', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillDave(user);
    w.answerNext('POST', (url) => url.endsWith('/members/'), LOST);
    await press(user, add);
    await within(add).findByText('Dave Miller is added.');
    expect(within(add).queryAllByRole('alert')).toHaveLength(0);
    expect(writes()).toEqual(CHAIN);
    allSavedOnce();
  });

  it('two presses in one moment send one chain', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillDave(user);
    const release = w.holdNext('POST', (url) => url.endsWith('/crews/'));
    fireEvent.submit(add);
    fireEvent.submit(add);
    await act(async () => release());
    await within(add).findByText('Dave Miller is added.');
    expect(writes()).toEqual(CHAIN);
    allSavedOnce();
  });

  it('the page closed after the second call and opened again: nothing lost or twice, the row says what is missing', async () => {
    const user = userEvent.setup();
    const { unmount } = renderSetup();
    await ready();
    const add = await fillDave(user);
    const release = w.holdNext('POST', (url) => url.endsWith('/persons/'));
    await press(user, add);
    await waitFor(() => expect(writes()).toEqual(CHAIN.slice(0, 2)));
    unmount();
    await act(async () => release());
    await settle();
    expect(writes()).toEqual(CHAIN.slice(0, 2));
    renderSetup();
    await ready(5);
    const dave = named('Dave Miller')[0];
    const row = rowOf(dave.id);
    expect(within(row).getByText('No cost yet')).toBeInTheDocument();
    expect(row.textContent).toContain('No crew');
    expect(screen.getByText('Costs: 2 people have no cost yet')).toBeInTheDocument();
    await openCrew('Night');
    expect(within(crewCard('Night')).getByText('Nobody in this crew yet.')).toBeInTheDocument();
    // His own box finishes it: no second person, no second crew.
    await user.click(within(row).getByRole('button', { name: 'Edit Dave Miller' }));
    const box = form('Edit Dave Miller');
    await user.type(within(box).getByLabelText('Cost per hour'), '68');
    await user.selectOptions(within(box).getByLabelText('Crew'), 'Night');
    await user.click(within(box).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(writes()).toEqual(CHAIN));
    allSavedOnce();
  });

  it('a business switched in the middle stops the chain; nothing of the first stands in the second', async () => {
    const other = emptyOrg();
    w.stub.orgs['org-2'] = other;
    seedPerson(other, { full_name: 'Ola Berg', phone: '+16045550201' });
    const user = userEvent.setup();
    const { rerenderSame } = renderSetup();
    await ready();
    const add = await fillDave(user);
    const release = w.holdNext('POST', (url) => url.endsWith('/persons/'));
    await press(user, add);
    await waitFor(() => expect(writes()).toEqual(CHAIN.slice(0, 2)));
    h.org.activeOrgId = 'org-2';
    rerenderSame();
    await screen.findByText('Ola Berg');
    await act(async () => release());
    await settle();
    expect(writes()).toEqual(CHAIN.slice(0, 2));
    expect(other.persons).toHaveLength(1);
    expect(screen.queryByText(/Dave Miller/)).toBeNull();
    expect(screen.queryByDisplayValue('Dave Miller')).toBeNull();
    expect(within(form('Add a person')).getByLabelText('Name')).toHaveValue('');
  });

  it('while sending, the button keeps the focus and says it is busy; the fields are read-only, never disabled (R-14)', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillDave(user, 'none', '');
    const button = within(add).getByRole('button', { name: 'Add the person' });
    const release = w.holdNext('POST', (url) => url.endsWith('/persons/'));
    await user.click(button);
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toBeDisabled();
    expect(within(add).getByLabelText('Name')).toHaveAttribute('readonly');
    await act(async () => release());
    await within(add).findByText('Dave Miller is added. No cost yet.');
    expect(within(add).getByLabelText('Name')).toHaveFocus();
  });
});

describe('the box is the same for adding and editing (AM-487 B 1)', () => {
  const labels = (root: HTMLElement) =>
    Array.from(root.querySelectorAll('input, select'))
      .map((el) => ((el as HTMLInputElement).labels?.[0]?.textContent ?? '').trim())
      .filter(Boolean);
  it('the same fields in the same order', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = form('Add a person');
    await user.selectOptions(within(add).getByLabelText('Crew'), 'Grading');
    await user.click(screen.getByRole('button', { name: 'Edit Dana Ruiz' }));
    const order = ['Name', 'Cost per hour', 'Crew', 'Role in the crew', 'Phone', 'E-mail', 'This person agreed to get work texts on this phone'];
    expect(labels(add)).toEqual(order);
    expect(labels(form('Edit Dana Ruiz'))).toEqual(order);
    // The phone and the e-mail only in the box, the row says role, crew and cost.
    const row = rowOf(dana.id);
    expect(row.textContent).toContain('Foreman, Paving');
    expect(row.textContent).toContain('$52.10 an hour');
    expect(row.textContent).not.toContain('since');
    expect(within(rowOf(lee.id)).getByText('No cost yet').className).toContain('bg-amber-100');
  });
});

describe('editing a person (AM-487 B 3, B 5)', () => {
  it('a changed cost asks "From today" (no day sent) or "Another date" (that day sent)', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Kim Wong' }));
    let box = form('Edit Kim Wong');
    expect(within(box).queryByText('The new cost counts from')).toBeNull();
    await user.clear(within(box).getByLabelText('Cost per hour'));
    await user.type(within(box).getByLabelText('Cost per hour'), '40');
    expect(within(box).getByLabelText('From today')).toBeChecked();
    await user.click(within(box).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(within(rowOf(kim.id)).getByText('$40.00 an hour')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Edit Kim Wong' }));
    box = form('Edit Kim Wong');
    await user.clear(within(box).getByLabelText('Cost per hour'));
    await user.type(within(box).getByLabelText('Cost per hour'), '42');
    await user.click(within(box).getByLabelText('Another date'));
    const day = within(box).getByLabelText('Date');
    await user.clear(day);
    await user.type(day, '2027-01-15');
    await user.click(within(box).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(bodyOf('POST', '/rates/')).toHaveLength(2));
    expect(bodyOf('POST', '/rates/')).toEqual([{ rate: '40' }, { rate: '42', effective_from: '2027-01-15' }]);
    // A cost from a later day leaves today's: read again, still $40.00.
    await settle();
    expect(within(rowOf(kim.id)).getByText('$40.00 an hour')).toBeInTheDocument();
  });

  it('a first cost asks no date and counts from one year before', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Lee Park' }));
    const box = form('Edit Lee Park');
    await user.type(within(box).getByLabelText('Cost per hour'), '39');
    expect(within(box).queryByLabelText('From today')).toBeNull();
    await user.click(within(box).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(bodyOf('POST', '/rates/')).toEqual([{ rate: '39', effective_from: '2025-12-27' }]));
  });

  it('a changed role changes it in the crew', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Sam Lee' }));
    const box = form('Edit Sam Lee');
    await user.selectOptions(within(box).getByLabelText('Role in the crew'), 'labourer');
    await user.click(within(box).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(rowOf(sam.id).textContent).toContain('Labourer (Paver), Paving'));
    expect(writes()).toEqual(['PATCH /crews/:id/members/:id/']);
    expect(bodyOf('PATCH', '/members/')).toEqual([{ role: 'labourer' }]);
  });

  it('another crew moves him today: the old place ends today, the new one starts today', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Sam Lee' }));
    const box = form('Edit Sam Lee');
    await user.selectOptions(within(box).getByLabelText('Crew'), 'Grading');
    await user.click(within(box).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(rowOf(sam.id).textContent).toContain('Operator (Paver), Grading'));
    expect(writes()).toEqual(['PATCH /crews/:id/members/:id/', 'POST /crews/:id/members/']);
    expect(bodyOf('PATCH', '/members/')).toEqual([{ active_to: '2026-12-27' }]);
    expect(bodyOf('POST', '/members/')).toEqual([{ person_id: sam.id, role: 'operator', role_label: 'Paver' }]);
    expect(openMembersOf('Grading').map((m) => [m.person_id, m.active_from])).toEqual([[sam.id, '2026-12-27']]);
    // R-14: after the save the focus goes to the row.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit Sam Lee' })).toHaveFocus());
  });

  it('"No crew" asks the last day as "Take out of the crew" does', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Sam Lee' }));
    const box = form('Edit Sam Lee');
    await user.selectOptions(within(box).getByLabelText('Crew'), 'No crew');
    const day = within(box).getByLabelText('Last day in this crew');
    expect(day).toHaveValue('2026-12-27');
    expect(day).toHaveAttribute('max', '2026-12-27');
    await user.clear(day);
    await user.type(day, '2026-12-20');
    await user.click(within(box).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(rowOf(sam.id).textContent).toContain('No crew'));
    expect(bodyOf('PATCH', '/members/')).toEqual([{ active_to: '2026-12-21' }]);
  });

  it('a day after today is never sent from the box', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Sam Lee' }));
    const box = form('Edit Sam Lee');
    await user.selectOptions(within(box).getByLabelText('Crew'), 'No crew');
    const day = within(box).getByLabelText('Last day in this crew');
    await user.clear(day);
    await user.type(day, '2026-12-28');
    fireEvent.submit(box);
    await waitFor(() => expect(describedText(day)).toContain('The last day cannot be after today.'));
    expect(writes()).toEqual([]);
  });

  it('older costs and the office roles are under "More"', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Kim Wong' }));
    const box = form('Edit Kim Wong');
    expect(within(box).queryByText('Office roles')).toBeNull();
    expect(within(box).queryByRole('button', { name: "Remove this person's details" })).toBeNull();
    await user.click(within(box).getByRole('button', { name: 'More' }));
    expect(within(box).getByText('Office roles')).toBeInTheDocument();
    expect(await within(box).findByRole('table', { name: 'All costs, newest first' })).toBeInTheDocument();
    expect(within(box).getByRole('button', { name: "Remove this person's details" })).toBeInTheDocument();
  });
});

describe("D-1: the company's day", () => {
  it('the settings answer\'s today when it is there', async () => {
    w.stub.today = '2026-06-30';
    w.stub.sendsToday = true;
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillDave(user, 'none');
    await press(user, add);
    await within(add).findByText('Dave Miller is added.');
    expect(bodyOf('POST', '/rates/')).toEqual([{ rate: '68', effective_from: '2025-06-30' }]);
    await openCrew('Paving');
    await user.click(screen.getByRole('button', { name: 'Take out of the crew Sam Lee' }));
    expect(within(form('Take out of the crew Sam Lee')).getByLabelText('Last day in this crew')).toHaveAttribute('max', '2026-06-30');
  });

  it('29 February: one year before is 28 February', async () => {
    w.stub.today = '2028-02-29';
    w.stub.sendsToday = true;
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await fillDave(user, 'none');
    await press(user, add);
    await within(add).findByText('Dave Miller is added.');
    expect(bodyOf('POST', '/rates/')).toEqual([{ rate: '68', effective_from: '2027-02-28' }]);
  });
});

describe('AM-489 B: the costs of the rows', () => {
  it('at most 4 cost reads at a time', async () => {
    for (let i = 1; i <= 6; i += 1) seedPerson(org, { full_name: `Worker ${i}` });
    const releases = Array.from({ length: 10 }, () => w.holdNext('GET', (url) => /\/persons\/[^/]+\/rates\//.test(url)));
    renderSetup();
    await screen.findByText('People: 10 added');
    await settle();
    // The people's cost reads (the equipment part reads its own).
    const reads = () => w.sent().filter((s) => /^GET \/persons\/[^/]+\/rates\//.test(s)).length;
    expect(reads()).toBe(4);
    expect(screen.getByText('Costs: checking…')).toBeInTheDocument();
    await act(async () => releases[0]());
    await settle();
    expect(reads()).toBe(5);
    await act(async () => releases.forEach((r) => r()));
    await ready(10);
    expect(reads()).toBe(10);
  });

  it('a refused cost read: "Could not load the cost." and Try again in that row, never "No cost yet"; the line does not know', async () => {
    w.answerNext('GET', (url) => url.includes(`/persons/${lee.id}/rates/`), { status: 429, data: { detail: 'Request was throttled.' } });
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const row = rowOf(lee.id);
    expect(within(row).getByText('Could not load the cost.')).toBeInTheDocument();
    expect(within(row).queryByText('No cost yet')).toBeNull();
    expect(screen.getByText('Costs: not known for everybody (a cost could not be loaded)')).toBeInTheDocument();
    await user.click(within(row).getByRole('button', { name: 'Try again the cost of Lee Park' }));
    expect(await within(row).findByText('No cost yet')).toBeInTheDocument();
    expect(screen.getByText('Costs: 1 person has no cost yet')).toBeInTheDocument();
  });
});

describe('what is done and what is missing (AM-487 B 3)', () => {
  it('each part says Done, Missing or Not known', async () => {
    renderSetup();
    await ready();
    const item = (words: string) => screen.getByText(words).closest('li')!;
    expect(item('People: 4 added').textContent).toBe('DonePeople: 4 added');
    expect(item('Costs: 1 person has no cost yet').textContent).toBe('MissingCosts: 1 person has no cost yet');
    expect(item('Crews: Paving has a foreman').textContent).toBe('DoneCrews: Paving has a foreman');
    expect(item('Equipment: 1 added').textContent).toBe('DoneEquipment: 1 added');
  });

  it('an empty business: everything missing', async () => {
    w.stub.orgs['org-1'] = emptyOrg();
    renderSetup();
    await screen.findByText('People: nobody yet');
    expect(screen.getByText('Costs: add people first')).toBeInTheDocument();
    expect(screen.getByText('Crews: no crew with a foreman yet')).toBeInTheDocument();
    expect(screen.getByText('Equipment: none yet')).toBeInTheDocument();
  });
});

describe('D-4: a list that failed shows no empty line, no count, and Try again', () => {
  it('people', async () => {
    w.answerNext('GET', (url) => url.endsWith('/persons/'), DROPPED);
    const user = userEvent.setup();
    renderSetup();
    const people = await screen.findByRole('region', { name: 'People' });
    expect(await within(people).findByText('Could not load this list.')).toBeInTheDocument();
    expect(within(people).queryByText(/Nobody yet/)).toBeNull();
    expect(screen.getByText('People: could not load the list')).toBeInTheDocument();
    expect(screen.queryByText(/People: 0|People: nobody/)).toBeNull();
    await user.click(within(people).getByRole('button', { name: 'Try again the list of people' }));
    expect(await screen.findByText('People: 4 added')).toBeInTheDocument();
  });

  it('crews, equipment, work types and areas', async () => {
    for (const part of ['/crews/', '/machines/', '/work-types/', '/areas/']) w.answerNext('GET', (url) => url.endsWith(part), DROPPED);
    const user = userEvent.setup();
    renderSetup();
    await screen.findByText('Crews: could not load the list');
    expect(screen.getByText('Equipment: could not load the list')).toBeInTheDocument();
    for (const [region, empty, words] of [
      ['Crews', /No crew yet/, 'the list of crews'],
      ['Equipment', /No equipment yet/, 'the list of equipment'],
      ['Work types', /No work type yet/, 'the list of work types'],
      ['Areas', /No area yet/, 'the list of areas'],
    ] as [string, RegExp, string][]) {
      const root = screen.getByRole('region', { name: region });
      expect(within(root).queryByText(empty)).toBeNull();
      await user.click(within(root).getByRole('button', { name: `Try again ${words}` }));
    }
    await ready();
    expect(crewCard('Paving')).toBeInTheDocument();
  });
});

describe('D-6: every "Try again" says what it reads again', () => {
  it('its name starts with the visible words and goes on', async () => {
    w.answerNext('GET', (url) => url.includes(`/persons/${lee.id}/rates/`), DROPPED);
    w.answerNext('GET', (url) => url.endsWith('/machines/'), DROPPED);
    w.answerNext('GET', (url) => url.endsWith('/areas/'), DROPPED);
    seedCrew(org, 'Night', [[lee, 'labourer']]);
    renderSetup();
    await ready();
    await openCrew('Night');
    const tries = screen.getAllByRole('button').filter((b) => b.textContent === 'Try again');
    expect(tries.length).toBe(4);
    for (const b of tries) {
      const name = b.getAttribute('aria-labelledby')!.split(' ').map((id) => document.getElementById(id)!.textContent).join(' ');
      expect(name).toMatch(/^Try again \S/);
    }
  });
});

describe('R-14: the dialog holds the focus', () => {
  it('Tab and Shift+Tab stay inside', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Lee Park' }));
    await user.click(within(form('Edit Lee Park')).getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: "Remove this person's details" }));
    const dialog = screen.getByRole('dialog');
    for (let i = 0; i < 5; i += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
    for (let i = 0; i < 5; i += 1) {
      await user.tab({ shift: true });
      expect(dialog.contains(document.activeElement)).toBe(true);
    }
  });
});

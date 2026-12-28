// CON-1c fix — AM-491 B: the page never guesses. What it does not know it
// reads or asks. A lost answer (no answer, 500, 502, 503, 504) stops the
// chain: the page reads what the server has and says it; a person of the
// same name is never taken without asking (kills the review's M4); a lost
// cost is sent again, always (kills M3). A cost is a first cost only when
// the server said there is none. A move refuses what the screen knows before
// anything is sent and puts him back when the new place is refused after the
// old one ended. The progress card never touches the address. The review's
// C table (C1 to C5, C7) as tests, for a person and, where it applies, for
// equipment.
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { DROPPED, LOST, renderSetup, wireApi, type ApiMock, type Wired } from '@/test/constructionHarness';
import { emptyOrg, seedCrew, seedMachine, seedPerson, seedPersonRate, type StubOrg, type StubPerson } from '@/test/constructionStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: Wired;
let org: StubOrg;
let dana: StubPerson;
let sam: StubPerson;
let kim: StubPerson;
let john: StubPerson;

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
  dana = seedPerson(org, { full_name: 'Dana Ruiz', phone: '+16045550101', email: 'dana@example.com' });
  seedPersonRate(org, dana.id, '52.10');
  // Sam: 70.00 a year back, 41.20 in force since June (the review's C2).
  sam = seedPerson(org, { full_name: 'Sam Lee', phone: '+16045550102' });
  seedPersonRate(org, sam.id, '70.00', '2025-12-27');
  seedPersonRate(org, sam.id, '41.20', '2026-06-01');
  kim = seedPerson(org, { full_name: 'Kim Wong', phone: '+16045550104', email: 'kim@example.com' });
  seedPersonRate(org, kim.id, '38.00');
  // The father of the same name (the review's C4).
  john = seedPerson(org, { full_name: 'John Smith', phone: '+16045550105' });
  seedPersonRate(org, john.id, '60.00');
  seedCrew(org, 'Paving', [[dana, 'foreman'], [sam, 'operator', 'Paver'], [john, 'labourer']]);
  seedCrew(org, 'Grading');
  seedMachine(org, 'CAT 320 excavator', 'owned', '95.00');
  // The roller: 70.00 a year back, 55.00 in force since June (C2m).
  const roller = seedMachine(org, 'Roller', 'rented', '70.00');
  org.machineRates.find((r) => r.owner === roller.id)!.effective_from = '2025-12-27';
  org.machineRates.push({ id: 'mrate-roller-2', owner: roller.id, rate: '55.00', effective_from: '2026-06-01', created_at: '2026-06-01T08:00:00Z' });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const ready = async (people = 4) => {
  await screen.findByRole('heading', { level: 2, name: 'Construction' });
  await screen.findByText(`People: ${people} added`);
  await waitFor(() => expect(screen.queryByText(/^(People|Costs|Crews|Equipment): checking…$/)).toBeNull());
  await waitFor(() => expect(document.body.textContent).not.toMatch(/Loading the cost/));
};
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
type User = ReturnType<typeof userEvent.setup>;
const form = (name: string) => screen.getByRole('form', { name });
const rowOf = (id: string) => document.getElementById(`person-${id}`)!;
const machineRow = (name: string) => document.getElementById(`equipment-${org.machines.find((m) => m.name === name)!.id}`)!;
const describedText = (el: HTMLElement) =>
  (el.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' | ');
const writes = () =>
  w
    .sent()
    .filter((s) => !s.startsWith('GET'))
    .map((s) => s.replace(/\/(persons|crews|members|machines)\/[^/]+(?=\/)/g, '/$1/:id'));
const bodyOf = (method: string, part: string) => w.stub.calls.filter(([m, url]) => m === method && url.includes(part)).map(([, , b]) => b);
const named = (name: string) => org.persons.filter((p) => p.full_name === name);
const crewNamed = (name: string) => org.crews.find((c) => c.name === name)!;
const openPlaceOf = (personId: string) => {
  const m = org.members.find((x) => x.person_id === personId && x.active_to === null);
  return m ? { crew: org.crews.find((c) => c.id === m.crew)!.name, role: m.role, label: m.role_label } : null;
};
const ratesOf = (personId: string) => org.personRates.filter((r) => r.owner === personId).map((r) => [r.rate, r.effective_from]);
const lineOf = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('[role="status"]'))
    .map((x) => x.textContent)
    .find((t) => t && / saved| crew\.|is in /.test(t)) ?? null;
const ratesUrlOf = (id: string) => (u: string) => u.includes(`/persons/${id}/rates/`);
const machineRatesUrl = (name: string) => (u: string) => u.includes(`/machines/${org.machines.find((m) => m.name === name)!.id}/rates/`);
const addPerson = async (user: User, name: string, cost: string, crew: string) => {
  const add = form('Add a person');
  await user.type(within(add).getByLabelText('Name'), name);
  if (cost) await user.type(within(add).getByLabelText('Cost per hour'), cost);
  if (crew === 'new') {
    await user.selectOptions(within(add).getByLabelText('Crew'), 'New crew…');
    await user.type(within(add).getByLabelText('Name of the new crew'), 'Night');
  } else if (crew) await user.selectOptions(within(add).getByLabelText('Crew'), crew);
  return add;
};
const pressAdd = (user: User, add: HTMLElement) => user.click(within(add).getByRole('button', { name: 'Add the person' }));
const openEdit = async (user: User, name: string) => {
  await user.click(screen.getByRole('button', { name: `Edit ${name}` }));
  return form(`Edit ${name}`);
};
const save = (user: User, box: HTMLElement) => user.click(within(box).getByRole('button', { name: 'Save' }));
const setCost = async (user: User, box: HTMLElement, value: string) => {
  const field = within(box).getByLabelText('Cost per hour');
  await user.clear(field);
  await user.type(field, value);
};

// ── AM-491 B 2 (F-1): a first cost only when the server said there is none ──
describe('a cost is a first cost only when the server said there is none (F-1, C1)', () => {
  it('C1: Kim\'s cost read failed: the cost field is closed, "Load the cost first." and Try again; the rest of the box works and sends no cost', async () => {
    const user = userEvent.setup();
    w.answerNext('GET', ratesUrlOf(kim.id), { status: 500, data: 'Server Error' });
    renderSetup();
    await ready();
    expect(within(rowOf(kim.id)).getByText('Could not load the cost.')).toBeInTheDocument();
    const box = await openEdit(user, 'Kim Wong');
    const cost = within(box).getByLabelText('Cost per hour');
    expect(cost).toHaveValue('');
    expect(cost).toHaveAttribute('readonly');
    expect(describedText(cost)).toContain('Load the cost first.');
    expect(within(box).getByRole('button', { name: 'Try again the cost of Kim Wong' })).toBeInTheDocument();
    await user.type(cost, '45');
    expect(cost).toHaveValue('');
    const mail = within(box).getByLabelText('E-mail');
    await user.clear(mail);
    await user.type(mail, 'kim.wong@example.com');
    await save(user, box);
    await waitFor(() => expect(writes()).toEqual(['PATCH /persons/:id/']));
    await settle();
    expect(writes()).toEqual(['PATCH /persons/:id/']);
    expect(ratesOf(kim.id)).toEqual([['38.00', '2026-01-01']]);
  });

  it('C1: after Try again the field opens with the cost in force; 45 asks "From today" and the row shows $45.00 from the answer', async () => {
    const user = userEvent.setup();
    w.answerNext('GET', ratesUrlOf(kim.id), { status: 500, data: 'Server Error' });
    renderSetup();
    await ready();
    const box = await openEdit(user, 'Kim Wong');
    await user.click(within(box).getByRole('button', { name: 'Try again the cost of Kim Wong' }));
    await waitFor(() => expect(within(box).getByLabelText('Cost per hour')).toHaveValue('38.00'));
    await setCost(user, box, '45');
    expect(within(box).getByLabelText('From today')).toBeChecked();
    await save(user, box);
    await waitFor(() => expect(within(rowOf(kim.id)).getByText('$45.00 an hour')).toBeInTheDocument());
    expect(bodyOf('POST', '/rates/')).toEqual([{ rate: '45' }]);
    expect(ratesOf(kim.id)).toEqual([['38.00', '2026-01-01'], ['45.00', '2026-12-27']]);
  });

  it('C1: while the cost loads, the field is closed with "Load the cost first." and no Try again; when it comes, the same box opens it', async () => {
    const user = userEvent.setup();
    const release = w.holdNext('GET', ratesUrlOf(kim.id));
    renderSetup();
    await screen.findByText('People: 4 added');
    const box = await openEdit(user, 'Kim Wong');
    const phone = within(box).getByLabelText('Phone');
    await user.clear(phone);
    await user.type(phone, '604 555 0199');
    expect(describedText(within(box).getByLabelText('Cost per hour'))).toContain('Load the cost first.');
    expect(within(box).queryByRole('button', { name: /^Try again/ })).toBeNull();
    await act(async () => release());
    // F-9: the box is keyed by the person: it is not made again, the typed phone stays.
    await waitFor(() => expect(within(box).getByLabelText('Cost per hour')).toHaveValue('38.00'));
    expect(form('Edit Kim Wong')).toBe(box);
    expect(within(box).getByLabelText('Phone')).toHaveValue('604 555 0199');
  });

  it('C1m: the same for equipment: CAT 320\'s cost read failed, closed; after Try again 120 asks "From today"', async () => {
    const user = userEvent.setup();
    w.answerNext('GET', machineRatesUrl('CAT 320 excavator'), { status: 500, data: 'Server Error' });
    renderSetup();
    await ready();
    const box = await openEdit(user, 'CAT 320 excavator');
    const cost = within(box).getByLabelText('Cost per hour');
    expect(cost).toHaveValue('');
    expect(cost).toHaveAttribute('readonly');
    expect(describedText(cost)).toContain('Load the cost first.');
    await user.click(within(box).getByRole('button', { name: /^Try again the cost of/ }));
    await waitFor(() => expect(within(box).getByLabelText('Cost per hour')).toHaveValue('95.00'));
    await setCost(user, box, '120');
    expect(within(box).getByLabelText('From today')).toBeChecked();
    await save(user, box);
    await waitFor(() => expect(machineRow('CAT 320 excavator').textContent).toContain('$120.00 an hour'));
    expect(bodyOf('POST', '/rates/')).toEqual([{ rate: '120' }]);
  });
});

// ── AM-491 B 1: a lost answer stops the chain ───────────────────────────────
describe('a lost cost is sent again, always (M3, C2, C5)', () => {
  for (const [kind, answer] of [['no answer, not saved', DROPPED], ['saved, its answer lost', LOST], ['a 503', { status: 503, data: '' }]] as const) {
    it(`C2: Sam's raise back to 70 "From today", ${kind}: "The cost may not be saved."; the next press sends it again and the row shows $70.00`, async () => {
      const user = userEvent.setup();
      renderSetup();
      await ready();
      const box = await openEdit(user, 'Sam Lee');
      await setCost(user, box, '70');
      w.answerNext('POST', (u) => u.endsWith('/rates/'), answer);
      await save(user, box);
      await waitFor(() => expect(lineOf(box)).toBe('The cost may not be saved.'));
      expect(form('Edit Sam Lee')).toBe(box);
      expect(within(rowOf(sam.id)).getByText('$41.20 an hour')).toBeInTheDocument();
      await save(user, box);
      await waitFor(() => expect(within(rowOf(sam.id)).getByText('$70.00 an hour')).toBeInTheDocument());
      expect(bodyOf('POST', '/rates/')).toEqual([{ rate: '70' }, { rate: '70' }]);
      expect(ratesOf(sam.id).filter(([, day]) => day === '2026-12-27')).toEqual(answer === LOST ? [['70.00', '2026-12-27'], ['70.00', '2026-12-27']] : [['70.00', '2026-12-27']]);
    });
  }

  it('C2m: the roller back to 70, the answer lost: the next press sends it again and the row shows $70.00', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const box = await openEdit(user, 'Roller');
    await setCost(user, box, '70');
    w.answerNext('POST', (u) => u.endsWith('/rates/'), DROPPED);
    await save(user, box);
    await waitFor(() => expect(lineOf(box)).toBe('The cost may not be saved.'));
    expect(machineRow('Roller').textContent).toContain('$55.00 an hour');
    await save(user, box);
    await waitFor(() => expect(machineRow('Roller').textContent).toContain('$70.00 an hour'));
    expect(bodyOf('POST', '/rates/')).toEqual([{ rate: '70' }, { rate: '70' }]);
  });

  it('C5: a new person\'s cost 68 lost, then 86 typed: the next press sends 86, the row shows $86.00', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, 'Dave Miller', '68', 'Grading');
    w.answerNext('POST', (u) => u.endsWith('/rates/'), LOST);
    await pressAdd(user, add);
    await waitFor(() => expect(lineOf(add)).toBe('Dave Miller is saved. The cost may not be saved. The place in Grading is not saved yet.'));
    await setCost(user, add, '86');
    await pressAdd(user, add);
    await within(add).findByText('Dave Miller is added.');
    expect(bodyOf('POST', '/rates/').map((b) => (b as { rate: string }).rate)).toEqual(['68', '86']);
    const dave = named('Dave Miller')[0];
    await waitFor(() => expect(within(rowOf(dave.id)).getByText('$86.00 an hour')).toBeInTheDocument());
    expect(openPlaceOf(dave.id)).toEqual({ crew: 'Grading', role: 'labourer', label: '' });
  });
});

describe('a lost crew or person: the page reads and says it, or asks (M4, C4, C5)', () => {
  it('a new crew not saved (no answer): "The crew is not saved."; the next press sends the whole chain', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, 'Dave Miller', '68', 'new');
    w.answerNext('POST', (u) => u.endsWith('/crews/'), DROPPED);
    await pressAdd(user, add);
    await waitFor(() => expect(lineOf(add)).toBe('The crew is not saved. Dave Miller, the cost and the place in Night are not saved yet.'));
    expect(within(add).getByLabelText('Crew')).toHaveDisplayValue('New crew…');
    await pressAdd(user, add);
    await within(add).findByText('Dave Miller is added.');
    expect(writes()).toEqual(['POST /crews/', 'POST /crews/', 'POST /persons/', 'POST /persons/:id/rates/', 'POST /crews/:id/members/']);
    expect(org.crews.filter((c) => c.name === 'Night')).toHaveLength(1);
  });

  it('a new crew saved but its answer lost: the page reads the crews, finds Night and chooses it', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, 'Dave Miller', '68', 'new');
    w.answerNext('POST', (u) => u.endsWith('/crews/'), LOST);
    await pressAdd(user, add);
    await waitFor(() => expect(lineOf(add)).toBe('The crew Night is saved. Dave Miller, the cost and the place in Night are not saved yet.'));
    expect(within(add).getByLabelText('Crew')).toHaveDisplayValue('Night');
  });

  it('a person not saved (500): "Dave Miller is not saved."; the next press sends him, then the cost and the place', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, 'Dave Miller', '68', 'Grading');
    w.answerNext('POST', (u) => u.endsWith('/persons/'), { status: 500, data: '<html>Server Error</html>' });
    await pressAdd(user, add);
    await waitFor(() => expect(lineOf(add)).toBe('Dave Miller is not saved. The cost and the place in Grading are not saved yet.'));
    expect(within(add).queryByRole('group')).toBeNull();
    await pressAdd(user, add);
    await within(add).findByText('Dave Miller is added.');
    expect(writes()).toEqual(['POST /persons/', 'POST /persons/', 'POST /persons/:id/rates/', 'POST /crews/:id/members/']);
    expect(named('Dave Miller')).toHaveLength(1);
  });

  it('C4a (M4): the father is on the list, the son\'s answer lost: the box asks with both rows and sends nothing before the answer; "Yes, this one" gives the son the cost and Grading', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, 'John Smith', '25', 'Grading');
    w.answerNext('POST', (u) => u.endsWith('/persons/'), LOST);
    await pressAdd(user, add);
    const ask = await within(add).findByRole('group', { name: 'John Smith is on the list. Is this the person you just added?' });
    await waitFor(() => expect(within(ask).getAllByRole('button', { name: /^Yes, this one/ })).toHaveLength(2));
    const rows = within(ask).getAllByRole('listitem').map((li) => li.textContent);
    expect(rows).toEqual(['John SmithLabourer, Paving$60.00 an hourYes, this one', 'John SmithNo crewNo cost yetadded just nowYes, this one']);
    expect(within(ask).getByRole('button', { name: 'No, add another John Smith' })).toBeInTheDocument();
    await pressAdd(user, add);
    await settle();
    expect(writes()).toEqual(['POST /persons/']);
    await user.click(within(ask).getByRole('button', { name: 'Yes, this one John Smith No crew added just now' }));
    await within(add).findByText('John Smith is added.');
    const son = named('John Smith').find((p) => p.id !== john.id)!;
    expect(writes()).toEqual(['POST /persons/', 'POST /persons/:id/rates/', 'POST /crews/:id/members/']);
    expect(ratesOf(son.id)).toEqual([['25.00', '2025-12-27']]);
    expect(openPlaceOf(son.id)).toEqual({ crew: 'Grading', role: 'labourer', label: '' });
    // The father untouched.
    expect(ratesOf(john.id)).toEqual([['60.00', '2026-01-01']]);
    expect(openPlaceOf(john.id)).toEqual({ crew: 'Paving', role: 'labourer', label: '' });
  });

  it('C4a: "No, add another John Smith" adds another; the cost and the place go to the new one', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, 'John Smith', '25', 'Grading');
    w.answerNext('POST', (u) => u.endsWith('/persons/'), LOST);
    await pressAdd(user, add);
    const ask = await within(add).findByRole('group', { name: 'John Smith is on the list. Is this the person you just added?' });
    await user.click(within(ask).getByRole('button', { name: 'No, add another John Smith' }));
    await within(add).findByText('John Smith is added.');
    expect(writes()).toEqual(['POST /persons/', 'POST /persons/', 'POST /persons/:id/rates/', 'POST /crews/:id/members/']);
    const all = named('John Smith');
    expect(all).toHaveLength(3);
    const newest = all[2];
    expect(ratesOf(newest.id)).toEqual([['25.00', '2025-12-27']]);
    expect(openPlaceOf(newest.id)?.crew).toBe('Grading');
    expect(ratesOf(john.id)).toEqual([['60.00', '2026-01-01']]);
  });

  it('without case, like the server: "JOHN SMITH" lost, the father "John Smith" is on the list: the box asks with both', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, 'JOHN SMITH', '25', 'Grading');
    w.answerNext('POST', (u) => u.endsWith('/persons/'), LOST);
    await pressAdd(user, add);
    const ask = await within(add).findByRole('group', { name: 'JOHN SMITH is on the list. Is this the person you just added?' });
    await waitFor(() => expect(within(ask).getAllByRole('listitem').map((li) => li.querySelector('span')?.textContent)).toEqual(['John Smith', 'JOHN SMITH']));
    expect(writes()).toEqual(['POST /persons/']);
  });

  it('C4b: the father added in this box a moment before (the list not read again yet), the son\'s answer lost: the box asks', async () => {
    const user = userEvent.setup();
    org.persons = org.persons.filter((p) => p.id !== john.id);
    org.members = org.members.filter((m) => m.person_id !== john.id);
    renderSetup();
    await ready(3);
    let add = await addPerson(user, 'John Smith', '60', '');
    const release = w.holdNext('GET', (u) => u.startsWith('/api/accounting/construction/persons/?'));
    await pressAdd(user, add);
    await within(add).findByText('John Smith is added.');
    add = await addPerson(user, 'John Smith', '25', 'Grading');
    w.answerNext('POST', (u) => u.endsWith('/persons/'), LOST);
    await pressAdd(user, add);
    const ask = await within(add).findByRole('group', { name: 'John Smith is on the list. Is this the person you just added?' });
    await waitFor(() => expect(within(ask).getAllByRole('listitem')).toHaveLength(2));
    await act(async () => release());
    const father = named('John Smith')[0];
    expect(ratesOf(father.id)).toEqual([['60.00', '2025-12-27']]);
    expect(openPlaceOf(father.id)).toBeNull();
  });

  it('C4c: the people list failed at the first load; the son\'s answer lost: the box reads the people now and asks', async () => {
    const user = userEvent.setup();
    w.answerNext('GET', (u) => u.startsWith('/api/accounting/construction/persons/'), { status: 500, data: '' });
    renderSetup();
    await screen.findByRole('heading', { level: 2, name: 'Construction' });
    await screen.findByText('People: could not load the list');
    const add = await addPerson(user, 'John Smith', '25', 'Grading');
    w.answerNext('POST', (u) => u.endsWith('/persons/'), LOST);
    await pressAdd(user, add);
    const ask = await within(add).findByRole('group', { name: 'John Smith is on the list. Is this the person you just added?' });
    await waitFor(() => expect(within(ask).getAllByRole('listitem')).toHaveLength(2));
    expect(writes()).toEqual(['POST /persons/']);
    expect(ratesOf(john.id)).toEqual([['60.00', '2026-01-01']]);
  });

  it('the read after a lost answer fails: "Could not check what was saved." with Try again; nothing is sent meanwhile; Try again asks', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, 'Dave Miller', '68', 'Grading');
    w.answerNext('POST', (u) => u.endsWith('/persons/'), LOST);
    const peopleRead = (u: string) => u.endsWith('/persons/');
    w.answerNext('GET', peopleRead, DROPPED);
    await pressAdd(user, add);
    expect(await within(add).findByText('Could not check what was saved.')).toBeInTheDocument();
    // A press meanwhile only checks again (a read); it fails again here.
    w.answerNext('GET', peopleRead, DROPPED);
    const reads = w.sent().filter((x) => x.startsWith('GET /persons/?')).length;
    await pressAdd(user, add);
    await waitFor(() => expect(w.sent().filter((x) => x.startsWith('GET /persons/?')).length).toBe(reads + 1));
    await settle();
    expect(within(add).getByText('Could not check what was saved.')).toBeInTheDocument();
    expect(writes()).toEqual(['POST /persons/']);
    await user.click(within(add).getByRole('button', { name: /^Try again/ }));
    const ask = await within(add).findByRole('group', { name: 'Dave Miller is on the list. Is this the person you just added?' });
    expect(within(add).queryByText('Could not check what was saved.')).toBeNull();
    await user.click(await within(ask).findByRole('button', { name: 'Yes, this one Dave Miller No crew added just now' }));
    await within(add).findByText('Dave Miller is added.');
    expect(writes()).toEqual(['POST /persons/', 'POST /persons/:id/rates/', 'POST /crews/:id/members/']);
  });

  it('C5: the name changed after the answer was lost ("David Miller"): the box still asks about the name as sent; Yes changes nothing of him but the cost and the place', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, 'Dave Miller', '68', 'Grading');
    w.answerNext('POST', (u) => u.endsWith('/persons/'), LOST);
    await pressAdd(user, add);
    const ask = await within(add).findByRole('group', { name: 'Dave Miller is on the list. Is this the person you just added?' });
    const nameField = within(add).getByLabelText('Name');
    await user.clear(nameField);
    await user.type(nameField, 'David Miller');
    expect(within(add).getByRole('group', { name: 'Dave Miller is on the list. Is this the person you just added?' })).toBe(ask);
    await user.click(await within(ask).findByRole('button', { name: 'Yes, this one Dave Miller No crew added just now' }));
    await waitFor(() => expect(writes()).toEqual(['POST /persons/', 'POST /persons/:id/rates/', 'POST /crews/:id/members/']));
    expect(named('Dave Miller')).toHaveLength(1);
    expect(named('David Miller')).toHaveLength(0);
  });

  it('C5: "  Dave   Miller " lost: the server\'s cleaning finds him and the box asks about "Dave Miller"', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, '  Dave   Miller ', '68', 'Grading');
    w.answerNext('POST', (u) => u.endsWith('/persons/'), LOST);
    await pressAdd(user, add);
    const ask = await within(add).findByRole('group', { name: 'Dave Miller is on the list. Is this the person you just added?' });
    await user.click(await within(ask).findByRole('button', { name: 'Yes, this one Dave Miller No crew added just now' }));
    await waitFor(() => expect(writes()).toEqual(['POST /persons/', 'POST /persons/:id/rates/', 'POST /crews/:id/members/']));
    expect(org.persons.filter((p) => p.full_name === 'Dave Miller')).toHaveLength(1);
  });

  it('C5: a place not saved (no answer): "Dave Miller is in no crew."; Grading stays chosen and the next press sends the place', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, 'Dave Miller', '68', 'Grading');
    w.answerNext('POST', (u) => u.endsWith('/members/'), DROPPED);
    await pressAdd(user, add);
    await waitFor(() => expect(lineOf(add)).toBe('Dave Miller and the cost are saved. Dave Miller is in no crew.'));
    expect(within(add).getByLabelText('Crew')).toHaveDisplayValue('Grading');
    await pressAdd(user, add);
    await within(add).findByText('Dave Miller is added.');
    expect(writes()).toEqual(['POST /persons/', 'POST /persons/:id/rates/', 'POST /crews/:id/members/', 'POST /crews/:id/members/']);
    expect(openPlaceOf(named('Dave Miller')[0].id)?.crew).toBe('Grading');
  });

  it('a changed role not answered: the page reads his place and says where he is ("Sam Lee is in Paving."); the box shows his role there', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const box = await openEdit(user, 'Sam Lee');
    await user.selectOptions(within(box).getByLabelText('Role in the crew'), 'labourer');
    w.answerNext('PATCH', (u) => u.includes('/members/'), DROPPED);
    await save(user, box);
    await waitFor(() => expect(lineOf(box)).toBe('Sam Lee is in Paving.'));
    expect(within(box).getByLabelText('Crew')).toHaveDisplayValue('Paving');
    expect(within(box).getByLabelText('Role in the crew')).toHaveDisplayValue('Operator');
  });

  it('the equipment answered 504 but saved: read, found, "Excavator 5 t is saved."; with no cost typed the same press ends', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = form('Add equipment');
    await user.type(within(add).getByLabelText('Name'), 'Excavator 5 t');
    w.answerNext('POST', (u) => u.endsWith('/machines/'), LOST);
    await user.click(within(add).getByRole('button', { name: 'Add the equipment' }));
    await within(add).findByText(/^Excavator 5 t is added\./);
    expect(writes()).toEqual(['POST /machines/']);
    expect(org.machines.filter((m) => m.name === 'Excavator 5 t')).toHaveLength(1);
  });

  it('equipment not saved (no answer): "Excavator 5 t is not saved."; the next press sends it', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = form('Add equipment');
    await user.type(within(add).getByLabelText('Name'), 'Excavator 5 t');
    await user.type(within(add).getByLabelText('Cost per hour'), '120');
    w.answerNext('POST', (u) => u.endsWith('/machines/'), DROPPED);
    await user.click(within(add).getByRole('button', { name: 'Add the equipment' }));
    await waitFor(() => expect(lineOf(add)).toBe('Excavator 5 t is not saved. The cost is not saved yet.'));
    await user.click(within(add).getByRole('button', { name: 'Add the equipment' }));
    await within(add).findByText('Excavator 5 t is added.');
    expect(writes()).toEqual(['POST /machines/', 'POST /machines/', 'POST /machines/:id/rates/']);
  });
});

// ── AM-491 B 3 (F-3): a move ────────────────────────────────────────────────
describe('a move refuses what the screen knows, and puts him back (F-3, C3)', () => {
  it('C3: a foreman without an e-mail: refused at Role before anything is sent, in the server\'s words', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const box = await openEdit(user, 'Sam Lee');
    await user.selectOptions(within(box).getByLabelText('Crew'), 'Grading');
    await user.selectOptions(within(box).getByLabelText('Role in the crew'), 'foreman');
    await save(user, box);
    await waitFor(() => expect(describedText(within(box).getByLabelText('Role in the crew'))).toContain('A foreman needs a phone number and an e-mail.'));
    await settle();
    expect(writes()).toEqual([]);
    expect(openPlaceOf(sam.id)?.crew).toBe('Paving');
  });

  it('C3: Dana as foreman into Night, which has a foreman: refused at Role before anything is sent', async () => {
    const user = userEvent.setup();
    const ned = seedPerson(org, { full_name: 'Ned Hall', phone: '+16045550106', email: 'ned@example.com' });
    seedCrew(org, 'Night', [[ned, 'foreman']]);
    renderSetup();
    await ready(5);
    const box = await openEdit(user, 'Dana Ruiz');
    await user.selectOptions(within(box).getByLabelText('Crew'), 'Night');
    await save(user, box);
    await waitFor(() => expect(describedText(within(box).getByLabelText('Role in the crew'))).toContain('This crew already has a foreman.'));
    await settle();
    expect(writes()).toEqual([]);
    expect(openPlaceOf(dana.id)?.crew).toBe('Paving');
  });

  it('C3: a crew of 30 people: refused at Crew before anything is sent', async () => {
    const user = userEvent.setup();
    const thirty = Array.from({ length: 30 }, (_, i) => [seedPerson(org, { full_name: `Worker ${i + 1}` }), 'labourer'] as [StubPerson, string]);
    seedCrew(org, 'Big', thirty);
    renderSetup();
    await ready(34);
    const box = await openEdit(user, 'Sam Lee');
    await user.selectOptions(within(box).getByLabelText('Crew'), 'Big');
    await save(user, box);
    await waitFor(() => expect(describedText(within(box).getByLabelText('Crew'))).toContain('At most 30 people a crew.'));
    await settle();
    expect(writes()).toEqual([]);
  });

  it('C3: the new place refused after the old one ended: he is put back at once in Paving with his role: "At most 30 people a crew. Sam Lee stays in Paving."', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const box = await openEdit(user, 'Sam Lee');
    await user.selectOptions(within(box).getByLabelText('Crew'), 'Grading');
    w.answerNext('POST', (u) => u.includes(`/crews/${crewNamed('Grading').id}/members/`), { status: 409, data: { code: 'crew_full', detail: 'At most 30 people a crew.' } });
    await save(user, box);
    expect(await within(box).findByText('At most 30 people a crew. Sam Lee stays in Paving.')).toBeInTheDocument();
    expect(writes()).toEqual(['PATCH /crews/:id/members/:id/', 'POST /crews/:id/members/', 'POST /crews/:id/members/']);
    expect(openPlaceOf(sam.id)).toEqual({ crew: 'Paving', role: 'operator', label: 'Paver' });
    expect(within(box).getByLabelText('Crew')).toHaveDisplayValue('Paving');
    await waitFor(() => expect(rowOf(sam.id).textContent).toContain('Operator (Paver), Paving'));
  });

  it('C3: the way back refused too: "Sam Lee is in no crew now." in the box; after Cancel a yellow tag in his row until a read shows his place', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const box = await openEdit(user, 'Sam Lee');
    await user.selectOptions(within(box).getByLabelText('Crew'), 'Grading');
    w.answerNext('POST', (u) => u.includes(`/crews/${crewNamed('Grading').id}/members/`), { status: 409, data: { code: 'crew_full', detail: 'At most 30 people a crew.' } });
    w.answerNext('POST', (u) => u.includes(`/crews/${crewNamed('Paving').id}/members/`), { status: 409, data: { code: 'crew_full', detail: 'At most 30 people a crew.' } });
    await save(user, box);
    await waitFor(() => expect(lineOf(box)).toBe('Sam Lee is in no crew now.'));
    expect(openPlaceOf(sam.id)).toBeNull();
    await user.click(within(box).getByRole('button', { name: 'Cancel' }));
    const tag = await within(rowOf(sam.id)).findByText('In no crew now');
    expect(tag.className).toContain('bg-amber-100');
  });
});

// ── AM-491 B 4 to 7 ─────────────────────────────────────────────────────────
describe('the progress card, the added line, the date words, the field order (F-7, F-8, F-10, point 7)', () => {
  it('F-7: the links of the progress card are buttons: no href="#…" in the tab; a press scrolls to the part and focuses its heading; the address and the typed text stay', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const before = screen.getByTestId('location').textContent;
    expect(document.querySelectorAll('a[href^="#"]')).toHaveLength(0);
    const add = form('Add a person');
    await user.type(within(add).getByLabelText('Name'), 'Typed Name');
    await user.click(screen.getByRole('button', { name: 'Equipment: 2 added' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Equipment' })).toHaveFocus();
    await user.click(screen.getByRole('button', { name: 'Overtime' }));
    expect(screen.getByRole('heading', { level: 2, name: 'Overtime' })).toHaveFocus();
    expect(screen.getByTestId('location').textContent).toBe(before);
    expect(within(form('Add a person')).getByLabelText('Name')).toHaveValue('Typed Name');
  });

  it('F-8: "Tom Okafor is added. No cost yet." with "Add the cost", which opens his box at Cost per hour', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, 'Tom Okafor', '', '');
    await pressAdd(user, add);
    const words = await within(add).findByText('Tom Okafor is added. No cost yet.');
    await user.click(within(words).getByRole('button', { name: 'Add the cost' }));
    const box = form('Edit Tom Okafor');
    await waitFor(() => expect(within(box).getByLabelText('Cost per hour')).toHaveFocus());
  });

  it('a person added with a cost says only "is added."', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, 'Tom Okafor', '40', '');
    await pressAdd(user, add);
    await within(add).findByText('Tom Okafor is added.');
    expect(within(add).queryByRole('button', { name: 'Add the cost' })).toBeNull();
  });

  for (const [day, words] of [['2026-12-28', 'Dec 28, 2026'], ['2025-06-01', 'Jun 1, 2025']] as const) {
    it(`C7 / F-10: Kim, 44 from "Another date" ${day}: "Kim Wong is saved. $44.00 counts from ${words}."; the row keeps the cost of today`, async () => {
      const user = userEvent.setup();
      renderSetup();
      await ready();
      const box = await openEdit(user, 'Kim Wong');
      await setCost(user, box, '44');
      await user.click(within(box).getByLabelText('Another date'));
      const date = within(box).getByLabelText('Date');
      await user.clear(date);
      await user.type(date, day);
      await save(user, box);
      expect(await screen.findByText(`Kim Wong is saved. $44.00 counts from ${words}.`)).toBeInTheDocument();
      await settle();
      expect(within(rowOf(kim.id)).getByText('$38.00 an hour')).toBeInTheDocument();
    });
  }

  it('C7m / F-10: CAT 320, 99 from another date: "$99.00 counts from Dec 28, 2026."; the row keeps $95.00', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const box = await openEdit(user, 'CAT 320 excavator');
    await setCost(user, box, '99');
    await user.click(within(box).getByLabelText('Another date'));
    const date = within(box).getByLabelText('Date');
    await user.clear(date);
    await user.type(date, '2026-12-28');
    await save(user, box);
    expect(await screen.findByText('CAT 320 excavator is saved. $99.00 counts from Dec 28, 2026.')).toBeInTheDocument();
    await settle();
    expect(machineRow('CAT 320 excavator').textContent).toContain('$95.00 an hour');
  });

  it('point 7: "Name of the new crew" stands directly under "Crew"', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = form('Add a person');
    await user.selectOptions(within(add).getByLabelText('Crew'), 'New crew…');
    const labels = Array.from(add.querySelectorAll('label')).map((l) => l.textContent?.trim());
    expect(labels.slice(0, 5)).toEqual(['Name', 'Cost per hour', 'Crew', 'Name of the new crew', 'Role in the crew']);
  });
});

describe('the tab is marked while its read runs or has failed (F-11)', () => {
  const tabBar = () => screen.getByRole('navigation');
  const marked = () => within(tabBar()).getAllByRole('button').filter((b) => b.className.includes('border-[var(--color-primary)]')).map((b) => b.textContent);

  it('while the settings are read: "Construction" stands in the bar after "Projects", marked', async () => {
    const release = w.holdNext('GET', (u) => u.endsWith('/settings/'));
    renderSetup();
    await waitFor(() => expect(w.sent()).toEqual(['GET /settings/']));
    expect(within(tabBar()).getAllByRole('button').map((b) => b.textContent)).toEqual(['Business profile', 'Tax profile', 'Bank & integrations', 'Chart of accounts', 'Projects', 'Construction', 'Subscription', 'Security', 'Team & access']);
    expect(marked()).toEqual(['Construction']);
    await act(async () => release());
    await screen.findByRole('heading', { level: 2, name: 'Construction' });
    expect(marked()).toEqual(['Construction']);
  });

  it('after the read failed: "Construction" marked, with the words and Try again', async () => {
    w.answerNext('GET', (u) => u.endsWith('/settings/'), DROPPED);
    renderSetup();
    expect(await screen.findByText('Could not load the construction settings.')).toBeInTheDocument();
    expect(marked()).toEqual(['Construction']);
  });

  it('a read that failed while another tab is open: no Construction in the bar', async () => {
    w.answerNext('GET', (u) => u.endsWith('/settings/'), DROPPED);
    renderSetup({ path: '/settings' });
    await waitFor(() => expect(w.sent()).toEqual(['GET /settings/']));
    await settle();
    expect(within(tabBar()).queryByRole('button', { name: 'Construction' })).toBeNull();
    expect(marked()).toEqual(['Business profile']);
  });
});

describe('the server\'s words for a cost too large (F-13, DRF order)', () => {
  for (const [typed, words] of [
    ['10000', 'Ensure that there are no more than 4 digits before the decimal point.'],
    ['1234567', 'Ensure that there are no more than 6 digits in total.'],
    ['12345.678', 'Ensure that there are no more than 6 digits in total.'],
    ['1.234', 'Ensure that there are no more than 2 decimal places.'],
  ] as const) {
    it(`${typed}: "${words}" at Cost per hour`, async () => {
      const user = userEvent.setup();
      renderSetup();
      await ready();
      const add = await addPerson(user, 'Tom Okafor', typed, '');
      await pressAdd(user, add);
      await waitFor(() => expect(describedText(within(add).getByLabelText('Cost per hour'))).toContain(words));
    });
  }
});

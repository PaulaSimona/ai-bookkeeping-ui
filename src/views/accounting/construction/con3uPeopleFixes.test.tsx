// CON-3U commit 1 — CON-1c's recheck L-1 to L-3 (AM-495 H), each with its
// test, and "no 'Yes, this one' while that row's cost is not known".
//   L-1: a lost answer on the way back is read, never taken as a refusal.
//   L-2: the person the box just made is marked "added just now".
//   L-3: the added line says the name of the person chosen.
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { LOST, renderSetup, wireApi, type ApiMock, type Wired } from '@/test/constructionHarness';
import { emptyOrg, seedCrew, seedPerson, seedPersonRate, type StubOrg, type StubPerson } from '@/test/constructionStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: Wired;
let org: StubOrg;
let sam: StubPerson;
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
  const dana = seedPerson(org, { full_name: 'Dana Ruiz', phone: '+16045550101', email: 'dana@example.com' });
  seedPersonRate(org, dana.id, '52.10');
  sam = seedPerson(org, { full_name: 'Sam Lee', phone: '+16045550102' });
  seedPersonRate(org, sam.id, '41.20', '2026-06-01');
  john = seedPerson(org, { full_name: 'John Smith', phone: '+16045550105' });
  seedPersonRate(org, john.id, '60.00');
  seedCrew(org, 'Paving', [[dana, 'foreman'], [sam, 'operator', 'Paver'], [john, 'labourer']]);
  seedCrew(org, 'Grading');
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const ready = async (people = 3) => {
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
const crewNamed = (name: string) => org.crews.find((c) => c.name === name)!;
const openPlaceOf = (personId: string) => {
  const m = org.members.find((x) => x.person_id === personId && x.active_to === null);
  return m ? org.crews.find((c) => c.id === m.crew)!.name : null;
};
const writes = () =>
  w
    .sent()
    .filter((s) => !s.startsWith('GET'))
    .map((s) => s.replace(/\/(persons|crews|members|machines)\/[^/]+(?=\/)/g, '/$1/:id'));
const lineOf = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('[role="status"]'))
    .map((x) => x.textContent)
    .find((t) => t && / saved| crew\.|is in |Could not check whether/.test(t)) ?? null;
const addPerson = async (user: User, name: string, cost: string, crew: string) => {
  const add = form('Add a person');
  await user.type(within(add).getByLabelText('Name'), name);
  if (cost) await user.type(within(add).getByLabelText('Cost per hour'), cost);
  if (crew) await user.selectOptions(within(add).getByLabelText('Crew'), crew);
  return add;
};
const pressAdd = (user: User, add: HTMLElement) => user.click(within(add).getByRole('button', { name: 'Add the person' }));
const openEdit = async (user: User, name: string) => {
  await user.click(screen.getByRole('button', { name: `Edit ${name}` }));
  return form(`Edit ${name}`);
};
const save = (user: User, box: HTMLElement) => user.click(within(box).getByRole('button', { name: 'Save' }));
const CREW_FULL = { status: 409, data: { code: 'crew_full', detail: 'At most 30 people a crew.' } };

describe('L-1: the way back, its answer lost: his place is read, never guessed', () => {
  it('the server put Sam back in Paving: "Sam Lee stays in Paving.", Crew shows Paving, nothing says "no crew"; an ordinary Save then ends nothing', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const box = await openEdit(user, 'Sam Lee');
    await user.selectOptions(within(box).getByLabelText('Crew'), 'Grading');
    w.answerNext('POST', (u) => u.includes(`/crews/${crewNamed('Grading').id}/members/`), CREW_FULL);
    w.answerNext('POST', (u) => u.includes(`/crews/${crewNamed('Paving').id}/members/`), LOST);
    await save(user, box);
    expect(await within(box).findByText('At most 30 people a crew. Sam Lee stays in Paving.')).toBeInTheDocument();
    // The place was read after the lost answer: GET /crews/ came after the way back.
    const sent = w.sent();
    const back = sent.lastIndexOf(sent.filter((s) => s.startsWith(`POST /crews/${crewNamed('Paving').id}/members/`)).pop()!);
    expect(sent.slice(back + 1).some((s) => s.startsWith('GET /crews/'))).toBe(true);
    expect(openPlaceOf(sam.id)).toBe('Paving');
    expect(within(box).getByLabelText('Crew')).toHaveDisplayValue('Paving');
    expect(box.textContent).not.toContain('in no crew now');
    await settle();
    const before = writes().length;
    await save(user, box);
    await settle();
    // Nothing is sent that would end his real place.
    expect(writes().slice(before).filter((s) => s.startsWith('PATCH /crews/:id/members/:id/'))).toEqual([]);
    expect(openPlaceOf(sam.id)).toBe('Paving');
  });

  it('the read after the lost way back fails: "Could not check whether Sam Lee is back in Paving."; Crew is not set to No crew', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const box = await openEdit(user, 'Sam Lee');
    await user.selectOptions(within(box).getByLabelText('Crew'), 'Grading');
    w.answerNext('POST', (u) => u.includes(`/crews/${crewNamed('Grading').id}/members/`), CREW_FULL);
    w.answerNext('POST', (u) => u.includes(`/crews/${crewNamed('Paving').id}/members/`), LOST);
    w.answerNext('GET', (u) => u.endsWith('/crews/'), { status: 503, data: { detail: 'Service unavailable.' } });
    await save(user, box);
    await waitFor(() => expect(lineOf(box)).toBe('Could not check whether Sam Lee is back in Paving.'));
    expect(within(box).getByLabelText('Crew')).not.toHaveDisplayValue('No crew');
    expect(box.textContent).not.toContain('Sam Lee is in no crew now.');
  });
});

describe('L-2: the person the box just made is marked "added just now"', () => {
  it('the father is listed, the son\'s answer lost: only the son\'s row says "added just now", also in the name of its button', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, 'John Smith', '25', 'Grading');
    w.answerNext('POST', (u) => u.endsWith('/persons/'), LOST);
    await pressAdd(user, add);
    const ask = await within(add).findByRole('group', { name: 'John Smith is on the list. Is this the person you just added?' });
    await waitFor(() => expect(within(ask).getAllByRole('button', { name: /^Yes, this one/ })).toHaveLength(2));
    const rows = within(ask).getAllByRole('listitem');
    expect(rows.filter((r) => r.textContent?.includes('added just now'))).toHaveLength(1);
    expect(rows[0].textContent).not.toContain('added just now');
    expect(within(ask).getByRole('button', { name: 'Yes, this one John Smith No crew added just now' })).toBeInTheDocument();
    expect(within(ask).getByRole('button', { name: 'Yes, this one John Smith Labourer, Paving' })).toBeInTheDocument();
  });

  it('the people list did not load: nobody is marked (the page cannot know who is new)', async () => {
    w.answerNext('GET', (u) => u.endsWith('/persons/'), { status: 503, data: {} });
    const user = userEvent.setup();
    renderSetup();
    await screen.findByRole('heading', { level: 2, name: 'Construction' });
    await screen.findByText('Could not load this list.');
    const add = await addPerson(user, 'John Smith', '25', 'Grading');
    w.answerNext('POST', (u) => u.endsWith('/persons/'), LOST);
    await pressAdd(user, add);
    const ask = await within(add).findByRole('group', { name: 'John Smith is on the list. Is this the person you just added?' });
    await waitFor(() => expect(within(ask).getAllByRole('listitem')).toHaveLength(2));
    expect(ask.textContent).not.toContain('added just now');
  });
});

describe('L-3: the added line names the person chosen', () => {
  it('"Dave Miller" lost, then "David Miller" typed, "Yes, this one": the line says "Dave Miller is added."', async () => {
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
    await user.click(await within(ask).findByRole('button', { name: /^Yes, this one Dave Miller/ }));
    expect(await within(add).findByText('Dave Miller is added.')).toBeInTheDocument();
    expect(add.textContent).not.toContain('David Miller is added.');
  });
});

describe('no "Yes, this one" while that row\'s cost is not known', () => {
  it('while the father\'s cost is read, his row has no "Yes"; when it comes, it has; a failed read offers Try again, never Yes', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, 'John Smith', '25', 'Grading');
    w.answerNext('POST', (u) => u.endsWith('/persons/'), LOST);
    const release = w.holdNext('GET', (u) => u.includes(`/persons/${john.id}/rates/`));
    await pressAdd(user, add);
    const ask = await within(add).findByRole('group', { name: 'John Smith is on the list. Is this the person you just added?' });
    await waitFor(() => expect(within(ask).getAllByRole('listitem')).toHaveLength(2));
    const father = () => within(ask).getAllByRole('listitem').find((r) => r.textContent?.includes('Labourer, Paving'))!;
    await settle();
    expect(within(father()).queryByRole('button', { name: /^Yes, this one/ })).toBeNull();
    release();
    expect(await within(father()).findByRole('button', { name: /^Yes, this one/ })).toBeInTheDocument();
  });

  it('the son\'s cost read fails: "Could not load the cost." with Try again, and no "Yes" in his row', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = await addPerson(user, 'John Smith', '25', 'Grading');
    w.answerNext('POST', (u) => u.endsWith('/persons/'), LOST);
    w.answerNext('GET', (u) => /\/persons\/[^/]+\/rates\//.test(u) && !u.includes(john.id), { status: 503, data: { detail: 'Service unavailable.' } });
    await pressAdd(user, add);
    const ask = await within(add).findByRole('group', { name: 'John Smith is on the list. Is this the person you just added?' });
    const son = await waitFor(() => {
      const row = within(ask).getAllByRole('listitem').find((r) => r.textContent?.includes('Could not load the cost.'));
      expect(row).toBeTruthy();
      return row!;
    });
    expect(within(son).queryByRole('button', { name: /^Yes, this one/ })).toBeNull();
    expect(within(son).getByRole('button', { name: /^Try again/ })).toBeInTheDocument();
  });
});

describe('"Remove this person\'s details": one more sentence (CON-3U commit 4, AM-471)', () => {
  it('says that uploaded Excel files and estimates given to a client keep what was typed in them', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Sam Lee' }));
    await user.click(within(form('Edit Sam Lee')).getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: "Remove this person's details" }));
    const dialog = screen.getByRole('dialog', { name: 'Remove the details of Sam Lee?' });
    const said = within(dialog).getAllByText(/./, { selector: 'p' }).map((p) => p.textContent);
    expect(said).toEqual([
      'Their name, phone number and e-mail address are removed. This cannot be undone.',
      'Their past hourly costs stay in your records, without their name.',
      'Excel files you uploaded and estimates you gave to a client keep what was typed in them.',
    ]);
  });
});

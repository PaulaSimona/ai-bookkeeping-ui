// CON-1 screens — the page at work. Every refusal of setup_service.py stands
// at its place (its field, or its row's banner); a crew with a person who has
// no rate shows who, never a partial sum; 120 people over pages; two presses
// make one call; a business switch drops everything of the first, answers in
// flight included; a person's details removed; the overtime example; the
// Construction card's own refusals.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { renderSetup, wireApi, type ApiMock, type Wired } from '@/test/constructionHarness';
import { emptyOrg, seedCrew, seedMachine, seedPerson, seedPersonRate, type StubOrg, type StubPerson } from '@/test/constructionStub';
import { NEW_NUMBER_NOTE } from './PeopleSection';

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

beforeEach(() => {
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
  org.workTypes.push({ id: 'wt-1', name: 'Asphalt', code: 'AS', active: true });
  org.areas.push({ id: 'area-1', code: 'GVA', name: 'Greater Vancouver', active: true });
});
afterEach(() => vi.restoreAllMocks());

// CON-1c: the counts line became "What is done and what is missing"; ready
// means the people are listed and every cost is settled.
const ready = async (people = 4) => {
  await screen.findByRole('heading', { level: 2, name: 'Construction' });
  await screen.findByText(`People: ${people} added`);
  await waitFor(() => expect(screen.queryByText(/^(People|Costs|Crews|Equipment): checking…$/)).toBeNull());
};
const form = (name: string) => screen.getByRole('form', { name });
const crewCard = (name: string) => screen.getByRole('listitem', { name });
// The words a control points at (its error and its hint).
const describedText = (el: HTMLElement) =>
  (el.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' | ');
const alertsWith = (text: string, within_: HTMLElement | Document = document) =>
  Array.from(within_.querySelectorAll('[role="alert"]')).filter((a) => a.textContent === text);
const isPerson = (url: string) => /\/persons\/[^/]+\/$/.test(url);
const writes = () => w.sent().filter((s) => !s.startsWith('GET'));

describe('every refusal of setup_service.py at its place', () => {
  it('foreman_needs_contact stands under Role in the crew of the box that sent it, in the server’s words', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    // CON-1c: a person goes into a crew in their own box (AM-487 B 1).
    await user.click(screen.getByRole('button', { name: 'Edit Lee Park' }));
    const box = form('Edit Lee Park');
    await user.selectOptions(within(box).getByLabelText('Crew'), 'Grading');
    await user.selectOptions(within(box).getByLabelText('Role in the crew'), 'foreman');
    await user.click(within(box).getByRole('button', { name: 'Save' }));
    const role = within(box).getByLabelText('Role in the crew');
    await waitFor(() => expect(describedText(role)).toContain('A foreman needs a phone number and an e-mail.'));
    expect(role).toHaveAttribute('aria-invalid', 'true');
    expect(alertsWith('A foreman needs a phone number and an e-mail.')).toHaveLength(0);
    expect(within(form('Add a person')).queryByText('A foreman needs a phone number and an e-mail.')).toBeNull();
  });

  it('crew_has_foreman stands in a banner of the box that sent it only', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Kim Wong' }));
    const box = form('Edit Kim Wong');
    await user.selectOptions(within(box).getByLabelText('Crew'), 'Paving');
    await user.selectOptions(within(box).getByLabelText('Role in the crew'), 'foreman');
    await user.click(within(box).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(alertsWith('This crew already has a foreman.', box)).toHaveLength(1));
    expect(alertsWith('This crew already has a foreman.')).toHaveLength(1);
  });

  it('crew_name_taken stands under the name of the new crew', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = form('Add a person');
    await user.type(within(add).getByLabelText('Name'), 'Ari Cole');
    await user.selectOptions(within(add).getByLabelText('Crew'), 'New crew…');
    await user.type(within(add).getByLabelText('Name of the new crew'), 'paving');
    await user.click(within(add).getByRole('button', { name: 'Add the person' }));
    await waitFor(() => expect(describedText(within(add).getByLabelText('Name of the new crew'))).toContain('A crew with this name exists.'));
    expect(alertsWith('A crew with this name exists.')).toHaveLength(0);
    // The crew is the first step: nothing else is sent.
    expect(writes()).toEqual(['POST /crews/']);
  });

  it('crew_has_members stands in the banner of the crew that was to be archived', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await openCrew('Paving');
    await user.click(screen.getByRole('button', { name: 'Archive Paving' }));
    await waitFor(() => expect(alertsWith('End the memberships of this crew first.', crewCard('Paving'))).toHaveLength(1));
    expect(alertsWith('End the memberships of this crew first.')).toHaveLength(1);
  });

  it('ends_before_start stands under "Last day in this crew" of that place', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    // AM-475 (1): "Take out of the crew". The field's min (the day before
    // the start) keeps the browser from sending an earlier day, so the
    // server's refusal (a place changed in another window) is forced here.
    w.answerNext('PATCH', (url) => url.includes('/members/'), {
      status: 400,
      data: { active_to: ['The end may not be before the start.'] },
    });
    await openCrew('Paving');
    await user.click(screen.getByRole('button', { name: 'Take out of the crew Sam Lee' }));
    const end = form('Take out of the crew Sam Lee');
    const day = within(end).getByLabelText('Last day in this crew');
    expect(day).toHaveAttribute('min', '2026-03-01');
    await user.clear(day);
    await user.type(day, '2026-03-01');
    await user.click(within(end).getByRole('button', { name: 'Take out of the crew' }));
    await waitFor(() => expect(describedText(day)).toContain('The end may not be before the start.'));
    expect(alertsWith('The end may not be before the start.')).toHaveLength(0);
  });

  it('foreman_of_active_crew stands in the removal dialog, and nothing is removed', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Dana Ruiz' }));
    await user.click(within(form('Edit Dana Ruiz')).getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: "Remove this person's details" }));
    const dialog = screen.getByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Remove the details' }));
    await waitFor(() => expect(alertsWith("End this person's place as foreman first.", dialog)).toHaveLength(1));
    expect(org.persons.find((p) => p.id === dana.id)!.full_name).toBe('Dana Ruiz');
    expect(screen.getAllByText('Dana Ruiz').length).toBeGreaterThan(0);
  });

  it('machine_name_taken and name_is_alias stand under Name of the add form', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    // CON-1c (AM-487 B 4): the word is "equipment"; the server's own
    // sentences follow with CON-4 (AM-487 C).
    const add = form('Add equipment');
    const name = within(add).getByLabelText('Name');
    await user.type(name, 'cat 320 excavator');
    await user.click(within(add).getByRole('button', { name: 'Add the equipment' }));
    await waitFor(() => expect(describedText(name)).toContain('A machine with this name exists.'));
    await user.clear(name);
    await user.type(name, '320');
    await user.click(within(add).getByRole('button', { name: 'Add the equipment' }));
    await waitFor(() => expect(describedText(name)).toContain('This name is another name of a machine.'));
    expect(describedText(name)).not.toContain('A machine with this name exists.');
    expect(alertsWith('This name is another name of a machine.')).toHaveLength(0);
  });

  it('alias_is_name and alias_taken stand in the row of that machine', async () => {
    const user = userEvent.setup();
    seedMachine(org, 'Roller', 'rented', '0.00');
    renderSetup();
    await ready();
    await screen.findByText('Equipment: 2 added');
    await user.click(screen.getByRole('button', { name: 'Edit Roller' }));
    await user.click(within(form('Edit Roller')).getByRole('button', { name: 'More' }));
    const row = form('Edit Roller').closest('li')!;
    const add = form('Add another name for Roller');
    await user.type(within(add).getByLabelText('Another name'), 'CAT 320 excavator');
    await user.click(within(add).getByRole('button', { name: 'Add the name' }));
    await waitFor(() => expect(describedText(within(add).getByLabelText('Another name'))).toContain('This is the name of a machine.'));
    expect(within(row).getByText('This is the name of a machine.')).toBeInTheDocument();
    await user.clear(within(add).getByLabelText('Another name'));
    await user.type(within(add).getByLabelText('Another name'), '320');
    await user.click(within(add).getByRole('button', { name: 'Add the name' }));
    await waitFor(() => expect(describedText(within(add).getByLabelText('Another name'))).toContain('This other name is already used.'));
    expect(within(form('Add equipment')).queryByText('This other name is already used.')).toBeNull();
  });

  it('work_type_name_taken and area_code_taken stand in their own forms', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const wt = form('Add a work type');
    await user.type(within(wt).getByLabelText('New work type'), 'asphalt');
    await user.click(within(wt).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(describedText(within(wt).getByLabelText('New work type'))).toContain('A work type with this name exists.'));
    const area = form('Add an area');
    await user.type(within(area).getByLabelText('Letters'), 'gva');
    await user.type(within(area).getByLabelText('Area name'), 'Again');
    await user.click(within(area).getByRole('button', { name: 'Add' }));
    await waitFor(() => expect(describedText(within(area).getByLabelText('Letters'))).toContain('An area with this code exists.'));
    expect(within(wt).queryByText('An area with this code exists.')).toBeNull();
  });

  it('a cost the server refuses stands under the cost of that person', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Sam Lee' }));
    const rate = form('Edit Sam Lee');
    const field = within(rate).getByLabelText('Cost per hour');
    await user.clear(field);
    await user.type(field, '12.345');
    await user.click(within(rate).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(describedText(field)).toContain('Ensure that there are no more than 2 decimal places.'));
    expect(within(rate).queryByText(/is saved/)).toBeNull();
    expect(screen.queryByText('Sam Lee is saved.')).toBeNull();
  });

  // The refusals the screens do not let an owner provoke (a choice already
  // greyed out, a race with another tab, a limit) come back from the server
  // all the same; each stands at the place of the form that sent it.
  const forced: {
    code: string;
    detail: string;
    field?: string;
    status: number;
    act: (user: ReturnType<typeof userEvent.setup>) => Promise<HTMLElement>;
    method: string;
    match: (url: string) => boolean;
    at: (root: HTMLElement) => void;
  }[] = [
    ...(
      [
        ['person_not_found', 400, 'Not found.', 'person_id'],
        ['crew_inactive', 409, 'This crew is archived.'],
        ['person_inactive', 409, 'This person is archived.'],
        ['crew_full', 409, 'At most 30 people a crew.'],
        ['person_in_crew', 409, 'This person is already in a crew.'],
        ['conflict', 409, 'This change conflicts with another one. Try again.'],
      ] as [string, number, string, string?][]
    ).map(([code, status, detail, field]) => ({
      code,
      status,
      detail,
      field,
      method: 'POST',
      match: (url: string) => url.endsWith('/members/'),
      act: async (user: ReturnType<typeof userEvent.setup>) => {
        await user.click(screen.getByRole('button', { name: 'Edit Kim Wong' }));
        const box = form('Edit Kim Wong');
        await user.selectOptions(within(box).getByLabelText('Crew'), 'Grading');
        await user.click(within(box).getByRole('button', { name: 'Save' }));
        return box;
      },
      // The box has no person field: person_not_found stands in its banner.
      at: (root: HTMLElement) => expect(alertsWith(detail, root)).toHaveLength(1),
    })),
    {
      code: 'crew_limit',
      status: 409,
      detail: 'At most 200 active crews.',
      method: 'POST',
      match: (url) => url.endsWith('/crews/'),
      act: async (user) => {
        const add = form('Add a person');
        await user.type(within(add).getByLabelText('Name'), 'Ari Cole');
        await user.selectOptions(within(add).getByLabelText('Crew'), 'New crew…');
        await user.type(within(add).getByLabelText('Name of the new crew'), 'Night');
        await user.click(within(add).getByRole('button', { name: 'Add the person' }));
        return add;
      },
      at: (root) => expect(alertsWith('At most 200 active crews.', root)).toHaveLength(1),
    },
    {
      code: 'membership_ended',
      status: 409,
      detail: 'This membership has ended.',
      method: 'PATCH',
      match: (url) => url.includes('/members/'),
      act: async (user) => {
        await openCrew('Paving');
        await user.click(screen.getByRole('button', { name: 'Take out of the crew Sam Lee' }));
        const end = form('Take out of the crew Sam Lee');
        await user.clear(within(end).getByLabelText('Last day in this crew'));
        await user.type(within(end).getByLabelText('Last day in this crew'), '2026-12-24');
        await user.click(within(end).getByRole('button', { name: 'Take out of the crew' }));
        return end;
      },
      at: (root) => expect(alertsWith('This membership has ended.', root)).toHaveLength(1),
    },
    {
      code: 'alias_limit',
      status: 409,
      detail: 'At most 20 other names a machine.',
      method: 'POST',
      match: (url) => url.endsWith('/aliases/'),
      act: async (user) => {
        await user.click(screen.getByRole('button', { name: 'Edit CAT 320 excavator' }));
        await user.click(within(form('Edit CAT 320 excavator')).getByRole('button', { name: 'More' }));
        const add = form('Add another name for CAT 320 excavator');
        await user.type(within(add).getByLabelText('Another name'), 'Excavator 2');
        await user.click(within(add).getByRole('button', { name: 'Add the name' }));
        return add.closest('li')!;
      },
      at: (root) => expect(alertsWith('At most 20 other names a machine.', root)).toHaveLength(1),
    },
    {
      code: 'area_limit',
      status: 409,
      detail: 'At most 50 areas.',
      method: 'POST',
      match: (url) => url.endsWith('/areas/'),
      act: async (user) => {
        const add = form('Add an area');
        await user.type(within(add).getByLabelText('Letters'), 'FV');
        await user.type(within(add).getByLabelText('Area name'), 'Fraser Valley');
        await user.click(within(add).getByRole('button', { name: 'Add' }));
        return add;
      },
      at: (root) => expect(alertsWith('At most 50 areas.', root)).toHaveLength(1),
    },
    {
      code: 'work_type_code_taken',
      status: 409,
      detail: 'A work type with this code exists.',
      method: 'POST',
      match: (url) => url.endsWith('/work-types/'),
      act: async (user) => {
        const add = form('Add a work type');
        await user.type(within(add).getByLabelText('New work type'), 'Grading');
        await user.click(within(add).getByRole('button', { name: 'Add' }));
        return add;
      },
      at: (root) => {
        expect(describedText(within(root).getByLabelText('Code (if you use one)'))).toContain('A work type with this code exists.');
        expect(alertsWith('A work type with this code exists.')).toHaveLength(0);
      },
    },
    {
      code: 'consent_needs_phone',
      status: 400,
      detail: 'A person who agreed to get work texts needs a phone number.',
      field: 'text_consent',
      method: 'PATCH',
      match: isPerson,
      act: async (user) => {
        await user.click(screen.getByRole('button', { name: 'Edit Kim Wong' }));
        const details = form('Edit Kim Wong');
        await user.click(within(details).getByLabelText('This person agreed to get work texts on this phone'));
        await user.click(within(details).getByRole('button', { name: 'Save' }));
        return details;
      },
      at: (root) => {
        expect(within(root).getByText('A person who agreed to get work texts needs a phone number.')).toBeInTheDocument();
        expect(alertsWith('A person who agreed to get work texts needs a phone number.')).toHaveLength(0);
      },
    },
    {
      code: 'foreman_needs_contact',
      status: 400,
      detail: 'A foreman needs a phone number and an e-mail.',
      method: 'PATCH',
      match: isPerson,
      act: async (user) => {
        await user.click(screen.getByRole('button', { name: 'Edit Dana Ruiz' }));
        const details = form('Edit Dana Ruiz');
        await user.clear(within(details).getByLabelText('E-mail'));
        await user.click(within(details).getByRole('button', { name: 'Save' }));
        return details;
      },
      at: (root) => expect(alertsWith('A foreman needs a phone number and an e-mail.', root)).toHaveLength(1),
    },
  ];

  it.each(forced.map((f) => [f.code, f] as const))('%s stands at the form that sent it', async (_code, f) => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const body = f.field ? { [f.field]: [f.detail] } : { code: f.code, detail: f.detail };
    w.answerNext(f.method, f.match, { status: f.status, data: body });
    const root = await f.act(user);
    await waitFor(() => f.at(root));
    // Shown once, nowhere else.
    expect(screen.getAllByText(f.detail)).toHaveLength(1);
  });

  it('a refusal without a field (non_field_errors) stands in one banner', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    w.answerNext('POST', (url) => url.endsWith('/crews/'), { status: 400, data: { non_field_errors: ['Something is not right.'] } });
    const add = form('Add a person');
    await user.type(within(add).getByLabelText('Name'), 'Ari Cole');
    await user.selectOptions(within(add).getByLabelText('Crew'), 'New crew…');
    await user.type(within(add).getByLabelText('Name of the new crew'), 'Night');
    await user.click(within(add).getByRole('button', { name: 'Add the person' }));
    await waitFor(() => expect(alertsWith('Something is not right.')).toHaveLength(1));
  });

  it('settings_changed reads the settings again and keeps the numbers typed', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const ot = form('Overtime numbers');
    const day = within(ot).getByLabelText('Overtime after this many hours in a day');
    await user.clear(day);
    await user.type(day, '9.00');
    const readsBefore = w.sent().filter((s) => s.startsWith('GET /settings/')).length;
    w.answerNext('PATCH', (url) => url.endsWith('/settings/'), {
      status: 409,
      data: { code: 'settings_changed', detail: 'The overtime numbers changed meanwhile. Reload and try again.' },
    });
    await user.click(within(ot).getByRole('button', { name: 'Save the overtime numbers' }));
    await waitFor(() => expect(alertsWith('The overtime numbers changed meanwhile. Reload and try again.', ot)).toHaveLength(1));
    await waitFor(() => expect(w.sent().filter((s) => s.startsWith('GET /settings/')).length).toBe(readsBefore + 1));
    expect(day).toHaveValue('9.00');
    expect(within(ot).queryByText('The overtime numbers are saved.')).toBeNull();
  });
});

describe('a crew with a person who has no rate', () => {
  it('names who has no rate, with a button that opens that person, and never shows a partial sum or 0.00', async () => {
    // CON-1c (AM-489 B): the names come from the people's costs: no press.
    const user = userEvent.setup();
    seedCrew(org, 'Night', [[lee, 'labourer'], [kim, 'labourer']]);
    renderSetup();
    await ready();
    const night = crewCard('Night');
    expect(await within(night).findByText('No cost per hour for this crew yet: somebody in it has no rate.')).toBeInTheDocument();
    await openCrew('Night');
    expect(within(night).getByText('No cost yet:')).toBeInTheDocument();
    const add = within(night).getByRole('button', { name: 'Add the cost of Lee Park' });
    expect(within(night).queryByRole('button', { name: 'Add the cost of Kim Wong' })).toBeNull();
    await user.click(add);
    expect(within(form('Edit Lee Park')).getByLabelText('Cost per hour')).toHaveFocus();
    expect(night.textContent).not.toContain('38.00');
    expect(night.textContent).not.toContain('0.00');
    // The other crew sums its rates.
    await openCrew('Paving');
    expect(within(crewCard('Paving')).getByText('$93.30')).toBeInTheDocument();
  });
});

describe('lists paged by the server', () => {
  it('120 people over three pages are all listed, each with its crew', async () => {
    w.stub.maxPageSize = 50;
    for (let i = 1; i <= 116; i += 1) seedPerson(org, { full_name: `Worker ${String(i).padStart(3, '0')}` });
    renderSetup();
    await screen.findByText('People: 120 added');
    const list = screen.getByRole('list', { name: 'People' });
    expect(within(list).getAllByRole('button', { name: /^Edit / })).toHaveLength(120);
    const reads = w.sent().filter((s) => s.startsWith('GET /persons/?'));
    expect(reads).toEqual(['GET /persons/?page=1&page_size=200', 'GET /persons/?page=2&page_size=200', 'GET /persons/?page=3&page_size=200']);
    // CON-1c: no person picker any more; each row says its crew, and the
    // box's crew picker lists the crews.
    const picker = within(form('Add a person')).getByLabelText('Crew');
    expect(within(picker).getAllByRole('option').map((o) => o.textContent)).toEqual(['No crew', 'Grading', 'Paving', 'New crew…']);
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(120);
    expect(rows.filter((r) => r.textContent!.includes('Foreman, Paving'))).toHaveLength(1);
    expect(rows.filter((r) => r.textContent!.includes('Operator (Paver), Paving'))).toHaveLength(1);
    expect(rows.filter((r) => r.textContent!.includes('No crew'))).toHaveLength(118);
    expect(screen.queryByText(/Only the first/)).toBeNull();
  });

  it('past 1,000 people the list says so, never cut in silence', async () => {
    for (let i = 1; i <= 1046; i += 1) seedPerson(org, { full_name: `Worker ${i}` });
    renderSetup();
    expect(await screen.findByText('Only the first 1,000 of 1,050 people are listed here.', {}, { timeout: 10000 })).toBeInTheDocument();
  }, 60000);

  it('a rate history over pages is read to the end', async () => {
    w.stub.ratePageSize = 2;
    for (const [rate, from] of [['30.00', '2025-01-01'], ['33.00', '2025-06-01'], ['36.00', '2026-06-01'], ['60.00', '2027-03-01']]) {
      seedPersonRate(org, kim.id, rate, from);
    }
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Kim Wong' }));
    await user.click(within(form('Edit Kim Wong')).getByRole('button', { name: 'More' }));
    const table = await screen.findByRole('table', { name: 'All costs, newest first' });
    await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(6));
    expect(within(table).getByText('$30.00')).toBeInTheDocument();
    expect(within(table).getByText('$60.00')).toBeInTheDocument();
  });
});

describe('two presses make one call', () => {
  it('a form sent twice in the same moment makes one request', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = form('Add a person');
    await user.type(within(add).getByLabelText('Name'), 'Ari Cole');
    const release = w.holdNext('POST', (url) => url.endsWith('/persons/'));
    fireEvent.submit(add);
    fireEvent.submit(add);
    // Nothing is shown saved before the answer.
    const list = screen.getByRole('list', { name: 'People' });
    expect(within(list).queryByText('Ari Cole')).toBeNull();
    await act(async () => release());
    await within(list).findByText('Ari Cole');
    expect(writes()).toEqual(['POST /persons/']);
  });

  it('the overtime numbers sent twice make one request', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const ot = form('Overtime numbers');
    const day = within(ot).getByLabelText('Overtime after this many hours in a day');
    await user.clear(day);
    await user.type(day, '9');
    const release = w.holdNext('PATCH', (url) => url.endsWith('/settings/'));
    fireEvent.submit(ot);
    fireEvent.submit(ot);
    await act(async () => release());
    await within(ot).findByText('The overtime numbers are saved.');
    expect(writes()).toEqual(['PATCH /settings/']);
  });
});

describe('a business switch drops everything of the first', () => {
  const secondOrg = () => {
    const other = emptyOrg();
    w.stub.orgs['org-2'] = other;
    const ola = seedPerson(other, { full_name: 'Ola Berg', phone: '+16045550201' });
    seedPersonRate(other, ola.id, '44.00');
    return other;
  };

  it('an answer of the first business that lands after the switch is never shown', async () => {
    secondOrg();
    const release = w.holdNext('GET', (url) => url.endsWith('/persons/'));
    const { rerenderSame } = renderSetup();
    await screen.findByRole('heading', { level: 2, name: 'Construction' });
    h.org.activeOrgId = 'org-2';
    rerenderSame();
    await screen.findByText('Ola Berg');
    await act(async () => release());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByText('Dana Ruiz')).toBeNull();
    expect(screen.getByText('People: 1 added')).toBeInTheDocument();
    expect(screen.getByText('Crews: no crew with a foreman yet')).toBeInTheDocument();
    expect(screen.getByText('Equipment: none yet')).toBeInTheDocument();
  });

  it('a rate shown for the first business is gone after the switch, and an open person closes', async () => {
    secondOrg();
    const user = userEvent.setup();
    const { rerenderSame } = renderSetup();
    await ready();
    // CON-1c: the row shows the cost with no press; Kim's box is open.
    expect(await screen.findByText('$38.00 an hour')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Edit Kim Wong' }));
    // The second business's people are on their way: nothing of the first
    // stands in their place meanwhile.
    const release = w.holdNext('GET', (url) => url.endsWith('/persons/'));
    h.org.activeOrgId = 'org-2';
    rerenderSame();
    await waitFor(() => expect(w.stub.calls.some(([m, url, , o]) => m === 'GET' && url.endsWith('/persons/') && o === 'org-2')).toBe(true));
    expect(screen.queryByText(/38\.00/)).toBeNull();
    expect(screen.queryByText('Kim Wong')).toBeNull();
    expect(screen.queryByText('Dana Ruiz')).toBeNull();
    await act(async () => release());
    await screen.findByText('Ola Berg');
    expect(screen.queryByText(/38\.00/)).toBeNull();
    expect(screen.queryByRole('form', { name: /^Edit / })).toBeNull();
  });

  it('a write of the first business answered after the switch shows nothing in the second', async () => {
    secondOrg();
    const user = userEvent.setup();
    const { rerenderSame } = renderSetup();
    await ready();
    const add = form('Add a person');
    await user.type(within(add).getByLabelText('Name'), 'Ari Cole');
    await user.selectOptions(within(add).getByLabelText('Crew'), 'New crew…');
    await user.type(within(add).getByLabelText('Name of the new crew'), 'Night');
    const release = w.holdNext('POST', (url) => url.endsWith('/crews/'));
    await user.click(within(add).getByRole('button', { name: 'Add the person' }));
    h.org.activeOrgId = 'org-2';
    rerenderSame();
    await screen.findByText('Ola Berg');
    await act(async () => release());
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByText('Night')).toBeNull();
    expect(screen.queryByDisplayValue('Night')).toBeNull();
    expect(screen.getByText('People: 1 added')).toBeInTheDocument();
    expect(screen.getByText('Crews: no crew with a foreman yet')).toBeInTheDocument();
    expect(screen.getByText('Equipment: none yet')).toBeInTheDocument();
    expect(within(form('Add a person')).getByLabelText('Name')).toHaveValue('');
    expect(within(form('Add a person')).getByLabelText('Crew')).toHaveValue('');
  });
});

describe("removing a person's details", () => {
  it('asks first, says what goes and what stays; Cancel and Escape give the focus back', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Lee Park' }));
    await user.click(within(form('Edit Lee Park')).getByRole('button', { name: 'More' }));
    const opener = screen.getByRole('button', { name: "Remove this person's details" });
    await user.click(opener);
    const dialog = screen.getByRole('dialog', { name: 'Remove the details of Lee Park?' });
    expect(within(dialog).getByText('Their name, phone number and e-mail address are removed. This cannot be undone.')).toBeInTheDocument();
    // AM-482 B 8 (text 53): true on the day it goes out.
    expect(within(dialog).getByText('Their past hourly costs stay in your records, without their name.')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
    await user.click(opener);
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(opener).toHaveFocus();
    expect(writes()).toEqual([]);
  });

  it('after the answer the row shows no name, phone or e-mail; the rates stay', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Kim Wong' }));
    await user.click(within(form('Edit Kim Wong')).getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: "Remove this person's details" }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove the details' }));
    await waitFor(() => expect(screen.queryByText('Kim Wong')).toBeNull());
    expect(screen.queryByText(/kim@example\.com/)).toBeNull();
    // AM-475 (2): the phone is shown 604-555-0104; neither form stays.
    expect(screen.queryByText(/604-555-0104|6045550104/)).toBeNull();
    expect(writes()).toEqual([`POST /persons/${kim.id}/erase/`]);
    expect(org.persons.find((p) => p.id === kim.id)!.email).toBe('');
  });
});

describe('the text agreement and a new number', () => {
  it('a new number clears the agreement and says so before saving; the request sends it cleared', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Dana Ruiz' }));
    const details = form('Edit Dana Ruiz');
    const consent = within(details).getByLabelText('This person agreed to get work texts on this phone');
    expect(consent).toBeChecked();
    expect(within(details).queryByText(NEW_NUMBER_NOTE)).toBeNull();
    const phone = within(details).getByLabelText('Phone');
    await user.clear(phone);
    await user.type(phone, '604 555 0177');
    expect(within(details).getByText(NEW_NUMBER_NOTE)).toBeInTheDocument();
    expect(consent).not.toBeChecked();
    expect(consent).toBeDisabled();
    await user.click(within(details).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(writes()).toEqual([`PATCH /persons/${dana.id}/`]));
    const patch = w.stub.calls.find(([m]) => m === 'PATCH')!;
    expect(patch[2]).toMatchObject({ phone: '604 555 0177', text_consent: false });
  });
});

describe('the overtime example follows the numbers', () => {
  it('shows the day as typed, and asks for right numbers when they make no day', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const ot = form('Overtime numbers');
    expect(within(ot).getByText('A 13-hour day is paid as 8 hours at the regular rate, 4 hours at 1.5 times the rate and 1 hour at 2 times the rate.')).toBeInTheDocument();
    const day = within(ot).getByLabelText('Overtime after this many hours in a day');
    await user.clear(day);
    await user.type(day, '10');
    expect(within(ot).getByText('A 13-hour day is paid as 10 hours at the regular rate, 2 hours at 1.5 times the rate and 1 hour at 2 times the rate.')).toBeInTheDocument();
    await user.clear(day);
    await user.type(day, '13');
    expect(within(ot).getByText('Put the numbers right to see an example.')).toBeInTheDocument();
    expect(within(ot).getByText(/The weekly limit is saved\. Hours are not counted by week yet\./)).toBeInTheDocument();
  });
});

describe('the Construction tab in Settings (AM-488)', () => {
  it('switching on while Projects went off elsewhere: projects_off stands at the switch', async () => {
    const user = userEvent.setup();
    org.settings!.enabled = false;
    org.projectsOn = false;
    renderSetup({ path: '/settings?tab=construction' });
    const box = await screen.findByLabelText('Turn construction on');
    await user.click(box);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(describedText(box)).toBe('Switch Projects on before construction.'));
    expect(alertsWith('Switch Projects on before construction.')).toHaveLength(0);
    expect(screen.queryByRole('region', { name: 'People' })).toBeNull();
  });

  it('construction_not_available stands in the banner of the card, nothing shown saved', async () => {
    const user = userEvent.setup();
    org.settings!.enabled = false;
    renderSetup({ path: '/settings?tab=construction' });
    await user.click(await screen.findByLabelText('Turn construction on'));
    w.answerNext('PATCH', (url) => url.endsWith('/settings/'), {
      status: 403,
      data: { code: 'construction_not_available', detail: "Construction is not part of this business's plan." },
    });
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(alertsWith("Construction is not part of this business's plan.")).toHaveLength(1));
    expect(screen.queryByText('Construction is switched on.')).toBeNull();
    expect(screen.queryByRole('region', { name: 'People' })).toBeNull();
  });

  it('switching on shows the setup only after the answer, at once, with no second press', async () => {
    const user = userEvent.setup();
    org.settings!.enabled = false;
    renderSetup({ path: '/settings?tab=construction' });
    await user.click(await screen.findByLabelText('Turn construction on'));
    const release = w.holdNext('PATCH', (url) => url.endsWith('/settings/'));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.queryByRole('region', { name: 'People' })).toBeNull();
    expect(screen.queryByText('Construction is switched on.')).toBeNull();
    await act(async () => release());
    expect(await screen.findByText('Construction is switched on.')).toHaveAttribute('role', 'status');
    expect(screen.getByRole('region', { name: 'People' })).toBeInTheDocument();
  });
});

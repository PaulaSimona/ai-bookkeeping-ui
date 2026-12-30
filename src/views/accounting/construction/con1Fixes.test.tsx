// CON-1 screens — the review's fixes (con1_ui_review.md, AM-482 B, AM-475).
// R-2 and R-13: the last day counts (the body sent); R-10: a form that
// empties; R-3: the crews read again; R-5: the form as the server answered;
// AM-475 (1–4); R-7, R-8: a dropped connection says so; R-11: "Who?"; R-4: no
// name in an aria-label; R-6, R-9, R-15; the words of AM-482 B 7; X9, X10
// (R-20) and X12.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { CANCELLED, DROPPED, renderSetup, wireApi, type ApiMock, type Wired } from '@/test/constructionHarness';
import {
  emptyOrg,
  seedCrew,
  seedMachine,
  seedPerson,
  seedPersonRate,
  type StubOrg,
  type StubPerson,
} from '@/test/constructionStub';
import { ADDED_BY_MISTAKE, LAST_DAY_TOO_LATE } from './CrewsSection';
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
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

// CON-1c: the counts line became "What is done and what is missing"; ready
// means every list is read and every cost settled (a third crew is waited
// for by its card).
const ready = async (people = 4, crew?: string) => {
  await screen.findByRole('heading', { level: 2, name: 'Construction' });
  await screen.findByText(`People: ${people} added`);
  await waitFor(() => expect(screen.queryByText(/^(People|Costs|Crews|Equipment): checking…$/)).toBeNull());
  if (crew) await screen.findByRole('listitem', { name: crew });
};
const form = (name: string) => screen.getByRole('form', { name });
const crewCard = (name: string) => screen.getByRole('listitem', { name });
// The people listed in a crew card (its picker's options aside).
const inCrew = (crew: string) => (screen.queryByRole('list', { name: `People in ${crew}` })?.textContent ?? '');
const describedText = (el: HTMLElement) =>
  (el.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' | ');
const writes = () => w.sent().filter((s) => !s.startsWith('GET'));
const bodyOf = (method: string, part: string) => w.stub.calls.filter(([m, url]) => m === method && url.includes(part)).map(([, , b]) => b);
const crewReads = () => w.sent().filter((s) => s.startsWith('GET /crews/')).length;
const personRateReads = () => w.sent().filter((s) => /^GET \/persons\/[^/]+\/rates\//.test(s)).length;
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
// The browser's clock only (timers stay real, so user-event works).
const today = (y: number, m: number, d: number) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(y, m - 1, d, 10, 0, 0));
};

describe('R-2, R-13: the last day counts (AM-482 B 1)', () => {
  it('last day 27 December sends active_to 2026-12-28; the field starts at today and goes no later', async () => {
    today(2026, 12, 27);
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const before = crewReads();
    await openCrew('Paving');
    await user.click(screen.getByRole('button', { name: 'Take out of the crew Sam Lee' }));
    const end = form('Take out of the crew Sam Lee');
    const day = within(end).getByLabelText('Last day in this crew');
    expect(day).toHaveValue('2026-12-27');
    expect(day).toHaveAttribute('max', '2026-12-27');
    expect(within(end).queryByText(ADDED_BY_MISTAKE)).toBeNull();
    await user.click(within(end).getByRole('button', { name: 'Take out of the crew' }));
    await waitFor(() => expect(bodyOf('PATCH', '/members/')).toEqual([{ active_to: '2026-12-28' }]));
    // The server lists open places only: Sam leaves the card; the crews are read again.
    await waitFor(() => expect(inCrew('Paving')).not.toContain('Sam Lee'));
    expect(inCrew('Paving')).toContain('Dana Ruiz');
    expect(crewReads()).toBe(before + 1);
  });

  it('at the end of a month: last day 30 November sends 2026-12-01', async () => {
    today(2026, 12, 27);
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await openCrew('Paving');
    await user.click(screen.getByRole('button', { name: 'Take out of the crew Sam Lee' }));
    const end = form('Take out of the crew Sam Lee');
    const day = within(end).getByLabelText('Last day in this crew');
    await user.clear(day);
    await user.type(day, '2026-11-30');
    await user.click(within(end).getByRole('button', { name: 'Take out of the crew' }));
    await waitFor(() => expect(bodyOf('PATCH', '/members/')).toEqual([{ active_to: '2026-12-01' }]));
  });

  it('at the end of a year: last day 31 December sends 2027-01-01', async () => {
    today(2027, 1, 2);
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await openCrew('Paving');
    await user.click(screen.getByRole('button', { name: 'Take out of the crew Sam Lee' }));
    const end = form('Take out of the crew Sam Lee');
    const day = within(end).getByLabelText('Last day in this crew');
    expect(day).toHaveValue('2027-01-02');
    await user.clear(day);
    await user.type(day, '2026-12-31');
    await user.click(within(end).getByRole('button', { name: 'Take out of the crew' }));
    await waitFor(() => expect(bodyOf('PATCH', '/members/')).toEqual([{ active_to: '2027-01-01' }]));
  });

  it('a person who joined today: "Added by mistake? Choose yesterday." and yesterday sends active_to = active_from', async () => {
    today(2026, 12, 27);
    seedCrew(org, 'Night', [[lee, 'labourer']]);
    org.members.find((m) => m.person_id === lee.id)!.active_from = '2026-12-27';
    const user = userEvent.setup();
    renderSetup();
    await ready(4, 'Night');
    await openCrew('Night');
    await user.click(screen.getByRole('button', { name: 'Take out of the crew Lee Park' }));
    const end = form('Take out of the crew Lee Park');
    const day = within(end).getByLabelText('Last day in this crew');
    expect(describedText(day)).toContain(ADDED_BY_MISTAKE);
    expect(day).toHaveAttribute('min', '2026-12-26');
    await user.clear(day);
    await user.type(day, '2026-12-26');
    await user.click(within(end).getByRole('button', { name: 'Take out of the crew' }));
    await waitFor(() => expect(bodyOf('PATCH', '/members/')).toEqual([{ active_to: '2026-12-27' }]));
    await waitFor(() => expect(inCrew('Night')).not.toContain('Lee Park'));
    expect(within(crewCard('Night')).getByText('Nobody in this crew yet.')).toBeInTheDocument();
    expect(org.members.find((m) => m.person_id === lee.id)!.active_to).toBe('2026-12-27');
  });

  it('R-13: a day after today is never sent', async () => {
    today(2026, 12, 27);
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await openCrew('Paving');
    await user.click(screen.getByRole('button', { name: 'Take out of the crew Sam Lee' }));
    const end = form('Take out of the crew Sam Lee');
    const day = within(end).getByLabelText('Last day in this crew');
    await user.clear(day);
    await user.type(day, '2026-12-28');
    await user.click(within(end).getByRole('button', { name: 'Take out of the crew' }));
    // The browser refuses it (max); a form sent anyway says why and sends nothing.
    fireEvent.submit(end);
    await waitFor(() => expect(describedText(day)).toContain(LAST_DAY_TOO_LATE));
    expect(writes()).toEqual([]);
  });
});

describe('R-10: after a person joined, the box is empty (AM-482 B 2)', () => {
  it('name, role and the word are reset, the crew kept; the next person goes in as Labourer, without the word', async () => {
    // CON-1c (AM-487 B 1): a person goes into a crew from the person box.
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await openCrew('Grading');
    const add = form('Add a person');
    await user.type(within(add).getByLabelText('Name'), 'Ari Cole');
    await user.selectOptions(within(add).getByLabelText('Crew'), 'Grading');
    await user.selectOptions(within(add).getByLabelText('Role in the crew'), 'operator');
    await user.click(within(add).getByRole('button', { name: 'More' }));
    await user.type(within(add).getByLabelText('Your own word for the role'), 'Roller');
    await user.click(within(add).getByRole('button', { name: 'Add the person' }));
    await waitFor(() => expect(inCrew('Grading')).toContain('Ari Cole'));
    expect(within(add).getByLabelText('Name')).toHaveValue('');
    expect(within(add).getByLabelText('Name')).toHaveFocus();
    const crew = within(add).getByLabelText('Crew') as HTMLSelectElement;
    expect(crew.selectedOptions[0].textContent).toBe('Grading');
    expect(within(add).getByLabelText('Role in the crew')).toHaveValue('labourer');
    await user.click(within(add).getByRole('button', { name: 'More' }));
    expect(within(add).getByLabelText('Your own word for the role')).toHaveValue('');
    await user.type(within(add).getByLabelText('Name'), 'Bo Lind');
    await user.click(within(add).getByRole('button', { name: 'Add the person' }));
    await waitFor(() => expect(bodyOf('POST', '/members/')).toHaveLength(2));
    const idOf = (name: string) => org.persons.find((x) => x.full_name === name)!.id;
    expect(bodyOf('POST', '/members/')).toEqual([
      { person_id: idOf('Ari Cole'), role: 'operator', role_label: 'Roller' },
      { person_id: idOf('Bo Lind'), role: 'labourer' },
    ]);
  });
});

describe('R-3: the crews are read again, once (AM-482 B 3)', () => {
  it('after "Remove this person\'s details": the crew card loses the name and its old cost', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await openCrew('Paving');
    expect(within(crewCard('Paving')).getByText('$93.30')).toBeInTheDocument();
    const before = crewReads();
    await user.click(screen.getByRole('button', { name: 'Edit Sam Lee' }));
    await user.click(within(form('Edit Sam Lee')).getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: "Remove this person's details" }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove the details' }));
    await waitFor(() => expect(within(crewCard('Paving')).queryByText('Sam Lee')).toBeNull());
    expect(within(crewCard('Paving')).getByText('$52.10')).toBeInTheDocument();
    await settle();
    expect(crewReads()).toBe(before + 1);
  });

  it('after a new rate: the crew shows its cost', async () => {
    seedCrew(org, 'Night', [[lee, 'labourer'], [kim, 'labourer']]);
    const user = userEvent.setup();
    renderSetup();
    await ready(4, 'Night');
    expect(within(crewCard('Night')).getByText('No cost per hour for this crew yet: somebody in it has no rate.')).toBeInTheDocument();
    const before = crewReads();
    await user.click(screen.getByRole('button', { name: 'Edit Lee Park' }));
    const rateForm = form('Edit Lee Park');
    // A first cost: no date is asked (AM-487 B 5).
    expect(within(rateForm).queryByText('The new cost counts from')).toBeNull();
    await user.type(within(rateForm).getByLabelText('Cost per hour'), '40.00');
    await user.click(within(rateForm).getByRole('button', { name: 'Save' }));
    await openCrew('Night');
    await waitFor(() => expect(within(crewCard('Night')).getByText('$78.00')).toBeInTheDocument());
    await settle();
    expect(crewReads()).toBe(before + 1);
  });

  it('after a rename: the crew card shows the new name', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const before = crewReads();
    await user.click(screen.getByRole('button', { name: 'Edit Sam Lee' }));
    const details = form('Edit Sam Lee');
    await user.clear(within(details).getByLabelText('Name'));
    await user.type(within(details).getByLabelText('Name'), 'Samuel Lee');
    await user.click(within(details).getByRole('button', { name: 'Save' }));
    await openCrew('Paving');
    await waitFor(() => expect(within(crewCard('Paving')).getByText('Samuel Lee')).toBeInTheDocument());
    await settle();
    expect(crewReads()).toBe(before + 1);
  });
});

describe('R-5: after a save the form stands as the server answered (AM-482 B 3, AM-475 2)', () => {
  it('the phone in the box opened again, the tick free again, nothing left to send', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Dana Ruiz' }));
    let details = form('Edit Dana Ruiz');
    let phone = within(details).getByLabelText('Phone');
    let consent = within(details).getByLabelText('This person agreed to get work texts on this phone');
    let save = within(details).getByRole('button', { name: 'Save' });
    expect(phone).toHaveValue('604-555-0101');
    // The same number in another form is not a new number: digits are compared.
    await user.clear(phone);
    await user.type(phone, '604 555 0101');
    expect(within(details).queryByText(NEW_NUMBER_NOTE)).toBeNull();
    expect(consent).toBeChecked();
    expect(consent).toBeEnabled();
    // R-14: never `disabled`; nothing to send says so.
    expect(save).toHaveAttribute('aria-disabled', 'true');
    // A new number: saved, the server clears the tick.
    await user.clear(phone);
    await user.type(phone, '604 555 0177');
    expect(within(details).getByText(NEW_NUMBER_NOTE)).toBeInTheDocument();
    await user.click(save);
    // CON-1c: after a save the box closes and the focus goes to the row.
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Edit Dana Ruiz' })).toBeNull());
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit Dana Ruiz' })).toHaveFocus());
    expect(org.persons.find((p) => p.id === dana.id)!.phone).toBe('+16045550177');
    await user.click(screen.getByRole('button', { name: 'Edit Dana Ruiz' }));
    details = form('Edit Dana Ruiz');
    phone = within(details).getByLabelText('Phone');
    consent = within(details).getByLabelText('This person agreed to get work texts on this phone');
    save = within(details).getByRole('button', { name: 'Save' });
    expect(phone).toHaveValue('604-555-0177');
    expect(within(details).queryByText(NEW_NUMBER_NOTE)).toBeNull();
    expect(consent).not.toBeChecked();
    expect(consent).toBeEnabled();
    expect(save).toHaveAttribute('aria-disabled', 'true');
    await user.click(save);
    await settle();
    expect(writes()).toEqual([`PATCH /persons/${dana.id}/`]);
  });

  it('a name the server cleans stands cleaned, and Save has nothing to send', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Kim Wong' }));
    const details = form('Edit Kim Wong');
    const name = within(details).getByLabelText('Name');
    await user.clear(name);
    await user.type(name, 'Kim  Wong-Li');
    await user.click(within(details).getByRole('button', { name: 'Save' }));
    await user.click(await screen.findByRole('button', { name: 'Edit Kim Wong-Li' }));
    const again = form('Edit Kim Wong-Li');
    expect(within(again).getByLabelText('Name')).toHaveValue('Kim Wong-Li');
    expect(within(again).getByRole('button', { name: 'Save' })).toHaveAttribute('aria-disabled', 'true');
  });
});

describe('AM-475: the words, phones, lines and the new person', () => {
  it('(1) "Take out of the crew"; a failure says "Could not take this person out of the crew."', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    expect(screen.queryByText('End the place')).toBeNull();
    w.answerNext('PATCH', (url) => url.includes('/members/'), { status: 500, data: '<html>Server Error</html>' });
    await openCrew('Paving');
    await user.click(screen.getByRole('button', { name: 'Take out of the crew Sam Lee' }));
    const end = form('Take out of the crew Sam Lee');
    await user.click(within(end).getByRole('button', { name: 'Take out of the crew' }));
    expect(await within(end).findByRole('alert')).toHaveTextContent('Could not take this person out of the crew.');
    expect(within(end).getByLabelText('Last day in this crew')).toBeInTheDocument();
  });

  it('(2) a North American number is shown 604-555-0101, another as stored, in the box; (3) AM-487 B 2: the row shows neither phone nor e-mail', async () => {
    const ian = seedPerson(org, { full_name: 'Ian Moss', phone: '+442071838750', email: 'ian.moss@example.co.uk' });
    const user = userEvent.setup();
    renderSetup();
    await ready(5);
    const danaRow = document.getElementById(`person-${dana.id}`)!;
    const ianRow = document.getElementById(`person-${ian.id}`)!;
    for (const text of ['604-555-0101', '+16045550101', '6045550101', 'dana@example.com']) expect(danaRow.textContent).not.toContain(text);
    for (const text of ['+442071838750', 'ian.moss@example.co.uk']) expect(ianRow.textContent).not.toContain(text);
    await user.click(screen.getByRole('button', { name: 'Edit Dana Ruiz' }));
    expect(within(form('Edit Dana Ruiz')).getByLabelText('Phone')).toHaveValue('604-555-0101');
    await user.click(screen.getByRole('button', { name: 'Edit Ian Moss' }));
    expect(within(form('Edit Ian Moss')).getByLabelText('Phone')).toHaveValue('+442071838750');
    expect(within(form('Edit Ian Moss')).getByLabelText('E-mail')).toHaveValue('ian.moss@example.co.uk');
  });

  it('(4) AM-487: after "Add the person" the row stands in the list with "No cost yet"; the box stays open and empty, the focus in Name', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = form('Add a person');
    await user.type(within(add).getByLabelText('Name'), 'Ana Novak');
    await user.click(within(add).getByRole('button', { name: 'Add the person' }));
    const list = screen.getByRole('list', { name: 'People' });
    const row = (await within(list).findByText('Ana Novak')).closest('li')!;
    expect(within(row).getByText('No cost yet')).toBeInTheDocument();
    expect(within(add).getByText('Ana Novak is added. No cost yet.')).toHaveAttribute('role', 'status');
    expect(within(add).getByRole('button', { name: 'Add the cost' })).toBeInTheDocument();
    expect(form('Add a person')).toBe(add);
    expect(within(add).getByLabelText('Name')).toHaveValue('');
    expect(within(add).getByLabelText('Name')).toHaveFocus();
  });

  it('(4) AM-489 B 3: "No cost yet" in the people list from each person\'s cost, one read per person', async () => {
    seedCrew(org, 'Night', [[lee, 'labourer']]);
    const user = userEvent.setup();
    renderSetup();
    await ready(4, 'Night');
    const leeRow = document.getElementById(`person-${lee.id}`)!;
    const kimRow = document.getElementById(`person-${kim.id}`)!;
    expect(within(leeRow).getByText('No cost yet')).toBeInTheDocument();
    expect(within(kimRow).queryByText('No cost yet')).toBeNull();
    expect(within(kimRow).getByText('$38.00 an hour')).toBeInTheDocument();
    expect(personRateReads()).toBe(4);
    // Lee gets a cost in his box: the tag goes.
    await user.click(within(leeRow).getByRole('button', { name: 'Edit Lee Park' }));
    const box = form('Edit Lee Park');
    await user.type(within(box).getByLabelText('Cost per hour'), '39.00');
    await user.click(within(box).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(within(leeRow).queryByText('No cost yet')).toBeNull());
    expect(within(leeRow).getByText('$39.00 an hour')).toBeInTheDocument();
  });

  it('AM-482 B 7 / AM-487 B 2: "Labourer, Kim Wong" (role and crew), never "In Kim Wong"', async () => {
    seedCrew(org, '', [[kim, 'foreman'], [lee, 'labourer']]);
    renderSetup();
    await ready(4, 'Kim Wong');
    const leeRow = document.getElementById(`person-${lee.id}`)!;
    expect(leeRow.textContent).toContain('Labourer, Kim Wong');
    expect(leeRow.textContent).not.toContain('In Kim Wong');
  });
});

describe('R-7: the setup page when its settings read fails (AM-482 B 3)', () => {
  const failures: [string, Parameters<Wired['answerNext']>[2]][] = [
    ['500', { status: 500, data: '<html>Server Error</html>' }],
    ['502', { status: 502, data: '<html>Bad Gateway</html>' }],
    ['429', { status: 429, data: { detail: 'Request was throttled. Expected available in 30 seconds.' } }],
    ['a dropped connection', DROPPED],
  ];
  for (const [what, answer] of failures) {
    it(`${what}: "Could not load the construction settings." with Try again, which loads the page`, async () => {
      const user = userEvent.setup();
      w.answerNext('GET', (url) => url.endsWith('/settings/'), answer);
      renderSetup();
      expect(await screen.findByText('Could not load the construction settings.')).toBeInTheDocument();
      expect(screen.getByTestId('location')).toHaveTextContent('/settings?tab=construction');
      await user.click(screen.getByRole('button', { name: 'Try again' }));
      await ready();
      expect(screen.queryByText('Could not load the construction settings.')).toBeNull();
    });
  }

  it('a real "no" (403) is not his: no Construction tab, no failure words, Business profile shows (AM-488 A 4)', async () => {
    w.answerNext('GET', (url) => url.endsWith('/settings/'), { status: 403, data: { detail: 'Not available on your plan.' } });
    renderSetup();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Business profile' })).toHaveClass('border-[var(--color-primary)]'));
    expect(screen.queryByRole('button', { name: 'Construction' })).toBeNull();
    expect(screen.queryByText('Could not load the construction settings.')).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Construction' })).toBeNull();
  });

  it('a cancelled read (null) says nothing and sends nobody away', async () => {
    w.answerNext('GET', (url) => url.endsWith('/settings/'), CANCELLED);
    renderSetup();
    await settle();
    expect(screen.queryByText('Could not load the construction settings.')).toBeNull();
    expect(screen.getByTestId('location')).toHaveTextContent('/settings?tab=construction');
  });
});

describe('R-8: a dropped connection on a list read says so', () => {
  it('People: "Could not load this list.", never "Loading…" for ever', async () => {
    w.answerNext('GET', (url) => url.endsWith('/persons/'), DROPPED);
    renderSetup();
    await screen.findByRole('heading', { level: 2, name: 'Construction' });
    const people = screen.getByRole('region', { name: 'People' });
    expect(await within(people).findByText('Could not load this list.')).toBeInTheDocument();
    expect(within(people).queryByText('Loading…')).toBeNull();
  });
});

describe('R-11 restated by AM-489 B 3: one cost read per person without `rate` in the list, none with it', () => {
  const bigOrg = () => {
    const big = emptyOrg();
    w.stub.orgs['org-1'] = big;
    const people: StubPerson[] = [];
    for (let i = 0; i < 120; i += 1) {
      const p = seedPerson(big, { full_name: `Worker ${String(i + 1).padStart(3, '0')}`, phone: `+1604555${1000 + i}` });
      if (i % 7 !== 3) seedPersonRate(big, p.id, `${40 + (i % 30)}.00`);
      people.push(p);
    }
    for (let c = 0; c < 30; c += 1) {
      seedCrew(big, `Crew ${String(c + 1).padStart(2, '0')}`, [0, 1, 2, 3].map((k) => [people[c * 4 + k], k === 0 ? 'foreman' : 'labourer'] as [StubPerson, string]));
    }
    return people;
  };
  const LIST_READS = [
    'GET /settings/',
    'GET /persons/?page=1&page_size=200',
    'GET /crews/?page=1&page_size=200',
    'GET /machines/?page=1&page_size=200',
    'GET /work-types/?page=1&page_size=200',
    'GET /areas/?page=1&page_size=200',
  ];

  it('120 people in 30 crews, no `rate` in the list: the six reads and one cost read per person, none twice; Crew 01 names Worker 004 with no press', async () => {
    const people = bigOrg();
    renderSetup();
    await ready(120);
    await settle();
    expect(w.sent().filter((s) => !s.includes('/rates/')).sort()).toEqual([...LIST_READS].sort());
    expect(w.sent().filter((s) => s.includes('/rates/')).sort()).toEqual(people.map((p) => `GET /persons/${p.id}/rates/`).sort());
    // Crew 01 holds Worker 004 (i = 3), who has no rate.
    await openCrew('Crew 01');
    expect(within(crewCard('Crew 01')).getByRole('button', { name: 'Add the cost of Worker 004' })).toBeInTheDocument();
    expect(within(document.getElementById(`person-${people[3].id}`)!).getByText('No cost yet')).toBeInTheDocument();
  });

  it('120 people in 30 crews, `rate` in the list: the six reads only', async () => {
    const people = bigOrg();
    w.stub.listRates = true;
    renderSetup();
    await ready(120);
    await settle();
    expect(w.sent().sort()).toEqual([...LIST_READS].sort());
    await openCrew('Crew 01');
    expect(within(crewCard('Crew 01')).getByRole('button', { name: 'Add the cost of Worker 004' })).toBeInTheDocument();
    expect(within(document.getElementById(`person-${people[0].id}`)!).getByText('$40.00 an hour')).toBeInTheDocument();
  });

  it('a dropped cost read says so in the row and the crew, never "No cost yet"; Try again reads it again', async () => {
    seedCrew(org, 'Night', [[lee, 'labourer'], [kim, 'labourer']]);
    w.answerNext('GET', (url) => url.includes(`/persons/${lee.id}/rates/`), DROPPED);
    const user = userEvent.setup();
    renderSetup();
    await ready(4, 'Night');
    const leeRow = document.getElementById(`person-${lee.id}`)!;
    expect(await within(leeRow).findByText('Could not load the cost.')).toBeInTheDocument();
    expect(within(leeRow).getByRole('button', { name: 'Try again the cost of Lee Park' })).toBeInTheDocument();
    expect(within(leeRow).queryByText('No cost yet')).toBeNull();
    expect(screen.getByText('Costs: not known for everybody (a cost could not be loaded)')).toBeInTheDocument();
    const night = crewCard('Night');
    await openCrew('Night');
    expect(within(night).getByText('Could not load the cost of everybody in this crew.')).toBeInTheDocument();
    await user.click(within(night).getByRole('button', { name: 'Try again the costs of this crew' }));
    expect(await within(night).findByRole('button', { name: 'Add the cost of Lee Park' })).toBeInTheDocument();
    expect(w.sent().filter((s) => s === `GET /persons/${lee.id}/rates/`)).toHaveLength(2);
    expect(personRateReads()).toBe(5);
  });

  it('a crew of one names its person with nothing to press first; no read for the crew', async () => {
    seedCrew(org, 'Solo', [[lee, 'labourer']]);
    renderSetup();
    await ready(4, 'Solo');
    await settle();
    const solo = crewCard('Solo');
    await openCrew('Solo');
    expect(within(solo).getByText('No cost yet:')).toBeInTheDocument();
    expect(within(solo).getByRole('button', { name: 'Add the cost of Lee Park' })).toBeInTheDocument();
    expect(within(solo).queryByRole('button', { name: /Who has no rate/ })).toBeNull();
    expect(personRateReads()).toBe(4);
  });
});

describe('R-4: no aria-label carries a name (AM-482 B 4)', () => {
  const NAMES = ['Dana', 'Ruiz', 'Sam Lee', 'Lee Park', 'Kim', 'Wong', 'CAT 320', '320', 'excavator', 'Paving', 'Grading', 'Asphalt', 'Greater Vancouver', 'GVA'];
  it('with every form of the page open, no aria-label holds a person, machine, crew or list name; the names still read', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Dana Ruiz' }));
    await user.click(within(form('Edit Dana Ruiz')).getByRole('button', { name: 'More' }));
    await user.click(screen.getByRole('button', { name: 'Edit CAT 320 excavator' }));
    expect(screen.getByRole('form', { name: 'Edit CAT 320 excavator' })).toBeInTheDocument();
    await user.click(within(form('Edit CAT 320 excavator')).getByRole('button', { name: 'More' }));
    expect(screen.getByRole('list', { name: 'Other names of CAT 320 excavator' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Remove the other name 320' })).toBeInTheDocument();
    await openCrew('Paving');
    await user.click(screen.getByRole('button', { name: 'Take out of the crew Sam Lee' }));
    await user.click(screen.getByRole('button', { name: 'Rename Paving' }));
    expect(screen.getByRole('form', { name: 'Rename Paving' })).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'People in Paving' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Change Asphalt' }));
    expect(screen.getByRole('form', { name: 'Change Asphalt' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Rename GVA · Greater Vancouver' }));
    expect(screen.getByRole('form', { name: 'Rename GVA · Greater Vancouver' })).toBeInTheDocument();
    const labels = Array.from(document.querySelectorAll('[aria-label]')).map((el) => el.getAttribute('aria-label')!);
    expect(labels.length).toBeGreaterThan(5);
    expect(labels.filter((label) => NAMES.some((n) => label.includes(n)))).toEqual([]);
  });

  const sources = import.meta.glob(['./*.tsx', '!./*.test.tsx', '/src/views/settings/ConstructionSettingsCard.tsx'], {
    query: '?raw',
    import: 'default',
    eager: true,
  }) as Record<string, string>;
  it('no file of these screens builds an aria-label from a value (aria-labelledby instead)', () => {
    expect(Object.keys(sources).length).toBeGreaterThanOrEqual(9);
    const found = Object.entries(sources).flatMap(([file, text]) =>
      [...text.matchAll(/aria-label=\{/g)].map((m) => `${file}:${text.slice(0, m.index).split('\n').length}`),
    );
    expect(found).toEqual([]);
  });
});

describe('R-9, R-15 and the words of AM-482 B 7', () => {
  it('R-9: after a refusal the first field in error takes the focus', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const ot = form('Overtime numbers');
    const multiplier = within(ot).getByLabelText('Overtime pay, times the regular rate');
    await user.clear(multiplier);
    await user.type(multiplier, '6');
    const dtHours = within(ot).getByLabelText('Double time after this many hours in a day');
    await user.clear(dtHours);
    await user.type(dtHours, '30');
    await user.click(within(ot).getByRole('button', { name: 'Save the overtime numbers' }));
    await waitFor(() => expect(multiplier).toHaveAttribute('aria-invalid', 'true'));
    expect(dtHours).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(multiplier).toHaveFocus());
  });

  it('R-9: in the person form too (a phone the server refuses)', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Kim Wong' }));
    const details = form('Edit Kim Wong');
    const phone = within(details).getByLabelText('Phone');
    await user.clear(phone);
    await user.type(phone, '12');
    await user.click(within(details).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(phone).toHaveFocus());
    expect(describedText(phone)).toContain('Enter a valid phone number.');
  });

  it('R-15: the rate table headers are gray-600, not gray-400', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Dana Ruiz' }));
    await user.click(within(form('Edit Dana Ruiz')).getByRole('button', { name: 'More' }));
    const table = await screen.findByRole('table', { name: 'All costs, newest first' });
    const row = within(table).getAllByRole('columnheader')[0].closest('tr')!;
    expect(row.className).toContain('text-gray-600');
    expect(row.className).not.toContain('text-gray-400');
  });

  it('"An 11.5-hour day", "An 8-hour day" and "the regular rate" for a multiplier of 1', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const ot = form('Overtime numbers');
    const dtHours = within(ot).getByLabelText('Double time after this many hours in a day');
    await user.clear(dtHours);
    await user.type(dtHours, '10.5');
    expect(within(ot).getByText('An 11.5-hour day is paid as 8 hours at the regular rate, 2.5 hours at 1.5 times the rate and 1 hour at 2 times the rate.')).toBeInTheDocument();
    const multiplier = within(ot).getByLabelText('Overtime pay, times the regular rate');
    await user.clear(multiplier);
    await user.type(multiplier, '1');
    expect(within(ot).getByText('An 11.5-hour day is paid as 8 hours at the regular rate, 2.5 hours at the regular rate and 1 hour at 2 times the rate.')).toBeInTheDocument();
    expect(ot.textContent).not.toContain('1 times the rate');
    const otHours = within(ot).getByLabelText('Overtime after this many hours in a day');
    await user.clear(otHours);
    await user.type(otHours, '7');
    await user.clear(dtHours);
    await user.type(dtHours, '7');
    expect(within(ot).getByText('An 8-hour day is paid as 7 hours at the regular rate and 1 hour at 2 times the rate.')).toBeInTheDocument();
  });
});

describe('X12: what was typed stays after a refusal', () => {
  it('the person form keeps the name, phone and e-mail typed', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const add = form('Add a person');
    await user.type(within(add).getByLabelText('Name'), 'Ana Novak');
    await user.type(within(add).getByLabelText('Phone'), '778 555 0142');
    await user.type(within(add).getByLabelText('E-mail'), 'ana.novak@example.com');
    w.answerNext('POST', (url) => url.endsWith('/persons/'), { status: 409, data: { code: 'person_limit', detail: 'At most 1,000 people.' } });
    await user.click(within(add).getByRole('button', { name: 'Add the person' }));
    expect(await within(add).findByRole('alert')).toHaveTextContent('At most 1,000 people.');
    expect(within(add).getByLabelText('Name')).toHaveValue('Ana Novak');
    expect(within(add).getByLabelText('Phone')).toHaveValue('778 555 0142');
    expect(within(add).getByLabelText('E-mail')).toHaveValue('ana.novak@example.com');
  });
});

describe('R-20: the settings of the first business never stand under the second (X9, X10)', () => {
  const secondOrg = () => {
    const other = emptyOrg();
    w.stub.orgs['org-2'] = other;
    seedPerson(other, { full_name: 'Ola Berg', phone: '+16045550201' });
    return other;
  };
  const weekField = () => screen.getByRole('textbox', { name: 'Overtime after this many hours in a week' });

  it('X9: while the second business\'s settings are on their way, the first\'s numbers are not drawn', async () => {
    org.settings = { ...org.settings!, ot_after_week_hours: '45.00' };
    secondOrg();
    const { rerenderSame } = renderSetup();
    await ready();
    expect(weekField()).toHaveValue('45.00');
    const release = w.holdNext('GET', (url) => url.endsWith('/settings/'));
    h.org.activeOrgId = 'org-2';
    rerenderSame();
    await waitFor(() => expect(w.stub.calls.some(([m, url, , o]) => m === 'GET' && url.endsWith('/settings/') && o === 'org-2')).toBe(true));
    await settle();
    expect(screen.queryByDisplayValue('45.00')).toBeNull();
    expect(screen.queryByText('Dana Ruiz')).toBeNull();
    await act(async () => release());
    await screen.findByText('Ola Berg');
    expect(weekField()).toHaveValue('40.00');
  });

  it('X10: a save of the first business answered after the switch leaves the second business\'s page as it is', async () => {
    secondOrg();
    const user = userEvent.setup();
    const { rerenderSame } = renderSetup();
    await ready();
    await user.clear(weekField());
    await user.type(weekField(), '44');
    const release = w.holdNext('PATCH', (url) => url.endsWith('/settings/'));
    await user.click(screen.getByRole('button', { name: 'Save the overtime numbers' }));
    h.org.activeOrgId = 'org-2';
    rerenderSame();
    await screen.findByText('Ola Berg');
    await act(async () => release());
    await settle();
    expect(screen.getByRole('heading', { level: 2, name: 'Construction' })).toBeInTheDocument();
    expect(screen.getByText('Ola Berg')).toBeInTheDocument();
    expect(weekField()).toHaveValue('40.00');
    expect(w.stub.orgs['org-2'].settings?.ot_after_week_hours).toBe('40.00');
  });
});

describe('R-6: the Construction card waits for Projects', () => {
  it('"Switch Projects on first" is never drawn while Projects is being read', async () => {
    org.settings = { ...org.settings!, enabled: false };
    renderSetup({ path: '/settings?tab=construction', projectsLoading: true });
    expect(await screen.findByRole('heading', { name: 'Construction' })).toBeInTheDocument();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByText(/Switch Projects on first/)).toBeNull();
    expect(screen.queryByLabelText('Turn construction on')).toBeNull();
  });
});

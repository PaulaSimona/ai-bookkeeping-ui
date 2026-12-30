// CON-14c (AM-518 B): "New crew" in the Crews card. DENY first: no crew
// without a name (a crew with nobody in it has no other name), two presses
// send one write, a refusal is said in the server's words at the field, and a
// lost answer is checked by a read before anything is sent again. Then: the
// new crew's card stands at once, empty, with the way to the People part; and
// in a person's box, choosing another crew says which crew he leaves.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { DROPPED, LOST, renderSetup, wireApi, type ApiMock, type Wired } from '@/test/constructionHarness';
import { emptyOrg, seedCrew, seedPerson, seedPersonRate, type StubOrg, type StubPerson } from '@/test/constructionStub';
import * as crewsModule from './CrewsSection';
import { CHECK_FAILED, leavesCrew } from './PeopleSection';

// CON-1D (AM-549 B): a crew stands as a closed row at first; its row opens it.
const openCrew = async (name: string) => {
  const card = await screen.findByRole('listitem', { name });
  await userEvent.click(within(card).getByRole('button', { expanded: false }));
};

// The words, typed again here: a change in the component must fail this file.
const NEW_CREW_BUTTON = 'New crew';
const CREW_NAME_NEEDED = 'A crew with nobody in it needs a name.';
const CREW_NOT_SAVED = 'The crew is not saved.';
const EMPTY_CREW = 'Nobody in this crew yet.';
const EMPTY_CREW_HOW = "To add people, choose this crew in a person's box.";
const GO_TO_PEOPLE = 'Go to People';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: Wired;
let org: StubOrg;
let dana: StubPerson;
let sam: StubPerson;

beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireApi(mock, () => h.org.activeOrgId);
  org = emptyOrg();
  w.stub.orgs['org-1'] = org;
  dana = seedPerson(org, { full_name: 'Dana Ruiz', phone: '+16045550101', email: 'dana@example.com' });
  seedPersonRate(org, dana.id, '52.10');
  sam = seedPerson(org, { full_name: 'Ben Clarke', phone: '+16045550102' });
  seedPersonRate(org, sam.id, '41.20');
  seedPerson(org, { full_name: 'Lee Park', phone: '+16045550103' });
  seedCrew(org, 'Misc Crew', [[dana, 'foreman'], [sam, 'labourer']]);
  seedCrew(org, 'Grading');
});
afterEach(() => vi.restoreAllMocks());

const ready = async () => {
  await screen.findByRole('heading', { level: 2, name: 'Construction' });
  await screen.findByText('People: 3 added');
  await waitFor(() => expect(screen.queryByText(/^(People|Costs|Crews|Equipment): checking…$/)).toBeNull());
};
const crewsPart = () => screen.getByRole('region', { name: 'Crews' });
const newCrewButton = () => within(crewsPart()).queryByRole('button', { name: NEW_CREW_BUTTON });
const newCrewForm = () => screen.getByRole('form', { name: NEW_CREW_BUTTON });
const nameField = () => within(newCrewForm()).getByLabelText('Crew name');
const saveButton = () => within(newCrewForm()).getByRole('button', { name: 'Save' });
const crewCard = (name: string) => screen.getByRole('listitem', { name });
const describedText = (el: HTMLElement) =>
  (el.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .filter(Boolean)
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' | ');
const alertsWith = (text: string, root: HTMLElement | Document = document) =>
  Array.from(root.querySelectorAll('[role="alert"]')).filter((a) => a.textContent === text);
const writes = () => w.sent().filter((s) => !s.startsWith('GET'));
const crewReads = () => w.sent().filter((s) => s.startsWith('GET /crews/'));
const crewNames = () => org.crews.map((c) => c.name);

const openForm = async (user: ReturnType<typeof userEvent.setup>) => {
  renderSetup();
  await ready();
  await user.click(newCrewButton()!);
  return newCrewForm();
};

describe('DENY: no crew without a name', () => {
  it.each([
    ['empty', ''],
    ['only spaces', '   '],
  ])('%s: the field says why, and nothing is sent', async (_l, typed) => {
    const user = userEvent.setup();
    await openForm(user);
    if (typed) await user.type(nameField(), typed);
    await user.click(saveButton());
    expect(describedText(nameField())).toContain(CREW_NAME_NEEDED);
    expect(nameField()).toHaveAttribute('aria-invalid', 'true');
    expect(writes()).toEqual([]);
  });
});

describe('DENY: one write at a time', () => {
  it('two presses on Save in one tick: one POST, one crew', async () => {
    const user = userEvent.setup();
    await openForm(user);
    await user.type(nameField(), 'Night');
    const save = saveButton();
    act(() => {
      fireEvent.click(save);
      fireEvent.click(save);
    });
    await waitFor(() => expect(crewCard('Night')).toBeInTheDocument());
    expect(writes()).toEqual(['POST /crews/']);
    expect(crewNames().filter((n) => n === 'Night')).toHaveLength(1);
  });

  it('Enter in the field and a press on Save in one tick: one POST', async () => {
    const user = userEvent.setup();
    await openForm(user);
    await user.type(nameField(), 'Night');
    act(() => {
      fireEvent.submit(newCrewForm());
      fireEvent.click(saveButton());
    });
    await waitFor(() => expect(crewCard('Night')).toBeInTheDocument());
    expect(writes()).toEqual(['POST /crews/']);
  });

  it('two presses in one tick on "New crew" itself: one form, nothing sent', async () => {
    renderSetup();
    await ready();
    const button = newCrewButton()!;
    act(() => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    expect(screen.getAllByRole('form', { name: NEW_CREW_BUTTON })).toHaveLength(1);
    expect(writes()).toEqual([]);
  });
});

describe('DENY: a refusal in the server\'s words, at the field', () => {
  it('crew_name_taken: "A crew with this name exists." under Crew name, not as a banner; the name stays typed', async () => {
    const user = userEvent.setup();
    await openForm(user);
    await user.type(nameField(), 'misc crew');
    await user.click(saveButton());
    await waitFor(() => expect(describedText(nameField())).toContain('A crew with this name exists.'));
    expect(alertsWith('A crew with this name exists.')).toHaveLength(0);
    expect(nameField()).toHaveValue('misc crew');
    expect(writes()).toEqual(['POST /crews/']);
    expect(screen.queryByRole('listitem', { name: 'misc crew' })).toBeNull();
  });

  it('a refusal that names no field: the server\'s words in the form\'s banner', async () => {
    const user = userEvent.setup();
    w.answerNext('POST', (u) => u.endsWith('/crews/'), { status: 400, data: { detail: 'Crews are closed today.' } });
    await openForm(user);
    await user.type(nameField(), 'Night');
    await user.click(saveButton());
    await waitFor(() => expect(alertsWith('Crews are closed today.', newCrewForm())).toHaveLength(1));
    expect(screen.queryByRole('listitem', { name: 'Night' })).toBeNull();
  });
});

describe('DENY: a lost answer is checked by a read before a second try', () => {
  it('saved, answer lost: one read finds it; the card stands; no second POST', async () => {
    const user = userEvent.setup();
    await openForm(user);
    const readsBefore = crewReads().length;
    w.answerNext('POST', (u) => u.endsWith('/crews/'), LOST);
    await user.type(nameField(), 'Night');
    await user.click(saveButton());
    await waitFor(() => expect(crewCard('Night')).toBeInTheDocument());
    expect(writes()).toEqual(['POST /crews/']);
    expect(crewReads().length).toBeGreaterThan(readsBefore);
    // The read came right after the lost POST, before anything else was written.
    const sent = w.sent();
    expect(sent[sent.indexOf('POST /crews/') + 1]).toBe('GET /crews/?page=1&page_size=200');
    expect(crewNames().filter((n) => n === 'Night')).toHaveLength(1);
  });

  it('not saved (the connection dropped): the read finds nothing, the form says so, the next press sends again', async () => {
    const user = userEvent.setup();
    await openForm(user);
    w.answerNext('POST', (u) => u.endsWith('/crews/'), DROPPED);
    await user.type(nameField(), 'Night');
    await user.click(saveButton());
    await waitFor(() => expect(alertsWith(CREW_NOT_SAVED, newCrewForm())).toHaveLength(1));
    expect(writes()).toEqual(['POST /crews/']);
    expect(crewNames()).not.toContain('Night');
    await user.click(saveButton());
    await waitFor(() => expect(crewCard('Night')).toBeInTheDocument());
    expect(writes()).toEqual(['POST /crews/', 'POST /crews/']);
  });

  it('a 503 is a lost answer too: read first', async () => {
    const user = userEvent.setup();
    await openForm(user);
    w.answerNext('POST', (u) => u.endsWith('/crews/'), { status: 503, data: {} });
    await user.type(nameField(), 'Night');
    await user.click(saveButton());
    await waitFor(() => expect(alertsWith(CREW_NOT_SAVED, newCrewForm())).toHaveLength(1));
    const sent = w.sent();
    expect(sent[sent.indexOf('POST /crews/') + 1]).toBe('GET /crews/?page=1&page_size=200');
  });

  it('lost, and the read failed too: "Could not check what was saved."; the next press only reads, even after the name was changed', async () => {
    const user = userEvent.setup();
    await openForm(user);
    w.answerNext('POST', (u) => u.endsWith('/crews/'), LOST);
    w.answerNext('GET', (u) => u.endsWith('/crews/'), { status: 500, data: {} });
    await user.type(nameField(), 'Night');
    await user.click(saveButton());
    await waitFor(() => expect(alertsWith(CHECK_FAILED, newCrewForm())).toHaveLength(1));
    await user.type(nameField(), ' shift');
    await user.click(saveButton());
    await waitFor(() => expect(crewCard('Night')).toBeInTheDocument());
    expect(writes()).toEqual(['POST /crews/']);
    expect(crewNames()).not.toContain('Night shift');
  });
});

it('the constants are the words typed here', () => {
  expect(crewsModule.NEW_CREW_BUTTON).toBe(NEW_CREW_BUTTON);
  expect(crewsModule.CREW_NAME_LABEL).toBe('Crew name');
  expect(crewsModule.CREW_NAME_NEEDED).toBe(CREW_NAME_NEEDED);
  expect(crewsModule.CREW_NOT_SAVED).toBe(CREW_NOT_SAVED);
  expect(crewsModule.EMPTY_CREW).toBe(EMPTY_CREW);
  expect(crewsModule.EMPTY_CREW_HOW).toBe(EMPTY_CREW_HOW);
  expect(crewsModule.GO_TO_PEOPLE).toBe(GO_TO_PEOPLE);
});

describe('"New crew" stands in the Crews card at all times', () => {
  it('with crews', async () => {
    renderSetup();
    await ready();
    expect(newCrewButton()).toBeInTheDocument();
  });

  it('with no crew yet (the sentence about the box stays)', async () => {
    org.crews.length = 0;
    org.members.length = 0;
    renderSetup();
    await screen.findByText(/No crew yet/);
    expect(newCrewButton()).toBeInTheDocument();
  });

  it('when the list of crews could not be read', async () => {
    w.answerNext('GET', (u) => u.endsWith('/crews/'), { status: 500, data: {} });
    renderSetup();
    await screen.findByRole('button', { name: /Try again/ });
    expect(newCrewButton()).toBeInTheDocument();
  });
});

describe('The new crew', () => {
  it('stands at once from the answer, before the list is read again, empty, with the way to People', async () => {
    const user = userEvent.setup();
    await openForm(user);
    await user.type(nameField(), 'Night');
    const release = w.holdNext('GET', (u) => u.endsWith('/crews/'));
    await user.click(saveButton());
    const card = await screen.findByRole('listitem', { name: 'Night' });
    // The list's read is still held: the card came from the POST's answer.
    expect(within(card).getByText(EMPTY_CREW)).toBeInTheDocument();
    expect(within(card).getByText(EMPTY_CREW_HOW)).toBeInTheDocument();
    expect(card.textContent).toContain(`${EMPTY_CREW} ${EMPTY_CREW_HOW}`);
    expect(within(card).getByText('No foreman yet')).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: NEW_CREW_BUTTON })).toBeNull();
    await act(async () => release());
    await waitFor(() => expect(screen.getAllByRole('listitem', { name: 'Night' })).toHaveLength(1));
    // The focus goes back to "New crew".
    await waitFor(() => expect(newCrewButton()).toHaveFocus());
  });

  it('"Go to People" opens the People part (its heading takes the focus)', async () => {
    const user = userEvent.setup();
    const spy = vi.fn();
    Element.prototype.scrollIntoView = spy;
    renderSetup();
    await ready();
    const card = crewCard('Grading');
    await openCrew('Grading');
    expect(within(card).getByText(EMPTY_CREW)).toBeInTheDocument();
    await user.click(within(card).getByRole('button', { name: GO_TO_PEOPLE }));
    expect(screen.getByRole('heading', { level: 2, name: 'People' })).toHaveFocus();
    expect(spy).toHaveBeenCalled();
  });

  it('a person can then be put in it in their box', async () => {
    const user = userEvent.setup();
    await openForm(user);
    await user.type(nameField(), 'Night');
    await user.click(saveButton());
    await screen.findByRole('listitem', { name: 'Night' });
    await user.click(screen.getByRole('button', { name: 'Edit Lee Park' }));
    const box = screen.getByRole('form', { name: 'Edit Lee Park' });
    await waitFor(() => expect(within(box).getByRole('option', { name: 'Night' })).toBeInTheDocument());
  });
});

describe('In a person\'s box: one crew at a time', () => {
  it('choosing another crew says, before the save, which crew he leaves', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Ben Clarke' }));
    const box = screen.getByRole('form', { name: 'Edit Ben Clarke' });
    const crew = within(box).getByLabelText('Crew');
    expect(describedText(crew)).not.toContain('leaves');
    await user.selectOptions(crew, 'Grading');
    expect(describedText(crew)).toContain('Ben Clarke leaves Misc Crew.');
    expect(leavesCrew('Ben Clarke', 'Misc Crew')).toBe('Ben Clarke leaves Misc Crew.');
    expect(writes()).toEqual([]);
    // Back to his own crew: nothing to say.
    await user.selectOptions(crew, 'Misc Crew');
    expect(describedText(crew)).not.toContain('leaves');
  });

  it('"New crew…" while in a crew: he leaves it too', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Ben Clarke' }));
    const box = screen.getByRole('form', { name: 'Edit Ben Clarke' });
    await user.selectOptions(within(box).getByLabelText('Crew'), 'New crew…');
    expect(describedText(within(box).getByLabelText('Crew'))).toContain('Ben Clarke leaves Misc Crew.');
  });

  it('DENY: a person in no crew, or "No crew" chosen: no such line', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(screen.getByRole('button', { name: 'Edit Lee Park' }));
    const lee = screen.getByRole('form', { name: 'Edit Lee Park' });
    await user.selectOptions(within(lee).getByLabelText('Crew'), 'Grading');
    expect(describedText(within(lee).getByLabelText('Crew'))).not.toContain('leaves');
    expect(lee.textContent).not.toContain('leaves');
  });
});

// ── AM-520 B: the review's follow-ups ────────────────────────────────────────
describe('AM-520 B F-1: an archived crew with nobody in it', () => {
  it('says only "Nobody in this crew yet.": no way to a person\'s box, no "Go to People"', async () => {
    const night = seedCrew(org, 'Night');
    night.active = false;
    renderSetup();
    await ready();
    const card = await screen.findByRole('listitem', { name: 'Night' });
    expect(within(card).getByText('Archived')).toBeInTheDocument();
    await openCrew('Night');
    expect(within(card).getByText(EMPTY_CREW)).toBeInTheDocument();
    expect(within(card).queryByText(EMPTY_CREW_HOW)).toBeNull();
    expect(within(card).queryByRole('button', { name: GO_TO_PEOPLE })).toBeNull();
    // An open crew with nobody in it keeps both sentences and the way.
    const grading = crewCard('Grading');
    await openCrew('Grading');
    expect(within(grading).getByText(EMPTY_CREW_HOW)).toBeInTheDocument();
    expect(within(grading).getByRole('button', { name: GO_TO_PEOPLE })).toBeInTheDocument();
  });
});

describe('AM-520 B F-2: the field in error takes the focus', () => {
  it('no name: Crew name takes the focus', async () => {
    const user = userEvent.setup();
    await openForm(user);
    await user.click(saveButton());
    await waitFor(() => expect(nameField()).toHaveFocus());
    expect(nameField()).toHaveAttribute('aria-invalid', 'true');
  });

  it('a refusal at the field (crew_name_taken): Crew name takes the focus, each time', async () => {
    const user = userEvent.setup();
    await openForm(user);
    await user.type(nameField(), 'misc crew');
    await user.click(saveButton());
    await waitFor(() => expect(describedText(nameField())).toContain('A crew with this name exists.'));
    await waitFor(() => expect(nameField()).toHaveFocus());
    // A second press, the same refusal: the focus comes back from Save.
    saveButton().focus();
    await user.click(saveButton());
    await waitFor(() => expect(writes()).toEqual(['POST /crews/', 'POST /crews/']));
    await waitFor(() => expect(nameField()).toHaveFocus());
    // Typing after the refusal keeps the focus where it is.
    await user.type(nameField(), 'x');
    expect(nameField()).toHaveFocus();
    expect(nameField()).toHaveValue('misc crewx');
  });
});

describe('AM-520 B F-3 (R4): a lost answer finds the crew by its name as the server keeps it', () => {
  it('"  Lost   crew   E  " typed, the answer lost after the save: the read finds "Lost crew E"; no second POST, no "not saved"', async () => {
    const user = userEvent.setup();
    await openForm(user);
    w.answerNext('POST', (u) => u.endsWith('/crews/'), LOST);
    await user.type(nameField(), '  Lost   crew   E  ');
    await user.click(saveButton());
    await waitFor(() => expect(crewCard('Lost crew E')).toBeInTheDocument());
    expect(crewNames().filter((n) => n === 'Lost crew E')).toHaveLength(1);
    expect(writes()).toEqual(['POST /crews/']);
    expect(screen.queryByText(CREW_NOT_SAVED)).toBeNull();
  });
});

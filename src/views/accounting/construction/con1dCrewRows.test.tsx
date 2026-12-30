// CON-1D (AM-549): one row a crew. B: each crew is one row, closed when the
// page opens: the name, the foreman, how many, what an hour costs (or the
// amber words of today when the hour has no sum), and an arrow; the whole row
// is the button. C: the open row holds the box of today, unchanged. D: "New
// crew" is the blue main button at the right of the card's heading, and a
// crew just made stands open. E: whatever speaks of something inside a crew
// opens its row first; an open row stays open when the list is read again;
// a crew with a write under way or a message is not closed under the user's
// hands. F: the order and the archived crews of today.
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { DROPPED, LOST, renderSetup, wireApi, type ApiMock, type Wired } from '@/test/constructionHarness';
import { emptyOrg, seedCrew, seedPerson, seedPersonRate, type StubOrg, type StubPerson } from '@/test/constructionStub';

// The words, typed again here: a change in the component must fail this file.
const NEW_CREW_BUTTON = 'New crew';
const NO_CREW_COST_YET = 'No cost per hour for this crew yet: somebody in it has no rate.';
const EMPTY_CREW = 'Nobody in this crew yet.';
const EMPTY_CREW_HOW = "To add people, choose this crew in a person's box.";
const GO_TO_PEOPLE = 'Go to People';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: Wired;
let org: StubOrg;
let dana: StubPerson;
let ben: StubPerson;
let lee: StubPerson;

beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireApi(mock, () => h.org.activeOrgId);
  org = emptyOrg();
  w.stub.orgs['org-1'] = org;
  dana = seedPerson(org, { full_name: 'Dana Ruiz', phone: '+16045550101' });
  seedPersonRate(org, dana.id, '52.10');
  ben = seedPerson(org, { full_name: 'Ben Clarke', phone: '+16045550102' });
  seedPersonRate(org, ben.id, '41.20');
  lee = seedPerson(org, { full_name: 'Lee Park', phone: '+16045550103' });
  seedCrew(org, 'Misc Crew', [[dana, 'foreman'], [ben, 'labourer']]);
  seedCrew(org, 'Grading');
});
afterEach(() => vi.restoreAllMocks());

const ready = async (people = 3) => {
  await screen.findByRole('heading', { level: 2, name: 'Construction' });
  await screen.findByText(`People: ${people} added`, undefined, { timeout: 30000 });
  await waitFor(() => expect(screen.queryByText(/^(People|Costs|Crews|Equipment): checking…$/)).toBeNull(), { timeout: 30000 });
};
const crewsPart = () => screen.getByRole('region', { name: 'Crews' });
const crewList = () => within(crewsPart()).getByRole('list', { name: 'Crews' });
// The rows of the list (its own children: a crew's people are a list inside).
const rows = () => Array.from(crewList().children) as HTMLElement[];
const crewCard = (name: string) => within(crewsPart()).getByRole('listitem', { name });
const rowButton = (name: string) => crewCard(name).querySelector<HTMLButtonElement>(':scope > h3 > button')!;
const isOpen = (name: string) => rowButton(name).getAttribute('aria-expanded') === 'true';
const box = (name: string) => document.getElementById(rowButton(name).getAttribute('aria-controls')!)!;
const nameOf = (el: HTMLElement) =>
  (el.getAttribute('aria-labelledby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id)?.textContent ?? '')
    .join(' ');
const crewReads = () => w.sent().filter((s) => s.startsWith('GET /crews/'));
const alertsIn = (root: HTMLElement) => Array.from(root.querySelectorAll('[role="alert"]')).map((a) => a.textContent);
const newCrewButton = () => within(crewsPart()).getByRole('button', { name: NEW_CREW_BUTTON });

// ── B: the row ───────────────────────────────────────────────────────────────
describe('AM-549 B: each crew is one row, closed when the page opens', () => {
  it('the name, the foreman, how many, what an hour costs, and an arrow; nobody listed', async () => {
    renderSetup();
    await ready();
    expect(rows()).toHaveLength(2);
    const misc = crewCard('Misc Crew');
    expect(rowButton('Misc Crew')).toHaveAttribute('aria-expanded', 'false');
    expect(within(misc).getByText('Foreman: Dana Ruiz')).toBeInTheDocument();
    expect(within(misc).getByText('2 people')).toBeInTheDocument();
    expect(within(misc).getByText('$93.30 an hour')).toBeInTheDocument();
    expect(rowButton('Misc Crew').querySelector('svg[aria-hidden="true"]')).not.toBeNull();
    // Closed: no person listed, no box drawn.
    expect(within(misc).queryByText('Ben Clarke')).toBeNull();
    expect(within(misc).queryByText('Dana Ruiz')).toBeNull();
    expect(within(misc).queryByRole('list')).toBeNull();
    expect(box('Misc Crew')).toHaveAttribute('hidden');
    expect(box('Misc Crew')).toBeEmptyDOMElement();
    // A crew with nobody: no foreman yet, 0 people, no hour.
    const grading = crewCard('Grading');
    expect(within(grading).getByText('No foreman yet')).toBeInTheDocument();
    expect(within(grading).getByText('0 people')).toBeInTheDocument();
    expect(grading.textContent).not.toMatch(/\$|an hour/);
    expect(isOpen('Grading')).toBe(false);
  });

  it('"1 person" for a crew of one', async () => {
    const solo = seedPerson(org, { full_name: 'Ana Solo', phone: '+16045550104' });
    seedPersonRate(org, solo.id, '30.00');
    seedCrew(org, 'Solo', [[solo, 'foreman']]);
    renderSetup();
    await ready(4);
    expect(within(crewCard('Solo')).getByText('1 person')).toBeInTheDocument();
    expect(within(crewCard('Solo')).getByText('$30.00 an hour')).toBeInTheDocument();
  });

  it('the whole row is the button: a press opens it and the box of today shows; a second press closes it', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    const row = rowButton('Misc Crew');
    expect(row.closest('h3')).not.toBeNull();
    // The name, the foreman, the count and the hour are all inside the button.
    for (const words of ['Misc Crew', 'Foreman: Dana Ruiz', '2 people', '$93.30 an hour']) expect(row).toContainElement(within(row).getByText(words));
    await user.click(within(row).getByText('2 people'));
    expect(row).toHaveAttribute('aria-expanded', 'true');
    expect(box('Misc Crew')).not.toHaveAttribute('hidden');
    expect(within(box('Misc Crew')).getByText('Ben Clarke')).toBeVisible();
    await user.click(row);
    expect(row).toHaveAttribute('aria-expanded', 'false');
    expect(box('Misc Crew')).toHaveAttribute('hidden');
    expect(within(crewCard('Misc Crew')).queryByRole('button', { name: 'Take out of the crew Ben Clarke' })).toBeNull();
  });

  it('a name a screen reader can say, from the visible words, with no aria-label', async () => {
    renderSetup();
    await ready();
    expect(screen.getByRole('button', { name: 'Misc Crew Foreman: Dana Ruiz 2 people $93.30 an hour', expanded: false })).toBe(rowButton('Misc Crew'));
    expect(screen.getByRole('button', { name: 'Grading No foreman yet 0 people', expanded: false })).toBe(rowButton('Grading'));
    expect(nameOf(rowButton('Misc Crew'))).toBe('Misc Crew Foreman: Dana Ruiz 2 people $93.30 an hour');
    expect(rowButton('Misc Crew')).toHaveAttribute('aria-controls', box('Misc Crew').id);
    expect(crewsPart().querySelectorAll('[aria-label]').length).toBe(1); // the list's own "Crews"
    expect(crewList()).toHaveAttribute('aria-label', 'Crews');
  });

  it('the keyboard: Tab reaches the row, Enter opens it, Space closes it', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    // The list's order: Grading, then Misc Crew.
    rowButton('Grading').focus();
    await user.tab();
    expect(rowButton('Misc Crew')).toHaveFocus();
    await user.tab({ shift: true });
    expect(rowButton('Grading')).toHaveFocus();
    await user.tab();
    await user.keyboard('{Enter}');
    expect(isOpen('Misc Crew')).toBe(true);
    // The next stop is inside the open box.
    await user.tab();
    expect(screen.getByRole('button', { name: 'Take out of the crew Dana Ruiz' })).toHaveFocus();
    await user.tab({ shift: true });
    await user.keyboard(' ');
    expect(isOpen('Misc Crew')).toBe(false);
    expect(rowButton('Misc Crew')).toHaveFocus();
  });

  it('several may stand open', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Misc Crew'));
    await user.click(rowButton('Grading'));
    expect(isOpen('Misc Crew')).toBe(true);
    expect(isOpen('Grading')).toBe(true);
    expect(within(box('Grading')).getByText(EMPTY_CREW)).toBeVisible();
    expect(within(box('Misc Crew')).getByText('Ben Clarke')).toBeVisible();
  });

  it('a crew whose hour has no sum says so in the closed row, in amber, in the words of today; never a partial sum', async () => {
    seedCrew(org, 'Night', [[lee, 'labourer']]);
    renderSetup();
    await ready();
    const night = crewCard('Night');
    const words = within(night).getByText(NO_CREW_COST_YET);
    expect(rowButton('Night')).toContainElement(words);
    expect(words).toHaveClass('text-amber-700');
    expect(night.textContent).not.toMatch(/\$/);
    expect(nameOf(rowButton('Night'))).toBe(`Night No foreman yet 1 person ${NO_CREW_COST_YET}`);
    // The same words, in the box, unchanged.
    await userEvent.click(rowButton('Night'));
    expect(within(box('Night')).getByText(NO_CREW_COST_YET)).not.toHaveClass('text-amber-700');
  });
});

// ── B: 60 crews of 12 people ─────────────────────────────────────────────────
describe('AM-549 B: 60 crews of 12 people', () => {
  it('60 rows and no person named before a row is opened (but the foreman, as "Foreman: <name>")', async () => {
    const big = emptyOrg();
    w.stub.orgs['org-1'] = big;
    w.stub.listRates = true;
    const crews: StubPerson[][] = [];
    for (let c = 1; c <= 60; c += 1) {
      const people: StubPerson[] = [];
      for (let p = 1; p <= 12; p += 1) {
        const person = seedPerson(big, { full_name: `Worker C${String(c).padStart(2, '0')}-P${String(p).padStart(2, '0')}`, phone: '' });
        seedPersonRate(big, person.id, '40.00');
        people.push(person);
      }
      seedCrew(big, `Crew ${String(c).padStart(2, '0')}`, people.map((x, i) => [x, i === 0 ? 'foreman' : 'labourer'] as [StubPerson, string]));
      crews.push(people);
    }
    const user = userEvent.setup();
    renderSetup();
    await ready(720);
    expect(rows()).toHaveLength(60);
    expect(rows().every((li) => li.querySelector(':scope > h3 > button')!.getAttribute('aria-expanded') === 'false')).toBe(true);
    const text = crewsPart().textContent!;
    for (const people of crews) {
      expect(text).toContain(`Foreman: ${people[0].full_name}`);
      for (const p of people.slice(1)) expect(text).not.toContain(p.full_name);
    }
    expect(text.split('Foreman: Worker C01-P01').length).toBe(2);
    expect(within(crewCard('Crew 07')).getByText('12 people')).toBeInTheDocument();
    expect(within(crewCard('Crew 07')).getByText('$480.00 an hour')).toBeInTheDocument();
    expect(within(crewsPart()).queryAllByRole('button', { name: /^Take out of the crew/ })).toHaveLength(0);
    // One row opened: its twelve, nobody else's.
    await user.click(rowButton('Crew 07'));
    const list = within(box('Crew 07')).getByRole('list', { name: 'People in Crew 07' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(12);
    expect(within(crewsPart()).getAllByRole('button', { name: /^Take out of the crew/ })).toHaveLength(12);
    expect(crewsPart().textContent).not.toContain('Worker C08-P02');
  }, 120000);
});

// ── C: the open box ──────────────────────────────────────────────────────────
describe('AM-549 C: the open row holds the box of today', () => {
  it('the people with their role and "Take out of the crew", the large hour, Rename, Archive', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Misc Crew'));
    const b = box('Misc Crew');
    const people = within(b).getByRole('list', { name: 'People in Misc Crew' });
    expect(within(people).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('Dana Ruiz'),
      expect.stringContaining('Ben Clarke'),
    ]);
    expect(within(people).getByText(/^Foreman · since/)).toBeInTheDocument();
    expect(within(b).getByRole('button', { name: 'Take out of the crew Dana Ruiz' })).toBeInTheDocument();
    expect(within(b).getByRole('button', { name: 'Take out of the crew Ben Clarke' })).toBeInTheDocument();
    expect(within(b).getByText('An hour of this crew costs')).toBeInTheDocument();
    expect(within(b).getByText('$93.30')).toHaveClass('text-2xl');
    expect(within(b).getByRole('button', { name: 'Rename Misc Crew' })).toBeInTheDocument();
    expect(within(b).getByRole('button', { name: 'Archive Misc Crew' })).toBeInTheDocument();
  });

  it('who has no cost yet, each with his button', async () => {
    seedCrew(org, 'Night', [[lee, 'labourer']]);
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Night'));
    const b = box('Night');
    expect(within(b).getByText('No cost yet:')).toBeInTheDocument();
    await user.click(within(b).getByRole('button', { name: 'Add the cost of Lee Park' }));
    expect(within(screen.getByRole('form', { name: 'Edit Lee Park' })).getByLabelText('Cost per hour')).toHaveFocus();
  });

  it('"Nobody in this crew yet." with "Go to People"', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Grading'));
    const b = box('Grading');
    expect(within(b).getByText(EMPTY_CREW)).toBeInTheDocument();
    expect(within(b).getByText(EMPTY_CREW_HOW)).toBeInTheDocument();
    expect(within(b).getByRole('button', { name: GO_TO_PEOPLE })).toBeInTheDocument();
  });
});

// ── D: New crew ──────────────────────────────────────────────────────────────
describe('AM-549 D: "New crew" is the blue main button at the right of the heading', () => {
  it('in the heading row, after the heading: beside it from sm, under it on a phone; the main (blue) button', async () => {
    renderSetup();
    await ready();
    const button = newCrewButton();
    const heading = within(crewsPart()).getByRole('heading', { level: 2, name: 'Crews' });
    const headRow = heading.parentElement!;
    expect(headRow).toContainElement(button);
    expect(heading.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(headRow).toHaveClass('flex', 'flex-col', 'sm:flex-row', 'sm:justify-between');
    expect(button.className).toContain('bg-[var(--color-primary)]');
    expect(button.className).toContain('text-white');
    // Before the intro and the list: the first thing under the heading.
    expect(button.compareDocumentPosition(crewList()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a crew just made stands open; the button comes back and takes the focus', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(newCrewButton());
    const form = screen.getByRole('form', { name: NEW_CREW_BUTTON });
    expect(within(crewsPart()).queryByRole('button', { name: NEW_CREW_BUTTON })).toBeNull();
    await user.type(within(form).getByLabelText('Crew name'), 'Night');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(isOpen('Night')).toBe(true));
    expect(within(box('Night')).getByText(EMPTY_CREW)).toBeVisible();
    expect(isOpen('Misc Crew')).toBe(false);
    await waitFor(() => expect(newCrewButton()).toHaveFocus());
    await waitFor(() => expect(crewReads()).toHaveLength(2));
    expect(isOpen('Night')).toBe(true);
  });

  // CON-6R (con1d_review F-D1): a row opened before "New crew" stays open beside the new one.
  it('a row opened before "New crew" stays open; the new crew stands open too', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Misc Crew'));
    expect(isOpen('Misc Crew')).toBe(true);
    await user.click(newCrewButton());
    const form = screen.getByRole('form', { name: NEW_CREW_BUTTON });
    await user.type(within(form).getByLabelText('Crew name'), 'Night');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(isOpen('Night')).toBe(true));
    await waitFor(() => expect(crewReads()).toHaveLength(2));
    expect(isOpen('Misc Crew')).toBe(true);
    expect(within(box('Misc Crew')).getByText('Dana Ruiz')).toBeVisible();
    expect(isOpen('Grading')).toBe(false);
  });

  it('a lost answer: the crew found by the read stands open', async () => {
    w.answerNext('POST', (u) => u.endsWith('/crews/'), LOST);
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(newCrewButton());
    const form = screen.getByRole('form', { name: NEW_CREW_BUTTON });
    await user.type(within(form).getByLabelText('Crew name'), 'Night');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(isOpen('Night')).toBe(true));
  });

  it('saved, with no crew in the answer: the row opens when the list has it', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    // The server keeps it, and answers 201 with no body.
    seedCrew(org, 'Night');
    w.answerNext('POST', (u) => u.endsWith('/crews/'), { status: 201, data: '' });
    await user.click(newCrewButton());
    const form = screen.getByRole('form', { name: NEW_CREW_BUTTON });
    await user.type(within(form).getByLabelText('Crew name'), 'night ');
    await user.click(within(form).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(isOpen('Night')).toBe(true));
    expect(isOpen('Misc Crew')).toBe(false);
    expect(isOpen('Grading')).toBe(false);
    // And it closes like any other.
    await user.click(rowButton('Night'));
    expect(isOpen('Night')).toBe(false);
  });
});

// ── E: inside a crew ─────────────────────────────────────────────────────────
describe('AM-549 E: whatever speaks of something inside a crew opens its row first', () => {
  it('a take-out in an open row: done, the list read again, the row still open', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Misc Crew'));
    const before = crewReads().length;
    await user.click(screen.getByRole('button', { name: 'Take out of the crew Ben Clarke' }));
    const end = screen.getByRole('form', { name: 'Take out of the crew Ben Clarke' });
    await user.click(within(end).getByRole('button', { name: 'Take out of the crew' }));
    await waitFor(() => expect(crewReads().length).toBe(before + 1));
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Take out of the crew Ben Clarke' })).toBeNull());
    expect(isOpen('Misc Crew')).toBe(true);
    expect(within(box('Misc Crew')).getByRole('list', { name: 'People in Misc Crew' })).toBeVisible();
  });

  it('a take-out that failed while the row was closed: its answer opens the row, with the message', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Misc Crew'));
    await user.click(screen.getByRole('button', { name: 'Take out of the crew Ben Clarke' }));
    w.answerNext('PATCH', (u) => u.includes('/members/'), { status: 500, data: '<html>Server Error</html>' });
    const release = w.holdNext('PATCH', (u) => u.includes('/members/'));
    const end = screen.getByRole('form', { name: 'Take out of the crew Ben Clarke' });
    await user.click(within(end).getByRole('button', { name: 'Take out of the crew' }));
    await user.click(rowButton('Misc Crew'));
    expect(isOpen('Misc Crew')).toBe(false);
    await act(async () => release());
    await waitFor(() => expect(isOpen('Misc Crew')).toBe(true));
    expect(alertsIn(box('Misc Crew'))).toEqual(['Could not take this person out of the crew.']);
    expect(within(box('Misc Crew')).getByRole('form', { name: 'Take out of the crew Ben Clarke' })).toBeVisible();
  });

  it('a rename in an open row: the list read again, the row open under its new name', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Misc Crew'));
    await user.click(screen.getByRole('button', { name: 'Rename Misc Crew' }));
    const rename = screen.getByRole('form', { name: 'Rename Misc Crew' });
    await user.clear(within(rename).getByLabelText('Crew name'));
    await user.type(within(rename).getByLabelText('Crew name'), 'Paving');
    await user.click(within(rename).getByRole('button', { name: 'Save the name' }));
    await waitFor(() => expect(screen.getByRole('listitem', { name: 'Paving' })).toBeInTheDocument());
    expect(isOpen('Paving')).toBe(true);
    expect(within(box('Paving')).getByRole('button', { name: 'Rename Paving' })).toBeVisible();
  });

  it('a rename refused while the row was closed: the answer opens it, the message at the field', async () => {
    seedCrew(org, 'Paving');
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Misc Crew'));
    await user.click(screen.getByRole('button', { name: 'Rename Misc Crew' }));
    const rename = screen.getByRole('form', { name: 'Rename Misc Crew' });
    await user.clear(within(rename).getByLabelText('Crew name'));
    await user.type(within(rename).getByLabelText('Crew name'), 'Paving');
    const release = w.holdNext('PATCH', (u) => /\/crews\/[^/]+\/$/.test(u));
    await user.click(within(rename).getByRole('button', { name: 'Save the name' }));
    await user.click(rowButton('Misc Crew'));
    expect(isOpen('Misc Crew')).toBe(false);
    await act(async () => release());
    await waitFor(() => expect(isOpen('Misc Crew')).toBe(true));
    const field = within(box('Misc Crew')).getByLabelText('Crew name');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveValue('Paving');
  });

  it('an archive in an open row: the crew goes with the archived ones, still open, and says only who is in it', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Grading'));
    await user.click(screen.getByRole('button', { name: 'Archive Grading' }));
    await waitFor(() => expect(within(crewCard('Grading')).getByText('Archived')).toBeInTheDocument());
    expect(rows().map((li) => nameOf(li))).toEqual(['Misc Crew', 'Grading']);
    expect(isOpen('Grading')).toBe(true);
    expect(within(box('Grading')).getByText(EMPTY_CREW)).toBeVisible();
    expect(within(box('Grading')).queryByRole('button', { name: GO_TO_PEOPLE })).toBeNull();
    expect(within(box('Grading')).queryByRole('button', { name: 'Rename Grading' })).toBeNull();
  });

  it('an archive refused: the message stands in the open row', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Misc Crew'));
    await user.click(screen.getByRole('button', { name: 'Archive Misc Crew' }));
    await waitFor(() => expect(alertsIn(box('Misc Crew'))).toEqual(['End the memberships of this crew first.']));
    expect(isOpen('Misc Crew')).toBe(true);
  });

  it('"Go to People" and back: the row is still open, with the person put in it from the People part', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Grading'));
    await user.click(within(box('Grading')).getByRole('button', { name: GO_TO_PEOPLE }));
    expect(screen.getByRole('heading', { level: 2, name: 'People' })).toHaveFocus();
    const add = screen.getByRole('form', { name: 'Add a person' });
    await user.type(within(add).getByLabelText('Name'), 'Ari Cole');
    await user.selectOptions(within(add).getByLabelText('Crew'), 'Grading');
    await user.click(within(add).getByRole('button', { name: 'Add the person' }));
    await waitFor(() => expect(within(crewCard('Grading')).getByText('1 person')).toBeInTheDocument());
    expect(isOpen('Grading')).toBe(true);
    expect(within(box('Grading')).getByRole('list', { name: 'People in Grading' })).toHaveTextContent('Ari Cole');
    // Back by the progress card's link: the heading of Crews, the row open.
    await user.click(screen.getByRole('button', { name: /^Crews: / }));
    expect(screen.getByRole('heading', { level: 2, name: 'Crews' })).toHaveFocus();
    expect(isOpen('Grading')).toBe(true);
  });
});

describe('AM-549 E: an open row stays open when the list is read again', () => {
  it('a write in another crew reads the list again: the open row stays open, the closed one closed', async () => {
    seedCrew(org, 'Night');
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Misc Crew'));
    await user.click(rowButton('Night'));
    const before = crewReads().length;
    await user.click(screen.getByRole('button', { name: 'Archive Night' }));
    await waitFor(() => expect(crewReads().length).toBe(before + 1));
    await waitFor(() => expect(within(crewCard('Night')).getByText('Archived')).toBeInTheDocument());
    expect(isOpen('Misc Crew')).toBe(true);
    expect(isOpen('Grading')).toBe(false);
  });

  it('a failed read of the list, then "Try again": the rows come back as they stood', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Misc Crew'));
    w.answerNext('GET', (u) => u.endsWith('/crews/'), DROPPED);
    await user.click(rowButton('Grading'));
    await user.click(screen.getByRole('button', { name: 'Archive Grading' }));
    const tryAgain = await within(crewsPart()).findByRole('button', { name: 'Try again the list of crews' });
    expect(within(crewsPart()).queryByRole('list', { name: 'Crews' })).toBeNull();
    await user.click(tryAgain);
    await waitFor(() => expect(within(crewsPart()).getByRole('list', { name: 'Crews' })).toBeInTheDocument());
    expect(isOpen('Misc Crew')).toBe(true);
    expect(isOpen('Grading')).toBe(true);
    expect(within(box('Misc Crew')).getByRole('list', { name: 'People in Misc Crew' })).toBeVisible();
  });
});

describe('AM-549 E: a crew with a write under way or a message is not closed under the user\'s hands', () => {
  it('a rename under way while another crew reads the list again: the row, its form and the typed name stay', async () => {
    seedCrew(org, 'Night');
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Misc Crew'));
    await user.click(screen.getByRole('button', { name: 'Rename Misc Crew' }));
    const rename = screen.getByRole('form', { name: 'Rename Misc Crew' });
    await user.clear(within(rename).getByLabelText('Crew name'));
    await user.type(within(rename).getByLabelText('Crew name'), 'Paving');
    const release = w.holdNext('PATCH', (u) => /\/crews\/[^/]+\/$/.test(u));
    await user.click(within(rename).getByRole('button', { name: 'Save the name' }));
    // Another crew's write reads the list again while the rename is out.
    await user.click(rowButton('Night'));
    const before = crewReads().length;
    await user.click(screen.getByRole('button', { name: 'Archive Night' }));
    await waitFor(() => expect(crewReads().length).toBe(before + 1));
    // The server has the new name already; the row is the same row, open.
    expect(isOpen('Paving')).toBe(true);
    expect(within(screen.getByRole('form', { name: /^Rename / })).getByLabelText('Crew name')).toHaveValue('Paving');
    await act(async () => release());
    await waitFor(() => expect(screen.queryByRole('form', { name: /^Rename / })).toBeNull());
    expect(isOpen('Paving')).toBe(true);
  });

  it('a message in a row stays when the list is read again', async () => {
    seedCrew(org, 'Night');
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Misc Crew'));
    await user.click(screen.getByRole('button', { name: 'Archive Misc Crew' }));
    await waitFor(() => expect(alertsIn(box('Misc Crew'))).toEqual(['End the memberships of this crew first.']));
    await user.click(rowButton('Night'));
    const before = crewReads().length;
    await user.click(screen.getByRole('button', { name: 'Archive Night' }));
    await waitFor(() => expect(crewReads().length).toBe(before + 1));
    expect(isOpen('Misc Crew')).toBe(true);
    expect(alertsIn(box('Misc Crew'))).toEqual(['End the memberships of this crew first.']);
  });

  it('closed by the user and opened again: the message and the typed text are still there', async () => {
    const user = userEvent.setup();
    renderSetup();
    await ready();
    await user.click(rowButton('Misc Crew'));
    await user.click(screen.getByRole('button', { name: 'Archive Misc Crew' }));
    await waitFor(() => expect(alertsIn(box('Misc Crew'))).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Rename Misc Crew' }));
    await user.type(within(screen.getByRole('form', { name: 'Rename Misc Crew' })).getByLabelText('Crew name'), ' B');
    await user.click(rowButton('Misc Crew'));
    await user.click(rowButton('Misc Crew'));
    expect(alertsIn(box('Misc Crew'))).toEqual(['End the memberships of this crew first.']);
    expect(within(screen.getByRole('form', { name: 'Rename Misc Crew' })).getByLabelText('Crew name')).toHaveValue('Misc Crew B');
  });
});

// ── F: order and archived crews ──────────────────────────────────────────────
describe('AM-549 F: the order and the archived crews of today', () => {
  it('the active crews in the order of the list, then the archived ones; an archived row says so', async () => {
    const old = seedCrew(org, 'Asphalt');
    old.active = false;
    seedCrew(org, 'Bridge');
    renderSetup();
    await ready();
    expect(rows().map((li) => nameOf(li))).toEqual(['Bridge', 'Grading', 'Misc Crew', 'Asphalt']);
    expect(within(crewCard('Asphalt')).getByText('Archived')).toBeInTheDocument();
    expect(nameOf(rowButton('Asphalt'))).toBe('Asphalt Archived No foreman yet 0 people');
    await userEvent.click(rowButton('Asphalt'));
    expect(within(box('Asphalt')).getByText(EMPTY_CREW)).toBeVisible();
    expect(within(box('Asphalt')).queryByText(EMPTY_CREW_HOW)).toBeNull();
    expect(within(box('Asphalt')).queryByRole('button', { name: 'Archive Asphalt' })).toBeNull();
  });
});

// ── A phone's width (320 and 375 px): jsdom has no layout, so the contract ──
// is in the classes; the widths are measured in Chrome (report).
describe('AM-549 B: on a phone the row takes two lines, nothing cut', () => {
  const LONG_CREW = 'Northshore Underground Utilities and Storm Sewer Replacement Crew Number Two';
  const LONG_NAME = 'Maximiliana Alexandra Featherstonehaugh-Worthington';

  it('the name on the first line, the rest on the second, below the wide container; long names whole', async () => {
    const max = seedPerson(org, { full_name: LONG_NAME, phone: '' });
    seedPersonRate(org, max.id, '1234.56');
    seedCrew(org, LONG_CREW, [[max, 'foreman']]);
    renderSetup();
    await ready(4);
    const row = rowButton(LONG_CREW);
    expect(crewList()).toHaveClass('@container');
    // Line 1: the name, how many, the arrow (a grid of three); line 2, the
    // whole width: the foreman and the hour. One line from @xl, where line 2
    // gives its parts to the row.
    expect(row).toHaveClass('grid', 'grid-cols-[minmax(0,1fr)_auto_auto]', '@xl:flex');
    const [name, count, arrow, second] = Array.from(row.children) as HTMLElement[];
    expect(row.children).toHaveLength(4);
    expect(name).toHaveTextContent(LONG_CREW);
    expect(name).toHaveClass('min-w-0', '@xl:flex-1');
    expect(count).toHaveTextContent('1 person');
    expect(arrow.tagName.toLowerCase()).toBe('svg');
    expect(second).toHaveTextContent(`Foreman: ${LONG_NAME}$1,234.56 an hour`);
    expect(second).toHaveClass('col-span-3', 'flex-wrap', '@xl:contents');
    expect(within(second).getByText('$1,234.56 an hour')).toHaveClass('whitespace-nowrap');
    // Nothing cut: no truncation, no clipping, words may break anywhere.
    for (const el of [crewsPart(), ...Array.from(crewsPart().querySelectorAll<HTMLElement>('*'))]) {
      const cls = el.getAttribute('class') ?? '';
      expect(cls).not.toMatch(/\btruncate\b|text-ellipsis|line-clamp|overflow-x-hidden/);
    }
    expect(within(row).getByText(LONG_CREW)).toHaveClass('[overflow-wrap:anywhere]');
    expect(within(row).getByText(`Foreman: ${LONG_NAME}`)).toHaveClass('[overflow-wrap:anywhere]');
    expect(within(row).getByText(`Foreman: ${LONG_NAME}`)).not.toHaveClass('whitespace-nowrap');
    expect(nameOf(row)).toBe(`${LONG_CREW} Foreman: ${LONG_NAME} 1 person $1,234.56 an hour`);
  });

  it('the amber words wrap too', async () => {
    seedCrew(org, 'Night', [[lee, 'labourer']]);
    renderSetup();
    await ready();
    const words = within(crewCard('Night')).getByText(NO_CREW_COST_YET);
    // On the second line, the whole width, after the foreman.
    expect(words.parentElement).toHaveClass('col-span-3');
    expect(words.parentElement).toHaveTextContent(`No foreman yet${NO_CREW_COST_YET}`);
    expect(words).toHaveClass('[overflow-wrap:anywhere]');
    expect(words).not.toHaveClass('whitespace-nowrap');
  });
});

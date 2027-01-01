// CON-14d commit 3 (AM-527 E, AM-535 S-3): an owner without a superintendent
// or a project manager is both; the project manager's price tick goes and the
// key is in no request; an emptied Start in the acceptance stops before the
// press. Every answer from the stand-ins (jobsStub.ts copies con4's answers).
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import { type StubJob } from '@/test/jobsStub';
import { type StubEstimate } from '@/test/estimatesStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

const BOTH = 'You are the superintendent and the project manager.';
const SUPER_ONLY = 'You are the superintendent.';
const PM_ONLY = 'You are the project manager.';
const ADD = 'Add somebody';
const PEOPLE = '/settings?tab=construction';
const CLIENT = 'c11e0000-0000-4000-8000-0000000000cc';

let w: JobWired;
let maple: ReturnType<typeof seedMapleJob>;

beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireJobs(mock, () => h.org.activeOrgId);
  maple = seedMapleJob(w, 'org-1');
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const settle = (ms = 30) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const acceptCalls = () => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith('/accept/'));
const openForm = async (est: StubEstimate = maple.e) => {
  const view = renderJobs({ path: `/accounting/estimates/${est.id}?accept=1` });
  await screen.findByRole('button', { name: 'Open the job' });
  await settle();
  return view;
};
const openButton = () => screen.getByRole('button', { name: 'Open the job' });
const setDate = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const choose = (label: string, optionText: string | RegExp, scope: HTMLElement = document.body) => {
  const select = within(scope).getByRole('combobox', { name: label }) as HTMLSelectElement;
  const option = within(select).getByRole('option', { name: optionText }) as HTMLOptionElement;
  fireEvent.change(select, { target: { value: option.value } });
};
const optionsOf = (label: string, scope: HTMLElement = document.body) =>
  within(within(scope).getByRole('combobox', { name: label })).getAllByRole('option').map((o) => o.textContent);
const fillMaple = async () => {
  fireEvent.click(screen.getByRole('radio', { name: 'Signed estimate' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add Harbourview Property Group as a customer' }));
  await screen.findByText('Harbourview Property Group is added to your customers.');
  setDate('Start', '2027-01-04');
  choose('Crew', /^Crew 1/);
};
// What the owner is told about the two roles, and the link with it.
const roleLines = (scope: HTMLElement = document.body) =>
  [BOTH, SUPER_ONLY, PM_ONLY].filter((t) => within(scope).queryAllByText(t).length > 0);
const addLinks = (scope: HTMLElement = document.body) => within(scope).queryAllByRole('link', { name: ADD }).map((a) => a.getAttribute('href'));
const field = (label: string, scope: HTMLElement = document.body) => within(scope).queryByRole('combobox', { name: label });
// AM-536 A 1: the line stands where its missing field would stand. A field's
// place is its wrapper in the grid.
const placeOf = (label: string, scope: HTMLElement = document.body) => field(label, scope)!.closest('.min-w-0') as HTMLElement;
const lineOf = (words: string, scope: HTMLElement = document.body) => within(scope).getByText(words);

// A job accepted at the server (the client added as a customer first).
const accept = (over: Record<string, unknown> = {}): StubJob => {
  w.es.of('org-1').clients.push({ id: CLIENT, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
  const res = w.js.accept(maple.e.id, {
    version_no: maple.e.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
    start_date: '2026-12-01', crew_id: maple.crew!.id, foreman_id: maple.dave!.id, superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id, ...over,
  });
  expect(res.status).toBe(201);
  return w.js.of('org-1').jobs.at(-1)!;
};
const openProject = async (job: StubJob) => {
  renderJobs({ path: `/accounting/projects/${job.project.id}` });
  await findJobHeading(job.job_number);
  openRow("Crew and foreman's link"); // CON-7U: the part stands in this row
};
// CON-7U (AM-550 C 1): the job's heading is its name (h1).
const part = () => screen.getByRole('heading', { level: 1 }).closest('section') as HTMLElement;
const dd = (term: string) => within(part()).getByText(term, { selector: 'dt' }).nextElementSibling!.textContent;
const openChange = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  const form = await screen.findByRole('form', { name: 'Change the people and the dates' });
  await waitFor(() => expect(within(form).getAllByRole('option', { name: /^Crew 1/ }).length).toBeGreaterThan(0));
  await settle();
  return form;
};

describe('the acceptance: who has the two roles', () => {
  it('both roles held: both fields, "You" first; no line, no link', async () => {
    await openForm();
    expect(optionsOf('Superintendent')).toEqual(['You', 'Sue Super']);
    expect(optionsOf('Project manager')).toEqual(['You', 'Pat Manager']);
    expect(roleLines()).toEqual([]);
    expect(addLinks()).toEqual([]);
  });

  it('only a superintendent: his field; for the other role "You are the project manager." with "Add somebody"', async () => {
    maple.pat!.office_roles = [];
    await openForm();
    expect(optionsOf('Superintendent')).toEqual(['You', 'Sue Super']);
    expect(field('Project manager')).toBeNull();
    expect(roleLines()).toEqual([PM_ONLY]);
    expect(addLinks()).toEqual([PEOPLE]);
    // In the project manager's place: right after the superintendent's field, last.
    expect(placeOf('Superintendent').nextElementSibling).toBe(lineOf(PM_ONLY));
    expect(lineOf(PM_ONLY).nextElementSibling).toBeNull();
  });

  it('only a project manager: his field; for the other role "You are the superintendent." with "Add somebody"', async () => {
    maple.sue!.office_roles = [];
    await openForm();
    expect(field('Superintendent')).toBeNull();
    expect(optionsOf('Project manager')).toEqual(['You', 'Pat Manager']);
    expect(roleLines()).toEqual([SUPER_ONLY]);
    expect(addLinks()).toEqual([PEOPLE]);
    // In the superintendent's place: after the foreman's field, before the project manager's.
    expect(lineOf(SUPER_ONLY).previousElementSibling).toBe(placeOf('Foreman'));
    expect(lineOf(SUPER_ONLY).nextElementSibling).toBe(placeOf('Project manager'));
  });

  it('people with the roles who are no longer active count for nothing: the one line', async () => {
    maple.sue!.active = false;
    maple.pat!.active = false;
    await openForm();
    expect(field('Superintendent')).toBeNull();
    expect(field('Project manager')).toBeNull();
    expect(roleLines()).toEqual([BOTH]);
    expect(addLinks()).toEqual([PEOPLE]);
    // In the place of both fields: after the foreman's field, last.
    expect(lineOf(BOTH).previousElementSibling).toBe(placeOf('Foreman'));
    expect(lineOf(BOTH).nextElementSibling).toBeNull();
  });

  it('nothing is said about the roles until the people are read', async () => {
    maple.sue!.office_roles = [];
    maple.pat!.office_roles = [];
    const release = w.holdNext('GET', (u) => u.includes('/construction/persons/'));
    renderJobs({ path: `/accounting/estimates/${maple.e.id}?accept=1` });
    await screen.findByRole('button', { name: 'Open the job' });
    await settle();
    expect(roleLines()).toEqual([]);
    expect(field('Superintendent')).toBeNull();
    release();
    await waitFor(() => expect(roleLines()).toEqual([BOTH]));
  });

  it('pm_sees_prices is in no request, with or without a project manager', async () => {
    await openForm();
    await fillMaple();
    choose('Project manager', 'Pat Manager');
    // Whatever the screen offers about prices is ticked: nothing may carry it.
    for (const box of screen.queryAllByRole('checkbox', { name: /price/i })) fireEvent.click(box);
    fireEvent.click(openButton());
    await screen.findByText('Job 26-001 is open.');
    expect(acceptCalls()).toHaveLength(1);
    expect(acceptCalls()[0].body).toMatchObject({ project_manager_id: maple.pat!.id });
    for (const c of w.configs()) expect(JSON.stringify(c.body ?? null)).not.toContain('pm_sees_prices');
  });
});

describe('the acceptance: an emptied Start', () => {
  it('stops before the press, with the words of Change, at the field', async () => {
    await openForm();
    await fillMaple();
    setDate('Start', '');
    fireEvent.click(openButton());
    await screen.findByText('The start date is required.');
    expect(document.activeElement).toBe(screen.getByLabelText('Start'));
    await settle();
    expect(acceptCalls()).toHaveLength(0);
  });

  it('also when the estimate gave a planned start: the emptied field is not left to the server', async () => {
    maple.e.versions.find((v) => v.status === 'current')!.answer.planned_start = '2027-01-11';
    await openForm();
    const start = screen.getByLabelText('Start') as HTMLInputElement;
    expect(start.value).toBe('2027-01-11');
    expect(start.required).toBe(true);
    await fillMaple();
    setDate('Start', '');
    fireEvent.click(openButton());
    await screen.findByText('The start date is required.');
    await settle();
    expect(acceptCalls()).toHaveLength(0);
  });
});

describe("the job's page and its Change", () => {
  it('"You" where nobody holds the two roles; the dash stays for the foreman; no price tick', async () => {
    const job = accept({ superintendent_id: null, project_manager_id: null, crew_id: null, foreman_id: null });
    await openProject(job);
    expect(dd('Superintendent')).toBe('You');
    expect(dd('Project manager')).toBe('You');
    expect(dd('Foreman')).toBe('—');
    expect(within(part()).queryByText('The project manager may see prices')).toBeNull();
  });

  it('the people named when they hold the roles; no price tick', async () => {
    const job = accept();
    await openProject(job);
    expect(dd('Superintendent')).toContain('Sue Super');
    expect(dd('Project manager')).toContain('Pat Manager');
    expect(within(part()).queryByText('The project manager may see prices')).toBeNull();
  });

  it('Change: a role held on this job stays shown when its person is no longer active', async () => {
    const job = accept();
    maple.sue!.active = false;
    maple.pat!.active = false;
    await openProject(job);
    const form = await openChange();
    expect((field('Superintendent', form) as HTMLSelectElement).value).toBe(maple.sue!.id);
    expect(optionsOf('Superintendent', form)).toEqual(['You', 'Sue Super']);
    expect(optionsOf('Project manager', form)).toEqual(['You', 'Pat Manager']);
    expect(roleLines(form)).toEqual([]);
    // Choosing "You" keeps the field there while the form is open.
    choose('Superintendent', 'You', form);
    expect(field('Superintendent', form)).not.toBeNull();
  });

  it('Change: no project manager on the job and none active: the line for that role; nothing about prices is sent', async () => {
    maple.pat!.office_roles = [];
    const job = accept({ project_manager_id: null });
    await openProject(job);
    const form = await openChange();
    expect(field('Project manager', form)).toBeNull();
    expect(roleLines(form)).toEqual([PM_ONLY]);
    expect(addLinks(form)).toEqual([PEOPLE]);
    expect(placeOf('Superintendent', form).nextElementSibling).toBe(lineOf(PM_ONLY, form));
    choose('Superintendent', 'You', form);
    fireEvent.click(within(form).getByRole('button', { name: 'Save the changes' }));
    await screen.findByText('The changes are saved.');
    const patches = w.configs().filter((c) => c.method === 'PATCH');
    expect(patches.map((c) => c.body)).toEqual([{ superintendent_id: null }]);
    for (const c of w.configs()) expect(JSON.stringify(c.body ?? null)).not.toContain('pm_sees_prices');
  });
});

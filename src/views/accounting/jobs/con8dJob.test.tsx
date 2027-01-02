// CON-8d, AM-591 A 8: the job's own form and two people at once. Before it, the
// form of one went over the dates of the other without a word. The form says
// what it was opened on (`seen`, when the server gives it); changed since, it
// is refused, says what the job is now, and the next "Save" is on top of that.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';
import { seedCrew, seedPerson } from '@/test/constructionStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

const WORDS = 'Someone changed this in the meantime. Nothing was stored.';
const CLIENT = 'c11e0000-0000-4000-8000-0000000000cc';
const mock = api as unknown as ApiMock;
let w: JobWired;
let maple: ReturnType<typeof seedMapleJob>;
let job: StubJob;
let crew2: ReturnType<typeof seedCrew>;
let lee: ReturnType<typeof seedPerson>;
beforeEach(() => {
  h.org = { activeOrgId: 'org-1', activeRole: 'owner' };
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireJobs(mock, () => h.org.activeOrgId);
  maple = seedMapleJob(w, 'org-1');
  w.es.of('org-1').clients.push({ id: CLIENT, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
  lee = seedPerson(w.cs.orgs['org-1'], { id: '1ee00000-0000-4000-8000-000000000009', full_name: 'Lee Foreman', email: 'lee@maple.example' });
  crew2 = seedCrew(w.cs.orgs['org-1'], 'Crew 2', [[lee, 'foreman']]);
  w.cs.orgs['org-1'].members.filter((m) => m.crew === crew2.id).forEach((m) => (m.crew = 'c7e00000-0000-4000-8000-000000000010'));
  crew2.id = 'c7e00000-0000-4000-8000-000000000010';
  const res = w.js.accept(maple.e.id, {
    version_no: maple.e.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
    start_date: '2027-01-11', finish_date: '2027-01-22', crew_id: maple.crew!.id, foreman_id: maple.dave!.id,
  });
  expect(res.status).toBe(201);
  job = w.js.of('org-1').jobs.at(-1)!;
  w.js.scheduled = true;
});

const form = () => screen.getByRole('form', { name: 'Change the people and the dates' });
const open = async () => {
  renderJobs({ path: `/accounting/projects/${job.project.id}` });
  await findJobHeading(job.job_number);
  openRow("Crew and foreman's link");
  fireEvent.click(screen.getByRole('button', { name: 'Change' }));
  await waitFor(() => expect(within(form()).getAllByRole('option', { name: /^Crew 2/ }).length).toBe(1));
};
const type = (label: string, value: string) => act(async () => void fireEvent.change(within(form()).getByLabelText(label), { target: { value } }));
const value = (label: string) => (within(form()).getByLabelText(label) as HTMLInputElement).value;
const save = () => act(async () => void fireEvent.click(within(form()).getByRole('button', { name: 'Save the changes' })));
const sent = () => w.configs().filter((c) => c.method === 'PATCH').map((c) => c.body as Record<string, unknown>);
// The job comes in again while the form is open, by another part of the page.
const readAgain = async () => {
  await act(async () => void fireEvent.click(screen.getByRole('button', { name: /^Send the job (by e-mail|to )/ })));
  await waitFor(() => expect(w.js.of('org-1').emails.length).toBeGreaterThan(1));
};
const mistake = () => w.answerNext('PATCH', (u) => u.includes('/construction/jobs/'), { status: 400, data: { code: 'invalid_job', detail: 'The job has problems.', problems: [{ place: 'job', field: 'finish_date', code: 'x', detail: 'His own mistake.' }] } });
const said = () => waitFor(() => expect(form()).toHaveTextContent(WORDS));
const saved = () => screen.findByText('The changes are saved.');

describe('the other one changed the job while the form was open', () => {
  const ways = [
    ['a quiet read', true, false],
    ['a quiet read, after his own mistake', true, true],
    ['the server\'s answer', false, false],
    ['the server\'s answer, after his own mistake', false, true],
  ] as const;
  it.each(ways)('the finish, by %s: refused, what it is now, what he typed stays, then on top of it', async (_, quiet, first400) => {
    await open();
    await type('Finish', '2027-01-27');
    if (first400) {
      mistake();
      await save();
      await waitFor(() => expect(form()).toHaveTextContent('His own mistake.'));
    }
    Object.assign(job, { start_date: '2027-01-12', finish_date: '2027-02-12' });
    if (quiet) await readAgain();
    await save();
    await said();
    expect([job.start_date, job.finish_date]).toEqual(['2027-01-12', '2027-02-12']);
    expect(form()).toHaveTextContent('Now: Tue Jan 12 to Fri Feb 12, Crew 1, Dave Miller');
    expect([value('Start'), value('Finish')]).toEqual(['2027-01-12', '2027-01-27']);
    await save();
    await saved();
    expect(sent().at(-1)).toEqual({ finish_date: '2027-01-27', seen: expect.any(String) });
    expect(sent().at(-1)!.seen).not.toBe(sent()[0].seen);
    expect([job.start_date, job.finish_date]).toEqual(['2027-01-12', '2027-01-27']);
  });
  it('the crew and its foreman: shown, and not sent back by his new finish', async () => {
    await open();
    await type('Finish', '2027-01-27');
    Object.assign(job, { crew_id: crew2.id, foreman_id: lee.id });
    await save();
    await said();
    expect(form()).toHaveTextContent('Now: Mon Jan 11 to Fri Jan 22, Crew 2, Lee Foreman');
    expect([value('Crew'), value('Foreman')]).toEqual([crew2.id, lee.id]);
    await save();
    await saved();
    expect(sent().at(-1)).toEqual({ finish_date: '2027-01-27', seen: expect.any(String) });
    expect(job.crew_id).toBe(crew2.id);
  });
  it('he chose another crew: his crew and his foreman stay', async () => {
    await open();
    await type('Crew', crew2.id);
    await type('Foreman', lee.id);
    Object.assign(job, { finish_date: '2027-02-12' });
    await save();
    await said();
    expect([value('Crew'), value('Foreman'), value('Finish')]).toEqual([crew2.id, lee.id, '2027-02-12']);
    await save();
    await saved();
    expect(sent().at(-1)).toEqual({ crew_id: crew2.id, foreman_id: lee.id, seen: expect.any(String) });
  });
  it('the sentence and what it is now take the focus: they are seen on a phone too', async () => {
    await open();
    await type('Finish', '2027-01-27');
    Object.assign(job, { finish_date: '2027-02-12' });
    await save();
    await said();
    await waitFor(() => expect(document.activeElement).toHaveTextContent(`${WORDS}Now: Mon Jan 11 to Fri Feb 12`));
  });
  it('the job cannot be read again: he was not shown it, so the next "Save" is refused too', async () => {
    await open();
    await type('Finish', '2027-01-27');
    Object.assign(job, { finish_date: '2027-02-12' });
    w.answerNext('GET', (u) => u.endsWith(`/construction/jobs/${job.id}/`), { status: 500, data: '' });
    await save();
    await said();
    expect(form()).not.toHaveTextContent('Now:');
    await save();
    await waitFor(() => expect(form()).toHaveTextContent('Now: Mon Jan 11 to Fri Feb 12'));
    expect(job.finish_date).toBe('2027-02-12');
  });
  it('he leaves the form: the page shows what it is now', async () => {
    await open();
    await type('Finish', '2027-01-27');
    Object.assign(job, { finish_date: '2027-02-12' });
    await save();
    await said();
    fireEvent.click(within(form()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Change the people and the dates' })).toBeNull());
    expect(screen.getByText('Finish').parentElement).toHaveTextContent(/Feb(ruary)? 12/);
  });
  it('the job was closed: it says so (A 12), and nothing is stored', async () => {
    await open();
    await type('Finish', '2027-01-27');
    Object.assign(job, { status: 'closed', close_reason: 'finished', closed_on: '2027-01-11' });
    await save();
    await screen.findByText(`${w.js.ownerJob('org-1', job).job_name} was closed. Nothing was stored.`);
    expect(job.finish_date).toBe('2027-01-22');
  });
});

describe('when `seen` is sent', () => {
  it('not with the client\'s PO number alone: nothing of the schedule', async () => {
    await open();
    await type('PO number', 'PO-9');
    Object.assign(job, { finish_date: '2027-02-12' });
    await save();
    await saved();
    expect(sent()).toEqual([{ client_po: 'PO-9' }]);
  });
  it('a server that does not give it: as before, nothing of it is sent', async () => {
    w.js.scheduled = false;
    await open();
    await type('Finish', '2027-01-27');
    await save();
    await saved();
    expect(sent()).toEqual([{ finish_date: '2027-01-27' }]);
  });
});

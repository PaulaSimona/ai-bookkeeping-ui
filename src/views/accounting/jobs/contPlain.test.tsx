// CON-T (AM-585 B 4–7): Paula's words, the planned start in words with "Check
// this date.", a PO number that begins with PO, and "Edit" in the list of
// Projects for a project of a job.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { DROPPED, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';
import type { StubEstimate } from '@/test/estimatesStub';
import { itemsFact } from './texts';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

const OAK_ID = '0a000000-0000-4000-8000-000000000001';
let w: JobWired;
let maple: ReturnType<typeof seedMapleJob>;
let e: StubEstimate;
beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireJobs(mock, () => h.org.activeOrgId);
  maple = seedMapleJob(w, 'org-1');
  e = maple.e;
  w.es.of('org-1').clients.push({ id: OAK_ID, name: 'Oak Ave Owner', is_client: true, archived: false } as never);
});
const settle = (ms = 30) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const terms = (planned: string | null, estimate = '2026-12-27') => {
  Object.assign(e.versions[0].answer, { planned_start: planned, estimate_date: estimate });
  e.versions[0].estimate_date = estimate;
};
const openPage = async (accept = false) => {
  const view = renderJobs({ path: `/accounting/estimates/${e.id}${accept ? '?accept=1' : ''}` });
  await screen.findByRole('heading', { level: 1, name: e.job_name });
  await screen.findByRole('heading', { name: 'Items' });
  await settle();
  return view;
};

describe('the words of the forms and of the estimate\'s page (B 4)', () => {
  const labels = (form: HTMLElement) => [...form.querySelectorAll('label')].map((l) => l.textContent);
  const WORDS = ['Project name', 'Client', "Client's name", 'Contact', 'Project address', 'Estimator'];
  it('"New estimate": Project name, Project address, and the new client typed in the next field', async () => {
    renderJobs({ path: '/accounting/estimates' });
    fireEvent.click(await screen.findByRole('button', { name: 'New estimate' }));
    const form = screen.getByRole('form', { name: 'New estimate' });
    const client = within(form).getByRole('combobox', { name: 'Client' }) as HTMLSelectElement;
    const typed = await within(form).findByRole('option', { name: 'New client: type the name in the next field' });
    fireEvent.change(client, { target: { value: (typed as HTMLOptionElement).value } });
    expect(labels(form)).toEqual(WORDS);
  });

  it('"Change the details" has the same words; the estimate\'s page says "Project address"', async () => {
    await openPage();
    expect(screen.getByText('1480 Maple St, Burnaby').previousElementSibling?.textContent).toBe('Project address');
    fireEvent.click(screen.getByRole('button', { name: 'Change the details' }));
    expect(labels(screen.getByRole('form', { name: 'The details of the estimate' }))).toEqual(WORDS);
  });

  it('an emptied name in both forms: "Give the project a name." (AM-588 B 5)', async () => {
    const view = renderJobs({ path: '/accounting/estimates' });
    fireEvent.click(await screen.findByRole('button', { name: 'New estimate' }));
    fireEvent.click(screen.getByRole('button', { name: 'Create and download the template' }));
    expect(await screen.findByText('Give the project a name.')).toBeTruthy();
    view.unmount();
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Change the details' }));
    fireEvent.change(screen.getByLabelText('Project name'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save the details' }));
    expect(await screen.findByText('Give the project a name.')).toBeTruthy();
  });

  it('a typed name with a link to another customer: "Change the details" shows the name the page shows; another field saved leaves the client alone', async () => {
    e.client_id = OAK_ID;
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Change the details' }));
    const form = screen.getByRole('form', { name: 'The details of the estimate' });
    await within(form).findByRole('option', { name: 'Oak Ave Owner' });
    expect((within(form).getByLabelText("Client's name") as HTMLInputElement).value).toBe('Harbourview Property Group');
    const save = within(form).getByRole('button', { name: 'Save the details' });
    expect(save.getAttribute('aria-disabled')).toBe('true');
    fireEvent.change(within(form).getByLabelText('Contact'), { target: { value: 'Mia Chen' } });
    fireEvent.click(save);
    await screen.findByText('The details are saved.');
    expect(w.configs().filter((c) => c.method === 'PATCH').map((c) => c.body)).toEqual([{ client_contact: 'Mia Chen' }]);
  });

  it('that name changed: the old link goes with it; a customer chosen: the typed name goes', async () => {
    e.client_id = OAK_ID;
    await openPage();
    fireEvent.click(screen.getByRole('button', { name: 'Change the details' }));
    fireEvent.change(screen.getByLabelText("Client's name"), { target: { value: 'Cedar Ridge Homes' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save the details' }));
    await screen.findByText('The details are saved.');
    expect(w.configs().filter((c) => c.method === 'PATCH').at(-1)!.body).toEqual({ client_id: null, client_name: 'Cedar Ridge Homes' });
    e.client_id = OAK_ID;
    fireEvent.click(screen.getByRole('button', { name: 'Change the details' }));
    await screen.findByRole('option', { name: 'Oak Ave Owner' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Client' }), { target: { value: OAK_ID } });
    fireEvent.click(screen.getByRole('button', { name: 'Save the details' }));
    await waitFor(() => expect(w.configs().filter((c) => c.method === 'PATCH').at(-1)!.body).toEqual({ client_id: OAK_ID, client_name: '' }));
  });
});

describe('the planned start (B 5)', () => {
  const line = () => screen.queryByText(/^Planned start: /)?.textContent ?? null;
  it.each([
    ['2027-01-01', '2026-12-27', 'Planned start: January 1, 2027'],
    ['2026-12-27', '2026-12-27', 'Planned start: December 27, 2026'],
    ['2026-12-26', '2026-12-27', 'Planned start: December 26, 2026 Check this date.'],
    ['2027-12-27', '2026-12-27', 'Planned start: December 27, 2027'],
    ['2027-12-28', '2026-12-27', 'Planned start: December 28, 2027 Check this date.'],
    ['2029-02-28', '2028-02-29', 'Planned start: February 28, 2029'],
    ['2029-03-01', '2028-02-29', 'Planned start: March 1, 2029 Check this date.'],
    [null, '2026-12-27', null],
    // AM-588 B 6: the day and the month changed over.
    ['2027-04-01', '2027-01-01', 'Planned start: April 1, 2027 Check this date. Did you mean January 4, 2027?'],
    ['2027-04-01', '2027-01-04', 'Planned start: April 1, 2027 Check this date. Did you mean January 4, 2027?'],
    ['2027-04-01', '2027-01-05', 'Planned start: April 1, 2027'],
    ['2027-04-01', '2027-03-10', 'Planned start: April 1, 2027'],
    ['2027-04-13', '2027-01-01', 'Planned start: April 13, 2027'],
    ['2027-04-04', '2027-01-01', 'Planned start: April 4, 2027'],
    // Changed over: March 5. 60 days after January 4, 61 after January 3.
    ['2027-05-03', '2027-01-04', 'Planned start: May 3, 2027 Check this date. Did you mean March 5, 2027?'],
    ['2027-05-03', '2027-01-03', 'Planned start: May 3, 2027'],
    // Shown: March 2, 60 days after January 1, 61 after December 31.
    ['2027-03-02', '2027-01-01', 'Planned start: March 2, 2027'],
    ['2027-03-02', '2026-12-31', 'Planned start: March 2, 2027 Check this date. Did you mean February 3, 2027?'],
    // More than a year after, and changed over in the 60 days.
    ['2027-12-01', '2026-11-30', 'Planned start: December 1, 2027 Check this date. Did you mean January 12, 2027?'],
  ])('start %s, estimate of %s: %s', async (planned, estimate, said) => {
    terms(planned, estimate);
    await openPage();
    expect(line()).toBe(said);
  });

  it('the acceptance says the same under Start and Finish, as they are typed', async () => {
    terms('2026-12-01');
    await openPage(true);
    const under = (label: string) => {
      const field = screen.getByLabelText(label);
      return document.getElementById((field.getAttribute('aria-describedby') ?? '').split(' ').at(-1)!)?.textContent ?? null;
    };
    const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    expect(under('Start')).toBe('December 1, 2026 Check this date.');
    expect(under('Finish')).toBe('Optional.');
    type('Start', '2027-01-04');
    expect(under('Start')).toBe('January 4, 2027');
    type('Finish', '2028-01-04');
    expect(under('Finish')).toBe('January 4, 2028 Check this date.');
    type('Finish', '2027-02-26');
    expect(under('Finish')).toBe('February 26, 2027');
    type('Start', '2027-04-01');
    expect(under('Start')).toBe('April 1, 2027 Check this date. Did you mean January 4, 2027?');
    type('Start', '');
    expect(screen.getByLabelText('Start').getAttribute('aria-describedby')).toBeNull();
  });
});

describe('the client\'s PO number (B 6, as A 4)', () => {
  it.each([
    ['PO-77', 'PO-77'], ['po 77', 'po 77'], ['Po.77', 'Po.77'], ['PO#77', 'PO#77'], ['PO77', 'PO77'], ['pO-7', 'pO-7'],
    ['77', 'PO 77'], ['4500-17', 'PO 4500-17'], ['Portland 12', 'PO Portland 12'], ['P0-1', 'PO P0-1'], ['PO', 'PO'], ['X PO-1', 'PO X PO-1'],
    // AM-588 A 2, B 5: PO, P.O., P.O and P/O in any case, and then no letter.
    ['P.O. 77', 'P.O. 77'], ['P.O.77', 'P.O.77'], ['P.O 77', 'P.O 77'], ['P.O-77', 'P.O-77'], ['P/O 77', 'P/O 77'], ['p.o. 77', 'p.o. 77'], ['p/o#77', 'p/o#77'], ['P/O77', 'P/O77'],
    ['P.O.', 'P.O.'], ['P/O', 'P/O'], ['PO:77', 'PO:77'], ['PO/77', 'PO/77'], ['PO\u00a077', 'PO\u00a077'],
    ['PO\u201377', 'PO\u201377'], ['PO\u201477', 'PO\u201477'], ['PO\u201077', 'PO\u201077'],
    ['POLAR-7', 'PO POLAR-7'], ['POs 12', 'PO POs 12'], ['PO\u00c9-7', 'PO PO\u00c9-7'], ['P/Ork 1', 'PO P/Ork 1'], ['P.Oak 1', 'PO P.Oak 1'], ['P-O 77', 'PO P-O 77'], ['P O 77', 'PO P O 77'],
  ])('%s is written "%s"', (typed, written) => {
    expect(itemsFact(2, typed)).toBe(`2 items, ${written}`);
  });
  it('none: nothing', () => expect(itemsFact(1, '')).toBe('1 item'));
});

describe('"Edit" in the list of Projects (B 7)', () => {
  const accept = (): StubJob => {
    const res = w.js.accept(e.id, { version_no: 1, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: OAK_ID, start_date: '2026-12-01' });
    expect(res.status).toBe(201);
    return w.js.of('org-1').jobs.at(-1)!;
  };
  const jobReads = () => w.sent().filter((s) => s.startsWith('GET /construction/jobs/'));
  const edit = async (name: string) => {
    fireEvent.click(await screen.findByRole('button', { name: `Edit ${name}` }));
    return screen.findByRole('form', { name: 'Edit project' });
  };

  it('a project of a job: reference and customer as text, "Set by job 26-001."; asked only when Edit is opened', async () => {
    const job = accept();
    renderJobs({ path: '/accounting/projects' });
    await screen.findByRole('button', { name: `Edit ${job.project.name}` });
    await settle();
    expect(jobReads()).toEqual([]);
    const form = await edit(job.project.name);
    await waitFor(() => expect(within(form).getAllByText('Set by job 26-001.')).toHaveLength(2));
    expect(within(form).getAllByText('Set by job 26-001.').map((s) => s.parentElement!.textContent)).toEqual(['26-001 Set by job 26-001.', 'Oak Ave Owner Set by job 26-001.']);
    expect(within(form).queryByRole('textbox', { name: 'Reference' })).toBeNull();
    expect(within(form).queryByRole('combobox', { name: 'Customer' })).toBeNull();
    // What is the project's own is still changed here.
    fireEvent.change(within(form).getByRole('textbox', { name: 'Name' }), { target: { value: 'Maple St floor' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Edit project' })).toBeNull());
    expect(w.configs().filter((c) => c.method === 'PATCH').map((c) => c.body)).toEqual([{ name: 'Maple St floor' }]);
  });

  it('while it is asked neither field can be typed into; a project of no job then has both', async () => {
    const p = w.js.seedProject('org-1', { reference: 'R-9', name: 'Old warehouse' });
    renderJobs({ path: '/accounting/projects' });
    const release = w.holdNext('GET', (u) => u.endsWith('/construction/jobs/'));
    const form = await edit(p.name);
    await waitFor(() => expect(jobReads()).toHaveLength(1));
    expect(within(form).queryByRole('textbox', { name: 'Reference' })).toBeNull();
    expect(within(form).queryByText(/Set by job/)).toBeNull();
    release();
    expect(((await within(form).findByRole('textbox', { name: 'Reference' })) as HTMLInputElement).value).toBe('R-9');
    expect(within(form).getByRole('combobox', { name: 'Customer' })).toBeTruthy();
  });

  it('a project without a reference, and "New project": nothing is asked', async () => {
    const p = w.js.seedProject('org-1', { reference: '', name: 'Yard' });
    renderJobs({ path: '/accounting/projects' });
    const form = await edit(p.name);
    expect(await within(form).findByRole('textbox', { name: 'Reference' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'New project' }));
    expect(within(await screen.findByRole('form', { name: 'New project' })).getByRole('textbox', { name: 'Reference' })).toBeTruthy();
    await settle();
    expect(jobReads()).toEqual([]);
  });

  it('the question fails: both fields as before, and the server still refuses in its words', async () => {
    const job = accept();
    w.answerNext('GET', (u) => u.endsWith('/construction/jobs/'), DROPPED);
    renderJobs({ path: '/accounting/projects' });
    const form = await edit(job.project.name);
    const reference = await within(form).findByRole('textbox', { name: 'Reference' });
    fireEvent.change(reference, { target: { value: 'X-1' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save changes' }));
    await screen.findByText("This project belongs to a construction job. Change it on the job's page.");
    expect(job.project.reference).toBe('26-001');
  });

  it('a job that was undone holds nothing: both fields can be changed', async () => {
    const job = accept();
    job.status = 'undone';
    renderJobs({ path: '/accounting/projects' });
    const form = await edit(job.project.name);
    expect(await within(form).findByRole('textbox', { name: 'Reference' })).toBeTruthy();
    expect(within(form).queryByText(/Set by job/)).toBeNull();
  });

  it('the accountant: as today, without a construction call', async () => {
    h.org.activeRole = 'accountant';
    const p = w.js.seedProject('org-1', { reference: 'R-9', name: 'Old warehouse' });
    renderJobs({ path: '/accounting/projects' });
    const form = await edit(p.name);
    expect(await within(form).findByRole('textbox', { name: 'Reference' })).toBeTruthy();
    await settle();
    expect(w.sent().filter((s) => s.includes('/construction/'))).toEqual([]);
  });
});

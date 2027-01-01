// CON-4U commit 2 — the job on its project's page: DENY first (owner of a
// business with construction on only; everybody else: today's page, no call
// more), how the job is found (the reference, exactly), the head, the people
// and the dates with Change, the e-mail, the paper, the items, close, reopen,
// undo, the second acceptance, the project's Edit and the Projects list.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { jobLines, openRow, findJobHeading, DROPPED, LOST, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import { SENDING, WORDS, NOT_SENT_WORDS, type StubJob } from '@/test/jobsStub';
import { seedCrew, seedPerson } from '@/test/constructionStub';
import { constructionOrg } from '@/test/estimatesHarness';
import { MAPLE } from '@/test/estimatesStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: JobWired;
let maple: ReturnType<typeof seedMapleJob>;
const CLIENT = 'c11e0000-0000-4000-8000-0000000000cc';

beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireJobs(mock, () => h.org.activeOrgId);
  maple = seedMapleJob(w, 'org-1');
  w.es.of('org-1').clients.push({ id: CLIENT, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const settle = (ms = 40) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
// Maple St accepted at the server (con4's real answer: 26-001, Crew 1, Dave
// Miller, Sue Super, Pat Manager); start 2026-12-01 so a close today fits.
const accept = (over: Record<string, unknown> = {}, est = maple.e): StubJob => {
  const res = w.js.accept(est.id, {
    version_no: est.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
    start_date: '2026-12-01', crew_id: maple.crew!.id, foreman_id: maple.dave!.id, superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id, ...over,
  });
  expect(res.status).toBe(201);
  return w.js.of('org-1').jobs.at(-1)!;
};
const openProject = async (job: StubJob) => {
  const view = renderJobs({ path: `/accounting/projects/${job.project.id}` });
  await findJobHeading(job.job_number);
  return view;
};
const constructionCalls = () => w.sent().filter((s) => s.includes('/construction/'));
const jobsCalls = () => w.sent().filter((s) => s.includes('/construction/jobs'));
const sentOf = (method: string, tail: RegExp) => w.configs().filter((c) => c.method === method && tail.test(c.url));
// CON-7U (AM-550 C 1): the job's heading is its name (h1).
const part = () => screen.getByRole('heading', { level: 1 }).closest('section') as HTMLElement;
const choose = (label: string, optionText: string | RegExp, scope: HTMLElement = document.body) => {
  const select = within(scope).getByRole('combobox', { name: label }) as HTMLSelectElement;
  const option = within(select).getByRole('option', { name: optionText }) as HTMLOptionElement;
  fireEvent.change(select, { target: { value: option.value } });
};

describe('DENY: the job part is the owner\'s, with construction on', () => {
  for (const role of ['accountant', 'reviewer']) {
    it(`${role}: the report as today, no call of construction`, async () => {
      const job = accept();
      h.org.activeRole = role;
      renderJobs({ path: `/accounting/projects/${job.project.id}` });
      await screen.findByRole('heading', { level: 1 });
      await settle(80);
      expect(jobLines('26-001')).toHaveLength(0); // CON-7U (AM-550 C 1): the job's head line
      expect(constructionCalls()).toEqual([]);
    });
  }

  it('construction off: the settings read once, no call of the jobs, no part, no word', async () => {
    const job = accept();
    w.cs.orgs['org-1'].settings = { available: true, enabled: false };
    renderJobs({ path: `/accounting/projects/${job.project.id}` });
    await screen.findByRole('heading', { level: 1 });
    await settle(80);
    expect(jobLines('26-001')).toHaveLength(0); // CON-7U (AM-550 C 1): the job's head line
    expect(jobsCalls()).toEqual([]);
    expect(constructionCalls()).toEqual(['GET /construction/settings/']);
  });

  it('Projects off: no call of construction', async () => {
    const job = accept();
    w.cs.orgs['org-1'].projectsOn = false;
    renderJobs({ path: `/accounting/projects/${job.project.id}`, projectsOn: false });
    await settle(80);
    expect(constructionCalls()).toEqual([]);
  });
});

describe('finding the job', () => {
  it('by the reference, exactly: one search and one read; the report does not wait for it', async () => {
    const job = accept();
    const release = w.holdNext('GET', (u) => u.endsWith('/construction/jobs/'));
    renderJobs({ path: `/accounting/projects/${job.project.id}` });
    await screen.findByRole('heading', { level: 1 });
    await screen.findByText('Loading the job…');
    expect(screen.getByRole('table')).toBeTruthy();
    release();
    await findJobHeading('26-001');
    // CON-6O (AM-542 D 1): the job's days are read once the job stands on the page.
    // CON-7U (AM-551 A): and the preview is asked once, with {}.
    await waitFor(() =>
      expect(jobsCalls()).toEqual([`GET /construction/jobs/?page=1&page_size=200&q=26-001`, `GET /construction/jobs/${job.id}/`, `GET /construction/jobs/${job.id}/reports/?page=1`, `POST /construction/jobs/${job.id}/progress-invoice/preview/`]),
    );
  });

  it('a project made by hand, a reference typed by hand, part of a number, another project\'s number: no part, no word', async () => {
    const job = accept();
    for (const [i, reference] of ['', 'WAREHOUSE', '26-00', '26-001'].entries()) {
      const p = w.js.seedProject('org-1', { reference, name: `Hand-${i}` });
      const view = renderJobs({ path: `/accounting/projects/${p.id}` });
      await screen.findByRole('heading', { level: 1, name: new RegExp(`Hand-${i}$`) });
      await settle(60);
      expect(jobLines('26-001')).toHaveLength(0); // CON-7U (AM-550 C 1): the job's head line
      expect(screen.queryByText(/Could not load the job/)).toBeNull();
      view.unmount();
    }
    // '26-00' finds 26-001 in the search, but is not it: no read of the job.
    expect(jobsCalls().filter((s) => s === `GET /construction/jobs/${job.id}/`)).toHaveLength(1);
  });

  it('a job that could not be read says so in its part, "Try again" reads it again', async () => {
    const job = accept();
    w.answerNext('GET', (u) => u.endsWith('/construction/jobs/'), DROPPED);
    renderJobs({ path: `/accounting/projects/${job.project.id}` });
    await screen.findByText('Could not load the job of this project.');
    expect(screen.getByRole('table')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await findJobHeading('26-001');
  });

  it('reload and Back: the job is read again, the opened notice is not said again', async () => {
    const job = accept();
    renderJobs({ path: `/accounting/projects/${job.project.id}`, history: ['/accounting/projects'] });
    await findJobHeading('26-001');
    expect(screen.queryByText(/is open\./)).toBeNull();
    fireEvent.click(screen.getByTestId('browser-back'));
    await waitFor(() => expect(screen.getByTestId('location').textContent).toBe('/accounting/projects'));
  });
});

describe('the head, the people, the items', () => {
  it('Maple St: number, name, state; client, site, estimate with its version; contract, holdback, days, PO', async () => {
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    const box = part();
    expect(within(box).getByText('Maple St warehouse floor')).toBeTruthy();
    expect(within(box).getByText('Open')).toBeTruthy();
    const dd = (term: string) => within(box).getByText(term, { selector: 'dt' }).nextElementSibling!.textContent;
    expect(dd('Client')).toBe('Harbourview Property Group');
    expect(dd('Site address')).toBe('1480 Maple St, Burnaby');
    expect(within(box).getByRole('link', { name: `${maple.e.number} V1` }).getAttribute('href')).toBe(`/accounting/estimates/${maple.e.id}?v=1`);
    expect(dd('Contract amount')).toBe('$80,452.00');
    expect(dd('Holdback')).toBe('10%');
    expect(dd('Days to pay')).toBe('30');
    expect(dd('PO number')).toBe('—');
  });

  it('an accepted amount other than the items\' sum: both, each with its word', async () => {
    const job = accept({ contract_amount: '78000.00', confirm_amount: true });
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    const box = part();
    expect(within(box).getByText('Contract amount · Accepted', { selector: 'dt' }).nextElementSibling!.textContent).toBe('$78,000.00');
    expect(within(box).getByText('Contract amount · Sum of the items', { selector: 'dt' }).nextElementSibling!.textContent).toBe('$80,452.00');
  });

  it('people with their phone and e-mail as links; the dates', async () => {
    const job = accept();
    await openProject(job);
    openRow("Crew and foreman's link"); // CON-7U: the part stands in this row
    // AM-520 A R10 (F-14): the phone as the setup shows it; the link dials the stored number.
    expect(screen.getByRole('link', { name: '604-555-0177' }).getAttribute('href')).toBe('tel:+16045550177');
    expect(screen.getByRole('link', { name: 'foreman.canary@maple.example' }).getAttribute('href')).toBe('mailto:foreman.canary@maple.example');
    expect(screen.getByRole('link', { name: 'sue@maple.example' })).toBeTruthy();
    expect(screen.getByText('Pat Manager')).toBeTruthy();
    expect(screen.getByText('Crew 1')).toBeTruthy();
  });

  it('the items: quantity and unit, unit price, total, crew hours, the planned costs by kind; the private line', async () => {
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    // CON-7U (AM-555 B 7): what the client sees first; the hours, the planned
    // costs and the private line behind "Show planned costs".
    const row = within(within(part()).getByRole('table')).getAllByRole('row')[1];
    const cells = within(row).getAllByRole('cell').map((c) => c.textContent);
    // CON-6O (AM-542 D 4): "Reported to date" after the quantity.
    expect(cells).toEqual([job.items[0].description, `400 ${job.items[0].unit}`, `0 ${job.items[0].unit}`, '$156.85', '$62,740.00']);
    expect(screen.getByText('Your costs stay with you. The foreman and the client never see them.')).not.toBeVisible();
    fireEvent.click(within(part()).getByRole('button', { name: 'Show planned costs' }));
    expect(screen.getByText('Your costs stay with you. The foreman and the client never see them.')).toBeVisible();
    const costs = within(within(part()).getAllByRole('table')[1]).getAllByRole('row')[1];
    expect(within(costs).getAllByRole('cell').map((c) => c.textContent)).toEqual([job.items[0].description, '80.00', '$18,560.00', '$4,800.00', '$25,680.00', '$0.00', '$49,040.00']);
  });

  it('60 items and a name of 200 letters stand on the page', async () => {
    const recipe = JSON.parse(JSON.stringify(MAPLE.v1_201));
    recipe.items = Array.from({ length: 60 }, (_, i) => ({ ...recipe.items[0], position: i + 1, description: `Item ${i + 1}` }));
    const big = w.es.createEstimate('org-1', { job_name: 'N'.repeat(200), client_name: 'Harbourview Property Group', client_contact: '', site_address: '' });
    w.es.storeVersion(big, recipe, 'screen');
    const job = accept({}, big);
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    expect(within(within(part()).getByRole('table')).getAllByRole('row')).toHaveLength(61);
    // CON-7U: "Needs you today" stands first in the job's section: the items' own cards.
    expect(within(within(part()).getByRole('heading', { level: 3, name: 'Items' }).parentElement as HTMLElement).getAllByRole('listitem')).toHaveLength(60);
    expect(screen.getAllByText('N'.repeat(200)).length).toBeGreaterThan(0);
  });
});

describe('Change: the people and the dates', () => {
  it('sends only what changed; says it is saved', async () => {
    const job = accept();
    await openProject(job);
    openRow("Crew and foreman's link"); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    const form = await screen.findByRole('form', { name: 'Change the people and the dates' });
    await waitFor(() => expect(within(form).getAllByRole('option', { name: 'Sue Super' }).length).toBeGreaterThan(0));
    choose('Superintendent', 'You', form); // CON-14d (AM-527 E 2): "You" in place of "Nobody".
    fireEvent.change(within(form).getByLabelText('Finish'), { target: { value: '2027-02-01' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save the changes' }));
    await screen.findByText('The changes are saved.');
    expect(sentOf('PATCH', /\/jobs\/[^/]+\/$/).map((c) => c.body)).toEqual([{ superintendent_id: null, finish_date: '2027-02-01' }]);
    expect(screen.queryByText('Sue Super')).toBeNull();
  });

  it('a new crew empties the foreman until one is chosen; then "Send the job to …" is offered, never sent by itself', async () => {
    const lee = seedPerson(w.cs.orgs['org-1'], { id: '1ee00000-0000-4000-8000-000000000009', full_name: 'Lee Foreman', email: 'lee@maple.example' });
    const crew2 = seedCrew(w.cs.orgs['org-1'], 'Crew 2', [[lee, 'foreman']]);
    w.cs.orgs['org-1'].members.filter((m) => m.crew === crew2.id).forEach((m) => (m.crew = 'c7e00000-0000-4000-8000-000000000010'));
    crew2.id = 'c7e00000-0000-4000-8000-000000000010';
    const job = accept();
    await openProject(job);
    openRow("Crew and foreman's link"); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    const form = await screen.findByRole('form', { name: 'Change the people and the dates' });
    await waitFor(() => expect(within(form).getAllByRole('option', { name: /^Crew 2/ }).length).toBe(1));
    choose('Crew', /^Crew 2/, form);
    expect((within(form).getByRole('combobox', { name: 'Foreman' }) as HTMLSelectElement).value).toBe('');
    choose('Foreman', 'Lee Foreman', form);
    const mails = w.js.of('org-1').emails.length;
    fireEvent.click(within(form).getByRole('button', { name: 'Save the changes' }));
    await screen.findByText('The changes are saved.');
    expect(sentOf('PATCH', /\/jobs\/[^/]+\/$/).at(-1)!.body).toEqual({ crew_id: crew2.id, foreman_id: lee.id });
    const offer = screen.getByRole('button', { name: 'Send the job to Lee Foreman' });
    await settle();
    expect(w.js.of('org-1').emails.length).toBe(mails);
    fireEvent.click(offer);
    await screen.findByText(SENDING.detail);
    expect(w.js.of('org-1').emails.length).toBe(mails + 1);
    expect(screen.queryByRole('button', { name: 'Send the job to Lee Foreman' })).toBeNull();
  });

  it('the server\'s words at the field; a lost answer shows the job as the server holds it; two presses one call', async () => {
    const job = accept();
    await openProject(job);
    openRow("Crew and foreman's link"); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    let form = await screen.findByRole('form', { name: 'Change the people and the dates' });
    fireEvent.change(within(form).getByLabelText('Finish'), { target: { value: '2026-11-01' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save the changes' }));
    await within(form).findByText('The finish date may not be before the start date.');
    fireEvent.change(within(form).getByLabelText('Finish'), { target: { value: '2027-03-01' } });
    w.answerNext('PATCH', (u) => /\/jobs\/[^/]+\/$/.test(u), LOST);
    const save = within(form).getByRole('button', { name: 'Save the changes' });
    act(() => {
      save.click();
      save.click();
    });
    await screen.findByText('We did not hear back from the server. The job below is as the server holds it now.');
    expect(sentOf('PATCH', /\/jobs\/[^/]+\/$/)).toHaveLength(2);
    expect(job.finish_date).toBe('2027-03-01');
    form = screen.queryByRole('form', { name: 'Change the people and the dates' }) as HTMLElement;
    expect(form).toBeNull();
  });

  it('another business chosen while the change is out: the part goes, the answer is silence', async () => {
    w.cs.orgs['org-2'] = constructionOrg();
    const job = accept();
    const view = await openProject(job);
    openRow("Crew and foreman's link"); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    const form = await screen.findByRole('form', { name: 'Change the people and the dates' });
    fireEvent.change(within(form).getByLabelText('Finish'), { target: { value: '2027-03-01' } });
    const release = w.holdNext('PATCH', () => true);
    fireEvent.click(within(form).getByRole('button', { name: 'Save the changes' }));
    await settle();
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle(60);
    expect(screen.getByText('This project is in the business you had open before.')).toBeTruthy();
    expect(jobLines('26-001')).toHaveLength(0); // CON-7U (AM-550 C 1): the job's head line
    expect(screen.queryByText('The changes are saved.')).toBeNull();
    expect(screen.queryByText('$80,452.00')).toBeNull();
  });
});

describe('the e-mail', () => {
  it('who gets it, the server\'s answer, 429 in its words, two presses one call', async () => {
    const job = accept();
    await openProject(job);
    openRow("Crew and foreman's link"); // CON-7U: the part stands in this row
    expect(screen.getByText('Dave Miller gets an e-mail with the work and the hours, without a price.')).toBeTruthy();
    const send = screen.getByRole('button', { name: 'Send the job by e-mail' });
    act(() => {
      send.click();
      send.click();
    });
    await screen.findByText(SENDING.detail);
    expect(sentOf('POST', /\/email\/$/)).toHaveLength(1);
    for (let i = 0; i < 5; i += 1) {
      fireEvent.click(screen.getByRole('button', { name: 'Send the job by e-mail' }));
      await waitFor(() => expect(sentOf('POST', /\/email\/$/)).toHaveLength(i + 2));
      await settle(10);
    }
    fireEvent.click(screen.getByRole('button', { name: 'Send the job by e-mail' }));
    await screen.findByText(WORDS.throttled);
    expect(w.js.of('org-1').emails.filter((m) => m.kind === 'resent')).toHaveLength(6);
  });

  it('a foreman without an address: says so before, and the server\'s words after', async () => {
    maple.dave!.email = '';
    const job = accept();
    await openProject(job);
    openRow("Crew and foreman's link"); // CON-7U: the part stands in this row
    expect(screen.getByText('Dave Miller has no e-mail address.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Send the job by e-mail' }));
    await screen.findByText(NOT_SENT_WORDS.foreman_has_no_email);
  });
});

describe('the paper', () => {
  const pdf = (name: string) => new File(['%PDF'], name, { type: 'application/pdf' });
  const input = () => document.querySelector('input[type="file"]') as HTMLInputElement;

  it('Add, then Open (the link fetched at the press, never kept), then Replace: "1 older file is kept."', async () => {
    // CON-14d (AM-535 A): the tab is opened at the press, then given the link.
    const opened: unknown[][] = [];
    const tab = { opener: {} as unknown, location: { href: '' }, close: vi.fn() };
    vi.spyOn(window, 'open').mockImplementation((...args: unknown[]) => {
      opened.push(args);
      return tab as unknown as Window;
    });
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    expect(screen.getByText('No paper yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await userEvent.upload(input(), pdf('signed.pdf'));
    await screen.findByText('signed.pdf');
    expect((sentOf('POST', /\/acceptance-files\/$/)[0].body as FormData).get('job')).toBe(job.id);
    expect(sentOf('GET', /\/acceptance-file\/url\/$/)).toHaveLength(0);
    // AM-520 A R11/R12 (F-13, review §9 #79, #108): the paper's button.
    fireEvent.click(screen.getByRole('button', { name: 'View' }));
    expect(opened).toEqual([['about:blank', '_blank']]);
    expect(tab.opener).toBeNull();
    await waitFor(() => expect(tab.location.href).not.toBe(''));
    expect(opened).toHaveLength(1);
    expect(tab.close).not.toHaveBeenCalled();
    expect(document.body.innerHTML).not.toContain(tab.location.href);
    fireEvent.click(screen.getByRole('button', { name: 'Replace' }));
    await userEvent.upload(input(), pdf('signed-again.pdf'));
    await screen.findByText('signed-again.pdf');
    expect(screen.getByText('1 older file is kept.')).toBeTruthy();
  });

  it('a lost upload answer says so and the job is read again', async () => {
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    w.answerNext('POST', (u) => u.endsWith('/acceptance-files/'), LOST);
    await userEvent.upload(input(), pdf('signed.pdf'));
    await screen.findByText('We could not hear back from the server. Choose the file again.');
    await screen.findByText('signed.pdf');
  });
});

describe('close and reopen', () => {
  it('open items in words with "Close anyway"; then closed: when and why, and Reopen', async () => {
    const job = accept();
    w.js.of('org-1').open[job.id] = [
      { code: 'invoices_not_paid', amount: '12000.00', count: 2 },
      { code: 'drafts_not_sent', amount: '900.00', count: 1 },
      { code: 'holdback_not_billed', amount: '5451.00', count: 3 },
      { code: 'reported_not_billed', amount: '0.00', count: 4 },
    ];
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Close the job' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Finished' }));
    const day = screen.getByLabelText('Day') as HTMLInputElement;
    expect(day.value).toBe('2026-12-27');
    expect(day.min).toBe('2026-12-01');
    expect(day.max).toBe('2026-12-27');
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Slab handed over.' } });
    expect(screen.getByText('17 of 300')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close the job' }).at(-1)!);
    await screen.findByText(WORDS.open_items);
    expect(within(screen.getByText(WORDS.open_items).parentElement!).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '2 invoices not paid, $12,000.00',
      '1 draft not sent',
      'Holdback not billed, $5,451.00',
      'Reported, not billed',
    ]);
    const anyway = screen.getByRole('button', { name: 'Close anyway' });
    act(() => {
      anyway.click();
      anyway.click();
    });
    await screen.findByText(/^Closed on .*: Finished\.$/);
    expect(sentOf('POST', /\/close\/$/).map((c) => c.body)).toEqual([
      { reason: 'finished', closed_on: '2026-12-27', note: 'Slab handed over.' },
      { reason: 'finished', closed_on: '2026-12-27', note: 'Slab handed over.', confirm_open: true },
    ]);
    expect(screen.getByText('Slab handed over.')).toBeTruthy();
    openRow("Crew and foreman's link"); // CON-7U: Change stands in this row
    expect(screen.queryByRole('button', { name: 'Change' })).toBeNull();
    openRow('Work, prices and papers');
    expect(screen.queryByRole('button', { name: 'Undo the acceptance' })).toBeNull();
    await waitFor(() => expect(w.sent().filter((s) => s.includes('/report/')).length).toBeGreaterThan(1));
    fireEvent.click(screen.getByRole('button', { name: 'Reopen' }));
    await screen.findByRole('button', { name: 'Close the job' });
    expect(job.status).toBe('open');
  });

  // AM-520 A R13 (F-4): a start after today has no close form; a day before the start is still the server's out_of_range.
  it('a day out of range: the server\'s words at Day; no reason: its words at Why', async () => {
    const job = accept({ start_date: '2026-12-01' });
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Close the job' }));
    await screen.findByRole('radio', { name: 'Finished' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Close the job' }).at(-1)!);
    await screen.findByText('This field is required.');
    fireEvent.click(screen.getByRole('radio', { name: 'Client cancelled' }));
    fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-11-30' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Close the job' }).at(-1)!);
    await screen.findByText('The day is from the start of the job to today.');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Day')));
  });

  it('a lost answer at the close shows the job as the server holds it', async () => {
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Close the job' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Client cancelled' }));
    w.answerNext('POST', (u) => u.endsWith('/close/'), LOST);
    fireEvent.click(screen.getAllByRole('button', { name: 'Close the job' }).at(-1)!);
    await screen.findByText('We did not hear back from the server. The job below is as the server holds it now.');
    expect(screen.getByText(/^Closed on .*: Client cancelled\.$/)).toBeTruthy();
  });

  it('the close day is the company\'s, never the browser\'s', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-28T07:59:00Z'));
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Close the job' }));
    expect(((await screen.findByLabelText('Day')) as HTMLInputElement).value).toBe('2026-12-27');
  });
});

describe('undo the acceptance', () => {
  it('quiet at the end; the dialog says what happens; after it the job is undone, its buttons gone, a link to the estimate', async () => {
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Undo the acceptance' }));
    const dialog = screen.getByRole('dialog', { name: 'Undo the acceptance?' });
    expect([...dialog.querySelectorAll('p')].map((p) => p.textContent).filter(Boolean).slice(0, 4)).toEqual([
      'The job keeps its number 26-001 and is marked undone.',
      'Its project is archived.',
      'The estimate is Pending again.',
      'No e-mail goes out: Dave Miller is not told. Tell them yourself.',
    ]);
    const confirm = within(dialog).getByRole('button', { name: 'Undo the acceptance' });
    const reads = sentOf('GET', /\/projects\/[^/]+\/report\//).length;
    act(() => {
      confirm.click();
      confirm.click();
    });
    await screen.findByText('This acceptance was undone. The job keeps only its number.');
    expect(sentOf('POST', /\/undo\/$/)).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Open the estimate' }).getAttribute('href')).toBe(`/accounting/estimates/${maple.e.id}`);
    for (const name of ['Close the job', 'Add', 'Undo the acceptance']) expect(screen.queryByRole('button', { name })).toBeNull();
    openRow("Crew and foreman's link"); // CON-7U: Change and the e-mail stand in this row
    for (const name of ['Change', 'Send the job by e-mail']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(w.js.of('org-1').emails.filter((m) => m.kind !== 'opened')).toHaveLength(0);
    // CON-7U (AM-555 B 7): the project's own block ("Archived") is left out on a
    // job's page; the project is read again after the undo.
    await waitFor(() => expect(sentOf('GET', /\/projects\/[^/]+\/report\//).length).toBe(reads + 1));
  });

  it('job_carries_something: the server\'s sentence, what was found in words, "Close it instead"', async () => {
    const job = accept();
    w.js.of('org-1').carried[job.id] = ['sales_invoices', 'documents'];
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Undo the acceptance' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Undo the acceptance' }));
    await screen.findByText(WORDS.job_carries_something);
    expect(screen.getByText('Found: invoices, documents.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close it instead' }));
    await screen.findByRole('radio', { name: 'Finished' });
  });

  it('a lost answer at the undo: the job read again, "the acceptance is undone"', async () => {
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Undo the acceptance' }));
    w.answerNext('POST', (u) => u.endsWith('/undo/'), LOST);
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Undo the acceptance' }));
    await screen.findByText('We did not hear back from the server, but the acceptance is undone.');
    expect(screen.getByText('This acceptance was undone. The job keeps only its number.')).toBeTruthy();
  });

  it('Maple St from the button to the undo and the second acceptance: Job 26-002 on a new project', async () => {
    const first = accept();
    await openProject(first);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Undo the acceptance' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Undo the acceptance' }));
    await screen.findByText('This acceptance was undone. The job keeps only its number.');
    expect(maple.e.result).toBe('pending');
    const second = accept();
    expect(second.job_number).toBe('26-002');
    expect(second.project.id).not.toBe(first.project.id);
    await openProject(second);
    expect(jobLines('26-002')).toHaveLength(1);
  });
});

describe('another business in the middle; two presses', () => {
  const steps: [string, RegExp, (job: StubJob) => Promise<void>][] = [
    ['the close', /\/close\/$/, async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Close the job' }));
      fireEvent.click(await screen.findByRole('radio', { name: 'Finished' }));
      fireEvent.click(screen.getAllByRole('button', { name: 'Close the job' }).at(-1)!);
    }],
    ['the undo', /\/undo\/$/, async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Undo the acceptance' }));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Undo the acceptance' }));
    }],
    ['the e-mail', /\/email\/$/, async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Send the job by e-mail' }));
    }],
    ['the reopen', /\/reopen\/$/, async (job) => {
      expect(job.status).toBe('closed');
      fireEvent.click(screen.getByRole('button', { name: 'Reopen' }));
    }],
  ];
  for (const [name, tail, press] of steps) {
    it(`${name}: another business chosen while the answer is out; nothing of the job stays`, async () => {
      w.cs.orgs['org-2'] = constructionOrg();
      const job = accept();
      if (name === 'the reopen') {
        job.status = 'closed';
        job.close_reason = 'finished';
        job.closed_on = '2026-12-20';
        job.project.status = 'completed';
      }
      const view = await openProject(job);
      openRow(name === 'the e-mail' ? "Crew and foreman's link" : 'Work, prices and papers'); // CON-7U: the part stands in this row
      const release = w.holdNext('POST', (u) => tail.test(u));
      await press(job);
      await settle();
      h.org.activeOrgId = 'org-2';
      view.rerenderSame();
      release();
      await settle(60);
      expect(screen.getByText('This project is in the business you had open before.')).toBeTruthy();
      expect(jobLines('26-001')).toHaveLength(0); // CON-7U (AM-550 C 1): the job's head line
      expect(screen.queryByText(/26-001|Dave Miller|\$80,452\.00/)).toBeNull();
      expect(sentOf('POST', tail)).toHaveLength(1);
    });
  }

  it('two presses in one moment: Close the job, then Reopen, each one call', async () => {
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Close the job' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Finished' }));
    const close = screen.getAllByRole('button', { name: 'Close the job' }).at(-1)!;
    act(() => {
      close.click();
      close.click();
    });
    const reopen = await screen.findByRole('button', { name: 'Reopen' });
    expect(sentOf('POST', /\/close\/$/)).toHaveLength(1);
    act(() => {
      reopen.click();
      reopen.click();
    });
    await screen.findByRole('button', { name: 'Close the job' });
    expect(sentOf('POST', /\/reopen\/$/)).toHaveLength(1);
  });
});

describe('the project\'s Edit and the Projects list', () => {
  it('Edit keeps name, dates and type; reference and customer stand as the job set them', async () => {
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Edit the project' })); // CON-7U (AM-550 C 4)
    const form = await screen.findByRole('form', { name: 'Edit project' });
    expect(within(form).queryByRole('textbox', { name: 'Reference' })).toBeNull();
    expect(within(form).getAllByText('Set by job 26-001.')).toHaveLength(2);
    expect(within(form).getByRole('textbox', { name: 'Name' })).toBeTruthy();
  });

  // CON-8d (AM-581 11). `plan_by` in the settings is a server with the schedule.
  it('with the schedule the dates are the job\'s: shown, not editable, with the sentence, and never sent; an older server keeps its two fields', async () => {
    const job = accept();
    Object.assign(job.project, { start_date: '2026-12-01', end_date: '2026-12-18' });
    const edit = async () => {
      const view = await openProject(job);
      openRow('Work, prices and papers');
      fireEvent.click(screen.getByRole('button', { name: 'Edit the project' }));
      return { view, form: await screen.findByRole('form', { name: 'Edit project' }) };
    };
    const old = await edit();
    expect([...old.form.querySelectorAll('input[type=date]')]).toHaveLength(2);
    expect(old.form).not.toHaveTextContent("These are the job's dates.");
    old.view.unmount();
    const mock = api as unknown as ApiMock;
    const real = mock.get.getMockImplementation()!;
    mock.get.mockImplementation(async (url: string, config?: unknown) => {
      const res = await real(url, config);
      return url.endsWith('/construction/settings/') ? { ...res, data: { ...res.data, plan_by: 'day' } } : res;
    });
    const { form } = await edit();
    await waitFor(() => expect(form).toHaveTextContent("These are the job's dates. Change them on the job."));
    expect(form.querySelectorAll('input[type=date]')).toHaveLength(0);
    expect(within(form).getByRole('textbox', { name: 'Name' })).toBeTruthy();
    fireEvent.change(within(form).getByRole('textbox', { name: 'Name' }), { target: { value: 'Maple St, east side' } });
    fireEvent.click(within(form).getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(w.configs().some((c) => c.method === 'PATCH')).toBe(true));
    const sent = w.configs().filter((c) => c.method === 'PATCH').map((c) => JSON.stringify(c));
    expect(sent.join()).not.toMatch(/start_date|end_date/);
  });

  it('a held project keeps its actions; project_has_a_job: its sentence and "Open the project"', async () => {
    const user = userEvent.setup();
    const job = accept();
    renderJobs({ path: '/accounting/projects' });
    const select = await screen.findByRole('combobox', { name: `Status of ${job.project.name}` });
    expect(screen.getByRole('button', { name: `Edit ${job.project.name}` })).toBeTruthy();
    await user.selectOptions(select, 'Completed');
    await screen.findByText(WORDS.project_has_a_job);
    expect(screen.getByRole('link', { name: 'Open the project' }).getAttribute('href')).toBe(`/accounting/projects/${job.project.id}`);
  });
});

describe('privacy', () => {
  it('no name, phone, cost or file name in an address, the title, the stores or the console', async () => {
    const said = [vi.spyOn(console, 'log'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')];
    vi.spyOn(window, 'open').mockImplementation(() => null);
    const title = document.title;
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await userEvent.upload(document.querySelector('input[type="file"]') as HTMLInputElement, new File(['%PDF'], 'signed.pdf', { type: 'application/pdf' }));
    await screen.findByText('signed.pdf');
    // AM-520 A R11/R12 (F-13, review §9 #79, #108): the paper's button.
    fireEvent.click(screen.getByRole('button', { name: 'View' }));
    await settle();
    const seen = [screen.getByTestId('location').textContent, document.title, JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage }),
      ...said.flatMap((s) => s.mock.calls.map((c) => c.map(String).join(' '))), ...w.sent()].join('\n');
    for (const s of ['Harbourview', 'Dave', 'Miller', '6045550177', '18560', '80452', 'signed.pdf', 'maple.example']) expect(seen).not.toContain(s);
    expect(document.title).toBe(title);
  });
});

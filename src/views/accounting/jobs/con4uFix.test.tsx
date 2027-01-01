// CON-4U — the review's fixes (AM-520 A; con4u_review.md §14). One describe
// per finding; every test here was run on the merged tree before the fixes
// (2dd4577) and was red there (con4u_fix_report.md §4).
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { jobHeading, findJobHeading, DROPPED, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired, openRow, rowBody } from '@/test/jobsHarness';
import { WORDS, type StubJob } from '@/test/jobsStub';
import { seedMaple, type StubEstimate } from '@/test/estimatesStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: JobWired;
let maple: ReturnType<typeof seedMapleJob>;
let e: StubEstimate;
const CLIENT = 'c11e0000-0000-4000-8000-0000000000cc';
const OTHER = 'c11e0000-0000-4000-8000-0000000000dd';

beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireJobs(mock, () => h.org.activeOrgId);
  maple = seedMapleJob(w, 'org-1');
  e = maple.e;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const settle = (ms = 30) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const location = () => screen.getByTestId('location').textContent ?? '';
const acceptCalls = () => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith('/accept/'));
const lastAccept = () => acceptCalls().at(-1)?.body as Record<string, unknown>;
const up = () => userEvent.setup({ applyAccept: false });
const pagePath = (est: StubEstimate, accept = false) => `/accounting/estimates/${est.id}${accept ? '?accept=1' : ''}`;
const openPage = async (est: StubEstimate = e, accept = false) => {
  const view = renderJobs({ path: pagePath(est, accept) });
  await screen.findByRole('heading', { level: 1, name: est.job_name });
  return view;
};
const openForm = async (est: StubEstimate = e) => {
  const view = await openPage(est, true);
  await screen.findByRole('button', { name: 'Open the job' });
  await settle();
  return view;
};
const openButton = () => screen.getByRole('button', { name: 'Open the job' });
const signed = () => fireEvent.click(screen.getByRole('radio', { name: 'Signed estimate' }));
const setDate = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const choose = (label: string, optionText: string | RegExp, scope: HTMLElement = document.body) => {
  const select = within(scope).getByRole('combobox', { name: label }) as HTMLSelectElement;
  const option = within(select).getByRole('option', { name: optionText }) as HTMLOptionElement;
  fireEvent.change(select, { target: { value: option.value } });
};
const fillMaple = async () => {
  signed();
  fireEvent.click(screen.getByRole('button', { name: 'Add Harbourview Property Group as a customer' }));
  await screen.findByText('Harbourview Property Group is added to your customers.');
  setDate('Start', '2027-01-04');
  choose('Crew', /^Crew 1/);
};
const addClient = (id: string, name: string, archived = false) =>
  w.es.of('org-1').clients.push({ id, name, is_client: true, archived } as never);
const linkTo = (est: StubEstimate, id: string) => {
  est.client_id = id;
  est.client_name = '';
};
// A job opened at the server (start 2026-12-01 unless said).
const accept = (over: Record<string, unknown> = {}, est = e): StubJob => {
  if (!w.es.of('org-1').clients.some((c) => c.id === CLIENT)) addClient(CLIENT, 'Harbourview Property Group');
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
const heading = (number = '26-001') => jobHeading(number);
const closeForm = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Close the job' }));
  await screen.findByRole('radio', { name: 'Finished' });
};
const pressClose = () => fireEvent.click(screen.getAllByRole('button', { name: 'Close the job' }).at(-1)!);
const file = (name: string) => {
  const f = new File(['x'], name, { type: 'application/pdf' });
  Object.defineProperty(f, 'size', { value: 2048 });
  return f;
};
const input = () => document.querySelector('input[type="file"]') as HTMLInputElement;

describe('F-1: the client\'s name from the customers\' list (the books have no GET of one)', () => {
  it('the stand-in answers GET counterparties/<id>/ with 405, as the server does', () => {
    addClient(CLIENT, 'Harbourview Holdings Ltd');
    expect(w.es.counterparty(CLIENT).status).toBe(405);
  });

  it('a customer of the books: its name in the acceptance and on the page; no GET of one counterparty', async () => {
    addClient(CLIENT, 'Harbourview Holdings Ltd');
    linkTo(e, CLIENT);
    await openForm();
    const job = screen.getByRole('group', { name: 'The job' });
    expect(within(job).getByText('Harbourview Holdings Ltd')).toBeTruthy();
    expect(screen.getAllByText('Harbourview Holdings Ltd').length).toBe(2);
    expect(w.sent().some((s) => /^GET \/counterparties\/[0-9a-f-]{36}\/$/.test(s))).toBe(false);
  });

  it('"Loading…" until the list has answered; past the first page it is followed until the id is there', async () => {
    for (let i = 0; i < 200; i += 1) addClient(`c0000000-0000-4000-8000-${String(i).padStart(12, '0')}`, `Client ${i}`);
    addClient(CLIENT, 'Harbourview Holdings Ltd');
    linkTo(e, CLIENT);
    const release = w.holdNext('GET', (u) => u.startsWith('/api/accounting/counterparties/'));
    renderJobs({ path: pagePath(e, true) });
    await screen.findByRole('button', { name: 'Open the job' });
    const job = screen.getByRole('group', { name: 'The job' });
    expect(within(job).getByText('Loading…')).toBeTruthy();
    release();
    await waitFor(() => expect(within(job).getByText('Harbourview Holdings Ltd')).toBeTruthy());
    expect(w.sent().filter((s) => s.startsWith('GET /counterparties/'))).toEqual([
      'GET /counterparties/?role=client&page=1&page_size=200',
      'GET /counterparties/?role=client&page=2&page_size=200',
    ]);
  });

  it('not in the list any more: says so, "Choose a customer", and the chosen one goes in the acceptance', async () => {
    addClient(CLIENT, 'Harbourview Holdings Ltd', true);
    addClient(OTHER, 'Lakeside Developments');
    linkTo(e, CLIENT);
    await openForm();
    const job = screen.getByRole('group', { name: 'The job' });
    expect(within(job).getByText('This client is not in your customers any more')).toBeTruthy();
    fireEvent.click(within(job).getByRole('button', { name: 'Choose a customer' }));
    await waitFor(() => expect(within(screen.getByRole('combobox', { name: 'Customer' })).getByRole('option', { name: 'Lakeside Developments' })).toBeTruthy());
    choose('Customer', 'Lakeside Developments');
    signed();
    setDate('Start', '2027-01-04');
    fireEvent.click(openButton());
    await waitFor(() => expect(location()).toMatch(/^\/accounting\/projects\//));
    expect(lastAccept().client_id).toBe(OTHER);
  });
});

describe('F-2: "Job … is open." goes with any later answer about the job', () => {
  it('after a saved Change the notice and its notes are gone', async () => {
    await openForm();
    await fillMaple();
    fireEvent.click(openButton());
    await screen.findByText('Job 26-001 is open.');
    await findJobHeading('26-001');
    openRow("Crew and foreman's link"); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    setDate('Finish', '2027-02-01');
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }));
    await screen.findByText('The changes are saved.');
    expect(screen.queryByText('Job 26-001 is open.')).toBeNull();
  });

  it('after the undo the green "open" is gone above "Undone"', async () => {
    await openForm();
    await fillMaple();
    fireEvent.click(openButton());
    await screen.findByText('Job 26-001 is open.');
    await findJobHeading('26-001');
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Undo the acceptance' }));
    const dialog = screen.getByRole('dialog', { name: 'Undo the acceptance?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Undo the acceptance' }));
    await screen.findByText('Undone');
    expect(screen.queryByText('Job 26-001 is open.')).toBeNull();
  });
});

describe('F-3: a state refusal reads the job again; the server\'s words stay', () => {
  it('Reopen after another tab reopened: job_not_closed, the words, and the job shown open', async () => {
    const job = accept();
    Object.assign(job, { status: 'closed', close_reason: 'finished', closed_on: '2026-12-27' });
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    job.status = 'open';
    const reads = () => w.sent().filter((s) => s === `GET /construction/jobs/${job.id}/`).length;
    const before = reads();
    fireEvent.click(screen.getByRole('button', { name: 'Reopen' }));
    expect(await screen.findByText(WORDS.job_not_closed)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Close the job' })).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Reopen' })).toBeNull();
    expect(reads()).toBe(before + 1);
  });

  it('Close after another tab undid the acceptance: job_undone, the words, and the job shown undone', async () => {
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    job.status = 'undone';
    await closeForm();
    fireEvent.click(screen.getByRole('radio', { name: 'Finished' }));
    pressClose();
    expect(await screen.findByText(WORDS.job_undone)).toBeTruthy();
    await screen.findByText('Undone');
    expect(screen.queryByRole('button', { name: 'Close the job' })).toBeNull();
  });

  it('Undo after another tab closed it: job_not_open, the words, and the job shown closed', async () => {
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    Object.assign(job, { status: 'closed', close_reason: 'finished', closed_on: '2026-12-27' });
    fireEvent.click(screen.getByRole('button', { name: 'Undo the acceptance' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Undo the acceptance?' })).getByRole('button', { name: 'Undo the acceptance' }));
    expect(await screen.findByText(WORDS.job_not_open)).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Reopen' })).toBeTruthy());
  });
});

describe('F-4: a job whose start is after today cannot be closed: the way on instead of a form', () => {
  it('the sentence with "Change"; no form; Change opens the people and the dates', async () => {
    const job = accept({ start_date: '2027-01-04' });
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Close the job' }));
    const said = await screen.findByText('This job starts on Jan 4, 2027. Move the start to today or earlier, then close it.');
    expect(said).toBe(document.activeElement);
    expect(screen.queryByRole('radio', { name: 'Finished' })).toBeNull();
    fireEvent.click(within(document.getElementById('job-close')!).getByRole('button', { name: 'Change' }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 3, name: 'People and dates' })).toBe(document.activeElement));
    expect(screen.getByLabelText('Start')).toBeTruthy();
    expect(w.sent().some((s) => s.endsWith('/close/'))).toBe(false);
  });
});

describe('F-5: the first radio in error takes the focus; sentences, lost lines and refusals are announced', () => {
  it('the acceptance with no kind: the first radio takes the focus', async () => {
    await openForm();
    fireEvent.click(openButton());
    await screen.findByText('Choose what the client gave.');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Signed estimate' })));
  });

  it('the close with no reason: the server\'s words, the first radio takes the focus', async () => {
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    await closeForm();
    pressClose();
    await screen.findByText('This field is required.');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Finished' })));
  });

  it('a way sentence above "Open the job" is an alert', async () => {
    await openForm();
    await fillMaple();
    w.answerNext('POST', (u) => u.endsWith('/accept/'), { status: 409, data: { code: 'reference_taken', detail: 'A project already has this reference.' } });
    fireEvent.click(openButton());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('A project already has this reference.'));
  });

  it('a lost answer\'s line is an alert', async () => {
    await openForm();
    await fillMaple();
    w.answerNext('POST', (u) => u.endsWith('/accept/'), DROPPED);
    fireEvent.click(openButton());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('The job is not open. Press "Open the job" again.'));
  });

  it('a refusal in the job\'s part is an alert', async () => {
    const job = accept();
    await openProject(job);
    openRow("Crew and foreman's link"); // CON-7U: the part stands in this row
    w.answerNext('POST', (u) => u.endsWith('/email/'), { status: 429, data: { detail: 'Request was throttled. Expected available in 3593 seconds.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send the job by e-mail' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Request was throttled. Expected available in 3593 seconds.'));
  });
});

describe('F-6: a closed job has no e-mail button', () => {
  it('closed: none; after Reopen it is there again', async () => {
    const job = accept();
    Object.assign(job, { status: 'closed', close_reason: 'cancelled', closed_on: '2026-12-27' });
    await openProject(job);
    openRow("Crew and foreman's link"); // CON-7U: the part stands in this row
    expect(screen.queryByRole('button', { name: 'Send the job by e-mail' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'The e-mail' })).toBeNull();
    openRow('Work, prices and papers'); // CON-7U: Reopen stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Reopen' }));
    await screen.findByRole('button', { name: 'Close the job' });
    openRow("Crew and foreman's link");
    expect(await screen.findByRole('button', { name: 'Send the job by e-mail' })).toBeTruthy();
  });
});

describe('F-7: a typed client that is a customer already', () => {
  it('the same name (capitals and spaces do not count): that customer is chosen and said', async () => {
    e.client_name = 'harbourview  property GROUP';
    addClient(CLIENT, 'Harbourview Property Group');
    await openForm();
    expect(await screen.findByText('Harbourview Property Group is one of your customers.')).toBeTruthy();
    expect(screen.queryByText(/is not in your customers yet/)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Add .* as a customer$/ })).toBeNull();
    signed();
    setDate('Start', '2027-01-04');
    fireEvent.click(openButton());
    await waitFor(() => expect(location()).toMatch(/^\/accounting\/projects\//));
    expect(lastAccept().client_id).toBe(CLIENT);
  });

  it('two of that name: "Choose a customer" only', async () => {
    addClient(CLIENT, 'Harbourview Property Group');
    addClient(OTHER, 'HARBOURVIEW PROPERTY GROUP');
    await openForm();
    expect(await screen.findByRole('button', { name: 'Choose a customer' })).toBeTruthy();
    expect(screen.queryByText(/is not in your customers yet/)).toBeNull();
    expect(screen.queryByText(/is one of your customers/)).toBeNull();
    expect(screen.queryByRole('button', { name: /^Add .* as a customer$/ })).toBeNull();
  });
});

describe('F-8: Back while the job is opening', () => {
  it('the button is off ("Opening the job…"); the answer: the estimate read again, "Accepted. Job 26-001"; one press', async () => {
    renderJobs({ path: pagePath(e, true), history: [pagePath(e)] });
    await screen.findByRole('button', { name: 'Open the job' });
    await settle();
    await fillMaple();
    const release = w.holdNext('POST', (u) => u.endsWith('/accept/'));
    fireEvent.click(openButton());
    await waitFor(() => expect(acceptCalls()).toHaveLength(1));
    fireEvent.click(screen.getByTestId('browser-back'));
    await waitFor(() => expect(location()).toBe(pagePath(e)));
    const off = await screen.findByRole('button', { name: 'Opening the job…' });
    expect(off.getAttribute('aria-disabled')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Client accepted, open the job' })).toBeNull();
    fireEvent.click(off);
    release();
    expect(await screen.findByRole('link', { name: 'Job 26-001' })).toBeTruthy();
    expect(screen.getByText(/^Accepted\./)).toBeTruthy();
    expect(acceptCalls()).toHaveLength(1);
  });
});

describe('F-10, F-11: the estimates list', () => {
  const rowOf = (text: string) => screen.getAllByRole('row').find((r) => r.textContent?.includes(text))!;

  it('won_by_acceptance on an estimate with no version: the words, no way to the acceptance', async () => {
    const user = userEvent.setup();
    const bare = seedMaple(w.es, 'org-1', 0);
    renderJobs({ path: '/accounting/estimates' });
    await waitFor(() => expect(rowOf(bare.number)).toBeTruthy());
    await user.selectOptions(within(rowOf(bare.number)).getByRole('combobox'), 'Won');
    expect(await within(rowOf(bare.number)).findByText(WORDS.won_by_acceptance)).toBeTruthy();
    expect(within(rowOf(bare.number)).queryByRole('link', { name: 'Client accepted, open the job' })).toBeNull();
  });

  it('an accepted row says "Won" as text, without a picker', async () => {
    accept();
    renderJobs({ path: '/accounting/estimates' });
    await waitFor(() => expect(rowOf(e.number)).toBeTruthy());
    expect(within(rowOf(e.number)).getByText('Won')).toBeTruthy();
    expect(within(rowOf(e.number)).queryByRole('combobox')).toBeNull();
  });
});

describe('F-12: the focus goes to what happened, or to the heading of the part', () => {
  it('Add as a customer: to "… is added to your customers."', async () => {
    await openForm();
    fireEvent.click(screen.getByRole('button', { name: 'Add Harbourview Property Group as a customer' }));
    const said = await screen.findByText('Harbourview Property Group is added to your customers.');
    await waitFor(() => expect(said).toBe(document.activeElement));
  });

  it('a saved Change: to "The changes are saved."', async () => {
    const job = accept();
    await openProject(job);
    openRow("Crew and foreman's link"); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    setDate('Finish', '2027-02-01');
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }));
    const said = await screen.findByText('The changes are saved.');
    await waitFor(() => expect(said).toBe(document.activeElement));
  });

  it('Reopen: to the job\'s heading', async () => {
    const job = accept();
    Object.assign(job, { status: 'closed', close_reason: 'finished', closed_on: '2026-12-27' });
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Reopen' }));
    await screen.findByRole('button', { name: 'Close the job' });
    await waitFor(() => expect(heading()).toBe(document.activeElement));
  });

  it('Back from the acceptance: to "Client accepted, open the job"', async () => {
    renderJobs({ path: pagePath(e, true), history: [pagePath(e)] });
    await screen.findByRole('button', { name: 'Open the job' });
    fireEvent.click(screen.getByTestId('browser-back'));
    const button = await screen.findByRole('button', { name: 'Client accepted, open the job' });
    await waitFor(() => expect(button).toBe(document.activeElement));
  });
});

describe('F-13: the words', () => {
  it('the note\'s hint only when an e-mail goes; never beside "No e-mail is sent."', async () => {
    await openForm();
    expect(screen.getByText('No e-mail is sent.')).toBeTruthy();
    expect(screen.queryByText('The foreman gets it in the e-mail.')).toBeNull();
    choose('Crew', /^Crew 1/);
    expect(screen.getByText('The foreman gets it in the e-mail.')).toBeTruthy();
  });

  it('who gets a copy: the superintendent and the project manager with an address; nobody: you', async () => {
    await openForm();
    choose('Crew', /^Crew 1/);
    expect(screen.getByText('You get a copy.')).toBeTruthy();
    choose('Superintendent', 'Sue Super');
    expect(screen.getByText('Sue Super gets a copy.')).toBeTruthy();
    choose('Project manager', 'Pat Manager');
    expect(screen.getByText('Sue Super gets a copy.')).toBeTruthy();
  });

  it('the job\'s e-mail part says who gets a copy; the items\' last cost column is "All costs"', async () => {
    const job = accept();
    await openProject(job);
    openRow("Crew and foreman's link"); // CON-7U: the part stands in this row
    const mail = screen.getByRole('heading', { level: 3, name: 'The e-mail' }).closest('div') as HTMLElement;
    expect(within(mail.parentElement as HTMLElement).getByText('Sue Super gets a copy.')).toBeTruthy();
    openRow('Work, prices and papers'); // CON-7U: the items stand in this row
    fireEvent.click(screen.getByRole('button', { name: 'Show planned costs' })); // CON-7U (AM-555 B 7): the costs are closed
    expect(screen.getByRole('columnheader', { name: 'All costs' })).toBeTruthy();
  });
});

describe('F-14: the head says how and when the client accepted, and the note', () => {
  it('"Accepted by purchase order, Dec 27, 2026" and the note', async () => {
    const job = accept({ acceptance_kind: 'po', client_po: 'PO-77', note: 'Gate code 4471' });
    await openProject(job);
    // CON-7U (AM-550 C 2): the head's details stand in the row "Work, prices and papers".
    const head = rowBody('Work, prices and papers');
    expect(within(head).getByText('Accepted by purchase order, Dec 27, 2026')).toBeTruthy();
    expect(within(head).getByText('Gate code 4471')).toBeTruthy();
  });
});

describe('F-15, F-18 (M12): the paper of the acceptance', () => {
  it('a refused second file keeps the first, which the acceptance names', async () => {
    await openForm();
    await fillMaple();
    await up().upload(input(), file('signed.pdf'));
    await screen.findByText('signed.pdf');
    const keptId = w.js.of('org-1').files.at(-1)!.id;
    w.answerNext('POST', (u) => u.endsWith('/acceptance-files/'), { status: 400, data: { file: ['File content is not a recognized JPG, PNG, WEBP, PDF, or HEIC.'] } });
    await up().upload(input(), file('notes.pdf'));
    await screen.findByText('File content is not a recognized JPG, PNG, WEBP, PDF, or HEIC.');
    expect(screen.getByText('signed.pdf')).toBeTruthy();
    fireEvent.click(openButton());
    await waitFor(() => expect(location()).toMatch(/^\/accounting\/projects\//));
    expect(lastAccept().acceptance_file_id).toBe(keptId);
  });

  it('M12: the answer for a file chosen earlier, coming after a newer one, is not used', async () => {
    await openForm();
    await fillMaple();
    const release = w.holdNext('POST', (u) => u.endsWith('/acceptance-files/'));
    await up().upload(input(), file('first.pdf'));
    await waitFor(() => expect(w.sent().filter((s) => s.endsWith('/acceptance-files/'))).toHaveLength(1));
    await up().upload(input(), file('second.pdf'));
    await screen.findByText('second.pdf');
    const secondId = w.js.of('org-1').files.at(-1)!.id;
    release();
    await settle(40);
    expect(screen.queryByText('first.pdf')).toBeNull();
    expect(screen.getByText('second.pdf')).toBeTruthy();
    fireEvent.click(openButton());
    await waitFor(() => expect(location()).toMatch(/^\/accounting\/projects\//));
    expect(lastAccept().acceptance_file_id).toBe(secondId);
  });
});

describe('F-18 (M9): the estimate\'s job lookup skips undone jobs', () => {
  it('an undone job of the same name is never read', async () => {
    const mine = accept({}, e);
    const other = seedMaple(w.es, 'org-1', 1);
    const theirs = accept({}, other);
    expect(w.js.action(theirs.id, 'undo', {}).status).toBe(200);
    renderJobs({ path: pagePath(e) });
    expect(await screen.findByRole('link', { name: `Job ${mine.job_number}` })).toBeTruthy();
    expect(w.sent()).not.toContain(`GET /construction/jobs/${theirs.id}/`);
  });
});

describe('F-19: while the acceptance is open, the version\'s other buttons are not there', () => {
  it('no Change the details, Download to revise, Upload a new version or Client PDF', async () => {
    await openForm();
    for (const name of ['Change the details', 'Download to revise', 'Upload a new version']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Client PDF' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('button', { name: 'Change the details' })).toBeTruthy();
  });
});

describe('a cleared Start', () => {
  it('"The start date is required." at the field before the press; nothing is sent', async () => {
    const job = accept();
    await openProject(job);
    openRow("Crew and foreman's link"); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    setDate('Start', '');
    fireEvent.click(screen.getByRole('button', { name: 'Save the changes' }));
    expect(await screen.findByText('The start date is required.')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText('Start'));
    expect(w.sent().some((s) => s.startsWith('PATCH'))).toBe(false);
  });
});

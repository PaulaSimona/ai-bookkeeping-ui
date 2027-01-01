// CON-4U commit 1 — "Client accepted, open the job" on the estimate's page
// (?accept=1), the acceptance's three parts, the server's refusals with their
// way on, the lost answer, another business in the middle, the paper, and the
// project's page saying "Job 26-001 is open." (AM-481, AM-519). Every answer
// from the stand-ins (jobsStub.ts copies con4's real answers).
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { DROPPED, LOST, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import { WORDS, NOTE_PRICE_EXPIRED, SENDING, NOT_SENT_WORDS } from '@/test/jobsStub';
import { constructionOrg } from '@/test/estimatesHarness';
import { seedMaple, type StubEstimate } from '@/test/estimatesStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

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
const writes = () => w.sent().filter((s) => !s.startsWith('GET'));
// Every acceptance SENT (a dropped one never reaches the stand-in) and its body.
const acceptCalls = () => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith('/accept/'));
const lastAccept = () => acceptCalls().at(-1)?.body as Record<string, unknown>;
const opened = (text: string) => screen.getByText(text).closest('[role="status"]') as HTMLElement;
const up = () => userEvent.setup({ applyAccept: false });
const pagePath = (est: StubEstimate, accept = false) => `/accounting/estimates/${est.id}${accept ? '?accept=1' : ''}`;

const openPage = async (est: StubEstimate = e, accept = false, history?: string[]) => {
  const view = renderJobs({ path: pagePath(est, accept), history });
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
const choose = (label: string, optionText: string | RegExp) => {
  const select = screen.getByRole('combobox', { name: label }) as HTMLSelectElement;
  const option = within(select).getByRole('option', { name: optionText }) as HTMLOptionElement;
  fireEvent.change(select, { target: { value: option.value } });
};
// The Maple St acceptance as the report made it: signed, Harbourview added
// as a customer, start 2027-01-04, Crew 1 with Dave Miller.
const fillMaple = async () => {
  signed();
  fireEvent.click(screen.getByRole('button', { name: 'Add Harbourview Property Group as a customer' }));
  await screen.findByText('Harbourview Property Group is added to your customers.');
  setDate('Start', '2027-01-04');
  choose('Crew', /^Crew 1/);
};

describe('the button on the estimate page', () => {
  it('stands beside the version in force while nothing is accepted and opens ?accept=1 (Back closes it)', async () => {
    await openPage();
    const button = await screen.findByRole('button', { name: 'Client accepted, open the job' });
    // "Download to revise" steps back beside it.
    expect(screen.getByRole('button', { name: 'Download to revise' }).className).not.toBe(button.className);
    fireEvent.click(button);
    await screen.findByRole('heading', { name: 'The client accepted V1' });
    expect(location()).toBe(pagePath(e, true));
    expect(screen.getByTestId('navtype').textContent).toBe('PUSH');
    expect(screen.queryByRole('button', { name: 'Client accepted, open the job' })).toBeNull();
    fireEvent.click(screen.getByTestId('browser-back'));
    await waitFor(() => expect(location()).toBe(pagePath(e)));
    expect(screen.queryByRole('heading', { name: 'The client accepted V1' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Client accepted, open the job' })).toBeTruthy();
    expect(writes()).toEqual([]);
  });

  it('is not offered for an older version shown, nor for an estimate without a version', async () => {
    const two = seedMaple(w.es, 'org-1', 2);
    renderJobs({ path: `/accounting/estimates/${two.id}?v=1` });
    await screen.findByRole('heading', { level: 1, name: two.job_name });
    await settle();
    expect(screen.queryByRole('button', { name: 'Client accepted, open the job' })).toBeNull();
    const none = seedMaple(w.es, 'org-1', 0);
    renderJobs({ path: pagePath(none, true) });
    await settle(60);
    expect(screen.queryByRole('heading', { name: /The client accepted/ })).toBeNull();
  });

  it('Cancel closes the form in place and gives the focus back to the button', async () => {
    await openPage(e, false);
    fireEvent.click(await screen.findByRole('button', { name: 'Client accepted, open the job' }));
    await screen.findByRole('button', { name: 'Open the job' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(location()).toBe(pagePath(e)));
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Client accepted, open the job'));
  });

  it('a reload keeps the form open and empty', async () => {
    const first = await openForm();
    signed();
    setDate('Start', '2027-01-04');
    first.unmount();
    await openForm();
    expect((screen.getByRole('radio', { name: 'Signed estimate' }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByLabelText('Start') as HTMLInputElement).value).toBe('');
    // CON-14d (AM-534 A): the amount shows as money.
    expect((screen.getByRole('textbox', { name: 'The client accepted' }) as HTMLInputElement).value).toBe('$80,452.00');
  });
});

describe('the form before the press', () => {
  it('fills what the server gave: the amount before tax, the holdback and the days to pay, the company day', async () => {
    await openForm();
    await waitFor(() => expect(screen.getByRole('heading', { name: 'The client accepted V1' })).toBe(document.activeElement));
    // CON-14d (AM-534 A): the amount shows as money.
    expect((screen.getByRole('textbox', { name: 'The client accepted' }) as HTMLInputElement).value).toBe('$80,452.00');
    expect(screen.getByText('Holdback 10% · Days to pay: 30')).toBeTruthy();
    const day = screen.getByLabelText('Day of the acceptance') as HTMLInputElement;
    expect(day.value).toBe('2026-12-27');
    expect(day.max).toBe('2026-12-27');
    // No planned start on V1: Start is empty and required.
    const start = screen.getByLabelText('Start') as HTMLInputElement;
    expect(start.value).toBe('');
    expect(start.required).toBe(true);
    // Neither kind is chosen; the PO number waits for "Purchase order".
    expect(screen.getAllByRole('radio').every((r) => !(r as HTMLInputElement).checked)).toBe(true);
    expect(screen.queryByLabelText('PO number')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Purchase order' }));
    expect(screen.getByLabelText('PO number')).toBeTruthy();
    signed();
    expect(screen.queryByLabelText('PO number')).toBeNull();
    expect(screen.getByText('PDF, JPEG, PNG or HEIC, up to 15 MB. You can add it later.')).toBeTruthy();
  });

  // AM-520 A R7 (F-7): the customers are read at once, to find the typed name among them.
  it('a typed client: "not in your customers yet", add it or choose one (the customers are read at once, to find the name)', async () => {
    await openForm();
    expect(await screen.findByText('Harbourview Property Group is not in your customers yet')).toBeTruthy();
    expect(screen.getByText('Add this client or choose another customer before you open the job.')).toBeTruthy();
    expect(w.sent().filter((s) => s.startsWith('GET /counterparties/'))).toEqual([
      'GET /counterparties/?role=client&page=1&page_size=200',
      // AM-588 B 3: in the books all the same? No name in the address.
      'GET /counterparties/?archived=false&page=1&page_size=200',
      'GET /counterparties/?archived=true&page=1&page_size=200',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Choose another customer' }));
    expect(screen.getByRole('combobox', { name: 'Customer' })).toBeTruthy();
  });

  it('a known client stands as it is, with no add and no list', async () => {
    const id = 'c11e0000-0000-4000-8000-0000000000aa';
    w.es.of('org-1').clients.push({ id, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
    e.client_id = id;
    await openForm();
    expect(screen.queryByRole('button', { name: /^Add .* as a customer$/ })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Customer' })).toBeNull();
  });

  it('the crew brings its foreman; the e-mail line names him, or says why none is sent', async () => {
    await openForm();
    expect(screen.getByText('No e-mail is sent.')).toBeTruthy();
    expect(screen.getByText('No foreman is chosen.')).toBeTruthy();
    expect(within(screen.getByRole('combobox', { name: 'Crew' })).getByRole('option', { name: 'Crew 1 · $58.00 an hour' })).toBeTruthy();
    choose('Crew', /^Crew 1/);
    expect((screen.getByRole('combobox', { name: 'Foreman' }) as HTMLSelectElement).selectedOptions[0].textContent).toBe('Dave Miller');
    expect(screen.getByText('Dave Miller gets an e-mail with the work and the hours, without a price.')).toBeTruthy();
    // AM-520 A R8 (F-13, review §9 #59).
    expect(screen.getByText("This gives the job its number and makes a project in your books. You'll find it under Projects.")).toBeTruthy();
  });

  it('a foreman without an address: "No e-mail is sent." with the reason', async () => {
    maple.dave!.email = '';
    await openForm();
    choose('Crew', /^Crew 1/);
    expect(screen.getByText('No e-mail is sent.')).toBeTruthy();
    expect(screen.getByText('Dave Miller has no e-mail address.')).toBeTruthy();
  });

  // CON-14d (AM-527 E 1): "The project manager may see prices" is gone, in every state.
  it('the project manager\'s price tick is gone, with or without a project manager; role and province wait under More', async () => {
    await openForm();
    expect(screen.queryByRole('checkbox', { name: 'The project manager may see prices' })).toBeNull();
    choose('Project manager', 'Pat Manager');
    expect(screen.queryByRole('checkbox', { name: 'The project manager may see prices' })).toBeNull();
    choose('Project manager', 'You');
    expect(screen.queryByRole('checkbox', { name: 'The project manager may see prices' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Province' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    expect((screen.getByRole('combobox', { name: 'Our role on the contract' }) as HTMLSelectElement).value).toBe('not_said');
    expect((screen.getByRole('combobox', { name: 'Province' }) as HTMLSelectElement).selectedOptions[0].textContent).toBe("Your company's province");
  });

  // CON-14d (AM-527 E 2): nobody has either role: neither field, one line, one link.
  it('no crew and no people: "You are the superintendent and the project manager." with "Add somebody"; no Area without areas', async () => {
    w = wireJobs(api as unknown as ApiMock, () => h.org.activeOrgId);
    maple = seedMapleJob(w, 'org-1', { people: false });
    await openForm(maple.e);
    expect(within(screen.getByRole('combobox', { name: 'Crew' })).getAllByRole('option').map((o) => o.textContent)).toEqual(['No crew']);
    expect(screen.queryByRole('combobox', { name: 'Superintendent' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Project manager' })).toBeNull();
    expect(screen.getAllByText('You are the superintendent and the project manager.')).toHaveLength(1);
    expect(screen.getAllByRole('link', { name: 'Add somebody' }).map((a) => a.getAttribute('href'))).toEqual(['/settings?tab=construction']);
    expect(screen.queryByRole('combobox', { name: 'Area' })).toBeNull();
  });

  it('areas on: Area is asked for, and the number carries it (GVA-01.26)', async () => {
    w = wireJobs(api as unknown as ApiMock, () => h.org.activeOrgId);
    maple = seedMapleJob(w, 'org-1', { areas: true });
    await openForm(maple.e);
    expect((screen.getByRole('combobox', { name: 'Area' }) as HTMLSelectElement).required).toBe(true);
    await fillMaple();
    fireEvent.click(openButton());
    // The server's own word at the field, the field in focus.
    await screen.findByText('Choose the area of the job.');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Area' })));
    choose('Area', 'GVA · Greater Vancouver');
    fireEvent.click(openButton());
    await screen.findByText('Job GVA-01.26 is open.');
    expect(lastAccept().area_id).toBe('a7ea0000-0000-4000-8000-000000000001');
  });
});

describe('Maple St: the press and after it', () => {
  it('sends only the keys of AcceptInput, opens the project with "Job 26-001 is open." and the e-mail answer', async () => {
    await openForm();
    await fillMaple();
    const posts = acceptCalls().length;
    fireEvent.click(openButton());
    await screen.findByText('Job 26-001 is open.');
    expect(acceptCalls()).toHaveLength(posts + 1);
    const client = w.es.of('org-1').clients.find((c) => c.name === 'Harbourview Property Group')!;
    expect(lastAccept()).toEqual({
      version_no: 1,
      acceptance_kind: 'signed_estimate',
      acceptance_date: '2026-12-27',
      contract_amount: '80452.00',
      client_id: client.id,
      start_date: '2027-01-04',
      crew_id: maple.crew!.id,
      foreman_id: maple.dave!.id,
    });
    const job = w.js.of('org-1').jobs[0];
    expect(location()).toBe(`/accounting/projects/${job.project.id}`);
    const box = opened('Job 26-001 is open.');
    await waitFor(() => expect(box).toBe(document.activeElement));
    expect([...box.querySelectorAll('p')].map((p) => p.textContent)).toEqual(['Job 26-001 is open.', SENDING.detail]);
    expect(w.js.of('org-1').emails).toHaveLength(1);
  });

  it('a price expired on the day: the server\'s note comes after "is open", then the e-mail\'s answer', async () => {
    w.cs.today = '2027-02-01';
    maple.dave!.email = '';
    await openForm();
    await fillMaple();
    fireEvent.click(openButton());
    await screen.findByText('Job 27-001 is open.');
    const box = opened('Job 27-001 is open.');
    expect([...box.querySelectorAll('p')].map((p) => p.textContent)).toEqual([
      'Job 27-001 is open.',
      NOTE_PRICE_EXPIRED.detail,
      NOT_SENT_WORDS.foreman_has_no_email,
    ]);
  });

  it('the estimate afterwards: "Accepted. Job 26-001" with its link; the refused buttons are gone', async () => {
    await openForm();
    await fillMaple();
    fireEvent.click(openButton());
    await screen.findByText('Job 26-001 is open.');
    const job = w.js.of('org-1').jobs[0];
    const view = await openPage();
    const link = await screen.findByRole('link', { name: 'Job 26-001' });
    expect(link.getAttribute('href')).toBe(`/accounting/projects/${job.project.id}`);
    expect(screen.getByText('Accepted.', { exact: false })).toBeTruthy();
    expect(screen.getByText('Extra work goes into a change order.')).toBeTruthy();
    for (const name of ['Download to revise', 'Change the details', 'Client accepted, open the job']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.queryByText('Upload a new version')).toBeNull();
    // ?accept=1 on an accepted estimate opens nothing.
    view.unmount();
    await openPage(e, true);
    await settle();
    expect(screen.queryByRole('heading', { name: /The client accepted/ })).toBeNull();
  });

  it('the job of the estimate cannot be read: says so, and "Try again" reads it again', async () => {
    await openForm();
    await fillMaple();
    fireEvent.click(openButton());
    await screen.findByText('Job 26-001 is open.');
    w.answerNext('GET', (u) => u.endsWith('/construction/jobs/'), { status: 500, data: { detail: 'Server error.' } });
    await openPage();
    await screen.findByText('Could not load the job of this estimate.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('link', { name: 'Job 26-001' });
  });
});

describe('the amount', () => {
  it('another amount: the server asks, both figures large, "Yes, the client accepted $78,000.00" — never by itself', async () => {
    await openForm();
    await fillMaple();
    const amount = screen.getByRole('textbox', { name: 'The client accepted' });
    fireEvent.change(amount, { target: { value: '78,000' } });
    fireEvent.click(openButton());
    await screen.findByText(WORDS.amount_differs);
    // CON-14e (AM-539 B 2): at the press the field shows what is sent.
    expect((amount as HTMLInputElement).value).toBe('$78,000.00');
    expect(lastAccept().contract_amount).toBe('78000.00');
    expect(lastAccept().confirm_amount).toBeUndefined();
    const asked = within(screen.getByText(WORDS.amount_differs).parentElement!);
    expect(asked.getByText('$80,452.00').className).toContain('text-2xl');
    expect(asked.getByText('$78,000.00').className).toContain('text-2xl');
    await settle();
    expect(acceptCalls()).toHaveLength(1);
    // Changing the amount takes the question away; typing it back brings it.
    fireEvent.change(amount, { target: { value: '79000' } });
    expect(screen.queryByText(WORDS.amount_differs)).toBeNull();
    fireEvent.change(amount, { target: { value: '78000.00' } });
    fireEvent.click(screen.getByRole('button', { name: 'Yes, the client accepted $78,000.00' }));
    await screen.findByText('Job 26-001 is open.');
    expect(lastAccept().confirm_amount).toBe(true);
    expect(w.js.of('org-1').jobs[0].contract_amount).toBe('78000.00');
  });

  // CON-14d (AM-533 A 2): letters do not go in; a wrong amount is said at the
  // field before the press, in the server's words.
  it('letters leave the field as it was; more than two decimals: its words at the field, before the press', async () => {
    await openForm();
    await fillMaple();
    const amount = screen.getByRole('textbox', { name: 'The client accepted' }) as HTMLInputElement;
    fireEvent.change(amount, { target: { value: 'eighty' } });
    expect(amount.value).toBe('$80,452.00');
    fireEvent.change(amount, { target: { value: '12.345' } });
    fireEvent.click(openButton());
    await screen.findByText('Ensure that there are no more than 2 decimal places.');
    expect(document.activeElement).toBe(amount);
    await settle();
    expect(acceptCalls()).toHaveLength(0);
  });
});

describe('refusals: the server\'s words and the way on', () => {
  it('nothing chosen of what the client gave: asked at the field, no call', async () => {
    await openForm();
    fireEvent.click(openButton());
    await screen.findByText('Choose what the client gave.');
    expect(acceptCalls()).toHaveLength(0);
  });

  it('client_required: the server\'s words at the client, the list opens', async () => {
    await openForm();
    // CON-T (AM-585 B 1): without a client nothing is sent any more; the server
    // may still say it (the estimate changed meanwhile), so it is made to.
    await fillMaple();
    w.answerNext('POST', (u) => u.endsWith('/accept/'), { status: 400, data: { code: 'client_required', detail: WORDS.client_required } });
    fireEvent.click(openButton());
    await screen.findByText(WORDS.client_required);
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Customer' })).toBe(document.activeElement));
  });

  it('a start missing: the server\'s word at Start, in focus', async () => {
    await openForm();
    signed();
    fireEvent.click(screen.getByRole('button', { name: 'Add Harbourview Property Group as a customer' }));
    await screen.findByText('Harbourview Property Group is added to your customers.');
    fireEvent.click(openButton());
    await screen.findByText('The start date is required.');
    expect(document.activeElement).toBe(screen.getByLabelText('Start'));
  });

  it('a finish before the start and a day later than today: each at its field', async () => {
    await openForm();
    await fillMaple();
    setDate('Finish', '2027-01-01');
    setDate('Day of the acceptance', '2026-12-28');
    fireEvent.click(openButton());
    await screen.findByText('The finish date may not be before the start date.');
    expect(screen.getByText('The day of the acceptance may not be later than today.')).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Day of the acceptance')));
  });

  it('reference_taken: the sentence above the button and the way to Projects', async () => {
    w.js.seedProject('org-1', { reference: '26-001', name: 'Old warehouse' });
    await openForm();
    await fillMaple();
    fireEvent.click(openButton());
    await screen.findByText(WORDS.reference_taken, { exact: false });
    expect(screen.getByRole('link', { name: 'Open Projects' }).getAttribute('href')).toBe('/accounting/projects');
    expect(w.js.of('org-1').jobs).toHaveLength(0);
  });

  it('projects_off: the sentence and the way to Settings → Projects', async () => {
    await openForm();
    await fillMaple();
    w.answerNext('POST', (u) => u.endsWith('/accept/'), { status: 409, data: { code: 'projects_off', detail: WORDS.projects_off } });
    fireEvent.click(openButton());
    await screen.findByText(WORDS.projects_off, { exact: false });
    expect(screen.getByRole('link', { name: 'Open Settings → Projects' }).getAttribute('href')).toBe('/settings?tab=projects');
  });

  it('version_not_current: a new version came meanwhile; the way on shows the version in force', async () => {
    await openForm();
    await fillMaple();
    w.es.storeVersion(e, (await import('@/test/estimatesStub')).MAPLE.v2_201, 'upload', 'Slab at 15 %');
    fireEvent.click(openButton());
    await screen.findByText(WORDS.version_not_current, { exact: false });
    fireEvent.click(screen.getByRole('button', { name: 'Show the current version' }));
    await waitFor(() => expect(location()).toBe(pagePath(e)));
    expect(screen.queryByRole('heading', { name: /The client accepted/ })).toBeNull();
    // The page read again: V2 is the version in force and has the button.
    await waitFor(() => expect(w.sent().filter((x) => x === `GET /construction/estimates/${e.id}/`).length).toBeGreaterThan(1));
  });

  it('estimate_accepted: accepted in another tab; the sentence and the way to its job', async () => {
    await openForm();
    await fillMaple();
    // The other tab: the same acceptance straight at the server.
    const other = w.js.accept(e.id, { version_no: 1, acceptance_kind: 'po', acceptance_date: '2026-12-27', client_id: lastClient(), start_date: '2027-01-05' });
    expect(other.status).toBe(201);
    fireEvent.click(openButton());
    await screen.findByText(WORDS.estimate_accepted, { exact: false });
    const link = await screen.findByRole('link', { name: 'Open job 26-001' });
    expect(link.getAttribute('href')).toBe(`/accounting/projects/${w.js.of('org-1').jobs[0].project.id}`);
  });
});
const lastClient = () => w.es.of('org-1').clients.find((c) => c.name === 'Harbourview Property Group')!.id;

describe('two presses, a lost answer, another business', () => {
  it('two presses in one moment make one call (Open the job, Add as a customer, Yes)', async () => {
    await openForm();
    signed();
    const add = screen.getByRole('button', { name: 'Add Harbourview Property Group as a customer' });
    act(() => {
      add.click();
      add.click();
    });
    await screen.findByText('Harbourview Property Group is added to your customers.');
    expect(w.sent().filter((s) => s.startsWith('POST /counterparties/'))).toHaveLength(1);
    setDate('Start', '2027-01-04');
    fireEvent.change(screen.getByRole('textbox', { name: 'The client accepted' }), { target: { value: '78000' } });
    act(() => {
      openButton().click();
      openButton().click();
    });
    await screen.findByText(WORDS.amount_differs);
    expect(acceptCalls()).toHaveLength(1);
    const yes = screen.getByRole('button', { name: 'Yes, the client accepted $78,000.00' });
    act(() => {
      yes.click();
      yes.click();
    });
    await screen.findByText('Job 26-001 is open.');
    expect(acceptCalls()).toHaveLength(2);
    expect(w.js.of('org-1').jobs).toHaveLength(1);
  });

  it('a lost answer: the estimate is read, found accepted, its project opens and says so; no second press', async () => {
    await openForm();
    await fillMaple();
    w.answerNext('POST', (u) => u.endsWith('/accept/'), LOST);
    fireEvent.click(openButton());
    await screen.findByText(/the acceptance is saved\. Job 26-001 is open\./);
    expect(acceptCalls()).toHaveLength(1);
    expect(location()).toBe(`/accounting/projects/${w.js.of('org-1').jobs[0].project.id}`);
  });

  it('a lost answer with nothing stored: "The job is not open", nothing sent again', async () => {
    await openForm();
    await fillMaple();
    w.answerNext('POST', (u) => u.endsWith('/accept/'), DROPPED);
    fireEvent.click(openButton());
    await screen.findByText('The job is not open. Press "Open the job" again.');
    await settle();
    expect(acceptCalls()).toHaveLength(1);
    expect(w.js.of('org-1').jobs).toHaveLength(0);
  });

  it('a lost answer and the check fails too: says so, "Check again" reads again', async () => {
    await openForm();
    await fillMaple();
    w.answerNext('POST', (u) => u.endsWith('/accept/'), LOST);
    w.answerNext('GET', (u) => u.endsWith(`/construction/estimates/${e.id}/`), DROPPED);
    fireEvent.click(openButton());
    await screen.findByText('We could not check whether the job is open.');
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await screen.findByText(/Job 26-001 is open\./);
    expect(acceptCalls()).toHaveLength(1);
  });

  it('another business chosen while the answer is out: nothing of A is shown or opened in B', async () => {
    w.cs.orgs['org-2'] = constructionOrg();
    const b = seedMaple(w.es, 'org-2', 1);
    const view = await openForm();
    await fillMaple();
    const release = w.holdNext('POST', (u) => u.endsWith('/accept/'));
    fireEvent.click(openButton());
    await settle();
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle(60);
    expect(location()).toBe(pagePath(e, true));
    expect(screen.queryByText(/is open\./)).toBeNull();
    // The project page of A's job, reached in B, shows no hand-over.
    view.unmount();
    renderJobs({ path: `/accounting/projects/${w.js.of('org-1').jobs[0].project.id}` });
    await settle(60);
    expect(screen.queryByText(/is open\./)).toBeNull();
    expect(b.id).not.toBe(e.id);
  });

  it('the opened notice leaves at a change of business, and does not come back', async () => {
    w.cs.orgs['org-2'] = constructionOrg();
    const view = await openForm();
    await fillMaple();
    fireEvent.click(openButton());
    await screen.findByText('Job 26-001 is open.');
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    await settle();
    expect(screen.queryByText('Job 26-001 is open.')).toBeNull();
    h.org.activeOrgId = 'org-1';
    view.rerenderSame();
    await settle();
    expect(screen.queryByText('Job 26-001 is open.')).toBeNull();
  });

  it('the opened notice is said once: a reload of the project page does not say it again', async () => {
    await openForm();
    await fillMaple();
    fireEvent.click(openButton());
    await screen.findByText('Job 26-001 is open.');
    const path = location();
    renderJobs({ path });
    await settle(60);
    expect(screen.getAllByText('Job 26-001 is open.')).toHaveLength(1);
  });
});

describe('the paper', () => {
  const file = (name: string, size = 2048, type = 'application/pdf') => {
    const f = new File(['x'], name, { type });
    Object.defineProperty(f, 'size', { value: size });
    return f;
  };
  const input = () => document.querySelector('input[type="file"]') as HTMLInputElement;

  it('chosen: sent at once without a job, named in the acceptance; taken off: not named', async () => {
    await openForm();
    await fillMaple();
    await up().upload(input(), file('signed.pdf'));
    await screen.findByText('signed.pdf');
    const upload = w.configs().find((c) => c.url.endsWith('/acceptance-files/'))!;
    expect((upload.body as FormData).get('job')).toBeNull();
    // AM-520 A R9 (F-13, review §9 #15).
    fireEvent.click(screen.getByRole('button', { name: 'Remove' }));
    expect(screen.queryByText('signed.pdf')).toBeNull();
    await up().upload(input(), file('signed-2.pdf'));
    await screen.findByText('signed-2.pdf');
    fireEvent.click(openButton());
    await screen.findByText('Job 26-001 is open.');
    const kept = w.js.of('org-1').files.find((f) => f.shown_name === 'signed-2.pdf')!;
    expect(lastAccept().acceptance_file_id).toBe(kept.id);
    expect(kept.state).toBe('kept');
  });

  it('refused files: the server\'s words, nothing named in the acceptance', async () => {
    await openForm();
    for (const [f, words] of [
      [file('photo.webp', 100, 'image/webp'), 'Only PDF, JPEG, PNG and HEIC files are accepted.'],
      [file('big.pdf', 16 * 1024 * 1024), 'File exceeds the 15 MB upload limit.'],
      [file('empty.pdf', 0), 'The uploaded file is empty.'],
      [file('unreadable.heic', 100, 'image/heic'), 'This HEIC picture could not be read. Send it as a JPEG or a PDF.'],
    ] as const) {
      await up().upload(input(), f);
      await screen.findByText(words);
    }
    await fillMaple();
    fireEvent.click(openButton());
    await screen.findByText('Job 26-001 is open.');
    expect(lastAccept().acceptance_file_id).toBeUndefined();
  });

  it('a lost upload answer: says so; the press waits while a paper is uploading', async () => {
    await openForm();
    await fillMaple();
    w.answerNext('POST', (u) => u.endsWith('/acceptance-files/'), DROPPED);
    await up().upload(input(), file('signed.pdf'));
    await screen.findByText('We could not hear back from the server. Choose the file again.');
    const release = w.holdNext('POST', (u) => u.endsWith('/acceptance-files/'));
    await up().upload(input(), file('again.pdf'));
    fireEvent.click(openButton());
    await screen.findByText('The paper is still uploading.');
    expect(acceptCalls()).toHaveLength(0);
    release();
    await screen.findByText('again.pdf');
  });

  it('a paper chosen under business A is never named in an acceptance of business B', async () => {
    w.cs.orgs['org-2'] = constructionOrg({});
    w.cs.orgs['org-2'].persons = [];
    const b = seedMaple(w.es, 'org-2', 1);
    const view = await openForm();
    const release = w.holdNext('POST', (u) => u.endsWith('/acceptance-files/'));
    await up().upload(input(), file('signed-a.pdf'));
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle(60);
    view.unmount();
    await openForm(b);
    expect(screen.queryByText('signed-a.pdf')).toBeNull();
    signed();
    fireEvent.click(screen.getByRole('button', { name: 'Add Harbourview Property Group as a customer' }));
    await screen.findByText('Harbourview Property Group is added to your customers.');
    setDate('Start', '2027-01-04');
    fireEvent.click(openButton());
    await waitFor(() => expect(acceptCalls().length).toBe(1));
    expect(lastAccept().acceptance_file_id).toBeUndefined();
  });
});

describe('the company day and privacy', () => {
  it('the day is the company\'s, never the browser\'s (23:59 and after midnight)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-28T07:59:00Z'));
    await openForm();
    expect((screen.getByLabelText('Day of the acceptance') as HTMLInputElement).value).toBe('2026-12-27');
    vi.setSystemTime(new Date('2026-12-28T08:01:00Z'));
    expect((screen.getByLabelText('Day of the acceptance') as HTMLInputElement).max).toBe('2026-12-27');
  });

  it('a settings answer without the day: no default and no limit, the server decides', async () => {
    w.cs.sendsToday = false;
    await openForm();
    const day = screen.getByLabelText('Day of the acceptance') as HTMLInputElement;
    expect(day.value).toBe('');
    expect(day.max).toBe('');
  });

  it('no name, amount or file name in the address, the title, the stores or the console', async () => {
    const said = vi.spyOn(console, 'log');
    const warned = vi.spyOn(console, 'warn');
    const erred = vi.spyOn(console, 'error');
    const title = document.title;
    await openForm();
    await fillMaple();
    await up().upload(document.querySelector('input[type="file"]') as HTMLInputElement, new File(['x'], 'signed.pdf', { type: 'application/pdf' }));
    await screen.findByText('signed.pdf');
    fireEvent.click(openButton());
    await screen.findByText('Job 26-001 is open.');
    const secrets = ['Harbourview', 'Dave', 'Miller', '80452', '80,452', 'signed.pdf', '58.00', 'maple.example'];
    const seen = [location(), document.title, JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage }),
      ...[said, warned, erred].flatMap((s) => s.mock.calls.map((c) => c.map(String).join(' ')))].join('\n');
    for (const s of secrets) expect(seen).not.toContain(s);
    expect(document.title).toBe(title);
    // The addresses the screens called carry no name or amount either.
    for (const s of secrets) expect(w.sent().join('\n')).not.toContain(s);
  });

  it('a 200-letter job name and a long client name still give the button and the form', async () => {
    const long = seedMaple(w.es, 'org-1', 1);
    long.job_name = 'W'.repeat(200);
    long.client_name = 'H'.repeat(200);
    await openPage(long);
    fireEvent.click(await screen.findByRole('button', { name: 'Client accepted, open the job' }));
    await screen.findByText(`${'H'.repeat(200)} is not in your customers yet`);
  });

  it('role and province are sent only when chosen; the note goes as written', async () => {
    await openForm();
    await fillMaple();
    fireEvent.click(screen.getByRole('button', { name: 'More' }));
    choose('Our role on the contract', 'Subcontractor');
    choose('Province', 'AB');
    choose('Superintendent', 'Sue Super');
    choose('Project manager', 'Pat Manager');
    fireEvent.change(screen.getByLabelText('Note'), { target: { value: 'Gate code 4411' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Purchase order' }));
    fireEvent.change(screen.getByLabelText('PO number'), { target: { value: ' PO-7781 ' } });
    fireEvent.click(openButton());
    await screen.findByText('Job 26-001 is open.');
    expect(lastAccept()).toMatchObject({
      acceptance_kind: 'po', client_po: 'PO-7781', contract_role: 'subcontractor', province: 'AB',
      superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id, note: 'Gate code 4411',
    });
  });
});

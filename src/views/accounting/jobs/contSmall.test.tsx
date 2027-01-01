// CON-T, the five small points before its merge (AM-590 A): a customer renamed
// after the Excel file was uploaded is offered by name; no second dot after a
// name; the customers' list can be asked again; "Choose another customer"
// while the page looks in the books; the list opens when he is refused.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { DROPPED, findJobHeading, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import { clientDiffers } from '@/test/jobsStub';
import type { StubEstimate } from '@/test/estimatesStub';
import * as R from './reportTexts';
import * as T from './texts';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

// The name in the Excel file, and the customer's name since he was renamed.
const TYPED = 'Cedar Ridge Homes';
const RENAMED = 'Cedar Ridge Homes Ltd.';
const OAK = 'Oak Ave Owner';
const CEDAR_ID = 'ceda0000-0000-4000-8000-000000000001';
const TWIN_ID = 'ceda0000-0000-4000-8000-000000000002';
const OAK_ID = '0a000000-0000-4000-8000-000000000001';
const SERVERS = [['the older server', false], ['the new server', true]] as const;
// AM-590 A 1, word for word.
const QUESTION = 'This estimate was made for Cedar Ridge Homes Ltd., who is in your customers. The Excel file says Cedar Ridge Homes. Who is the client?';
const ADD = `Add ${TYPED} as a customer`;
const ANOTHER = 'Choose another customer';
const NOT_YET = `${TYPED} is not in your customers yet`;
const FAILED = 'Could not load your customers.';
const GOES = `The job and its invoices go to ${RENAMED}`;

let w: JobWired;
let e: StubEstimate;
beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireJobs(mock, () => h.org.activeOrgId);
  e = seedMapleJob(w, 'org-1').e;
  e.client_name = TYPED;
  addClient(OAK_ID, OAK);
});

const settle = (ms = 30) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const clients = () => w.es.of('org-1').clients;
const addClient = (id: string, name: string, more: { archived?: boolean; is_client?: boolean } = {}) => clients().push({ id, name, is_client: true, archived: false, ...more } as never);
// The estimate was made for him, his Excel file came back, he was renamed.
const renamed = () => {
  addClient(CEDAR_ID, RENAMED);
  e.client_id = CEDAR_ID;
};
const calls = (end: string) => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith(end)).map((c) => c.body as Record<string, unknown>);
const acceptCalls = () => calls('/accept/');
const adds = () => calls('/counterparties/');
const jobs = () => w.js.of('org-1').jobs;
const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => fireEvent.click(button(name));
const LIST = (u: string) => u.includes('/counterparties/') && u.includes('role=client');
const BOOKS = (u: string) => u === '/api/accounting/counterparties/';
const openForm = async () => {
  const view = renderJobs({ path: `/accounting/estimates/${e.id}?accept=1` });
  await screen.findByRole('button', { name: 'Open the job' });
  await settle();
  fireEvent.click(screen.getByRole('radio', { name: 'Signed estimate' }));
  fireEvent.change(screen.getByLabelText('Start'), { target: { value: '2026-12-20' } });
  return view;
};
const theJob = () => screen.getByRole('group', { name: 'The job' });
const firstLine = () => theJob().querySelector('legend')!.nextElementSibling?.textContent ?? '';
// The buttons of the part "Client", in their order (the next field is "Start").
const offered = () =>
  within(theJob())
    .getAllByRole('button')
    .map((b) => b.textContent)
    .filter((t) => t !== 'More');
const list = () => screen.getByRole('combobox', { name: 'Customer' }) as HTMLSelectElement;
const choose = async (text: string) => {
  await waitFor(() => expect(within(list()).queryByRole('option', { name: text })).not.toBeNull());
  fireEvent.change(list(), { target: { value: (within(list()).getByRole('option', { name: text }) as HTMLOptionElement).value } });
};
const openedJob = async () => {
  await waitFor(() => expect(screen.getByTestId('location').textContent).toMatch(/^\/accounting\/projects\//));
  await findJobHeading('26-001');
};
const nobody = () => expect(theJob().textContent).not.toContain('The job and its invoices go to');

describe.each(SERVERS)('1: the customer was renamed after the upload, %s', (_name, contT) => {
  beforeEach(() => {
    w.js.contT = contT;
    renamed();
  });
  // The new server asks when the two names differ.
  const yesIfAsked = async (name: string) => {
    if (contT) {
      await screen.findByText(clientDiffers(TYPED, name));
      expect(jobs()).toHaveLength(0);
      press(`Yes, ${name} is the client`);
    }
    await openedJob();
  };

  it('the question in place of "… is not in your customers yet"; three buttons of one weight, none blue; nobody is chosen', async () => {
    await openForm();
    expect(within(theJob()).getByText(QUESTION)).toBeTruthy();
    expect(theJob().textContent).not.toContain('not in your customers yet');
    expect(offered()).toEqual([RENAMED, ADD, ANOTHER]);
    expect(offered().map((t) => button(t!).className)).toEqual(Array(3).fill(button('Cancel').className));
    expect(button('Cancel').className).not.toBe(button('Open the job').className);
    nobody();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(acceptCalls()).toEqual([]);
    expect(adds()).toEqual([]);
  });

  it('"Open the job" without an answer: nothing is sent, the same question in red and in focus', async () => {
    await openForm();
    press('Open the job');
    await settle();
    expect(acceptCalls()).toEqual([]);
    const said = screen.getByRole('alert');
    expect(said.textContent).toBe(QUESTION);
    expect(said.className).toContain('text-red-700');
    expect(document.activeElement).toBe(said);
    expect(theJob().textContent!.split('Who is the client?')).toHaveLength(2);
    expect(offered()).toEqual([RENAMED, ADD, ANOTHER]);
  });

  it('his name: chosen as in the list, the job and the project are his, no second customer', async () => {
    await openForm();
    press(RENAMED);
    expect(list().value).toBe(CEDAR_ID);
    expect(firstLine()).toBe(GOES);
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(theJob().textContent).not.toContain('not in your customers yet');
    expect(offered()).toEqual([]);
    await waitFor(() => expect(document.activeElement).toBe(list()));
    expect(acceptCalls()).toEqual([]);
    press('Open the job');
    await yesIfAsked(RENAMED);
    expect(acceptCalls().map((b) => [b.client_id, b.confirm_client])).toEqual(contT ? [[CEDAR_ID, undefined], [CEDAR_ID, true]] : [[CEDAR_ID, undefined]]);
    expect(jobs()[0].project.customer_id).toBe(CEDAR_ID);
    expect(adds()).toEqual([]);
    expect(clients().filter((c) => c.name.startsWith(TYPED))).toHaveLength(1);
  });

  it('"Add": the name of the file is the new customer, and the job is the new one\'s, without a question', async () => {
    await openForm();
    press(ADD);
    await screen.findByText(`${TYPED} is added to your customers.`);
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(firstLine()).toBe(`The job and its invoices go to ${TYPED}.`);
    press('Open the job');
    await openedJob();
    expect(adds()).toEqual([{ name: TYPED, is_client: true }]);
    expect(acceptCalls()).toHaveLength(1);
    expect(jobs()[0].project.customer_id).toBe(clients().find((c) => c.name === TYPED)!.id);
  });

  it('"Choose another customer": the list opens, the question stays until one is chosen, and comes back when he is taken away', async () => {
    await openForm();
    press(ANOTHER);
    expect(list().value).toBe('');
    expect(screen.getByText(QUESTION)).toBeTruthy();
    expect(offered()).toEqual([RENAMED, ADD]);
    nobody();
    await choose(OAK);
    expect(screen.queryByText(QUESTION)).toBeNull();
    expect(theJob().textContent).not.toContain('not in your customers yet');
    expect(offered()).toEqual([]);
    fireEvent.change(list(), { target: { value: '' } });
    expect(screen.getByText(QUESTION)).toBeTruthy();
    expect(offered()).toEqual([RENAMED, ADD]);
    await choose(OAK);
    expect(firstLine()).toBe(`The job and its invoices go to ${OAK}.`);
    press('Open the job');
    await yesIfAsked(OAK);
    expect(jobs()[0].project.customer_id).toBe(OAK_ID);
  });

  it('a second person links another customer meanwhile: the one he pressed gets the job', async () => {
    await openForm();
    e.client_id = OAK_ID;
    press(RENAMED);
    press('Open the job');
    await yesIfAsked(RENAMED);
    expect(jobs()[0].project.customer_id).toBe(CEDAR_ID);
  });

  it('a second person takes the link away meanwhile: the same', async () => {
    await openForm();
    e.client_id = null;
    press(RENAMED);
    press('Open the job');
    await yesIfAsked(RENAMED);
    expect(jobs()[0].project.customer_id).toBe(CEDAR_ID);
  });

  it('a second person archives him meanwhile: refused with the reason, another one is chosen', async () => {
    await openForm();
    clients().find((c) => c.id === CEDAR_ID)!.archived = true;
    press(RENAMED);
    press('Open the job');
    expect(await screen.findByText('This customer is archived.')).toBeTruthy();
    expect(jobs()).toHaveLength(0);
    await choose(OAK);
    press('Open the job');
    await yesIfAsked(OAK);
    expect(jobs()[0].project.customer_id).toBe(OAK_ID);
  });
});

describe('1: the new server asks, and he says "Choose again"', () => {
  it('the question again, nobody chosen, and both ways go on', async () => {
    w.js.contT = true;
    renamed();
    await openForm();
    press(RENAMED);
    press('Open the job');
    await screen.findByText(clientDiffers(TYPED, RENAMED));
    press('Choose again');
    await waitFor(() => expect(document.activeElement).toBe(list()));
    expect(list().value).toBe('');
    nobody();
    expect(screen.getByText(QUESTION)).toBeTruthy();
    expect(offered()).toEqual([RENAMED, ADD]);
    press('Open the job');
    await settle();
    expect(acceptCalls()).toHaveLength(1);
    expect(document.activeElement?.textContent).toBe(QUESTION);
    press(ADD);
    await screen.findByText(`${TYPED} is added to your customers.`);
    press('Open the job');
    await openedJob();
    expect(jobs()[0].project.customer_id).not.toBe(CEDAR_ID);
  });
});

describe('1: as before', () => {
  it('one customer has the typed name, another one is linked: the typed one, without a question', async () => {
    renamed();
    addClient(TWIN_ID, TYPED);
    await openForm();
    expect(theJob().textContent).not.toContain('Who is the client?');
    expect(firstLine()).toBe(`The job and its invoices go to ${TYPED}.`);
  });

  it('two customers of the typed name: one of them is to be chosen', async () => {
    renamed();
    addClient(TWIN_ID, TYPED);
    addClient('ceda0000-0000-4000-8000-000000000003', 'CEDAR ridge homes');
    await openForm();
    expect(within(theJob()).getByText(`You have 2 customers named ${TYPED}. Choose one before you open the job.`)).toBeTruthy();
    expect(theJob().textContent).not.toContain('Who is the client?');
    expect(offered()).toEqual(['Choose a customer']);
  });

  it.each([
    ['archived', { archived: true }],
    ['a supplier', { is_client: false }],
    ['gone', null],
  ])('the linked one is %s: "… is not in your customers yet" and the blue "Add"', async (_state, more) => {
    renamed();
    const at = clients().findIndex((c) => c.id === CEDAR_ID);
    if (more) Object.assign(clients()[at], more);
    else clients().splice(at, 1);
    await openForm();
    expect(within(theJob()).getByText(NOT_YET)).toBeTruthy();
    expect(offered()).toEqual([ADD, ANOTHER]);
    expect(button(ADD).className).toBe(button('Open the job').className);
    expect(theJob().textContent).not.toContain('Who is the client?');
  });

  it('the typed name is in the books, archived: said, with "Open Clients"', async () => {
    renamed();
    addClient(TWIN_ID, TYPED, { archived: true });
    await openForm();
    expect(within(theJob()).getByText(`${TYPED} is in your books, but archived.`)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open Clients' })).toBeTruthy();
    expect(offered()).toEqual([ANOTHER]);
  });

  it('no link, and the list fails: "Add" as before', async () => {
    w.answerNext('GET', LIST, DROPPED);
    await openForm();
    expect(offered()).toEqual([ADD, ANOTHER]);
  });
});

describe('1: the customers\' list is slow, or fails', () => {
  beforeEach(renamed);

  it('slow: nothing is offered and nothing is sent before it has come; then the question', async () => {
    const release = w.holdNext('GET', LIST);
    await openForm();
    expect(offered()).toEqual([]);
    press('Open the job');
    await settle();
    expect(acceptCalls()).toEqual([]);
    release();
    expect(await screen.findByText(QUESTION)).toBeTruthy();
    expect(offered()).toEqual([RENAMED, ADD, ANOTHER]);
  });

  it('failed: no "Add", as the linked one may be there; "Try again" brings the question', async () => {
    w.answerNext('GET', LIST, { status: 500, data: {} });
    await openForm();
    expect(offered()).toEqual(['Try again']);
    expect(within(theJob()).getByText(FAILED)).toBeTruthy();
    press('Open the job');
    await settle();
    expect(acceptCalls()).toEqual([]);
    expect(document.activeElement?.textContent).toBe(FAILED);
    expect(screen.getByRole('alert').textContent).toBe(FAILED);
    press('Try again');
    expect(await screen.findByText(QUESTION)).toBeTruthy();
    expect(theJob().textContent).not.toContain(FAILED);
    expect(offered()).toEqual([RENAMED, ADD, ANOTHER]);
  });

  it('the look in the books fails: the question all the same', async () => {
    w.answerNext('GET', BOOKS, DROPPED);
    w.answerNext('GET', BOOKS, DROPPED);
    await openForm();
    expect(within(theJob()).getByText(QUESTION)).toBeTruthy();
  });
});

describe('2: no second dot after a name', () => {
  it.each([
    ['Cedar Ridge Homes Ltd.', 'Cedar Ridge Homes Ltd.'],
    ['Cedar Ridge Homes Inc.', 'Cedar Ridge Homes Inc.'],
    ['Cedar Ridge Homes Ltd', 'Cedar Ridge Homes Ltd.'],
    ['Obras S.A.', 'Obras S.A.'],
    ['...', '...'],
    ['.', '.'],
  ])('%s', (name, ended) => {
    expect(T.goesTo(name)).toBe(`The job and its invoices go to ${ended}`);
    expect(T.sameNames(2, name)).toBe(`You have 2 customers named ${ended} Choose one before you open the job.`);
    expect(T.whoIsClient('Oak', name)).toBe(`This estimate was made for Oak, who is in your customers. The Excel file says ${ended} Who is the client?`);
    expect(T.whoIsClient(name, 'Oak')).toBe(`This estimate was made for ${name}, who is in your customers. The Excel file says Oak. Who is the client?`);
  });

  it('the people of a job: the link by e-mail, the copied link, a rate that is missing', () => {
    expect(R.emailed('J.')).toBe('E-mailed to J.');
    expect(R.emailed('Dave')).toBe('E-mailed to Dave.');
    expect(R.copiedFor('J.')).toBe('Link copied. Paste it into a message to J.');
    expect(R.copiedFor('Dave')).toBe('Link copied. Paste it into a message to Dave.');
    expect(R.rateMissing(['Dave Miller', 'Ray Cole Jr.'])).toBe('No rate on this day for Dave Miller and Ray Cole Jr. Add it in Settings → Construction, then correct the report.');
    expect(R.rateMissing(['Dave Miller'])).toBe('No rate on this day for Dave Miller. Add it in Settings → Construction, then correct the report.');
  });

  it('in the form: a typed name that ends in a dot', async () => {
    e.client_name = RENAMED;
    addClient(CEDAR_ID, RENAMED);
    await openForm();
    expect(firstLine()).toBe(GOES);
  });
});

describe('3: "Try again" beside "Could not load your customers."', () => {
  const PO = 'PO-4471';
  const typeAll = () => {
    fireEvent.click(screen.getByRole('radio', { name: 'Purchase order' }));
    fireEvent.change(screen.getByLabelText('PO number'), { target: { value: PO } });
    fireEvent.change(screen.getByRole('textbox', { name: 'The client accepted' }), { target: { value: '78000' } });
    fireEvent.change(screen.getByRole('textbox', { name: 'Note' }), { target: { value: 'Gate code 4471' } });
  };
  // Shown as money once the form was sent (CON-14e).
  const typedStill = (money: string) => {
    expect((screen.getByLabelText('PO number') as HTMLInputElement).value).toBe(PO);
    expect((screen.getByRole('textbox', { name: 'The client accepted' }) as HTMLInputElement).value).toBe(money);
    expect((screen.getByRole('textbox', { name: 'Note' }) as HTMLTextAreaElement).value).toBe('Gate code 4471');
    expect((screen.getByLabelText('Start') as HTMLInputElement).value).toBe('2026-12-20');
  };

  it('a linked customer, "Choose again", and the list fails twice: asked again, nothing typed is lost, opened', async () => {
    w.js.contT = true;
    e.client_name = '';
    e.client_id = OAK_ID;
    addClient(CEDAR_ID, RENAMED);
    await openForm();
    typeAll();
    e.client_name = 'Birch Homes';
    press('Open the job');
    await screen.findByText(clientDiffers('Birch Homes', OAK));
    w.answerNext('GET', LIST, { status: 502, data: '' as never });
    press('Choose again');
    expect(await screen.findByText(FAILED)).toBeTruthy();
    expect(button('Try again').parentElement!.contains(screen.getByText(FAILED))).toBe(true);
    w.answerNext('GET', LIST, DROPPED);
    press('Try again');
    await settle();
    expect(screen.getByText(FAILED)).toBeTruthy();
    typedStill('$78,000.00');
    press('Try again');
    await choose(RENAMED);
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    typedStill('$78,000.00');
    press('Open the job');
    await screen.findByText(clientDiffers('Birch Homes', RENAMED));
    expect(acceptCalls()[1]).toMatchObject({ client_id: CEDAR_ID, client_po: PO, contract_amount: '78000.00', note: 'Gate code 4471', start_date: '2026-12-20' });
  });

  it('an estimate without a client: the same', async () => {
    e.client_name = '';
    w.answerNext('GET', LIST, DROPPED);
    await openForm();
    typeAll();
    expect(within(theJob()).getByText(FAILED)).toBeTruthy();
    press('Try again');
    await choose(OAK);
    typedStill('78000');
    expect(firstLine()).toBe(`The job and its invoices go to ${OAK}.`);
  });
});

describe('4: while the page looks in the books', () => {
  it('"Choose another customer" stands beside "Loading…"; the look never answers: another one is chosen, and the job opens', async () => {
    w.js.contT = true;
    w.holdNext('GET', BOOKS);
    w.holdNext('GET', BOOKS);
    await openForm();
    const loading = within(theJob()).getByText('Loading…');
    expect(offered()).toEqual([ANOTHER]);
    expect(button(ANOTHER).parentElement!.contains(loading)).toBe(true);
    press(ANOTHER);
    await choose(OAK);
    expect(firstLine()).toBe(`The job and its invoices go to ${OAK}.`);
    press('Open the job');
    await screen.findByText(clientDiffers(TYPED, OAK));
    press(`Yes, ${OAK} is the client`);
    await openedJob();
    expect(jobs()[0].project.customer_id).toBe(OAK_ID);
  });

  it('pressed while it looks: said, and the button stays; the answer comes: as before', async () => {
    const one = w.holdNext('GET', BOOKS);
    const two = w.holdNext('GET', BOOKS);
    await openForm();
    press('Open the job');
    await settle();
    expect(acceptCalls()).toEqual([]);
    expect(screen.getByRole('alert').textContent).toContain('Your customers are still loading.');
    expect(offered()).toEqual([ANOTHER]);
    one();
    two();
    expect(await screen.findByText(NOT_YET)).toBeTruthy();
    expect(offered()).toEqual([ADD, ANOTHER]);
  });
});

describe('5: the server refuses the customer', () => {
  it.each([
    ['archived', { archived: true }, 'This customer is archived.'],
    ['made a supplier', { is_client: false }, 'This company is not marked as a customer.'],
  ])('a linked one is %s while the form is open: the reason, the list opens, another one is chosen, opened', async (_state, more, words) => {
    e.client_name = '';
    e.client_id = OAK_ID;
    addClient(CEDAR_ID, RENAMED);
    await openForm();
    expect(screen.queryByRole('combobox', { name: 'Customer' })).toBeNull();
    Object.assign(clients().find((c) => c.id === OAK_ID)!, more);
    press('Open the job');
    expect(await screen.findByText(words)).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Customer' })).not.toBeNull();
    await choose(RENAMED);
    press('Open the job');
    await openedJob();
    expect(jobs()[0].project.customer_id).toBe(CEDAR_ID);
  });
});

// CON-T, the repairs after its review (AM-588 B 1–5): the customer the page
// names is the one that is sent, also when somebody changed the link
// meanwhile; each question comes into sight and takes the focus; a client who
// cannot be used is said before the press.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { DROPPED, findJobHeading, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import { WORDS, clientDiffers } from '@/test/jobsStub';
import type { StubEstimate } from '@/test/estimatesStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

const CEDAR = 'Cedar Ridge Homes';
const OAK = 'Oak Ave Owner';
const BIRCH = 'Birch Ltd';
const OAK_ID = '0a000000-0000-4000-8000-000000000001';
const BIRCH_ID = '0b000000-0000-4000-8000-000000000001';
const CEDAR_ID = 'ceda0000-0000-4000-8000-000000000001';
const SERVERS = [['the older server', false], ['the new server', true]] as const;
const GONE = 'This client is not in your customers any more';
const ARCHIVED = `${CEDAR} is in your books, but archived.`;
const NOT_MARKED = `${CEDAR} is in your books, but not marked as a customer.`;
const CHOOSE = 'Choose a customer before you open the job.';
const DIFFERS = WORDS.amount_differs;

let w: JobWired;
let e: StubEstimate;
// jsdom has no layout: who was brought into sight, in order.
let sights: Element[];
beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireJobs(mock, () => h.org.activeOrgId);
  e = seedMapleJob(w, 'org-1').e;
  e.client_name = CEDAR;
  sights = [];
  Element.prototype.scrollIntoView = function into(this: Element) {
    sights.push(this);
  };
  addClient(OAK_ID, OAK);
});
afterEach(() => {
  Element.prototype.scrollIntoView = () => {};
});

const settle = (ms = 30) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const clients = () => w.es.of('org-1').clients;
const addClient = (id: string, name: string, more: { archived?: boolean; is_client?: boolean } = {}) => clients().push({ id, name, is_client: true, archived: false, ...more } as never);
const acceptCalls = () => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith('/accept/')).map((c) => c.body as Record<string, unknown>);
const adds = () => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith('/counterparties/'));
const jobs = () => w.js.of('org-1').jobs;
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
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
const list = () => screen.getByRole('combobox', { name: 'Customer' }) as HTMLSelectElement;
const choose = async (text: string) => {
  await waitFor(() => expect(within(list()).queryByRole('option', { name: text })).not.toBeNull());
  fireEvent.change(list(), { target: { value: (within(list()).getByRole('option', { name: text }) as HTMLOptionElement).value } });
};
const amount = (value: string) => fireEvent.change(screen.getByRole('textbox', { name: 'The client accepted' }), { target: { value } });
const openedJob = async () => {
  await waitFor(() => expect(screen.getByTestId('location').textContent).toMatch(/^\/accounting\/projects\//));
  await findJobHeading('26-001');
};
const linkTo = (id: string) => {
  e.client_name = '';
  e.client_id = id;
};

describe.each(SERVERS)('B 1: the customer the page names is always sent, %s', (_name, contT) => {
  beforeEach(() => {
    w.js.contT = contT;
    addClient(BIRCH_ID, BIRCH);
    linkTo(OAK_ID);
  });

  it('a linked client: sent by its id, without a question', async () => {
    await openForm();
    expect(firstLine()).toBe(`The job and its invoices go to ${OAK}.`);
    press('Open the job');
    await openedJob();
    expect(acceptCalls()).toHaveLength(1);
    expect(acceptCalls()[0].client_id).toBe(OAK_ID);
    expect(acceptCalls()[0]).not.toHaveProperty('confirm_client');
  });

  it('a second person links another customer meanwhile: the job goes where the sentence says', async () => {
    await openForm();
    e.client_id = BIRCH_ID;
    expect(firstLine()).toBe(`The job and its invoices go to ${OAK}.`);
    press('Open the job');
    await openedJob();
    expect(jobs()[0].project.customer_id).toBe(OAK_ID);
    expect(screen.getByText(`Job 26-001 · ${OAK}`)).toBeTruthy();
  });

  it('a second person takes the link away meanwhile: the same', async () => {
    await openForm();
    e.client_id = null;
    press('Open the job');
    await openedJob();
    expect(jobs()[0].project.customer_id).toBe(OAK_ID);
  });
});

describe('B 1: a linked client, and a second person types another name meanwhile (the new server asks)', () => {
  const sentence = clientDiffers('Birch Homes', OAK);
  beforeEach(async () => {
    w.js.contT = true;
    addClient(BIRCH_ID, BIRCH);
    linkTo(OAK_ID);
    await openForm();
    e.client_id = null;
    e.client_name = 'Birch Homes';
    press('Open the job');
    await screen.findByText(sentence);
  });

  it('"Yes": the customer the page names, confirmed', async () => {
    expect(jobs()).toHaveLength(0);
    press(`Yes, ${OAK} is the client`);
    await openedJob();
    expect(acceptCalls()[1]).toMatchObject({ client_id: OAK_ID, confirm_client: true });
    expect(jobs()[0].project.customer_id).toBe(OAK_ID);
  });

  it('"Choose again": nobody is promised, nothing is sent until one is chosen', async () => {
    press('Choose again');
    expect(screen.queryByText(/The job and its invoices go to/)).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(list()));
    press('Open the job');
    await settle();
    expect(acceptCalls()).toHaveLength(1);
    expect(document.activeElement?.textContent).toBe(CHOOSE);
    await choose(BIRCH);
    expect(firstLine()).toBe(`The job and its invoices go to ${BIRCH}.`);
    press('Open the job');
    await screen.findByText(clientDiffers('Birch Homes', BIRCH));
    expect(acceptCalls()[1].client_id).toBe(BIRCH_ID);
    expect(acceptCalls()[1]).not.toHaveProperty('confirm_client');
  });
});

describe('B 2: each question comes into sight and takes the focus', () => {
  beforeEach(() => {
    w.js.contT = true;
  });
  // The sentence has the focus, and its whole box was the last thing brought into sight.
  const inSight = async (words: string) => {
    const said = await screen.findByText(words);
    await waitFor(() => expect(document.activeElement).toBe(said));
    expect(sights).toContain(said.parentElement);
    expect(said.parentElement!.contains(sights.at(-1)!)).toBe(true);
    sights.length = 0;
  };
  const wrongOnes = async () => {
    await openForm();
    press('Choose another customer');
    await choose(OAK);
    amount('78000');
    sights.length = 0;
  };

  it('the amount alone', async () => {
    addClient(CEDAR_ID, CEDAR);
    await openForm();
    amount('78000');
    sights.length = 0;
    press('Open the job');
    await inSight(DIFFERS);
  });

  it('the client, then the amount, and both again after a plain press', async () => {
    await wrongOnes();
    for (let round = 0; round < 2; round += 1) {
      press('Open the job');
      await inSight(clientDiffers(CEDAR, OAK));
      press(`Yes, ${OAK} is the client`);
      await inSight(DIFFERS);
    }
    press('Yes, the client accepted $78,000.00');
    await openedJob();
    expect(acceptCalls()).toHaveLength(5);
    expect(acceptCalls()[4]).toMatchObject({ client_id: OAK_ID, confirm_client: true, confirm_amount: true });
  });

  it('by an effect, not by a timer: in focus also when no timer runs', async () => {
    await wrongOnes();
    const real = window.setTimeout;
    const none = vi.spyOn(window, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => (String(new Error().stack).includes('AcceptForm') ? 0 : real(fn, ms))) as never);
    press('Open the job');
    const said = await screen.findByText(clientDiffers(CEDAR, OAK));
    await settle();
    expect(document.activeElement).toBe(said);
    press(`Yes, ${OAK} is the client`);
    const second = await screen.findByText(DIFFERS);
    await settle();
    expect(document.activeElement).toBe(second);
    none.mockRestore();
  });

  it('the focus is taken when it is asked only: another customer and back leaves it in the list', async () => {
    addClient(BIRCH_ID, BIRCH);
    await wrongOnes();
    press('Open the job');
    await inSight(clientDiffers(CEDAR, OAK));
    list().focus();
    await choose(BIRCH);
    await choose(OAK);
    await settle();
    expect(screen.getByText(clientDiffers(CEDAR, OAK))).toBeTruthy();
    expect(document.activeElement).toBe(list());
    expect(sights).toEqual([]);
  });

  it('B 5 (F-11): a "Yes" for one customer does not count for another', async () => {
    addClient(BIRCH_ID, BIRCH);
    await wrongOnes();
    press('Open the job');
    await screen.findByText(clientDiffers(CEDAR, OAK));
    press(`Yes, ${OAK} is the client`);
    await screen.findByText(DIFFERS);
    await choose(BIRCH);
    press('Yes, the client accepted $78,000.00');
    await waitFor(() => expect(acceptCalls()).toHaveLength(3));
    expect(acceptCalls()[2]).toMatchObject({ client_id: BIRCH_ID, confirm_amount: true });
    expect(acceptCalls()[2]).not.toHaveProperty('confirm_client');
    await screen.findByText(clientDiffers(CEDAR, BIRCH));
    expect(jobs()).toHaveLength(0);
  });

  it('B 4: "Choose again" is the blue button, "Yes" is white', async () => {
    await wrongOnes();
    press('Open the job');
    await screen.findByText(clientDiffers(CEDAR, OAK));
    const look = (name: string) => screen.getByRole('button', { name }).className;
    expect(look('Choose again')).toBe(look('Open the job'));
    expect(look(`Yes, ${OAK} is the client`)).toBe(look('Cancel'));
    expect(look('Cancel')).not.toBe(look('Open the job'));
  });
});

describe.each(SERVERS)('B 3: a client who cannot be used is said before the press, %s', (_name, contT) => {
  beforeEach(() => {
    w.js.contT = contT;
  });

  it.each([
    ['archived', { archived: true }],
    ['no longer a customer', { is_client: false }],
    ['gone', null],
  ])('a linked client who is %s: nothing is sent, the sentence is in focus, another can be chosen', async (_state, more) => {
    addClient(BIRCH_ID, BIRCH);
    linkTo(OAK_ID);
    const oak = clients().findIndex((c) => c.id === OAK_ID);
    if (more) Object.assign(clients()[oak], more);
    else clients().splice(oak, 1);
    await openForm();
    expect(within(theJob()).getByText(GONE)).toBeTruthy();
    expect(screen.queryByText(/The job and its invoices go to/)).toBeNull();
    press('Open the job');
    await settle();
    expect(acceptCalls()).toEqual([]);
    expect(document.activeElement?.textContent).toBe(GONE);
    expect(screen.getByRole('alert').textContent).toBe(GONE);
    press('Choose a customer');
    await choose(BIRCH);
    press('Open the job');
    await openedJob();
    expect(acceptCalls().map((b) => b.client_id)).toEqual([BIRCH_ID]);
  });

  it.each([
    ['archived', { archived: true }, CEDAR, ARCHIVED],
    ['a supplier', { is_client: false }, CEDAR, NOT_MARKED],
    ['a supplier, and archived', { is_client: false, archived: true }, CEDAR, ARCHIVED],
    ['archived, other capitals and spaces', { archived: true }, 'CEDAR  ridge homes', 'CEDAR  ridge homes is in your books, but archived.'],
  ])('a typed name that is in the books but %s: "Open Clients" in place of "Add"', async (_state, more, name, words) => {
    addClient(CEDAR_ID, name, more);
    await openForm();
    const exactly = { normalizer: (t: string) => t };
    expect(within(theJob()).getByText(words, exactly)).toBeTruthy();
    expect(theJob().textContent).not.toContain('not in your customers yet');
    expect(screen.queryByRole('button', { name: /^Add .* as a customer$/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Open Clients' }).getAttribute('href')).toBe('/accounting/clients');
    press('Open the job');
    await settle();
    expect(acceptCalls()).toEqual([]);
    expect(document.activeElement?.textContent).toBe(words);
    press('Choose another customer');
    await choose(OAK);
    // Said on, in plain text, while another one is chosen.
    expect(within(theJob()).getByText(words, exactly)).toBeTruthy();
    expect(firstLine()).toBe(`The job and its invoices go to ${OAK}.`);
  });
});

describe('B 3: looked for in the books', () => {
  const asked = () => w.configs().filter((c) => c.method === 'GET' && c.url.startsWith('/api/accounting/counterparties/') && !c.url.includes('role=client'));

  it('a name that is nowhere: "Add", as before; a name that only contains it is another company', async () => {
    addClient(CEDAR_ID, `${CEDAR} (old)`, { archived: true });
    await openForm();
    expect(within(theJob()).getByText(`${CEDAR} is not in your customers yet`)).toBeTruthy();
    expect(screen.getByRole('button', { name: `Add ${CEDAR} as a customer` })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Open Clients' })).toBeNull();
  });

  it('a name that is one of the customers, or a linked client: the books are not asked', async () => {
    addClient(CEDAR_ID, CEDAR);
    const view = await openForm();
    view.unmount();
    linkTo(OAK_ID);
    await openForm();
    expect(asked()).toEqual([]);
  });

  it('while it is looked for, "Add" is not offered and nothing is sent', async () => {
    addClient(CEDAR_ID, CEDAR, { archived: true });
    const release = w.holdNext('GET', (u) => u === '/api/accounting/counterparties/');
    await openForm();
    expect(screen.queryByRole('button', { name: `Add ${CEDAR} as a customer` })).toBeNull();
    press('Open the job');
    await settle();
    expect(acceptCalls()).toEqual([]);
    release();
    expect(await screen.findByText(ARCHIVED)).toBeTruthy();
  });

  it('both looks fail: "Add" as before; refused by the books, it is looked for again and said', async () => {
    addClient(CEDAR_ID, CEDAR, { archived: true });
    w.answerNext('GET', (u) => u === '/api/accounting/counterparties/', DROPPED);
    w.answerNext('GET', (u) => u === '/api/accounting/counterparties/', DROPPED);
    await openForm();
    press(`Add ${CEDAR} as a customer`);
    expect(await screen.findByText(ARCHIVED)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open Clients' })).toBeTruthy();
    expect(adds()).toHaveLength(1);
  });
});

describe('B 5 (F-6): "Choose again" after the customer was added here', () => {
  beforeEach(async () => {
    w.js.contT = true;
    await openForm();
    press(`Add ${CEDAR} as a customer`);
    await screen.findByText(`${CEDAR} is added to your customers.`);
    e.client_name = 'Birch Homes';
    press('Open the job');
    await screen.findByText(clientDiffers('Birch Homes', CEDAR));
    press('Choose again');
    await settle();
  });

  it('the list has the added one; "is not in your customers yet" is not said', () => {
    expect(within(list()).getAllByRole('option').map((o) => o.textContent)).toContain(CEDAR);
    expect(theJob().textContent).not.toContain('not in your customers yet');
    expect(screen.queryByRole('button', { name: `Add ${CEDAR} as a customer` })).toBeNull();
    // Nobody is chosen for him.
    expect(list().value).toBe('');
    expect(screen.queryByText(/The job and its invoices go to/)).toBeNull();
  });

  it('pressed without a choice: said, in focus, nothing sent', async () => {
    press('Open the job');
    await settle();
    expect(acceptCalls()).toHaveLength(1);
    expect(document.activeElement?.textContent).toBe(CHOOSE);
  });
});

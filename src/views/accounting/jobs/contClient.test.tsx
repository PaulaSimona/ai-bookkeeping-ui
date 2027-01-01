// CON-T (AM-585 B 1–3) — the client a page shows is the client the job, its
// project and its invoices get. Paula's own way on 2027-01-01, press by press,
// against the server of today and the new one (jobsStub.contT).
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { DROPPED, LOST, findJobHeading, openRow, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import { WORDS, clientDiffers } from '@/test/jobsStub';
import type { StubEstimate } from '@/test/estimatesStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

const CEDAR = 'Cedar Ridge Homes';
const OAK = 'Oak Ave Owner';
const OAK_ID = '0a000000-0000-4000-8000-000000000001';
const CEDAR_ID = 'ceda0000-0000-4000-8000-000000000001';
const CEDAR_ID2 = 'ceda0000-0000-4000-8000-000000000002';
const SERVERS = [['the server of today', false], ['the new server', true]] as const;
const MISSING = 'Add this client or choose another customer before you open the job.';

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
  e.client_name = CEDAR;
});

const settle = (ms = 30) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const addClient = (id: string, name: string, archived = false) => w.es.of('org-1').clients.push({ id, name, is_client: true, archived } as never);
const acceptCalls = () => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith('/accept/')).map((c) => c.body as Record<string, unknown>);
const added = () => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith('/counterparties/'));
const jobs = () => w.js.of('org-1').jobs;
const openForm = async () => {
  const view = renderJobs({ path: `/accounting/estimates/${e.id}?accept=1` });
  await screen.findByRole('button', { name: 'Open the job' });
  await settle();
  return view;
};
const theJob = () => screen.getByRole('group', { name: 'The job' });
// The first line of "The job" (under its title), and the whole part "Client".
const firstLine = () => theJob().querySelector('legend')!.nextElementSibling?.textContent ?? '';
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const signed = () => fireEvent.click(screen.getByRole('radio', { name: 'Signed estimate' }));
const setDate = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const choose = (label: string, text: string) => {
  const select = screen.getByRole('combobox', { name: label }) as HTMLSelectElement;
  fireEvent.change(select, { target: { value: (within(select).getByRole('option', { name: text }) as HTMLOptionElement).value } });
};
const fill = () => {
  signed();
  setDate('Start', '2026-12-20');
};
const chooseOak = async () => {
  press('Choose another customer');
  await waitFor(() => expect(within(screen.getByRole('combobox', { name: 'Customer' })).getByRole('option', { name: OAK })).toBeTruthy());
  choose('Customer', OAK);
};
const openedJob = async (number = '26-001') => {
  await waitFor(() => expect(screen.getByTestId('location').textContent).toMatch(/^\/accounting\/projects\//));
  await findJobHeading(number);
};
const sentence = clientDiffers(CEDAR, OAK);

describe.each(SERVERS)('her own way, %s', (_name, contT) => {
  beforeEach(() => {
    w.js.contT = contT;
    addClient(OAK_ID, OAK);
  });

  it('the wrong customer, undone, accepted again: the second job goes to the client the page names', async () => {
    const first = await openForm();
    fill();
    await chooseOak();
    // Before the press the page says who it will be.
    expect(firstLine()).toBe(`The job and its invoices go to ${OAK}.`);
    press('Open the job');
    if (contT) {
      await screen.findByText(sentence);
      expect(jobs()).toHaveLength(0);
      press(`Yes, ${OAK} is the client`);
    }
    await openedJob();
    expect(jobs()[0].project.customer_id).toBe(OAK_ID);
    openRow('Work, prices and papers');
    press('Undo the acceptance');
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Undo the acceptance?' })).getByRole('button', { name: 'Undo the acceptance' }));
    await screen.findByText('This acceptance was undone. The job keeps only its number.');
    // Today's server keeps the link to Oak; the new one gives it back.
    expect(e.client_id).toBe(contT ? null : OAK_ID);
    first.unmount();

    const before = acceptCalls().length;
    await openForm();
    fill();
    // The link to Oak that the older server keeps is asked about (AM-590 A 1); nobody is promised.
    const question = `This estimate was made for ${OAK}, who is in your customers. The Excel file says ${CEDAR}. Who is the client?`;
    expect(theJob().textContent).not.toContain('The job and its invoices go to');
    if (contT) {
      expect(within(theJob()).getByText(`${CEDAR} is not in your customers yet`)).toBeTruthy();
      expect(within(theJob()).getByText(MISSING)).toBeTruthy();
      expect(theJob().textContent).not.toContain(OAK);
    } else {
      expect(within(theJob()).getByText(question)).toBeTruthy();
    }
    // Pressed all the same: nothing goes out, and the part "Client" has the focus.
    press('Open the job');
    await settle();
    expect(acceptCalls()).toHaveLength(before);
    expect(document.activeElement?.textContent).toBe(contT ? MISSING : question);
    press(`Add ${CEDAR} as a customer`);
    await screen.findByText(`${CEDAR} is added to your customers.`);
    expect(firstLine()).toBe(`The job and its invoices go to ${CEDAR}.`);
    press('Open the job');
    await openedJob('26-002');
    const cedar = w.es.of('org-1').clients.find((c) => c.name === CEDAR)!;
    expect(acceptCalls()).toHaveLength(before + 1);
    expect(acceptCalls().at(-1)!.client_id).toBe(cedar.id);
    expect(acceptCalls().at(-1)).not.toHaveProperty('confirm_client');
    expect(jobs()[1].project.customer_id).toBe(cedar.id);
    expect(screen.getByText(`Job 26-002 · ${CEDAR}`)).toBeTruthy();
  });

  it('a link that says another name, the typed name is a customer: that customer, never the link', async () => {
    addClient(CEDAR_ID, 'cedar  ridge HOMES');
    e.client_id = OAK_ID;
    await openForm();
    fill();
    expect(within(theJob()).getByText('cedar  ridge HOMES is one of your customers.', { normalizer: (t) => t })).toBeTruthy();
    expect(firstLine()).toBe('The job and its invoices go to cedar  ridge HOMES.');
    press('Open the job');
    await openedJob();
    expect(acceptCalls().map((b) => b.client_id)).toEqual([CEDAR_ID]);
    expect(jobs()[0].project.customer_id).toBe(CEDAR_ID);
  });

  it('no customer of that name: the blue button adds it, "Choose another customer" stands beside it', async () => {
    await openForm();
    const add = screen.getByRole('button', { name: `Add ${CEDAR} as a customer` });
    const other = screen.getByRole('button', { name: 'Choose another customer' });
    expect(add.className).toBe(screen.getByRole('button', { name: 'Open the job' }).className);
    expect(other.className).not.toBe(add.className);
    expect(add.nextElementSibling).toBe(other);
    // Nobody is promised as long as there is no customer.
    expect(screen.queryByText(/The job and its invoices go to/)).toBeNull();
  });

  it('two customers of that name: said before the press; the one chosen goes', async () => {
    addClient(CEDAR_ID, CEDAR);
    addClient(CEDAR_ID2, 'CEDAR RIDGE HOMES');
    e.client_id = CEDAR_ID2;
    await openForm();
    fill();
    const two = `You have 2 customers named ${CEDAR}. Choose one before you open the job.`;
    expect(within(theJob()).getByText(two)).toBeTruthy();
    press('Open the job');
    await settle();
    expect(acceptCalls()).toHaveLength(0);
    expect(document.activeElement?.textContent).toBe(two);
    press('Choose a customer');
    choose('Customer', CEDAR);
    expect(screen.queryByText(two)).toBeNull();
    press('Open the job');
    await openedJob();
    expect(acceptCalls().map((b) => b.client_id)).toEqual([CEDAR_ID]);
  });

  it('an estimate without a client: said before the press, the list stands open', async () => {
    e.client_name = '';
    await openForm();
    fill();
    expect(within(theJob()).getByText('This estimate has no client. Choose a customer before you open the job.')).toBeTruthy();
    press('Open the job');
    await settle();
    expect(acceptCalls()).toHaveLength(0);
    choose('Customer', OAK);
    expect(firstLine()).toBe(`The job and its invoices go to ${OAK}.`);
    press('Open the job');
    await openedJob();
    expect(acceptCalls()).toHaveLength(1);
    expect(acceptCalls()[0]).not.toHaveProperty('confirm_client');
  });

  it('pressed while the customers are still being read: nothing goes out; the one of that name is then taken', async () => {
    addClient(CEDAR_ID, CEDAR);
    const release = w.holdNext('GET', (u) => u.startsWith('/api/accounting/counterparties/'));
    await openForm();
    fill();
    press('Open the job');
    await settle();
    expect(acceptCalls()).toHaveLength(0);
    release();
    await screen.findByText(`The job and its invoices go to ${CEDAR}.`);
    expect(screen.queryByText(/before you open the job/)).toBeNull();
    press('Open the job');
    await openedJob();
    expect(acceptCalls().map((b) => b.client_id)).toEqual([CEDAR_ID]);
  });

  it('added, then the job is refused for another reason: the customer is added once', async () => {
    await openForm();
    signed();
    setDate('Start', '2026-12-20');
    setDate('Finish', '2026-12-10');
    press(`Add ${CEDAR} as a customer`);
    await screen.findByText(`${CEDAR} is added to your customers.`);
    press('Open the job');
    await screen.findByText('The finish date may not be before the start date.');
    expect(firstLine()).toBe(`The job and its invoices go to ${CEDAR}.`);
    setDate('Finish', '2026-12-24');
    press('Open the job');
    await openedJob();
    expect(added()).toHaveLength(1);
    expect(acceptCalls()).toHaveLength(2);
    expect(w.es.of('org-1').clients.filter((c) => c.name === CEDAR)).toHaveLength(1);
  });

  it('the form closed after the customer was added and opened again: found, not added again', async () => {
    const view = await openForm();
    press(`Add ${CEDAR} as a customer`);
    await screen.findByText(`${CEDAR} is added to your customers.`);
    view.unmount();
    await openForm();
    expect(within(theJob()).getByText(`${CEDAR} is one of your customers.`)).toBeTruthy();
    expect(screen.queryByRole('button', { name: `Add ${CEDAR} as a customer` })).toBeNull();
  });
});

describe('client_differs (the new server)', () => {
  beforeEach(() => {
    w.js.contT = true;
    addClient(OAK_ID, OAK);
  });
  const askOak = async () => {
    await openForm();
    fill();
    await chooseOak();
    press('Open the job');
    await screen.findByText(sentence);
  };

  it('asked in the server\'s words, in focus, with both answers; confirmed: the key goes with that answer only', async () => {
    await askOak();
    expect(acceptCalls()[0]).not.toHaveProperty('confirm_client');
    const panel = screen.getByText(sentence).parentElement!;
    expect(theJob().contains(panel)).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByText(sentence)));
    expect(within(panel).getAllByRole('button').map((b) => b.textContent)).toEqual([`Yes, ${OAK} is the client`, 'Choose again']);
    await settle();
    expect(acceptCalls()).toHaveLength(1);
    press(`Yes, ${OAK} is the client`);
    await openedJob();
    expect(acceptCalls()[1]).toMatchObject({ client_id: OAK_ID, confirm_client: true });
    expect(jobs()[0].project.customer_id).toBe(OAK_ID);
  });

  it('not confirmed: "Choose again" sends nothing, empties the choice and opens the list', async () => {
    await askOak();
    press('Choose again');
    expect(screen.queryByText(sentence)).toBeNull();
    const list = screen.getByRole('combobox', { name: 'Customer' }) as HTMLSelectElement;
    await waitFor(() => expect(document.activeElement).toBe(list));
    expect(list.value).toBe('');
    expect(screen.queryByText(/The job and its invoices go to/)).toBeNull();
    await settle();
    expect(acceptCalls()).toHaveLength(1);
    press(`Add ${CEDAR} as a customer`);
    await screen.findByText(`${CEDAR} is added to your customers.`);
    press('Open the job');
    await openedJob();
    expect(acceptCalls()[1]).not.toHaveProperty('confirm_client');
    expect(jobs()[0].project.customer_id).not.toBe(OAK_ID);
  });

  it('another customer chosen while it is asked: the question goes, and is asked anew for that one', async () => {
    const THIRD = '0b000000-0000-4000-8000-000000000001';
    addClient(THIRD, 'Birch Lane Strata');
    await askOak();
    choose('Customer', 'Birch Lane Strata');
    expect(screen.queryByText(sentence)).toBeNull();
    press('Open the job');
    await screen.findByText(clientDiffers(CEDAR, 'Birch Lane Strata'));
    expect(acceptCalls()[1]).not.toHaveProperty('confirm_client');
    expect(jobs()).toHaveLength(0);
  });

  it('with another amount too: each asked once, the last press carries both answers', async () => {
    await openForm();
    fill();
    await chooseOak();
    fireEvent.change(screen.getByRole('textbox', { name: 'The client accepted' }), { target: { value: '78000' } });
    press('Open the job');
    await screen.findByText(sentence);
    expect(screen.queryByText(WORDS.amount_differs)).toBeNull();
    press(`Yes, ${OAK} is the client`);
    await screen.findByText(WORDS.amount_differs);
    expect(acceptCalls()[1]).not.toHaveProperty('confirm_amount');
    expect(screen.queryByText(sentence)).toBeNull();
    press('Yes, the client accepted $78,000.00');
    await openedJob();
    expect(acceptCalls()).toHaveLength(3);
    expect(acceptCalls()[2]).toMatchObject({ client_id: OAK_ID, confirm_client: true, confirm_amount: true });
  });

  it('the amount answered first, then another customer: the amount\'s answer stays for the same amount', async () => {
    addClient(CEDAR_ID, CEDAR);
    await openForm();
    fill();
    fireEvent.change(screen.getByRole('textbox', { name: 'The client accepted' }), { target: { value: '78000' } });
    press('Open the job');
    await screen.findByText(WORDS.amount_differs);
    press('Choose a customer');
    choose('Customer', OAK);
    press('Yes, the client accepted $78,000.00');
    await screen.findByText(sentence);
    expect(acceptCalls()[1]).not.toHaveProperty('confirm_client');
    press(`Yes, ${OAK} is the client`);
    await openedJob();
    expect(acceptCalls()).toHaveLength(3);
    expect(acceptCalls()[2]).toMatchObject({ client_id: OAK_ID, confirm_client: true, confirm_amount: true });
  });

  it('"Yes" refused for another reason: a later plain press asks again, it never confirms by itself', async () => {
    await askOak();
    w.answerNext('POST', (u) => u.endsWith('/accept/'), { status: 409, data: { code: 'conflict', detail: WORDS.conflict } });
    press(`Yes, ${OAK} is the client`);
    await screen.findByText(WORDS.conflict);
    press('Open the job');
    await screen.findByText(sentence);
    expect(acceptCalls()[2]).not.toHaveProperty('confirm_client');
    expect(jobs()).toHaveLength(0);
  });

  it('"Yes" and the answer is lost: the estimate is read, its project opens; no second press', async () => {
    await askOak();
    w.answerNext('POST', (u) => u.endsWith('/accept/'), LOST);
    press(`Yes, ${OAK} is the client`);
    await screen.findByText(/the acceptance is saved\. Job 26-001 is open\./);
    expect(acceptCalls()).toHaveLength(2);
    expect(jobs()).toHaveLength(1);
  });

  it('"Yes" and nothing was stored: says so; the next press asks again', async () => {
    await askOak();
    w.answerNext('POST', (u) => u.endsWith('/accept/'), DROPPED);
    press(`Yes, ${OAK} is the client`);
    await screen.findByText('The job is not open. Press "Open the job" again.');
    await settle();
    expect(acceptCalls()).toHaveLength(2);
    expect(jobs()).toHaveLength(0);
    press('Open the job');
    await screen.findByText(sentence);
    expect(acceptCalls()[2]).not.toHaveProperty('confirm_client');
  });

  it('two presses of "Yes" in one moment make one call, and one job', async () => {
    await askOak();
    const yes = screen.getByRole('button', { name: `Yes, ${OAK} is the client` });
    act(() => {
      yes.click();
      yes.click();
    });
    await openedJob();
    expect(acceptCalls()).toHaveLength(2);
    expect(jobs()).toHaveLength(1);
  });
});

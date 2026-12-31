// INV-5W commit 4 (AM-566 2 to 5): "Issue" reads the invoice again before it
// says for how much and to whom; until that answer is there nothing can be
// issued. No answer after a press: an honest word, one quiet read, and never a
// second request by itself. The time limit of these requests: the last part here
// and hooks/useSalesInvoices.inv5w.test.ts (with the real wrapper).
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import type { DraftFigures, SalesInvoice } from '@/types/salesInvoice';
import { InvoiceDetail } from './InvoiceDetail';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => ({ activeOrgId: '11111111-1111-4111-8111-111111111111', activeRole: 'accountant' }),
}));
vi.mock('@/hooks/useAccounts', () => ({ useOrgMe: () => ({ role: 'owner' }) }));
vi.mock('@/components/accounting/BillFromBanner', () => ({ BillFromBanner: () => null }));
vi.mock('./ProgressDraft', async (orig) => ({ ...(await orig<typeof import('./ProgressDraft')>()), ProgressDraftParts: () => null }));

const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown, config?: unknown) => Promise<unknown>>;

const READING = 'Reading the invoice…';
const NOT_READ = 'Could not read the invoice again. Close this window and try again.';
const NO_ANSWER = 'We got no answer. Look at the invoice before you try again.';
const ISSUE_WORDS = 'It gets its number and goes into your books. After that it cannot be changed: a mistake is corrected with a credit note.';
const LIMIT = { timeout: 60000 };
const URL_1 = '/api/accounting/sales-invoices/inv-1/';

const issued = (over: Partial<SalesInvoice> = {}): SalesInvoice => ({
  id: 'inv-1', kind: 'invoice', counterparty: 'cp-1', related_invoice: null, status: 'issued',
  invoice_number: 1, issue_date: '2026-12-30', due_date: '2027-01-29', payment_terms: 'net_30', currency: 'CAD',
  subtotal: '100.00', tax_total: '5.00', total: '105.00', payment_instructions: '', notes: '', journal_entry: 'je-1',
  created_at: '2026-12-30T18:00:00Z', updated_at: '2026-12-30T18:00:00Z', payments: [], is_overdue: false,
  lines: [{
    id: 'ln-1', position: 1, description: 'Line 1', quantity: '1.0000', unit_price: '100.00', account: 'acc-4000', account_code: '4000',
    account_name: 'Sales Revenue', tax_treatment: 'taxable', tax_rate: '0.0500', tax_amount: '5.00', amount: '100.00',
  }],
  holdback_percent: '0.00', holdback_amount: '0.00', holdback_tax_deferred: '0.00', tax_name: 'GST 5%', figures: null,
  bill_to_email: 'ap@harbourview.example', holdback_lines: null,
  ...over,
});
const figures = (total: string, over: Partial<DraftFigures> = {}): DraftFigures => ({
  issue_date: '2026-12-30', currency: 'CAD', lines: [{ id: 'ln-1', amount: '100.00', tax_rate: '0.0500', tax_amount: '5.00' }],
  subtotal: '100.00', holdback_percent: null, holdback: null, tax: '5.00', tax_on_holdback: null, tax_waits: false,
  total, tax_name: 'GST 5%', refused: null, ...over,
});
const refused = (detail: string) => figures('0', { lines: [], subtotal: null, tax: null, total: null, refused: { detail } });
const draft = (f: DraftFigures = figures('105.00'), over: Partial<SalesInvoice> = {}): SalesInvoice =>
  issued({
    status: 'draft', invoice_number: null, issue_date: null, due_date: null, currency: '', subtotal: null, tax_total: null, total: null,
    journal_entry: null, bill_to_email: null, figures: f, ...over,
  });

const ACCOUNT = {
  id: 'acc-4000', org_id: '11111111-1111-4111-8111-111111111111', code: '4000', name: 'Sales Revenue', type: 'revenue', normal_balance: 'credit',
  is_active: true, parent_account_id: null, parent_account_code: null, full_name: '4000 — Sales Revenue', has_posted_lines: false, children: [],
};
const CLIENTS = [
  { id: 'cp-1', name: 'Harbourview Property Group', email: 'ap@harbourview.example', payment_terms: 'net_30' },
  { id: 'cp-2', name: 'Lonsdale Marine', email: 'office@lonsdale.example', payment_terms: '' },
];

// What the server says of the invoice: `read` answers each read of it, in turn.
let read: () => Promise<unknown>;
const says = (inv: SalesInvoice) => () => Promise.resolve({ status: 200, data: inv });
const held = () => {
  let answer: (v: unknown) => void = () => {};
  const asked = new Promise((r) => { answer = r; });
  return { ask: () => asked, answer: (v: unknown) => act(async () => answer(v)) };
};
const reads = () => get.mock.calls.filter(([url]) => url === URL_1);

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  Element.prototype.scrollIntoView = () => {};
  get.mockImplementation((url) => {
    if (url === URL_1) return read();
    if (url === '/api/accounting/counterparties/') return Promise.resolve({ status: 200, data: { results: CLIENTS } });
    if (url === '/api/accounting/accounts/') return Promise.resolve({ status: 200, data: { count: 1, next: null, previous: null, results: [ACCOUNT] } });
    return Promise.resolve({ status: 404, data: {} });
  });
});
afterEach(() => {
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const open = async (inv: SalesInvoice) => {
  read = says(inv);
  render(
    <MemoryRouter initialEntries={['/accounting/invoices/inv-1']}>
      <Routes>
        <Route path="/accounting/invoices/:id" element={<InvoiceDetail />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { level: 1 });
  await settle();
};
const press = (name: string) => fireEvent.click(screen.getAllByRole('button', { name })[0]);
const windowOf = (title: string) => screen.queryByRole('heading', { level: 3, name: title });
const box = (title = 'Issue invoice') => windowOf(title)!.parentElement!.parentElement as HTMLElement;
const lines = () => Array.from(box().querySelectorAll('p')).map((p) => p.textContent);
const issueButton = () => within(box()).getByRole('button', { name: 'Issue' });
const red = (title: string) => {
  expect(windowOf(title), `the window "${title}" stands`).not.toBeNull();
  return Array.from(box(title).querySelectorAll('.bg-red-50')).map((e) => e.textContent);
};
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
const pageStands = () => {
  expect(screen.queryByText('Loading…')).toBeNull();
  expect(screen.queryByText('Failed to load invoice')).toBeNull();
};

const FAILS: [string, () => Promise<unknown>][] = [
  ['500', () => Promise.resolve({ status: 500, data: {} })],
  ['404', () => Promise.resolve({ status: 404, data: { detail: 'Not found.' } })],
  ['no answer (a dropped connection, the time limit)', () => Promise.resolve(undefined)],
  ['cancelled', () => Promise.resolve(null)],
  ['rejected', () => Promise.reject(new Error('network'))],
];

describe('DENY: "Issue" issues only what was just read', () => {
  it('pressed before the read answers: grey, no amount, no client, nothing posted', async () => {
    await open(draft());
    const again = held();
    read = again.ask;
    press('Issue');
    expect(lines()).toEqual([READING, ISSUE_WORDS]);
    expect(box().textContent).not.toMatch(/Total|Due now|\$|Harbourview/);
    expect(issueButton()).toBeDisabled();
    fireEvent.click(issueButton());
    await settle();
    expect(post).not.toHaveBeenCalled();
    pageStands();
    await again.answer({ status: 200, data: draft() });
    expect(lines()).toEqual(['Total $105.00', 'To Harbourview Property Group', ISSUE_WORDS]);
    expect(issueButton()).toBeEnabled();
    expect(post).not.toHaveBeenCalled();
  });

  it.each(FAILS)('the read fails (%s): it says so, stays grey, nothing posted; the page stays', async (_what, answer) => {
    await open(draft());
    read = answer;
    press('Issue');
    await settle();
    expect(lines()).toEqual([ISSUE_WORDS]);
    expect(within(box()).getByText(NOT_READ)).toBeTruthy();
    expect(box().textContent).not.toMatch(/Total|\$|Harbourview|Reading/);
    expect(issueButton()).toBeDisabled();
    fireEvent.click(issueButton());
    await settle();
    expect(post).not.toHaveBeenCalled();
    pageStands();
    expect(heading()).toBe('Invoice Draft');
  });

  it.each(['issued', 'sent', 'paid', 'voided'] as const)('it is %s by now (another window): the window closes, the page shows it, nothing posted', async (status) => {
    await open(draft());
    read = says(issued({ status, invoice_number: 7 }));
    press('Issue');
    await settle();
    expect(windowOf('Issue invoice')).toBeNull();
    expect(heading()).toBe('Invoice INV-00007');
    expect(screen.queryByRole('button', { name: 'Issue' })).toBeNull();
    expect(post).not.toHaveBeenCalled();
    pageStands();
  });
});

describe('AM-566 2: the window says what the second read says', () => {
  it.each<[string, SalesInvoice, SalesInvoice, string[]]>([
    ['the amount', draft(), draft(figures('945.00')), ['Total $945.00', 'To Harbourview Property Group', ISSUE_WORDS]],
    ['the client', draft(), draft(figures('105.00'), { counterparty: 'cp-2' }), ['Total $105.00', 'To Lonsdale Marine', ISSUE_WORDS]],
    ['a client who is not in the list', draft(), draft(figures('105.00'), { counterparty: 'cp-9' }), ['Total $105.00', ISSUE_WORDS]],
    ['a holdback', draft(), draft(figures('94.50', { holdback: '10.00', tax_waits: true })), ['Due now $94.50', 'To Harbourview Property Group', ISSUE_WORDS]],
    ['refused by now', draft(), draft(refused('The books are locked.')), ['The books are locked.', 'To Harbourview Property Group', ISSUE_WORDS]],
    ['no longer refused', draft(refused('The books are locked.')), draft(figures('945.00')), ['Total $945.00', 'To Harbourview Property Group', ISSUE_WORDS]],
    ['refused for another reason', draft(refused('The books are locked.')), draft(refused('No tax rate.')), ['No tax rate.', 'To Harbourview Property Group', ISSUE_WORDS]],
  ])('changed since the page opened: %s', async (_what, before, now, expected) => {
    post.mockResolvedValue({ status: 200, data: {} });
    await open(before);
    read = says(now);
    press('Issue');
    await settle();
    expect(lines()).toEqual(expected);
    expect(reads()).toHaveLength(2);
    fireEvent.click(issueButton());
    await waitFor(() => expect(windowOf('Issue invoice')).toBeNull());
    expect(post.mock.calls).toEqual([[`${URL_1}issue/`, {}, LIMIT]]);
  });

  it('it can be closed while it reads; opened again it reads again, and the first answer opens nothing', async () => {
    await open(draft());
    const first = held();
    read = first.ask;
    press('Issue');
    fireEvent.click(within(box()).getByRole('button', { name: 'Cancel' }));
    expect(windowOf('Issue invoice')).toBeNull();
    const second = held();
    read = second.ask;
    press('Issue');
    expect(reads()).toHaveLength(3);
    await first.answer({ status: 200, data: draft(figures('1.00')) });
    expect(lines()).toEqual([READING, ISSUE_WORDS]);
    expect(issueButton()).toBeDisabled();
    await second.answer({ status: 200, data: draft(figures('945.00')) });
    expect(lines()[0]).toBe('Total $945.00');
    expect(issueButton()).toBeEnabled();
  });

  it('after a failed read: closed and opened again, it reads again and can be issued', async () => {
    await open(draft());
    read = FAILS[0][1];
    press('Issue');
    await settle();
    fireEvent.click(within(box()).getByRole('button', { name: 'Cancel' }));
    read = says(draft());
    press('Issue');
    expect(lines()).toEqual([READING, ISSUE_WORDS]);
    expect(within(box()).queryByText(NOT_READ)).toBeNull();
    await settle();
    expect(lines()[0]).toBe('Total $105.00');
    expect(issueButton()).toBeEnabled();
  });

  it('only "Issue" reads when it opens: the other four windows do not', async () => {
    await open(issued());
    for (const [button, title] of [['Send', 'Send invoice'], ['Record payment', 'Record payment'], ['Credit note', 'Create credit note'], ['Void', 'Void invoice']]) {
      press(button);
      await settle();
      fireEvent.click(within(box(title)).getByRole('button', { name: '✕' }));
    }
    expect(reads()).toHaveLength(1);
  });
});

// The five windows: the button that opens it, its title, its document, the press, what is posted.
const W: Record<string, { title: string; inv: () => SalesInvoice; send: () => void | Promise<void>; url: string; body: unknown }> = {
  Issue: { title: 'Issue invoice', inv: () => draft(), send: () => { fireEvent.click(issueButton()); }, url: 'issue/', body: {} },
  Send: {
    title: 'Send invoice', inv: () => issued(), url: 'send/', body: { recipient: 'ap@harbourview.example' },
    send: () => { fireEvent.submit((screen.getByLabelText('Send to') as HTMLInputElement).form!); },
  },
  Void: {
    title: 'Void invoice', inv: () => issued(), url: 'void/', body: { reason: 'Wrong client' },
    send: () => {
      const b = within(box('Void invoice'));
      fireEvent.change(b.getByPlaceholderText('Reason'), { target: { value: 'Wrong client' } });
      fireEvent.click(b.getByRole('button', { name: 'Void' }));
    },
  },
  'Record payment': {
    title: 'Record payment', inv: () => issued(), url: 'payments/', body: { amount: '10', payment_date: '2026-12-30', method: undefined },
    send: () => {
      const b = within(box('Record payment'));
      fireEvent.change(b.getByLabelText('Amount'), { target: { value: '10' } });
      fireEvent.change(b.getByLabelText('Date'), { target: { value: '2026-12-30' } });
      fireEvent.click(b.getByRole('button', { name: 'Record' }));
    },
  },
  'Credit note': {
    title: 'Create credit note', inv: () => issued(), url: 'credit-notes/',
    body: { lines: [{ description: 'Refund', quantity: '1', unit_price: '10', account: 'acc-4000', tax_treatment: 'taxable' }] },
    send: async () => {
      const b = within(box('Create credit note'));
      fireEvent.change(b.getByPlaceholderText('Description'), { target: { value: 'Refund' } });
      fireEvent.change(b.getByPlaceholderText('Price'), { target: { value: '10' } });
      const picker = b.getByRole('combobox', { name: 'Revenue account' });
      await waitFor(() => expect(picker).toBeEnabled());
      fireEvent.click(picker);
      fireEvent.click(await screen.findByRole('option', { name: /Sales Revenue/ }));
      fireEvent.click(b.getByRole('button', { name: 'Create credit note' }));
    },
  },
};
const LOST: [string, () => Promise<unknown>][] = [
  ['null', () => Promise.resolve(null)],
  ['a dropped connection or the time limit (the wrapper gives undefined)', () => Promise.resolve(undefined)],
  ['a rejection without an answer', () => Promise.reject(new Error('network'))],
];
// Opened, pressed, and the answer is lost; `now` is what the server says after it.
const lose = async (button: string, now?: SalesInvoice, lost = LOST[1][1]) => {
  const w = W[button];
  await open(w.inv());
  press(button);
  await settle();
  post.mockImplementation(lost);
  if (now) read = says(now);
  const before = reads().length;
  await w.send();
  await settle();
  return before;
};

describe('AM-566 4: no answer after a press', () => {
  for (const button of Object.keys(W)) {
    it.each(LOST)(`${button}, %s: the words, one quiet read, no second request; the window stays and can be closed`, async (_what, lost) => {
      const w = W[button];
      const before = await lose(button, undefined, lost);
      expect(red(w.title)).toEqual([NO_ANSWER]);
      expect(document.body.textContent).not.toMatch(/cancelled/i);
      expect(reads()).toHaveLength(before + 1);
      expect(post.mock.calls).toEqual([[`${URL_1}${w.url}`, w.body, LIMIT]]);
      pageStands();
      fireEvent.click(within(box(w.title)).getByRole('button', { name: '✕' }));
      expect(windowOf(w.title)).toBeNull();
      await settle();
      expect(post).toHaveBeenCalledTimes(1);
    });
  }

  it('a real refusal keeps its own words and reads nothing', async () => {
    const before = await lose('Void', undefined, () => Promise.resolve({ status: 409, data: { detail: 'It has a payment.' } }));
    expect(red('Void invoice')).toEqual(['It has a payment.']);
    expect(reads()).toHaveLength(before);
  });

  it('"Issue", lost but done: the window closes, the page shows its number, one request', async () => {
    await lose('Issue', issued({ invoice_number: 7 }));
    expect(windowOf('Issue invoice')).toBeNull();
    expect(heading()).toBe('Invoice INV-00007');
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('"Issue", lost and not done: grey until the read answers, then the amount of that read', async () => {
    await open(draft());
    press('Issue');
    await settle();
    post.mockResolvedValue(undefined);
    const again = held();
    read = again.ask;
    fireEvent.click(issueButton());
    await settle();
    expect(lines()).toEqual([READING, ISSUE_WORDS]);
    expect(red('Issue invoice')).toEqual([NO_ANSWER]);
    expect(issueButton()).toBeDisabled();
    await again.answer({ status: 200, data: draft(figures('945.00')) });
    expect(lines()).toEqual(['Total $945.00', 'To Harbourview Property Group', ISSUE_WORDS]);
    expect(red('Issue invoice')).toEqual([NO_ANSWER]);
    expect(issueButton()).toBeEnabled();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('"Issue", lost, and the read fails too: grey, both words', async () => {
    await open(draft());
    press('Issue');
    await settle();
    post.mockResolvedValue(undefined);
    read = FAILS[2][1];
    fireEvent.click(issueButton());
    await settle();
    expect(red('Issue invoice')).toEqual([NOT_READ, NO_ANSWER]);
    expect(issueButton()).toBeDisabled();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('"Void", lost but done: the window closes, the page says Voided', async () => {
    await lose('Void', issued({ status: 'voided' }));
    expect(windowOf('Void invoice')).toBeNull();
    expect(screen.getByText('Voided — no further actions.')).toBeTruthy();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('"Send", lost but done: the page behind says Sent, the words stay, no second mail by itself', async () => {
    await lose('Send', issued({ status: 'sent' }));
    expect(red('Send invoice')).toEqual([NO_ANSWER]);
    expect(screen.getByText('Sent')).toBeTruthy();
    expect(screen.queryByText(/on its way/)).toBeNull();
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('"Record payment", lost but done: the page behind shows the payment, the words stay', async () => {
    await lose('Record payment', issued({
      status: 'partial', payments: [{ id: 'p-1', amount: '10.00', payment_date: '2026-12-30', method: 'Cheque', bank_transaction: null, notes: '', created_at: '2026-12-30T19:00:00Z' }],
    }));
    expect(red('Record payment')).toEqual([NO_ANSWER]);
    expect(screen.getAllByText('Cheque').length).toBeGreaterThan(0);
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('pressed again while the quiet read is on its way: that read closes no window with a request on its way', async () => {
    await open(issued());
    press('Void');
    post.mockResolvedValueOnce(undefined);
    const again = held();
    read = again.ask;
    await W.Void.send();
    await settle();
    const second = held();
    post.mockImplementation(second.ask);
    fireEvent.click(within(box('Void invoice')).getByRole('button', { name: 'Void' }));
    await again.answer({ status: 200, data: issued({ status: 'voided' }) });
    expect(windowOf('Void invoice')).not.toBeNull();
    await second.answer({ status: 400, data: { detail: 'It is already voided.' } });
    expect(red('Void invoice')).toEqual(['It is already voided.']);
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('closed and another window opened before the quiet read answers: that window stays', async () => {
    await open(issued());
    press('Void');
    post.mockResolvedValueOnce(undefined);
    const again = held();
    read = again.ask;
    await W.Void.send();
    await settle();
    fireEvent.click(within(box('Void invoice')).getByRole('button', { name: '✕' }));
    press('Record payment');
    await again.answer({ status: 200, data: issued({ status: 'voided' }) });
    expect(windowOf('Record payment')).not.toBeNull();
  });
});

describe('AM-566 3 and 5: the read before "Issue" has the same time limit; the page\'s first read has none', () => {
  it('60 seconds, given with the request', async () => {
    await open(draft());
    press('Issue');
    await settle();
    expect(reads()).toEqual([[URL_1], [URL_1, LIMIT]]);
  });
});

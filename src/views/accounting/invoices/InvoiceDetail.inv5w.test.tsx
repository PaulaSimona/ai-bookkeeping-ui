// INV-5W commit 1 (AM-564 B 1 to B 6, B 9): before "Issue" and "Send" the owner
// sees for how much and to whom. "Send to" is filled with the client's address
// of today, else the invoice's own (bill_to_email; AM-566 1); no window closes while its request is on its way;
// "Issue invoice" says the server's amount and the client; each kind offers what
// the server takes; a holdback invoice shows what it bills; a zero-rated or
// exempt line says so. The two keys: inv5f_report.md "FOR THE SCREENS".
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import type { DraftFigures, SalesInvoice, SalesInvoiceLine } from '@/types/salesInvoice';
import { InvoiceDetail } from './InvoiceDetail';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => ({ activeOrgId: '11111111-1111-4111-8111-111111111111', activeRole: 'accountant' }),
}));
const who = vi.hoisted(() => ({ role: 'owner' as string }));
vi.mock('@/hooks/useAccounts', () => ({ useOrgMe: () => ({ role: who.role }) }));
vi.mock('@/components/accounting/BillFromBanner', () => ({ BillFromBanner: () => null }));
vi.mock('./ProgressDraft', async (orig) => ({ ...(await orig<typeof import('./ProgressDraft')>()), ProgressDraftParts: () => null }));

const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown, config?: unknown) => Promise<unknown>>;
// AM-566 5: the time limit given with the five requests.
const LIMIT = { timeout: 60000 };

const HINT = 'We e-mail the PDF to this address.';
const NO_ADDRESS = 'This client has no e-mail address yet. Type one.';
// AM-565 1: neither address, and the client is not in the list: nothing is said about whether he has one.
const TYPE_IT = "Type your client's e-mail address.";
const ISSUE_WORDS = 'It gets its number and goes into your books. After that it cannot be changed: a mistake is corrected with a credit note.';
const PDF_LISTS = 'The PDF lists what this invoice bills.';
const CLIENT = 'Harbourview Property Group';

const line = (i: number, over: Partial<SalesInvoiceLine> = {}): SalesInvoiceLine => ({
  id: `ln-${i}`, position: i, description: `Line ${i}`, quantity: '1.0000', unit_price: '10.00',
  account: 'acc-4000', account_code: '4000', account_name: 'Sales Revenue', tax_treatment: 'taxable',
  tax_rate: '0.0500', tax_amount: '0.50', amount: '10.00', ...over,
});
const issued = (over: Partial<SalesInvoice> = {}): SalesInvoice => ({
  id: 'inv-1', kind: 'invoice', counterparty: 'cp-1', related_invoice: null, status: 'issued',
  invoice_number: 1, issue_date: '2026-12-30', due_date: '2027-01-29', payment_terms: 'net_30', currency: 'CAD',
  subtotal: '600.00', tax_total: '30.00', total: '630.00', payment_instructions: '', notes: '', journal_entry: 'je-1',
  created_at: '2026-12-30T18:00:00Z', updated_at: '2026-12-30T18:00:00Z', lines: [line(1)], payments: [], is_overdue: false,
  holdback_percent: '0.00', holdback_amount: '0.00', holdback_tax_deferred: '0.00', tax_name: 'GST 5%', figures: null,
  bill_to_email: 'ap@harbourview.example', holdback_lines: null,
  ...over,
});
const FIGURES: DraftFigures = {
  issue_date: '2026-12-30', currency: 'CAD', lines: [{ id: 'ln-1', amount: '600.00', tax_rate: '0.0500', tax_amount: '30.00' }],
  subtotal: '600.00', holdback_percent: null, holdback: null, tax: '30.00', tax_on_holdback: null, tax_waits: false,
  total: '630.00', tax_name: 'GST 5%', refused: null,
};
const HELD: DraftFigures = {
  ...FIGURES, subtotal: '13040.00', holdback_percent: '10.00', holdback: '1304.00', tax: '586.80',
  tax_on_holdback: '65.20', tax_waits: true, total: '12322.80',
};
const draft = (figures: DraftFigures | null | undefined, over: Partial<SalesInvoice> = {}): SalesInvoice => ({
  ...issued({
    status: 'draft', invoice_number: null, issue_date: null, due_date: null, currency: '', subtotal: null, tax_total: null, total: null,
    journal_entry: null, bill_to_email: null, lines: [line(1, { tax_rate: null, tax_amount: null })], ...over,
  }),
  figures,
});
// The answer of a server before INV-5F: the key is not there at all.
const without = (inv: SalesInvoice, ...keys: (keyof SalesInvoice)[]): SalesInvoice => {
  const copy = { ...inv };
  for (const k of keys) delete copy[k];
  return copy;
};
const creditNote = (over: Partial<SalesInvoice> = {}) =>
  issued({ kind: 'credit_note', invoice_number: 14, related_invoice: 'inv-9', payment_terms: '', due_date: null, ...over });
const holdback = (over: Partial<SalesInvoice> = {}) =>
  issued({
    kind: 'holdback', invoice_number: 15, subtotal: '1304.00', tax_total: '65.20', total: '1369.20', lines: [],
    holdback_lines: [
      { description: 'Holdback from invoice INV-00001, 29 January 2027', amount: '1304.00' },
      { description: 'Holdback from invoice INV-00002, 28 February 2027', amount: '99.99' },
    ],
    ...over,
  });

type Row = { id: string; name: string; email: string; payment_terms: string };
const row = (email = 'ap@harbourview.example', name = CLIENT): Row => ({ id: 'cp-1', name, email, payment_terms: 'net_30' });
const OTHER: Row = { id: 'cp-2', name: 'Westside Homes', email: 'w@westside.example', payment_terms: '' };
let shown: SalesInvoice;
let clients: () => Promise<unknown>;
const list = (...rows: Row[]) => () => Promise.resolve({ status: 200, data: { results: rows } });

beforeEach(() => {
  who.role = 'owner';
  clients = list(row(), OTHER);
  get.mockReset();
  post.mockReset();
  Element.prototype.scrollIntoView = () => {};
  get.mockImplementation((url) => {
    if (url === `/api/accounting/sales-invoices/${shown.id}/`) return Promise.resolve({ status: 200, data: shown });
    if (url === '/api/accounting/counterparties/') return clients();
    return Promise.resolve({ status: 404, data: {} });
  });
});
afterEach(() => {
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });
const open = async (inv: SalesInvoice) => {
  shown = inv;
  const view = render(
    <MemoryRouter initialEntries={[`/accounting/invoices/${inv.id}`]}>
      <Routes>
        <Route path="/accounting/invoices/:id" element={<InvoiceDetail />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { level: 1 });
  await settle();
  return view;
};
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const windowOf = (title: string) => screen.queryByRole('heading', { level: 3, name: title });
const box = (title: string) => windowOf(title)!.parentElement!.parentElement as HTMLElement;
const field = () => screen.getByLabelText('Send to') as HTMLInputElement;
const texts = (el: HTMLElement) => Array.from(el.querySelectorAll('p')).map((p) => p.textContent);
const barButtons = () => {
  const bar = screen.getByRole('button', { name: /^(PDF|Preview \(draft\))$/ }).parentElement!;
  return Array.from(bar.children).filter((e) => e.tagName === 'BUTTON').map((b) => b.textContent);
};

// AM-566 2: the window first reads the invoice again.
const pressIssue = async () => { press('Issue'); await settle(); };

describe('DENY: nothing untrue before "Issue" and "Send"', () => {
  it('an archived client who has an address: never "no e-mail address yet"; the invoice\'s own address is in the field', async () => {
    clients = list(OTHER);
    await open(issued());
    press('Send');
    expect(screen.queryByText(NO_ADDRESS)).toBeNull();
    expect(field().value).toBe('ap@harbourview.example');
  });

  it('a holdback invoice never says "No lines."', async () => {
    const { container } = await open(holdback());
    expect(container.textContent).not.toContain('No lines.');
  });

  it('a credit note offers no "Record payment" and no "Credit note"; a holdback invoice no "Credit note"', async () => {
    const first = await open(creditNote());
    expect(barButtons()).not.toContain('Record payment');
    expect(barButtons()).not.toContain('Credit note');
    first.unmount();
    await open(holdback());
    expect(barButtons()).not.toContain('Credit note');
  });

  it('a window with its request on its way does not close', async () => {
    post.mockImplementation(() => new Promise(() => {}));
    await open(issued());
    press('Send');
    fireEvent.submit(field().form!);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(windowOf('Send invoice')).not.toBeNull();
  });
});

describe('B 1: "Send to"', () => {
  it.each<[string, () => Promise<unknown>]>([
    ['the list failed', () => Promise.resolve({ status: 500, data: {} })],
    ['the client has none today', list(row(''), OTHER)],
  ])('the key has an address, %s: filled with the invoice\'s own; sent there', async (_what, answer) => {
    post.mockResolvedValue({ status: 202, data: {} });
    clients = answer;
    await open(issued({ bill_to_email: 'frozen@harbourview.example' }));
    press('Send');
    expect(field().value).toBe('frozen@harbourview.example');
    expect(screen.getByText(HINT)).toBeTruthy();
    fireEvent.submit(field().form!);
    await screen.findByText('The invoice is on its way to frozen@harbourview.example.');
    expect(post.mock.calls).toEqual([['/api/accounting/sales-invoices/inv-1/send/', { recipient: 'frozen@harbourview.example' }, LIMIT]]);
  });

  it('the key is "": the field empty, "This client has no e-mail address yet. Type one."', async () => {
    clients = list(row(''), OTHER);
    await open(issued({ bill_to_email: '' }));
    press('Send');
    expect(field().value).toBe('');
    expect(screen.getByText(NO_ADDRESS)).toBeTruthy();
    expect(screen.queryByText(HINT)).toBeNull();
  });

  const old = () => without(issued(), 'bill_to_email', 'holdback_lines');
  it('no key, the client read with an address: as before', async () => {
    await open(old());
    press('Send');
    expect(field().value).toBe('ap@harbourview.example');
    expect(screen.getByText(HINT)).toBeTruthy();
    expect(screen.queryByText(NO_ADDRESS)).toBeNull();
  });

  it('no key, the client read and he has none: "no e-mail address yet"', async () => {
    clients = list(row(''), OTHER);
    await open(old());
    press('Send');
    expect(field().value).toBe('');
    expect(screen.getByText(NO_ADDRESS)).toBeTruthy();
  });

  const unread: [string, () => Promise<unknown>][] = [
    ['archived, or past the 200th name (not in the list)', list(OTHER)],
    ['the list failed (500)', () => Promise.resolve({ status: 500, data: {} })],
    ['the list never answered (a dropped connection)', () => Promise.resolve(undefined)],
  ];
  it.each(unread)('no key, %s: the field empty, no word that he has no address; Send waits for one', async (_what, answer) => {
    clients = answer;
    await open(old());
    press('Send');
    expect(field().value).toBe('');
    expect(screen.queryByText(NO_ADDRESS)).toBeNull();
    expect(screen.queryByText(HINT)).toBeNull();
    expect(screen.getByText(TYPE_IT)).toBeTruthy();
    expect(within(box('Send invoice')).getByRole('button', { name: 'Send' })).toBeDisabled();
  });

  it.each(unread)('the key is "", %s: the same', async (_what, answer) => {
    clients = answer;
    await open(issued({ bill_to_email: '' }));
    press('Send');
    expect(field().value).toBe('');
    expect(screen.queryByText(NO_ADDRESS)).toBeNull();
    expect(screen.queryByText(HINT)).toBeNull();
    expect(screen.getByText(TYPE_IT)).toBeTruthy();
  });

  const late = async () => {
    let answer: (v: unknown) => void = () => {};
    clients = () => new Promise((r) => { answer = r; });
    await open(old());
    press('Send');
    expect(field().value).toBe('');
    expect(screen.queryByText(NO_ADDRESS)).toBeNull();
    return () => act(async () => answer({ status: 200, data: { results: [row()] } }));
  };
  it('no key, the window opened before the list came: an untouched field is filled when it comes', async () => {
    const arrive = await late();
    await arrive();
    expect(field().value).toBe('ap@harbourview.example');
  });

  it.each([['typed', 'site@harbourview.example'], ['typed and emptied', '']])('no key, the list comes after he %s: his words stay', async (_what, value) => {
    const arrive = await late();
    fireEvent.change(field(), { target: { value: 'site@harbourview.example' } });
    fireEvent.change(field(), { target: { value } });
    await arrive();
    expect(field().value).toBe(value);
  });
});

describe('AM-565 1, AM-566 1: the address the client has today, else the invoice\'s own', () => {
  const ONLY = /^Only for this time/;
  const stays = (a: string) => `Only for this time. The client's address stays ${a}.`;
  const FROZEN = 'frozen@harbourview.example';
  const TODAY = 'today@harbourview.example';
  const openSend = async (key: string, answer: () => Promise<unknown>) => {
    clients = answer;
    await open(issued({ bill_to_email: key }));
    press('Send');
  };
  const type = (value: string) => fireEvent.change(field(), { target: { value } });

  it('the two equal: filled, no word about another address; another one typed: his address stays', async () => {
    await openSend(TODAY, list(row(TODAY)));
    expect(field().value).toBe(TODAY);
    expect(screen.getByText(HINT)).toBeTruthy();
    expect(screen.queryByText(ONLY)).toBeNull();
    type('site@harbourview.example');
    expect(screen.getByText(stays(TODAY))).toBeTruthy();
  });

  it('the two different (corrected after the issue): filled with the one of today, sent there; no word about another one', async () => {
    post.mockResolvedValue({ status: 202, data: {} });
    await openSend(FROZEN, list(row(TODAY)));
    expect(field().value).toBe(TODAY);
    expect(screen.getByText(HINT)).toBeTruthy();
    expect(screen.queryByText(ONLY)).toBeNull();
    expect(document.body.textContent).not.toContain(FROZEN);
    fireEvent.submit(field().form!);
    await screen.findByText(`The invoice is on its way to ${TODAY}.`);
    expect(post.mock.calls).toEqual([['/api/accounting/sales-invoices/inv-1/send/', { recipient: TODAY }, LIMIT]]);
  });

  it('the two different, another one typed (the old one too): the words name the address of today, never the frozen one as his', async () => {
    await openSend(FROZEN, list(row(TODAY)));
    for (const other of ['site@harbourview.example', FROZEN]) {
      type(other);
      expect(screen.getByText(stays(TODAY))).toBeTruthy();
      expect(screen.queryByText(stays(FROZEN))).toBeNull();
    }
    type(TODAY);
    expect(screen.queryByText(ONLY)).toBeNull();
  });

  const lateList = async (key: string) => {
    let answer: (v: unknown) => void = () => {};
    await openSend(key, () => new Promise((res) => { answer = res; }));
    return (...rows: Row[]) => act(async () => answer({ status: 200, data: { results: rows } }));
  };
  it('the list late: the invoice\'s own first; untouched, it takes the one of today when it comes, and is sent there', async () => {
    post.mockResolvedValue({ status: 202, data: {} });
    const arrive = await lateList(FROZEN);
    expect(field().value).toBe(FROZEN);
    expect(screen.getByText(HINT)).toBeTruthy();
    await arrive(row(TODAY));
    expect(field().value).toBe(TODAY);
    expect(screen.queryByText(ONLY)).toBeNull();
    fireEvent.submit(field().form!);
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0][1]).toEqual({ recipient: TODAY });
  });

  it.each<[string, Row[]]>([['he has none today', [row('')]], ['he is not in it', [OTHER]]])('the list late, %s: the invoice\'s own stays', async (_what, rows) => {
    const arrive = await lateList(FROZEN);
    await arrive(...rows);
    expect(field().value).toBe(FROZEN);
    expect(screen.getByText(HINT)).toBeTruthy();
  });

  it('the list late, another one typed: no word of what "stays" before he was read; then the one of today; what he typed is sent', async () => {
    post.mockResolvedValue({ status: 202, data: {} });
    const arrive = await lateList(FROZEN);
    type('site@harbourview.example');
    expect(screen.queryByText(ONLY)).toBeNull();
    await arrive(row(TODAY));
    expect(field().value).toBe('site@harbourview.example');
    expect(screen.getByText(stays(TODAY))).toBeTruthy();
    fireEvent.submit(field().form!);
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0][1]).toEqual({ recipient: 'site@harbourview.example' });
  });

  it('only the frozen one (the client read, he has none today): filled; no word of an address that "stays"', async () => {
    await openSend(FROZEN, list(row('')));
    expect(field().value).toBe(FROZEN);
    expect(screen.getByText(HINT)).toBeTruthy();
    expect(screen.queryByText(NO_ADDRESS)).toBeNull();
    type('site@harbourview.example');
    expect(screen.queryByText(ONLY)).toBeNull();
  });

  it('only the one of today (added after the issue): filled with it and sent there; never "no e-mail address yet"', async () => {
    post.mockResolvedValue({ status: 202, data: {} });
    await openSend('', list(row(TODAY)));
    expect(field().value).toBe(TODAY);
    expect(screen.getByText(HINT)).toBeTruthy();
    expect(screen.queryByText(NO_ADDRESS)).toBeNull();
    expect(screen.queryByText(ONLY)).toBeNull();
    fireEvent.submit(field().form!);
    await screen.findByText(`The invoice is on its way to ${TODAY}.`);
    expect(post.mock.calls).toEqual([['/api/accounting/sales-invoices/inv-1/send/', { recipient: TODAY }, LIMIT]]);
  });

  it('only the one of today, the list late: the neutral words, then the untouched field is filled', async () => {
    let answer: (v: unknown) => void = () => {};
    await openSend('', () => new Promise((res) => { answer = res; }));
    expect(field().value).toBe('');
    expect(screen.getByText(TYPE_IT)).toBeTruthy();
    await act(async () => answer({ status: 200, data: { results: [row(TODAY)] } }));
    expect(field().value).toBe(TODAY);
    expect(screen.queryByText(TYPE_IT)).toBeNull();
  });

  it('neither, the client read: "This client has no e-mail address yet. Type one."', async () => {
    await openSend('', list(row('')));
    expect(field().value).toBe('');
    expect(screen.getByText(NO_ADDRESS)).toBeTruthy();
    expect(screen.queryByText(TYPE_IT)).toBeNull();
  });

  it('the client not read, the frozen one there: another one typed: no word of what "stays"', async () => {
    await openSend(FROZEN, list(OTHER));
    expect(field().value).toBe(FROZEN);
    expect(screen.queryByText(ONLY)).toBeNull();
    type('site@harbourview.example');
    expect(screen.queryByText(ONLY)).toBeNull();
    expect(field().value).toBe('site@harbourview.example');
  });
});

describe('B 2: no window closes while its request is on its way; after a refusal it does, and the refusal is read', () => {
  const REFUSAL = 'The books are locked through Nov 30, 2026.';
  const ways: [string, (title: string) => void][] = [
    ['Escape', () => fireEvent.keyDown(document.activeElement ?? window, { key: 'Escape' })],
    ['✕', (t) => fireEvent.click(within(box(t)).getByRole('button', { name: '✕' }))],
    ['a press outside', (t) => fireEvent.click(windowOf(t)!.closest('.fixed')!)],
  ];
  const windows: [string, string, () => SalesInvoice, (box: HTMLElement) => void | Promise<void>][] = [
    ['Send', 'Send invoice', () => issued(), () => { fireEvent.submit(field().form!); }],
    ['Issue', 'Issue invoice', () => draft(FIGURES), (b) => { fireEvent.click(within(b).getByRole('button', { name: 'Issue' })); }],
    ['Void', 'Void invoice', () => issued(), (b) => {
      fireEvent.change(within(b).getByPlaceholderText('Reason'), { target: { value: 'Wrong client' } });
      fireEvent.click(within(b).getByRole('button', { name: 'Void' }));
    }],
    ['Record payment', 'Record payment', () => issued(), (b) => {
      fireEvent.change(within(b).getByLabelText('Amount'), { target: { value: '10' } });
      fireEvent.change(within(b).getByLabelText('Date'), { target: { value: '2026-12-30' } });
      fireEvent.click(within(b).getByRole('button', { name: 'Record' }));
    }],
    ['Credit note', 'Create credit note', () => issued(), async (b) => {
      fireEvent.change(within(b).getByPlaceholderText('Description'), { target: { value: 'Refund' } });
      fireEvent.change(within(b).getByPlaceholderText('Price'), { target: { value: '10' } });
      const picker = within(b).getByRole('combobox', { name: 'Revenue account' });
      await waitFor(() => expect(picker).toBeEnabled());
      fireEvent.click(picker);
      fireEvent.click(await screen.findByRole('option', { name: /Sales Revenue/ }));
      fireEvent.click(within(b).getByRole('button', { name: 'Create credit note' }));
    }],
  ];

  it.each(windows)('%s', async (button, title, inv, send) => {
    let answer: (v: unknown) => void = () => {};
    post.mockImplementation(() => new Promise((r) => { answer = r; }));
    const normal = get.getMockImplementation()!;
    get.mockImplementation((url, config) =>
      url === '/api/accounting/accounts/'
        ? Promise.resolve({
            status: 200,
            data: { count: 1, next: null, previous: null, results: [{
              id: 'acc-4000', org_id: '11111111-1111-4111-8111-111111111111', code: '4000', name: 'Sales Revenue', type: 'revenue', normal_balance: 'credit',
              is_active: true, parent_account_id: null, parent_account_code: null, full_name: '4000 — Sales Revenue', has_posted_lines: false, children: [],
            }] },
          })
        : normal(url, config));
    await open(inv());
    press(button);
    await settle(); // AM-566 2: "Issue" is grey until the invoice was read again.
    await send(box(title));
    expect(post).toHaveBeenCalledTimes(1);
    for (const [how, close] of ways) {
      close(title);
      expect(windowOf(title), `${title}: ${how} while on its way`).not.toBeNull();
    }
    await act(async () => answer({ status: 409, data: { detail: REFUSAL } }));
    expect(within(box(title)).getByText(REFUSAL)).toBeTruthy();
    expect(post).toHaveBeenCalledTimes(1);
    ways[1][1](title);
    expect(windowOf(title)).toBeNull();
    press(button);
    expect(within(box(title)).queryByText(REFUSAL)).toBeNull();
    ways[2][1](title);
    expect(windowOf(title)).toBeNull();
  });

  it('Send, refused: Escape closes it again', async () => {
    post.mockResolvedValue({ status: 400, data: { detail: REFUSAL } });
    await open(issued());
    press('Send');
    fireEvent.submit(field().form!);
    await screen.findByText(REFUSAL);
    ways[0][1]('Send invoice');
    expect(windowOf('Send invoice')).toBeNull();
  });
});

describe('B 3: "Issue invoice" says for how much and to whom', () => {
  const lines = () => texts(box('Issue invoice'));

  it('a plain draft: "Total $630.00" in bold, the client, what happens; Cancel and Issue', async () => {
    await open(draft(FIGURES));
    await pressIssue();
    expect(lines()).toEqual(['Total $630.00', `To ${CLIENT}`, ISSUE_WORDS]);
    expect(within(box('Issue invoice')).getByText('Total $630.00').className.split(' ')).toContain('font-semibold');
    expect(within(box('Issue invoice')).getAllByRole('button').map((b) => b.textContent)).toEqual(['✕', 'Cancel', 'Issue']);
    expect(screen.queryByText(/permanent invoice number/)).toBeNull();
  });

  it('with a holdback: "Due now $12,322.80"', async () => {
    await open(draft(HELD, { project_id: 'prj-1', holdback_percent: '10.00' }));
    await pressIssue();
    expect(lines()).toEqual(['Due now $12,322.80', `To ${CLIENT}`, ISSUE_WORDS]);
  });

  it('a holdback without a waiting tax: still "Due now"', async () => {
    await open(draft({ ...HELD, tax_waits: false, tax_on_holdback: '0.00', tax: '0.00', total: '11736.00' }));
    await pressIssue();
    expect(lines()[0]).toBe('Due now $11,736.00');
  });

  it("the server's figure as it came, in its currency (a forged one too)", async () => {
    await open(draft({ ...FIGURES, currency: 'USD', total: '9999.99' }));
    await pressIssue();
    expect(lines()[0]).toBe('Total US$9,999.99');
  });

  // AM-565 2: a draft the server refuses.
  const REFUSED = 'No tax rate for this line on Dec 30, 2026: set up GST/HST in Taxes first.';
  const refused = () => draft({ ...FIGURES, lines: [], subtotal: null, tax: null, total: null, refused: { detail: REFUSED } });
  const issueIt = () => fireEvent.click(within(box('Issue invoice')).getByRole('button', { name: 'Issue' }));
  const red = () => Array.from(box('Issue invoice').querySelectorAll('.bg-red-50')).map((e) => e.textContent);

  it('a draft the server refuses: its words in place of the amount, before anything is pressed; "Issue" stays', async () => {
    await open(refused());
    await pressIssue();
    expect(lines()).toEqual([REFUSED, `To ${CLIENT}`, ISSUE_WORDS]);
    expect(box('Issue invoice').textContent).not.toMatch(/Total|Due now|\$/);
    expect(within(box('Issue invoice')).getByRole('button', { name: 'Issue' })).toBeEnabled();
    expect(post).not.toHaveBeenCalled();
  });

  it('pressed and refused in the same words: said once in the window, as the answer', async () => {
    post.mockResolvedValue({ status: 400, data: { detail: REFUSED } });
    await open(refused());
    await pressIssue();
    expect(red()).toEqual([]);
    issueIt();
    await waitFor(() => expect(red()).toEqual([REFUSED]));
    expect(within(box('Issue invoice')).getAllByText(REFUSED)).toHaveLength(1);
    expect(post.mock.calls).toEqual([['/api/accounting/sales-invoices/inv-1/issue/', {}, LIMIT]]);
  });

  it('pressed and never answered: the reason stays beside the new words', async () => {
    post.mockResolvedValue(undefined);
    await open(refused());
    await pressIssue();
    issueIt();
    await waitFor(() => expect(red()).toEqual(['We got no answer. Look at the invoice before you try again.']));
    await waitFor(() => expect(lines()[0]).toBe(REFUSED));
  });

  it('put right in another window: pressed, it is issued', async () => {
    post.mockResolvedValue({ status: 200, data: {} });
    await open(refused());
    await pressIssue();
    issueIt();
    await waitFor(() => expect(windowOf('Issue invoice')).toBeNull());
    expect(post).toHaveBeenCalledTimes(1);
  });

  it('an older server (no figures): the text without the amount', async () => {
    await open(without(draft(null), 'figures', 'bill_to_email', 'holdback_lines'));
    await pressIssue();
    expect(lines()).toEqual([`To ${CLIENT}`, ISSUE_WORDS]);
    expect(box('Issue invoice').textContent).not.toMatch(/\$|—/);
  });

  it('the client not read: no "To" line, nothing made up', async () => {
    clients = list(OTHER);
    await open(draft(FIGURES));
    await pressIssue();
    expect(lines()).toEqual(['Total $630.00', ISSUE_WORDS]);
  });
});

describe('B 4: what each kind and state offers', () => {
  type S = SalesInvoice['status'];
  const cases: [string, (s: S) => SalesInvoice, [S, string[]][]][] = [
    ['an invoice', (status) => (status === 'draft' ? draft(FIGURES) : issued({ status })), [
      ['draft', ['Preview (draft)', 'Edit', 'Issue']],
      ['issued', ['PDF', 'Send', 'Record payment', 'Credit note', 'Void']],
      ['sent', ['PDF', 'Send', 'Record payment', 'Credit note', 'Void']],
      ['partial', ['PDF', 'Send', 'Record payment', 'Credit note']],
      ['paid', ['PDF', 'Send', 'Credit note']],
      ['voided', ['PDF']],
    ]],
    ['a credit note', (status) => creditNote({ status }), [
      ['issued', ['PDF', 'Send', 'Void']],
      ['sent', ['PDF', 'Send', 'Void']],
      ['voided', ['PDF']],
    ]],
    ['a holdback invoice', (status) => holdback({ status }), [
      ['issued', ['PDF', 'Send', 'Record payment', 'Void']],
      ['sent', ['PDF', 'Send', 'Record payment', 'Void']],
      ['partial', ['PDF', 'Send', 'Record payment']],
      ['paid', ['PDF', 'Send']],
      ['voided', ['PDF']],
    ]],
  ];
  for (const [kind, make, states] of cases) {
    it.each(states)(`${kind}, %s`, async (status, buttons) => {
      await open(make(status));
      expect(barButtons()).toEqual(buttons);
    });
  }

  it('a credit note: "Send credit note", and "The credit note is on its way to …"', async () => {
    post.mockResolvedValue({ status: 202, data: {} });
    await open(creditNote());
    press('Send');
    expect(windowOf('Send credit note')).not.toBeNull();
    expect(windowOf('Send invoice')).toBeNull();
    fireEvent.submit(field().form!);
    await screen.findByText('The credit note is on its way to ap@harbourview.example.');
    expect(screen.queryByText(/The invoice is on its way/)).toBeNull();
  });

  it('a holdback invoice: "Send invoice", "The invoice is on its way to …"', async () => {
    post.mockResolvedValue({ status: 202, data: {} });
    await open(holdback());
    press('Send');
    expect(windowOf('Send invoice')).not.toBeNull();
    fireEvent.submit(field().form!);
    await screen.findByText('The invoice is on its way to ap@harbourview.example.');
  });
});

describe('B 5: a holdback invoice shows what it bills', () => {
  const wide = () => screen.getByTestId('invoice-lines-table');
  const phone = () => screen.getByTestId('invoice-lines-phone');
  const cells = (r: Element) => Array.from(r.children).map((c) => c.textContent);

  it('"Holdback invoice INV-00015", its lines at both widths, the amounts as the server gave them', async () => {
    await open(holdback());
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Holdback invoice INV-00015');
    const rows = Array.from(within(wide()).getByText('Description').parentElement!.parentElement!.children).map(cells);
    expect(rows).toEqual([
      ['Description', 'Amount'],
      ['Holdback from invoice INV-00001, 29 January 2027', '$1,304.00'],
      ['Holdback from invoice INV-00002, 28 February 2027', '$99.99'],
    ]);
    expect(within(phone()).getAllByRole('listitem').map(cells)).toEqual([
      ['Holdback from invoice INV-00001, 29 January 2027', '$1,304.00'],
      ['Holdback from invoice INV-00002, 28 February 2027', '$99.99'],
    ]);
    expect(screen.queryByText(PDF_LISTS)).toBeNull();
  });

  it.each([['the key is not there', undefined], ['the key is null', null]])('%s: "The PDF lists what this invoice bills." at both widths', async (_what, lines) => {
    const inv = holdback({ holdback_lines: lines });
    await open(lines === undefined ? without(inv, 'holdback_lines') : inv);
    expect(within(wide()).getByText(PDF_LISTS)).toBeTruthy();
    expect(within(phone()).getByText(PDF_LISTS)).toBeTruthy();
    expect(screen.queryByText('No lines.')).toBeNull();
  });

  it('a draft invoice without lines still says "No lines."', async () => {
    await open(draft(null, { lines: [] }));
    expect(screen.getAllByText('No lines.')).toHaveLength(2);
    expect(screen.queryByText(PDF_LISTS)).toBeNull();
  });
});

describe('B 6: a zero-rated or exempt line says so on every document', () => {
  const three = (tax: Partial<SalesInvoiceLine>) => [
    line(1), line(2, { tax_treatment: 'zero_rated', tax_rate: '0.0000', tax_amount: '0.00', ...tax }), line(3, { tax_treatment: 'exempt', tax_rate: '0.0000', tax_amount: '0.00', ...tax }),
  ];
  const taxes = () => within(screen.getByTestId('invoice-lines-phone')).getAllByRole('listitem').map((li) => li.children[2].textContent);
  const wideTaxes = () => Array.from(screen.getByText('Qty').parentElement!.parentElement!.children).slice(1).map((r) => r.children[4].textContent);
  const figures = (f: DraftFigures): DraftFigures => ({
    ...f, lines: [1, 2, 3].map((n) => ({ id: `ln-${n}`, amount: '10.00', tax_rate: n === 1 ? '0.0500' : '0.0000', tax_amount: n === 1 ? '0.50' : '0.00' })),
  });
  const cases: [string, () => SalesInvoice, string][] = [
    ['issued', () => issued({ lines: three({}) }), '$0.50'],
    ['issued, with a holdback whose tax waits', () => issued({ lines: three({}), holdback_amount: '3.00', holdback_tax_deferred: '0.05' }), '5%'],
    ['a draft', () => draft(figures(FIGURES), { lines: three({ tax_rate: null, tax_amount: null }) }), '$0.50'],
    ['a draft with a holdback', () => draft(figures(HELD), { lines: three({ tax_rate: null, tax_amount: null }) }), '5%'],
    ['a credit note', () => creditNote({ lines: three({}) }), '$0.50'],
  ];
  it.each(cases)('%s', async (_what, make, taxable) => {
    await open(make());
    expect(wideTaxes()).toEqual([taxable, 'Zero-rated', 'Exempt']);
    expect(taxes()).toEqual([`Tax: ${taxable}`, 'Tax: Zero-rated', 'Tax: Exempt']);
  });
});

describe('B 9: a client\'s name with a very long word breaks inside the page', () => {
  const ANYWHERE = '[overflow-wrap:anywhere]';
  it('under the title, beside "Customer" and in the window "Issue invoice"', async () => {
    const long = `${'Betonwerksteinverlegung'.repeat(2)} Ltd`;
    clients = list(row('ap@harbourview.example', long));
    await open(draft(FIGURES));
    const [subtitle, customer] = screen.getAllByText(long);
    // The shared header keeps its own classes; the page around it breaks the words of its subtitle.
    expect(subtitle.className).toBe('mt-1 text-[14.5px] text-gray-500');
    expect(subtitle.previousElementSibling?.tagName).toBe('H1');
    expect(subtitle.closest(`[class*="[&_h1+p]:${ANYWHERE}"]`)).not.toBeNull();
    expect(customer.className.split(' ')).toContain(ANYWHERE);
    await pressIssue();
    expect(screen.getByText(`To ${long}`).className.split(' ')).toContain(ANYWHERE);
  });
});

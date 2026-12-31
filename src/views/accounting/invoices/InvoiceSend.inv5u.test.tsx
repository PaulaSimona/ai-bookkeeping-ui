// INV-5U commit 2 (AM-558 C 4, AM-559 B): "Send invoice" says where the
// invoice goes. One field "Send to", filled with the client's address, and
// under it "We e-mail the PDF to this address."; no address: the field empty
// and "This client has no e-mail address yet. Type one."; another address
// changes this sending only, and says so. Under it, where the client's answer
// goes (the owner, the accountant). The keyboard and the focus.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import type { SalesInvoice } from '@/types/salesInvoice';
import { InvoiceDetail } from './InvoiceDetail';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => ({ activeOrgId: '11111111-1111-4111-8111-111111111111', activeRole: 'accountant' }),
}));
const who = vi.hoisted(() => ({ role: 'owner' as string }));
vi.mock('@/hooks/useAccounts', () => ({ useOrgMe: () => ({ role: who.role }) }));
vi.mock('@/components/accounting/BillFromBanner', () => ({ BillFromBanner: () => null }));

const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const HINT = 'We e-mail the PDF to this address.';
const NO_ADDRESS = 'This client has no e-mail address yet. Type one.';
const onlyThisTime = (a: string) => `Only for this time. The client's address stays ${a}.`;
const ANSWER_OWNER = "Your client's answer goes to your e-mail address.";
const ANSWER_ACCOUNTANT = "Your client's answer goes to the business owner's e-mail address.";
const SEND_URL = '/api/accounting/sales-invoices/inv-1/send/';

const invoice = (over: Partial<SalesInvoice> = {}): SalesInvoice => ({
  id: 'inv-1', kind: 'invoice', counterparty: 'cp-1', related_invoice: null, status: 'issued',
  invoice_number: 1, issue_date: '2026-12-30', due_date: '2027-01-29', payment_terms: 'net_30', currency: 'CAD',
  subtotal: '220.00', tax_total: '11.00', total: '231.00', payment_instructions: '', notes: '', journal_entry: 'je-1',
  created_at: '2026-12-30T18:00:00Z', updated_at: '2026-12-30T18:00:00Z', lines: [], payments: [], is_overdue: false,
  tax_name: 'GST 5%', figures: null,
  ...over,
});

let shown: SalesInvoice;
let clientEmail: string;

beforeEach(() => {
  who.role = 'owner';
  clientEmail = 'ap@harbour.test';
  get.mockReset();
  post.mockReset();
  Element.prototype.scrollIntoView = () => {};
  get.mockImplementation((url) => {
    if (url === `/api/accounting/sales-invoices/${shown.id}/`) return Promise.resolve({ status: 200, data: shown });
    if (url === '/api/accounting/counterparties/') {
      return Promise.resolve({ status: 200, data: { results: [{ id: 'cp-1', name: 'Harbour Bakery Ltd', email: clientEmail, payment_terms: 'net_30' }] } });
    }
    return Promise.resolve({ status: 404, data: {} });
  });
});

afterEach(() => {
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

const open = async (inv: SalesInvoice = invoice()) => {
  shown = inv;
  const view = render(
    <MemoryRouter initialEntries={[`/accounting/invoices/${inv.id}`]}>
      <Routes>
        <Route path="/accounting/invoices/:id" element={<InvoiceDetail />} />
      </Routes>
    </MemoryRouter>,
  );
  await screen.findByRole('heading', { level: 1 });
  // The client's name comes with the customers' list: the client is known.
  await screen.findAllByText('Harbour Bakery Ltd');
  return view;
};

const sendButton = () => screen.getByRole('button', { name: 'Send' });
const openSend = () => fireEvent.click(sendButton());
const field = () => screen.getByLabelText('Send to') as HTMLInputElement;
// The dialog's own "Send" (the bar's "Send" is the first one on the page).
const confirm = () => {
  const all = screen.getAllByRole('button', { name: 'Send' });
  expect(all).toHaveLength(2);
  return all[1];
};
const sends = () => post.mock.calls.filter(([url]) => url === SEND_URL);

describe('DENY: the old words are gone, and nothing is sent without an address that is shown', () => {
  it('no "Recipient (optional override)", no delivery-route paragraph; every send names its address', async () => {
    post.mockResolvedValue({ status: 202, data: {} });
    await open();
    openSend();
    expect(screen.queryByText('Recipient (optional override)')).toBeNull();
    expect(screen.queryByText(/delivery route/)).toBeNull();
    expect(screen.queryByPlaceholderText('ap@harbour.test')).toBeNull();
    fireEvent.click(confirm());
    await waitFor(() => expect(sends()).toHaveLength(1));
    expect(sends()[0][1]).toEqual({ recipient: 'ap@harbour.test' });
  });
});

describe('C 4: "Send to"', () => {
  it("the client's address: in the field, \"We e-mail the PDF to this address.\", sent there; the dialog closes", async () => {
    post.mockResolvedValue({ status: 202, data: {} });
    await open();
    openSend();
    expect(screen.getByText('Send invoice')).toBeTruthy();
    expect(field().value).toBe('ap@harbour.test');
    expect(field().type).toBe('email');
    expect(screen.getByText(HINT)).toBeTruthy();
    expect(screen.queryByText(NO_ADDRESS)).toBeNull();
    expect(screen.queryByText(/Only for this time/)).toBeNull();
    fireEvent.click(confirm());
    await waitFor(() => expect(screen.queryByLabelText('Send to')).toBeNull());
    expect(sends()).toEqual([[SEND_URL, { recipient: 'ap@harbour.test' }, { timeout: 60000 }]]);
  });

  it('another address: "Only for this time. The client\'s address stays …", sent to the typed one', async () => {
    post.mockResolvedValue({ status: 202, data: {} });
    await open();
    openSend();
    fireEvent.change(field(), { target: { value: '  boss@harbour.test ' } });
    expect(screen.getByText(onlyThisTime('ap@harbour.test'))).toBeTruthy();
    expect(screen.getByText(HINT)).toBeTruthy();
    fireEvent.click(confirm());
    await waitFor(() => expect(sends()).toHaveLength(1));
    expect(sends()[0][1]).toEqual({ recipient: 'boss@harbour.test' });
  });

  it('the same address in other capitals: not another one; back to it: the line goes', async () => {
    await open();
    openSend();
    fireEvent.change(field(), { target: { value: 'AP@Harbour.test' } });
    expect(screen.queryByText(/Only for this time/)).toBeNull();
    fireEvent.change(field(), { target: { value: 'x@y.test' } });
    expect(screen.getByText(onlyThisTime('ap@harbour.test'))).toBeTruthy();
    fireEvent.change(field(), { target: { value: 'ap@harbour.test' } });
    expect(screen.queryByText(/Only for this time/)).toBeNull();
  });

  it('no address: the field empty, "This client has no e-mail address yet. Type one.", Send waits for one', async () => {
    clientEmail = '';
    post.mockResolvedValue({ status: 202, data: {} });
    await open();
    openSend();
    expect(field().value).toBe('');
    expect(screen.getByText(NO_ADDRESS)).toBeTruthy();
    expect(screen.queryByText(HINT)).toBeNull();
    expect(confirm()).toBeDisabled();
    fireEvent.click(confirm());
    expect(sends()).toHaveLength(0);
    fireEvent.change(field(), { target: { value: 'owner@harbour.test' } });
    expect(screen.queryByText(/Only for this time/)).toBeNull();
    expect(confirm()).not.toBeDisabled();
    fireEvent.click(confirm());
    await waitFor(() => expect(sends()).toHaveLength(1));
    expect(sends()[0][1]).toEqual({ recipient: 'owner@harbour.test' });
  });

  it('a wrong address: nothing is sent, the field says it is not an address, the dialog stays', async () => {
    await open();
    openSend();
    fireEvent.change(field(), { target: { value: 'bob@' } });
    fireEvent.click(confirm());
    fireEvent.submit(field().form!);
    expect(field().validity.valid).toBe(false);
    expect(field().validity.typeMismatch).toBe(true);
    expect(sends()).toHaveLength(0);
    expect(screen.getByLabelText('Send to')).toBeTruthy();
  });

  it('a second press while the first is on its way: one send', async () => {
    let answer: (v: unknown) => void = () => {};
    post.mockImplementation(() => new Promise((r) => { answer = r; }));
    await open();
    openSend();
    const button = confirm();
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.submit(field().form!);
    expect(sends()).toHaveLength(1);
    expect(button).toBeDisabled();
    expect(button.textContent).toBe('Working…');
    await act(async () => answer({ status: 202, data: {} }));
    await waitFor(() => expect(screen.queryByLabelText('Send to')).toBeNull());
    expect(sends()).toHaveLength(1);
  });

  it("the server's refusal: its words in the dialog, the address kept; a second try sends again", async () => {
    post.mockResolvedValueOnce({ status: 400, data: { detail: 'No recipient email address for this invoice.' } });
    post.mockResolvedValueOnce({ status: 202, data: {} });
    await open();
    openSend();
    fireEvent.change(field(), { target: { value: 'boss@harbour.test' } });
    fireEvent.click(confirm());
    expect(await screen.findByText('No recipient email address for this invoice.')).toBeTruthy();
    expect(field().value).toBe('boss@harbour.test');
    fireEvent.click(confirm());
    await waitFor(() => expect(screen.queryByLabelText('Send to')).toBeNull());
    expect(sends().map(([, b]) => b)).toEqual([{ recipient: 'boss@harbour.test' }, { recipient: 'boss@harbour.test' }]);
  });

  it('a refusal that never answered (a network error): the house words, the dialog stays', async () => {
    post.mockRejectedValueOnce({ response: { status: 409, data: { detail: 'A voided invoice cannot be sent.' } } });
    await open();
    openSend();
    fireEvent.click(confirm());
    expect(await screen.findByText('A voided invoice cannot be sent.')).toBeTruthy();
    expect(screen.getByLabelText('Send to')).toBeTruthy();
  });
});

describe('AM-559 B: where the client\'s answer goes', () => {
  it('the owner: "Your client\'s answer goes to your e-mail address."', async () => {
    await open();
    openSend();
    expect(screen.getByText(ANSWER_OWNER)).toBeTruthy();
    expect(screen.queryByText(ANSWER_ACCOUNTANT)).toBeNull();
  });

  it('the accountant: "… goes to the business owner\'s e-mail address."', async () => {
    who.role = 'accountant';
    await open();
    openSend();
    expect(screen.getByText(ANSWER_ACCOUNTANT)).toBeTruthy();
    expect(screen.queryByText(ANSWER_OWNER)).toBeNull();
  });

  it('the line stands under "Send to", in its order: the field, where it goes, the answer', async () => {
    await open();
    openSend();
    const form = field().form!;
    const texts = Array.from(form.querySelectorAll('label, input, p')).map((e) => (e.tagName === 'INPUT' ? 'INPUT' : e.textContent));
    expect(texts).toEqual(['Send to', 'INPUT', HINT, ANSWER_OWNER]);
  });
});

describe('the keyboard and the focus', () => {
  it('the field has the focus when the dialog opens; Enter sends', async () => {
    post.mockResolvedValue({ status: 202, data: {} });
    await open();
    openSend();
    expect(document.activeElement).toBe(field());
    fireEvent.submit(field().form!);
    await waitFor(() => expect(sends()).toHaveLength(1));
  });

  it('Escape closes it, nothing is sent, the focus goes back to the bar\'s "Send"', async () => {
    await open();
    openSend();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByLabelText('Send to')).toBeNull();
    expect(sends()).toHaveLength(0);
    expect(document.activeElement).toBe(sendButton());
  });

  it('Cancel: the same; after a send, the focus is on the bar\'s "Send" too', async () => {
    post.mockResolvedValue({ status: 202, data: {} });
    await open();
    openSend();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(document.activeElement).toBe(sendButton());
    openSend();
    fireEvent.click(confirm());
    await waitFor(() => expect(screen.queryByLabelText('Send to')).toBeNull());
    expect(document.activeElement).toBe(sendButton());
  });

  it('the reviewer: no Send at all', async () => {
    who.role = 'reviewer';
    await open();
    expect(screen.queryByRole('button', { name: 'Send' })).toBeNull();
  });
});

// AM-562 2: after the server took "Send" (202), the page says where it went,
// and "Send" is the second kind from then on, also while the server still
// says Issued (its mail thread marks it a moment later). A failed read
// changes nothing.
describe('AM-562 2: after "Send" was taken', () => {
  const BLUE = 'bg-[var(--color-primary)]';
  const isBlue = (b: HTMLElement) => b.className.split(' ').includes(BLUE);
  const reads = () => get.mock.calls.filter(([url]) => url === '/api/accounting/sales-invoices/inv-1/').length;

  it('"The invoice is on its way to <address>." in place of "Send queued."; Send is the second kind while the server still says Issued', async () => {
    post.mockResolvedValue({ status: 202, data: { detail: 'Invoice send queued.', send_id: 's-1' } });
    await open();
    expect(isBlue(sendButton())).toBe(true);
    const before = reads();
    openSend();
    fireEvent.click(confirm());
    await screen.findByText('The invoice is on its way to ap@harbour.test.');
    await waitFor(() => expect(reads()).toBe(before + 1));
    expect(screen.queryByText('Send queued.')).toBeNull();
    expect(screen.queryByText(/send queued/i)).toBeNull();
    // The reread still says Issued: Send stays the second kind, and the page never left.
    expect(shown.status).toBe('issued');
    expect(isBlue(sendButton())).toBe(false);
    expect(sendButton().className.split(' ')).not.toContain('not-print:max-md:order-first');
    expect(screen.queryByText('Loading…')).toBeNull();
    expect(screen.getByText('The invoice is on its way to ap@harbour.test.')).toBeTruthy();
  });

  it('another address typed: the words name the address it went to', async () => {
    post.mockResolvedValue({ status: 202, data: {} });
    await open();
    openSend();
    fireEvent.change(field(), { target: { value: '  site@harbour.test ' } });
    fireEvent.click(confirm());
    await screen.findByText('The invoice is on its way to site@harbour.test.');
    expect(screen.queryByText(/on its way to ap@harbour\.test/)).toBeNull();
  });

  it('a failed read after the 202 changes nothing: the page, the words, Send the second kind', async () => {
    post.mockResolvedValue({ status: 202, data: {} });
    await open();
    const ok = get.getMockImplementation()!;
    get.mockImplementation((url, config) => (url === '/api/accounting/sales-invoices/inv-1/' ? Promise.reject(new Error('network')) : ok(url, config)));
    const before = reads();
    openSend();
    fireEvent.click(confirm());
    await screen.findByText('The invoice is on its way to ap@harbour.test.');
    await waitFor(() => expect(reads()).toBe(before + 1));
    await act(async () => { await Promise.resolve(); });
    expect(screen.queryByText('Failed to load invoice')).toBeNull();
    expect(screen.queryByText('Loading…')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Invoice INV-00001');
    expect(isBlue(sendButton())).toBe(false);
    expect(screen.getByText('The invoice is on its way to ap@harbour.test.')).toBeTruthy();
  });

  it('a read answering "sent": the page shows it; still no blue button', async () => {
    post.mockResolvedValue({ status: 202, data: {} });
    await open();
    openSend();
    shown = { ...shown, status: 'sent' };
    fireEvent.click(confirm());
    await screen.findByText('The invoice is on its way to ap@harbour.test.');
    await waitFor(() => expect(screen.getAllByText('Sent').length).toBeGreaterThan(0));
    expect(isBlue(sendButton())).toBe(false);
  });

  it('a refused send: Send stays the blue button, no "on its way"', async () => {
    post.mockResolvedValue({ status: 400, data: { detail: 'Only an issued invoice can be sent.' } });
    await open();
    openSend();
    fireEvent.click(confirm());
    await screen.findByText('Only an issued invoice can be sent.');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(isBlue(sendButton())).toBe(true);
    expect(screen.queryByText(/on its way/)).toBeNull();
  });

});

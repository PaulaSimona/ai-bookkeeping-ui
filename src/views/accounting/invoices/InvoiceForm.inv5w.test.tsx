// INV-5W commit 2 (AM-564 B 8): New or edit invoice. "You do not have
// permission to create invoices." only when the server said the role; a role
// that could not be read (a dropped connection too, which the api client gives
// as no answer at all) is "Could not load this page." with "Try again".
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { InvoiceForm } from './InvoiceForm';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => ({ activeOrgId: '11111111-1111-4111-8111-111111111111' }) }));
vi.mock('@/components/accounting/BillFromBanner', () => ({ BillFromBanner: () => null }));

const get = api.get as unknown as Mock<(url: string) => Promise<unknown>>;
const NO = 'You do not have permission to create invoices.';
const FAILED = 'Could not load this page.';
const page = { status: 200, data: { count: 0, next: null, previous: null, results: [] } };
const DRAFT = {
  id: 'inv-1', kind: 'invoice', counterparty: '', related_invoice: null, status: 'draft', invoice_number: null, issue_date: null, due_date: null,
  payment_terms: '', currency: '', subtotal: null, tax_total: null, total: null, payment_instructions: '', notes: '', journal_entry: null,
  created_at: '', updated_at: '', lines: [], payments: [], is_overdue: false,
};
const role = (r: string) => ({ status: 200, data: { org_id: 'o', org_name: 'Acme Ltd', role: r, base_currency: 'CAD' } });
let me: () => Promise<unknown>;

beforeEach(() => {
  get.mockReset();
  get.mockImplementation((url) => {
    if (url === '/api/accounting/me/') return me();
    if (url === '/api/accounting/sales-invoices/inv-1/') return Promise.resolve({ status: 200, data: DRAFT });
    return Promise.resolve(page);
  });
});
const open = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/accounting/invoices/new" element={<InvoiceForm />} />
        <Route path="/accounting/invoices/:id/edit" element={<InvoiceForm />} />
      </Routes>
    </MemoryRouter>,
  );
const PAGES: [string, string, string][] = [
  ['New invoice', '/accounting/invoices/new', 'New invoice'],
  ['Edit draft invoice', '/accounting/invoices/inv-1/edit', 'Edit draft invoice'],
];
const FAILS: [string, () => Promise<unknown>][] = [
  ['a dropped connection (no answer at all)', () => Promise.resolve(undefined)],
  ['a 500', () => Promise.resolve({ status: 500, data: { detail: 'Server error' } })],
  ['a 403', () => Promise.resolve({ status: 403, data: { detail: 'No active organization membership found.' } })],
  ['a rejected request', () => Promise.reject(new Error('Network Error'))],
];

describe.each(PAGES)('AM-564 B 8: %s', (_name, path, heading) => {
  it.each(FAILS)('%s: "Could not load this page.", not the refusal; "Try again" reads the role and opens the form', async (_what, fail) => {
    const user = userEvent.setup();
    me = fail;
    open(path);
    expect(await screen.findByRole('alert')).toHaveTextContent(FAILED);
    expect(screen.queryByText(NO)).toBeNull();
    me = () => Promise.resolve(role('owner'));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument();
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('dropped twice: still "Could not load this page."', async () => {
    const user = userEvent.setup();
    me = () => Promise.resolve(undefined);
    open(path);
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(get.mock.calls.filter(([u]) => u === '/api/accounting/me/')).toHaveLength(2));
    expect(await screen.findByText(FAILED)).toBeInTheDocument();
    expect(screen.queryByText(NO)).toBeNull();
  });

  it('still loading: "Loading…", neither of the two', async () => {
    me = () => new Promise(() => {});
    open(path);
    await act(async () => { await Promise.resolve(); });
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(screen.queryByText(NO)).toBeNull();
  });

  it('the server said "reviewer": the refusal', async () => {
    me = () => Promise.resolve(role('reviewer'));
    open(path);
    expect(await screen.findByText(NO)).toBeInTheDocument();
    expect(screen.queryByText(FAILED)).toBeNull();
  });
});

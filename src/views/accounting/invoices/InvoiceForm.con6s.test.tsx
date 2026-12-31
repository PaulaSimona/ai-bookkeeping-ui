// CON-6S commit 3 (AM-561 3): InvoiceForm told an owner "You do not have
// permission to create invoices." while his role was still being read. While
// it is read: the page's quiet loading words; the refusal only after the
// answer says so; a failed read: "Could not load this page." with "Try again".
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { InvoiceForm } from './InvoiceForm';

const ORG = '11111111-1111-4111-8111-111111111111';
vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => ({ activeOrgId: '11111111-1111-4111-8111-111111111111' }) }));
vi.mock('@/components/accounting/BillFromBanner', () => ({ BillFromBanner: () => null }));

const get = api.get as unknown as Mock<(url: string) => Promise<unknown>>;
const NO = 'You do not have permission to create invoices.';
const page = (results: unknown[]) => ({ status: 200, data: { count: results.length, next: null, previous: null, results } });
let me: Array<(r: unknown) => void>;
let meAnswers: unknown[];

beforeEach(() => {
  get.mockReset();
  me = [];
  meAnswers = [];
  get.mockImplementation((url) => {
    if (url === '/api/accounting/me/') {
      if (meAnswers.length) return Promise.resolve(meAnswers.shift());
      return new Promise((resolve) => me.push(resolve)); // held until the test answers
    }
    if (url === '/api/accounting/counterparties/' || url === '/api/accounting/accounts/') return Promise.resolve(page([]));
    return Promise.resolve({ status: 404, data: {} });
  });
});

const renderNew = () =>
  render(
    <MemoryRouter initialEntries={['/accounting/invoices/new']}>
      <Routes>
        <Route path="/accounting/invoices/new" element={<InvoiceForm />} />
        <Route path="/accounting/invoices" element={<p>invoice list</p>} />
      </Routes>
    </MemoryRouter>,
  );
const role = (r: string) => ({ status: 200, data: { org_id: ORG, org_name: 'Acme Ltd', role: r, base_currency: 'CAD' } });
const answer = async (r: unknown) => {
  await waitFor(() => expect(me.length).toBeGreaterThan(0));
  await act(async () => me.shift()!(r));
};

describe('AM-561 3: InvoiceForm while the role is read', () => {
  it('an owner: the quiet loading words while his role is read, never the refusal; then the form', async () => {
    renderNew();
    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(screen.queryByText(NO)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    await answer(role('owner'));
    expect(await screen.findByRole('heading', { name: 'New invoice' })).toBeInTheDocument();
    expect(screen.queryByText(NO)).toBeNull();
    expect(screen.queryByText('Loading…')).toBeNull();
  });

  it.each(['owner', 'accountant'])('%s: the form', async (r) => {
    meAnswers.push(role(r));
    renderNew();
    expect(await screen.findByRole('heading', { name: 'New invoice' })).toBeInTheDocument();
    expect(screen.queryByText(NO)).toBeNull();
  });

  it('a reviewer: the refusal, once the answer says so', async () => {
    renderNew();
    expect(screen.queryByText(NO)).toBeNull();
    await answer(role('reviewer'));
    expect(await screen.findByText(NO)).toBeInTheDocument();
  });

  it('the read fails: "Could not load this page." and "Try again"; pressed, the role is read again and the form opens', async () => {
    const user = userEvent.setup();
    renderNew();
    await answer({ status: 500, data: { detail: 'Server error' } });
    expect(await screen.findByText('Could not load this page.')).toBeInTheDocument();
    expect(screen.queryByText(NO)).toBeNull();
    const reads = () => get.mock.calls.filter(([u]) => u === '/api/accounting/me/').length;
    const before = reads();
    meAnswers.push(role('owner'));
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'New invoice' })).toBeInTheDocument();
    expect(reads()).toBe(before + 1);
    expect(screen.queryByText('Could not load this page.')).toBeNull();
  });
});

// S98 FX-UI (Manager ruling R2): the chart-of-accounts hooks and the
// client-create form show a refused read or save in the server's words. The
// api client RESOLVES every non-401 HTTP error with its response
// (utils/api.tsx), so each case is tested in BOTH shapes: the resolved non-2xx
// response (what production delivers) and a rejected one (a thrown error).
// Invented fixtures only.
import { act, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { ChartOfAccountsPanel } from '@/views/settings/ChartOfAccountsPanel';
import { ClientCreateForm } from '@/views/accounting/ClientCreateForm';
import { useAccounts, useCreateAccount, useUpdateAccount, type CreateAccountPayload } from './useAccounts';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;
const patch = api.patch as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const ORG = '11111111-1111-4111-8111-111111111111';
const PLAN = 'Not available on your plan.';
const TAKEN = 'An account with this code already exists.';
const CONFLICT = 'Invented: this account changed since you opened it.';

const accountRow = (code: string, name: string, type: string) => ({
  id: `acc-${code}`,
  org_id: ORG,
  code,
  name,
  type,
  normal_balance: 'debit',
  is_active: true,
  parent_account_id: null,
  parent_account_code: null,
  full_name: `${code} — ${name}`,
  has_posted_lines: false,
  children: [],
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
});
const CASH = accountRow('1000', 'Cash', 'asset');
const RENT = accountRow('5000', 'Rent Expense', 'expense');
const PAYLOAD: CreateAccountPayload = {
  code: '5999',
  name: 'Sundry',
  type: 'expense',
  normal_balance: 'debit',
  is_active: true,
};

const rejected = (status: number, data: unknown) =>
  Promise.reject(Object.assign(new Error(`HTTP ${status}`), { response: { status, data } }));

const page = (results: unknown[]) => ({
  status: 200,
  data: { count: results.length, next: null, previous: null, results },
});

const serve = (accountsResponse: () => Promise<unknown>) =>
  get.mockImplementation((url: string) => {
    if (url === '/api/accounting/me/') {
      return Promise.resolve({
        status: 200,
        data: { org_id: ORG, org_name: 'Invented Co', role: 'owner', base_currency: 'CAD' },
      });
    }
    if (url === '/api/accounting/accounts/') return accountsResponse();
    return Promise.resolve({ status: 404, data: {} });
  });

const dialog = () => screen.getByRole('heading', { level: 2 }).closest('div')!.parentElement!;

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  patch.mockReset();
});

// ── useAccounts ────────────────────────────────────────────────────────────────

describe('useAccounts reads the resolved response (R2)', () => {
  const read = async () => {
    const hook = renderHook(() => useAccounts());
    await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
    return hook.result.current;
  };

  it('a 200 gives the list as before', async () => {
    get.mockResolvedValue(page([CASH, RENT]));
    const r = await read();
    expect(r.accounts.map((a) => a.code)).toEqual(['1000', '5000']);
    expect(r.error).toBeNull();
  });

  it('a resolved 403 gives an empty list and the error in the server words', async () => {
    get.mockResolvedValue({ status: 403, data: { detail: PLAN } });
    const r = await read();
    expect(r.accounts).toEqual([]);
    expect(r.error).toBe(PLAN);
  });

  it('a resolved error without a string detail gives the existing fallback', async () => {
    get.mockResolvedValue({ status: 500, data: '<html>' });
    const r = await read();
    expect(r.accounts).toEqual([]);
    expect(r.error).toBe('Failed to load accounts');
  });

  it('a rejected 403 gives the error, as before', async () => {
    get.mockImplementation(() => rejected(403, { detail: PLAN }));
    const r = await read();
    expect(r.accounts).toEqual([]);
    expect(r.error).toBe(PLAN);
  });

  it('a cancelled read (resolved null) is an empty list and no error, as before', async () => {
    get.mockResolvedValue(null);
    const r = await read();
    expect(r.accounts).toEqual([]);
    expect(r.error).toBeNull();
  });
});

// ── useCreateAccount / useUpdateAccount ─────────────────────────────────────────

describe('useCreateAccount reads the resolved response (R2)', () => {
  const create = async () => {
    const refetch = vi.fn();
    const hook = renderHook(() => useCreateAccount(refetch));
    let res: { ok: boolean } | undefined;
    await act(async () => {
      res = await hook.result.current.createAccount(PAYLOAD);
    });
    return { res: res!, errors: hook.result.current.errors, refetch };
  };

  it('201 is ok and refetches', async () => {
    post.mockResolvedValue({ status: 201, data: accountRow('5999', 'Sundry', 'expense') });
    const { res, errors, refetch } = await create();
    expect(res.ok).toBe(true);
    expect(errors).toBeNull();
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    [400, { code: [TAKEN] }],
    [403, { detail: PLAN }],
    [409, { detail: CONFLICT }],
  ])('a resolved %s keeps its body as errors', async (status, body) => {
    post.mockResolvedValue({ status, data: body });
    const { res, errors, refetch } = await create();
    expect(res.ok).toBe(false);
    expect(errors).toEqual(body);
    expect(refetch).not.toHaveBeenCalled();
  });

  it('a rejected 400 keeps its body, as before', async () => {
    post.mockImplementation(() => rejected(400, { code: [TAKEN] }));
    const { res, errors } = await create();
    expect(res.ok).toBe(false);
    expect(errors).toEqual({ code: [TAKEN] });
  });
});

describe('useUpdateAccount reads the resolved response (R2)', () => {
  const update = async () => {
    const refetch = vi.fn();
    const hook = renderHook(() => useUpdateAccount(RENT.id, refetch));
    let res: { ok: boolean } | undefined;
    await act(async () => {
      res = await hook.result.current.updateAccount({ name: 'Rent' });
    });
    return { res: res!, errors: hook.result.current.errors, refetch };
  };

  it('200 is ok and refetches', async () => {
    patch.mockResolvedValue({ status: 200, data: RENT });
    const { res, errors, refetch } = await update();
    expect(res.ok).toBe(true);
    expect(errors).toBeNull();
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it.each([
    [400, { name: ['Invented: too long.'] }],
    [403, { detail: PLAN }],
    [404, { detail: 'Not found.' }],
    [409, { detail: CONFLICT }],
  ])('a resolved %s keeps its body as errors', async (status, body) => {
    patch.mockResolvedValue({ status, data: body });
    const { res, errors } = await update();
    expect(res.ok).toBe(false);
    expect(errors).toEqual(body);
  });

  it('a rejected 403 keeps its body, as before', async () => {
    patch.mockImplementation(() => rejected(403, { detail: PLAN }));
    const { errors } = await update();
    expect(errors).toEqual({ detail: PLAN });
  });
});

// ── The faults, as the owner met them (Settings → Chart of accounts) ───────────

describe('the chart of accounts shows refusals in words (R2)', () => {
  it('R2: a RESOLVED 403 read shows its words, not an empty chart', async () => {
    serve(() => Promise.resolve({ status: 403, data: { detail: PLAN } }));
    render(<ChartOfAccountsPanel />);
    expect(await screen.findByText(PLAN)).toBeInTheDocument();
    expect(screen.queryByText(/No accounts found\./)).not.toBeInTheDocument();
  });

  it('R2: a RESOLVED 400 duplicate-code create shows its field error', async () => {
    const user = userEvent.setup();
    serve(() => Promise.resolve(page([CASH, RENT])));
    post.mockResolvedValue({ status: 400, data: { code: [TAKEN] } });
    render(<ChartOfAccountsPanel />);
    await user.click(await screen.findByRole('button', { name: 'Add account' }));
    await user.type(screen.getByPlaceholderText('e.g. 5999'), '1000');
    await user.type(screen.getByPlaceholderText('Account name'), 'Cash again');
    await user.click(screen.getByRole('button', { name: 'Create account' }));
    const message = await within(dialog()).findByText(TAKEN);
    expect(message.parentElement).toContainElement(screen.getByPlaceholderText('e.g. 5999'));
    // The dialog stays open with the owner's input.
    expect(screen.getByRole('heading', { name: 'Add account' })).toBeInTheDocument();
  });

  it('R2: a RESOLVED 409 edit shows its words', async () => {
    const user = userEvent.setup();
    serve(() => Promise.resolve(page([CASH, RENT])));
    patch.mockResolvedValue({ status: 409, data: { detail: CONFLICT } });
    render(<ChartOfAccountsPanel />);
    await user.click(await screen.findByRole('button', { name: 'Edit Rent Expense' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await within(dialog()).findByText(CONFLICT)).toBeInTheDocument();
    expect(within(dialog()).getAllByText(CONFLICT)).toHaveLength(1);
  });

  it('a resolved 403 edit shows its words', async () => {
    const user = userEvent.setup();
    serve(() => Promise.resolve(page([CASH, RENT])));
    patch.mockResolvedValue({ status: 403, data: { detail: PLAN } });
    render(<ChartOfAccountsPanel />);
    await user.click(await screen.findByRole('button', { name: 'Edit Rent Expense' }));
    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    expect(await within(dialog()).findByText(PLAN)).toBeInTheDocument();
  });
});

// ── ClientCreateForm ────────────────────────────────────────────────────────────

describe('ClientCreateForm shows a refusal in the server words (R2)', () => {
  const submitWith = async (response: () => Promise<unknown>) => {
    post.mockImplementation(() => response());
    const onCreated = vi.fn();
    render(<ClientCreateForm role="client" noun="client" onCreated={onCreated} onCancel={vi.fn()} />);
    // The first textbox is "Business name" (the form's labels are not tied
    // to their inputs); Save stays disabled until it has a value.
    await userEvent.type(screen.getAllByRole('textbox')[0], 'Invented Client');
    await userEvent.click(screen.getByRole('button', { name: 'Save client' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    return { onCreated };
  };

  it.each([
    [403, 'Only org owners or accountants can modify counterparties.'],
    [409, 'Invented: this client was changed by someone else.'],
  ])('a resolved %s shows its detail', async (status, detail) => {
    const { onCreated } = await submitWith(() => Promise.resolve({ status, data: { detail } }));
    expect(await screen.findByText(detail)).toBeInTheDocument();
    expect(screen.queryByText('Could not create.')).not.toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('a resolved non-400 without a string detail keeps "Could not create."', async () => {
    await submitWith(() => Promise.resolve({ status: 502, data: '<html>' }));
    expect(await screen.findByText('Could not create.')).toBeInTheDocument();
  });

  it('a resolved 400 is as before (detail, and field errors joined)', async () => {
    await submitWith(() =>
      Promise.resolve({ status: 400, data: { detail: 'A counterparty with this name already exists.' } }),
    );
    expect(await screen.findByText('A counterparty with this name already exists.')).toBeInTheDocument();
  });

  it('a resolved 400 with field errors shows each field, sentences joined', async () => {
    await submitWith(() =>
      Promise.resolve({ status: 400, data: { email: ['Enter a valid email address.', 'Second.'] } }),
    );
    expect(await screen.findByText('email: Enter a valid email address. Second.')).toBeInTheDocument();
  });

  it('a rejected 403 with a string detail shows it whole', async () => {
    await submitWith(() => rejected(403, { detail: 'Not available on your plan.' }));
    expect(await screen.findByText('Not available on your plan.')).toBeInTheDocument();
  });
});

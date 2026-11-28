// useAccountantLedger (S98 D16): the accountant Ledger's own hook sends the
// period and the account filter — each only when set.
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { useAccountantLedger, type AccountantLedgerFilters } from './useAccountantLedger';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

type Config = { params?: Record<string, unknown> };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;

const ENTRIES_URL = '/api/accounting/entries/';
const ACCOUNT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const requests = () => get.mock.calls.map(([url, config]) => [url, config?.params]);

beforeEach(() => {
  get.mockReset();
  get.mockResolvedValue({ status: 200, data: { count: 0, next: null, previous: null, results: [] } });
});

describe('useAccountantLedger — what it sends', () => {
  it('nothing but the page when no filter is set', async () => {
    const { result } = renderHook(() => useAccountantLedger());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(requests()).toEqual([[ENTRIES_URL, { page: 1, page_size: 50 }]]);
  });

  it.each<[string, string, AccountantLedgerFilters, Record<string, unknown>]>([
    ['date_from', '', { date_from: '2026-03-01' }, { date_from: '2026-03-01' }],
    ['date_to', '', { date_to: '2026-03-31' }, { date_to: '2026-03-31' }],
    ['account', '', { account: ACCOUNT }, { account: ACCOUNT }],
    [
      'both dates and the account',
      '',
      { date_from: '2026-03-01', date_to: '2026-03-31', account: ACCOUNT },
      { date_from: '2026-03-01', date_to: '2026-03-31', account: ACCOUNT },
    ],
    [
      'all three with a status',
      'live',
      { date_from: '2026-03-01', date_to: '2026-03-31', account: ACCOUNT },
      { status: 'live', date_from: '2026-03-01', date_to: '2026-03-31', account: ACCOUNT },
    ],
    ['empty strings', '', { date_from: '', date_to: '', account: '' }, {}],
  ])('%s', async (_what, status, filters, expected) => {
    const { result } = renderHook(() => useAccountantLedger(status, filters));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(requests()).toEqual([[ENTRIES_URL, { page: 1, page_size: 50, ...expected }]]);
  });

  it('reads again when a filter changes', async () => {
    const { result, rerender } = renderHook(
      ({ filters }: { filters: AccountantLedgerFilters }) => useAccountantLedger('', filters),
      { initialProps: { filters: {} as AccountantLedgerFilters } },
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    rerender({ filters: { account: ACCOUNT } });
    await waitFor(() => expect(requests()).toHaveLength(2));
    expect(requests()[1]).toEqual([ENTRIES_URL, { page: 1, page_size: 50, account: ACCOUNT }]);
  });

  it('a 400 "Invalid account." surfaces as the error, with no rows', async () => {
    get.mockResolvedValue({ status: 400, data: { detail: 'Invalid account.' } });
    const { result } = renderHook(() => useAccountantLedger('', { account: 'not-a-uuid' }));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('Invalid account.');
    expect(result.current.items).toEqual([]);
  });
});

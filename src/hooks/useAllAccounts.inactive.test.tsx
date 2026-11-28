// useAllAccounts — the includeInactive option (S98 D16, the Ledger account
// filter). Off by default: every existing caller keeps the active-only request.
// On: the owner / accountant endpoint is asked without the `active` filter, and
// every fail-closed rule still holds.
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { PAGE_SIZE, useAllAccounts, type AccountsLane } from './useAllAccounts';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn() } }));

interface RequestConfig {
  params: { page: number; page_size: number; active?: boolean };
  signal: AbortSignal;
}
const get = api.get as unknown as Mock<(url: string, config: RequestConfig) => Promise<unknown>>;

const ORG_A = '11111111-1111-4111-8111-111111111111';
const ORG_B = '22222222-2222-4222-8222-222222222222';
const OWNER_URL = '/api/accounting/accounts/';

const row = (org: string, n: number, active = true) => ({
  id: `${org}-acct-${n}`,
  org_id: org,
  code: String(1000 + n),
  name: `Invented account ${n}`,
  type: 'asset',
  is_active: active,
  children: [],
});

const ok = (results: unknown[], count = results.length, next: string | null = null) => ({
  status: 200,
  data: { count, next, previous: null, results },
});

const settled = async (result: { current: { loading: boolean } }) =>
  waitFor(() => expect(result.current.loading).toBe(false));

const params = () => get.mock.calls.map(([url, config]) => [url, config.params]);

beforeEach(() => {
  get.mockReset();
});

describe('useAllAccounts — active only by default', () => {
  it.each(['owner', 'accountant'] as AccountsLane[])(
    '%s: no option, an empty option and includeInactive:false all send active=true',
    async (lane) => {
      get.mockResolvedValue(ok([row(ORG_A, 1)]));
      for (const options of [undefined, {}, { includeInactive: false }]) {
        get.mockClear();
        const { result, unmount } = renderHook(() => useAllAccounts(lane, ORG_A, options));
        await settled(result);
        expect(params()).toEqual([[OWNER_URL, { page: 1, page_size: PAGE_SIZE, active: true }]]);
        unmount();
      }
    },
  );
});

describe('useAllAccounts — includeInactive', () => {
  it.each(['owner', 'accountant'] as AccountsLane[])(
    '%s: asks without the active filter and keeps each account\'s is_active',
    async (lane) => {
      get.mockResolvedValue(ok([row(ORG_A, 1), row(ORG_A, 2, false)]));
      const { result } = renderHook(() => useAllAccounts(lane, ORG_A, { includeInactive: true }));
      await settled(result);

      expect(params()).toEqual([[OWNER_URL, { page: 1, page_size: PAGE_SIZE }]]);
      expect(result.current.error).toBeNull();
      expect(result.current.accounts.map((a) => [a.code, a.is_active])).toEqual([
        ['1001', true],
        ['1002', false],
      ]);
    },
  );

  it('pages by number, without the active filter on any page', async () => {
    const NEXT = 'https://api.example.test/api/accounting/accounts/?page=2';
    get.mockImplementation((_url, config) =>
      Promise.resolve(
        config.params.page === 1
          ? ok(Array.from({ length: 200 }, (_, i) => row(ORG_A, i)), 201, NEXT)
          : ok([row(ORG_A, 200, false)], 201, null),
      ),
    );
    const { result } = renderHook(() => useAllAccounts('owner', ORG_A, { includeInactive: true }));
    await settled(result);

    expect(result.current.accounts).toHaveLength(201);
    expect(params()).toEqual([
      [OWNER_URL, { page: 1, page_size: PAGE_SIZE }],
      [OWNER_URL, { page: 2, page_size: PAGE_SIZE }],
    ]);
  });

  it('the staff lane is refused before any request goes out', async () => {
    const { result } = renderHook(() => useAllAccounts('staff', ORG_A, { includeInactive: true }));
    await settled(result);

    expect(get).not.toHaveBeenCalled();
    expect(result.current.accounts).toEqual([]);
    expect(result.current.error).toBe('Inactive accounts cannot be loaded here.');
  });

  it('a list with inactive accounts is never shown under the active-only key, nor the reverse', async () => {
    get.mockImplementation((_url, config) =>
      Promise.resolve(
        config.params.active === true
          ? ok([row(ORG_A, 1)])
          : ok([row(ORG_A, 1), row(ORG_A, 2, false)]),
      ),
    );
    const { result, rerender } = renderHook(
      ({ includeInactive }: { includeInactive: boolean }) =>
        useAllAccounts('owner', ORG_A, { includeInactive }),
      { initialProps: { includeInactive: true } },
    );
    await settled(result);
    expect(result.current.accounts).toHaveLength(2);

    rerender({ includeInactive: false });
    // Already in the render that carries the new option: nothing from the old list.
    expect(result.current.accounts).toEqual([]);
    expect(result.current.loading).toBe(true);
    await settled(result);
    expect(result.current.accounts.map((a) => a.code)).toEqual(['1001']);
  });
});

describe('useAllAccounts — includeInactive keeps every fail-closed rule', () => {
  const load = async () => {
    const { result } = renderHook(() => useAllAccounts('owner', ORG_A, { includeInactive: true }));
    await settled(result);
    return result.current;
  };

  it('a row of another org → error, no accounts', async () => {
    get.mockResolvedValue(ok([row(ORG_A, 1), row(ORG_B, 2, false)]));
    const state = await load();
    expect(state.accounts).toEqual([]);
    expect(state.error).toBe(
      'The server returned accounts for a different organization. Reload the page and try again.',
    );
  });

  it('a row with no org_id → error, no accounts', async () => {
    const { org_id: _dropped, ...bare } = row(ORG_A, 2, false);
    get.mockResolvedValue(ok([row(ORG_A, 1), bare]));
    const state = await load();
    expect(state.accounts).toEqual([]);
    expect(state.error).not.toBeNull();
  });

  it('fewer rows than the server counted → error, no accounts', async () => {
    get.mockResolvedValue(ok([row(ORG_A, 1), row(ORG_A, 2, false)], 3));
    const state = await load();
    expect(state.accounts).toEqual([]);
    expect(state.error).toBe('The account list changed while it was loading. Please try again.');
  });

  it('a non-200 answer → error with the server\'s detail, no accounts', async () => {
    get.mockResolvedValue({ status: 403, data: { detail: 'Not a member of this organization.' } });
    const state = await load();
    expect(state.accounts).toEqual([]);
    expect(state.error).toBe('Not a member of this organization.');
  });

  it('a failure on the second page → error, never the first page alone', async () => {
    get.mockImplementation((_url, config) =>
      Promise.resolve(
        config.params.page === 1
          ? ok(Array.from({ length: 200 }, (_, i) => row(ORG_A, i)), 260, 'more')
          : { status: 500, data: {} },
      ),
    );
    const state = await load();
    expect(state.accounts).toEqual([]);
    expect(state.error).toBe('Failed to load accounts.');
  });
});

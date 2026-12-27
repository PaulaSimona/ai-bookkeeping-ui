// R-8, R-17 (AM-482 B 3): the api interceptor resolves a dropped connection
// (no response at all) to undefined and a cancelled request to null. The
// list hooks treat undefined as a failure, with their words or their
// "could not refresh", and null as silence. Each case once with a first
// read, once with a quiet re-read, and the page-past-the-end path of the
// unassigned lines (F-R8) when its count read finds no connection.
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { usePaginatedList } from './usePaginatedList';
import { useUnassignedLines } from './useUnassignedLines';
import { useAccountantLedger } from '@/views/accountant/hooks/useAccountantLedger';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
const get = api.get as unknown as Mock;

const page = (results: unknown[], count = results.length) => ({ status: 200, data: { count, next: null, previous: null, results } });
const settle = () => act(async () => {
  await new Promise((r) => setTimeout(r, 10));
});

beforeEach(() => get.mockReset());

describe('usePaginatedList', () => {
  it('a dropped connection on the first read is a failure with words, never a silent empty list', async () => {
    get.mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => usePaginatedList<{ id: number }>('/api/x/'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBe('Failed to load list');
    expect(result.current.items).toEqual([]);
  });

  it('a dropped connection on a quiet re-read keeps the items and says the refresh failed', async () => {
    get.mockResolvedValueOnce(page([{ id: 1 }]));
    const { result } = renderHook(() => usePaginatedList<{ id: number }>('/api/x/'));
    await waitFor(() => expect(result.current.items).toEqual([{ id: 1 }]));
    get.mockResolvedValueOnce(undefined);
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.refreshFailed).toBe(true));
    expect(result.current.items).toEqual([{ id: 1 }]);
    expect(result.current.error).toBeNull();
  });

  it('a cancelled read (null) says nothing', async () => {
    get.mockResolvedValueOnce(null);
    const { result } = renderHook(() => usePaginatedList<{ id: number }>('/api/x/'));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await settle();
    expect(result.current.error).toBeNull();
    expect(result.current.refreshFailed).toBe(false);
  });
});

describe('useAccountantLedger', () => {
  it('a dropped connection on the first read is a failure with words', async () => {
    get.mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useAccountantLedger());
    await waitFor(() => expect(result.current.error).toBe('Failed to load the ledger.'));
    expect(result.current.isLoading).toBe(false);
  });

  it('a dropped connection on a quiet re-read keeps the rows and says the refresh failed', async () => {
    get.mockResolvedValueOnce(page([{ id: 'e1' }]));
    const { result } = renderHook(() => useAccountantLedger());
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    get.mockResolvedValueOnce(undefined);
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.refreshFailed).toBe(true));
    expect(result.current.items).toHaveLength(1);
  });

  it('a cancelled read (null) says nothing', async () => {
    get.mockResolvedValueOnce(null);
    const { result } = renderHook(() => useAccountantLedger());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    await settle();
    expect(result.current.error).toBeNull();
    expect(result.current.refreshFailed).toBe(false);
  });
});

describe('useUnassignedLines', () => {
  it('a dropped connection on the read is a failure with words', async () => {
    get.mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useUnassignedLines());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).not.toBeNull();
  });

  it('page 2 past the end, then a dropped connection on the count read: page 1, never "Invalid page." (F-R8)', async () => {
    get.mockResolvedValueOnce(page([{ line_id: 'a' }], 60));
    const { result } = renderHook(() => useUnassignedLines());
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    get.mockResolvedValueOnce({ status: 404, data: { detail: 'Invalid page.' } });
    get.mockResolvedValueOnce(undefined);
    get.mockResolvedValue(page([{ line_id: 'b' }], 1));
    act(() => result.current.setPage(2));
    await waitFor(() => expect(result.current.page).toBe(1));
    await waitFor(() => expect(result.current.items).toEqual([{ line_id: 'b' }]));
    expect(result.current.error).toBeNull();
  });

  it('a cancelled count read (null) moves the list to no other page', async () => {
    get.mockResolvedValueOnce(page([{ line_id: 'a' }], 60));
    const { result } = renderHook(() => useUnassignedLines());
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    get.mockResolvedValueOnce({ status: 404, data: { detail: 'Invalid page.' } });
    get.mockResolvedValueOnce(null);
    act(() => result.current.setPage(2));
    await settle();
    expect(result.current.page).toBe(2);
    expect(get).toHaveBeenCalledTimes(3);
  });
});

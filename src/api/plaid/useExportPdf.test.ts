// useExportPdf (S98 D16): the bank-transactions PDF reads a blob, so its error
// body is a blob too. A 413 names the transaction count and the limit instead
// of the generic message.
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { useExportPdf } from './useBankTransactions';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;

const GENERIC = 'Something went wrong. Please try again.';
const jsonBlob = (body: unknown) =>
  new Blob([typeof body === 'string' ? body : JSON.stringify(body)], { type: 'application/json' });

const exportPdf = () => renderHook(() => useExportPdf()).result.current.exportPdf({});

beforeEach(() => {
  get.mockReset();
});

describe('bank-transactions PDF export', () => {
  it('fetches the PDF as a blob and hands it back', async () => {
    const file = new Blob(['%PDF-invented'], { type: 'application/pdf' });
    get.mockResolvedValue({ status: 200, data: file });
    const result = await exportPdf();

    expect(result).toEqual({ ok: true, data: file });
    expect(get.mock.calls[0][0].startsWith('/api/accounting/transactions/export/pdf/')).toBe(true);
    expect(get.mock.calls[0][1]).toEqual({ responseType: 'blob' });
  });

  it.each([
    [
      '413 export_too_large',
      413,
      { detail: 'export_too_large', lines: 7412, limit: 5000, format: 'pdf' },
      'This export has 7,412 transactions; a PDF holds at most 5,000. Narrow the date range.',
    ],
    ['429 export_busy', 429, { detail: 'export_busy' }, 'Another large export is running. Try again in a minute.'],
    [
      'any other 429',
      429,
      { detail: 'Request was throttled. Expected available in 12 seconds.' },
      'Too many exports — please wait a minute.',
    ],
    ['403', 403, { detail: 'Forbidden.' }, 'Only the account owner can manage bank transactions.'],
    ["400 with the server's detail", 400, { detail: 'date_from must be a date.' }, 'date_from must be a date.'],
    ['an unparseable 413', 413, '<html>Request Entity Too Large</html>', GENERIC],
    ['an unparseable body', 500, 'Server Error', GENERIC],
  ] as const)('%s → the exact message', async (_what, status, body, message) => {
    get.mockResolvedValue({ status, data: jsonBlob(body) });
    expect(await exportPdf()).toEqual({ ok: false, status, error: message });
  });

  it('a cancelled request (the client resolves null) is the generic message', async () => {
    get.mockResolvedValue(null);
    expect(await exportPdf()).toEqual({ ok: false, status: undefined, error: GENERIC });
  });
});

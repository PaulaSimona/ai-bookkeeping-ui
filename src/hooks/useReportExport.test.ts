// useReportExport (S98 D16): the general ledger export — its exact URL, the
// blob download with the server's filename, and the sentence for every failed
// download.
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { KIND_PATH, downloadReportExport, filenameFromDisposition } from './useReportExport';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn() } }));

type Config = { responseType?: string; params?: unknown };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;

const GL_URL = '/api/accounting/reports/general-ledger/export/';
const BLOB_HREF = 'blob:http://localhost/3f1c0d7e-invented';

// What the browser was handed: one entry per <a>.click().
let clicked: { href: string; download: string; rel: string }[] = [];
const createObjectURL = vi.fn((_: Blob) => BLOB_HREF);
const revokeObjectURL = vi.fn();

const jsonBlob = (body: unknown) =>
  new Blob([typeof body === 'string' ? body : JSON.stringify(body)], { type: 'application/json' });

const fileResponse = (filename: string, type: string) => ({
  status: 200,
  data: new Blob(['%invented file bytes%'], { type }),
  headers: { 'content-disposition': `attachment; filename="${filename}"`, 'content-type': type },
});

beforeEach(() => {
  get.mockReset();
  clicked = [];
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  Object.assign(URL, { createObjectURL, revokeObjectURL });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(
    this: HTMLAnchorElement,
  ) {
    clicked.push({ href: this.getAttribute('href') ?? '', download: this.download, rel: this.rel });
  });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the export kind table', () => {
  it('maps general_ledger to the general-ledger route, beside the existing kinds', () => {
    expect(KIND_PATH).toEqual({
      pnl: 'pnl',
      balance_sheet: 'balance-sheet',
      taxes: 'taxes',
      general_ledger: 'general-ledger',
    });
  });
});

describe('general ledger export — the request', () => {
  it.each(['pdf', 'xlsx'] as const)('year to date, %s: the exact URL', async (fmt) => {
    get.mockResolvedValue(fileResponse(`general_ledger.${fmt}`, 'application/octet-stream'));
    await downloadReportExport('general_ledger', fmt, { period: 'ytd' });

    expect(get).toHaveBeenCalledTimes(1);
    expect(get.mock.calls[0][0]).toBe(`${GL_URL}?format=${fmt}&period=ytd`);
    // The file is fetched as a blob, and nothing rides along as params.
    expect(get.mock.calls[0][1]).toEqual({ responseType: 'blob' });
  });

  it.each(['pdf', 'xlsx'] as const)('custom range, %s: the exact URL', async (fmt) => {
    get.mockResolvedValue(fileResponse(`general_ledger.${fmt}`, 'application/octet-stream'));
    await downloadReportExport('general_ledger', fmt, {
      period: 'custom',
      date_from: '2026-03-01',
      date_to: '2026-03-31',
    });

    expect(get.mock.calls[0][0]).toBe(
      `${GL_URL}?format=${fmt}&period=custom&date_from=2026-03-01&date_to=2026-03-31`,
    );
    expect(get.mock.calls[0][1]).toEqual({ responseType: 'blob' });
  });

  it('carries only format and the period: never tab, status, account, unattributed or page', async () => {
    get.mockResolvedValue(fileResponse('general_ledger.pdf', 'application/pdf'));
    await downloadReportExport('general_ledger', 'pdf', { period: 'ytd' });
    await downloadReportExport('general_ledger', 'xlsx', {
      period: 'custom',
      date_from: '2026-01-01',
      date_to: '2026-06-30',
    });

    const allowed = new Set(['format', 'period', 'date_from', 'date_to']);
    for (const [url] of get.mock.calls) {
      const keys = [...new URL(url, 'http://localhost').searchParams.keys()];
      expect(keys.filter((k) => !allowed.has(k))).toEqual([]);
      const query = url.slice(url.indexOf('?') + 1);
      for (const banned of ['tab', 'status', 'account', 'unattributed', 'page']) {
        expect(query).not.toContain(banned);
      }
    }
  });
});

describe('general ledger export — the download', () => {
  it("saves the blob under the server's Content-Disposition filename", async () => {
    get.mockResolvedValue(
      fileResponse('general_ledger_2026-01-01_2026-11-28.xlsx', 'application/vnd.ms-excel'),
    );
    const result = await downloadReportExport('general_ledger', 'xlsx', { period: 'ytd' });

    expect(result).toEqual({ ok: true });
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(createObjectURL.mock.calls[0][0]).toBeInstanceOf(Blob);
    expect(clicked).toEqual([
      { href: BLOB_HREF, download: 'general_ledger_2026-01-01_2026-11-28.xlsx', rel: 'noopener' },
    ]);
  });

  it('the link is an object URL: never the API URL, never a token', async () => {
    get.mockResolvedValue(fileResponse('general_ledger.pdf', 'application/pdf'));
    await downloadReportExport('general_ledger', 'pdf', { period: 'ytd' });

    const [{ href }] = clicked;
    expect(href.startsWith('blob:')).toBe(true);
    expect(href).not.toContain('/api/');
    expect(href).not.toContain('general-ledger');
    expect(href).not.toMatch(/token|bearer|jwt|access/i);
    // The link is gone from the page once it has been clicked.
    expect(document.querySelector('a')).toBeNull();
  });

  it('falls back to general_ledger.<format> when the header carries no filename', async () => {
    get.mockResolvedValue({ status: 200, data: new Blob(['x']), headers: {} });
    await downloadReportExport('general_ledger', 'pdf', { period: 'ytd' });
    expect(clicked[0].download).toBe('general_ledger.pdf');
    expect(filenameFromDisposition(undefined, 'general_ledger.xlsx')).toBe('general_ledger.xlsx');
  });

  it('revokes the object URL afterwards', async () => {
    vi.useFakeTimers();
    get.mockResolvedValue(fileResponse('general_ledger.pdf', 'application/pdf'));
    await downloadReportExport('general_ledger', 'pdf', { period: 'ytd' });
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(revokeObjectURL).toHaveBeenCalledWith(BLOB_HREF);
  });
});

describe('general ledger export — every failure is a sentence', () => {
  const GENERIC = 'The export could not be generated. Please try again.';
  const fail = async (status: number, data: unknown, fmt: 'pdf' | 'xlsx' = 'pdf') => {
    get.mockResolvedValue({ status, data, headers: {} });
    return downloadReportExport('general_ledger', fmt, { period: 'ytd' });
  };

  it.each([
    [
      '413 for a PDF',
      413,
      { detail: 'export_too_large', lines: 18250, limit: 5000, format: 'pdf' },
      'pdf',
      'This export has 18,250 lines; a PDF holds at most 5,000. Choose a shorter period or export to Excel.',
    ],
    [
      '413 for Excel',
      413,
      { detail: 'export_too_large', lines: 1200000, limit: 200000, format: 'xlsx' },
      'xlsx',
      'This export has 1,200,000 lines; an Excel file holds at most 200,000. Choose a shorter period.',
    ],
    ['429 export_busy', 429, { detail: 'export_busy' }, 'pdf', 'Another large export is running. Try again in a minute.'],
    [
      'any other 429',
      429,
      { detail: 'Request was throttled. Expected available in 30 seconds.' },
      'pdf',
      'Too many exports — please wait a minute.',
    ],
    [
      "400 with the server's detail",
      400,
      { detail: 'A custom range may cover at most 366 days.' },
      'xlsx',
      'A custom range may cover at most 366 days.',
    ],
    ['403', 403, { detail: 'You do not have permission to perform this action.' }, 'pdf', 'You do not have access to this report.'],
    ['an unparseable body', 500, '<html>Server Error</html>', 'pdf', GENERIC],
    ['an unparseable 413', 413, 'Request Entity Too Large', 'pdf', GENERIC],
  ] as const)('%s', async (_what, status, body, fmt, message) => {
    const result = await fail(status, jsonBlob(body), fmt);
    expect(result).toEqual({ ok: false, status, message });
    // Nothing was downloaded.
    expect(clicked).toEqual([]);
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('a cancelled request (the client resolves null) is the generic message', async () => {
    get.mockResolvedValue(null);
    expect(await downloadReportExport('general_ledger', 'pdf', { period: 'ytd' })).toEqual({
      ok: false,
      status: 0,
      message: GENERIC,
    });
  });
});

// Amounts (S98 D16): an export file is the server's. The new export and filter
// code never reads or computes an amount — it asks for the file and saves the
// bytes it was given. Read from the sources themselves (comments removed).
import { describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { downloadReportExport } from '@/hooks/useReportExport';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn() } }));
const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;

const sources = import.meta.glob('/src/**/*.{ts,tsx}', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

// Every file the fence added or changed for the exports and the filter.
const FILES = [
  '/src/utils/exportErrors.ts',
  '/src/utils/ledgerFilters.ts',
  '/src/components/ledger/GeneralLedgerExport.tsx',
  '/src/components/ledger/LedgerAccountFilter.tsx',
  '/src/hooks/useReportExport.ts',
  '/src/views/accounting/reports/ExportBar.tsx',
];

// Comments removed, and the report NAMES of the export path table (a report is
// called "balance sheet" or "trial balance"; that is a name in a URL, not a
// money field).
const REPORT_NAMES = /\b(balance_sheet|trial_balance)\b|'(balance-sheet|trial-balance)'/g;
const code = (source: string): string =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .replace(REPORT_NAMES, '');

// Anything that would read a money field or do arithmetic on one.
const MONEY_FIELDS = /\b(debit|credit|debits|credits|amount|balance|total|subtotal|tax_amount)\b/i;
const ARITHMETIC = /parseFloat|parseInt|toFixed|Math\.|\.reduce\(|Number\(|fmtMoney|formatMoney|Decimal/;

describe('the export code does no money arithmetic', () => {
  it('reads the sources', () => {
    for (const file of FILES) expect(Object.keys(sources)).toContain(file);
  });

  it.each(FILES)('%s names no money field and does no arithmetic', (file) => {
    const text = code(sources[file]);
    expect(text.length).toBeGreaterThan(100);
    expect(MONEY_FIELDS.exec(text)?.[0]).toBeUndefined();
    expect(ARITHMETIC.exec(text)?.[0]).toBeUndefined();
  });

  it('the only numbers the error helper formats are the row counts of a 413', () => {
    const text = code(sources['/src/utils/exportErrors.ts']);
    const formatted = [...text.matchAll(/COUNT\.format\(([^)]+)\)/g)].map((m) => m[1]);
    expect(new Set(formatted)).toEqual(new Set(['body.lines', 'body.limit']));
  });

  it("the saved file is the server's bytes, unchanged", async () => {
    const bytes = 'Account,Debit,Credit\n1000,113.00,0.00\n2100,0.00,113.00\n';
    let saved: Blob | undefined;
    Object.assign(URL, {
      createObjectURL: (blob: Blob) => {
        saved = blob;
        return 'blob:http://localhost/invented';
      },
      revokeObjectURL: () => undefined,
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    get.mockResolvedValue({
      status: 200,
      data: new Blob([bytes], { type: 'text/csv' }),
      headers: { 'content-disposition': 'attachment; filename="general_ledger.xlsx"' },
    });

    expect(await downloadReportExport('general_ledger', 'xlsx', { period: 'ytd' })).toEqual({ ok: true });

    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(saved as Blob);
    });
    expect(text).toBe(bytes);
  });
});

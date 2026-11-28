// useReportExport (S68 E4, O-S68-31) — download a report export (PDF / XLSX)
// through the shared api client. The backend export endpoints return the file
// BYTES with an attachment Content-Disposition (E2); auth is the Bearer header
// + X-Org-Id the interceptor injects, so the file is fetched as a blob and
// handed to the browser via a temporary object URL — NEVER an <a href> to the
// API and never a token in a URL. Same blob mechanics as useInvoicePdf (S41),
// which stays untouched (invoice-specific, opens a tab instead of saving).
import { useCallback, useState } from 'react';
import api from '@/utils/api';
import { periodToQuery, type ReportPeriod } from '@/hooks/useReports';
import { exportErrorMessage } from '@/utils/exportErrors';

// 'general_ledger' (S98 D16): every account's ledger for one period, in one
// file. Its request carries ONLY the format and the period — the backend reads
// no other parameter, so no page filter (tab, status, account, unattributed)
// is ever sent with it.
export type ExportKind = 'pnl' | 'balance_sheet' | 'taxes' | 'account' | 'general_ledger';
export type ExportFormat = 'pdf' | 'xlsx';

export type ExportResult =
  | { ok: true }
  | { ok: false; status: number; message: string };

// URL segment per kind (the backend's <kind> route uses hyphenated names).
// Exported so a non-owner builder (useStaffReports.staffExportUrl) maps kinds
// identically instead of re-implementing the table.
export const KIND_PATH: Record<Exclude<ExportKind, 'account'>, string> = {
  pnl: 'pnl',
  balance_sheet: 'balance-sheet',
  taxes: 'taxes',
  general_ledger: 'general-ledger',
};

export type ExportUrlBuilder = (kind: ExportKind, code?: string) => string;

// Default (owner-lane) export endpoint. A caller may pass its own builder
// (S69 E5-UI, O-S69-15) — e.g. the staff lane's staff/orgs/<id>/reports/… —
// but the query string, blob handling and filename logic below are shared.
const exportUrl: ExportUrlBuilder = (kind, code) =>
  kind === 'account'
    ? `/api/accounting/reports/account/${encodeURIComponent(code ?? '')}/export/`
    : `/api/accounting/reports/${KIND_PATH[kind]}/export/`;

const exportQuery = (kind: ExportKind, fmt: ExportFormat, period: ReportPeriod): string =>
  // Taxes follow the filing period — no period param.
  kind === 'taxes' ? `format=${fmt}` : `format=${fmt}&${periodToQuery(period)}`;

/** filename="…" from a Content-Disposition header, else the fallback. */
export const filenameFromDisposition = (header: string | undefined | null, fallback: string): string => {
  if (!header) return fallback;
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header);
  return m?.[1] ? decodeURIComponent(m[1]) : fallback;
};

const GENERIC_ERROR = 'The export could not be generated. Please try again.';

// The sentence for a failed download (S98 D16): the shared helper reads the
// blob's JSON body, so a 413 names the line count and the limit, a busy
// export slot reads apart from the per-user throttle, and a 400 shows the
// server's own sentence.
const errorMessage = (status: number, data: unknown, fmt: ExportFormat): Promise<string> =>
  exportErrorMessage(status, data, {
    rows: 'lines',
    format: fmt,
    pdfAdvice: 'Choose a shorter period or export to Excel.',
    forbidden: 'You do not have access to this report.',
    notFound: 'Account not found.',
    generic: GENERIC_ERROR,
  });

export async function downloadReportExport(
  kind: ExportKind, fmt: ExportFormat, period: ReportPeriod, code?: string,
  urlFor: ExportUrlBuilder = exportUrl,
): Promise<ExportResult> {
  const url = `${urlFor(kind, code)}?${exportQuery(kind, fmt, period)}`;
  const res = await api.get(url, { responseType: 'blob' } as any);
  if (res == null) {
    return { ok: false, status: 0, message: GENERIC_ERROR };
  }
  if (res.status !== 200) {
    return { ok: false, status: res.status, message: await errorMessage(res.status, res.data, fmt) };
  }
  const fallback = `${kind === 'account' && code ? `account_${code}` : kind}.${fmt}`;
  const headerStr = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
  const filename = filenameFromDisposition(headerStr(res.headers?.['content-disposition']), fallback);
  const blob = new Blob([res.data], {
    type: headerStr(res.headers?.['content-type']) || 'application/octet-stream',
  });
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Revoke once the click has been handed to the browser's download manager.
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
  return { ok: true };
}

export const useReportExport = () => {
  const [busy, setBusy] = useState<ExportFormat | null>(null);

  const exportReport = useCallback(async (
    kind: ExportKind, fmt: ExportFormat, period: ReportPeriod, code?: string,
    urlFor?: ExportUrlBuilder,
  ): Promise<ExportResult> => {
    setBusy(fmt);
    try {
      return await downloadReportExport(kind, fmt, period, code, urlFor);
    } finally {
      setBusy(null);
    }
  }, []);

  return { exportReport, busy };
};

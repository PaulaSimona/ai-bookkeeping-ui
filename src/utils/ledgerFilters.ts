// Ledger page helpers (S98 ledger exports, D16), shared by the owner and the
// accountant Ledger. Pure: no request is made here and no amount is read.
import { type ReportPeriod } from '@/hooks/useReports';

// What GET /api/accounting/entries/?account=<id> answers (400) for an id that
// is malformed, unknown or another organization's — one sentence for all
// three, so nothing about a foreign id can be told apart.
export const INVALID_ACCOUNT_DETAIL = 'Invalid account.';

export const GENERAL_LEDGER_DATES_HINT = 'Set both dates, or clear both for year to date.';
export const GENERAL_LEDGER_CAPTION =
  "Exports every account for these dates. Tabs and filters don't apply.";

// One option of the account filter: "code · name", an inactive account marked.
export const accountOptionLabel = (
  a: { code: string; name: string; is_active: boolean },
): string => `${a.code} · ${a.name}${a.is_active ? '' : ' (inactive)'}`;

// The general ledger export's period from the page's two date inputs (R4):
// both set → that custom range; both empty → year to date; exactly one set →
// null, and the export is not offered until the dates are completed or cleared.
export const generalLedgerPeriod = (
  dateFrom: string | null | undefined,
  dateTo: string | null | undefined,
): ReportPeriod | null => {
  if (dateFrom && dateTo) return { period: 'custom', date_from: dateFrom, date_to: dateTo };
  if (!dateFrom && !dateTo) return { period: 'ytd' };
  return null;
};

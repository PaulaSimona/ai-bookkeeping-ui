// GeneralLedgerExport (S98 ledger exports, D16) — Export PDF / Export Excel
// for the general ledger, beside a Ledger page's date inputs. Presentational
// and shared by the owner and the accountant Ledger: it takes the page's two
// dates and nothing else, because the export covers every account for those
// dates whatever tab or filter the page shows. The file is the server's — no
// amount is read or computed here.
import { type FC } from 'react';
import { ExportBar } from '@/views/accounting/reports/ExportBar';
import {
  GENERAL_LEDGER_CAPTION,
  GENERAL_LEDGER_DATES_HINT,
  generalLedgerPeriod,
} from '@/utils/ledgerFilters';

export const GeneralLedgerExport: FC<{
  dateFrom: string | null; dateTo: string | null; className?: string;
}> = ({ dateFrom, dateTo, className = '' }) => {
  const period = generalLedgerPeriod(dateFrom, dateTo);
  return (
    <div className={`no-print flex flex-col items-end gap-1 ${className}`}>
      <ExportBar
        kind="general_ledger"
        // Exactly one date set: the bar is disabled, so this period is never sent.
        period={period ?? { period: 'ytd' }}
        hidePrint
        disabledHint={period === null ? GENERAL_LEDGER_DATES_HINT : undefined}
      />
      <p className="text-[12px] text-gray-500">{GENERAL_LEDGER_CAPTION}</p>
    </div>
  );
};

// LedgerAccountFilter (S98 ledger exports, D16 — R8, R9) — the account select
// of a Ledger page. Presentational and shared by the owner and the accountant
// Ledger; each page loads the accounts through its own lane and owns the
// chosen id. Options read "code · name", an inactive account says so, and the
// first option clears the filter.
import { type FC, useMemo } from 'react';
import type { PickerAccount } from '@/types/account';
import { accountOptionLabel } from '@/utils/ledgerFilters';

const selectCls =
  'max-w-[18rem] rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] focus:border-transparent transition disabled:opacity-60';

export const LedgerAccountFilter: FC<{
  accounts: PickerAccount[];
  loading: boolean;
  // The account list could not be loaded: the filter is not offered.
  error: string | null;
  onRetry: () => void;
  value: string | null;
  onChange: (accountId: string | null) => void;
  // Shown inline under the select — the server's "Invalid account.".
  notice: string | null;
}> = ({ accounts, loading, error, onRetry, value, onChange, notice }) => {
  const sorted = useMemo(
    () => [...accounts].sort((a, b) => a.code.localeCompare(b.code)),
    [accounts],
  );
  return (
    <div className="flex flex-col gap-1">
      <select
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
        disabled={loading || error !== null}
        className={selectCls}
        aria-label="Filter by account"
      >
        <option value="">{loading ? 'Loading accounts…' : 'All accounts'}</option>
        {sorted.map((a) => (
          <option key={a.id} value={a.id}>{accountOptionLabel(a)}</option>
        ))}
      </select>
      {notice && <span role="alert" className="text-xs text-red-600">{notice}</span>}
      {error && (
        <span className="text-xs text-red-600">
          {error}{' '}
          <button type="button" onClick={onRetry} className="font-medium underline">
            Retry
          </button>
        </span>
      )}
    </div>
  );
};

// What a ledger line may do with its project and job cost category (J1c-2,
// J1c-3a AM-431 rulings 2 and F9). One rule for both ledgers — the client's
// (views/accounting/ledger) and the accountant's (views/accountant/Ledger,
// through the shared EntryDrawer) — so neither can offer what the other does
// not. Customer hooks only (R-J1C-1).
//
//   showProjects — Projects is on for the business (R-J1C-4: off → nothing).
//   canChange    — the owner or the accountant, a live posted entry, not a
//                  reversing line (it carries its original's values, R9), and
//                  a revenue, expense or 1200–1299 line (F8). Nothing is
//                  offered while the line's account is not known.
//   categoriesFor — the six cost categories only where the account can carry one.
// Hidden for comfort only: the server decides every change (R-J1C-2).
import { useOptionalOrgContext } from '@/context/OrgContext';
import { useProjectSettings } from '@/hooks/useProjectSettings';
import { isLiveEntry, type EntryLinkSource } from '@/utils/entryStatus';
import { mayCarryCostCategory, mayChangeLineProject, type LineAccount } from './lineRules';
import { canWriteProjects } from './shared';

export interface RuleLine {
  account_id: string;
  reverses_line_id?: string | null;
}

export type AccountOf = (accountId: string) => LineAccount | undefined;

export interface LineProjectRules {
  showProjects: boolean;
  canChange: (line: RuleLine) => boolean;
  categoriesFor: (line: RuleLine) => boolean;
}

export const useLineProjectRules = (
  entry: EntryLinkSource & { status: string },
  accountOf: AccountOf | undefined,
): LineProjectRules => {
  const { projectsOn } = useProjectSettings();
  const role = useOptionalOrgContext()?.activeRole ?? null;
  const mayChange =
    projectsOn && accountOf != null && canWriteProjects(role) && entry.status === 'posted' && isLiveEntry(entry);
  return {
    showProjects: projectsOn,
    canChange: (line) =>
      mayChange && !line.reverses_line_id && mayChangeLineProject(accountOf?.(line.account_id)),
    categoriesFor: (line) => mayCarryCostCategory(accountOf?.(line.account_id)),
  };
};

// The org's account list as the rule reads it: id → type and code.
export const accountsIndex = (
  accounts: ReadonlyArray<{ id: string; type: string; code: string }>,
): Map<string, LineAccount> => new Map(accounts.map((a) => [a.id, { type: a.type, code: a.code }]));

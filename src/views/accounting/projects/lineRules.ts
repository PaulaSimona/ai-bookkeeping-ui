// Which ledger lines may be given a project, and which may carry a job cost
// category (J1c-3a, AM-431 ruling 2, F8). The server's rule is
// project_rules.may_carry_job_cost_category / line_may_carry_category: a cost
// category only on an expense line or a 1200–1299 asset line (never a bank or
// card account, which only the server knows); "Not a job cost" also on a
// revenue line. The screens offer "Change" on revenue, expense and 1200–1299
// lines only, and the six categories only where the account can carry one.
// Hidden for comfort only: the server still decides every change (R-J1C-2).
// Client lane only.

export interface LineAccount {
  type: string;
  code: string;
}

// Exactly four digits, 1200 to 1299 (project_rules._CATEGORIZABLE_ASSET_CODE).
const WORK_IN_PROGRESS_CODE = /^12[0-9]{2}$/;

export const mayCarryCostCategory = (account: LineAccount | null | undefined): boolean => {
  if (!account) return false;
  if (account.type === 'expense') return true;
  return account.type === 'asset' && WORK_IN_PROGRESS_CODE.test(account.code);
};

export const mayChangeLineProject = (account: LineAccount | null | undefined): boolean => {
  if (!account) return false;
  return account.type === 'revenue' || mayCarryCostCategory(account);
};

// Said where the six categories are not offered because of an income line.
export const NO_CATEGORY_NOTE = "Income lines can't have a job cost category.";

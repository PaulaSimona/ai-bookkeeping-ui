// CON-3U — the words of the estimate screens, in one place (numbered in the
// build report). The server's own words (refusals, notes, questions) are
// never copied here: the screens show what the server sends.
import type { Result } from '@/hooks/useEstimates';

// ── The list (commit 1) ──────────────────────────────────────────────────────
export const T_TITLE = 'Estimates';
export const T_SUBTITLE = 'All estimates: pending, won and lost.';
export const T_NEW = 'New estimate';
export const T_PENDING = 'Pending';
export const T_WON = 'Won';
export const T_LOST = 'Lost';
export const T_YOU_WIN = 'You win';
export const youWin = (won: number, decided: number) => `${won} of ${decided}`;
export const T_NO_RATE = 'Mark your estimates Won or Lost to see this';
export const T_FILTER = 'Show';
export const T_ALL = 'All';
export const RESULT_WORDS: Record<Result, string> = {
  pending: 'Pending',
  won: 'Won',
  lost: 'Lost',
  did_not_bid: 'We did not bid',
};
export const T_COL_ESTIMATE = 'Estimate';
export const T_COL_CLIENT = 'Client';
export const T_COL_VERSION = 'Version';
export const T_COL_BEFORE_TAX = 'Before GST';
export const T_COL_RESULT = 'Result';
export const T_NO_FILE = 'No file yet';
export const T_DOWNLOAD_TEMPLATE = 'Download the template';
export const T_DOWNLOADING = 'Downloading…';
export const T_LIST_FAILED = 'Could not load the estimates.';
export const T_SUMMARY_FAILED = 'Could not load the counts.';
export const T_TRY_AGAIN = 'Try again';
export const T_NONE_HERE = 'No estimates here.';
export const T_EMPTY_1 = 'Make an estimate: it gets its own number and its Excel file.';
export const T_EMPTY_2 = 'Fill in the Excel file on your computer.';
export const T_EMPTY_3 = 'Upload it here: we read it and keep every version.';
export const T_SETUP_LINK = 'Your people, crews and equipment';
export const T_RESULT_FAILED = 'Could not change the result.';
export const T_RESULT_LOST = 'The result may not be saved.';
export const T_RESULT_NOT_SAVED = 'The result was not changed.';
export const T_FILE_FAILED = 'Could not download the file.';
export const versionWord = (no: number) => `V${no}`;

// ── A new estimate (commit 1) ────────────────────────────────────────────────
export const T_BOX_TITLE = 'New estimate';
export const T_JOB = 'Job name';
export const T_CLIENT = 'Client';
export const T_CLIENT_NONE = 'No client yet';
export const T_CLIENT_TYPED = 'Another client: type the name';
export const T_CLIENT_NAME = "Client's name";
export const T_CONTACT = 'Contact';
export const T_SITE = 'Site address';
export const T_ESTIMATOR = 'Estimator';
export const T_ESTIMATOR_NONE = 'No estimator';
export const T_ESTIMATOR_HINT = 'People with the office role Estimator.';
export const T_CREATE = 'Create and download the template';
export const T_CANCEL = 'Cancel';
export const T_JOB_NEEDED = 'Give the job a name.';
export const T_CREATE_FAILED = 'Could not make the estimate.';
export const T_LISTS_FAILED = 'Could not load the clients or the estimators.';
export const made = (number: string) => `${number} is made. Its Excel file is downloading.`;
export const madeNoFile = (number: string) => `${number} is made, but its Excel file could not be downloaded.`;
export const T_LOST_ASK = 'We could not hear back from the server. Is one of these the estimate you just made?';
export const T_YES_THIS = 'Yes, this one';
export const T_NO_MAKE = 'No, make it now';
export const T_NOT_SAVED = 'The estimate is not saved. Press the button again to make it.';
export const T_CHECK_FAILED = 'Could not check what was saved.';
export const T_CHECK_AGAIN = 'Check again';

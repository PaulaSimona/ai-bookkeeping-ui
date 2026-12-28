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

// ── One estimate (commit 2) ──────────────────────────────────────────────────
export const T_BACK = 'Back to all estimates';
export const T_CHANGE = 'Change the details';
export const T_DETAILS_TITLE = 'The details of the estimate';
export const T_DETAILS_NOTE = 'A client page that was already made keeps its words. The next version takes the new ones.';
export const T_SAVE_DETAILS = 'Save the details';
export const T_DETAILS_FAILED = 'Could not save the details.';
export const T_DETAILS_LOST = 'The details may not be saved.';
export const T_DETAILS_SAVED = 'The details are saved.';
export const T_NOTHING_CHANGED = 'Nothing is changed yet.';
export const T_ESTIMATE_FAILED = 'Could not load this estimate.';
export const T_VERSION_FAILED = 'Could not load this version.';
export const T_LABEL_CLIENT = 'Client';
export const T_LABEL_SITE = 'Site address';
export const T_LABEL_CONTACT = 'Contact';
export const T_LABEL_ESTIMATOR = 'Estimator';
export const priceWasValid = (day: string) => `The price was valid until ${day}`;
export const T_VERSIONS = 'Versions';
export const versionName = (no: number, status: 'current' | 'replaced' | 'accepted') =>
  `V${no}, ${status === 'current' ? 'in force' : status === 'accepted' ? 'accepted' : 'replaced'}`;
export const T_FROM_EXCEL = 'from Excel';
export const T_TYPED = 'typed';
export const lookingAt = (no: number, inForce: number | null) =>
  inForce === null ? `You are looking at V${no}.` : `You are looking at V${no}. V${inForce} is in force.`;
export const T_NO_VERSION = 'No version yet. Fill in the Excel file of this estimate and upload it.';
export const T_ITEMS = 'Items';
export const T_COL_ITEM = 'Item';
export const T_COL_CREW = 'Crew';
export const T_COL_EQUIPMENT = 'Equipment';
export const T_COL_MATERIALS = 'Materials, PST included';
export const T_COL_SUB = 'Subcontractor';
export const T_COL_MARKUP = 'Markup';
export const T_COL_INDIRECT = 'Indirect costs';
export const T_COL_UNIT_PRICE = 'Unit price';
export const T_COL_ITEM_TOTAL = 'Item total';
export const T_NONE = 'none';
export const hoursLine = (label: string, regular: string, overtime: string, double: string) =>
  [`${label}, ${regular} h`, overtime && overtime !== '0' ? `${overtime} h overtime` : '', double && double !== '0' ? `${double} h double time` : '']
    .filter(Boolean)
    .join(', ');
export const T_INDIRECT_TITLE = 'Indirect costs';
export const T_SPREAD = 'Spread over the items';
export const T_CONTRACT = 'Contract';
export const T_COST_OF_ITEMS = 'Cost of the items';
export const T_PLANNED_PROFIT = 'Planned profit';
export const T_TOTAL_BEFORE_TAX = 'Total contract amount, before tax';
export const totalWithTax = (label: string) => `Total contract with ${label || 'tax'}`;
export const T_CLIENT_SEES = 'The client sees only quantities, unit prices and totals. Hours, costs, markup and indirect costs stay with you.';
export const T_DOWNLOAD_REVISE = 'Download to revise';
export const T_TO_CHANGE = 'To change a number, download the file, change it in Excel and upload it.';

// ── The file comes back (commit 3) ───────────────────────────────────────────
export const T_UPLOAD = 'Upload';
export const T_UPLOAD_FILE = 'Upload a file';
export const T_UPLOAD_NEW = 'Upload a new version';
export const T_DROP = 'or drop the Excel file here';
export const T_READING = 'Reading your file…';
export const T_UPLOAD_FAILED = 'The file could not be uploaded.';
export const T_UPLOAD_LOST = 'We could not hear back from the server. Upload the file again: if it was saved, we will say so.';
export const T_IT_IS_SAVED = 'It is saved.';
export const T_TEMPLATE_AGAIN = 'Download the template again';
export const T_PROBLEMS_CELL = 'Cell';
export const T_PROBLEMS_SHEET = 'Sheet';
export const T_PROBLEMS_WHAT = 'What is wrong';
export const showAll = (n: number) => `Show all ${n}`;
export const problemsListed = (listed: number, count: number) => `The file has ${count} problems; the first ${listed} are listed.`;
export const openVersion = (no: number) => `Open V${no}`;
export const savedAs = (no: number, amount: string, taxLabel: string) => `Saved as V${no}. Total contract ${amount} before ${taxLabel || 'tax'}.`;
export const T_RATES_TITLE = 'Rates that are not today\'s';
export const T_RATES_HOW = 'To use today\'s rates, press "Download to revise", save the file and upload it.';
export const T_DIFFERENCE_TITLE = 'Your file and the platform';
export const itemDiffers = (item: number, description: string, file: string, platform: string) =>
  `Item ${item}, ${description}: your file ${file}, the platform ${platform}.`;
export const T_NOTES_TITLE = 'Notes';
export const T_WARNINGS_TITLE = 'Warnings';
export const weNeed = (n: number) => (n === 1 ? 'We need 1 answer.' : `We need ${n} answers.`);
export const T_REMEMBER = 'Remember this for next time';
export const T_SEARCH = 'Search';
export const T_NO_MATCH = 'Nothing matches.';
export const T_SAVE_ESTIMATE = 'Save the estimate';
export const saveAsV = (no: number) => `Save as V${no}`;
export const answersLeft = (n: number) => (n === 1 ? 'Answer 1 more question to save.' : `Answer ${n} more questions to save.`);
export const T_LEAVE = 'Leave it';
export const T_LEAVE_NOTE = 'Your file waits. Open this page again to answer later.';
export const T_ANSWERS_LOST = 'Your answers may not be saved. Press the button again: the same answers make the same version.';
export const answeredAs = (no: number) => `These answers are saved as V${no}.`;
export const T_NOT_WAITING = 'This file is no longer waiting for answers. Upload the file again.';
export const T_UPLOAD_READ_FAILED = 'Could not load this upload.';
export const T_YOUR_FILE = 'Your file';

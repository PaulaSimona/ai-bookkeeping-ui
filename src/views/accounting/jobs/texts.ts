// CON-4U — the words of the job screens, in one place (numbered in the build
// report). The server's own words (refusals, notes, the e-mail's answer) are
// never copied here: the screens show what the server sends.
import { money } from '@/views/accounting/construction/parts';
import { plain } from '@/views/accounting/estimates/format';
import type { AcceptanceKind, ContractRole } from '@/hooks/useJobs';
import { endDot } from '@/utils/endDot';

// ── The acceptance (commit 1) ────────────────────────────────────────────────
export const acceptTitle = (no: number) => `The client accepted V${no}`;
export const T_PART_GIVEN = 'What the client gave';
export const T_PART_AMOUNT = 'The amount';
export const T_PART_JOB = 'The job';
export const KIND_WORDS: Record<AcceptanceKind, string> = { signed_estimate: 'Signed estimate', po: 'Purchase order' };
export const KINDS: AcceptanceKind[] = ['signed_estimate', 'po'];
export const T_KIND_NEEDED = 'Choose what the client gave.';
export const T_PO_NUMBER = 'PO number';
export const T_ACCEPT_DAY = 'Day of the acceptance';
// AM-520 A F-13 (review §9 #10, #15): plain words for the paper and taking it off.
export const T_PAPER = 'Signed copy or PO';
export const T_PAPER_HINT = 'PDF, JPEG, PNG or HEIC, up to 15 MB. You can add it later.';
export const T_CHOOSE_FILE = 'Choose a file';
export const T_DROP_PAPER = 'or drop it here';
export const T_UPLOADING = 'Uploading…';
export const T_TAKE_OFF = 'Remove';
export const T_PAPER_FAILED = 'The file could not be uploaded.';
export const T_PAPER_LOST = 'We could not hear back from the server. Choose the file again.';
export const T_PAPER_WAIT = 'The paper is still uploading.';
export const T_AMOUNT = 'The client accepted';
export const T_AMOUNT_HINT = 'Before tax.';
// AM-533 A 2: a wrong amount is said at the field before the press, in the
// server's own words (DRF's DecimalField: max 2 places, at least 0.01).
export const T_AMOUNT_NEEDED = 'This field is required.';
export const T_AMOUNT_INVALID = 'A valid number is required.';
export const T_AMOUNT_PLACES = 'Ensure that there are no more than 2 decimal places.';
export const T_AMOUNT_MIN = 'Ensure this value is greater than or equal to 0.01.';
// CON-14e (AM-539 B 3): an amount_differs answer whose panel cannot be shown.
export const T_AMOUNT_CHECK = 'Check this amount.';
export const holdbackWords = (percent: string | null | undefined) => `Holdback ${plain(percent ?? '0') || '0'}%`;
export const daysToPay = (days: number) => `Days to pay: ${days}`;
export const T_THE_ESTIMATE = 'The estimate';
export const yesAccepted = (amount: string) => `Yes, the client accepted ${money(amount)}`;
export const T_CLIENT = 'Client';
export const notCustomer = (name: string) => `${name} is not in your customers yet`;
// AM-585 B 1–3: the client the page shows is the client the job gets.
export const addAsCustomer = (name: string) => `Add ${name} as a customer`;
export const T_CHOOSE_ANOTHER = 'Choose another customer';
export const goesTo = (name: string) => `The job and its invoices go to ${endDot(name)}`;
export const T_CLIENT_ADD_OR_CHOOSE = 'Add this client or choose another customer before you open the job.';
export const sameNames = (n: number, name: string) => `You have ${n} customers named ${endDot(name)} Choose one before you open the job.`;
// AM-590 A 1: the customer the estimate is linked to was renamed after the Excel file was uploaded.
export const whoIsClient = (linked: string, typed: string) =>
  `This estimate was made for ${linked}, who is in your customers. The Excel file says ${endDot(typed)} Who is the client?`;
export const T_CLIENT_CHOOSE = 'Choose a customer before you open the job.';
// AM-588 B 3: the typed name is in the books, but not among the customers.
export const inBooks = (name: string, away: 'archived' | 'notCustomer') =>
  away === 'archived' ? `${name} is in your books, but archived.` : `${name} is in your books, but not marked as a customer.`;
export const T_OPEN_CLIENTS = 'Open Clients';
export const T_CLIENT_NOBODY = 'This estimate has no client. Choose a customer before you open the job.';
export const T_CLIENT_WAIT = 'Your customers are still loading. Press "Open the job" again in a moment.';
export const yesClient = (name: string) => `Yes, ${name} is the client`;
export const T_CHOOSE_AGAIN = 'Choose again';
export const T_CHOOSE_CUSTOMER = 'Choose a customer';
export const T_CUSTOMER = 'Customer';
export const T_CHOOSE = 'Choose…';
export const addedCustomer = (name: string) => `${name} is added to your customers.`;
// AM-520 A F-7: the typed name is already a customer (capitals and spaces do not count).
export const isCustomer = (name: string) => `${name} is one of your customers.`;
// AM-520 A F-1: the estimate's customer is not in the customers' list (archived, or no longer a customer).
export const T_CLIENT_GONE = 'This client is not in your customers any more';
export const T_CLIENT_FAILED = "Could not load the client's name.";
export const T_LOADING = 'Loading…';
export const T_ADD_FAILED = 'Could not add the customer.';
export const T_ADD_LOST = 'We could not hear back from the server. Choose the customer from the list if it was added.';
export const T_CUSTOMERS_FAILED = 'Could not load your customers.';
export const T_AREA = 'Area';
export const T_START = 'Start';
export const T_FINISH = 'Finish';
export const T_OPTIONAL = 'Optional.';
export const T_CREW = 'Crew';
export const T_NO_CREW = 'No crew';
export const crewOption = (name: string, rate: string | null | undefined) =>
  rate ? `${name} · ${money(rate)} an hour` : `${name} · no cost per hour yet`;
export const T_FOREMAN = 'Foreman';
export const T_NO_FOREMAN = 'No foreman';
export const T_SUPERINTENDENT = 'Superintendent';
export const T_PROJECT_MANAGER = 'Project manager';
// AM-527 E: an owner without a superintendent or a project manager is both.
export const T_YOU = 'You';
export const T_YOU_ARE_BOTH = 'You are the superintendent and the project manager.';
export const T_YOU_ARE_SUPER = 'You are the superintendent.';
export const T_YOU_ARE_PM = 'You are the project manager.';
export const T_ADD_SOMEBODY = 'Add somebody';
export const T_MORE = 'More';
export const T_ROLE = 'Our role on the contract';
export const ROLE_WORDS: Record<ContractRole, string> = { head_contractor: 'Head contractor', subcontractor: 'Subcontractor', not_said: 'Not said' };
export const ROLES: ContractRole[] = ['head_contractor', 'subcontractor', 'not_said'];
export const T_PROVINCE = 'Province';
export const T_PROVINCE_COMPANY = "Your company's province";
export const T_NOTE = 'Note';
// AM-520 A F-13: job_email puts the note in the e-mail; shown only when an e-mail goes.
export const T_NOTE_HINT = 'The foreman gets it in the e-mail.';
export const T_LISTS_FAILED = 'Could not load the crews, the people or the areas.';
export const T_WHAT_HAPPENS = "This gives the job its number and makes a project in your books. You'll find it under Projects.";
export const emailGoesTo = (name: string) => `${name} gets an e-mail with the work and the hours, without a price.`;
export const T_NO_EMAIL = 'No e-mail is sent.';
export const T_NO_EMAIL_NO_FOREMAN = 'No foreman is chosen.';
export const noEmailAddress = (name: string) => `${name} has no e-mail address.`;
// AM-520 A F-13: who gets a copy (job_email.plan: the superintendent and the
// project manager who have an address, else the owner who presses).
export const copyWords = (names: string[]) =>
  names.length === 0 ? 'You get a copy.' : names.length === 1 ? `${names[0]} gets a copy.` : `${names[0]} and ${names[1]} get a copy.`;
export const T_OPEN_JOB = 'Open the job';
export const T_OPENING = 'Opening the job…';
export const T_CANCEL = 'Cancel';
export const T_ACCEPT_FAILED = 'Could not open the job.';
export const T_ACCEPT_LOST = 'We could not hear back from the server. Checking whether the job is open…';
export const T_ACCEPT_NOT_SAVED = 'The job is not open. Press "Open the job" again.';
export const T_ACCEPT_CHECK_FAILED = 'We could not check whether the job is open.';
export const T_CHECK_AGAIN = 'Check again';
export const T_ACCEPT_SAVED_LOST = 'We did not hear back from the server, but the acceptance is saved.';
export const T_OPEN_PROJECTS = 'Open Projects';
export const T_OPEN_PROJECTS_SETTINGS = 'Open Settings → Projects';
export const T_SHOW_CURRENT = 'Show the current version';
export const openJob = (number: string) => `Open job ${number}`;

// ── After it: the project's page ─────────────────────────────────────────────
export const jobOpened = (number: string) => `Job ${number} is open.`;

// ── Commit 2: the job on its project's page ─────────────────────────────────
export const jobTitle = (number: string) => `Job ${number}`;
export const STATE_WORDS: Record<string, string> = { open: 'Open', closed: 'Closed', undone: 'Undone' };
export const T_JOB_LOADING = 'Loading the job…';
export const T_JOB_FAILED = 'Could not load the job of this project.';
export const T_TRY_AGAIN = 'Try again';
export const T_SITE = 'Site address';
export const T_ESTIMATE = 'Estimate';
export const estimateVersion = (number: string, no: number) => `${number} V${no}`;
export const T_CONTRACT = 'Contract amount';
export const T_ACCEPTED_AMOUNT = 'Accepted';
export const T_ITEMS_SUM = 'Sum of the items';
export const T_HOLDBACK = 'Holdback';
export const percentWords = (value: string | null | undefined) => `${plain(value ?? '0') || '0'}%`;
export const T_DAYS_TO_PAY = 'Days to pay';
export const T_NONE = '—';
export const T_PEOPLE = 'People and dates';
// AM-520 A F-14: how and when the client accepted, in the job's head.
export const acceptedBy = (kind: string, day: string) => `Accepted by ${kind === 'po' ? 'purchase order' : 'signed estimate'}, ${day}`;
export const T_JOB_NOTE = 'Note';
export const T_CHANGE = 'Change';
export const T_CHANGE_TITLE = 'Change the people and the dates';
export const T_SAVE = 'Save the changes';
export const T_SAVING = 'Saving…';
export const T_CHANGE_FAILED = 'Could not save the changes.';
export const T_CHANGED = 'The changes are saved.';
// AM-520 A: a cleared Start is said at the field before the press.
export const T_START_NEEDED = 'The start date is required.';
export const T_ACTION_LOST = 'We did not hear back from the server. The job below is as the server holds it now.';
export const T_ACTION_CHECK_FAILED = 'We did not hear back from the server, and the job could not be read again.';
export const sendTo = (name: string) => `Send the job to ${name}`;
export const T_EMAIL = 'The e-mail';
export const T_SEND_EMAIL = 'Send the job by e-mail';
export const T_SENDING = 'Sending…';
export const T_EMAIL_FAILED = 'Could not send the e-mail.';
export const T_EMAIL_LOST = 'We did not hear back from the server. The e-mail may be on its way.';
export const T_OPEN = 'Open';
// AM-520 A F-13 (review §9 #79, #108): the paper's button is not the job's state "Open".
export const T_VIEW = 'View';
export const T_OPENING_PAPER = 'Opening…';
export const T_REPLACE = 'Replace';
export const T_ADD = 'Add';
export const T_NO_PAPER = 'No paper yet.';
export const olderKept = (n: number) => (n === 1 ? '1 older file is kept.' : `${n} older files are kept.`);
export const T_OPEN_FAILED = 'Could not open the paper.';
export const T_ITEMS = 'Items';
export const T_ITEM = 'Item';
export const T_QUANTITY = 'Quantity';
export const T_UNIT_PRICE = 'Unit price';
export const T_TOTAL = 'Total';
export const T_CREW_HOURS = 'Crew hours';
export const T_PLANNED_COST = 'Planned cost';
export const COST_WORDS = { crew_cost: 'Crew', equipment_cost: 'Equipment', material_cost: 'Materials', subcontractor_cost: 'Subcontractor', item_cost: 'All costs' } as const;
export const T_COSTS_PRIVATE = 'Your costs stay with you. The foreman and the client never see them.';
export const T_CLOSE_JOB = 'Close the job';
// AM-520 A F-4: a job whose start is after today cannot be closed (closed_on is from the start to today).
export const startsLater = (day: string) => `This job starts on ${day}. Move the start to today or earlier, then close it.`;
export const REASON_WORDS: Record<string, string> = { finished: 'Finished', cancelled: 'Client cancelled' };
export const T_WHY = 'Why';
export const T_CLOSE_DAY = 'Day';
export const T_CLOSE_NOTE = 'Note';
export const noteCount = (n: number) => `${n} of 300`;
export const T_CLOSING = 'Closing…';
export const T_CLOSE_ANYWAY = 'Close anyway';
export const T_CLOSE_FAILED = 'Could not close the job.';
export const openItemWords = (item: { code: string; amount: string; count: number }) => {
  const n = item.count;
  switch (item.code) {
    case 'invoices_not_paid':
      return `${n} ${n === 1 ? 'invoice' : 'invoices'} not paid, ${money(item.amount)}`;
    case 'drafts_not_sent':
      return `${n} ${n === 1 ? 'draft' : 'drafts'} not sent`;
    case 'holdback_not_billed':
      return `Holdback not billed, ${money(item.amount)}`;
    case 'reported_not_billed':
      return 'Reported, not billed';
    default:
      return `${item.code}, ${money(item.amount)}`;
  }
};
export const closedWords = (reason: string | null, day: string) => `Closed on ${day}${reason ? `: ${REASON_WORDS[reason] ?? reason}` : ''}.`;
export const T_REOPEN = 'Reopen';
export const T_REOPEN_FAILED = 'Could not reopen the job.';
export const T_UNDO = 'Undo the acceptance';
export const T_UNDO_TITLE = 'Undo the acceptance?';
export const undoKeeps = (number: string) => `The job keeps its number ${number} and is marked undone.`;
export const T_UNDO_PROJECT = 'Its project is archived.';
export const T_UNDO_ESTIMATE = 'The estimate is Pending again.';
export const undoNobodyTold = (name: string | null) =>
  name ? `No e-mail goes out: ${name} is not told. Tell them yourself.` : 'No e-mail goes out: nobody is told.';
export const T_UNDO_FAILED = 'Could not undo the acceptance.';
export const T_UNDO_SAVED_LOST = 'We did not hear back from the server, but the acceptance is undone.';
export const FOUND_WORDS: Record<string, string> = {
  journal_lines: 'entries in the books',
  sales_invoices: 'invoices',
  documents: 'documents',
  bank_lines: 'bank lines',
  daily_reports: 'daily reports',
  // AM-555 B 10: progress_invoices and sales_invoices are both "invoices", said once.
  progress_invoices: 'invoices',
};
export const foundWords = (codes: string[]) => `Found: ${[...new Set(codes.map((c) => FOUND_WORDS[c] ?? c))].join(', ')}.`;
export const T_CLOSE_INSTEAD = 'Close it instead';
export const T_UNDONE = 'This acceptance was undone. The job keeps only its number.';
export const T_OPEN_ESTIMATE = 'Open the estimate';
export const heldBy = (number: string) => `Set by job ${number}.`;
export const T_OPEN_PROJECT = 'Open the project';
export const T_PHONE = 'Phone';
export const T_EMAIL_ADDRESS = 'E-mail';

// ── CON-7U commit 1: the job's page (AM-550 C) ───────────────────────────────
export const jobLine = (number: string, client: string) => (client ? `Job ${number} · ${client}` : `Job ${number}`);
export const T_NEEDS_YOU = 'Needs you today';
export const missingDay = (day: string) => `No daily report for ${day}`;
export const missingCount = (n: number) => (n === 1 ? '1 daily report is missing' : `${n} daily reports are missing`);
// AM-553 B 4: the same words for a woman or a man.
export const sendTheLink = (first: string) => `Send ${first} the link`;
export const T_FIG_CONTRACT = 'Contract';
export const T_FIG_INVOICED = 'Invoiced';
export const T_FIG_LEFT = 'Left';
export const T_ROW_INVOICES = 'Invoices';
export const T_ROW_CREW = "Crew and foreman's link";
export const T_ROW_WORK = 'Work, prices and papers';
export const T_ROW_COSTS = 'Costs in the books';
// AM-555 B 6: a part that is 0 is left out; nothing at all: "None yet".
export const T_NONE_YET = 'None yet';
const factParts = (parts: [number, string][]) => parts.filter(([n]) => n > 0).map(([n, w]) => `${n} ${w}`).join(', ') || T_NONE_YET;
// AM-557 4: the row's fact says it all ("1 sent, 1 no work, 2 missing"); no line of counts inside.
export const reportsFact = (sent: number, noWork: number, missing: number) => factParts([[sent, 'sent'], [noWork, 'no work'], [missing, 'missing']]);
// AM-588 A 2, B 5 (the server's rule): a number that begins with PO, P.O., P.O or P/O (any case), and then no letter, stands as typed.
export const poWords = (po: string) => (/^(?:po|p\.o\.?|p\/o)(?!\p{L})/iu.test(po) ? po : `PO ${po}`);
export const itemsFact = (n: number, po: string) => `${n === 1 ? '1 item' : `${n} items`}${po ? `, ${poWords(po)}` : ''}`;
export const T_EDIT_PROJECT = 'Edit the project';

// ── CON-7U commit 2: the row "Invoices" and "Make invoice" (AM-551 B–E) ──────
export const workReady = (amount: string) => `Work ready to invoice: ${amount}`;
export const T_MAKE_INVOICE = 'Make invoice';
export const invoicesFact = (sent: number, drafts: number) => factParts([[sent, 'sent'], [drafts, 'draft']]);
export const T_INVOICES_FAILED = 'Could not load the invoices of this job.';
export const INVOICE_STATE: Record<string, string> = { draft: 'Draft', issued: 'Issued', sent: 'Sent', partial: 'Partly paid', paid: 'Paid', voided: 'Voided' };
// "Progress invoice 2 · #1014 · Jan 31, 2027 · Sent · $16,771.86": a part the server does not give is left out.
export const invoiceLine = (number: number, books: number | null, day: string | null, state: string, amount: string | null) =>
  [`Progress invoice ${number}`, books != null ? `#${books}` : null, day, state, amount].filter(Boolean).join(' · ');
export const byHandLine = (count: number, amount: string) =>
  count === 1 ? `1 other invoice of this project, ${amount}, is not counted here.` : `${count} other invoices of this project, ${amount}, are not counted here.`;
export const T_CHANGE_QUANTITIES = 'Change quantities';
// AM-556 E: a closed job's draft waits; nothing is made or changed on it.
export const T_CLOSED_DRAFT = 'This job is closed. Reopen it to change this draft.';
export const T_DELETE_DRAFT = 'Delete this draft';
export const T_DELETE_DRAFT_TITLE = 'Delete this draft?';
export const T_DELETE_DRAFT_SENT = 'Nothing was sent.';
export const T_DRAFT_DELETED = 'The draft is deleted.';
export const T_DELETE_LOST = 'We did not hear back from the server. The list below is as the books hold it now.';
// The page "Make invoice" (C).
export const invoiceTitle = (jobName: string) => `Progress invoice for ${jobName}`;
export const T_FILLED_IN = 'We filled in what your foreman reported and you have not invoiced yet. Change a number if you want.';
export const T_NOTHING_REPORTED = 'Nothing new was reported. Type what you want to invoice.';
export const itemSoFar = (reported: string, contract: string, unit: string, billed: string) => `Reported ${reported} of ${contract}${unit ? ` ${unit}` : ''} · Invoiced ${billed}`;
export const T_THIS_INVOICE = 'This invoice';
export const allLeft = (left: string) => `All that is left (${left})`;
export const fullyInvoiced = (n: number) => (n === 1 ? '1 item is fully invoiced' : `${n} items are fully invoiced`);
export const T_INV_WORK = 'Work';
export const invHoldback = (percent: string) => `Holdback ${percent}`;
export const T_INV_GST = 'GST';
export const T_INV_DUE = 'To pay now';
export const T_DATE_AND_NOTE = 'Date and note';
export const T_INV_DATE = 'Date';
export const T_INV_NOTE = 'Note';
export const T_INV_ACCOUNT = 'Revenue account';
export const T_MAKE_DRAFT = 'Make the draft';
export const T_MAKING_DRAFT = 'Making the draft…';
export const leftWords = (left: string) => `Left: ${left}`;
export const T_CREDIT_ASK = 'There is a credit note on this job. Invoice this work again?';
export const T_YES = 'Yes';
export const T_NO = 'No';
export const T_MAKE_LOST = 'We did not hear back from the server. Press "Make the draft" again: it will not make a second invoice.';
export const T_INVOICE_PREVIEW_FAILED = 'Could not work out the figures. Try again.';
export const backToJob = (jobName: string) => `← ${jobName}`;
// CON-6R (con7u_review F-6; AM-556 F).
export const T_DRAFT_GONE = 'This draft was deleted in the books.';
export const T_ITEM_OVER = 'This is more than the contract has left.';
// The books' invoice page after the draft (D, F).
export const T_DRAFT_READY = 'Your draft is ready. Check it, then press Issue.';
export const daysWithoutTerm = (days: number) => `The job says ${days} days. Choose the due date on the invoice.`;
export const T_CHANGE_ON_JOB = "Change the quantities on the job's page.";
export const T_BOOKS_PROJECT = 'Project';

// ── CON-7U commit 5 (AM-555 B) ───────────────────────────────────────────────
// 1. A draft that waits, in "Needs you today".
export const draftWaits = (number: number) => `Progress invoice ${number} is a draft. Check it and issue it.`;
export const draftsWait = (n: number) => `${n} progress invoices are drafts.`;
export const T_OPEN_DRAFT = 'Open';
// 2. Make invoice: the items with nothing to propose, closed together.
export const nothingNew = (n: number) => (n === 1 ? '1 item with nothing new reported' : `${n} items with nothing new reported`);
// 7. Work, prices and papers.
export const T_SHOW_COSTS = 'Show planned costs';
export const T_HIDE_COSTS = 'Hide planned costs';
export const quantityTimesPrice = (quantity: string, price: string) => `${quantity} × ${price}`;
export const reportedLine = (quantity: string) => `Reported ${quantity}`;

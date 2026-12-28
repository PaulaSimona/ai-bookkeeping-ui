// CON-4U — the words of the job screens, in one place (numbered in the build
// report). The server's own words (refusals, notes, the e-mail's answer) are
// never copied here: the screens show what the server sends.
import { money } from '@/views/accounting/construction/parts';
import { plain } from '@/views/accounting/estimates/format';
import type { AcceptanceKind, ContractRole } from '@/hooks/useJobs';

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
export const T_PAPER = 'The paper';
export const T_PAPER_HINT = 'PDF, JPEG, PNG or HEIC, up to 15 MB. You can add it later.';
export const T_CHOOSE_FILE = 'Choose a file';
export const T_DROP_PAPER = 'or drop it here';
export const T_UPLOADING = 'Uploading…';
export const T_TAKE_OFF = 'Take it off';
export const T_PAPER_FAILED = 'The file could not be uploaded.';
export const T_PAPER_LOST = 'We could not hear back from the server. Choose the file again.';
export const T_PAPER_WAIT = 'The paper is still uploading.';
export const T_AMOUNT = 'The client accepted';
export const T_AMOUNT_HINT = 'Before tax.';
export const holdbackWords = (percent: string | null | undefined) => `Holdback ${plain(percent ?? '0') || '0'}%`;
export const daysToPay = (days: number) => `Days to pay: ${days}`;
export const T_THE_ESTIMATE = 'The estimate';
export const yesAccepted = (amount: string) => `Yes, the client accepted ${money(amount)}`;
export const T_CLIENT = 'Client';
export const notCustomer = (name: string) => `${name} is not in your customers yet`;
export const T_ADD_CUSTOMER = 'Add as a customer';
export const T_CHOOSE_CUSTOMER = 'Choose a customer';
export const T_CUSTOMER = 'Customer';
export const T_CHOOSE = 'Choose…';
export const addedCustomer = (name: string) => `${name} is added to your customers.`;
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
export const T_NOBODY = 'Nobody';
export const T_NOBODY_ROLE = 'Nobody has this role yet.';
export const T_PEOPLE_LINK = 'Settings → Construction → People';
export const T_PM_PRICES = 'The project manager may see prices';
export const T_MORE = 'More';
export const T_ROLE = 'Our role on the contract';
export const ROLE_WORDS: Record<ContractRole, string> = { head_contractor: 'Head contractor', subcontractor: 'Subcontractor', not_said: 'Not said' };
export const ROLES: ContractRole[] = ['head_contractor', 'subcontractor', 'not_said'];
export const T_PROVINCE = 'Province';
export const T_PROVINCE_COMPANY = "Your company's province";
export const T_NOTE = 'Note';
export const T_NOTE_HINT = 'The foreman reads it in the e-mail.';
export const T_LISTS_FAILED = 'Could not load the crews, the people or the areas.';
export const T_WHAT_HAPPENS = 'This gives the job its number and makes a project in your books. It stands under Projects.';
export const emailGoesTo = (name: string) => `${name} gets an e-mail with the work and the hours, without a price.`;
export const T_NO_EMAIL = 'No e-mail is sent.';
export const T_NO_EMAIL_NO_FOREMAN = 'No foreman is chosen.';
export const noEmailAddress = (name: string) => `${name} has no e-mail address.`;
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

// useJobs (CON-4U) — the data layer of a construction job: the client's
// acceptance on the estimate's page, and the job on its project's page
// (AM-519: a job IS a project). Owner lane only; nothing here is used by
// Tier 1.
//
// Shapes and bodies copied from the backend, origin/con/con4-jobs 860ebf8:
// construction/job_serializers.py (AcceptInput, JobPatchInput, CloseInput,
// AcceptanceFileInput, owner_job, owner_row), job_views.py (the routes and
// their answers) and the real answers of Maple St in con4_report.md. The
// server refuses an unknown key, so every body is built from its own fixed
// list of keys and nothing else is ever sent.
//
// Every number is the server's string; the screens never add or round one.
// No cost, rate, name, phone, amount or file name is ever put in an address,
// a store or the console: they travel in bodies and live in the state of the
// screen that read them. The api interceptor resolves non-401 errors,
// resolves a cancelled request to null and a dropped connection to
// undefined, so every caller status-checks.
import api from '@/utils/api';
import { CLIENTS_URL, type EstimateRow, type Res, type Summary, type Version } from '@/hooks/useEstimates';

const BASE = '/api/accounting/construction';
const id = (value: string) => encodeURIComponent(value);
export const acceptUrl = (estimateId: string) => `${BASE}/estimates/${id(estimateId)}/accept/`;
export const ACCEPTANCE_FILES_URL = `${BASE}/acceptance-files/`;
export const JOBS_URL = `${BASE}/jobs/`;
export const jobUrl = (jobId: string) => `${JOBS_URL}${id(jobId)}/`;
export const undoUrl = (jobId: string) => `${jobUrl(jobId)}undo/`;
export const closeUrl = (jobId: string) => `${jobUrl(jobId)}close/`;
export const reopenUrl = (jobId: string) => `${jobUrl(jobId)}reopen/`;
export const emailUrl = (jobId: string) => `${jobUrl(jobId)}email/`;
export const fileLinkUrl = (jobId: string) => `${jobUrl(jobId)}acceptance-file/url/`;
export const PROJECTS_PATH = '/accounting/projects';
export const projectPath = (projectId: string) => `${PROJECTS_PATH}/${id(projectId)}`;
// jobs/ answers at most 200 a page (AccountingPagination); q at most 100 letters.
export const JOB_PAGE_SIZE = 200;
export const SEARCH_MAX = 100;
// How many pages of jobs the estimate's page reads at most to find its job.
export const JOB_PAGES_MAX = 10;

// ── Shapes ───────────────────────────────────────────────────────────────────
export type JobStatus = 'open' | 'closed' | 'undone';
export type AcceptanceKind = 'signed_estimate' | 'po';
export type ContractRole = 'head_contractor' | 'subcontractor' | 'not_said';
export type CloseReason = 'finished' | 'cancelled';
// accounting/business_date.PROVINCE_TIMEZONES, sorted (job_service.PROVINCES).
export const PROVINCES = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'] as const;

export interface JobPerson {
  id: string;
  full_name: string;
  email: string;
  phone: string;
}
export interface JobItem {
  // AM-543 (CON-4b): the job item's id, the value a daily report's
  // job_item_id takes. Absent before CON-4b: the item takes no quantity.
  id?: string;
  position: number;
  source: string;
  description: string;
  work_type_name: string;
  quantity: string;
  unit: string;
  unit_price: string;
  item_total: string;
  crew_hours: string;
  crew_cost: string;
  equipment_cost: string;
  material_cost: string;
  subcontractor_cost: string;
  item_cost: string;
  // CON-6 (AM-532 H), the owner's answer: the quantity of the current daily reports.
  reported_to_date?: string;
}
export interface JobFile {
  id: string;
  shown_name: string;
  content_type: string;
  size_bytes: number;
  created_at: string;
}
export interface Closing {
  reason: CloseReason | null;
  closed_on: string | null;
  note: string;
  closed_at: string | null;
}
// job_serializers.owner_job: the owner's answer.
export interface Job {
  id: string;
  job_number: string;
  status: JobStatus;
  job_name: string;
  client_name: string;
  client_id: string;
  site_address: string;
  project_id: string;
  project_status: string;
  estimate_id: string;
  estimate_number: string;
  version_no: number;
  area: { id: string; code: string; name: string } | null;
  client_po: string;
  acceptance_kind: AcceptanceKind;
  acceptance_date: string;
  contract_amount: string;
  items_total: string;
  holdback_percent: string;
  payment_days: number;
  start_date: string;
  finish_date: string | null;
  contract_role: ContractRole;
  province: string;
  closing: Closing | null;
  opened_at: string;
  undone_at: string | null;
  crew: { id: string; name: string } | null;
  foreman: JobPerson | null;
  superintendent: JobPerson | null;
  project_manager: JobPerson | null;
  pm_sees_prices: boolean;
  note: string;
  acceptance_file: JobFile | null;
  acceptance_files_count: number;
  items: JobItem[];
  // CON-6 (AM-532 H), the owner's answer: the days sent, without work and missing.
  reports?: { sent: number; no_work: number; missing: number };
  // AM-553 A 3 (CON-7b commit 4), the owner's answer of one job: the foreman's
  // link as its row says ("off": not switched on on the server; "none": no live
  // link; "new": nobody opened it yet; "used"); null without a foreman.
  foreman_link?: 'off' | 'none' | 'new' | 'used' | null;
  // AM-591 B: the word of the schedule for the job as it is (its days, its crew,
  // its foreman, who is booked on it); an older server does not say it.
  seen?: string;
}
// job_serializers.owner_row: one row of jobs/.
export interface JobRow {
  id: string;
  job_number: string;
  status: JobStatus;
  job_name: string;
  client_name: string;
  area_code: string | null;
  contract_amount: string;
  start_date: string;
  finish_date: string | null;
  foreman_name: string | null;
  close_reason: CloseReason | null;
  opened_at: string;
}
// job_email.email_answer
export interface EmailAnswer {
  status: 'sending' | 'not_sent';
  reason: string | null;
  detail: string;
}
export interface Note {
  code: string;
  detail: string;
}
// POST estimates/<id>/accept/ (201): the owner's answer plus notes and email.
export type AcceptAnswer = Job & { notes: Note[]; email: EmailAnswer };
// open_items: {code, amount, count} in the server's fixed order.
export interface OpenItem {
  code: 'invoices_not_paid' | 'drafts_not_sent' | 'holdback_not_billed' | 'reported_not_billed' | string;
  amount: string;
  count: number;
}
// A problem of invalid_job / invalid (estimate_views._problems).
export interface Problem {
  place?: string;
  field?: string;
  code?: string;
  detail?: string;
}

// What CON-4 added to CON-3's answers (estimate_row, summary, version_answer).
export type EstimateRowWithJob = EstimateRow & { won_then_cancelled?: boolean };
export type SummaryWithJobs = Summary & { cancelled_jobs?: number };
export type VersionTerms = Version & { planned_start?: string | null; payment_days?: number; holdback_percent?: string | null };

// ── Bodies: each built from its own fixed list of keys ───────────────────────
// confirm_client (AM-585 B 2): only after the server's client_differs; an older
// server never asks, and refuses a key it does not know.
export const ACCEPT_KEYS = [
  'version_no', 'client_id', 'acceptance_kind', 'acceptance_date', 'contract_amount', 'confirm_amount', 'confirm_client',
  'start_date', 'finish_date', 'area_id', 'crew_id', 'foreman_id', 'superintendent_id', 'project_manager_id',
  'pm_sees_prices', 'contract_role', 'province', 'client_po', 'note', 'acceptance_file_id',
] as const;
export const PATCH_KEYS = [
  'crew_id', 'foreman_id', 'superintendent_id', 'project_manager_id', 'pm_sees_prices', 'start_date', 'finish_date', 'client_po', 'seen',
] as const;
export const CLOSE_KEYS = ['reason', 'closed_on', 'note', 'confirm_open'] as const;

export type AcceptBody = Partial<Record<(typeof ACCEPT_KEYS)[number], string | number | boolean | null>>;
export type PatchBody = Partial<Record<(typeof PATCH_KEYS)[number], string | boolean | null>>;
export type CloseBody = Partial<Record<(typeof CLOSE_KEYS)[number], string | boolean>>;

// Only the listed keys whose value is set (undefined is left out).
export const only = <K extends string>(body: Record<string, unknown>, keys: readonly K[]): Partial<Record<K, unknown>> => {
  const out: Partial<Record<K, unknown>> = {};
  for (const key of keys) if (body[key] !== undefined) out[key] = body[key];
  return out;
};

// ── Calls ────────────────────────────────────────────────────────────────────
export const acceptEstimate = (estimateId: string, body: AcceptBody) => api.post(acceptUrl(estimateId), only(body, ACCEPT_KEYS));
export const readJob = (jobId: string) => api.get(jobUrl(jobId));
export const listJobs = (params: { page: number; q?: string; status?: JobStatus }) =>
  api.get(JOBS_URL, { params: { page: params.page, page_size: JOB_PAGE_SIZE, ...(params.q ? { q: params.q } : {}), ...(params.status ? { status: params.status } : {}) } });
export const patchJob = (jobId: string, body: PatchBody) => api.patch(jobUrl(jobId), only(body, PATCH_KEYS));
export const undoJob = (jobId: string) => api.post(undoUrl(jobId), {});
export const closeJob = (jobId: string, body: CloseBody) => api.post(closeUrl(jobId), only(body, CLOSE_KEYS));
export const reopenJob = (jobId: string) => api.post(reopenUrl(jobId), {});
export const emailJob = (jobId: string) => api.post(emailUrl(jobId), {});

// AcceptanceFileInput: multipart, the file and (with a job) the job it is
// added to. axios 1.16 turns a FormData into JSON under the client's default
// JSON type: the multipart type is named, the browser adds the boundary.
export const sendAcceptanceFile = (file: File, jobId: string | null) => {
  const form = new FormData();
  form.append('file', file);
  if (jobId) form.append('job', jobId);
  return api.post(ACCEPTANCE_FILES_URL, form, { headers: { 'Content-Type': 'multipart/form-data' } });
};

// A lost answer: the connection dropped (undefined) or the server failed
// without saying no (5xx without a code): the write may or may not be done.
export const lostAnswer = (res: Res): boolean =>
  res === undefined || (typeof res?.status === 'number' && [500, 502, 503, 504].includes(res.status) && !res?.data?.code);

// AM-520 A F-3: the refusals that say the job is not in the state the
// screen shows (another tab, another person): the job is read again.
export const STATE_CODES = ['job_not_open', 'job_not_closed', 'job_undone'];

export const codeOf = (res: Res): string | null => (typeof res?.data?.code === 'string' ? res.data.code : null);
// 409: someone changed the job since `seen` (AM-591 A 8).
export const MOVED_ON = 'schedule_moved_on';
export const detailOf = (res: Res): string | null => (typeof res?.data?.detail === 'string' && res.data.detail ? res.data.detail : null);
export const problemsOf = (res: Res): Problem[] => (Array.isArray(res?.data?.problems) ? (res!.data.problems as Problem[]) : []);
export const isJob = (data: unknown): data is Job =>
  !!data && typeof data === 'object' && typeof (data as Job).id === 'string' && typeof (data as Job).job_number === 'string';

// ── The paper: the signed link, fetched at the press. The link is never kept:
// not in state, not in a store, not in the console. `keep` is asked when the
// answer comes: false (another business chosen, the page gone) opens nothing.
// CON-14d (AM-535): the new tab is opened AT the press, before the request
// (about:blank, opener null), as DocumentsPage.tsx does, so that no browser
// blocks it; it gets the address when the answer comes and is closed when
// there is none. A browser that gave no tab: the link opens then (noopener).
// CON-14e (AM-539 B 5): a request that fails outright (an expired session,
// whose refresh is refused) closes the tab too, as DocumentsPage.tsx does.
export type Opened = { ok: true } | { ok: false; detail: string | null; lost: boolean; status: number | null };
export const openAcceptanceFile = async (jobId: string, keep: () => boolean): Promise<Opened | null> => {
  const tab = window.open('about:blank', '_blank');
  if (tab) tab.opener = null;
  let res: Res;
  try {
    res = await api.get(fileLinkUrl(jobId));
  } catch {
    tab?.close();
    return keep() ? { ok: false, detail: null, lost: false, status: null } : null;
  }
  if (res === null || !keep()) {
    tab?.close();
    return null;
  }
  const url = res?.status === 200 && typeof res.data?.url === 'string' ? (res.data.url as string) : null;
  if (url) {
    if (tab) tab.location.href = url;
    else window.open(url, '_blank', 'noopener');
    return { ok: true };
  }
  tab?.close();
  return { ok: false, detail: detailOf(res), lost: lostAnswer(res), status: res?.status ?? null };
};

// ── Finding a project's job (AM-519 3) ───────────────────────────────────────
// The project's reference is the job's number: GET jobs/?q=<reference>, the
// row whose job_number is EXACTLY the reference (27-1 finds 27-10 too), then
// GET jobs/<id>/, and only when its project_id is this project. No reference,
// no such row, or a job of another project: no job (null).
export type Found = { job: Job } | { none: true } | { failed: true } | null;
export const findProjectJob = async (reference: string, projectId: string, keep: () => boolean): Promise<Found> => {
  const ref = reference.trim();
  if (!ref || ref.length > SEARCH_MAX) return { none: true };
  const list: Res = await listJobs({ page: 1, q: ref });
  if (list === null || !keep()) return null;
  if (list?.status !== 200 || !Array.isArray(list.data?.results)) return { failed: true };
  const row = (list.data.results as JobRow[]).find((r) => r.job_number === ref);
  if (!row) return { none: true };
  const one: Res = await readJob(row.id);
  if (one === null || !keep()) return null;
  if (one?.status === 404) return { none: true };
  if (one?.status !== 200 || !isJob(one.data)) return { failed: true };
  return one.data.project_id === projectId ? { job: one.data } : { none: true };
};

// ── Finding an estimate's job (gap G-1 of the report) ────────────────────────
// The estimate's answer names no job and a job row names no estimate: the
// pages of jobs/ are read without a search word (no name in an address), the
// rows of the same job name that are not undone are read one by one, newest
// first, until one belongs to this estimate.
export const findEstimateJob = async (estimateId: string, jobName: string, keep: () => boolean): Promise<Found> => {
  for (let page = 1; page <= JOB_PAGES_MAX; page += 1) {
    const res: Res = await listJobs({ page });
    if (res === null || !keep()) return null;
    if (res?.status !== 200 || !Array.isArray(res.data?.results)) return { failed: true };
    const rows = (res.data.results as JobRow[]).filter((r) => r.job_name === jobName && r.status !== 'undone');
    for (const row of rows) {
      const one: Res = await readJob(row.id);
      if (one === null || !keep()) return null;
      if (one?.status !== 200 || !isJob(one.data)) return { failed: true };
      if (one.data.estimate_id === estimateId) return { job: one.data };
    }
    if (!res.data.next) break;
  }
  return { none: true };
};

// ── The client's name (AM-520 A F-1) ─────────────────────────────────────────
// The estimate's answer has the customer's id only, and the books have no
// GET of one counterparty (CounterpartyDetailView answers 405): the
// customers' list the pickers read (counterparties/?role=client, archived
// left out) is followed page by page until the id is in it. Not in it: the
// customer is archived or no longer a customer.
export type ClientName = { name: string } | { missing: true } | { failed: true } | null;
export const CLIENT_PAGES_MAX = 50;
export const findClientName = async (clientId: string, keep: () => boolean): Promise<ClientName> => {
  for (let page = 1; page <= CLIENT_PAGES_MAX; page += 1) {
    const res: Res = await api.get(CLIENTS_URL, { params: { page, page_size: JOB_PAGE_SIZE } });
    if (res === null || !keep()) return null;
    if (res?.status !== 200 || !Array.isArray(res.data?.results)) return { failed: true };
    const row = (res.data.results as { id?: unknown; name?: unknown }[]).find((r) => r.id === clientId);
    if (row) return { name: typeof row.name === 'string' ? row.name : '' };
    if (!res.data.next) break;
  }
  return { missing: true };
};

// ── A typed name that is not among the customers (AM-588 B 3) ────────────────
// Is it in the books all the same: archived, or not marked as a customer? The
// books' lists are read, the archived ones too, and the names are compared
// here: no name goes into an address (the logs keep those).
export const CLIENTS_PATH = '/accounting/clients';
const BOOKS_URL = '/api/accounting/counterparties/';
export type InBooks = { away: 'archived' | 'notCustomer'; name: string } | { none: true } | { failed: true };
export const findInBooks = async (name: string, same: (a: string, b: string) => boolean, keep: () => boolean): Promise<InBooks | null> => {
  const look = async (archived: boolean): Promise<InBooks | null> => {
    for (let page = 1; page <= CLIENT_PAGES_MAX; page += 1) {
      const res: Res = await api.get(BOOKS_URL, { params: { archived: String(archived), page, page_size: JOB_PAGE_SIZE } });
      if (res === null || !keep()) return null;
      if (res?.status !== 200 || !Array.isArray(res.data?.results)) return { failed: true };
      const row = (res.data.results as { name?: unknown; is_client?: unknown }[]).find((r) => typeof r.name === 'string' && same(r.name, name) && (archived || r.is_client === false));
      if (row) return { away: archived ? 'archived' : 'notCustomer', name: row.name as string };
      if (!res.data.next) break;
    }
    return { none: true };
  };
  const [active, archived] = await Promise.all([look(false), look(true)]);
  if (!active || !archived) return null;
  if ('away' in active) return active;
  return 'away' in archived || 'failed' in archived ? archived : active;
};

// ── An acceptance on its way (AM-520 A F-8) ──────────────────────────────────
// In memory, for the business and the estimate: the estimate's page keeps
// its button off ("Opening the job…") while the press is out, and when the
// answer has come and the form that pressed is gone (Back), it reads the
// estimate again. Never a second press.
let accepting: { orgId: string; estimateId: string } | null = null;
const acceptWatchers = new Set<(settled: { orgId: string; estimateId: string; presserHere: boolean } | null) => void>();
export const acceptPending = (orgId: string | null, estimateId: string): boolean =>
  !!accepting && !!orgId && accepting.orgId === orgId && accepting.estimateId === estimateId;
export const watchAccept = (watch: (settled: { orgId: string; estimateId: string; presserHere: boolean } | null) => void) => {
  acceptWatchers.add(watch);
  return () => {
    acceptWatchers.delete(watch);
  };
};
export const acceptTracked = async <V,>(orgId: string, estimateId: string, presserHere: () => boolean, call: () => Promise<V>): Promise<V> => {
  accepting = { orgId, estimateId };
  acceptWatchers.forEach((w) => w(null));
  try {
    return await call();
  } finally {
    accepting = null;
    const settled = { orgId, estimateId, presserHere: presserHere() };
    acceptWatchers.forEach((w) => w(settled));
  }
};

// ── The acceptance's answer, handed to the project's page ────────────────────
// In memory only (never the address, history or a store), for the business
// and the project it belongs to; taken once. Another business drops it.
// `afterLost`: the acceptance's answer never came; the estimate was read and
// the job found (no notes, no e-mail answer known).
export interface Handed {
  job: Job;
  notes: Note[];
  email: EmailAnswer | null;
  afterLost: boolean;
}
export const handedOf = (answer: AcceptAnswer): Handed => {
  const { notes, email, ...job } = answer;
  return { job: job as Job, notes: Array.isArray(notes) ? notes : [], email: email ?? null, afterLost: false };
};
let handed: { orgId: string; value: Handed } | null = null;
export const handJobOver = (orgId: string, value: Handed) => {
  handed = { orgId, value };
};
export const takeJobHanded = (orgId: string | null, projectId: string): Handed | null => {
  if (!handed) return null;
  if (!orgId || handed.orgId !== orgId) {
    handed = null;
    return null;
  }
  if (handed.value.job.project_id !== projectId) return null;
  const { value } = handed;
  handed = null;
  return value;
};

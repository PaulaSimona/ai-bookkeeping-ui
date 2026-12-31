// useEstimates (CON-3U) — the data layer of the estimate screens. Owner lane
// only, behind CON-1's gate; nothing here is used by Tier 1.
//
// Shapes copied from the backend, origin/con/con3-excel dfe127c:
// construction/estimate_serializers.py (estimate_row, estimate_answer,
// version_answer, win_rate), estimate_views.py (the list, the summary, the
// result), template_views.py (the Excel file) and the refusals of
// con3_report.md "Finish" and con3_fix_report.md.
//
// Every number is the server's string; the screens never add or round one.
// No cost, rate, name or amount is ever put in an address, a store or the
// console: they travel in bodies and live in the state of the screen that
// read them. The api interceptor resolves non-401 errors, resolves a
// cancelled request to null and a dropped connection to undefined, so every
// caller status-checks.
import api from '@/utils/api';
import { filenameFromDisposition } from '@/hooks/useReportExport';

const BASE = '/api/accounting/construction';
const id = (value: string) => encodeURIComponent(value);
export const ESTIMATES_URL = `${BASE}/estimates/`;
export const SUMMARY_URL = `${BASE}/estimates/summary/`;
export const estimateUrl = (estimateId: string) => `${ESTIMATES_URL}${id(estimateId)}/`;
export const resultUrl = (estimateId: string) => `${estimateUrl(estimateId)}result/`;
export const templateUrl = (estimateId: string) => `${estimateUrl(estimateId)}template.xlsx`;
export const versionUrl = (estimateId: string, no: number) => `${estimateUrl(estimateId)}versions/${no}/`;
export const revisionUrl = (estimateId: string, no: number) => `${versionUrl(estimateId, no)}template.xlsx`;
// The customers of the books (accounting counterparties marked client).
export const CLIENTS_URL = '/api/accounting/counterparties/?role=client';
export const LIST_PAGE_SIZE = 50;

// ── Shapes ───────────────────────────────────────────────────────────────────
export type Result = 'pending' | 'won' | 'lost' | 'did_not_bid';
export const RESULTS: Result[] = ['pending', 'won', 'lost', 'did_not_bid'];

// estimate_row: one row of the list.
export interface EstimateRow {
  id: string;
  number: string;
  job_name: string;
  client_name: string;
  result: Result;
  current_version: number | null;
  contract_amount: string | null;
  created_at: string;
}

export interface Summary {
  total: number;
  pending: number;
  won: number;
  lost: number;
  did_not_bid: number;
  // 4 decimals as a string, null when nothing is decided.
  win_rate: string | null;
}

export type VersionStatus = 'current' | 'replaced' | 'accepted';
export interface VersionRow {
  version_no: number;
  status: VersionStatus;
  source: 'upload' | 'screen';
  change_note: string;
  estimate_date: string;
  contract_amount: string;
  created_at: string;
}

// CON-3E (AM-567 A 7): one e-mail of the estimate. `queued`: on its way (and it
// can stay so when the server was restarted in that moment).
export interface EstimateEmail {
  version_no: number;
  to: string;
  status: 'queued' | 'sent' | 'failed';
  created_at: string;
}

// estimate_answer: the header and its versions.
export interface Estimate {
  id: string;
  number: string;
  job_name: string;
  client_id: string | null;
  client_name: string;
  client_contact: string;
  site_address: string;
  estimator_id: string | null;
  estimator_name: string;
  result: Result;
  result_at: string | null;
  created_at: string;
  current_version: number | null;
  price_valid_until: string | null;
  versions: VersionRow[];
  // CON-3E: the client's stored address ('' without one) and the e-mails of all
  // versions, newest first, at most 20. An older server sends neither key.
  client_email?: string;
  emails?: EstimateEmail[];
}

export interface EstimateHeader {
  job_name: string;
  client_id?: string | null;
  client_name?: string;
  client_contact?: string;
  site_address?: string;
  estimator_id?: string | null;
}

// version_answer: the stored version whole, its own rates and taxes.
export interface ResourceLine {
  position: number;
  kind: 'crew' | 'machine';
  crew_id: string | null;
  machine_id: string | null;
  name: string;
  label: string;
  hours_regular: string;
  hours_overtime: string;
  hours_double: string;
  list_rate: string | null;
  rate: string;
  own_rate: boolean;
  people_count: number | null;
  cost: string;
}
export interface MaterialLine {
  position: number;
  kind: 'material' | 'subcontractor';
  name: string;
  quantity: string;
  unit: string;
  price: string;
  pst: boolean;
  pst_rate: string;
  cost: string;
}
export interface VersionItem {
  position: number;
  description: string;
  work_type_id: string | null;
  work_type_name: string;
  quantity: string;
  unit: string;
  markup: string;
  crew_cost: string;
  equipment_cost: string;
  material_cost: string;
  subcontractor_cost: string;
  item_cost: string;
  indirect_share: string;
  unit_price: string;
  item_total: string;
  crew_hours: string;
  resource_lines: ResourceLine[];
  material_lines: MaterialLine[];
}
export interface Version {
  estimate_id: string;
  number: string;
  version_no: number;
  status: VersionStatus;
  source: 'upload' | 'screen';
  change_note: string;
  estimate_date: string;
  price_valid_until: string;
  tax_label: string;
  tax_rate: string;
  cost_total: string;
  indirect_total: string;
  contract_amount: string;
  planned_profit: string;
  tax_amount: string;
  total_with_tax: string;
  items: VersionItem[];
  indirect_costs: { position: number; name: string; amount: string }[];
}

export interface Counterparty {
  id: string;
  name: string;
}

export type Res = { status?: number; data?: any; headers?: Record<string, unknown> } | null | undefined;

// ── Calls ────────────────────────────────────────────────────────────────────
export const listEstimates = (page: number, result: Result | null) =>
  api.get(ESTIMATES_URL, { params: { page, page_size: LIST_PAGE_SIZE, ...(result ? { result } : {}) } });
export const readSummary = () => api.get(SUMMARY_URL);
export const readEstimate = (estimateId: string) => api.get(estimateUrl(estimateId));
// The quiet read around an e-mail (CON-3EV): a press may wait for it, so it has the time limit of a write.
export const rereadEstimate = (estimateId: string) => api.get(estimateUrl(estimateId), LIMIT);
export const createEstimate = (body: EstimateHeader) => api.post(ESTIMATES_URL, body);
export const setResult = (estimateId: string, result: Result) => api.post(resultUrl(estimateId), { result });
export const patchEstimate = (estimateId: string, body: Partial<EstimateHeader>) => api.patch(estimateUrl(estimateId), body);
export const readVersion = (estimateId: string, no: number) => api.get(versionUrl(estimateId, no));

// CON-3E: a version goes to the client by e-mail (202: on its way). The time
// limit goes with the request, as for the invoice's "Send" (AM-566 5): past it
// the wrapper gives undefined, no answer.
const LIMIT = { timeout: 60_000 };
export const emailUrl = (estimateId: string, no: number) => `${versionUrl(estimateId, no)}email/`;
export const emailEstimate = (estimateId: string, no: number, to: string) => api.post(emailUrl(estimateId, no), { to }, LIMIT);

// A lost answer: the connection dropped (undefined) or the server failed
// without saying no (5xx): the write may or may not be done.
export const lostAnswer = (res: Res): boolean =>
  res === undefined || (typeof res?.status === 'number' && [500, 502, 503, 504].includes(res.status) && !res?.data?.code);

// ── A file from the server (the blob of useInvoicePdf, saved as a download) ─
// The bytes come through the api client (auth in the header, never in an
// address); the object address is released after the download. The name is
// the server's (Content-Disposition); it is never logged or stored.
export type Download = { ok: true } | { ok: false; status: number | null; code: string | null; detail: string | null; lost: boolean };

// Blob.text() where there is one; else a FileReader (older engines).
const blobText = (blob: Blob): Promise<string> =>
  typeof blob.text === 'function'
    ? blob.text()
    : new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(blob);
      });

const readBlobJson = async (data: unknown): Promise<{ code?: string; detail?: string } | null> => {
  try {
    const text = data instanceof Blob ? await blobText(data) : typeof data === 'string' ? data : null;
    if (text === null) return data && typeof data === 'object' ? (data as { code?: string; detail?: string }) : null;
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
};

export const saveBlob = (data: BlobPart, type: string, name: string) => {
  const href = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Released once the click has been handed to the browser's download manager.
  setTimeout(() => URL.revokeObjectURL(href), 10_000);
};

// `keep` is asked when the answer comes, before anything is saved: false (another
// business was chosen, the page is gone) means silence, no file.
export const downloadFile = async (url: string, fallbackName: string, type: string, keep: () => boolean = () => true): Promise<Download | null> => {
  const res: Res = await api.get(url, { responseType: 'blob' } as any);
  if (res === null || !keep()) return null;
  if (res?.status === 200) {
    const header = res.headers?.['content-disposition'];
    saveBlob(res.data, type, filenameFromDisposition(typeof header === 'string' ? header : null, fallbackName));
    return { ok: true };
  }
  const body = res ? await readBlobJson(res.data) : null;
  return {
    ok: false,
    status: res?.status ?? null,
    code: typeof body?.code === 'string' ? body.code : null,
    detail: typeof body?.detail === 'string' ? body.detail : null,
    lost: lostAnswer(res),
  };
};

export const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const downloadTemplate = (estimateId: string, keep?: () => boolean) => downloadFile(templateUrl(estimateId), 'Estimate.xlsx', XLSX, keep);
export const downloadRevision = (estimateId: string, no: number, keep?: () => boolean) => downloadFile(revisionUrl(estimateId, no), 'Estimate.xlsx', XLSX, keep);

// ── The file comes back (CON-3U commit 3) ────────────────────────────────────
// upload_views.py: POST estimates/upload/ (multipart: file, optional
// estimate), GET estimates/uploads/<id>/, POST estimates/uploads/<id>/answers/.
export const UPLOAD_URL = `${ESTIMATES_URL}upload/`;
export const uploadUrl = (uploadId: string) => `${ESTIMATES_URL}uploads/${id(uploadId)}/`;
export const answersUrl = (uploadId: string) => `${uploadUrl(uploadId)}answers/`;

// xlsx_guard.MAX_UPLOAD_BYTES and the server's words for the two checks the
// browser makes before sending (the ending .xlsx and the size).
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

export interface UploadChoice {
  id: string;
  label: string;
  kind?: string;
}
export interface UploadQuestion {
  id: string;
  kind: string;
  text: string;
  places: string[];
  choices: UploadChoice[];
  remember?: boolean;
}
export interface PlacedWords {
  place?: string;
  code?: string;
  detail?: string;
}
export interface RateToday {
  name: string;
  kind: string;
  id: string;
  detail: string;
}
export interface FileDifference {
  compared: boolean;
  differs?: boolean;
  detail?: string;
  items?: { item: number; description: string; file_unit_price: string; platform_unit_price: string }[];
}
export interface UploadAnswer {
  id: string;
  state: 'waiting' | 'done' | 'refused' | 'expired';
  file_name: string;
  estimate_id: string | null;
  estimate_number: string | null;
  version_no: number | null;
  contract_amount: string | null;
  questions: UploadQuestion[];
  notes: PlacedWords[];
  warnings: PlacedWords[];
  rates_today: RateToday[];
  file_difference: FileDifference | null;
  created_at: string;
}
export interface Answer {
  question: string;
  choice: string;
  remember?: boolean;
}

// axios 1.16 turns a FormData into JSON when the content type is JSON (the
// client's default): the multipart type is named, and the browser adds the
// boundary itself.
export const sendFile = (file: File, estimateId: string | null) => {
  const form = new FormData();
  form.append('file', file);
  if (estimateId) form.append('estimate', estimateId);
  return api.post(UPLOAD_URL, form, { headers: { 'Content-Type': 'multipart/form-data' } });
};
export const readUpload = (uploadId: string) => api.get(uploadUrl(uploadId));
export const sendAnswers = (uploadId: string, answers: Answer[]) => api.post(answersUrl(uploadId), { answers });

// One upload answer handed from the page that sent the file to the page that
// shows it, in memory only (never the address, history or a store), for the
// business it belongs to. Taken once; another business drops it.
let handed: { orgId: string; answer: UploadAnswer } | null = null;
const listeners = new Set<() => void>();
export const handOver = (orgId: string, answer: UploadAnswer) => {
  handed = { orgId, answer };
  listeners.forEach((l) => l());
};
export const takeHanded = (orgId: string | null, match: (a: UploadAnswer) => boolean): UploadAnswer | null => {
  if (!handed || !orgId) return null;
  if (handed.orgId !== orgId) {
    handed = null;
    return null;
  }
  if (!match(handed.answer)) return null;
  const { answer } = handed;
  handed = null;
  return answer;
};
export const dropHandedOf = (activeOrgId: string | null) => {
  if (handed && handed.orgId !== activeOrgId) handed = null;
};
export const onHanded = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};

// ── The client's page, its PDF and the company's words (CON-3U commit 4) ─────
// estimate_views.VersionClientView (client/), client_views.py (client.pdf,
// settings/client-terms/, settings/client-terms/confirm/).
export const clientUrl = (estimateId: string, no: number) => `${versionUrl(estimateId, no)}client/`;
export const clientPdfUrl = (estimateId: string, no: number) => `${versionUrl(estimateId, no)}client.pdf`;
export const TERMS_URL = `${BASE}/settings/client-terms/`;
export const TERMS_CONFIRM_URL = `${TERMS_URL}confirm/`;
export const TERM_FIELDS = ['taxes', 'extra_work', 'acceptance'] as const;
export type TermField = (typeof TERM_FIELDS)[number];

export interface ClientPage {
  company: { name: string; street_address: string; city: string; province_state: string; postal_code: string; phone: string };
  number: string;
  version_no: number;
  estimate_date: string;
  price_valid_until: string | null;
  planned_start: string | null;
  client: { name: string; contact: string };
  job_name: string;
  site_address: string;
  estimator: { name: string; phone: string; email: string };
  items: { description: string; quantity: string; unit: string; unit_price: string; item_total: string }[];
  contract_amount: string;
  tax_label: string;
  tax_amount: string;
  total_with_tax: string;
  terms: {
    valid_days: number | null;
    payment_days: number; // NOT NULL, 0 to 365 (models.py, con_version_payment_days_bounds)
    holdback_percent: string | null;
    included_text: string;
    not_included_text: string;
    // client_page.build asserts every key of TERMS_KEYS: the three sentences are always sent.
    taxes: string;
    extra_work: string;
    acceptance: string;
  };
  cannot_print: string[];
}
export interface Terms {
  taxes: string;
  extra_work: string;
  acceptance: string;
  defaults: Record<TermField, string>;
  changed: Record<TermField, boolean>;
  confirmed: boolean;
  confirmed_at: string | null;
  max_length: number;
}

export const readClientPage = (estimateId: string, no: number) => api.get(clientUrl(estimateId, no));
export const readTerms = () => api.get(TERMS_URL);
export const patchTerms = (body: Partial<Record<TermField, string>>) => api.patch(TERMS_URL, body);
export const confirmTerms = () => api.post(TERMS_CONFIRM_URL, {});
export const downloadClientPdf = (estimateId: string, no: number, keep?: () => boolean) => downloadFile(clientPdfUrl(estimateId, no), 'Estimate.pdf', 'application/pdf', keep);

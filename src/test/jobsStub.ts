// A stand-in for CON-4's job routes (CON-4U tests and pictures only). Its
// answers, codes and words are copied from the backend, origin/con/con4-jobs
// 860ebf8: construction/job_views.py (the routes, the order gate → body →
// service), job_serializers.py (AcceptInput, JobPatchInput, CloseInput,
// AcceptanceFileInput; owner_job, owner_row), job_service.py (accept, undo,
// close, reopen, update_job, store_acceptance_file, open_list, carried,
// WORDS), job_email.py (plan, email_answer, NOT_SENT_WORDS), the books'
// upload words (documents/upload_validation.py), estimate_views.py and
// estimate_service.py as CON-4 changed them (won_by_acceptance,
// estimate_accepted, won_then_cancelled, cancelled_jobs), accounting's
// project_has_a_job (AM-481 6), and the real answers of Maple St in
// con4_report.md (lines 1112–1461).
//
// It shares the businesses with ConstructionStub and the estimates with
// EstimatesStub: a request is answered from the business active when it is
// SENT. What it cannot see (journal lines, invoices, documents, bank lines,
// what is still open to bill) a test sets per job (`carried`, `open`).
import { ConstructionStub, type Answer, type StubOrg } from './constructionStub';
import { EstimatesStub, type StubEstimate, type StubVersion } from './estimatesStub';
import { REPORT_DISCLOSURES } from './projectReportFixtures';

type Body = Record<string, unknown>;
const refusal = (status: number, code: string, detail: string, extra: Body = {}): Answer => ({ status, data: { code, detail, ...extra } });
const notFound = () => refusal(404, 'not_found', 'Not found.');
const money = (v: string | number) => Number(v).toFixed(2);
const clean = (raw: unknown) => (typeof raw === 'string' ? raw.replace(/\s+/gu, ' ').trim() : '');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// job_service.WORDS, word for word.
export const WORDS = {
  counterparty_exists: 'A counterparty with this name already exists.',
  estimate_accepted: 'This estimate was accepted. Extra work goes into a change order.',
  version_not_current: 'Only the current version can be accepted.',
  version_not_acceptable: 'A version is accepted with at least one item and a contract above 0.00.',
  client_required: 'Choose the client of this job. A new client is added first.',
  amount_differs: "The accepted amount differs from the version's contract amount. Confirm it to accept.",
  reference_taken: "Another project of the books already uses this job's number as its reference. Change that project first.",
  projects_off: 'Switch Projects on before construction.',
  conflict: 'This change conflicts with another one. Try again.',
  job_carries_something: 'This job already has costs or invoices. Close it instead.',
  job_not_open: 'Only an open job can be changed this way.',
  job_not_closed: 'Only a closed job can be reopened.',
  job_undone: 'This acceptance was undone; the job keeps only its number.',
  open_items: 'Some things are still open. Confirm to close the job anyway.',
  invalid_job: 'The job has problems. Nothing was stored.',
  won_by_acceptance: 'An estimate is won when the client accepts it. Use Accept.',
  project_has_a_job: "This project belongs to a construction job. Change it on the job's page.",
  throttled: 'Request was throttled. Expected available in 3600 seconds.',
} as const;
// AM-585 A 3, word for word; a last dot of a name is never doubled (client_differs_words).
export const clientDiffers = (estimateClient: string, customer: string) =>
  `The estimate is for ${estimateClient.replace(/\.$/, '')}. You chose ${customer.replace(/\.$/, '')}. The job and its invoices go to the customer you choose.`;
const oneName = (a: string, b: string) => clean(a).toLowerCase() === clean(b).toLowerCase();
export const NOTE_PRICE_EXPIRED = { code: 'price_expired', detail: "The version's price had expired on the day of the acceptance." };
export const NOT_SENT_WORDS = {
  no_foreman: 'The job has no foreman, so no e-mail was sent.',
  foreman_has_no_email: 'The foreman has no e-mail address, so no e-mail was sent.',
};
export const SENDING = { status: 'sending', reason: null, detail: 'The e-mail is on its way.' };

export interface StubProject {
  id: string;
  number: number;
  reference: string;
  name: string;
  customer_id: string | null;
  customer_name: string | null;
  project_type_id: string | null;
  project_type_name: string | null;
  status: 'active' | 'on_hold' | 'completed' | 'archived';
  start_date: string | null;
  end_date: string | null;
  created_at: string;
  updated_at: string;
}
export interface StubFile {
  id: string;
  shown_name: string;
  content_type: string;
  size_bytes: number;
  created_at: string;
  job_id: string | null;
  state: 'waiting' | 'kept';
}
export interface StubJob {
  id: string;
  job_number: string;
  status: 'open' | 'closed' | 'undone';
  estimate: StubEstimate;
  version: StubVersion;
  project: StubProject;
  client_id: string;
  area: { id: string; code: string; name: string } | null;
  client_po: string;
  acceptance_kind: string;
  acceptance_date: string;
  contract_amount: string;
  items_total: string;
  holdback_percent: string;
  payment_days: number;
  start_date: string;
  finish_date: string | null;
  contract_role: string;
  province: string;
  close_reason: string;
  closed_on: string | null;
  close_note: string;
  closed_at: string | null;
  opened_at: string;
  undone_at: string | null;
  crew_id: string | null;
  foreman_id: string | null;
  superintendent_id: string | null;
  project_manager_id: string | null;
  pm_sees_prices: boolean;
  note: string;
  items: Record<string, unknown>[];
}
export interface JobsOrg {
  jobs: StubJob[];
  projects: StubProject[];
  files: StubFile[];
  seq: Record<number, number>;
  projectSeq: number;
  // Per job: what it carries (job_service.carried) and what is still open (open_list).
  carried: Record<string, string[]>;
  open: Record<string, { code: string; amount: string; count: number }[]>;
  emails: { jobId: string; kind: 'opened' | 'resent'; to: string; cc: string[] }[];
  province: string;
}

let n = 0;
export const jobStubId = (prefix: string) => `${prefix.padEnd(8, '0').slice(0, 8)}-0000-4000-8000-${String(++n).padStart(12, '0')}`;

// The keys of each body (job_serializers): an unknown key is a problem.
const ACCEPT_KEYS = ['version_no', 'client_id', 'acceptance_kind', 'acceptance_date', 'contract_amount', 'confirm_amount', 'start_date', 'finish_date', 'area_id', 'crew_id', 'foreman_id', 'superintendent_id', 'project_manager_id', 'pm_sees_prices', 'contract_role', 'province', 'client_po', 'note', 'acceptance_file_id'];
const PATCH_KEYS = ['crew_id', 'foreman_id', 'superintendent_id', 'project_manager_id', 'pm_sees_prices', 'start_date', 'finish_date', 'client_po'];
const CLOSE_KEYS = ['reason', 'closed_on', 'note', 'confirm_open'];
const PROVINCES = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'];

type Problem = { place: string; field: string; code: string; detail: string };
const bodyProblem = (field: string, code: string, detail: string): Problem => ({ place: 'estimate', field, code, detail });
const jobProblem = (field: string, code: string, detail: string): Problem => ({ place: 'job', field, code, detail });
const invalidBody = (problems: Problem[]): Answer => ({ status: 400, data: { code: 'invalid', detail: 'The body has problems. Nothing was stored.', problems } });
const invalidJob = (problems: Problem[]): Answer => ({ status: 400, data: { code: 'invalid_job', detail: WORDS.invalid_job, problems } });

const unknownKeys = (b: Body, keys: string[]) =>
  Object.keys(b).filter((k) => !keys.includes(k)).sort().map((k) => bodyProblem(k, 'invalid', 'Not a field of this body.'));
const uuidProblem = (b: Body, key: string, out: Problem[]) => {
  if (key in b && b[key] !== null && !(typeof b[key] === 'string' && UUID.test(b[key] as string))) out.push(bodyProblem(key, 'invalid', 'Must be a valid UUID.'));
};
const dayProblem = (b: Body, key: string, out: Problem[], required = false, nullable = true) => {
  if (!(key in b)) {
    if (required) out.push(bodyProblem(key, 'required', 'This field is required.'));
    return;
  }
  if (b[key] === null) {
    if (!nullable) out.push(bodyProblem(key, 'null', 'This field may not be null.'));
    return;
  }
  if (!(typeof b[key] === 'string' && DAY.test(b[key] as string))) out.push(bodyProblem(key, 'invalid', 'Date has wrong format. Use one of these formats instead: YYYY-MM-DD.'));
};
const addDay = (iso: string, days: number) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

export class JobsStub {
  data: Record<string, JobsOrg> = {};
  // Every request this stand-in answered: [method, path, body or params, org].
  calls: [string, string, unknown, string | null][] = [];
  // The acting owner's own address (the cc when nobody else has one).
  ownerEmail = 'owner@maple.example';
  // The time the server reads as now (opened_at, closed_at, created_at).
  now = '2026-12-28T00:41:15.324904+00:00';
  // CON-T (AM-585 A): false is the server of 2027-01-01 (backend 84b4b5a), true
  // the one of con/cont-right-client. Written from the ruling before that
  // branch was on origin.
  contT = false;
  // CON-8b with AM-591 B: true is the server whose job answers carry `seen`
  // and whose PATCH takes it; written from the ruling before it was built.
  // false: an older one, to which `seen` is an unknown key.
  scheduled = false;

  constructor(
    public cs: ConstructionStub,
    public es: EstimatesStub,
    private activeOrg: () => string | null,
  ) {}

  of(orgId: string): JobsOrg {
    if (!this.data[orgId]) this.data[orgId] = { jobs: [], projects: [], files: [], seq: {}, projectSeq: 0, carried: {}, open: {}, emails: [], province: 'BC' };
    return this.data[orgId];
  }

  private gate(roles: string[] = ['owner']) {
    return this.es.gate(roles);
  }

  // ── Answers ────────────────────────────────────────────────────────────────
  private person(o: StubOrg, id: string | null) {
    const p = id ? o.persons.find((x) => x.id === id) : undefined;
    return p ? { id: p.id, full_name: p.full_name, email: p.email, phone: p.phone } : null;
  }
  keptFiles(orgId: string, job: StubJob) {
    return this.of(orgId).files.filter((f) => f.job_id === job.id && f.state === 'kept').sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id < b.id ? 1 : -1));
  }
  clientName(orgId: string, job: StubJob) {
    const c = job.project.customer_id ? this.es.of(orgId).clients.find((x) => x.id === job.project.customer_id) : null;
    return c ? c.name : job.estimate.client_name;
  }
  // CON-6's additions to the owner's answer, when a ReportsStub is wired.
  ownerExtra: ((orgId: string, job: StubJob) => { reported: Record<string, number>; reports: { sent: number; no_work: number; missing: number } }) | null = null;
  // AM-553 A 3 (CON-7b commit 4): the one job's foreman_link; undefined: the
  // key is not in the answer (the server before commit 4).
  foremanLink: 'off' | 'none' | 'new' | 'used' | null | undefined = undefined;
  // schedule_service.job_seen: what the job is, not how often it was written.
  seenOf(job: StubJob): string {
    return JSON.stringify([job.status, job.start_date, job.finish_date, job.crew_id, job.foreman_id]).split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 281474976710597, 7).toString(16).padStart(16, '0').slice(-16);
  }
  ownerJob(orgId: string, job: StubJob) {
    const o = this.cs.orgs[orgId];
    const extra = this.ownerExtra?.(orgId, job);
    const crew = job.crew_id ? o.crews.find((c) => c.id === job.crew_id) : undefined;
    const kept = this.keptFiles(orgId, job);
    const shown = kept[0] ?? null;
    return {
      ...(this.scheduled ? { seen: this.seenOf(job) } : {}),
      id: job.id, job_number: job.job_number, status: job.status, job_name: job.estimate.job_name, client_name: this.clientName(orgId, job),
      client_id: job.project.customer_id, site_address: job.estimate.site_address, project_id: job.project.id, project_status: job.project.status,
      estimate_id: job.estimate.id, estimate_number: job.estimate.number, version_no: job.version.version_no, area: job.area, client_po: job.client_po,
      acceptance_kind: job.acceptance_kind, acceptance_date: job.acceptance_date, contract_amount: job.contract_amount, items_total: job.items_total,
      holdback_percent: job.holdback_percent, payment_days: job.payment_days, start_date: job.start_date, finish_date: job.finish_date,
      contract_role: job.contract_role, province: job.province,
      closing: job.status === 'closed' ? { reason: job.close_reason || null, closed_on: job.closed_on, note: job.close_note, closed_at: job.closed_at } : null,
      opened_at: job.opened_at, undone_at: job.undone_at,
      crew: crew ? { id: crew.id, name: crew.name } : null,
      foreman: this.person(o, job.foreman_id), superintendent: this.person(o, job.superintendent_id), project_manager: this.person(o, job.project_manager_id),
      pm_sees_prices: job.pm_sees_prices, note: job.note,
      acceptance_file: shown ? { id: shown.id, shown_name: shown.shown_name, content_type: shown.content_type, size_bytes: shown.size_bytes, created_at: shown.created_at } : null,
      acceptance_files_count: shown ? kept.length : 0,
      // CON-6 (AM-532 H): what is reported to date per item, and the days' counts (ReportsStub).
      items: job.items.map((i) => ({ ...i, reported_to_date: (extra?.reported[String(i.id)] ?? 0).toFixed(3) })),
      reports: extra?.reports ?? { sent: 0, no_work: 0, missing: 0 },
      ...(this.foremanLink !== undefined ? { foreman_link: job.foreman_id ? this.foremanLink : null } : {}),
    };
  }
  ownerRow(orgId: string, job: StubJob) {
    const o = this.cs.orgs[orgId];
    return {
      id: job.id, job_number: job.job_number, status: job.status, job_name: job.estimate.job_name, client_name: this.clientName(orgId, job),
      area_code: job.area ? job.area.code : null, contract_amount: job.contract_amount, start_date: job.start_date, finish_date: job.finish_date,
      foreman_name: job.foreman_id ? o.persons.find((p) => p.id === job.foreman_id)?.full_name ?? null : null,
      close_reason: job.close_reason || null, opened_at: job.opened_at,
    };
  }
  projectRow(orgId: string, p: StubProject) {
    const c = p.customer_id ? this.es.of(orgId).clients.find((x) => x.id === p.customer_id) : null;
    return { ...p, customer_name: c ? c.name : p.customer_name };
  }
  holds(orgId: string, p: StubProject) {
    return this.of(orgId).jobs.some((j) => j.project.id === p.id && j.status !== 'undone');
  }

  // A project of the books made by hand (another project's reference).
  seedProject(orgId: string, over: Partial<StubProject> = {}): StubProject {
    const d = this.of(orgId);
    d.projectSeq += 1;
    const p: StubProject = {
      id: jobStubId('pr0j'), number: d.projectSeq, reference: '', name: 'Project', customer_id: null, customer_name: null, project_type_id: null,
      project_type_name: null, status: 'active', start_date: null, end_date: null, created_at: this.now, updated_at: this.now, ...over,
    };
    d.projects.push(p);
    return p;
  }

  // job_email.plan: the foreman (to); cc the superintendent and the PM with
  // an address, else the owner.
  plan(orgId: string, job: StubJob) {
    const o = this.cs.orgs[orgId];
    const foreman = job.foreman_id ? o.persons.find((p) => p.id === job.foreman_id) : undefined;
    if (!foreman) return { answer: { status: 'not_sent', reason: 'no_foreman', detail: NOT_SENT_WORDS.no_foreman }, mail: null };
    if (!foreman.email) return { answer: { status: 'not_sent', reason: 'foreman_has_no_email', detail: NOT_SENT_WORDS.foreman_has_no_email }, mail: null };
    const cc = [job.superintendent_id, job.project_manager_id]
      .map((id) => (id ? o.persons.find((p) => p.id === id)?.email ?? '' : ''))
      .filter(Boolean);
    return { answer: { ...SENDING }, mail: { to: foreman.email, cc: cc.length ? cc : [this.ownerEmail] } };
  }

  // ── The routes ─────────────────────────────────────────────────────────────
  // null: not a route of this stand-in.
  handle(method: string, url: string, body?: unknown, params?: Body): Answer | null {
    const path = url.replace(/^\/api\/accounting/, '').replace(/\?.*$/, '');
    const b = (body ?? {}) as Body;
    let m: RegExpMatchArray | null;
    const log = () => this.calls.push([method, path, method === 'GET' ? params ?? {} : body ?? {}, this.activeOrg()]);

    if ((m = path.match(/^\/construction\/estimates\/([^/]+)\/accept\/$/)) && method === 'POST') {
      log();
      return this.accept(m[1], b);
    }
    if (path === '/construction/acceptance-files/' && method === 'POST') {
      log();
      return this.acceptanceFile(body);
    }
    if (path === '/construction/jobs/' && method === 'GET') {
      log();
      return this.list(params);
    }
    if ((m = path.match(/^\/construction\/jobs\/([^/]+)\/(undo|close|reopen|email)\/$/)) && method === 'POST') {
      log();
      return this.action(m[1], m[2], b);
    }
    if ((m = path.match(/^\/construction\/jobs\/([^/]+)\/acceptance-file\/url\/$/)) && method === 'GET') {
      log();
      const g = this.gate(['owner', 'accountant']);
      if ('status' in g) return g;
      const job = this.of(g.id).jobs.find((j) => j.id === m![1]);
      const shown = job ? this.keptFiles(g.id, job)[0] : undefined;
      if (!job || !shown) return notFound();
      const ext = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }[shown.content_type] ?? 'bin';
      return { status: 200, data: { url: `/media/construction/${g.id}/acceptance/${shown.id.replace(/-/g, '')}.${ext}`, expires_in: 300, name: `Acceptance ${job.job_number}.${ext}` } };
    }
    if ((m = path.match(/^\/construction\/jobs\/([^/]+)\/$/))) {
      log();
      const g = this.gate(method === 'GET' ? ['owner', 'accountant'] : ['owner']);
      if ('status' in g) return g;
      const job = this.of(g.id).jobs.find((j) => j.id === m![1]);
      if (!job) return notFound();
      if (method === 'GET') return { status: 200, data: this.ownerJob(g.id, job) };
      if (method === 'PATCH') return this.patch(g.id, g.org, job, b);
    }

    // CON-4's changes to CON-3's estimate routes.
    if ((m = path.match(/^\/construction\/estimates\/([^/]+)\/result\/$/)) && method === 'POST') {
      const g = this.gate();
      if ('status' in g) return null;
      const e = this.es.find(g.id, m[1]);
      if (!e) return null;
      if (e.versions.some((v) => v.status === 'accepted')) return refusal(409, 'estimate_accepted', WORDS.estimate_accepted);
      if (b.result === 'won') return refusal(409, 'won_by_acceptance', WORDS.won_by_acceptance);
      return null;
    }
    if ((m = path.match(/^\/construction\/estimates\/([^/]+)\/$/)) && method === 'PATCH') {
      const g = this.gate();
      if ('status' in g) return null;
      const e = this.es.find(g.id, m[1]);
      if (e && e.versions.some((v) => v.status === 'accepted')) return refusal(409, 'estimate_accepted', WORDS.estimate_accepted);
      return null;
    }

    // Projects (accounting): the report of one project, its PATCH and status.
    if ((m = path.match(/^\/projects\/([^/]+)\/report\/$/)) && method === 'GET') {
      log();
      const id = this.activeOrg() ?? Object.keys(this.cs.orgs)[0];
      const p = this.of(id).projects.find((x) => x.id === m![1]);
      if (!p) return { status: 404, data: { detail: 'Not found.' } };
      return { status: 200, data: this.report(id, p, params) };
    }
    if ((m = path.match(/^\/projects\/([^/]+)\/$/)) && method === 'PATCH') {
      log();
      const id = this.activeOrg() ?? Object.keys(this.cs.orgs)[0];
      const p = this.of(id).projects.find((x) => x.id === m![1]);
      if (!p) return { status: 404, data: { detail: 'Not found.' } };
      if (this.holds(id, p) && (('reference' in b && b.reference !== p.reference) || ('customer_id' in b && b.customer_id !== p.customer_id))) {
        return { status: 409, data: { error_code: 'project_has_a_job', detail: WORDS.project_has_a_job } };
      }
      for (const k of ['name', 'reference', 'customer_id', 'project_type_id', 'start_date', 'end_date'] as const) if (k in b) (p as unknown as Body)[k] = b[k];
      return { status: 200, data: this.projectRow(id, p) };
    }
    if ((m = path.match(/^\/projects\/([^/]+)\/status\/$/)) && method === 'POST') {
      log();
      const id = this.activeOrg() ?? Object.keys(this.cs.orgs)[0];
      const p = this.of(id).projects.find((x) => x.id === m![1]);
      if (!p) return { status: 404, data: { detail: 'Not found.' } };
      if (this.holds(id, p) && (b.status === 'completed' || b.status === 'archived')) return { status: 409, data: { error_code: 'project_has_a_job', detail: WORDS.project_has_a_job } };
      p.status = b.status as StubProject['status'];
      return { status: 200, data: this.projectRow(id, p) };
    }
    if (path === '/projects/' && method === 'GET') {
      log();
      const id = this.activeOrg() ?? Object.keys(this.cs.orgs)[0];
      const rows = this.of(id).projects.filter((p) => !params?.status || p.status === params.status).map((p) => this.projectRow(id, p));
      return { status: 200, data: { count: rows.length, next: null, previous: null, results: rows } };
    }
    if (path === '/counterparties/' && method === 'POST') {
      log();
      const id = this.activeOrg() ?? Object.keys(this.cs.orgs)[0];
      const name = clean(b.name);
      if (!name) return { status: 400, data: { name: ['This field may not be blank.'] } };
      // counterparty_views: one name once (iexact), archived and suppliers too.
      if (this.es.of(id).clients.some((c) => c.name.toLowerCase() === name.toLowerCase())) return { status: 400, data: { detail: WORDS.counterparty_exists } };
      const c = { id: jobStubId('c11e'), name, is_client: true, archived: false };
      this.es.of(id).clients.push(c);
      return { status: 201, data: { ...c, contact_name: '', email: '', city: '', province: '', payment_terms: '', is_supplier: false, created_at: this.now, updated_at: this.now } };
    }
    return null;
  }

  // The list row and the summary as CON-4 serves them.
  decorateRow(orgId: string, row: Record<string, unknown>) {
    const cancelled = this.of(orgId).jobs.some((j) => j.estimate.id === row.id && j.status === 'closed' && j.close_reason === 'cancelled');
    return { ...row, won_then_cancelled: cancelled };
  }
  cancelledJobs(orgId: string) {
    const ids = new Set(this.of(orgId).jobs.filter((j) => j.status === 'closed' && j.close_reason === 'cancelled').map((j) => j.estimate.id));
    return ids.size;
  }

  report(orgId: string, p: StubProject, params?: Body) {
    return {
      project: this.projectRow(orgId, p),
      window: { from: (params?.from as string) || '2026-01-01', to: (params?.to as string) || this.cs.today },
      revenue: '0.00', direct_cost: { rows: [], total: '0.00' }, gross_margin: '0.00', held_as_at: this.cs.today,
      held: { heading: 'Held for this job (not yet cost)', rows: [] }, reassigned_after_close: { count: 0, rows: [] },
      disclosures: [...REPORT_DISCLOSURES],
    };
  }

  // ── POST estimates/<id>/accept/ (job_views.AcceptView, job_service.accept) ─
  accept(estimateId: string, b: Body): Answer {
    const g = this.gate();
    if ('status' in g) return g;
    const { org: o, id: orgId } = g;
    // AcceptInput
    const problems = unknownKeys(b, this.contT ? [...ACCEPT_KEYS, 'confirm_client'] : ACCEPT_KEYS);
    if (!('version_no' in b)) problems.push(bodyProblem('version_no', 'required', 'This field is required.'));
    else if (!Number.isInteger(b.version_no) || (b.version_no as number) < 1) problems.push(bodyProblem('version_no', 'invalid', 'A valid integer is required.'));
    if (!('acceptance_kind' in b)) problems.push(bodyProblem('acceptance_kind', 'required', 'This field is required.'));
    else if (!['po', 'signed_estimate'].includes(b.acceptance_kind as string)) problems.push(bodyProblem('acceptance_kind', 'invalid_choice', 'Not a valid choice.'));
    dayProblem(b, 'acceptance_date', problems, true, false);
    if ('contract_amount' in b) {
      const raw = String(b.contract_amount);
      if (!/^\d{1,12}(\.\d{1,2})?$/.test(raw)) problems.push(bodyProblem('contract_amount', 'invalid', 'A valid number is required.'));
      else if (Number(raw) < 0.01) problems.push(bodyProblem('contract_amount', 'min_value', 'Ensure this value is greater than or equal to 0.01.'));
    }
    for (const k of ['client_id', 'area_id', 'crew_id', 'foreman_id', 'superintendent_id', 'project_manager_id', 'acceptance_file_id']) uuidProblem(b, k, problems);
    dayProblem(b, 'start_date', problems);
    dayProblem(b, 'finish_date', problems);
    if ('contract_role' in b && !['head_contractor', 'subcontractor', 'not_said'].includes(b.contract_role as string)) problems.push(bodyProblem('contract_role', 'invalid_choice', 'Not a valid choice.'));
    if ('province' in b && !PROVINCES.includes(b.province as string)) problems.push(bodyProblem('province', 'invalid_choice', 'Not a valid choice.'));
    if ('client_po' in b && clean(b.client_po).length > 64) problems.push(bodyProblem('client_po', 'max_length', 'Ensure this field has no more than 64 characters.'));
    if ('note' in b && String(b.note).length > 1000) problems.push(bodyProblem('note', 'max_length', 'Ensure this field has no more than 1000 characters.'));
    if (!problems.length && b.foreman_id && !('crew_id' in b)) problems.push(bodyProblem('foreman_id', 'invalid', 'The foreman is chosen from the crew of the job.'));
    if (problems.length) return invalidBody(problems);

    const d = this.of(orgId);
    const e = this.es.find(orgId, estimateId);
    if (!e) return notFound();
    const v = e.versions.find((x) => x.version_no === b.version_no);
    if (!v) return notFound();
    if (e.versions.some((x) => x.status === 'accepted')) return refusal(409, 'estimate_accepted', WORDS.estimate_accepted);
    if (v.status !== 'current') return refusal(409, 'version_not_current', WORDS.version_not_current);
    if (Number(v.answer.contract_amount) <= 0 || !(v.answer.items as unknown[]).length) return refusal(409, 'version_not_acceptable', WORDS.version_not_acceptable);
    const out: Problem[] = [];
    // AM-585 A 2: the estimate's own link counts only when no name was typed, or the customer has that name.
    const own = this.es.of(orgId).clients.find((c) => c.id === e.client_id);
    const ownCounts = !this.contT || !e.client_name || (!!own && oneName(own.name, e.client_name));
    const clientId = (b.client_id as string | null | undefined) || (ownCounts ? e.client_id : null);
    if (!clientId) return refusal(400, 'client_required', WORDS.client_required);
    const client = this.es.of(orgId).clients.find((c) => c.id === clientId);
    if (!client) out.push(jobProblem('client_id', 'not_found', 'Not found.'));
    else if (client.archived) out.push(jobProblem('client_id', 'client_archived', 'This customer is archived.'));
    else if (!client.is_client) out.push(jobProblem('client_id', 'not_a_customer', 'This company is not marked as a customer.'));
    const areas = o.areas.filter((a) => a.active);
    let area: StubJob['area'] = null;
    if (areas.length) {
      if (!b.area_id) out.push(jobProblem('area_id', 'area_required', 'Choose the area of the job.'));
      else {
        const a = areas.find((x) => x.id === b.area_id);
        if (!a) out.push(jobProblem('area_id', 'not_found', 'Not found.'));
        else area = { id: a.id, code: a.code, name: a.name };
      }
    } else if (b.area_id) out.push(jobProblem('area_id', 'not_found', 'Not found.'));
    const people = this.people(o, b, out, null);
    let paper: StubFile | undefined;
    if (b.acceptance_file_id) {
      paper = d.files.find((f) => f.id === b.acceptance_file_id && f.job_id === null && f.state === 'waiting');
      if (!paper) out.push(jobProblem('acceptance_file_id', 'not_found', 'Not found.'));
    }
    const start = (b.start_date as string | null | undefined) || (v.answer.planned_start as string | null) || null;
    const finish = (b.finish_date as string | null | undefined) ?? null;
    if (!start) out.push(jobProblem('start_date', 'required', 'The start date is required.'));
    else if (finish && finish < start) out.push(jobProblem('finish_date', 'before_start', 'The finish date may not be before the start date.'));
    if ((b.acceptance_date as string) > this.cs.today) out.push(jobProblem('acceptance_date', 'in_the_future', 'The day of the acceptance may not be later than today.'));
    if (out.length) return invalidJob(out);
    // AM-585 A 3: after the problems of the fields, before the amount.
    if (this.contT && e.client_name && !oneName(client!.name, e.client_name) && !b.confirm_client) {
      return refusal(409, 'client_differs', clientDiffers(e.client_name, client!.name), { estimate_client: e.client_name, customer: client!.name });
    }
    const versionAmount = money(v.answer.contract_amount as string);
    const amount = 'contract_amount' in b ? money(String(b.contract_amount)) : versionAmount;
    if (amount !== versionAmount && !b.confirm_amount) return refusal(409, 'amount_differs', WORDS.amount_differs, { version_amount: versionAmount, accepted_amount: amount });
    const notes = (b.acceptance_date as string) > addDay(v.answer.estimate_date as string, Number(v.answer.valid_days)) ? [NOTE_PRICE_EXPIRED] : [];
    const year = Number(this.cs.today.slice(0, 4));
    const seq = (d.seq[year] ?? 0) + 1;
    const yy = String(year % 100).padStart(2, '0');
    const number = area ? `${area.code}-${String(seq).padStart(2, '0')}.${yy}` : `${yy}-${String(seq).padStart(3, '0')}`;
    // project_service.create_project: a reference used by another project.
    if (d.projects.some((p) => p.reference === number)) return refusal(409, 'reference_taken', WORDS.reference_taken);
    d.seq[year] = seq;
    const project = this.seedProject(orgId, { reference: number, name: e.job_name, customer_id: client!.id, start_date: start, end_date: finish });
    v.status = 'accepted';
    e.result = 'won';
    e.no_bid = false;
    e.result_at = this.now;
    e.client_id = client!.id;
    // AM-543 (CON-4b): the owner's answer names each item by its id, first in the item.
    const items = (v.answer.items as Record<string, string | number>[]).map((i, k) => ({
      id: jobStubId('1fe0'), position: k + 1, source: 'estimate', description: i.description, work_type_name: i.work_type_name, quantity: Number(i.quantity).toFixed(3),
      unit: i.unit, unit_price: money(i.unit_price), item_total: money(i.item_total), crew_hours: Number(i.crew_hours).toFixed(2),
      crew_cost: money(i.crew_cost), equipment_cost: money(i.equipment_cost), material_cost: money(i.material_cost),
      subcontractor_cost: money(i.subcontractor_cost), item_cost: money(i.item_cost),
    }));
    const job: StubJob = {
      id: jobStubId('d483'), job_number: number, status: 'open', estimate: e, version: v, project, client_id: client!.id, area,
      client_po: clean(b.client_po ?? ''), acceptance_kind: b.acceptance_kind as string, acceptance_date: b.acceptance_date as string,
      contract_amount: amount, items_total: money(items.reduce((s, i) => s + Number(i.item_total), 0)),
      holdback_percent: Number(v.answer.holdback_percent ?? 0).toFixed(2), payment_days: Number(v.answer.payment_days ?? 0),
      start_date: start!, finish_date: finish, contract_role: (b.contract_role as string) ?? 'not_said',
      province: (b.province as string) || d.province, close_reason: '', closed_on: null, close_note: '', closed_at: null, opened_at: this.now,
      undone_at: null, crew_id: people.crew ?? null, foreman_id: people.foreman ?? null, superintendent_id: people.superintendent ?? null,
      project_manager_id: people.project_manager ?? null, pm_sees_prices: !!b.pm_sees_prices, note: String(b.note ?? ''), items,
    };
    d.jobs.push(job);
    if (paper) {
      paper.job_id = job.id;
      paper.state = 'kept';
    }
    const planned = this.plan(orgId, job);
    if (planned.mail) d.emails.push({ jobId: job.id, kind: 'opened', ...planned.mail });
    return { status: 201, data: { ...this.ownerJob(orgId, job), notes, email: planned.answer } };
  }

  // job_service._people: crew and foreman from the crew; the office roles.
  private people(o: StubOrg, b: Body, out: Problem[], job: StubJob | null) {
    const res: Partial<Record<'crew' | 'foreman' | 'superintendent' | 'project_manager', string | null>> = {};
    const crewId = 'crew_id' in b ? (b.crew_id as string | null) : job?.crew_id ?? null;
    if ('crew_id' in b && crewId !== null) {
      if (!o.crews.some((c) => c.id === crewId && c.active)) out.push(jobProblem('crew_id', 'not_found', 'Not found.'));
      res.crew = crewId;
    } else if ('crew_id' in b) res.crew = null;
    const foremanId = 'foreman_id' in b ? (b.foreman_id as string | null) : job?.foreman_id ?? null;
    if (foremanId !== null && ('foreman_id' in b || 'crew_id' in b)) {
      const member = crewId !== null ? o.members.find((x) => x.crew === crewId && x.person_id === foremanId && x.active_to === null && o.persons.find((p) => p.id === foremanId)?.active) : undefined;
      if (!member) out.push(jobProblem('foreman_id', 'not_in_crew', 'The foreman is chosen from the crew of the job.'));
      else res.foreman = foremanId;
    } else if ('foreman_id' in b) res.foreman = null;
    for (const [name, role] of [['superintendent', 'superintendent'], ['project_manager', 'project_manager']] as const) {
      const key = `${name}_id`;
      if (!(key in b)) continue;
      if (b[key] === null) {
        res[name] = null;
        continue;
      }
      const who = o.persons.find((p) => p.id === b[key] && p.active && p.office_roles.includes(role));
      if (!who) out.push(jobProblem(key, 'not_found', 'Not found.'));
      else res[name] = who.id;
    }
    return res;
  }

  // ── POST acceptance-files/ ─────────────────────────────────────────────────
  acceptanceFile(body: unknown): Answer {
    const g = this.gate();
    if ('status' in g) return g;
    const form = body as FormData;
    const file = form && typeof form.get === 'function' ? (form.get('file') as File | null) : null;
    if (!file) return { status: 400, data: { file: ['No file was submitted.'] } };
    const jobId = (form.get('job') as string | null) || null;
    const d = this.of(g.id);
    let job: StubJob | undefined;
    if (jobId) {
      job = d.jobs.find((j) => j.id === jobId);
      if (!job) return notFound();
    }
    // documents/upload_validation.py, then the acceptance's own list (by name here).
    const name = file.name;
    const ext = (name.split('.').pop() ?? '').toLowerCase();
    if (file.size === 0) return refusal(400, 'empty_file', 'The uploaded file is empty.');
    if (file.size > 15 * 1024 * 1024) return refusal(400, 'file_too_large', 'File exceeds the 15 MB upload limit.');
    if (ext === 'heic' && /unreadable/u.test(name)) return refusal(400, 'heic_not_readable', 'This HEIC picture could not be read. Send it as a JPEG or a PDF.');
    if (ext === 'webp') return refusal(400, 'unsupported_type', 'Only PDF, JPEG, PNG and HEIC files are accepted.');
    const types: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/jpeg' };
    if (!types[ext]) return refusal(400, 'unsupported_type', 'Only JPG, PNG, WEBP, PDF, and HEIC files are accepted.');
    if (job && job.status === 'undone') return refusal(409, 'job_undone', WORDS.job_undone);
    const row: StubFile = {
      id: jobStubId('3064'), shown_name: name, content_type: types[ext], size_bytes: file.size,
      created_at: `2026-12-28T00:41:${String(15 + d.files.length).padStart(2, '0')}.491452+00:00`, job_id: job ? job.id : null, state: job ? 'kept' : 'waiting',
    };
    d.files.push(row);
    return { status: 201, data: { id: row.id, shown_name: row.shown_name, content_type: row.content_type, size_bytes: row.size_bytes, job_id: row.job_id, created_at: row.created_at } };
  }

  // ── GET jobs/ ──────────────────────────────────────────────────────────────
  list(params?: Body): Answer {
    const g = this.gate(['owner', 'accountant']);
    if ('status' in g) return g;
    const query = (problem: Problem): Answer => ({ status: 400, data: { code: 'invalid', detail: 'The filter has problems.', problems: [{ ...problem, place: 'query' }] } });
    let jobs = [...this.of(g.id).jobs];
    if (params?.status !== undefined) {
      if (!['open', 'closed', 'undone'].includes(params.status as string)) return query(bodyProblem('status', 'invalid_choice', 'Not a valid choice.'));
      jobs = jobs.filter((j) => j.status === params.status);
    }
    if (params?.q !== undefined) {
      const q = clean(params.q);
      if (q.length > 100) return query(bodyProblem('q', 'max_length', 'Ensure this field has no more than 100 characters.'));
      const has = (text: string | null | undefined) => !!text && text.toLowerCase().includes(q.toLowerCase());
      if (q) jobs = jobs.filter((j) => has(j.job_number) || has(j.estimate.job_name) || has(this.clientName(g.id, j)) || has(j.estimate.client_name));
    }
    jobs.sort((a, b) => (a.opened_at < b.opened_at ? 1 : a.opened_at > b.opened_at ? -1 : a.id < b.id ? 1 : -1));
    const raw = String(params?.page ?? 1);
    const page = /^\d+$/.test(raw) ? Number(raw) : NaN;
    const size = Math.min(Number(params?.page_size ?? 50), 200);
    const pages = Math.max(1, Math.ceil(jobs.length / size));
    if (!(page >= 1) || page > pages) return { status: 404, data: { detail: 'Invalid page.' } };
    return {
      status: 200,
      data: {
        count: jobs.length,
        next: page < pages ? `http://testserver/api/accounting/construction/jobs/?page=${page + 1}&page_size=${size}` : null,
        previous: page > 1 ? `http://testserver/api/accounting/construction/jobs/?page=${page - 1}&page_size=${size}` : null,
        results: jobs.slice((page - 1) * size, page * size).map((j) => this.ownerRow(g.id, j)),
      },
    };
  }

  // ── PATCH jobs/<id>/ (job_service.update_job) ──────────────────────────────
  patch(orgId: string, o: StubOrg, job: StubJob, b: Body): Answer {
    const problems = unknownKeys(b, this.scheduled ? [...PATCH_KEYS, 'seen'] : PATCH_KEYS);
    for (const k of ['crew_id', 'foreman_id', 'superintendent_id', 'project_manager_id']) uuidProblem(b, k, problems);
    dayProblem(b, 'start_date', problems, false, false);
    dayProblem(b, 'finish_date', problems);
    if ('client_po' in b && clean(b.client_po).length > 64) problems.push(bodyProblem('client_po', 'max_length', 'Ensure this field has no more than 64 characters.'));
    if (!problems.length && Object.keys(b).length === 0) problems.push(bodyProblem('', 'invalid', 'Send at least one field.'));
    if (problems.length) return invalidBody(problems);
    if (job.status === 'undone') return refusal(409, 'job_undone', WORDS.job_undone);
    if ('seen' in b && b.seen !== this.seenOf(job))
      return {
        status: 409,
        data: {
          code: 'schedule_moved_on', detail: 'Someone changed this in the meantime. Nothing was stored.', bookings: [],
          jobs: [{ id: job.id, job_number: job.job_number, job_name: job.estimate.job_name, start_date: job.start_date, finish_date: job.finish_date, status: job.status, closed_on: job.closed_on, seen: this.seenOf(job) }],
        },
      };
    const out: Problem[] = [];
    const people = this.people(o, b, out, job);
    const start = 'start_date' in b ? (b.start_date as string) : job.start_date;
    const finish = 'finish_date' in b ? (b.finish_date as string | null) : job.finish_date;
    if (finish && start && finish < start) out.push(jobProblem('finish_date', 'before_start', 'The finish date may not be before the start date.'));
    if (out.length) return invalidJob(out);
    if ('crew' in people) job.crew_id = people.crew ?? null;
    if ('foreman' in people) job.foreman_id = people.foreman ?? null;
    if ('superintendent' in people) job.superintendent_id = people.superintendent ?? null;
    if ('project_manager' in people) job.project_manager_id = people.project_manager ?? null;
    if ('pm_sees_prices' in b) job.pm_sees_prices = !!b.pm_sees_prices;
    job.start_date = start;
    job.finish_date = finish;
    if ('client_po' in b) job.client_po = clean(b.client_po);
    return { status: 200, data: this.ownerJob(orgId, job) };
  }

  // ── POST jobs/<id>/undo|close|reopen|email/ ────────────────────────────────
  action(jobId: string, act: string, b: Body): Answer {
    const g = this.gate();
    if ('status' in g) return g;
    const d = this.of(g.id);
    // The per-job e-mail throttle runs before the gate's 404 (choice 11 of con4).
    if (act === 'email' && d.emails.filter((x) => x.jobId === jobId && x.kind === 'resent').length >= 6) return { status: 429, data: { detail: WORDS.throttled } };
    const problems = unknownKeys(b, act === 'close' ? CLOSE_KEYS : []);
    if (act === 'close') {
      if (!('reason' in b)) problems.push(bodyProblem('reason', 'required', 'This field is required.'));
      else if (!['finished', 'cancelled'].includes(b.reason as string)) problems.push(bodyProblem('reason', 'invalid_choice', 'Not a valid choice.'));
      dayProblem(b, 'closed_on', problems, true, false);
      if ('note' in b && String(b.note).length > 300) problems.push(bodyProblem('note', 'max_length', 'Ensure this field has no more than 300 characters.'));
    }
    if (problems.length) return invalidBody(problems);
    const job = d.jobs.find((j) => j.id === jobId);
    if (!job) return notFound();
    const answer = (extra: Body = {}): Answer => ({ status: 200, data: { ...this.ownerJob(g.id, job), ...extra } });
    if (job.status === 'undone') return refusal(409, 'job_undone', WORDS.job_undone);
    if (act === 'email') {
      const planned = this.plan(g.id, job);
      if (planned.mail) d.emails.push({ jobId: job.id, kind: 'resent', ...planned.mail });
      return answer({ email: planned.answer });
    }
    if (act === 'reopen') {
      if (job.status !== 'closed') return refusal(409, 'job_not_closed', WORDS.job_not_closed);
      job.status = 'open';
      job.close_reason = '';
      job.closed_on = null;
      job.close_note = '';
      job.closed_at = null;
      job.project.status = 'active';
      return answer();
    }
    if (job.status !== 'open') return refusal(409, 'job_not_open', WORDS.job_not_open);
    if (act === 'undo') {
      const found = d.carried[job.id] ?? [];
      if (found.length) return refusal(409, 'job_carries_something', WORDS.job_carries_something, { found });
      job.status = 'undone';
      job.undone_at = this.now;
      job.version.status = 'current';
      job.estimate.result = 'pending';
      job.estimate.no_bid = false;
      job.estimate.result_at = null;
      // AM-585 A 1: a typed name gives back the link the acceptance wrote.
      if (this.contT && job.estimate.client_name) job.estimate.client_id = null;
      job.project.status = 'archived';
      return answer();
    }
    // close
    const day = b.closed_on as string;
    if (!(job.start_date <= day && day <= this.cs.today)) return invalidJob([jobProblem('closed_on', 'out_of_range', 'The day is from the start of the job to today.')]);
    const open = d.open[job.id] ?? [];
    if (open.length && !b.confirm_open) return refusal(409, 'open_items', WORDS.open_items, { open });
    job.status = 'closed';
    job.close_reason = b.reason as string;
    job.closed_on = day;
    job.close_note = String(b.note ?? '');
    job.closed_at = this.now;
    job.project.status = 'completed';
    return answer();
  }
}

// Stand-in of CON-7b's routes for the screens' tests (CON-7U): the progress
// invoice's preview and draft (construction/progress_invoice_service.py on
// con/con7b-progress-invoice 4f1a065), with AM-553's three keys (commit 4:
// items[].left, items[].in_draft, the one job's foreman_link) unless a test
// takes them away (`keys = false`, the server before commit 4); and the
// books' side: a draft read, a draft deleted, a project read.
//
// CON-6R (AM-556 D, E; CON-7C's report wins where a key differs): the body of
// the draft takes `seen` [{job_item_id, billed}]; an item whose billed is
// another now: 409 job_moved_on with the items, nothing made (with `replaces`,
// billed without that draft; a client_key that already made an invoice answers
// before `seen` is asked; `seen` is no part of the key's digest). A closed
// job's preview answers 200 with the figures, job_status "closed" and proposed
// 0 everywhere; making stays 409 job_not_open.
//
// The arithmetic here is the stand-in's own, to make the answers a server
// would give; the screens never do any of it.
import type { Answer } from './constructionStub';
import type { JobsStub, StubJob } from './jobsStub';
import type { ReportsStub } from './reportsStub';

type Body = Record<string, unknown>;
const refusal = (status: number, code: string, detail: string, extra: Body = {}): Answer => ({ status, data: { code, detail, ...extra } });
const notFound = () => refusal(404, 'not_found', 'Not found.');

// progress_invoice_service.WORDS, as the server says them.
export const PI_WORDS = {
  job_not_open: 'Only an open job is invoiced. Reopen it first.',
  job_moved_on: 'Another invoice of this job was made meanwhile. Look at the numbers again.',
  job_undone: 'This acceptance was undone; the job keeps only its number.',
  over_contract: 'This is more than the contract has left. A change order may be needed.',
  nothing_to_invoice: 'Nothing to invoice.',
  revenue_account_missing: 'No revenue account is active. Add one, or make one active again, in Settings, Chart of accounts.',
  not_a_draft: 'This invoice is no longer a draft. Make a new progress invoice instead.',
  client_key_used: 'This request was already used for another invoice. Reload the page.',
  holdback_too_high: 'The books take a holdback below 100%. This job holds back 100%.',
  invalid_invoice: 'The body has problems. Nothing was stored.',
  progress_invoice: (number: string) => `This invoice was made from job ${number}. Change the quantities on the job's page.`,
  only_drafts_deleted: 'Only draft invoices can be deleted.',
  owner_only: 'Only the organization owner can use construction setup.',
};
const PREVIEW_KEYS = ['quantities', 'issue_date', 'replaces'];
const INVOICE_KEYS = [...PREVIEW_KEYS, 'client_key', 'account', 'notes', 'confirm_over', 'seen'];

export interface BooksInvoice {
  id: string;
  kind: 'invoice' | 'credit_note';
  status: 'draft' | 'issued' | 'sent' | 'partial' | 'paid' | 'voided';
  invoice_number: number | null;
  issue_date: string | null;
  due_date: string | null;
  payment_terms: string;
  counterparty: string;
  project_id: string | null;
  project_name: string | null;
  holdback_percent: string;
  notes: string;
  lines: { id: string; position: number; description: string; quantity: string; unit_price: string; account: string; account_code: string; account_name: string; tax_treatment: string; tax_rate: null; tax_amount: null }[];
  by_hand?: boolean;
}
export interface Header {
  id: string;
  job_id: string;
  number: number;
  invoice_id: string | null;
  client_key: string;
  digest: string;
  lines: { job_item_id: string; quantity: number }[];
}
interface ProgressOrg {
  headers: Header[];
  invoices: BooksInvoice[];
  seq: number;
  revenueAccounts: number;
  creditNote: Record<string, boolean>;
}

let n = 0;
const uid = (p: string) => `${p.padEnd(8, '0').slice(0, 8)}-0000-4000-8000-${String(++n).padStart(12, '0')}`;
const q3 = (x: number) => x.toFixed(3);
const cents = (x: number) => Math.round(x * 100 + Number.EPSILON * 100) / 100;
const q2 = (x: number) => cents(x).toFixed(2);
const STANDING = ['draft', 'issued', 'sent', 'partial', 'paid'];

export class ProgressStub {
  data: Record<string, ProgressOrg> = {};
  // AM-553 A: the three keys of commit 4. false: the server before it.
  keys = true;
  // The company's day (business_date) when the body names none.
  today = '2026-12-30';
  // The GST rate the books would find for the client.
  rate = 0.05;
  // A tax problem the books' engine would raise (a US company), or null.
  taxProblem: { code: string; detail: string } | null = null;
  // Every request this stand-in answered: [method, path, body].
  calls: [string, string, unknown][] = [];

  constructor(
    public js: JobsStub,
    public rs: ReportsStub,
    private activeOrg: () => string | null,
  ) {}

  of(orgId: string): ProgressOrg {
    if (!this.data[orgId]) this.data[orgId] = { headers: [], invoices: [], seq: 1000, revenueAccounts: 1, creditNote: {} };
    return this.data[orgId];
  }

  private gate(roles: string[] = ['owner']) {
    return this.js.es.gate(roles);
  }

  // ── The rows (C) ───────────────────────────────────────────────────────────
  billed(orgId: string, job: StubJob, exclude?: string) {
    const d = this.of(orgId);
    const out: Record<string, { q: number; a: number }> = {};
    for (const h of d.headers) {
      if (h.job_id !== job.id || h.id === exclude || !h.invoice_id) continue;
      const inv = d.invoices.find((i) => i.id === h.invoice_id);
      if (!inv || !STANDING.includes(inv.status)) continue;
      for (const l of h.lines) {
        const item = job.items.find((i) => String(i.id) === l.job_item_id)!;
        const o = (out[l.job_item_id] ??= { q: 0, a: 0 });
        o.q += l.quantity;
        o.a += cents(l.quantity * Number(item.unit_price));
      }
    }
    return out;
  }

  rows(orgId: string, job: StubJob, quantities: { job_item_id: string; quantity: string }[] | null, replaced?: Header, closed = false) {
    const reported = this.rs.reportedToDate(orgId, job.id);
    const billed = this.billed(orgId, job, replaced?.id);
    const given = quantities ? Object.fromEntries(quantities.map((r) => [r.job_item_id, Number(r.quantity)])) : null;
    return job.items.map((item) => {
      const id = String(item.id);
      const contract = Number(item.quantity);
      const b = billed[id] ?? { q: 0, a: 0 };
      const done = reported[id] ?? 0;
      const proposed = closed ? 0 : Math.max(0, Math.min(done - b.q, contract - b.q));
      const thisQ = given === null ? proposed : given[id] ?? 0;
      return { item, id, contract, reported: done, billed: b.q, billedAmount: b.a, proposed, this: thisQ, amount: cents(thisQ * Number(item.unit_price)), left: contract - b.q };
    });
  }

  private header(orgId: string, job: StubJob, invoiceId: unknown): Header | Answer {
    const d = this.of(orgId);
    const h = d.headers.find((x) => x.job_id === job.id && x.invoice_id === invoiceId);
    if (!h) return notFound();
    const inv = d.invoices.find((i) => i.id === invoiceId);
    if (!inv || inv.status !== 'draft') return refusal(409, 'not_a_draft', PI_WORDS.not_a_draft);
    return h;
  }

  private unknownKeys(b: Body, keys: string[]): Answer | null {
    const unknown = Object.keys(b).filter((k) => !keys.includes(k)).sort();
    if (!unknown.length) return null;
    return refusal(400, 'invalid_invoice', PI_WORDS.invalid_invoice, { problems: unknown.map((k) => ({ place: 'body', field: k, code: 'invalid', detail: 'Not a field of this body.' })) });
  }

  private checkJob(job: StubJob): Answer | null {
    if (job.status === 'undone') return refusal(409, 'job_undone', PI_WORDS.job_undone);
    if (job.status !== 'open') return refusal(409, 'job_not_open', PI_WORDS.job_not_open);
    if (Number(job.holdback_percent) >= 100) return refusal(409, 'holdback_too_high', PI_WORDS.holdback_too_high);
    return null;
  }

  private quantityProblems(job: StubJob, quantities: unknown): Answer | null {
    if (quantities == null) return null;
    const problems: Body[] = [];
    const seen = new Set<string>();
    (quantities as { job_item_id: string; quantity: string }[]).forEach((r, i) => {
      const place = `quantities ${i + 1}`;
      if (!/^\d{1,8}(\.\d{1,3})?$/.test(String(r.quantity))) problems.push({ place, field: 'quantity', code: 'invalid', detail: 'Not valid.' });
      else if (!job.items.some((it) => String(it.id) === r.job_item_id)) problems.push({ place, field: 'job_item_id', code: 'not_found', detail: 'Not found.' });
      else if (seen.has(r.job_item_id)) problems.push({ place, field: 'job_item_id', code: 'twice', detail: 'This item is named twice.' });
      seen.add(r.job_item_id);
    });
    return problems.length ? refusal(400, 'invalid_invoice', PI_WORDS.invalid_invoice, { problems }) : null;
  }

  creditStands(orgId: string, job: StubJob) {
    return !!this.of(orgId).creditNote[job.id];
  }

  earlier(orgId: string, job: StubJob) {
    const d = this.of(orgId);
    return d.headers
      .filter((h) => h.job_id === job.id)
      .sort((a, b) => a.number - b.number)
      .map((h) => {
        const inv = h.invoice_id ? d.invoices.find((i) => i.id === h.invoice_id) : undefined;
        const work = h.lines.reduce((s, l) => s + cents(l.quantity * Number(job.items.find((i) => String(i.id) === l.job_item_id)!.unit_price)), 0);
        return {
          number: h.number,
          invoice_id: inv ? inv.id : null,
          invoice_number: inv ? inv.invoice_number : null,
          date: inv ? inv.issue_date : null,
          state: inv ? inv.status : 'deleted',
          amount: inv ? q2(work) : null,
        };
      });
  }

  byHand(orgId: string, job: StubJob) {
    const list = this.of(orgId).invoices.filter((i) => i.by_hand && i.project_id === job.project.id && STANDING.includes(i.status));
    const amount = list.reduce((s, i) => s + i.lines.reduce((t, l) => t + cents(Number(l.quantity) * Number(l.unit_price)), 0), 0);
    return { count: list.length, amount: q2(amount) };
  }

  preview(orgId: string, job: StubJob, b: Body): Answer {
    const closed = job.status === 'closed';
    const bad = closed ? null : this.checkJob(job);
    if (bad) return bad;
    let replaced: Header | undefined;
    if (b.replaces != null) {
      const h = this.header(orgId, job, b.replaces);
      if ('status' in h) return h;
      replaced = h;
    }
    const q = this.quantityProblems(job, b.quantities);
    if (q) return q;
    const rows = this.rows(orgId, job, (b.quantities as never) ?? null, replaced, closed);
    const work = rows.filter((r) => r.this > 0).reduce((s, r) => s + r.amount, 0);
    const percent = Number(job.holdback_percent);
    const holdback = cents((work * percent) / 100);
    const tax = cents(work * this.rate) - cents(holdback * this.rate);
    const over = rows.filter((r) => r.this > r.left + 1e-9);
    const answer: Body = {
      job_id: job.id, job_number: job.job_number, job_status: job.status, holdback_percent: Number(job.holdback_percent).toFixed(2), issue_date: (b.issue_date as string) || this.today,
      payment_terms: job.payment_days === 30 ? 'net_30' : job.payment_days === 15 ? 'net_15' : job.payment_days === 60 ? 'net_60' : '',
      items: rows.map((r) => ({
        job_item_id: r.id, position: r.item.position, description: r.item.description, unit: r.item.unit, unit_price: r.item.unit_price,
        contract: q3(r.contract), billed: q3(r.billed), reported: q3(r.reported), proposed: q3(r.proposed), this: q3(r.this), amount: q2(r.amount),
        over: r.this > r.left + 1e-9, rounding: null,
        ...(this.keys ? { left: q3(Math.max(0, r.left)), in_draft: replaced ? q3(replaced.lines.find((l) => l.job_item_id === r.id)?.quantity ?? 0) : null } : {}),
      })),
      work: q2(work),
      ...(this.taxProblem
        ? { holdback: null, tax_now: null, due_now: null, tax_problem: this.taxProblem }
        : { holdback: q2(holdback), tax_now: q2(tax), due_now: q2(work - holdback + tax), tax_problem: null }),
      over_contract: over.length > 0, may_confirm: over.length > 0 && this.creditStands(orgId, job),
      earlier: this.earlier(orgId, job), by_hand: this.byHand(orgId, job),
      invoiced_total: q2(rows.reduce((s, r) => s + r.billedAmount, 0)),
      left_total: q2(rows.reduce((s, r) => s + cents(Math.max(0, r.left) * Number(r.item.unit_price)), 0)),
      proposed_total: q2(rows.reduce((s, r) => s + cents(r.proposed * Number(r.item.unit_price)), 0)),
    };
    if (![15, 30, 60].includes(job.payment_days)) answer.payment_days_without_term = job.payment_days;
    if (job.contract_amount !== job.items_total) Object.assign(answer, { contract_amount: job.contract_amount, items_total: job.items_total });
    return { status: 200, data: answer };
  }

  make(orgId: string, job: StubJob, b: Body): Answer {
    const d = this.of(orgId);
    if (!b.client_key) return refusal(400, 'invalid_invoice', PI_WORDS.invalid_invoice, { problems: [{ place: 'body', field: 'client_key', code: 'required', detail: 'This field is required.' }] });
    const digest = JSON.stringify({ job: job.id, q: b.quantities ?? null, r: b.replaces ?? null, a: b.account ?? null, n: b.notes ?? null, i: b.issue_date ?? null, c: !!b.confirm_over });
    const pressed = d.headers.find((h) => h.client_key === b.client_key);
    if (pressed) {
      if (pressed.digest !== digest || pressed.job_id !== job.id) return refusal(409, 'client_key_used', PI_WORDS.client_key_used);
      return { status: 200, data: this.madeAnswer(orgId, pressed, false, false, job) };
    }
    const bad = this.checkJob(job);
    if (bad) return bad;
    let replaced: Header | undefined;
    if (b.replaces != null) {
      const h = this.header(orgId, job, b.replaces);
      if ('status' in h) return h;
      replaced = h;
    }
    if (Array.isArray(b.seen)) {
      const now = this.rows(orgId, job, null, replaced);
      const moved = (b.seen as { job_item_id: string; billed: string }[]).filter((s) => {
        const r = now.find((x) => x.id === s.job_item_id);
        return !r || Number(s.billed) !== r.billed;
      });
      if (moved.length) {
        return refusal(409, 'job_moved_on', PI_WORDS.job_moved_on, {
          items: moved.map((s) => {
            const r = now.find((x) => x.id === s.job_item_id);
            return { job_item_id: s.job_item_id, seen: s.billed, billed: r ? q3(r.billed) : null };
          }),
        });
      }
    }
    if (d.revenueAccounts <= 0) return refusal(409, 'revenue_account_missing', PI_WORDS.revenue_account_missing);
    const q = this.quantityProblems(job, b.quantities);
    if (q) return q;
    const rows = this.rows(orgId, job, (b.quantities as never) ?? null, replaced);
    const over = rows.filter((r) => r.this > r.left + 1e-9);
    if (over.length && !(b.confirm_over && this.creditStands(orgId, job))) {
      return refusal(409, 'over_contract', PI_WORDS.over_contract, {
        items: over.map((r) => ({ job_item_id: r.id, position: r.item.position, description: r.item.description, contract: q3(r.contract), billed: q3(r.billed), left: q3(Math.max(0, r.left)), asked: q3(r.this) })),
        may_confirm: this.creditStands(orgId, job),
      });
    }
    const billed = rows.filter((r) => r.this > 0);
    if (!billed.length) return refusal(400, 'nothing_to_invoice', PI_WORDS.nothing_to_invoice);
    const lines = billed.map((r, i) => ({
      id: uid('11ne'), position: i, description: `${r.item.description} (${r.item.unit}). To date ${+(r.billed + r.this).toFixed(3)} of ${+r.contract.toFixed(3)}.`,
      quantity: r.this.toFixed(4), unit_price: String(r.item.unit_price), account: 'acc00000-0000-4000-8000-000000004000', account_code: '4000', account_name: 'Contract revenue',
      tax_treatment: 'taxable', tax_rate: null, tax_amount: null,
    }));
    if (replaced) {
      replaced.lines = billed.map((r) => ({ job_item_id: r.id, quantity: r.this }));
      const inv = d.invoices.find((i) => i.id === replaced!.invoice_id)!;
      inv.lines = lines;
      if (b.notes != null) inv.notes = String(b.notes);
      if (b.issue_date != null) inv.issue_date = String(b.issue_date);
      return { status: 200, data: this.madeAnswer(orgId, replaced, false, true, job) };
    }
    const number = d.headers.filter((h) => h.job_id === job.id).reduce((m, h) => Math.max(m, h.number), 0) + 1;
    const inv: BooksInvoice = {
      id: uid('1nv0'), kind: 'invoice', status: 'draft', invoice_number: null, issue_date: (b.issue_date as string) ?? null, due_date: null,
      payment_terms: job.payment_days === 30 ? 'net_30' : '', counterparty: job.project.customer_id ?? '', project_id: job.project.id, project_name: job.project.name,
      holdback_percent: Number(job.holdback_percent).toFixed(2), notes: b.notes != null ? String(b.notes) : `Progress invoice ${number}.${job.client_po ? ` PO ${job.client_po}.` : ''}`, lines,
    };
    d.invoices.push(inv);
    const h: Header = { id: uid('9r0g'), job_id: job.id, number, invoice_id: inv.id, client_key: String(b.client_key), digest, lines: billed.map((r) => ({ job_item_id: r.id, quantity: r.this })) };
    d.headers.push(h);
    return { status: 201, data: this.madeAnswer(orgId, h, true, false, job) };
  }

  madeAnswer(orgId: string, h: Header, created: boolean, changed: boolean, job: StubJob) {
    const inv = h.invoice_id ? this.of(orgId).invoices.find((i) => i.id === h.invoice_id) : undefined;
    return {
      id: inv ? inv.id : null, progress_invoice_id: h.id, number: h.number, job_id: h.job_id, state: inv ? inv.status : 'deleted', created, changed,
      ...(![15, 30, 60].includes(job.payment_days) ? { payment_days_without_term: job.payment_days } : {}),
    };
  }

  // The books issue a draft (what another tab or the books' page does).
  issue(orgId: string, invoiceId: string, status: BooksInvoice['status'] = 'issued') {
    const d = this.of(orgId);
    const inv = d.invoices.find((i) => i.id === invoiceId)!;
    inv.status = status;
    d.seq += 1;
    inv.invoice_number = d.seq;
    inv.issue_date = inv.issue_date ?? this.today;
  }

  // An invoice of the project made by hand in the books.
  seedByHand(orgId: string, job: StubJob, amount: string) {
    this.of(orgId).invoices.push({
      id: uid('b0ok'), kind: 'invoice', status: 'issued', invoice_number: ++this.of(orgId).seq, issue_date: this.today, due_date: null, payment_terms: '',
      counterparty: job.project.customer_id ?? '', project_id: job.project.id, project_name: job.project.name, holdback_percent: '0.00', notes: '', by_hand: true,
      lines: [{ id: uid('11ne'), position: 0, description: 'By hand', quantity: '1.0000', unit_price: amount, account: 'a', account_code: '4000', account_name: 'Contract revenue', tax_treatment: 'taxable', tax_rate: null, tax_amount: null }],
    });
  }

  booksRead(inv: BooksInvoice) {
    return {
      id: inv.id, kind: inv.kind, counterparty: inv.counterparty, related_invoice: null, status: inv.status, invoice_number: inv.invoice_number,
      issue_date: inv.issue_date, due_date: inv.due_date, payment_terms: inv.payment_terms, currency: 'CAD', subtotal: null, tax_total: null, total: null,
      payment_instructions: '', notes: inv.notes, journal_entry: null, created_at: '2026-12-30T17:00:00Z', updated_at: '2026-12-30T17:00:00Z',
      lines: inv.lines, payments: [], is_overdue: false, project_id: inv.project_id, project_name: inv.project_name, holdback_percent: inv.holdback_percent,
      holdback_amount: null, holdback_tax_deferred: null, holdback_tax_timing: '', holdback_held: '0.00', holdback_released_by: null,
    };
  }

  // ── The routes ─────────────────────────────────────────────────────────────
  handle(method: string, url: string, body?: unknown): Answer | null {
    const path = url.replace(/^\/api\/accounting/, '').replace(/\?.*$/, '');
    const b = (body ?? {}) as Body;
    let m: RegExpMatchArray | null;
    if ((m = path.match(/^\/construction\/jobs\/([^/]+)\/progress-invoice\/(preview\/)?$/)) && method === 'POST') {
      this.calls.push([method, path, body]);
      const g = this.gate(['owner']);
      if ('status' in g) return g;
      const job = this.js.of(g.id).jobs.find((j) => j.id === m![1]);
      if (!job) return notFound();
      const unknown = this.unknownKeys(b, m[2] ? PREVIEW_KEYS : INVOICE_KEYS);
      if (unknown) return unknown;
      return m[2] ? this.preview(g.id, job, b) : this.make(g.id, job, b);
    }
    if ((m = path.match(/^\/sales-invoices\/([^/]+)\/$/)) && (method === 'GET' || method === 'DELETE')) {
      this.calls.push([method, path, body]);
      const orgId = this.activeOrg() ?? Object.keys(this.data)[0];
      const d = this.of(orgId);
      const inv = d.invoices.find((i) => i.id === m![1]);
      if (!inv) return { status: 404, data: { detail: 'Not found.' } };
      if (method === 'GET') return { status: 200, data: this.booksRead(inv) };
      if (inv.status !== 'draft') return { status: 400, data: { detail: PI_WORDS.only_drafts_deleted } };
      d.invoices = d.invoices.filter((i) => i !== inv);
      const h = d.headers.find((x) => x.invoice_id === inv.id);
      if (h) {
        h.invoice_id = null;
        h.lines = [];
      }
      return { status: 204, data: '' };
    }
    // The user's role in the business (the books' page asks it for its buttons).
    if (path === '/me/' && method === 'GET') {
      const g = this.gate(['owner']);
      return { status: 200, data: { role: 'status' in g ? 'accountant' : 'owner' } };
    }
    // The accounts of the books (the revenue account picker, asked only after the server named `account`).
    if (path === '/accounts/' && method === 'GET') {
      this.calls.push([method, path, body]);
      const orgId = this.activeOrg() ?? Object.keys(this.data)[0];
      const results = [
        { id: 'acc00000-0000-4000-8000-000000004000', org_id: orgId, code: '4000', name: 'Contract revenue', type: 'revenue', is_active: true },
        { id: 'acc00000-0000-4000-8000-000000004100', org_id: orgId, code: '4100', name: 'Change orders', type: 'revenue', is_active: true },
        { id: 'acc00000-0000-4000-8000-000000001000', org_id: orgId, code: '1000', name: 'Bank', type: 'asset', is_active: true },
      ];
      return { status: 200, data: { count: results.length, next: null, previous: null, results } };
    }
    if ((m = path.match(/^\/projects\/([^/]{36})\/$/)) && method === 'GET') {
      this.calls.push([method, path, body]);
      const orgId = this.activeOrg() ?? Object.keys(this.data)[0];
      const p = this.js.of(orgId).projects.find((x) => x.id === m![1]);
      return p ? { status: 200, data: this.js.projectRow(orgId, p) } : { status: 404, data: { detail: 'Not found.' } };
    }
    return null;
  }
}

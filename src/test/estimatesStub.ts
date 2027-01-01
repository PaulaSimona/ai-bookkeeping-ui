// A stand-in for the estimate routes of construction (CON-3U tests and
// pictures only). Its answers, codes and words are copied from the backend,
// origin/con/con3-excel dfe127c: construction/estimate_views.py (the list,
// the summary, the header, the result), estimate_serializers.py (the shapes),
// estimate_service.py (create, result_word, won_needs_a_version),
// template_views.py / template_writer.py (the Excel file and its refusals),
// and the real answers of Maple St in con2_report.md and con3_report.md
// (mapleAnswers.json, extracted verbatim).
//
// It shares the businesses, the gate's facts, the people and the settings
// with ConstructionStub (CON-1's stand-in): a request is answered from the
// business active when it is SENT.
import { ConstructionStub, type Answer, type StubOrg } from './constructionStub';
import maple from './estimates/mapleAnswers.json';

type Body = Record<string, unknown>;
export type Result = 'pending' | 'won' | 'lost' | 'did_not_bid';

export interface StubVersion {
  version_no: number;
  status: 'current' | 'replaced' | 'accepted';
  source: 'upload' | 'screen';
  change_note: string;
  estimate_date: string;
  created_at: string;
  // version_answer as the server reads it back (numbers are the server's).
  answer: Record<string, any>;
  // client_page rows, oldest first; the newest counts (B-11).
  pages: { words_confirmed: boolean; document: Record<string, any> }[];
}

// CON-3E (AM-567 A 4, A 7): one e-mail of an estimate, as the answer gives it.
export interface StubEmail {
  version_no: number;
  to: string;
  status: 'queued' | 'sent' | 'failed';
  created_at: string;
}

export interface StubEstimate {
  id: string;
  number: string;
  job_name: string;
  client_id: string | null;
  client_name: string;
  client_contact: string;
  site_address: string;
  estimator_id: string | null;
  result: 'pending' | 'won' | 'lost';
  no_bid: boolean;
  result_at: string | null;
  created_at: string;
  versions: StubVersion[];
  // Newest first.
  emails?: StubEmail[];
}

export interface StubClient {
  id: string;
  name: string;
  is_client: boolean;
  archived: boolean;
  email?: string;
}

export interface EstimatesOrg {
  estimates: StubEstimate[];
  clients: StubClient[];
  seq: number;
  // template_writer: 409 list_too_long for the next template of this business.
  listTooLong: string | null;
  // upload_service: the uploads of this business, and the files kept as a version
  // (the real server keys them by the bytes' sha256; the stand-in by name and size).
  uploads: StubUpload[];
  kept: Record<string, number>;
  // client_terms: the three columns as written ('' = the default) and the confirmation.
  terms: { taxes: string; extra_work: string; acceptance: string; confirmed_at: string | null };
  // client_page.cannot_print for every page of this business (the font's misses).
  cannotPrint: string[];
  // CON-3E: the server knows the e-mail of an estimate (its two keys and its
  // route). Not set: an older server, as before CON-3E.
  mail?: boolean;
  // The time of the next e-mail (the server's clock, UTC).
  mailNow?: string;
}

export interface StubUpload {
  id: string;
  state: 'waiting' | 'done' | 'refused' | 'expired';
  file_name: string;
  key: string;
  estimate: StubEstimate | null;
  version: StubVersion | null;
  questions: Record<string, any>[];
  recipe: Record<string, any>;
  extras: Record<string, any>;
  created_at: string;
}

export const MAPLE = maple as Record<string, any>;

let counter = 0;
export const estId = (prefix: string) => {
  counter += 1;
  const n = counter.toString(16).padStart(12, '0');
  return `${prefix.padEnd(8, '0').slice(0, 8)}-0000-4000-8000-${n}`;
};

// template_layout: the rows of the file (items 17–31, lines 7–56, materials 7–66, indirect 35–39).
export const VERSION_ROOM = { items: 15, lines: 50, materials: 60, indirect: 5 };
const refusal = (status: number, code: string, detail: string): Answer => ({ status, data: { code, detail } });
const notFound = () => refusal(404, 'not_found', 'Not found.');
const money = (v: string) => Number(v).toFixed(2);
const clean = (raw: unknown) => (typeof raw === 'string' ? raw.replace(/\s+/gu, ' ').trim() : '');

export const RESULT_FILTERS: Record<Result, (e: StubEstimate) => boolean> = {
  pending: (e) => e.result === 'pending',
  won: (e) => e.result === 'won',
  lost: (e) => e.result === 'lost' && !e.no_bid,
  did_not_bid: (e) => e.result === 'lost' && e.no_bid,
};
const resultWord = (e: StubEstimate): Result => (e.result === 'lost' && e.no_bid ? 'did_not_bid' : e.result);

export class EstimatesStub {
  data: Record<string, EstimatesOrg> = {};
  // Every request, in order: [method, path, body or params, org].
  calls: [string, string, unknown, string | null][] = [];

  constructor(
    public cs: ConstructionStub,
    private activeOrg: () => string | null,
  ) {}

  of(orgId: string): EstimatesOrg {
    if (!this.data[orgId]) this.data[orgId] = { estimates: [], clients: [], seq: 0, listTooLong: null, uploads: [], kept: {}, terms: { taxes: '', extra_work: '', acceptance: '', confirmed_at: null }, cannotPrint: [] };
    return this.data[orgId];
  }

  // permissions.resolve_membership, then gates.gate in its order.
  gate(roles: string[] = ['owner']): { org: StubOrg; id: string } | Answer {
    const id = this.activeOrg();
    if (id && !this.cs.orgs[id]) return { status: 404, data: { detail: 'Organization not found.' } };
    const all = Object.keys(this.cs.orgs);
    if (!id && all.length > 1) return { status: 400, data: { detail: 'Organization context required.' } };
    const key = id ?? all[0];
    const o = key ? this.cs.orgs[key] : undefined;
    if (!o) return { status: 403, data: { detail: 'No active organization membership found.' } };
    if (!o.tier2) return { status: 403, data: { detail: 'Not available on your plan.' } };
    if (!(o.settings?.available && o.settings?.enabled && o.projectsOn)) {
      return { status: 403, data: { code: 'construction_off', detail: 'Construction is not switched on for this business.' } };
    }
    if (!roles.includes(o.role)) {
      if (roles.includes('accountant')) return { status: 403, data: { detail: 'Your role cannot read this.' } };
      return { status: 403, data: { detail: 'Only the organization owner can use construction setup.' } };
    }
    return { org: o, id: key };
  }

  private page<T>(rows: T[], params: Body | undefined, path: string): Answer {
    const raw = String(params?.page ?? 1);
    const page = /^\d+$/.test(raw) ? Number(raw) : NaN;
    const size = Math.min(Number(params?.page_size ?? 50), 200);
    const pages = Math.max(1, Math.ceil(rows.length / size));
    if (!(page >= 1) || page > pages) return { status: 404, data: { detail: 'Invalid page.' } };
    return {
      status: 200,
      data: {
        count: rows.length,
        next: page < pages ? `http://testserver${path}?page=${page + 1}&page_size=${size}` : null,
        previous: page > 1 ? `http://testserver${path}?page=${page - 1}&page_size=${size}` : null,
        results: rows.slice((page - 1) * size, page * size),
      },
    };
  }

  // estimate_serializers.estimate_row / estimate_answer
  visible(e: StubEstimate) {
    return [...e.versions].sort((a, b) => b.version_no - a.version_no).find((v) => v.status === 'current' || v.status === 'accepted') ?? null;
  }
  row(e: StubEstimate) {
    const v = this.visible(e);
    return {
      id: e.id, number: e.number, job_name: e.job_name, client_name: this.clientLabel(e), result: resultWord(e),
      current_version: v ? v.version_no : null, contract_amount: v ? money(v.answer.contract_amount) : null, created_at: e.created_at,
    };
  }
  clientLabel(e: StubEstimate) {
    if (e.client_name) return e.client_name;
    const orgId = this.activeOrg() ?? Object.keys(this.cs.orgs)[0];
    return e.client_id ? this.of(orgId).clients.find((c) => c.id === e.client_id)?.name ?? '' : '';
  }
  answer(e: StubEstimate) {
    const current = [...e.versions].sort((a, b) => a.version_no - b.version_no).find((v) => v.status === 'current' || v.status === 'accepted') ?? null;
    const orgId = this.activeOrg() ?? Object.keys(this.cs.orgs)[0];
    const person = e.estimator_id ? this.cs.orgs[orgId]?.persons.find((p) => p.id === e.estimator_id) : undefined;
    return {
      id: e.id, number: e.number, job_name: e.job_name, client_id: e.client_id, client_name: e.client_name,
      client_contact: e.client_contact, site_address: e.site_address, estimator_id: e.estimator_id,
      estimator_name: person ? person.full_name : '', result: resultWord(e), result_at: e.result_at, created_at: e.created_at,
      current_version: current ? current.version_no : null,
      price_valid_until: current ? current.answer.price_valid_until : null,
      versions: [...e.versions].sort((a, b) => a.version_no - b.version_no).map((v) => ({
        version_no: v.version_no, status: v.status, source: v.source, change_note: v.change_note,
        estimate_date: v.estimate_date, contract_amount: money(v.answer.contract_amount), created_at: v.created_at,
      })),
      ...(this.of(orgId).mail
        ? { client_email: this.of(orgId).clients.find((c) => c.id === e.client_id)?.email ?? '', emails: (e.emails ?? []).slice(0, 20).map((m) => ({ ...m })) }
        : {}),
    };
  }

  // estimate_service.create_estimate (numbering EST-YY-NNN) and its body checks.
  private headerProblems(org: StubOrg, orgId: string, b: Body, partial: boolean) {
    const problems: { place: string; field: string; code: string; detail: string }[] = [];
    if (!partial || 'job_name' in b) {
      if (!('job_name' in b)) problems.push({ place: 'job_name', field: 'job_name', code: 'required', detail: 'This field is required.' });
      else if (!clean(b.job_name)) problems.push({ place: 'job_name', field: 'job_name', code: 'blank', detail: 'This field may not be blank.' });
      else if (clean(b.job_name).length > 200) problems.push({ place: 'job_name', field: 'job_name', code: 'max_length', detail: 'Ensure this field has no more than 200 characters.' });
    }
    if (b.client_id) {
      const c = this.of(orgId).clients.find((x) => x.id === b.client_id);
      if (!c || c.archived || !c.is_client) problems.push({ place: 'client_id', field: 'client_id', code: 'not_found', detail: 'Not found.' });
    }
    if (b.estimator_id) {
      const p = org.persons.find((x) => x.id === b.estimator_id);
      if (!p || !p.active || !p.office_roles.includes('estimator')) problems.push({ place: 'estimator_id', field: 'estimator_id', code: 'not_found', detail: 'Not found.' });
    }
    return problems;
  }

  createEstimate(orgId: string, b: Body): StubEstimate {
    const d = this.of(orgId);
    d.seq += 1;
    const yy = this.cs.today.slice(2, 4);
    const e: StubEstimate = {
      id: estId('e57'), number: `EST-${yy}-${String(d.seq).padStart(3, '0')}`, job_name: clean(b.job_name),
      client_id: (b.client_id as string) || null, client_name: clean(b.client_name), client_contact: clean(b.client_contact),
      site_address: clean(b.site_address), estimator_id: (b.estimator_id as string) || null, result: 'pending', no_bid: false,
      result_at: null, created_at: `${this.cs.today}T18:00:${String(d.seq % 60).padStart(2, '0')}.000000+00:00`, versions: [],
    };
    d.estimates.push(e);
    return e;
  }

  // estimate_service.store_version: the newest current one is replaced.
  storeVersion(e: StubEstimate, recipe: Record<string, any>, source: 'upload' | 'screen', note = ''): StubVersion {
    for (const v of e.versions) if (v.status === 'current') v.status = 'replaced';
    const no = e.versions.length + 1;
    const answer = { ...JSON.parse(JSON.stringify(recipe)), estimate_id: e.id, number: e.number, version_no: no, status: 'current', source, change_note: note };
    const v: StubVersion = {
      version_no: no, status: 'current', source, change_note: note, estimate_date: answer.estimate_date,
      created_at: `${this.cs.today}T19:0${no % 10}:00.000000+00:00`, answer, pages: [],
    };
    e.versions.push(v);
    const orgId = Object.keys(this.data).find((k) => this.data[k].estimates.includes(e));
    if (orgId) v.pages.push({ words_confirmed: !!this.of(orgId).terms.confirmed_at, document: this.pageOf(orgId, e, v) });
    return v;
  }

  find(orgId: string, id: string) {
    return this.of(orgId).estimates.find((e) => e.id === id) ?? null;
  }

  handle(method: string, url: string, body?: Body, params?: Body): Answer {
    this.calls.push([method, url, method === 'GET' ? params ?? {} : body ?? {}, this.activeOrg()]);
    const path = url.replace(/^\/api\/accounting\/construction/, '').replace(/\?.*$/, '');
    const b = body ?? {};
    let m: RegExpMatchArray | null;

    if (path === '/estimates/') {
      const g = this.gate();
      if ('status' in g) return g;
      const d = this.of(g.id);
      if (method === 'GET') {
        const word = params?.result as Result | undefined;
        if (word !== undefined && !(word in RESULT_FILTERS)) {
          return { status: 400, data: { code: 'invalid', detail: 'The filter has problems.', problems: [{ place: 'query', field: 'result', code: 'invalid_choice', detail: 'Not a valid choice.' }] } };
        }
        const rows = d.estimates
          .filter((e) => (word ? RESULT_FILTERS[word](e) : true))
          .sort((x, y) => (x.created_at < y.created_at ? 1 : x.created_at > y.created_at ? -1 : x.id < y.id ? 1 : -1))
          .map((e) => this.row(e));
        return this.page(rows, params, path);
      }
      if (method === 'POST') {
        const problems = this.headerProblems(g.org, g.id, b, false);
        if (problems.length) {
          const shape = problems.some((p) => p.code === 'not_found');
          return { status: 400, data: { code: shape && problems.every((p) => p.code === 'not_found') ? 'invalid_estimate' : 'invalid', detail: shape && problems.every((p) => p.code === 'not_found') ? 'The estimate has problems.' : 'The body has problems. Nothing was stored.', problems } };
        }
        return { status: 201, data: this.answer(this.createEstimate(g.id, b)) };
      }
    }

    if (path === '/estimates/summary/' && method === 'GET') {
      const g = this.gate();
      if ('status' in g) return g;
      const all = this.of(g.id).estimates;
      const counts = Object.fromEntries((Object.keys(RESULT_FILTERS) as Result[]).map((w) => [w, all.filter(RESULT_FILTERS[w]).length]));
      const decided = counts.won + counts.lost;
      return { status: 200, data: { total: all.length, ...counts, win_rate: decided ? (counts.won / decided).toFixed(4) : null } };
    }

    if (path === '/settings/client-terms/' || path === '/settings/client-terms/confirm/') return this.clientTerms(method, path, b);
    if ((m = path.match(/^\/estimates\/([^/]+)\/versions\/(\d+)\/client(\/|\.pdf)$/)) && method === 'GET') {
      // CLIENT_READERS: owner and accountant.
      const g = this.gate(['owner', 'accountant']);
      if ('status' in g) return g;
      const e = this.find(g.id, m[1]);
      const v = e?.versions.find((x) => x.version_no === Number(m![2]));
      if (!e || !v) return notFound();
      const row = v.pages.at(-1);
      if (!row) return refusal(409, 'client_page_missing', 'This version has no client page.');
      if (m[3] === '/') return { status: 200, data: { ...row.document, cannot_print: this.of(g.id).cannotPrint } };
      if (!this.of(g.id).terms.confirmed_at || !row.words_confirmed) return refusal(409, 'client_terms_not_confirmed', 'These words go on your estimates. Change them or confirm.');
      const name = `${row.document.number} V${row.document.version_no}.pdf`;
      return { status: 200, data: new Blob(['%PDF-1.4 client page'], { type: 'application/pdf' }), headers: { 'content-disposition': `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}` } } as Answer;
    }
    if ((m = path.match(/^\/estimates\/([^/]+)\/versions\/(\d+)\/email\/$/)) && method === 'POST') return this.email(m[1], Number(m[2]), b);
    if (path === '/estimates/upload/' && method === 'POST') return this.upload(body);
    if ((m = path.match(/^\/estimates\/uploads\/([^/]+)\/$/)) && method === 'GET') {
      const g = this.gate();
      if ('status' in g) return g;
      const u = this.of(g.id).uploads.find((x) => x.id === m![1]);
      return u ? { status: 200, data: this.uploadAnswer(u) } : notFound();
    }
    if ((m = path.match(/^\/estimates\/uploads\/([^/]+)\/answers\/$/)) && method === 'POST') return this.answers(m[1], b);

    if ((m = path.match(/^\/estimates\/([^/]+)\/$/)) && m[1] !== 'summary' && m[1] !== 'upload') {
      const g = this.gate();
      if ('status' in g) return g;
      const e = this.find(g.id, m[1]);
      if (!e) return notFound();
      if (method === 'GET') return { status: 200, data: this.answer(e) };
      if (method === 'PATCH') {
        const problems = this.headerProblems(g.org, g.id, b, true);
        if (problems.length) return { status: 400, data: { code: 'invalid', detail: 'The body has problems. Nothing was stored.', problems } };
        for (const k of ['job_name', 'client_name', 'client_contact', 'site_address'] as const) if (k in b) e[k] = clean(b[k]);
        if ('client_id' in b) e.client_id = (b.client_id as string) || null;
        if ('estimator_id' in b) e.estimator_id = (b.estimator_id as string) || null;
        return { status: 200, data: { ...this.answer(e), notes: [] } };
      }
    }

    if ((m = path.match(/^\/estimates\/([^/]+)\/result\/$/)) && method === 'POST') {
      const g = this.gate();
      if ('status' in g) return g;
      const e = this.find(g.id, m[1]);
      if (!e) return notFound();
      const word = b.result as Result;
      if (!(word in RESULT_FILTERS)) return { status: 400, data: { code: 'invalid', detail: 'The body has problems. Nothing was stored.', problems: [{ place: 'result', field: 'result', code: 'invalid_choice', detail: `"${String(word)}" is not a valid choice.` }] } };
      if (word === 'won' && !this.visible(e)) return refusal(409, 'won_needs_a_version', 'An estimate can be won only with a current version.');
      e.result = word === 'did_not_bid' ? 'lost' : word;
      e.no_bid = word === 'did_not_bid';
      e.result_at = word === 'pending' ? null : `${this.cs.today}T20:00:00+00:00`;
      return { status: 200, data: this.answer(e) };
    }

    if ((m = path.match(/^\/estimates\/([^/]+)\/template\.xlsx$/)) && method === 'GET') {
      const g = this.gate();
      if ('status' in g) return g;
      const e = this.find(g.id, m[1]);
      if (!e) return notFound();
      const d = this.of(g.id);
      if (d.listTooLong) return refusal(409, 'list_too_long', d.listTooLong);
      const next = e.versions.length + 1;
      return { status: 200, data: new Blob(['xlsx bytes'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), headers: { 'content-disposition': `attachment; filename="Estimate ${e.number} V${next}.xlsx"` } } as Answer;
    }

    // GET versions/<n>/ (version_answer) and versions/<n>/template.xlsx
    // (RevisionTemplateView: any version; B-15 room check first).
    if ((m = path.match(/^\/estimates\/([^/]+)\/versions\/(\d+)\/$/)) && method === 'GET') {
      const g = this.gate();
      if ('status' in g) return g;
      const e = this.find(g.id, m[1]);
      const v = e?.versions.find((x) => x.version_no === Number(m![2]));
      if (!e || !v) return notFound();
      return { status: 200, data: { ...v.answer, status: v.status } };
    }
    if ((m = path.match(/^\/estimates\/([^/]+)\/versions\/(\d+)\/template\.xlsx$/)) && method === 'GET') {
      const g = this.gate();
      if ('status' in g) return g;
      const e = this.find(g.id, m[1]);
      const v = e?.versions.find((x) => x.version_no === Number(m![2]));
      if (!e || !v) return notFound();
      const items = v.answer.items as { resource_lines: unknown[]; material_lines: unknown[] }[];
      const sizes: [number, number, string][] = [
        [items.length, VERSION_ROOM.items, 'items'],
        [items.reduce((n, i) => n + i.resource_lines.length, 0), VERSION_ROOM.lines, 'crew and equipment lines'],
        [items.reduce((n, i) => n + i.material_lines.length, 0), VERSION_ROOM.materials, 'material lines'],
        [(v.answer.indirect_costs as unknown[]).length, VERSION_ROOM.indirect, 'indirect costs'],
      ];
      for (const [size, room, words] of sizes)
        if (size > room) return refusal(409, 'version_too_long', `This version has ${size} ${words}; the Excel file has room for ${room}. It cannot be revised in Excel.`);
      const d = this.of(g.id);
      if (d.listTooLong) return refusal(409, 'list_too_long', d.listTooLong);
      const next = e.versions.length + 1;
      return { status: 200, data: new Blob(['xlsx bytes'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), headers: { 'content-disposition': `attachment; filename="Estimate ${e.number} V${next}.xlsx"` } } as Answer;
    }

    return { status: 404, data: { detail: 'Not found.' } };
  }

  // ── CON-3E: the estimate by e-mail (con3e_report.md, FOR THE SCREENS) ──────
  private email(estimateId: string, no: number, b: Body): Answer {
    const g = this.gate();
    if ('status' in g) return g;
    const o = this.of(g.id);
    const e = this.find(g.id, estimateId);
    const v = e?.versions.find((x) => x.version_no === no);
    if (!o.mail || !e || !v) return notFound();
    const standing = this.visible(e);
    if (v.status === 'replaced') return refusal(409, 'estimate_version_replaced', `V${no} was replaced by V${standing?.version_no}. Send V${standing?.version_no}.`);
    const row = v.pages.at(-1);
    if (!row) return refusal(409, 'client_page_missing', 'This version has no client page.');
    if (!o.terms.confirmed_at || !row.words_confirmed) return refusal(409, 'client_terms_not_confirmed', 'These words go on your estimates. Change them or confirm.');
    const to = clean(b.to);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return { status: 400, data: { code: 'invalid', detail: 'The body has problems. Nothing was stored.', problems: [{ place: 'estimate', field: 'to', code: to ? 'invalid' : 'blank', detail: 'Enter a valid email address.' }] } };
    }
    e.emails = [{ version_no: no, to, status: 'queued', created_at: o.mailNow ?? '2026-12-31T18:00:00+00:00' }, ...(e.emails ?? [])];
    return { status: 202, data: { status: 'sending', detail: 'The e-mail is on its way.', email: { ...e.emails[0] } } };
  }

  // ── The client's page and the company's words (client_page.py, client_terms.py) ──
  static TAXES_DEFAULT = 'Taxes: PST on materials is inside the prices. GST is shown on its own line.';
  static DEFAULTS = {
    taxes: EstimatesStub.TAXES_DEFAULT,
    extra_work: 'Extra work: starts only after a written change order with its own price.',
    acceptance: 'We accept the work, prices and terms on this page. Please sign, or give your purchase order, and return this page to us.',
  };
  wordsOf(orgId: string) {
    const t = this.of(orgId).terms;
    const d = EstimatesStub.DEFAULTS;
    return { taxes: t.taxes || d.taxes, extra_work: t.extra_work || d.extra_work, acceptance: t.acceptance || d.acceptance };
  }
  termsAnswer(orgId: string) {
    const t = this.of(orgId).terms;
    const d = EstimatesStub.DEFAULTS;
    const changed = (k: 'taxes' | 'extra_work' | 'acceptance') => !!t[k] && t[k] !== d[k];
    return {
      ...this.wordsOf(orgId), defaults: { ...d },
      changed: { taxes: changed('taxes'), extra_work: changed('extra_work'), acceptance: changed('acceptance') },
      confirmed: !!t.confirmed_at, confirmed_at: t.confirmed_at, max_length: 300,
    };
  }
  // client_page.build: what the client may see, key by key (Maple's company block from con3).
  pageOf(orgId: string, e: StubEstimate, v: StubVersion) {
    const a = v.answer;
    const person = e.estimator_id ? this.cs.orgs[orgId]?.persons.find((p) => p.id === e.estimator_id) : undefined;
    return {
      company: { ...MAPLE.client_page_v1_200.company }, number: e.number, version_no: v.version_no,
      estimate_date: a.estimate_date, price_valid_until: a.price_valid_until, planned_start: a.planned_start ?? null,
      client: { name: this.clientLabel(e), contact: e.client_contact }, job_name: e.job_name, site_address: e.site_address,
      estimator: { name: person?.full_name ?? '', phone: person?.phone ?? '', email: person?.email ?? '' },
      items: (a.items as Record<string, any>[]).map((i) => ({ description: i.description, quantity: i.quantity, unit: i.unit, unit_price: i.unit_price, item_total: i.item_total })),
      contract_amount: money(a.contract_amount), tax_label: a.tax_label, tax_amount: a.tax_amount, total_with_tax: a.total_with_tax,
      terms: { valid_days: a.valid_days, payment_days: a.payment_days, holdback_percent: a.holdback_percent, included_text: a.included_text, not_included_text: a.not_included_text, ...this.wordsOf(orgId) },
    };
  }
  clientTerms(method: string, path: string, b: Body): Answer {
    const g = this.gate();
    if ('status' in g) return g;
    const d = this.of(g.id);
    if (path.endsWith('/confirm/')) {
      if (method !== 'POST') return { status: 405, data: { detail: `Method "${method}" not allowed.` } };
      const words = this.wordsOf(g.id);
      Object.assign(d.terms, words, { confirmed_at: `${this.cs.today}T22:01:43.511905+00:00` });
      // renew_unconfirmed: every version in force whose newest page was not confirmed.
      const renewed: { number: string; version_no: number }[] = [];
      for (const e of d.estimates)
        for (const v of e.versions)
          if ((v.status === 'current' || v.status === 'accepted') && v.pages.length && !v.pages.at(-1)!.words_confirmed) {
            const doc = JSON.parse(JSON.stringify(v.pages.at(-1)!.document));
            doc.terms = { ...doc.terms, ...words };
            v.pages.push({ words_confirmed: true, document: doc });
            renewed.push({ number: e.number, version_no: v.version_no });
          }
      return { status: 200, data: { ...this.termsAnswer(g.id), pages_renewed: renewed } };
    }
    if (method === 'GET') return { status: 200, data: this.termsAnswer(g.id) };
    if (method === 'PATCH') {
      const fields = ['taxes', 'extra_work', 'acceptance'] as const;
      const unknown = Object.keys(b).filter((k) => !(fields as readonly string[]).includes(k));
      if (unknown.length) return { status: 400, data: Object.fromEntries(unknown.sort().map((k) => [k, ['Not a field of the client terms.']])) };
      const problems: Record<string, string[]> = {};
      for (const k of fields) if (k in b && clean(b[k]).length > 300) problems[k] = ['Ensure this field has no more than 300 characters.'];
      if (Object.keys(problems).length) return { status: 400, data: problems };
      if (!fields.some((k) => k in b)) return { status: 400, data: { non_field_errors: ['Send at least one of: taxes, extra_work, acceptance.'] } };
      const before = JSON.stringify([d.terms.taxes, d.terms.extra_work, d.terms.acceptance]);
      for (const k of fields) if (k in b) d.terms[k] = clean(b[k]);
      if (JSON.stringify([d.terms.taxes, d.terms.extra_work, d.terms.acceptance]) !== before) d.terms.confirmed_at = null;
      return { status: 200, data: this.termsAnswer(g.id) };
    }
    return { status: 405, data: { detail: `Method "${method}" not allowed.` } };
  }

  // ── The file comes back (upload_views.py, upload_service.py, upload_serializers.py) ──
  // What the next file of a given name does (stub only: the real server reads
  // the bytes; the name never decides anything there).
  scenarios: Record<string, (u: StubUpload, d: EstimatesOrg, orgId: string) => Answer | null> = {};
  // Added to the next done answer (rates_today, file_difference, notes, warnings).
  nextExtras: Record<string, any> | null = null;

  uploadAnswer(u: StubUpload) {
    const v = u.version;
    const e = u.estimate;
    return {
      id: u.id, state: u.state, file_name: u.file_name,
      estimate_id: e ? e.id : null, estimate_number: e ? e.number : null,
      version_no: v ? v.version_no : null, contract_amount: v ? money(v.answer.contract_amount) : null,
      questions: u.state === 'waiting' ? u.questions : [],
      notes: u.extras.notes ?? [], warnings: u.extras.warnings ?? [], rates_today: v ? u.extras.rates_today ?? [] : [],
      file_difference: v ? u.extras.file_difference ?? { compared: true, differs: false } : null,
      created_at: u.created_at,
    };
  }

  private finish(u: StubUpload, d: EstimatesOrg, orgId: string) {
    if (!u.estimate) {
      u.estimate = this.createEstimate(orgId, { job_name: 'Maple St warehouse floor', client_name: 'Harbourview Property Group', client_contact: 'M. Chen', site_address: '1480 Maple St, Burnaby' });
    }
    u.version = this.storeVersion(u.estimate, u.recipe, 'upload');
    u.state = 'done';
    d.kept[u.key] = u.version.version_no;
  }

  upload(body: unknown): Answer {
    const g = this.gate();
    if ('status' in g) return g;
    const d = this.of(g.id);
    const form = body instanceof FormData ? body : null;
    const file = form?.get('file');
    if (!(file instanceof File)) return { status: 400, data: { file: ['No file was submitted.'] } };
    if (file.size > 2 * 1024 * 1024) return refusal(400, 'file_too_large', 'The file is larger than 2 MB. Our template is far smaller: remove pictures and upload it again.');
    const estimateId = form!.get('estimate');
    let estimate: StubEstimate | null = null;
    if (typeof estimateId === 'string' && estimateId) {
      estimate = this.find(g.id, estimateId);
      if (!estimate) return notFound();
    }
    const key = `${file.name}|${file.size}`;
    const u: StubUpload = {
      id: estId('u91'), state: 'waiting', file_name: file.name, key, estimate, version: null, questions: [],
      recipe: MAPLE.v2_201, extras: this.nextExtras ?? { notes: MAPLE.upload_done_201.notes, file_difference: MAPLE.upload_done_201.file_difference },
      created_at: `${this.cs.today}T22:01:43.492261+00:00`,
    };
    this.nextExtras = null;
    const scenario = this.scenarios[file.name];
    const early = scenario ? scenario(u, d, g.id) : null;
    if (early) return early;
    if (key in d.kept) return refusal(409, 'already_uploaded', `This file is already V${d.kept[key]}.`);
    d.uploads.push(u);
    if (u.questions.length) return { status: 202, data: this.uploadAnswer(u) };
    if (estimate) {
      const current = this.visible(estimate);
      if (current && current.status === 'current' && JSON.stringify(current.answer.items) === JSON.stringify(u.recipe.items) && current.answer.contract_amount === u.recipe.contract_amount) {
        d.uploads.pop();
        return refusal(409, 'nothing_changed', `Nothing changed since V${current.version_no}.`);
      }
    }
    this.finish(u, d, g.id);
    return { status: 201, data: this.uploadAnswer(u) };
  }

  answers(id: string, b: Body): Answer {
    const g = this.gate();
    if ('status' in g) return g;
    const d = this.of(g.id);
    const u = d.uploads.find((x) => x.id === id);
    if (!u) return notFound();
    const list = b.answers;
    if (!Array.isArray(list) || list.length === 0) return { status: 400, data: { answers: list === undefined ? ['This field is required.'] : ['This list may not be empty.'] } };
    if (u.state === 'done') return { status: 200, data: this.uploadAnswer(u) };
    if (u.state !== 'waiting') return refusal(409, 'upload_expired', 'This upload has expired. Upload the file again.');
    const offered = Object.fromEntries(u.questions.map((q) => [q.id, q]));
    const chosen: Record<string, string> = {};
    for (const a of list as Record<string, any>[]) {
      const q = offered[a.question];
      if (!q || !q.choices.some((c: { id: string }) => c.id === a.choice)) return refusal(400, 'answer_not_offered', 'An answer is not one of the choices offered.');
      chosen[q.id] = a.choice;
    }
    if (u.questions.some((q) => !(q.id in chosen))) return refusal(400, 'answers_missing', 'Answer every question.');
    this.finish(u, d, g.id);
    return { status: 200, data: this.uploadAnswer(u) };
  }

  // GET /api/accounting/counterparties/<id>/: CounterpartyDetailView has only
  // patch (counterparty_views.py), so DRF answers 405 (AM-520 A F-1; the
  // stand-in answered 200 before, the server never did).
  counterparty(_id: string): Answer {
    return { status: 405, data: { detail: 'Method "GET" not allowed.' } };
  }

  // GET /api/accounting/counterparties/ (counterparty_views, AccountingPagination):
  // ?role=client, ?archived=true (false when left out).
  counterparties(params?: Body, url = '/api/accounting/counterparties/?role=client'): Answer {
    const id = this.activeOrg() ?? Object.keys(this.cs.orgs)[0];
    const asked = { ...Object.fromEntries(new URLSearchParams(url.split('?')[1] ?? '')), ...params } as Record<string, unknown>;
    const rows = this.of(id)
      .clients.filter((c) => c.archived === (String(asked.archived ?? 'false').toLowerCase() === 'true') && (asked.role !== 'client' || c.is_client))
      .map((c) => ({ id: c.id, name: c.name, is_client: c.is_client, archived: c.archived }));
    return this.page(rows, params, '/api/accounting/counterparties/');
  }
}

// Maple St as the reports have it: the header of con3's client page, V1 and
// V2 as con2 stored them (80,452.00 then 78,000.00).
export const seedMaple = (s: EstimatesStub, orgId: string, versions: 0 | 1 | 2 = 2): StubEstimate => {
  const e = s.createEstimate(orgId, {
    job_name: 'Maple St warehouse floor', client_name: 'Harbourview Property Group', client_contact: 'M. Chen',
    site_address: '1480 Maple St, Burnaby',
  });
  if (versions >= 1) s.storeVersion(e, MAPLE.v1_201, 'screen');
  if (versions >= 2) s.storeVersion(e, MAPLE.v2_201, 'upload', 'Slab at 15 %');
  return e;
};

// ── Upload scenarios (stub only; see the report: what the real answers lack) ──
// Maple St's questions as con3 stored them; its choice list says "…5 more of
// the company's crews and machines": the stand-in fills those five with
// made-up machines (Pump 1 … Pump 5). Answered, the stand-in stores V1's
// recipe (80,452.00): the report's answer after the questions (78,487.00)
// comes without its items.
export const mapleQuestions = (): Record<string, any>[] =>
  (MAPLE.upload_waiting_202.questions as Record<string, any>[]).map((q) => ({
    ...q,
    choices: (q.choices as Record<string, any>[]).flatMap((c) =>
      c.id ? [c] : Array.from({ length: 5 }, (_, i) => ({ id: `e7000000-0000-4000-8000-00000000000${i + 1}`, label: `Pump ${i + 1}`, kind: 'machine' })),
    ),
  }));

export const asks = (questions: () => Record<string, any>[], recipe: Record<string, any> = MAPLE.v1_201) =>
  (u: StubUpload) => {
    u.questions = questions();
    u.recipe = recipe;
    return null;
  };

// n questions; every third one has 12 choices (a list with search), the others 3.
export const manyQuestions = (n: number) => () =>
  Array.from({ length: n }, (_, i) => {
    const many = i % 3 === 2;
    return {
      id: `q${i + 1}`, kind: 'line', text: `Your file says 'Machine ${i + 1}'. Which of yours is it?`,
      places: [`Crew and equipment C${9 + i}`],
      choices: [
        ...Array.from({ length: many ? 11 : 2 }, (_, j) => ({ id: `e7100000-0000-4000-8000-${String(i * 100 + j).padStart(12, '0')}`, label: `Machine ${i + 1}-${j + 1}`, kind: 'machine' })),
        { id: 'file', label: 'It is another machine: use the name and the rate in the file', kind: 'other' },
      ],
      ...(i % 2 === 0 ? { remember: true } : {}),
    };
  });

export const refuses = (status: number, data: Record<string, unknown>) => () => ({ status, data }) as Answer;

// upload_service.FileProblems: n problems as the reader words them
// (estimate_reader.number, not_a_number at 111c87f: the sentence names the
// sheet and the cell itself).
export const fileProblems = (n: number, count = n) =>
  refuses(400, {
    code: 'file_problems', detail: 'The file has problems. Fix them in Excel and upload again.', problem_count: count,
    problems: Array.from({ length: n }, (_, i) => ({
      sheet: 'Crew and equipment',
      cell: `E${7 + i}`,
      code: 'not_a_number',
      detail: `Crew and equipment E${7 + i}: "x${i + 1}" is not a number we can read. Type the number only, with a point for decimals.`,
    })),
  });

export const OLDER_TEMPLATE = 'This file is an older template. Download the template again and copy your numbers into it.';
export const LAYOUT_CHANGED = 'The layout of the sheet "Items" was changed. Download the template again and copy your numbers into it.';
export const STORE_DOWN = 'Your file could not be saved just now, so nothing was changed. Try again in a few minutes.';

// rates_today as upload_service.rates_today words them (n lines, "then … today").
export const ratesToday = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    name: `Crew ${i + 1}`, kind: 'crew', id: `c7000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    then: '232.00', today: '240.00', then_day: '2026-12-20', detail: `Crew ${i + 1} was $232.00 on 20 December and is $240.00 today.`,
  }));

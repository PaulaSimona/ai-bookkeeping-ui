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
}

export interface StubClient {
  id: string;
  name: string;
  is_client: boolean;
  archived: boolean;
}

export interface EstimatesOrg {
  estimates: StubEstimate[];
  clients: StubClient[];
  seq: number;
  // template_writer: 409 list_too_long for the next template of this business.
  listTooLong: string | null;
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
    if (!this.data[orgId]) this.data[orgId] = { estimates: [], clients: [], seq: 0, listTooLong: null };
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
      created_at: `${this.cs.today}T19:0${no % 10}:00.000000+00:00`, answer,
    };
    e.versions.push(v);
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

  // GET /api/accounting/counterparties/<id>/ (CounterpartyDetailView): the name only is read.
  counterparty(id: string): Answer {
    const org = this.activeOrg() ?? Object.keys(this.cs.orgs)[0];
    const c = this.of(org).clients.find((x) => x.id === id);
    return c ? { status: 200, data: { id: c.id, name: c.name, is_client: c.is_client, archived: c.archived } } : notFound();
  }

  // GET /api/accounting/counterparties/?role=client (AccountingPagination).
  counterparties(params?: Body): Answer {
    const id = this.activeOrg() ?? Object.keys(this.cs.orgs)[0];
    const rows = this.of(id).clients.filter((c) => c.is_client && !c.archived).map((c) => ({ id: c.id, name: c.name }));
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

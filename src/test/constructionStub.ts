// A stand-in for the construction API (CON-1 screens, tests and screenshots
// only). Its answers and refusals are copied from the backend at ffe358c:
// construction/gates.py (the gate and its order), setup_views.py (the routes
// and their answers), setup_serializers.py and rate_serializers.py (input
// checks and shapes), setup_service.py (every refusal and its words), plus
// AM-453: `available` (owner's settings answer, the gate, PATCH enabled while
// not available → 403 construction_not_available) and the paged rate history.
//
// Every business is its own set of rows, chosen by the org that is active
// when a request is SENT (like the X-Org-Id header).
//
// Corrected to CON-2 (con/con2-estimates e284fe2, the review's nine
// differences, con1_ui_review.md §2): the erase ends the open crew place on
// the company's day and clears the role words; a new number clears the tick;
// names are cleaned as construction/names.py cleans them; the CON-2 limits
// (areas 200, people, machines and work types 1,000); the rate history `next`
// is an absolute URL; a page below 1 or not a number is "Invalid page."; no
// business chosen with two memberships is 400, an unknown one 404; the tick's
// time is now(); a person made inactive leaves the open crew; one open place
// per person, in the seed too.
//
// CON-1c (f6f4a27, setup_service.update_member, setup_serializers
// MemberPatchInput): the PATCH of a place takes role, role_label and position
// too; a new role Foreman needs a phone and an e-mail (field role) and no
// other open foreman. AM-489 B 1 / C: `listRates` (off = the server of
// f6f4a27) makes the people and machine lists carry `rate`, the cost in force
// today ("68.00") or null, as the crews list does.

type Body = Record<string, unknown>;
export type Answer = { status: number; data: unknown };

export interface StubPerson {
  id: string; full_name: string; phone: string; email: string; text_consent: boolean;
  text_consent_at: string | null; active: boolean; office_roles: string[];
}
interface StubRate { id: string; owner: string; rate: string; effective_from: string; created_at: string }
interface StubCrew { id: string; name: string; active: boolean }
interface StubMember {
  id: string; crew: string; person_id: string; role: string; role_label: string; position: number;
  active_from: string; active_to: string | null;
}
interface StubMachine { id: string; name: string; ownership: string; status: string }
interface StubAlias { id: string; machine: string; alias: string }
interface StubArea { id: string; code: string; name: string; active: boolean }
interface StubWorkType { id: string; name: string; code: string; active: boolean }

export type StubSettings = {
  available: boolean; enabled: boolean; ot_multiplier?: string; dt_multiplier?: string;
  ot_after_day_hours?: string; dt_after_day_hours?: string; ot_after_week_hours?: string;
};

export interface StubOrg {
  role: 'owner' | 'accountant' | 'reviewer' | string;
  tier2: boolean;
  projectsOn: boolean;
  // null: no settings row (the defaults are answered).
  settings: null | StubSettings;
  persons: StubPerson[];
  personRates: StubRate[];
  crews: StubCrew[];
  members: StubMember[];
  machines: StubMachine[];
  machineRates: StubRate[];
  aliases: StubAlias[];
  areas: StubArea[];
  workTypes: StubWorkType[];
  // Before CON-2 the server does not send `available` at all.
  sendsAvailable: boolean;
}

const DEFAULTS = {
  ot_multiplier: '1.50', dt_multiplier: '2.00', ot_after_day_hours: '8.00',
  dt_after_day_hours: '12.00', ot_after_week_hours: '40.00',
};
const NUMBERS = Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[];
const MAX_AREAS = 200;
const MAX_PEOPLE = 1000;
const MAX_MACHINES = 1000;
const MAX_WORK_TYPES = 1000;
const MAX_ACTIVE_CREWS = 200;
const MAX_CREW_PEOPLE = 30;
const MAX_ALIASES = 20;
export const ERASED_NAME = 'Former crew member';
const CREW_WITHOUT_FOREMAN = 'Crew without a foreman';

let seq = 0;
export const stubId = (prefix: string) =>
  `${prefix.padEnd(8, '0').slice(0, 8)}-0000-4000-8000-${String(++seq).padStart(12, '0')}`;

export const emptyOrg = (over: Partial<StubOrg> = {}): StubOrg => ({
  role: 'owner', tier2: true, projectsOn: true,
  settings: { available: true, enabled: true, ...DEFAULTS },
  persons: [], personRates: [], crews: [], members: [], machines: [], machineRates: [],
  aliases: [], areas: [], workTypes: [], sendsAvailable: true,
  ...over,
});

const refusal = (status: number, code: string, detail: string, field?: string): Answer =>
  field ? { status, data: { [field]: [detail] } } : { status, data: { code, detail } };
const notFound = () => refusal(404, 'not_found', 'Not found.');
const invalid = (errors: Record<string, string[]>): Answer => ({ status: 400, data: errors });

// ── Input checks (DRF's words) ───────────────────────────────────────────────
const REQUIRED = 'This field is required.';
const BLANK = 'This field may not be blank.';
const maxLen = (n: number) => `Ensure this field has no more than ${n} characters.`;

// construction/names.py clean_name: NFC; control and invisible characters
// (Cc, Cf) dropped; every run of white space one space; the ends stripped; a
// text of only blank-looking characters is blank. White space is Python's
// str.isspace(), listed here (JS \s differs: it holds U+FEFF, not U+001C–1F).
const PY_SPACE = /[\t\n\v\f\r\x1c-\x1f \x85\xa0\u1680\u2000-\u200a\u2028\u2029\u202f\u205f\u3000]/u;
const BLANK_LOOKING = new Set(['\u3164', '\u2800', '\u034f', '\ufe0f']);
export const cleanName = (raw: string): string => {
  const kept = Array.from(String(raw).normalize('NFC'))
    .filter((ch) => PY_SPACE.test(ch) || !/[\p{Cc}\p{Cf}]/u.test(ch))
    .map((ch) => (PY_SPACE.test(ch) ? ' ' : ch))
    .join('');
  const text = kept.replace(/ +/g, ' ').trim();
  return Array.from(text).every((ch) => ch === ' ' || BLANK_LOOKING.has(ch)) ? '' : text;
};

const text = (errors: Record<string, string[]>, body: Body, name: string, max: number, opts: { required?: boolean; blank?: boolean; name?: boolean } = {}) => {
  if (!(name in body)) {
    if (opts.required) errors[name] = [REQUIRED];
    return undefined;
  }
  // NameField cleans; a plain CharField (role_label) trims.
  const value = opts.name ? cleanName(String(body[name] ?? '')) : String(body[name] ?? '').trim();
  if (!value && !opts.blank) errors[name] = [BLANK];
  else if (value.length > max) errors[name] = [maxLen(max)];
  return value;
};

export const normalisePhone = (raw: string): string | null => {
  const t = raw.replace(/[\s().-]/g, '');
  if (t === '') return '';
  const plus = t.startsWith('+');
  let digits = plus ? t.slice(1) : t;
  if (!/^[0-9]+$/.test(digits)) return null;
  if (!plus) {
    if (digits.length === 10) digits = `1${digits}`;
    else if (!(digits.length === 11 && digits.startsWith('1'))) return null;
  }
  if (digits.length < 8 || digits.length > 15) return null;
  return `+${digits}`;
};

const RATE = /^\d+(\.\d+)?$/;
const rateErrors = (body: Body, min: string): Record<string, string[]> => {
  const errors: Record<string, string[]> = {};
  if (!('rate' in body)) return { rate: [REQUIRED] };
  const raw = String(body.rate).trim();
  if (!RATE.test(raw)) return { rate: ['A valid number is required.'] };
  const [whole, fraction = ''] = raw.split('.');
  // DRF's DecimalField(max_digits=6, decimal_places=2), in its order: digits in
  // total, then decimal places, then digits before the point (AM-491 F-13).
  const digitTuple = `${whole}${fraction}`.replace(/^0+/, '') || '0';
  const total = Math.max(digitTuple.length, fraction.length);
  const wholeDigits = digitTuple.length > fraction.length ? digitTuple.length - fraction.length : 0;
  if (total > 6) errors.rate = ['Ensure that there are no more than 6 digits in total.'];
  else if (fraction.length > 2) errors.rate = ['Ensure that there are no more than 2 decimal places.'];
  else if (wholeDigits > 4) errors.rate = ['Ensure that there are no more than 4 digits before the decimal point.'];
  else {
    const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    const minCents = Math.round(Number(min) * 100);
    if (cents < minCents) errors.rate = [`Ensure this value is greater than or equal to ${min}.`];
    if (cents > 999999) errors.rate = ['Ensure this value is less than or equal to 9999.99.'];
  }
  if ('effective_from' in body && !/^\d{4}-\d{2}-\d{2}$/.test(String(body.effective_from))) {
    errors.effective_from = ['Date has wrong format. Use one of these formats instead: YYYY-MM-DD.'];
  }
  return errors;
};
const twoDecimals = (raw: string) => {
  const [whole, fraction = ''] = raw.split('.');
  return `${Number(whole)}.${fraction.padEnd(2, '0')}`;
};

// ── The stub ─────────────────────────────────────────────────────────────────
export class ConstructionStub {
  orgs: Record<string, StubOrg> = {};
  // The day the server reads as today (timezone.localdate()).
  today = '2026-12-27';
  // Rows of a rate history page (AM-453 paging); null = one page with all.
  ratePageSize: number | null = null;
  // The largest page the server answers (AccountingPagination: 200). A test
  // may lower it: the screens follow `next`, whatever size they asked for.
  maxPageSize = 200;
  // Every request, in order: [method, path, body or params, org].
  calls: [string, string, unknown, string | null][] = [];
  // AM-489 C: the lists carry each row's cost (the next server).
  listRates = false;
  // D-1: off = the server of f6f4a27 (no `today` in the settings answer); on
  // = the owner's settings answer carries the company's day, `today`.
  sendsToday = false;

  constructor(private activeOrg: () => string | null) {}

  // permissions.resolve_membership: with the header, that business or 404;
  // without it, the one membership, or 400 when there are two or more.
  private resolve(): StubOrg | Answer | null {
    const id = this.activeOrg();
    if (id) return this.orgs[id] ?? { status: 404, data: { detail: 'Organization not found.' } };
    const all = Object.values(this.orgs);
    if (all.length > 1) return { status: 400, data: { detail: 'Organization context required.' } };
    return all[0] ?? null;
  }

  // gates.gate, in its order.
  private gate(o: StubOrg | null, ownerOnly = true, needsSwitch = true): Answer | null {
    if (!o) return { status: 403, data: { detail: 'No active organization membership found.' } };
    if (!o.tier2) return { status: 403, data: { detail: 'Not available on your plan.' } };
    if (needsSwitch && !(o.settings?.available && o.settings?.enabled)) {
      return { status: 403, data: { code: 'construction_off', detail: 'Construction is not switched on for this business.' } };
    }
    if (ownerOnly && o.role !== 'owner') {
      return { status: 403, data: { detail: 'Only the organization owner can use construction setup.' } };
    }
    return null;
  }

  private page<T>(rows: T[], params: Body | undefined, path: string): Answer {
    // DRF: a page that is not a whole number, below 1 or past the end.
    const raw = String(params?.page ?? 1);
    const page = /^\d+$/.test(raw) ? Number(raw) : NaN;
    const size = Math.min(Number(params?.page_size ?? 50), this.maxPageSize);
    const pages = Math.max(1, Math.ceil(rows.length / size));
    if (!(page >= 1) || page > pages) return { status: 404, data: { detail: 'Invalid page.' } };
    const results = rows.slice((page - 1) * size, page * size);
    return {
      status: 200,
      data: {
        count: rows.length,
        next: page < pages ? `http://testserver${path}?page=${page + 1}&page_size=${size}` : null,
        previous: page > 1 ? `http://testserver${path}?page=${page - 1}&page_size=${size}` : null,
        results,
      },
    };
  }

  private settingsValues(o: StubOrg) {
    return o.settings ?? { available: false, enabled: false, ...DEFAULTS };
  }

  private openMembers(o: StubOrg, crewId: string) {
    return o.members
      .filter((m) => m.crew === crewId && m.active_to === null)
      .sort((a, b) => a.position - b.position || a.active_from.localeCompare(b.active_from) || a.id.localeCompare(b.id));
  }

  private memberAnswer(o: StubOrg, m: StubMember) {
    const person = o.persons.find((p) => p.id === m.person_id)!;
    return {
      id: m.id, person_id: m.person_id, full_name: person.full_name, role: m.role, role_label: m.role_label,
      position: m.position, active_from: m.active_from, active_to: m.active_to,
    };
  }

  private crewAnswer(o: StubOrg, crew: StubCrew) {
    const members = this.openMembers(o, crew.id);
    const foreman = members.find((m) => m.role === 'foreman');
    const display = crew.name || (foreman ? o.persons.find((p) => p.id === foreman.person_id)!.full_name : CREW_WITHOUT_FOREMAN);
    return {
      id: crew.id, name: crew.name, display_name: display, active: crew.active,
      people_count: members.length, members: members.map((m) => this.memberAnswer(o, m)),
    };
  }

  private inForce(rows: StubRate[]) {
    const sorted = [...rows].sort((a, b) => b.effective_from.localeCompare(a.effective_from) || b.created_at.localeCompare(a.created_at));
    return { sorted, current: sorted.find((r) => r.effective_from <= this.today) ?? null };
  }

  // R11: the sum of the open members' rates in force; null when one has none
  // or the crew has nobody. Summed in cents, as strings.
  private crewRate(o: StubOrg, crewId: string): string | null {
    const members = this.openMembers(o, crewId);
    if (members.length === 0) return null;
    let cents = 0;
    for (const m of members) {
      const { current } = this.inForce(o.personRates.filter((r) => r.owner === m.person_id));
      if (!current) return null;
      const [w, f = ''] = current.rate.split('.');
      cents += Number(w) * 100 + Number(f.padEnd(2, '0'));
    }
    return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, '0')}`;
  }

  private ratesAnswer(rows: StubRate[], params: Body | undefined, path: string) {
    const { sorted, current } = this.inForce(rows);
    const shape = (r: StubRate) => ({ id: r.id, rate: r.rate, effective_from: r.effective_from, created_at: r.created_at });
    if (this.ratePageSize === null) return { status: 200, data: { in_force: current && shape(current), history: sorted.map(shape) } };
    const page = Number(params?.page ?? 1);
    const size = this.ratePageSize;
    const pages = Math.max(1, Math.ceil(sorted.length / size));
    return {
      status: 200,
      data: {
        in_force: current && shape(current),
        history: sorted.slice((page - 1) * size, page * size).map(shape),
        count: sorted.length,
        next: page < pages ? `http://testserver${path}?page=${page + 1}` : null,
        previous: page > 1 ? `http://testserver${path}?page=${page - 1}` : null,
      },
    };
  }

  private machineAnswer(o: StubOrg, m: StubMachine) {
    return {
      id: m.id, name: m.name, ownership: m.ownership, status: m.status,
      aliases: o.aliases.filter((a) => a.machine === m.id).sort((a, b) => a.alias.localeCompare(b.alias)).map((a) => ({ id: a.id, alias: a.alias })),
    };
  }

  private personAnswer(p: StubPerson) {
    return { ...p, office_roles: [...p.office_roles].sort() };
  }

  private rateToday(rows: StubRate[]): string | null {
    return this.inForce(rows).current?.rate ?? null;
  }

  handle(method: string, url: string, body?: Body, params?: Body): Answer {
    const orgId = this.activeOrg();
    this.calls.push([method, url, method === 'GET' ? params ?? {} : body ?? {}, orgId]);
    const resolved = this.resolve();
    if (resolved && 'status' in resolved && 'data' in resolved && !('persons' in resolved)) return resolved as Answer;
    const o = resolved as StubOrg | null;
    const path = url.replace(/^\/api\/accounting\/construction/, '');
    const b = body ?? {};
    let m: RegExpMatchArray | null;

    // ── settings ──
    if (path === '/settings/') {
      if (method === 'GET') {
        const refused = this.gate(o, false, false);
        if (refused) return refused;
        const v = this.settingsValues(o!);
        if (o!.role !== 'owner') return { status: 200, data: { enabled: v.available && v.enabled } };
        const answer: Body = { enabled: v.enabled, ...Object.fromEntries(NUMBERS.map((n) => [n, v[n]])) };
        if (o!.sendsAvailable) answer.available = v.available;
        if (this.sendsToday) answer.today = this.today;
        return { status: 200, data: answer };
      }
      if (method === 'PATCH') {
        const refused = this.gate(o, true, false);
        if (refused) return refused;
        const current = this.settingsValues(o!);
        const errors: Record<string, string[]> = {};
        const changes: Record<string, string | boolean> = {};
        if ('enabled' in b) changes.enabled = b.enabled === true;
        for (const n of NUMBERS) {
          if (!(n in b)) continue;
          const raw = String(b[n]).trim();
          if (!RATE.test(raw)) errors[n] = ['A valid number is required.'];
          else changes[n] = twoDecimals(raw);
        }
        if (Object.keys(errors).length) return invalid(errors);
        const merged = { ...current, ...changes } as Record<string, string | boolean>;
        const c = (n: string) => Math.round(Number(merged[n]) * 100);
        const bounds: Record<string, string> = {};
        if (!(c('ot_multiplier') >= 100 && c('ot_multiplier') <= 500)) bounds.ot_multiplier = 'Must be between 1.00 and 5.00.';
        if (!(c('ot_multiplier') <= c('dt_multiplier') && c('dt_multiplier') <= 500)) bounds.dt_multiplier = 'Must be between the overtime multiplier and 5.00.';
        if (!(c('ot_after_day_hours') > 0 && c('ot_after_day_hours') <= 2400)) bounds.ot_after_day_hours = 'Must be more than 0 and at most 24.';
        if (!(c('ot_after_day_hours') <= c('dt_after_day_hours') && c('dt_after_day_hours') <= 2400)) bounds.dt_after_day_hours = 'Must be between the overtime hours and 24.';
        if (!(c('ot_after_week_hours') > 0 && c('ot_after_week_hours') <= 16800)) bounds.ot_after_week_hours = 'Must be more than 0 and at most 168.';
        const shown: Record<string, string[]> = {};
        for (const [n, msg] of Object.entries(bounds)) if (n in changes) shown[n] = [msg];
        if (bounds.dt_multiplier && !('dt_multiplier' in changes) && 'ot_multiplier' in changes && !shown.ot_multiplier) shown.ot_multiplier = ['Must be at most the double-time multiplier.'];
        if (bounds.dt_after_day_hours && !('dt_after_day_hours' in changes) && 'ot_after_day_hours' in changes && !shown.ot_after_day_hours) shown.ot_after_day_hours = ['Must be at most the double-time hours.'];
        if (Object.keys(bounds).length) return invalid(Object.keys(shown).length ? shown : Object.fromEntries(Object.entries(bounds).map(([k, v]) => [k, [v]])));
        // AM-453 1b: switching on needs `available`; switching off always works; the numbers need it too.
        const wantsOn = changes.enabled === true && !current.enabled;
        const numbers = NUMBERS.some((n) => n in changes && changes[n] !== current[n]);
        if ((wantsOn || numbers) && !current.available) {
          return refusal(403, 'construction_not_available', "Construction is not part of this business's plan.");
        }
        if (wantsOn && !o!.projectsOn) return refusal(400, 'projects_off', 'Switch Projects on before construction.', 'enabled');
        o!.settings = { ...current, ...(changes as Record<string, string>) } as StubOrg['settings'];
        const v = this.settingsValues(o!);
        const answer: Body = { enabled: v.enabled, ...Object.fromEntries(NUMBERS.map((n) => [n, v[n]])) };
        if (o!.sendsAvailable) answer.available = v.available;
        return { status: 200, data: answer };
      }
    }

    const refused = this.gate(o);
    if (refused) return refused;
    const org = o!;

    // ── areas ──
    if (path === '/areas/') {
      if (method === 'GET') return this.page([...org.areas].sort((x, y) => x.code.localeCompare(y.code)), params, url);
      if (method === 'POST') {
        const errors: Record<string, string[]> = {};
        const code = String(b.code ?? '');
        if (!('code' in b)) errors.code = [REQUIRED];
        else if (!/^[A-Za-z]{1,6}$/.test(code)) errors.code = ['Use 1 to 6 letters.'];
        const name = text(errors, b, 'name', 80, { required: true, name: true });
        if (Object.keys(errors).length) return invalid(errors);
        if (org.areas.length >= MAX_AREAS) return refusal(409, 'area_limit', `At most ${MAX_AREAS} areas.`);
        if (org.areas.some((a) => a.code.toLowerCase() === code.toLowerCase())) return refusal(409, 'area_code_taken', 'An area with this code exists.');
        const area = { id: stubId('area'), code: code.toUpperCase(), name: name!, active: true };
        org.areas.push(area);
        return { status: 201, data: area };
      }
    }
    if ((m = path.match(/^\/areas\/([^/]+)\/$/)) && method === 'PATCH') {
      if ('code' in b) return invalid({ code: ['The code cannot be changed.'] });
      const errors: Record<string, string[]> = {};
      const name = text(errors, b, 'name', 80, { name: true });
      if (Object.keys(errors).length) return invalid(errors);
      const area = org.areas.find((a) => a.id === m![1]);
      if (!area) return notFound();
      if (name !== undefined) area.name = name;
      if ('active' in b) area.active = b.active === true;
      return { status: 200, data: area };
    }

    // ── persons ──
    const personInput = (partial: boolean): [Record<string, string[]>, Body] => {
      const errors: Record<string, string[]> = {};
      const out: Body = {};
      const name = text(errors, b, 'full_name', 120, { required: !partial, name: true });
      if (name !== undefined) out.full_name = name;
      if ('phone' in b) {
        const raw = String(b.phone ?? '');
        if (raw.length > 32) errors.phone = [maxLen(32)];
        else {
          const phone = normalisePhone(raw);
          if (phone === null) errors.phone = ['Enter a valid phone number.'];
          else out.phone = phone;
        }
      }
      if ('email' in b) {
        const email = String(b.email ?? '').trim();
        if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) errors.email = ['Enter a valid email address.'];
        else out.email = email;
      }
      if ('text_consent' in b) out.text_consent = b.text_consent === true;
      if ('active' in b) out.active = b.active === true;
      if ('office_roles' in b) {
        const roles = (b.office_roles as string[]) ?? [];
        if (roles.some((r) => !['superintendent', 'project_manager', 'estimator'].includes(r))) errors.office_roles = ['Not a valid choice.'];
        else if (new Set(roles).size !== roles.length) errors.office_roles = ['Each office role at most once.'];
        else out.office_roles = roles;
      }
      return [errors, out];
    };
    // _end_open_membership: the open place ends on the company's day, never
    // before the day it began.
    const endOpenPlace = (personId: string) => {
      for (const x of org.members) {
        if (x.person_id === personId && x.active_to === null) x.active_to = x.active_from > this.today ? x.active_from : this.today;
      }
    };
    const openForeman = (personId: string) =>
      org.members.some((x) => x.person_id === personId && x.role === 'foreman' && x.active_to === null && org.crews.find((c) => c.id === x.crew)?.active);

    if (path === '/persons/') {
      if (method === 'GET') {
        return this.page([...org.persons].sort((x, y) => x.full_name.localeCompare(y.full_name) || x.id.localeCompare(y.id)).map((p) => (this.listRates ? { ...this.personAnswer(p), rate: this.rateToday(org.personRates.filter((r) => r.owner === p.id)) } : this.personAnswer(p))), params, url);
      }
      if (method === 'POST') {
        const [errors, data] = personInput(false);
        if (Object.keys(errors).length) return invalid(errors);
        if (org.persons.length >= MAX_PEOPLE) return refusal(409, 'person_limit', `At most ${MAX_PEOPLE.toLocaleString('en-US')} people.`);
        const person: StubPerson = {
          id: stubId('person'), full_name: String(data.full_name), phone: String(data.phone ?? ''), email: String(data.email ?? ''),
          text_consent: data.text_consent === true, text_consent_at: data.text_consent === true ? new Date().toISOString() : null,
          active: data.active !== false, office_roles: (data.office_roles as string[]) ?? [],
        };
        if (person.text_consent && !person.phone) return refusal(400, 'consent_needs_phone', 'A person who agreed to get work texts needs a phone number.', 'text_consent');
        org.persons.push(person);
        return { status: 201, data: this.personAnswer(person) };
      }
    }
    if ((m = path.match(/^\/persons\/([^/]+)\/$/))) {
      const person = org.persons.find((p) => p.id === m![1]);
      if (method === 'GET') return person ? { status: 200, data: this.personAnswer(person) } : notFound();
      if (method === 'PATCH') {
        const [errors, data] = personInput(true);
        if (Object.keys(errors).length) return invalid(errors);
        if (!person) return notFound();
        const next = { ...person };
        for (const k of ['full_name', 'phone', 'email', 'active'] as const) if (k in data) (next as Body)[k] = data[k];
        // F-R11: a new number clears the tick, unless the same request sets
        // it; a tick given with a new number is a new tick.
        const newNumber = 'phone' in data && data.phone !== person.phone;
        const consent = newNumber && !('text_consent' in data) && person.text_consent ? { ...data, text_consent: false } : data;
        if ('text_consent' in consent && (consent.text_consent !== person.text_consent || (newNumber && consent.text_consent === true))) {
          next.text_consent = consent.text_consent === true;
          next.text_consent_at = next.text_consent ? new Date().toISOString() : null;
        }
        if (next.text_consent && !next.phone) return refusal(400, 'consent_needs_phone', 'A person who agreed to get work texts needs a phone number.', 'text_consent');
        if (org.members.some((x) => x.person_id === person.id && x.role === 'foreman' && x.active_to === null)) {
          if (!next.active) return refusal(409, 'foreman_of_active_crew', "End this person's place as foreman first.");
          if (!(next.phone && next.email)) return refusal(400, 'foreman_needs_contact', 'A foreman needs a phone number and an e-mail.');
        }
        if ('office_roles' in data) next.office_roles = data.office_roles as string[];
        const leaves = person.active && !next.active;
        Object.assign(person, next);
        if (leaves) endOpenPlace(person.id);
        return { status: 200, data: this.personAnswer(person) };
      }
    }
    if ((m = path.match(/^\/persons\/([^/]+)\/erase\/$/)) && method === 'POST') {
      const person = org.persons.find((p) => p.id === m![1]);
      if (!person) return notFound();
      if (openForeman(person.id)) return refusal(409, 'foreman_of_active_crew', "End this person's place as foreman first.");
      Object.assign(person, { full_name: ERASED_NAME, phone: '', email: '', text_consent: false, text_consent_at: null, active: false, office_roles: [] });
      // F-R10: the role words go with the name; F-R9: the open place ends.
      for (const x of org.members) if (x.person_id === person.id) x.role_label = '';
      endOpenPlace(person.id);
      return { status: 200, data: this.personAnswer(person) };
    }
    if ((m = path.match(/^\/persons\/([^/]+)\/rates\/$/))) {
      const person = org.persons.find((p) => p.id === m![1]);
      if (method === 'GET') return person ? this.ratesAnswer(org.personRates.filter((r) => r.owner === person.id), params, url) : notFound();
      if (method === 'POST') {
        const errors = rateErrors(b, '0.01');
        if (Object.keys(errors).length) return invalid(errors);
        if (!person) return notFound();
        const row = { id: stubId('prate'), owner: person.id, rate: twoDecimals(String(b.rate).trim()), effective_from: String(b.effective_from ?? this.today), created_at: new Date(Date.UTC(2026, 11, 27, 0, 0, ++seq)).toISOString() };
        org.personRates.push(row);
        return { status: 201, data: { id: row.id, rate: row.rate, effective_from: row.effective_from, created_at: row.created_at } };
      }
    }

    // ── crews ──
    const crewNameTaken = (name: string, except?: string) =>
      !!name && org.crews.some((c) => c.id !== except && c.name.toLowerCase() === name.toLowerCase());
    if (path === '/crews/') {
      if (method === 'GET') {
        const rows = [...org.crews].sort((x, y) => x.name.localeCompare(y.name) || x.id.localeCompare(y.id));
        const answer = this.page(rows, params, url);
        if (answer.status === 200) {
          const data = answer.data as { results: StubCrew[] };
          data.results = data.results.map((c) => ({ ...this.crewAnswer(org, c), rate: this.crewRate(org, c.id) })) as never;
        }
        return answer;
      }
      if (method === 'POST') {
        const errors: Record<string, string[]> = {};
        const name = text(errors, b, 'name', 80, { blank: true, name: true }) ?? '';
        if (Object.keys(errors).length) return invalid(errors);
        if (org.crews.filter((c) => c.active).length >= MAX_ACTIVE_CREWS) return refusal(409, 'crew_limit', `At most ${MAX_ACTIVE_CREWS} active crews.`);
        if (crewNameTaken(name)) return refusal(409, 'crew_name_taken', 'A crew with this name exists.');
        const crew = { id: stubId('crew'), name, active: true };
        org.crews.push(crew);
        return { status: 201, data: { ...this.crewAnswer(org, crew), rate: null } };
      }
    }
    if ((m = path.match(/^\/crews\/([^/]+)\/$/))) {
      const crew = org.crews.find((c) => c.id === m![1]);
      if (method === 'GET') return crew ? { status: 200, data: this.crewAnswer(org, crew) } : notFound();
      if (method === 'PATCH') {
        const errors: Record<string, string[]> = {};
        const name = text(errors, b, 'name', 80, { blank: true, name: true });
        if (Object.keys(errors).length) return invalid(errors);
        if (!crew) return notFound();
        if (name !== undefined) {
          if (crewNameTaken(name, crew.id)) return refusal(409, 'crew_name_taken', 'A crew with this name exists.');
          crew.name = name;
        }
        if ('active' in b && (b.active === true) !== crew.active) {
          if (b.active === true) {
            if (org.crews.filter((c) => c.active).length >= MAX_ACTIVE_CREWS) return refusal(409, 'crew_limit', `At most ${MAX_ACTIVE_CREWS} active crews.`);
          } else if (this.openMembers(org, crew.id).length) {
            return refusal(409, 'crew_has_members', 'End the memberships of this crew first.');
          }
          crew.active = b.active === true;
        }
        return { status: 200, data: this.crewAnswer(org, crew) };
      }
    }
    if ((m = path.match(/^\/crews\/([^/]+)\/members\/$/)) && method === 'POST') {
      const errors: Record<string, string[]> = {};
      if (!('person_id' in b)) errors.person_id = [REQUIRED];
      if (!('role' in b)) errors.role = [REQUIRED];
      else if (!['foreman', 'operator', 'labourer', 'other'].includes(String(b.role))) errors.role = ['Not a valid choice.'];
      const label = text(errors, b, 'role_label', 40, { blank: true }) ?? '';
      if (Object.keys(errors).length) return invalid(errors);
      const crew = org.crews.find((c) => c.id === m![1]);
      if (!crew) return notFound();
      const person = org.persons.find((p) => p.id === b.person_id);
      if (!person) return refusal(400, 'person_not_found', 'Not found.', 'person_id');
      if (!crew.active) return refusal(409, 'crew_inactive', 'This crew is archived.');
      if (!person.active) return refusal(409, 'person_inactive', 'This person is archived.');
      const current = this.openMembers(org, crew.id);
      if (current.length >= MAX_CREW_PEOPLE) return refusal(409, 'crew_full', `At most ${MAX_CREW_PEOPLE} people a crew.`);
      if (b.role === 'foreman') {
        if (!(person.phone && person.email)) return refusal(400, 'foreman_needs_contact', 'A foreman needs a phone number and an e-mail.', 'role');
        if (current.some((x) => x.role === 'foreman')) return refusal(409, 'crew_has_foreman', 'This crew already has a foreman.');
      }
      if (org.members.some((x) => x.person_id === person.id && x.active_to === null)) return refusal(409, 'person_in_crew', 'This person is already in a crew.');
      const member = { id: stubId('member'), crew: crew.id, person_id: person.id, role: String(b.role), role_label: label, position: current.length, active_from: this.today, active_to: null };
      org.members.push(member);
      return { status: 201, data: this.memberAnswer(org, member) };
    }
    if ((m = path.match(/^\/crews\/([^/]+)\/members\/([^/]+)\/$/)) && method === 'PATCH') {
      const errors: Record<string, string[]> = {};
      if ('active_to' in b && !/^\d{4}-\d{2}-\d{2}$/.test(String(b.active_to))) errors.active_to = ['Date has wrong format. Use one of these formats instead: YYYY-MM-DD.'];
      if ('role' in b && !['foreman', 'operator', 'labourer', 'other'].includes(String(b.role))) errors.role = ['Not a valid choice.'];
      const label = text(errors, b, 'role_label', 40, { blank: true });
      if ('position' in b && !(Number.isInteger(b.position) && Number(b.position) >= 0 && Number(b.position) <= 999)) errors.position = ['A valid integer is required.'];
      if (Object.keys(errors).length) return invalid(errors);
      const crew = org.crews.find((c) => c.id === m![1]);
      if (!crew) return notFound();
      const member = org.members.find((x) => x.id === m![2] && x.crew === crew.id);
      if (!member) return notFound();
      if (member.active_to !== null) return refusal(409, 'membership_ended', 'This membership has ended.');
      if (b.role === 'foreman' && member.role !== 'foreman') {
        const person = org.persons.find((p) => p.id === member.person_id)!;
        if (!(person.phone && person.email)) return refusal(400, 'foreman_needs_contact', 'A foreman needs a phone number and an e-mail.', 'role');
        if (this.openMembers(org, crew.id).some((x) => x.role === 'foreman')) return refusal(409, 'crew_has_foreman', 'This crew already has a foreman.');
      }
      if ('active_to' in b && String(b.active_to) < member.active_from) return refusal(400, 'ends_before_start', 'The end may not be before the start.', 'active_to');
      if ('role' in b) member.role = String(b.role);
      if (label !== undefined) member.role_label = label;
      if ('position' in b) member.position = Number(b.position);
      if ('active_to' in b) {
        if (String(b.active_to) < member.active_from) return refusal(400, 'ends_before_start', 'The end may not be before the start.', 'active_to');
        member.active_to = String(b.active_to);
      }
      return { status: 200, data: this.memberAnswer(org, member) };
    }

    // ── machines ──
    const machineNameRules = (name: string, except?: string): Answer | null => {
      if (org.machines.some((x) => x.id !== except && x.name.toLowerCase() === name.toLowerCase())) return refusal(409, 'machine_name_taken', 'A machine with this name exists.');
      if (org.aliases.some((a) => a.alias.toLowerCase() === name.toLowerCase())) return refusal(409, 'name_is_alias', 'This name is another name of a machine.');
      return null;
    };
    const choice = (errors: Record<string, string[]>, name: string, allowed: string[], required: boolean) => {
      if (!(name in b)) {
        if (required) errors[name] = [REQUIRED];
        return;
      }
      if (!allowed.includes(String(b[name]))) errors[name] = ['Not a valid choice.'];
    };
    if (path === '/machines/') {
      if (method === 'GET') return this.page([...org.machines].sort((x, y) => x.name.localeCompare(y.name)).map((x) => (this.listRates ? { ...this.machineAnswer(org, x), rate: this.rateToday(org.machineRates.filter((r) => r.owner === x.id)) } : this.machineAnswer(org, x))), params, url);
      if (method === 'POST') {
        const errors: Record<string, string[]> = {};
        const name = text(errors, b, 'name', 80, { required: true, name: true });
        choice(errors, 'ownership', ['owned', 'rented'], true);
        choice(errors, 'status', ['available', 'in_repair', 'retired'], false);
        if (Object.keys(errors).length) return invalid(errors);
        if (org.machines.length >= MAX_MACHINES) return refusal(409, 'machine_limit', `At most ${MAX_MACHINES.toLocaleString('en-US')} machines.`);
        const rule = machineNameRules(name!);
        if (rule) return rule;
        const machine = { id: stubId('machine'), name: name!, ownership: String(b.ownership), status: String(b.status ?? 'available') };
        org.machines.push(machine);
        return { status: 201, data: this.machineAnswer(org, machine) };
      }
    }
    if ((m = path.match(/^\/machines\/([^/]+)\/$/))) {
      const machine = org.machines.find((x) => x.id === m![1]);
      if (method === 'GET') return machine ? { status: 200, data: this.machineAnswer(org, machine) } : notFound();
      if (method === 'PATCH') {
        const errors: Record<string, string[]> = {};
        const name = text(errors, b, 'name', 80, { name: true });
        choice(errors, 'ownership', ['owned', 'rented'], false);
        choice(errors, 'status', ['available', 'in_repair', 'retired'], false);
        if (Object.keys(errors).length) return invalid(errors);
        if (!machine) return notFound();
        if (name !== undefined && name.toLowerCase() !== machine.name.toLowerCase()) {
          const rule = machineNameRules(name, machine.id);
          if (rule) return rule;
        }
        if (name !== undefined) machine.name = name;
        if ('ownership' in b) machine.ownership = String(b.ownership);
        if ('status' in b) machine.status = String(b.status);
        return { status: 200, data: this.machineAnswer(org, machine) };
      }
    }
    if ((m = path.match(/^\/machines\/([^/]+)\/rates\/$/))) {
      const machine = org.machines.find((x) => x.id === m![1]);
      if (method === 'GET') return machine ? this.ratesAnswer(org.machineRates.filter((r) => r.owner === machine.id), params, url) : notFound();
      if (method === 'POST') {
        const errors = rateErrors(b, '0.00');
        if (Object.keys(errors).length) return invalid(errors);
        if (!machine) return notFound();
        const row = { id: stubId('mrate'), owner: machine.id, rate: twoDecimals(String(b.rate).trim()), effective_from: String(b.effective_from ?? this.today), created_at: new Date(Date.UTC(2026, 11, 27, 0, 0, ++seq)).toISOString() };
        org.machineRates.push(row);
        return { status: 201, data: { id: row.id, rate: row.rate, effective_from: row.effective_from, created_at: row.created_at } };
      }
    }
    if ((m = path.match(/^\/machines\/([^/]+)\/aliases\/$/)) && method === 'POST') {
      const errors: Record<string, string[]> = {};
      const alias = text(errors, b, 'alias', 80, { required: true, name: true });
      if (Object.keys(errors).length) return invalid(errors);
      const machine = org.machines.find((x) => x.id === m![1]);
      if (!machine) return notFound();
      if (org.machines.some((x) => x.name.toLowerCase() === alias!.toLowerCase())) return refusal(409, 'alias_is_name', 'This is the name of a machine.');
      if (org.aliases.some((a) => a.alias.toLowerCase() === alias!.toLowerCase())) return refusal(409, 'alias_taken', 'This other name is already used.');
      if (org.aliases.filter((a) => a.machine === machine.id).length >= MAX_ALIASES) return refusal(409, 'alias_limit', `At most ${MAX_ALIASES} other names a machine.`);
      const row = { id: stubId('alias'), machine: machine.id, alias: alias! };
      org.aliases.push(row);
      return { status: 201, data: { id: row.id, alias: row.alias } };
    }
    if ((m = path.match(/^\/machines\/([^/]+)\/aliases\/([^/]+)\/$/)) && method === 'DELETE') {
      const i = org.aliases.findIndex((a) => a.id === m![2] && a.machine === m![1]);
      if (i < 0) return notFound();
      org.aliases.splice(i, 1);
      return { status: 204, data: '' };
    }

    // ── work types ──
    const workTypeRules = (data: Body, except?: string): Answer | null => {
      const others = org.workTypes.filter((w) => w.id !== except);
      if ('name' in data && others.some((w) => w.name.toLowerCase() === String(data.name).toLowerCase())) return refusal(409, 'work_type_name_taken', 'A work type with this name exists.');
      if (data.code && others.some((w) => w.code && w.code.toLowerCase() === String(data.code).toLowerCase())) return refusal(409, 'work_type_code_taken', 'A work type with this code exists.');
      return null;
    };
    if (path === '/work-types/') {
      if (method === 'GET') return this.page([...org.workTypes].sort((x, y) => x.name.localeCompare(y.name)), params, url);
      if (method === 'POST') {
        const errors: Record<string, string[]> = {};
        const name = text(errors, b, 'name', 80, { required: true, name: true });
        const code = text(errors, b, 'code', 16, { blank: true, name: true }) ?? '';
        if (Object.keys(errors).length) return invalid(errors);
        if (org.workTypes.length >= MAX_WORK_TYPES) return refusal(409, 'work_type_limit', `At most ${MAX_WORK_TYPES.toLocaleString('en-US')} work types.`);
        const rule = workTypeRules({ name, code });
        if (rule) return rule;
        const row = { id: stubId('worktype'), name: name!, code, active: true };
        org.workTypes.push(row);
        return { status: 201, data: row };
      }
    }
    if ((m = path.match(/^\/work-types\/([^/]+)\/$/)) && method === 'PATCH') {
      const errors: Record<string, string[]> = {};
      const name = text(errors, b, 'name', 80, { name: true });
      const code = text(errors, b, 'code', 16, { blank: true, name: true });
      if (Object.keys(errors).length) return invalid(errors);
      const row = org.workTypes.find((w) => w.id === m![1]);
      if (!row) return notFound();
      const data: Body = {};
      if (name !== undefined) data.name = name;
      if (code !== undefined) data.code = code;
      const rule = workTypeRules(data, row.id);
      if (rule) return rule;
      Object.assign(row, data);
      if ('active' in b) row.active = b.active === true;
      return { status: 200, data: row };
    }

    return { status: 404, data: { detail: 'Not found.' } };
  }
}

// Seed helpers for tests and screenshots.
export const seedPerson = (org: StubOrg, over: Partial<StubPerson> = {}): StubPerson => {
  const person: StubPerson = {
    id: stubId('person'), full_name: 'Person', phone: '', email: '', text_consent: false, text_consent_at: null,
    active: true, office_roles: [], ...over,
  };
  org.persons.push(person);
  return person;
};
export const seedPersonRate = (org: StubOrg, personId: string, rate: string, effectiveFrom = '2026-01-01') => {
  org.personRates.push({ id: stubId('prate'), owner: personId, rate, effective_from: effectiveFrom, created_at: `${effectiveFrom}T08:00:00Z` });
};
export const seedCrew = (org: StubOrg, name: string, members: [StubPerson, string, string?][] = []) => {
  const crew = { id: stubId('crew'), name, active: true };
  org.crews.push(crew);
  // con_person_one_open_crew: a seed may not put a person in two open places.
  for (const [person] of members) {
    if (org.members.some((x) => x.person_id === person.id && x.active_to === null)) throw new Error(`seedCrew: ${person.id} already has an open place`);
  }
  members.forEach(([person, role, label], i) =>
    org.members.push({ id: stubId('member'), crew: crew.id, person_id: person.id, role, role_label: label ?? '', position: i, active_from: '2026-03-02', active_to: null }),
  );
  return crew;
};
export const seedMachine = (org: StubOrg, name: string, ownership: string, rate?: string, aliases: string[] = [], status = 'available') => {
  const machine = { id: stubId('machine'), name, ownership, status };
  org.machines.push(machine);
  if (rate !== undefined) org.machineRates.push({ id: stubId('mrate'), owner: machine.id, rate, effective_from: '2026-01-01', created_at: '2026-01-01T08:00:00Z' });
  for (const alias of aliases) org.aliases.push({ id: stubId('alias'), machine: machine.id, alias });
  return machine;
};

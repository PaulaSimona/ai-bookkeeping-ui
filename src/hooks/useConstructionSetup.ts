// useConstructionSetup… (CON-1 screens, AM-453, AM-428, AM-422) — the data
// layer of construction setup. Owner lane only; nothing here is shared with
// Tier 1 or with the staff surfaces, and there is no global store: what is
// read lives in the state of the screen that read it, so leaving the page
// drops it (rates included).
//
// Shapes copied from the backend (construction/setup_serializers.py,
// rate_serializers.py, setup_views.py at ffe358c; AM-453 for its two changes
// of the next backend release: `available` in the owner's settings answer,
// and the paged rate history {in_force, history, count, next, previous}).
//
// Every read belongs to the business it was asked for: an answer that
// arrives after the business changed is dropped. The api interceptor
// resolves non-401 errors, resolves a cancelled request to null and a
// dropped connection (no response at all) to undefined, so every caller
// status-checks: null is silence, undefined is a failure with words (R-7,
// R-8, R-17; AM-482 B 3). No rate, phone or e-mail is ever put in an address:
// they travel in request bodies only.
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import api from '@/utils/api';
import { useOptionalOrgContext, useOrgContext } from '@/context/OrgContext';
import { ConstructionStatusContext } from '@/hooks/constructionStatusContext';

const BASE = '/api/accounting/construction';
export const CONSTRUCTION_SETTINGS_URL = `${BASE}/settings/`;
export const AREAS_URL = `${BASE}/areas/`;
export const PERSONS_URL = `${BASE}/persons/`;
export const CREWS_URL = `${BASE}/crews/`;
export const MACHINES_URL = `${BASE}/machines/`;
export const WORK_TYPES_URL = `${BASE}/work-types/`;

const id = (value: string) => encodeURIComponent(value);
export const personUrl = (personId: string) => `${PERSONS_URL}${id(personId)}/`;
export const personRatesUrl = (personId: string) => `${personUrl(personId)}rates/`;
export const personEraseUrl = (personId: string) => `${personUrl(personId)}erase/`;
export const crewUrl = (crewId: string) => `${CREWS_URL}${id(crewId)}/`;
export const crewMembersUrl = (crewId: string) => `${crewUrl(crewId)}members/`;
export const crewMemberUrl = (crewId: string, memberId: string) => `${crewMembersUrl(crewId)}${id(memberId)}/`;
export const machineUrl = (machineId: string) => `${MACHINES_URL}${id(machineId)}/`;
export const machineRatesUrl = (machineId: string) => `${machineUrl(machineId)}rates/`;
export const machineAliasesUrl = (machineId: string) => `${machineUrl(machineId)}aliases/`;
export const machineAliasUrl = (machineId: string, aliasId: string) => `${machineAliasesUrl(machineId)}${id(aliasId)}/`;
export const areaUrl = (areaId: string) => `${AREAS_URL}${id(areaId)}/`;
export const workTypeUrl = (workTypeId: string) => `${WORK_TYPES_URL}${id(workTypeId)}/`;

// ── Shapes ───────────────────────────────────────────────────────────────────
// setup_serializers.settings_answer: the owner's answer. `available` (AM-453
// 1c) is read as true only when the server says true: a missing key is false.
export interface ConstructionSettings {
  available: boolean;
  enabled: boolean;
  ot_multiplier: string;
  dt_multiplier: string;
  ot_after_day_hours: string;
  dt_after_day_hours: string;
  ot_after_week_hours: string;
  // D-1: the company's day, when the answer carries it (YYYY-MM-DD); null
  // before the server sends it (the screens then use the browser's day).
  today: string | null;
  // CON-8c: how the crews are planned ('' = not asked yet). null: the server
  // sends no such key, so it has no schedule (before CON-8a): no line in the
  // menu, no page, no part in the set-up.
  plan_by: PlanBy | '' | null;
}
export type PlanBy = 'day' | 'hour';

export const OVERTIME_FIELDS = [
  'ot_multiplier',
  'dt_multiplier',
  'ot_after_day_hours',
  'dt_after_day_hours',
  'ot_after_week_hours',
] as const;
export type OvertimeField = (typeof OVERTIME_FIELDS)[number];

// The model's defaults (construction/models.py ConstructionSettings).
export const OVERTIME_DEFAULTS: Record<OvertimeField, string> = {
  ot_multiplier: '1.50',
  dt_multiplier: '2.00',
  ot_after_day_hours: '8.00',
  dt_after_day_hours: '12.00',
  ot_after_week_hours: '40.00',
};

export type SettingsPayload = Partial<{ enabled: boolean; plan_by: PlanBy } & Record<OvertimeField, string>>;

export interface Area {
  id: string;
  code: string;
  name: string;
  active: boolean;
}

export type OfficeRole = 'superintendent' | 'project_manager' | 'estimator';
export interface Person {
  id: string;
  full_name: string;
  phone: string;
  email: string;
  text_consent: boolean;
  text_consent_at: string | null;
  active: boolean;
  office_roles: OfficeRole[];
  // AM-489 B 1: the cost in force today, when the list carries it ("68.00"
  // or null = no cost today). A missing key: the screen reads it per row.
  rate?: string | null;
}

export type CrewRole = 'foreman' | 'operator' | 'labourer' | 'other';
export interface CrewMember {
  id: string;
  person_id: string;
  full_name: string;
  role: CrewRole;
  role_label: string;
  position: number;
  active_from: string;
  active_to: string | null;
}

export interface Crew {
  id: string;
  name: string;
  display_name: string;
  active: boolean;
  people_count: number;
  members: CrewMember[];
  // Only in the list (and create) answer: the sum of the open members' rates
  // in force, or null when a member has no rate or the crew has nobody.
  rate?: string | null;
}

export type Ownership = 'owned' | 'rented';
export type MachineStatus = 'available' | 'in_repair' | 'retired';
export interface Machine {
  id: string;
  name: string;
  ownership: Ownership;
  status: MachineStatus;
  aliases: { id: string; alias: string }[];
  // AM-489 B 1, B 4: as Person.rate.
  rate?: string | null;
}

export interface WorkType {
  id: string;
  name: string;
  code: string;
  active: boolean;
}

export interface RateRow {
  id: string;
  rate: string;
  effective_from: string;
  created_at: string;
}

export interface Rates {
  inForce: RateRow | null;
  history: RateRow[];
}

// ── Settings: one read for the owner of the active business ──────────────────
export const settingsOf = (data: Record<string, unknown>): ConstructionSettings => ({
  available: data.available === true,
  enabled: data.enabled === true,
  ot_multiplier: String(data.ot_multiplier ?? OVERTIME_DEFAULTS.ot_multiplier),
  dt_multiplier: String(data.dt_multiplier ?? OVERTIME_DEFAULTS.dt_multiplier),
  ot_after_day_hours: String(data.ot_after_day_hours ?? OVERTIME_DEFAULTS.ot_after_day_hours),
  dt_after_day_hours: String(data.dt_after_day_hours ?? OVERTIME_DEFAULTS.dt_after_day_hours),
  ot_after_week_hours: String(data.ot_after_week_hours ?? OVERTIME_DEFAULTS.ot_after_week_hours),
  today: typeof data.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.today) ? data.today : null,
  plan_by: typeof data.plan_by !== 'string' ? null : data.plan_by === 'day' || data.plan_by === 'hour' ? data.plan_by : '',
});

export const patchConstructionSettings = (payload: SettingsPayload) =>
  api.patch(CONSTRUCTION_SETTINGS_URL, payload);

export interface LoadedSettings {
  orgId: string;
  settings: ConstructionSettings | null;
  error: string | null;
  // A real "no" from the server (403, 404): the person may not use it. Any
  // other failure (5xx, 429, a dropped connection) is not a "no" (R-7).
  denied: boolean;
}

export const SETTINGS_FAILED = 'Could not load the construction settings.';

export const settingsAnswer = (orgId: string, res: { status?: number; data?: any } | undefined): LoadedSettings => {
  if (res?.status === 200 && res.data && typeof res.data === 'object') {
    return { orgId, settings: settingsOf(res.data), error: null, denied: false };
  }
  if (res?.status === 403 || res?.status === 404) {
    return { orgId, settings: null, error: res.data?.detail ?? SETTINGS_FAILED, denied: true };
  }
  return { orgId, settings: null, error: SETTINGS_FAILED, denied: false };
};

// `wanted`: the caller is the owner of a business with Tier 2. Otherwise no
// call is made at all. AM-488: Settings (a Tier 1 page, also drawn without an
// OrgProvider in its own tests) holds the one read for its tab bar and the
// Construction tab, so the business is read from the optional context.
export type ConstructionSettingsState = ReturnType<typeof useConstructionSettings>;
// CON-3U ("Shared read"): with ConstructionStatusProvider mounted (App.tsx),
// the read and the save are the provider's, one per business, shared with the
// Sidebar; without it (a page drawn alone) the page reads for itself.
export const useConstructionSettings = (wanted: boolean) => {
  const shared = useContext(ConstructionStatusContext);
  const activeOrgId = useOptionalOrgContext()?.activeOrgId ?? null;
  const orgId = wanted && activeOrgId ? activeOrgId : null;
  const [loaded, setLoaded] = useState<LoadedSettings | null>(null);
  const [revision, setRevision] = useState(0);
  const refetch = useCallback(() => setRevision((r) => r + 1), []);
  // "Try again" after a failed read: the loader shows until the new answer.
  const retry = useCallback(() => {
    setLoaded(null);
    setRevision((r) => r + 1);
  }, []);

  useEffect(() => {
    if (shared && orgId) return shared.want(orgId);
    return undefined;
  }, [shared, orgId]);

  useEffect(() => {
    if (!orgId || shared) return;
    let cancelled = false;
    api
      .get(CONSTRUCTION_SETTINGS_URL)
      .then((res) => {
        if (cancelled || res === null) return;
        setLoaded(settingsAnswer(orgId, res));
      })
      .catch((err) => {
        if (!cancelled) setLoaded(settingsAnswer(orgId, err?.response));
      });
    return () => {
      cancelled = true;
    };
  }, [orgId, revision, shared]);

  // Sends the change; the shared value changes only from the server's answer,
  // and only while the same business is active.
  const save = useCallback(
    async (payload: SettingsPayload) => {
      const res = await patchConstructionSettings(payload);
      if (res?.status === 200 && orgId) {
        setLoaded((prev) =>
          prev && prev.orgId === orgId
            ? { orgId, settings: { ...settingsOf(res.data), available: prev.settings?.available === true || res.data?.available === true }, error: null, denied: false }
            : prev,
        );
      }
      return res;
    },
    [orgId],
  );

  if (shared) return shared.view(orgId);
  // "Try again": the failed answer stays until the new one arrives.
  const current = orgId && loaded?.orgId === orgId ? loaded : null;
  return {
    settings: current?.settings ?? null,
    error: current?.error ?? null,
    isLoading: orgId !== null && current === null,
    // The read failed without a "no": the page says so and offers Try again.
    failed: current !== null && current.settings === null && !current.denied,
    refetch,
    retry,
    save,
  };
};

// ── Lists: every page, up to a limit, never cut in silence ───────────────────
// AccountingPagination: {count, next, previous, results}, at most 200 a page.
export const PAGE_SIZE = 200;
export const LIST_LIMIT = 1000;

export interface ListState<T> {
  items: T[];
  // The server's count: when it is above `items.length` the list was cut at
  // the limit, and the screen says so.
  count: number;
  isLoading: boolean;
  error: string | null;
  refetch: () => void;
}

const LIST_FAILED = 'Could not load this list.';

interface LoadedList<T> {
  orgId: string;
  items: T[];
  count: number;
  error: string | null;
}

export const useConstructionList = <T,>(url: string, enabled = true, limit = LIST_LIMIT): ListState<T> => {
  const { activeOrgId } = useOrgContext();
  const orgId = enabled && activeOrgId ? activeOrgId : null;
  const [loaded, setLoaded] = useState<LoadedList<T> | null>(null);
  const [revision, setRevision] = useState(0);
  const refetch = useCallback(() => setRevision((r) => r + 1), []);

  useEffect(() => {
    if (!orgId) return;
    let cancelled = false;
    const walk = async () => {
      const items: T[] = [];
      let count = 0;
      for (let page = 1; items.length < limit; page += 1) {
        // eslint-disable-next-line no-await-in-loop
        const res = await api.get(url, { params: { page, page_size: PAGE_SIZE } });
        if (cancelled || res === null) return;
        if (res?.status !== 200) {
          setLoaded((prev) => ({
            orgId,
            // A failed re-read keeps the list that is shown.
            items: prev?.orgId === orgId ? prev.items : [],
            count: prev?.orgId === orgId ? prev.count : 0,
            error: res?.data?.detail ?? LIST_FAILED,
          }));
          return;
        }
        const results: T[] = Array.isArray(res.data?.results) ? res.data.results : [];
        count = typeof res.data?.count === 'number' ? res.data.count : items.length + results.length;
        items.push(...results);
        if (!res.data?.next || results.length === 0) break;
      }
      setLoaded({ orgId, items: items.slice(0, limit), count, error: null });
    };
    walk().catch((err) => {
      if (!cancelled) {
        setLoaded((prev) => ({
          orgId,
          items: prev?.orgId === orgId ? prev.items : [],
          count: prev?.orgId === orgId ? prev.count : 0,
          error: err?.response?.data?.detail ?? LIST_FAILED,
        }));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [orgId, url, limit, revision]);

  const current = orgId && loaded?.orgId === orgId ? loaded : null;
  return {
    items: current?.items ?? [],
    count: current?.count ?? 0,
    isLoading: orgId !== null && current === null,
    error: current?.error ?? null,
    refetch,
  };
};

// ── Rates: today's rate and the earlier ones ────────────────────────────────
// AM-453 (2): {in_force, history: the rows of this page, count, next,
// previous}; in_force is computed over all rows on every page. Every page of
// the history is read (up to a limit), so no earlier rate is hidden.
const RATE_PAGES_LIMIT = 25;
const RATES_FAILED = 'Could not load the rates.';

export const readRates = async (
  url: string,
  isCancelled: () => boolean,
): Promise<{ rates: Rates } | { error: string } | null> => {
  const history: RateRow[] = [];
  let inForce: RateRow | null = null;
  for (let page = 1; page <= RATE_PAGES_LIMIT; page += 1) {
    // eslint-disable-next-line no-await-in-loop
    const res = await api.get(url, page === 1 ? undefined : { params: { page } });
    if (isCancelled() || res === null) return null;
    if (res?.status !== 200) return { error: res?.data?.detail ?? RATES_FAILED };
    if (page === 1) inForce = res.data?.in_force ?? null;
    const rows: RateRow[] = Array.isArray(res.data?.history) ? res.data.history : [];
    history.push(...rows);
    if (!res.data?.next || rows.length === 0) break;
  }
  return { rates: { inForce, history } };
};

interface LoadedRates {
  key: string;
  rates: Rates | null;
  error: string | null;
}

export const useRates = (url: string | null) => {
  const { activeOrgId } = useOrgContext();
  const key = url && activeOrgId ? `${activeOrgId} ${url}` : null;
  const [loaded, setLoaded] = useState<LoadedRates | null>(null);
  const [revision, setRevision] = useState(0);
  const refetch = useCallback(() => setRevision((r) => r + 1), []);

  useEffect(() => {
    if (!key || !url) return;
    let cancelled = false;
    readRates(url, () => cancelled)
      .then((answer) => {
        if (cancelled || answer === null) return;
        if ('rates' in answer) setLoaded({ key, rates: answer.rates, error: null });
        else setLoaded((prev) => ({ key, rates: prev?.key === key ? prev.rates : null, error: answer.error }));
      })
      .catch(() => {
        if (!cancelled) setLoaded((prev) => ({ key, rates: prev?.key === key ? prev.rates : null, error: RATES_FAILED }));
      });
    return () => {
      cancelled = true;
    };
  }, [key, url, revision]);

  const current = key && loaded?.key === key ? loaded : null;
  return {
    rates: current?.rates ?? null,
    error: current?.error ?? null,
    isLoading: key !== null && current === null,
    refetch,
  };
};

// ── The cost of each row (AM-489 B; AM-487 B 2; D-5) ────────────────────────
// A row of the people or the equipment list says its cost today. The list's
// own `rate` key is used when it is there (the next server); without it one
// read of the first page of that row's rates (its in_force) per row, at most
// 4 at a time, never a second for the same row, except on "Try again" or after
// a cost saved for another day. A refused or dropped read is an error, never
// "no cost". The answers live in this hook's state only.
export const COST_FAILED = 'Could not load the cost.';
export const COST_READS_AT_ONCE = 4;

export const readCostInForce = async (
  url: string,
  isCancelled: () => boolean,
): Promise<{ rate: string | null } | { error: string } | null> => {
  try {
    const res = await api.get(url);
    if (isCancelled() || res === null) return null;
    if (res?.status !== 200) return { error: COST_FAILED };
    const inForce = res.data?.in_force;
    return { rate: inForce && typeof inForce.rate === 'string' ? inForce.rate : null };
  } catch {
    return isCancelled() ? null : { error: COST_FAILED };
  }
};

export type RowCost = { state: 'loading' } | { state: 'known'; rate: string | null } | { state: 'error' };
export interface RowCosts {
  costOf: (id: string) => RowCost;
  retry: (id: string) => void;
  // The cost the screen knows from its own write (no read).
  setKnown: (id: string, rate: string | null) => void;
  // A cost written for another day: read that row once more.
  reread: (id: string) => void;
}

export const useRowCosts = (rows: { id: string; rate?: string | null }[], urlOf: (id: string) => string): RowCosts => {
  const [costs, setCosts] = useState<Record<string, RowCost>>({});
  const known = useRef<Record<string, RowCost>>({});
  const queue = useRef<string[]>([]);
  const running = useRef(0);
  const alive = useRef(true);
  const urlOfRef = useRef(urlOf);
  urlOfRef.current = urlOf;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const put = useCallback((id: string, cost: RowCost) => {
    known.current = { ...known.current, [id]: cost };
    setCosts(known.current);
  }, []);

  const pump = useCallback(() => {
    while (running.current < COST_READS_AT_ONCE && queue.current.length > 0) {
      const id = queue.current.shift()!;
      running.current += 1;
      void readCostInForce(urlOfRef.current(id), () => !alive.current).then((answer) => {
        running.current -= 1;
        if (!alive.current || answer === null) return;
        put(id, 'rate' in answer ? { state: 'known', rate: answer.rate } : { state: 'error' });
        pump();
      });
    }
  }, [put]);

  const ask = useCallback(
    (id: string) => {
      // Never two reads of one row at once (two presses of Try again).
      if (known.current[id]?.state === 'loading') return;
      put(id, { state: 'loading' });
      queue.current.push(id);
      pump();
    },
    [put, pump],
  );

  useEffect(() => {
    for (const row of rows) {
      if ('rate' in row && row.rate !== undefined) {
        const cost = known.current[row.id];
        if (!(cost?.state === 'known' && cost.rate === row.rate)) put(row.id, { state: 'known', rate: row.rate });
      } else if (!known.current[row.id]) {
        ask(row.id);
      }
    }
  }, [rows, put, ask]);

  return {
    costOf: (id) => costs[id] ?? known.current[id] ?? { state: 'loading' },
    retry: ask,
    setKnown: (id, rate) => put(id, { state: 'known', rate }),
    reread: ask,
  };
};

// ── The company's day (D-1) ─────────────────────────────────────────────────
// The settings answer's `today` when it is there, else the browser's day.
const browserToday = (): string => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};
export const companyToday = (settings: { today?: string | null } | null | undefined): string => settings?.today ?? browserToday();
// AM-487 B 5: the first cost counts from one year before the company's day
// (29 February → 28 February), so a report or an estimate for a past day
// never lacks it.
export const oneYearBefore = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  const day = m === 2 && d === 29 ? 28 : d;
  return `${String(y - 1).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

// ── Phone numbers as people write them (AM-475, 2) ──────────────────────────
// A North American number (+1 and ten digits) is shown 604-555-0101; any
// other is shown as stored. The stored value never changes; the field
// accepts both forms.
export const showPhone = (stored: string): string => {
  const m = /^\+1(\d{3})(\d{3})(\d{4})$/.exec(stored);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : stored;
};
// The number a typed text stands for, compared by its digits as the server
// normalises them (setup_serializers.normalise_phone): "604 555 0101",
// "604-555-0101" and "+16045550101" are one number. A text the server would
// refuse is compared as typed.
export const phoneKey = (typed: string): string => {
  const text = typed.replace(/[\s().-]/g, '');
  if (text === '') return '';
  const plus = text.startsWith('+');
  let digits = plus ? text.slice(1) : text;
  if (!/^[0-9]+$/.test(digits)) return typed.trim();
  if (!plus && digits.length === 10) digits = `1${digits}`;
  return `+${digits}`;
};

// ── Writes (the house pattern: the api util; callers status-check) ───────────
export interface PersonPayload {
  full_name?: string;
  phone?: string;
  email?: string;
  text_consent?: boolean;
  office_roles?: OfficeRole[];
}
export const createPerson = (body: PersonPayload) => api.post(PERSONS_URL, body);
export const updatePerson = (personId: string, body: PersonPayload) => api.patch(personUrl(personId), body);
export const erasePerson = (personId: string) => api.post(personEraseUrl(personId), {});
export const addPersonRate = (personId: string, body: { rate: string; effective_from?: string }) =>
  api.post(personRatesUrl(personId), body);

export const createCrew = (body: { name?: string }) => api.post(CREWS_URL, body);
export const updateCrew = (crewId: string, body: { name?: string; active?: boolean }) => api.patch(crewUrl(crewId), body);
export const addCrewMember = (
  crewId: string,
  body: { person_id: string; role: CrewRole; role_label?: string },
) => api.post(crewMembersUrl(crewId), body);
export const updateCrewMember = (
  crewId: string,
  memberId: string,
  body: { active_to?: string; role?: CrewRole; role_label?: string },
) => api.patch(crewMemberUrl(crewId, memberId), body);

export const createMachine = (body: { name: string; ownership: Ownership; status?: MachineStatus }) =>
  api.post(MACHINES_URL, body);
export const updateMachine = (machineId: string, body: { name?: string; ownership?: Ownership; status?: MachineStatus }) =>
  api.patch(machineUrl(machineId), body);
export const addMachineRate = (machineId: string, body: { rate: string; effective_from?: string }) =>
  api.post(machineRatesUrl(machineId), body);
export const addMachineAlias = (machineId: string, alias: string) => api.post(machineAliasesUrl(machineId), { alias });
export const deleteMachineAlias = (machineId: string, aliasId: string) => api.delete(machineAliasUrl(machineId, aliasId));

export const createWorkType = (body: { name: string; code?: string }) => api.post(WORK_TYPES_URL, body);
export const updateWorkType = (workTypeId: string, body: { name?: string; code?: string; active?: boolean }) =>
  api.patch(workTypeUrl(workTypeId), body);

export const createArea = (body: { code: string; name: string }) => api.post(AREAS_URL, body);
export const updateArea = (areaId: string, body: { name?: string; active?: boolean }) => api.patch(areaUrl(areaId), body);

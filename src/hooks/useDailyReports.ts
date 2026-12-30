// useDailyReports (CON-6O, AM-542 D) — the data layer of the office's side of
// the daily report: a job's days, one report with the cost by the rates, a
// report filled in or corrected by the office, and the foreman's link. Owner
// lane only; nothing here is used by Tier 1, and nothing here is imported by
// the foreman's page (src/field/).
//
// Shapes and bodies copied from the backend, origin/con/con6-daily-report
// 4f08043: construction/office_report_views.py (the routes), report_serializers.py
// (ReportInput, owner_report, owner_day, owner_history_row), report_service.py
// (WORDS, the states, quantity_over's items), and link_views.py / link_service.py
// on origin/main (the link's answer and refusals). AM-543: the owner's job
// answer names each item by `id` (CON-4b); an item without one is not offered.
//
// Every number is the server's string; the screens never add or round one.
// The words are "cost by your rates", never the other word (AM-524 4). The
// foreman's link travels in a body only and is never kept here.
import { useEffect, useState } from 'react';
import api from '@/utils/api';
import type { Res } from '@/hooks/useEstimates';
import { useOrgNow } from '@/hooks/useOrgNow';
import { JOBS_URL } from '@/hooks/useJobs';
import { PERSONS_URL, crewUrl } from '@/hooks/useConstructionSetup';

const BASE = '/api/accounting/construction';
const id = (value: string) => encodeURIComponent(value);
export const jobReportsUrl = (jobId: string) => `${JOBS_URL}${id(jobId)}/reports/`;
export const REPORTS_URL = `${BASE}/reports/`;
export const reportUrl = (reportId: string) => `${REPORTS_URL}${id(reportId)}/`;
export const personLinkUrl = (personId: string) => `${PERSONS_URL}${id(personId)}/link/`;

// The server's page of days (report_service.PAGE_DAYS); the screen shows 14 at once.
export const PAGE_DAYS = 60;
export const DAYS_AT_ONCE = 14;
// report_serializers: the most rows a body may carry.
export const MAX_PEOPLE_ROWS = 60;
export const MAX_MACHINE_ROWS = 60;
export const MAX_ITEM_ROWS = 200;

// ── Shapes ───────────────────────────────────────────────────────────────────
export type DayState = 'sent' | 'no_work' | 'missing' | null;
export type FilledBy = 'foreman_link' | 'owner';
export type NoWorkReason = 'weather' | 'waiting' | 'other';
export const NO_WORK_REASONS: NoWorkReason[] = ['weather', 'waiting', 'other'];

export interface Filled {
  filled_by_kind: FilledBy;
  filled_by_person: string | null;
  for_person: string | null;
  sent_at: string;
}
export interface DayReport extends Filled {
  id: string;
  crew: { id: string; label: string };
  no_work: boolean;
  more_than_job: boolean;
  corrected: boolean;
  // AM-556 A 1 (CON-7C): the people of the report and their hours, the server's.
  people_count?: number;
  people_hours?: string;
}
export interface Day {
  day: string;
  weekday: string;
  state: DayState;
  reports: DayReport[];
}
export interface Counts {
  sent: number;
  no_work: number;
  missing: number;
}
export interface DaysPage {
  job_id: string;
  job_number: string;
  today: string;
  offer_day: string;
  start_date: string;
  page: number;
  pages: number;
  reports: Counts;
  days: Day[];
}
export interface ReportItem {
  job_item_id: string | null;
  description: string;
  quantity: string;
  crew_hours: string;
  // AM-556 A 1 (CON-7C): the row's people and hours each, null when not sent.
  workers?: number | null;
  hours_each?: string | null;
  labour_cost_by_rates: string;
  equipment_cost_by_rates: string;
}
export interface ReportPerson {
  person_id: string;
  name: string;
  hours: string;
  whole_day_hours: string;
  regular: string | null;
  overtime: string | null;
  double: string | null;
  rate: string | null;
  cost_by_rates: string | null;
}
export interface ReportMachine {
  machine_id: string;
  name: string;
  ownership: 'owned' | 'rented';
  job_item_id: string | null;
  hours: string;
  rate: string | null;
  cost_by_rates: string | null;
  expected: string | null;
}
export interface HistoryRow extends Filled {
  id: string;
  replaces: string | null;
  no_work: boolean;
}
export interface Report extends Filled {
  id: string;
  job_id: string;
  job_number: string;
  crew: { id: string; label: string };
  day: string;
  no_work: boolean;
  no_work_reason: NoWorkReason | null;
  no_work_note: string;
  note: string;
  more_than_job: boolean;
  replaces: string | null;
  current: boolean;
  client_key: string;
  items: ReportItem[];
  people: ReportPerson[];
  machines: ReportMachine[];
  crew_hours: string;
  people_hours: string;
  cost_by_rates: { labour: string; equipment: string; total: string };
  rate_missing: string[];
  history: HistoryRow[];
}
// 409 quantity_over: the items over the job's quantity.
export interface OverItem {
  job_item_id: string;
  description: string;
  unit: string;
  quantity: string;
  to_date: string;
  today: string;
}
// The foreman's link (link_views.link_answer). Never kept, never logged.
export interface LinkAnswer {
  link: string;
  created_at: string;
  last_used_at: string | null;
  opens_now: boolean;
  note: string | null;
  replaced?: boolean;
}

// ── The body: its own fixed list of keys (ReportInput) ───────────────────────
export const REPORT_KEYS = [
  'job_id', 'day', 'client_key', 'replaces', 'no_work', 'no_work_reason', 'no_work_note', 'note', 'confirm_more', 'confirm_other_crew', 'items', 'people', 'machines',
] as const;
export interface ReportBody {
  job_id: string;
  day: string;
  client_key: string;
  replaces?: string;
  no_work?: boolean;
  no_work_reason?: NoWorkReason | '';
  no_work_note?: string;
  note?: string;
  confirm_more?: boolean;
  confirm_other_crew?: boolean;
  // AM-556 A 1: People × Hours each, or the total as before; never both.
  items?: ReportBodyItem[];
  people?: { person_id: string; hours: string }[];
  machines?: { machine_id: string; job_item_id: string | null; hours: string }[];
}
export type ReportBodyItem = { job_item_id: string | null; quantity: string } & ({ workers: number; hours_each: string } | { crew_hours: string });
const onlyKeys = (body: ReportBody): Partial<ReportBody> => {
  const out: Record<string, unknown> = {};
  for (const key of REPORT_KEYS) if ((body as unknown as Record<string, unknown>)[key] !== undefined) out[key] = (body as unknown as Record<string, unknown>)[key];
  return out as Partial<ReportBody>;
};

// A new client_key: one per typed report, the same at every try (B 7).
export const newClientKey = (): string => crypto.randomUUID();

// ── Calls ────────────────────────────────────────────────────────────────────
export const readDays = (jobId: string, page: number) => api.get(jobReportsUrl(jobId), { params: { page } });
export const readReport = (reportId: string) => api.get(reportUrl(reportId));
export const sendReport = (body: ReportBody) => api.post(REPORTS_URL, onlyKeys(body));
export const showLink = (personId: string) => api.get(personLinkUrl(personId));
export const makeLink = (personId: string) => api.post(personLinkUrl(personId), {});
export const stopLink = (personId: string) => api.delete(personLinkUrl(personId));
// AM-556 C 1: the server e-mails the person's link to the person's stored address; the answer carries no link.
export const emailLink = (personId: string) => api.post(`${personLinkUrl(personId)}email/`, {});

export const isReport = (data: unknown): data is Report =>
  !!data && typeof data === 'object' && typeof (data as Report).id === 'string' && Array.isArray((data as Report).people) && !!(data as Report).cost_by_rates;
export const isDaysPage = (data: unknown): data is DaysPage =>
  !!data && typeof data === 'object' && Array.isArray((data as DaysPage).days) && typeof (data as DaysPage).pages === 'number';
export const linkOf = (res: Res): string | null => (typeof res?.data?.link === 'string' && res.data.link ? (res.data.link as string) : null);

// ── A job's days: page 1 at once, the next page when "Show more" needs it ────
// `revision` reads them again (after a report is stored). An answer that comes
// after another business was chosen, or after the part is gone, does nothing.
export type DaysState =
  | { kind: 'loading' }
  | { kind: 'failed' }
  | { kind: 'days'; pages: DaysPage[]; more: 'idle' | 'loading' | 'failed' };

// CON-7U: `on` false (an undone job) reads nothing.
export const useJobDays = (jobId: string, revision: number, on = true) => {
  const orgRef = useOrgNow();
  const [round, setRound] = useState(0);
  const key = `${jobId}|${revision}|${round}`;
  const [held, setHeld] = useState<{ key: string; value: DaysState } | null>(null);

  useEffect(() => {
    if (!on) return undefined;
    let gone = false;
    const org = orgRef.current;
    setHeld((prev) => (prev && prev.key.startsWith(`${jobId}|`) && prev.value.kind === 'days' ? { key, value: prev.value } : { key, value: { kind: 'loading' } }));
    void readDays(jobId, 1).then((res: Res) => {
      if (gone || res === null || orgRef.current !== org) return;
      setHeld({ key, value: res?.status === 200 && isDaysPage(res.data) ? { kind: 'days', pages: [res.data], more: 'idle' } : { kind: 'failed' } });
    });
    return () => {
      gone = true;
    };
    // `key` carries the job, the revision and the round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, on]);

  const value: DaysState = held && held.key === key ? held.value : { kind: 'loading' };
  const loadNext = async () => {
    if (value.kind !== 'days' || value.more === 'loading') return;
    const last = value.pages[value.pages.length - 1];
    if (last.page >= last.pages) return;
    const org = orgRef.current;
    const before = value.pages;
    setHeld({ key, value: { kind: 'days', pages: before, more: 'loading' } });
    const res: Res = await readDays(jobId, last.page + 1);
    if (res === null || orgRef.current !== org) return;
    setHeld((prev) =>
      prev && prev.key === key
        ? { key, value: res?.status === 200 && isDaysPage(res.data) ? { kind: 'days', pages: [...before, res.data], more: 'idle' } : { kind: 'days', pages: before, more: 'failed' } }
        : prev,
    );
  };
  return { value, loadNext, retry: () => setRound((r) => r + 1) };
};

// ── One report: read when opened, or the one a write just answered ───────────
export type ReportState = { kind: 'loading' } | { kind: 'failed' } | { kind: 'report'; report: Report };

export const useReport = (reportId: string, handed: Report | null) => {
  const orgRef = useOrgNow();
  const [round, setRound] = useState(0);
  const key = `${reportId}|${round}`;
  const [held, setHeld] = useState<{ key: string; value: ReportState } | null>(null);
  const given = handed && handed.id === reportId && round === 0 ? handed : null;

  useEffect(() => {
    if (given) return undefined;
    let gone = false;
    const org = orgRef.current;
    setHeld({ key, value: { kind: 'loading' } });
    void readReport(reportId).then((res: Res) => {
      if (gone || res === null || orgRef.current !== org) return;
      setHeld({ key, value: res?.status === 200 && isReport(res.data) ? { kind: 'report', report: res.data } : { kind: 'failed' } });
    });
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, given]);

  const value: ReportState = given ? { kind: 'report', report: given } : held && held.key === key ? held.value : { kind: 'loading' };
  return { value, retry: () => setRound((r) => r + 1) };
};

// ── The job's crew, for "Who worked" (AM-546 2) ──────────────────────────────
// One read, of that crew, when Fill in or Correct opens: its open members in
// the crew's order. No crew, or the read failed: 'failed' (the form then shows
// every active person, as before). A cancelled read (null) says nothing.
export type CrewPeople = { kind: 'loading' } | { kind: 'crew'; people: { id: string; name: string }[] } | { kind: 'failed' };
export const readCrew = (crewId: string) => api.get(crewUrl(crewId));
const isCrewAnswer = (data: unknown): data is { members: { person_id: string; full_name: string; position: number }[] } =>
  !!data && typeof data === 'object' && Array.isArray((data as { members?: unknown }).members);

export const useCrewPeople = (crewId: string | null): CrewPeople => {
  const orgRef = useOrgNow();
  const [held, setHeld] = useState<{ key: string | null; value: CrewPeople } | null>(null);
  useEffect(() => {
    if (!crewId) return undefined;
    let gone = false;
    const org = orgRef.current;
    void readCrew(crewId).then((res: Res) => {
      if (gone || res === null || orgRef.current !== org) return;
      const value: CrewPeople =
        res?.status === 200 && isCrewAnswer(res.data)
          ? { kind: 'crew', people: [...res.data.members].sort((a, b) => a.position - b.position).map((m) => ({ id: m.person_id, name: m.full_name })) }
          : { kind: 'failed' };
      setHeld({ key: crewId, value });
    });
    return () => {
      gone = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crewId]);
  if (!crewId) return { kind: 'failed' };
  return held && held.key === crewId ? held.value : { kind: 'loading' };
};

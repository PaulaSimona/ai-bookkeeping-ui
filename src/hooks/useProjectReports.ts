// useProjectReports (J1c-3a, R-J1C-1, R-J1C-6) — the two Projects report reads
// of the client lane: one project's report (GET projects/<id>/report/) and the
// summary by project, job type or customer (GET projects/summary/). Nothing
// here is shared with the staff surfaces.
//
// Shapes copied from the backend at fec4af1: project_views.py:865-975 and
// project_queries.py:293-502. Money is the server's two-decimal string, shown
// as it is and never added up in the browser. Every refusal keeps its status
// and machine code: the uniform 404 ({"detail": "Not found."}) is told apart
// from any other refusal, and a 404 with a code is not "not found".
//
// One read at a time per hook: a newer read, a change of what is asked, or an
// unmount drops the answer of the one before, so a slow answer never shows
// over a newer question (or another business).
import { useCallback, useEffect, useState } from 'react';
import api from '@/utils/api';
import { type ProjectRow } from '@/hooks/useProjects';
import { type PaginatedEnvelope } from '@/hooks/usePaginatedList';
import { readRefusal } from '@/utils/projectRefusal';

export const PROJECT_SUMMARY_URL = '/api/accounting/projects/summary/';
export const projectReportUrl = (projectId: string) =>
  `/api/accounting/projects/${encodeURIComponent(projectId)}/report/`;

// ── Payloads ─────────────────────────────────────────────────────────────────
export interface ReportWindow {
  from: string | null;
  to: string;
}

export interface ReassignedRow {
  id: string;
  created_at: string;
  line_id: string;
  entry_id: string;
  entry_number: string | null;
  entry_date: string;
  project_before_id: string | null;
  project_after_id: string | null;
  category_before: string | null;
  category_after: string | null;
  actor_lane: string;
  reason: string;
}

export interface HeldRow {
  account_code: string;
  account_name: string;
  account_type: string;
  net: string;
  flagged: boolean;
}

// project_queries.project_report + the view's 'project' block.
export interface ProjectReport {
  project: ProjectRow;
  window: ReportWindow;
  revenue: string;
  direct_cost: { rows: { category: string | null; label: string; amount: string }[]; total: string };
  gross_margin: string;
  held_as_at: string;
  held: { heading: string; rows: HeldRow[] };
  reassigned_after_close: { count: number; rows: ReassignedRow[] };
  disclosures: string[];
}

export type SummaryGroup = 'project' | 'type' | 'customer';

export interface MarginBlock {
  revenue: string;
  direct_cost: string;
  gross_margin: string;
}
export interface NetBlock {
  revenue: string;
  expense: string;
  net: string;
}

export interface SummaryProjectRow extends MarginBlock {
  project_id: string;
  number: number;
  reference: string;
  name: string;
  status: string;
  customer_name: string | null;
  project_type_name: string | null;
}

export interface SummaryGroupRow extends MarginBlock {
  project_type_id?: string | null;
  customer_id?: string | null;
  name: string;
  project_count: number;
}

export type SummaryRow = SummaryProjectRow | SummaryGroupRow;

// project_queries.summary, with `rows` paged by the view.
export interface ProjectSummary {
  projects_on: boolean;
  window: ReportWindow;
  group: SummaryGroup;
  status: string | null;
  rows: PaginatedEnvelope<SummaryRow>;
  projects_total: MarginBlock;
  unassigned: { revenue: string; direct_cost: string; net: string };
  not_a_job_cost: NetBlock & {
    parts: { marked_not_a_job_cost: NetBlock; uncategorized_expense: NetBlock; before_tracking_date: NetBlock };
  };
  totals: NetBlock;
  reassigned_after_close_count: number;
  disclosures: string[];
}

// ── The reader ───────────────────────────────────────────────────────────────
export interface ReadState<T> {
  data: T | null;
  isLoading: boolean;
  // The banner text of a refusal (the server's detail), or null.
  error: string | null;
  code: string | null;
  // The uniform 404: the project is not this business's, or does not exist.
  notFound: boolean;
  refetch: () => void;
}

const LOAD_FAILED = 'Could not load the report.';
// J1c-3a F-R5 (AM-446, 3): the summary says its own name when its read fails.
export const SUMMARY_LOAD_FAILED = 'Could not load the summary.';

type Params = Record<string, string | number | undefined>;

// Values that are empty are not sent: the server refuses an empty date.
const cleanParams = (params: Params): Record<string, string | number> => {
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== '') out[key] = value;
  }
  return out;
};

const useReportRead = <T,>(
  url: string | null,
  params: Params,
  enabled: boolean,
  loadFailed: string = LOAD_FAILED,
): ReadState<T> => {
  const [data, setData] = useState<T | null>(null);
  const [isLoading, setIsLoading] = useState(enabled && url !== null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [revision, setRevision] = useState(0);
  const refetch = useCallback(() => setRevision((r) => r + 1), []);
  const query = JSON.stringify(cleanParams(params));

  useEffect(() => {
    if (!enabled || url === null) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setData(null);
    setIsLoading(true);
    setError(null);
    setCode(null);
    setNotFound(false);

    api
      .get(url, { params: JSON.parse(query) })
      .then((res) => {
        if (cancelled || res == null) return;
        if (res.status === 200) {
          setData(res.data as T);
          return;
        }
        const refusal = readRefusal(res, loadFailed);
        setCode(refusal.code);
        if (res.status === 404 && refusal.code === null) {
          setNotFound(true);
          return;
        }
        setError(refusal.banner ?? loadFailed);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.response?.data?.detail ?? loadFailed);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [url, query, enabled, revision, loadFailed]);

  return { data, isLoading, error, code, notFound, refetch };
};

export const useProjectReport = (
  projectId: string | null,
  window: { from?: string; to?: string },
  enabled = true,
): ReadState<ProjectReport> =>
  useReportRead<ProjectReport>(
    projectId ? projectReportUrl(projectId) : null,
    { from: window.from, to: window.to },
    enabled,
  );

export const useProjectSummary = (
  query: { group: SummaryGroup; from?: string; to?: string; page: number; pageSize: number },
  enabled = true,
): ReadState<ProjectSummary> =>
  useReportRead<ProjectSummary>(
    PROJECT_SUMMARY_URL,
    {
      group: query.group,
      from: query.from,
      to: query.to,
      page: query.page,
      page_size: query.pageSize,
    },
    enabled,
    SUMMARY_LOAD_FAILED,
  );

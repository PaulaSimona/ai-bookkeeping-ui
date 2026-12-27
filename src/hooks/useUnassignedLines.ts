// useUnassignedLines (J1c-2, R-J1C-1, R-J1C-7) — the Unassigned queue
// (GET projects/unassigned/), the bulk assign write (POST projects/assign/)
// and "apply a category to existing lines from a date"
// (POST accounts/<id>/job-cost-category/apply/). Client lane only; nothing
// here is shared with the staff surfaces.
//
// The queue read keeps the refusal's machine code (a 409 projects_off must be
// told apart from any other refusal), so it is its own small reader over the
// paginated envelope rather than usePaginatedList. The writes return the api
// promise; the interceptor resolves non-401 errors, so callers status-check.
import { useCallback, useEffect, useState } from 'react';
import api from '@/utils/api';
import { type PaginatedEnvelope } from '@/hooks/usePaginatedList';
import { readRefusal } from '@/utils/projectRefusal';

export const UNASSIGNED_URL = '/api/accounting/projects/unassigned/';
export const ASSIGN_URL = '/api/accounting/projects/assign/';

// project_assignment_service.MAX_LINES and project_views.APPLY_MAX_LINES.
export const MAX_ASSIGN_LINES = 200;
export const APPLY_MAX_LINES = 2000;

const DEFAULT_PAGE_SIZE = 50;
const LOAD_FAILED = 'Could not load the lines.';

// Typed per project_queries.queue_row. Money is the server's string.
export interface UnassignedLine {
  line_id: string;
  entry_id: string;
  entry_number: string | null;
  entry_date: string;
  entry_description: string;
  entry_source: string;
  counterparty_name: string | null;
  source_document_id: number | null;
  account_code: string;
  account_name: string;
  account_type: string;
  debit: string;
  credit: string;
  job_cost_category: string | null;
}

// The answer of both writes.
export interface AssignResult {
  changed: number;
  unchanged: number;
  period_closed_changed: number;
}

// ProjectAssignSerializer: a key present with null clears; an absent key is
// left alone.
export interface AssignBody {
  line_ids: string[];
  project_id?: string | null;
  job_cost_category?: string | null;
  reason?: string;
}

export interface ApplyBody {
  from_date: string;
  reason?: string;
}

export const assignLines = (body: AssignBody) => api.post(ASSIGN_URL, body);

export const applyCategoryFromDate = (accountId: string, body: ApplyBody) =>
  api.post(`/api/accounting/accounts/${accountId}/job-cost-category/apply/`, body);

export const useUnassignedLines = (enabled = true) => {
  const [items, setItems] = useState<UnassignedLine[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [isLoading, setIsLoading] = useState(enabled);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  const refetch = useCallback(() => setRevision((r) => r + 1), []);

  useEffect(() => {
    if (!enabled) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    setCode(null);

    // J1c-3a F2 (AM-431 ruling 2): a page past the end (DRF's 404 "Invalid
    // page.", after a write emptied the last page) is never shown. The count
    // is read from page 1, and the list goes to the last page that exists —
    // strictly before this one, so it cannot loop.
    // F-R8 (AM-446, 3): when that count read fails too, the list goes to page
    // 1 anyway, never back to "Invalid page.".
    const toFirstPage = () => {
      if (cancelled) return false;
      setPage(1);
      return true;
    };
    const toLastPage = () =>
      api
        .get(UNASSIGNED_URL, { params: { page: 1, page_size: pageSize } })
        .then((first) => {
          // R-17 (AM-482 B 3): null = cancelled; undefined = the connection
          // dropped, which goes to page 1 like any other failed count read.
          if (cancelled || first === null) return false;
          if (first?.status !== 200) return toFirstPage();
          const total = typeof first.data?.count === 'number' ? first.data.count : 0;
          const last = Math.max(1, Math.ceil(total / pageSize));
          setPage(Math.max(1, Math.min(last, page - 1)));
          return true;
        })
        .catch(toFirstPage);

    api
      .get(UNASSIGNED_URL, { params: { page, page_size: pageSize } })
      .then(async (res) => {
        if (cancelled || res === null) return;
        if (res?.status === 404 && page > 1 && readRefusal(res, LOAD_FAILED).code === null) {
          if (await toLastPage()) return;
          if (cancelled) return;
        }
        if (res?.status === 200) {
          const data = res.data as PaginatedEnvelope<UnassignedLine> | null;
          setItems(Array.isArray(data?.results) ? data.results : []);
          setCount(typeof data?.count === 'number' ? data.count : 0);
          return;
        }
        const refusal = readRefusal(res, LOAD_FAILED);
        setItems([]);
        setCount(0);
        setError(refusal.banner ?? LOAD_FAILED);
        setCode(refusal.code);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err?.response?.data?.detail ?? LOAD_FAILED);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [enabled, page, pageSize, revision]);

  return { items, count, page, setPage, pageSize, setPageSize, isLoading, error, code, refetch };
};

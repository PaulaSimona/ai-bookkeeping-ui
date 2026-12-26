// useProjectPicker (J1c-2, R-J1C-1, R-J1C-7, D-J1B-4) — the projects a line or
// a document may be given: active, on hold or completed, never archived. One
// page of the server's largest size; `truncated` says when there are more.
// Client lane only. The server still decides every assignment.
//
// J1c-3a F4 (AM-431 ruling 2): one list per business. It is read again when
// the active business changes, and a list read for another business is never
// returned — not even for the one render before the new answer arrives.
import { useEffect, useState } from 'react';
import api from '@/utils/api';
import { useOptionalOrgContext } from '@/context/OrgContext';
import { type ProjectRow, type ProjectStatus } from '@/hooks/useProjects';

const PROJECTS_URL = '/api/accounting/projects/';
// AccountingPagination.max_page_size.
const PICK_LIST_PAGE_SIZE = 200;
const LOAD_FAILED = 'Could not load the projects.';

export interface PickerProject {
  id: string;
  number: number;
  name: string;
  status: ProjectStatus;
}

interface PickerState {
  projects: PickerProject[];
  truncated: boolean;
  isLoading: boolean;
  error: string | null;
}

const STATUS_NOTE: Partial<Record<ProjectStatus, string>> = {
  on_hold: 'on hold',
  completed: 'completed',
};

// "1 · Kitchen", or "2 · Deck (completed)" for a project that is not active.
export const projectOptionLabel = (p: PickerProject): string => {
  const note = STATUS_NOTE[p.status];
  return `${p.number} · ${p.name}${note ? ` (${note})` : ''}`;
};

const IDLE: PickerState = { projects: [], truncated: false, isLoading: false, error: null };
const LOADING: PickerState = { ...IDLE, isLoading: true };

export const useProjectPicker = (enabled: boolean): PickerState => {
  const orgId = useOptionalOrgContext()?.activeOrgId ?? null;
  // The list and the business it was read for.
  const [held, setHeld] = useState<{ orgId: string | null; state: PickerState }>({
    orgId,
    state: enabled ? LOADING : IDLE,
  });
  const setState = (state: PickerState) => setHeld({ orgId, state });

  useEffect(() => {
    if (!enabled) {
      setState(IDLE);
      return;
    }
    let cancelled = false;
    setState(LOADING);

    api
      .get(PROJECTS_URL, { params: { page_size: PICK_LIST_PAGE_SIZE } })
      .then((res) => {
        if (cancelled || res == null) return;
        if (res.status !== 200) {
          setState({ ...IDLE, error: res.data?.detail ?? LOAD_FAILED });
          return;
        }
        const rows: ProjectRow[] = Array.isArray(res.data?.results) ? res.data.results : [];
        setState({
          projects: rows
            .filter((row) => row.status !== 'archived')
            .map(({ id, number, name, status }) => ({ id, number, name, status })),
          truncated: typeof res.data?.count === 'number' && res.data.count > rows.length,
          isLoading: false,
          error: null,
        });
      })
      .catch((err) => {
        if (!cancelled) setState({ ...IDLE, error: err?.response?.data?.detail ?? LOAD_FAILED });
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, orgId]);

  if (!enabled) return IDLE;
  // Another business's list is never handed out.
  return held.orgId === orgId ? held.state : LOADING;
};

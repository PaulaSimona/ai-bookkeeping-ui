// AssignControls (J1c-2, R-J1C-7) — the one picker that gives lines a project
// and a job cost category: the action bar of "Lines with no project" (many
// lines) and the change control of one ledger line. Client lane only.
//
// Choices: a project (active, on hold or completed — never archived), an
// optional job cost category, or "Not a job cost" (no project and the
// not_job_cost mark; the two never go together, R-J1B-6). The server decides
// (R-J1C-2): a refusal's `detail` is shown once, in the banner. A closed-period
// line needs a reason only when the server answers reason_required — the
// browser never guesses which lines are closed — and the same request is then
// sent again with the reason. One request at a time: a second click while one
// is out sends nothing.
import { useEffect, useId, useRef, useState, type FC } from 'react';
import { JOB_COST_CATEGORIES } from '@/hooks/useAccountCategories';
import { projectOptionLabel, useProjectPicker } from '@/hooks/useProjectPicker';
import { useProjectSettings } from '@/hooks/useProjectSettings';
import { assignLines, type AssignBody, type AssignResult } from '@/hooks/useUnassignedLines';
import { readRefusal } from '@/utils/projectRefusal';
import { NO_CATEGORY_NOTE } from './lineRules';
import {
  attempt,
  inputCls,
  labelCls,
  noticeOf,
  NoticeBanner,
  primaryButtonCls,
  type Notice,
} from './shared';

export const NOT_JOB_COST = 'not_job_cost';
const NOT_JOB_COST_LABEL = 'Not a job cost';
// The project list's value for "Not a job cost" — never a project id.
const NOT_JOB_COST_CHOICE = '__not_job_cost__';

// The category of one line, as words (the six, "Not a job cost", or a dash).
export const lineCategoryLabel = (value: string | null | undefined): string => {
  if (!value) return '—';
  if (value === NOT_JOB_COST) return NOT_JOB_COST_LABEL;
  return JOB_COST_CATEGORIES.find((c) => c.value === value)?.label ?? value;
};

const lineCount = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`;

// "3 lines changed. 1 line was already set this way."
export const assignResultText = (result: AssignResult): string => {
  const changed = `${lineCount(result.changed)} changed.`;
  if (!result.unchanged) return changed;
  const verb = result.unchanged === 1 ? 'was' : 'were';
  return `${changed} ${lineCount(result.unchanged)} ${verb} already set this way.`;
};

export interface LineAnnotations {
  project_id: string | null;
  project_name: string | null;
  job_cost_category: string | null;
}

interface Props {
  // The lines this control changes.
  lineIds: string[];
  // 'bulk': the Unassigned action bar; 'line': one ledger line, pre-filled
  // with what it carries, sending only what changed.
  mode: 'bulk' | 'line';
  current?: LineAnnotations;
  // A name for the group (screen readers).
  label: string;
  // J1c-3a F8: false when a line in hand cannot carry a cost category (an
  // income line): the six are not offered and none is sent. "Not a job cost"
  // stays. Default true.
  categories?: boolean;
  onDone: (result: AssignResult) => void;
  // After the uniform 404: some line is gone; the caller reads again.
  onGone: () => void;
}

// J1c-3a F7 (AM-431 ruling 4): the uniform 404, in the ruled words. The same
// 404 comes for a line that is gone and for a project that is not this
// business's, so the words do not say which.
const GONE_TEXT = 'Something you chose has changed. The list is up to date now. Please choose again.';

const startProject = (current?: LineAnnotations): string => {
  if (!current) return '';
  if (current.job_cost_category === NOT_JOB_COST) return NOT_JOB_COST_CHOICE;
  return current.project_id ?? '';
};

const startCategory = (current?: LineAnnotations): string =>
  current && current.job_cost_category !== NOT_JOB_COST ? (current.job_cost_category ?? '') : '';

export const AssignControls: FC<Props> = ({
  lineIds,
  mode,
  current,
  label,
  categories = true,
  onDone,
  onGone,
}) => {
  const { projects, truncated, error: pickerError } = useProjectPicker(true);
  const { refetch: refetchSettings } = useProjectSettings();
  const [project, setProject] = useState(() => startProject(current));
  const [category, setCategory] = useState(() => startCategory(current));
  const [reason, setReason] = useState('');
  const [needReason, setNeedReason] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  // The guard of a double click: state is not yet updated between two clicks
  // of the same tick, a ref is.
  const sending = useRef(false);
  const uid = useId();
  // J1c-3a F11: the Reason field takes the focus when it appears.
  const reasonRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (needReason) reasonRef.current?.focus();
  }, [needReason]);

  const notJobCost = project === NOT_JOB_COST_CHOICE;

  // What the lines should carry afterwards.
  const targetProject = notJobCost ? null : project || null;
  const targetCategory = notJobCost ? NOT_JOB_COST : (categories && category) || null;

  const body = (): AssignBody | null => {
    const out: AssignBody = { line_ids: lineIds };
    if (mode === 'bulk') {
      if (notJobCost) {
        out.project_id = null;
        out.job_cost_category = NOT_JOB_COST;
      } else if (project) {
        out.project_id = project;
        if (categories && category) out.job_cost_category = category;
      } else {
        return null;
      }
    } else {
      const was = current ?? { project_id: null, project_name: null, job_cost_category: null };
      if (targetProject !== was.project_id) out.project_id = targetProject;
      if (targetCategory !== was.job_cost_category) out.job_cost_category = targetCategory;
      if (!('project_id' in out) && !('job_cost_category' in out)) return null;
    }
    if (needReason) out.reason = reason.trim();
    return out;
  };

  const ready = lineIds.length > 0 && body() !== null && (!needReason || reason.trim() !== '');

  const send = async () => {
    const payload = body();
    if (sending.current || !ready || payload === null) return;
    sending.current = true;
    setBusy(true);
    setNotice(null);
    const res = await attempt(() => assignLines(payload));
    sending.current = false;
    setBusy(false);
    if (res?.status === 200) {
      setNeedReason(false);
      setReason('');
      onDone(res.data as AssignResult);
      return;
    }
    const refusal = readRefusal(res, 'Could not change the lines.');
    if (res?.status === 404 && refusal.code === null) {
      setNotice({ kind: 'error', text: GONE_TEXT });
      onGone();
      return;
    }
    if (refusal.code === 'reason_required') setNeedReason(true);
    if (refusal.code === 'projects_off') refetchSettings();
    setNotice(noticeOf(refusal));
  };

  // A project the line carries that the list does not offer (archived since):
  // shown so the select tells the truth, but never offered to anything else.
  const carried =
    mode === 'line' && current?.project_id && !projects.some((p) => p.id === current.project_id)
      ? { id: current.project_id, name: current.project_name ?? current.project_id }
      : null;

  return (
    <div role="group" aria-label={label} className="space-y-2">
      <NoticeBanner notice={notice} />
      {pickerError && <p className="text-xs text-red-600">{pickerError}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0">
          <label htmlFor={`${uid}-project`} className={labelCls}>
            Project
          </label>
          <select
            id={`${uid}-project`}
            className={`mt-1 w-full max-w-xs ${inputCls}`}
            value={project}
            disabled={busy}
            onChange={(e) => setProject(e.target.value)}
          >
            <option value="">{mode === 'bulk' ? 'Choose a project…' : 'No project'}</option>
            {/* J1c-3a F14: the projects in their own group; "Not a job cost"
                is not a project and stands apart, after it. */}
            {(carried || projects.length > 0) && (
              <optgroup label="Projects">
                {carried && <option value={carried.id}>{carried.name}</option>}
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {projectOptionLabel(p)}
                  </option>
                ))}
              </optgroup>
            )}
            <option value={NOT_JOB_COST_CHOICE}>{NOT_JOB_COST_LABEL}</option>
          </select>
        </div>
        {categories ? (
        <div className="min-w-0">
          <label htmlFor={`${uid}-category`} className={labelCls}>
            Job cost category
          </label>
          <select
            id={`${uid}-category`}
            className={`mt-1 w-full max-w-xs ${inputCls}`}
            value={notJobCost ? '' : category}
            disabled={busy || notJobCost}
            onChange={(e) => setCategory(e.target.value)}
          >
            <option value="">{mode === 'bulk' ? 'Leave as it is' : 'None'}</option>
            {JOB_COST_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
        ) : (
          <p className="min-w-0 pb-2 text-xs text-gray-500">{NO_CATEGORY_NOTE}</p>
        )}
        {needReason && (
          <div className="min-w-0 flex-1">
            <label htmlFor={`${uid}-reason`} className={labelCls}>
              Reason
            </label>
            <input
              ref={reasonRef}
              id={`${uid}-reason`}
              type="text"
              maxLength={500}
              className={`mt-1 w-full ${inputCls}`}
              value={reason}
              disabled={busy}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        )}
        <button
          type="button"
          className={primaryButtonCls}
          disabled={busy || !ready}
          onClick={() => void send()}
        >
          {mode === 'bulk' ? 'Assign' : 'Save'}
        </button>
      </div>
      {truncated && (
        <p className="text-xs text-gray-500">Only the first 200 projects are listed.</p>
      )}
    </div>
  );
};

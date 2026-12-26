// A document's project on the documents page (J1c-2, D-J1C-4; AM-427).
//
// The row's `project` ({id, name} or null) is read from documents/status/.
// Three cases (AM-427 rule 3):
//   - the row has NO `project` key (a server that does not send it yet):
//     nothing — no text, no control, no request;
//   - an explicit null: "No project";
//   - a project: its name.
// The owner alone may change it (the upload role, document_views.py:197-203);
// the accountant and a reviewer read. After an accepted change the answer's
// project_id and project_name are shown (AM-427 rule 4). The words say that
// lines already posted keep their own project. While Projects is off nothing
// shows (R-J1C-4); a 409 projects_off shows the turned-off message with the
// link. One request at a time.
import { useId, useRef, useState, type FC } from 'react';
import { type DocumentRow } from '@/hooks/useDocumentList';
import { setDocumentProject, type DocumentProjectAnswer } from '@/hooks/useDocumentProject';
import { projectOptionLabel, useProjectPicker } from '@/hooks/useProjectPicker';
import { useProjectSettings } from '@/hooks/useProjectSettings';
import { readRefusal } from '@/utils/projectRefusal';
import {
  attempt,
  inputCls,
  noticeOf,
  NoticeBanner,
  primaryButtonCls,
  secondaryButtonCls,
  type Notice,
} from '@/views/accounting/projects/shared';

type Shown = { id: string; name: string } | null;

const NO_PROJECT = 'No project';
const POSTED_NOTE = 'Lines already posted keep their own project.';

// The picker, loaded only when the owner opens it.
const ProjectEditor: FC<{
  documentId: number;
  current: Shown;
  onSaved: (shown: Shown) => void;
  onClose: () => void;
}> = ({ documentId, current, onSaved, onClose }) => {
  const { projects, error: pickerError } = useProjectPicker(true);
  const { refetch: refetchSettings } = useProjectSettings();
  const [value, setValue] = useState(current?.id ?? '');
  const [notice, setNotice] = useState<Notice>(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const selectId = useId();

  const save = async () => {
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setNotice(null);
    const res = await attempt(() => setDocumentProject(documentId, value || null));
    sending.current = false;
    setBusy(false);
    if (res?.status === 200) {
      const answer = res.data as DocumentProjectAnswer;
      onSaved(answer.project_id ? { id: answer.project_id, name: answer.project_name ?? '' } : null);
      return;
    }
    const refusal = readRefusal(res, 'Could not change the project.');
    if (refusal.code === 'projects_off') refetchSettings();
    setNotice(noticeOf(refusal));
  };

  // The current project, when the list does not offer it (archived since).
  const carried = current && !projects.some((p) => p.id === current.id) ? current : null;

  return (
    <div className="mt-2 space-y-2">
      <NoticeBanner notice={notice} />
      {pickerError && <p className="text-xs text-red-600">{pickerError}</p>}
      <label htmlFor={selectId} className="sr-only">
        Project of this document
      </label>
      <select
        id={selectId}
        className={`w-full ${inputCls}`}
        value={value}
        disabled={busy}
        onChange={(e) => setValue(e.target.value)}
      >
        <option value="">{NO_PROJECT}</option>
        {carried && <option value={carried.id}>{carried.name}</option>}
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {projectOptionLabel(p)}
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <button
          type="button"
          className={primaryButtonCls}
          disabled={busy || value === (current?.id ?? '')}
          onClick={() => void save()}
        >
          Save project
        </button>
        <button type="button" className={secondaryButtonCls} disabled={busy} onClick={onClose}>
          Cancel
        </button>
      </div>
    </div>
  );
};

export const DocumentProject: FC<{ row: DocumentRow; role: string | null }> = ({ row, role }) => {
  const { projectsOn } = useProjectSettings();
  // The answer of the last accepted change, for this document only, and the
  // project the row had when it was saved. J1c-3a F16 (AM-431 ruling 2): once
  // the list's refresh brings another value, the row wins.
  const [saved, setSaved] = useState<{ documentId: number; base: string | null; shown: Shown } | null>(null);
  const [editing, setEditing] = useState(false);

  if (!projectsOn) return null;
  // AM-427 rule 3: no key → nothing at all. Only an explicit null is "No project".
  if (!Object.prototype.hasOwnProperty.call(row, 'project')) return null;

  const rowProject = row.project?.id ?? null;
  const shown: Shown =
    saved && saved.documentId === row.document_id && saved.base === rowProject
      ? saved.shown
      : (row.project ?? null);
  const isOwner = role === 'owner';

  return (
    <div>
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-gray-500">Project</dt>
      <dd className="break-words text-sm text-gray-900">
        <span>{shown ? shown.name : NO_PROJECT}</span>
        {isOwner && !editing && (
          <button
            type="button"
            className="ml-2 text-[13px] font-medium text-[var(--color-primary)] underline underline-offset-2"
            onClick={() => setEditing(true)}
          >
            Change project
          </button>
        )}
        {isOwner && <p className="mt-1 text-xs text-gray-500">{POSTED_NOTE}</p>}
        {isOwner && editing && (
          <ProjectEditor
            documentId={row.document_id}
            current={shown}
            onSaved={(next) => {
              setSaved({ documentId: row.document_id, base: rowProject, shown: next });
              setEditing(false);
            }}
            onClose={() => setEditing(false)}
          />
        )}
      </dd>
    </div>
  );
};

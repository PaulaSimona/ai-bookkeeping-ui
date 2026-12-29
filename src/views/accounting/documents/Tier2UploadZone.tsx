// Tier 2 upload zone (§14 14A-3, D-14A3-2/3/7). Its OWN Tier 2 component —
// visual + interaction patterns are reused from the live Tier 1 upload zone
// (src/views/documents/index.tsx) but NOTHING is imported from Tier 1: only
// the shared api client and design tokens. Tier 2's upload is a two-step
// chain per file — POST the document (Tier 1 endpoint, shared), then trigger
// the Tier 2 accounting extraction so the agent picks the document up.
//
// Release E2 (O-S89-E6): before the POST, the file's SHA-256 is computed in
// the browser and the server is asked whether the same bytes are already in
// the org's books. An exact copy is stopped — 'Already uploaded as <name> on
// <date>', with a way to open that document — and never posted. When the
// check has no answer (no WebCrypto, a limit, a lost connection) the upload
// proceeds as before: the server's own hard-duplicate check still applies.
//
// Files are processed STRICTLY SEQUENTIALLY: each upload decrements the plan
// quota and each extract is charged against the per-org daily extraction
// throttle, so a burst would both over-spend and trip the throttle. One file
// at a time, awaited end-to-end.
//
// S98 G15 B6b (trace 6.3; texts W30–W33): from the shared subscription status,
// a paused business with access, or an unpaid or incomplete one, sees a card
// instead of the drop zone: OD-1's sentence or the payment sentence, with the
// portal button for the owner only. While the status loads, or when it cannot
// be read, the drop zone shows exactly as before (the server decides every
// upload). The race: a 400 not_enough_documents, or a 403 from extract/ after
// a 201, reads the status again; if the plan has now stopped, the card swaps
// in. Only the 403 path's file was stored, so only its line says it was kept
// (W33); the refused 400 keeps today's words (AM-266 (1)).
// Nothing about counts (G18): no number, no meter.
// S98 G14 (AM-289, AM-290): an extract/ 429 now says what is true. A 429
// whose body's `code` is exactly 'trial_allowance_reached' gets W51; every
// other 429 (the daily throttle, the reading ceiling, no body) gets W50. The
// first 429's kind holds for the rest of the component's life.
// J1c-2 (D-J1C-4, R-J1C-4): while Projects is on, the owner may choose a
// project for the next files; default "No project". The zone always says in
// words which project the next files go to. The choice belongs to one
// business: it is forgotten when the business changes and never sent for
// another one. It applies to every file of that drop, as the extract
// trigger's optional project_id; with no project the body stays {} exactly
// as before. A refusal of the project (Projects turned off, the project
// archived or gone) is said on the file's line, and the file is read with no
// project rather than left unread.
import { type FC, type DragEvent, type ChangeEvent, useEffect, useRef, useState } from 'react';
import api from '@/utils/api';
import { useOptionalOrgContext } from '@/context/OrgContext';
import { projectOptionLabel, useProjectPicker } from '@/hooks/useProjectPicker';
import { useProjectSettings } from '@/hooks/useProjectSettings';
import { inputCls, labelCls, NoticeBanner } from '@/views/accounting/projects/shared';
import { fileSha256 } from '@/utils/fileSha256';
import { precheckDocument } from '@/hooks/useDocumentList';
import { useTier2Billing } from '@/hooks/useTier2Billing';
import {
  isStoppedWithCard,
  SUB_TEXT,
  useSubscriptionStatus,
} from '@/hooks/useSubscriptionStatus';

// Same accept list as the Tier 1 live input.
const ACCEPT = 'image/jpeg,image/png,image/webp,application/pdf,image/heic,image/heif,.heic,.heif';
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB client cap — oversize files are never sent.

const toBase64 = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve((reader.result as string).split(',')[1]);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });

// Calm, owner-facing strings — no internals, no error-body text ever rendered.
const MSG = {
  uploading: 'Uploading…',
  uploaded: 'Uploaded',
  // S98 G14 (AM-290): the two lines for an extract/ 429, verbatim.
  w50: 'Uploaded — waiting to be processed. No action needed.',
  w51: "Uploaded — your trial's document allowance is used. It will be processed when your paid plan starts.",
  delayed: 'Uploaded — processing delayed',
  oversize: 'File exceeds 10 MB',
  errDocs: 'Document limit reached for your plan',
  errStorage: 'Storage limit reached for your plan',
  errUnsupported: "This file type isn't supported",
  errUpload: 'Upload failed — please try again',
} as const;

// J1c-2: what a file's line says about its project.
const NO_PROJECT = 'No project';
// J1c-3a F10: "No project was set." as its own sentence after the file's line,
// with the full stop the line may lack ("processing delayed").
const withProjectNotSet = (message: string): string =>
  `${message}${message.endsWith('.') ? '' : '.'} No project was set.`;

// The extract answers that refuse the project itself, not the reading: the
// file is then read again with no project.
const projectRefusalOf = (res: any): string | null => {
  const code = res?.data?.error_code;
  if (res?.status === 409 && code === 'projects_off') return res?.data?.detail ?? 'Projects is turned off.';
  if (res?.status === 400 && code === 'project_archived') return res?.data?.detail ?? 'This project is archived.';
  if (res?.status === 404) return 'The project was not found.';
  return null;
};

// S98 G14: the kind of an extract/ 429, which picks its line (W50 or W51).
type Held = 'w50' | 'w51';

// CON-14c (AM-500 D): extract/ answers 409 duplicate_document for a file whose
// bytes are already in the books (accounting/extraction_service.py
// DUPLICATE_CODE). The line names the file as the server names it, when its
// answer gives a name; the server's own sentence is never shown.
const DUPLICATE_CODE = 'duplicate_document';
export const alreadyUploaded = (name: string | null): string =>
  name ? `Already uploaded as ${name}.` : 'Already uploaded.';
const duplicateOf = (res: any): { name: string | null } | null => {
  if (res?.status !== 409 || res?.data?.code !== DUPLICATE_CODE) return null;
  const name = typeof res?.data?.name === 'string' ? res.data.name.trim() : '';
  return { name: name || null };
};

// J1c-3a F-R3 (AM-446, 3): what a drop stopped by a switch of business left
// behind, in one line under the new business. Counts only, never a file name.
export const notSentText = (unread: number, unsent: number): string => {
  const parts: string[] = [];
  if (unread > 0) parts.push(unread === 1 ? '1 uploaded file was not read' : `${unread} uploaded files were not read`);
  if (unsent > 0) parts.push(unsent === 1 ? '1 file was not sent' : `${unsent} files were not sent`);
  return `${parts.join(' and ')} because you switched business.`;
};
// The backend's code for the trial allowance's 429 (accounting/quotas.py).
const TRIAL_ALLOWANCE_CODE = 'trial_allowance_reached';
// Only the body's `code`, exact match. The body's text is never read or shown.
const heldKind = (res: any): Held => (res?.data?.code === TRIAL_ALLOWANCE_CODE ? 'w51' : 'w50');

type Tone = 'pending' | 'ok' | 'warn' | 'error' | 'duplicate';
type CardState = 'uploading' | 'done';

interface FileCard {
  id: number;
  name: string;
  state: CardState;
  message: string;
  tone: Tone;
  // The document a stopped copy was already uploaded as (O-S89-E6).
  duplicateOf?: { id: number; name: string };
}

interface Props {
  // Called after each successful upload+extract chain (a document reached the
  // server). Commit 3 wires it to the status-list refetch; unused-safe now.
  onUploaded?: () => void;
  // O-S89-E6: open the document a stopped copy was already uploaded as.
  onOpenDocument?: (documentId: number) => void;
}

// The upload date as the message reads it: the server's ISO instant, day only.
const dayOf = (iso: string): string => (iso || '').slice(0, 10);

export const Tier2UploadZone: FC<Props> = ({ onUploaded, onOpenDocument }) => {
  // J1c-2: the project picker — the owner's, only while Projects is on.
  const orgContext = useOptionalOrgContext();
  const activeOrgId = orgContext?.activeOrgId ?? null;
  const { projectsOn, refetch: refetchSettings } = useProjectSettings();
  const canPick = projectsOn && orgContext?.activeRole === 'owner';
  const { projects } = useProjectPicker(canPick);
  const [choice, setChoice] = useState<{ orgId: string | null; projectId: string }>({
    orgId: activeOrgId,
    projectId: '',
  });
  const [projectsOff, setProjectsOff] = useState(false);
  // The business the zone works for right now, read by a drop in progress.
  const orgRef = useRef(activeOrgId);
  orgRef.current = activeOrgId;
  useEffect(() => {
    // A change of business forgets the choice. J1c-3a F4: and the lines of the
    // files dropped for the business before — nothing of it stays shown.
    setChoice({ orgId: activeOrgId, projectId: '' });
    setProjectsOff(false);
    setCards([]);
    setSwitchNote((note) => (note && note.orgId === activeOrgId ? note : null));
  }, [activeOrgId]);
  // F-R3: the one line about a drop stopped by a switch, for the business that
  // was active when it stopped; shown only while that business is active.
  const [switchNote, setSwitchNote] = useState<{ orgId: string | null; text: string } | null>(null);
  // Derived while rendering, so another business's choice is never shown or
  // sent, not even for the one render before the effect above.
  const chosen =
    canPick && choice.orgId === activeOrgId
      ? projects.find((p) => p.id === choice.projectId) ?? null
      : null;

  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cards, setCards] = useState<FileCard[]>([]);
  const { phase, data, refetch } = useSubscriptionStatus();
  const { openPortal } = useTier2Billing();
  const [opening, setOpening] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);

  const cardId = useRef(0);
  // Once extract/ answers 429, suppress ALL further extract calls for the life
  // of this component. Later files still upload and get the same line as the
  // first 429 (G14: its kind, W50 or W51), rather than each hitting it again.
  const heldRef = useRef<Held | null>(null);

  const addCard = (name: string, state: CardState, message: string, tone: Tone): number => {
    const id = cardId.current++;
    setCards((prev) => [{ id, name, state, message, tone }, ...prev]);
    return id;
  };
  const updateCard = (id: number, message: string, tone: Tone, duplicateOf?: FileCard['duplicateOf']) => {
    setCards((prev) => prev.map((c) => (c.id === id ? { ...c, state: 'done', message, tone, duplicateOf } : c)));
  };

  // The api interceptor resolves non-401 HTTP errors (returns error.response)
  // and resolves cancellations to null; a terminal-401 rejects. The try/catch
  // is only a safety net turning a thrown terminal-401 into a null response so
  // the sequential loop never dies mid-batch — all OUTCOME branching is on the
  // resolved response's status, never on the exception.
  const post = async (url: string, body: unknown): Promise<any | null> => {
    try {
      return await api.post(url, body);
    } catch {
      return null;
    }
  };

  // Map an upload response to a card message; null message means 201 success.
  const uploadErrorMessage = (res: any): string | null => {
    if (res?.status === 201) return null;
    const code = res?.data?.error_code;
    if (code === 'not_enough_documents') return MSG.errDocs;
    if (code === 'not_enough_storage') return MSG.errStorage;
    if (res?.status === 400) return MSG.errUnsupported; // invalid_file / other 400 validation
    return MSG.errUpload; // 500 / null / anything else
  };

  // POST the Tier 2 extract trigger (empty body). One automatic retry on any
  // non-2xx that isn't a 429. 429 → session-wide suppression; its kind
  // (W50 or W51) is remembered and returned for every later file.
  // 'refused': the last answer was a 403 (the plan stopped, or not the owner).
  // J1c-2: with a project, the body is {project_id}. When the server refuses
  // the project itself, the one automatic retry goes without it, and the
  // refusal is kept for the file's line.
  const projectRefusal = useRef<string | null>(null);
  // F-R2 (AM-446, 3): `moved()` true before the retry → no retry under the
  // other business; the answer is 'moved'.
  const runExtract = async (
    documentId: number,
    projectId: string | null = null,
    moved: () => boolean = () => false,
  ): Promise<'ok' | Held | 'failed' | 'refused' | 'moved' | { duplicate: string | null }> => {
    projectRefusal.current = null;
    if (heldRef.current) return heldRef.current;
    const url = `/api/accounting/documents/${documentId}/extract/`;
    let body: Record<string, string> = projectId ? { project_id: projectId } : {};

    let res = await post(url, body);
    if (res?.status === 429) { heldRef.current = heldKind(res); return heldRef.current; }
    if (res?.status >= 200 && res?.status < 300) return 'ok';
    // AM-500 D: already in the books: said, and never asked again.
    const copy = duplicateOf(res);
    if (copy) return { duplicate: copy.name };
    if (projectId) {
      const refused = projectRefusalOf(res);
      if (refused) {
        projectRefusal.current = refused;
        if (res?.data?.error_code === 'projects_off') {
          setProjectsOff(true);
          refetchSettings();
        }
        body = {};
      }
    }

    // one automatic retry — never once the business has changed
    if (moved()) return 'moved';
    res = await post(url, body);
    if (res?.status === 429) { heldRef.current = heldKind(res); return heldRef.current; }
    if (res?.status >= 200 && res?.status < 300) return 'ok';
    if (res?.status === 403) return 'refused';
    const copyAgain = duplicateOf(res);
    if (copyAgain) return { duplicate: copyAgain.name };
    return 'failed';
  };

  // The race (trace 6.3): read the status again; true when the plan has now
  // stopped (the card then swaps in through the shared status).
  const stoppedNow = async (): Promise<boolean> => {
    const answer = await refetch({ keepOnFailure: true });
    return isStoppedWithCard(answer);
  };

  // J1c-3a F4 (AM-431 ruling 2): `moved()` is true once the business the drop
  // was made for is no longer the active one. It is checked before each file
  // and again right before the reading: from then on nothing more of that drop
  // is sent. Returns false when the drop must stop.
  // F-R3: 'unsent' = stopped before this file was uploaded; 'unread' =
  // uploaded, but its reading was not asked for or not finished.
  const processOne = async (
    file: File,
    project: { id: string; label: string } | null = null,
    moved: () => boolean = () => false,
  ): Promise<true | 'unsent' | 'unread'> => {
    if (moved()) return 'unsent';
    if (file.size > MAX_BYTES) {
      addCard(file.name, 'done', MSG.oversize, 'error'); // never sent
      return true;
    }

    const id = addCard(file.name, 'uploading', MSG.uploading, 'pending');

    // O-S89-E6: is this exact file already in the books? Asked with a hash,
    // never the bytes; skipped when there is no hash; never a blocker when
    // there is no answer.
    const sha = await fileSha256(file);
    if (sha) {
      const answer = await precheckDocument(sha);
      if (answer?.exists) {
        updateCard(
          id,
          `Already uploaded as ${answer.name} on ${dayOf(answer.uploaded_at)}`,
          'duplicate',
          { id: answer.document_id, name: answer.name },
        );
        return true; // never sent
      }
    }

    let b64: string;
    try {
      b64 = await toBase64(file);
    } catch {
      updateCard(id, MSG.errUpload, 'error');
      return true;
    }

    const res = await post('/api/documents/upload', { image: b64, type: file.type, name: file.name });
    const errMsg = uploadErrorMessage(res);
    // A refused upload stores nothing: re-read (the card may swap in), but its
    // line keeps today's words.
    if (errMsg === MSG.errDocs) await stoppedNow();
    if (errMsg) { updateCard(id, errMsg, 'error'); return true; }

    // 201 (incl. "uploaded with extraction failure") — the document row exists.
    const documentId = res?.data?.document_id;
    if (documentId == null) {
      updateCard(id, MSG.delayed, 'warn');
      onUploaded?.();
      return true;
    }

    // The business changed while this file was uploading: no reading is asked
    // for it under the new one, and the drop stops here.
    if (moved()) return 'unread';
    const verdict = await runExtract(documentId, project?.id ?? null, moved);
    if (verdict === 'moved') return 'unread';
    const refusedProject = projectRefusal.current;
    // J1c-2: a chosen project that did not reach the document is said.
    const unset = (message: string) => (project && verdict !== 'ok' ? withProjectNotSet(message) : message);
    if (verdict === 'ok' && project && refusedProject) {
      updateCard(id, `Uploaded with no project — ${refusedProject}`, 'warn');
    } else if (verdict === 'ok') updateCard(id, project ? `Uploaded — project ${project.label}` : MSG.uploaded, 'ok');
    else if (typeof verdict === 'object') updateCard(id, unset(alreadyUploaded(verdict.duplicate)), 'duplicate');
    else if (verdict === 'w50' || verdict === 'w51') updateCard(id, unset(MSG[verdict]), 'warn');
    else if (verdict === 'refused' && (await stoppedNow())) updateCard(id, unset(SUB_TEXT.w33), 'warn');
    else updateCard(id, unset(MSG.delayed), 'warn'); // upload is never rolled back on extract failure

    onUploaded?.();
    return true;
  };

  const processFiles = async (files: FileList) => {
    setBusy(true);
    // J1c-2: the project of this drop, for every file of it — and only while
    // the business it was chosen for is still the active one.
    const dropOrg = activeOrgId;
    const dropProject = chosen ? { id: chosen.id, label: projectOptionLabel(chosen) } : null;
    const moved = () => orgRef.current !== dropOrg;
    const list = Array.from(files);
    for (let i = 0; i < list.length; i += 1) {
      // Strictly one at a time; J1c-3a F4: the rest of the drop is not sent
      // once the business has changed.
      const outcome = await processOne(list[i], dropProject, moved);
      if (outcome === true) continue;
      const unread = outcome === 'unread' ? 1 : 0;
      const unsent = list.length - i - unread;
      setSwitchNote({ orgId: orgRef.current, text: notSentText(unread, unsent) });
      break;
    }
    setBusy(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDrag(false);
    if (busy) return;
    if (e.dataTransfer.files?.length) processFiles(e.dataTransfer.files);
  };

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (busy) { e.target.value = ''; return; }
    if (e.target.files?.length) processFiles(e.target.files);
    e.target.value = '';
  };

  const toneClass: Record<Tone, string> = {
    pending: 'text-gray-500',
    ok: 'text-emerald-600',
    warn: 'text-amber-600',
    error: 'text-red-600',
    duplicate: 'text-amber-700',
  };

  // The card instead of the drop zone: only from a ready answer.
  const stopped = phase === 'ready' && isStoppedWithCard(data) ? data : null;
  const stoppedOwner = stopped?.can_manage === true;
  const stoppedText = !stopped
    ? null
    : stopped.status === 'paused'
      ? (stoppedOwner ? SUB_TEXT.od1 : SUB_TEXT.w4)
      : (stoppedOwner ? SUB_TEXT.w5 : SUB_TEXT.w6);
  const stoppedButton =
    stopped && stoppedOwner && stopped.deletion_scheduled_for == null
      ? (stopped.status === 'paused' ? SUB_TEXT.addCardResume : SUB_TEXT.updateCard)
      : null;

  const pressPortal = async () => {
    setPortalError(null);
    setOpening(true);
    try {
      const out = await openPortal(stopped);
      if (out.kind === 'error') setPortalError(out.message);
    } finally {
      setOpening(false);
    }
  };

  return (
    <div>
      {canPick && !stopped && (
        <div className="mb-3 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="upload-project" className={labelCls}>
              Project for the next files
            </label>
            <select
              id="upload-project"
              className={`mt-1 max-w-xs ${inputCls}`}
              value={chosen?.id ?? ''}
              disabled={busy}
              onChange={(e) => setChoice({ orgId: activeOrgId, projectId: e.target.value })}
            >
              <option value="">{NO_PROJECT}</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {projectOptionLabel(p)}
                </option>
              ))}
            </select>
          </div>
          <p aria-live="polite" className="pb-2 text-sm text-gray-700">
            Next files go to: <span className="font-medium">{chosen ? projectOptionLabel(chosen) : NO_PROJECT}</span>
          </p>
        </div>
      )}
      {projectsOff && <NoticeBanner notice={{ kind: 'off' }} className="mb-3" />}
      {stopped ? (
        <div
          data-testid="upload-stopped-card"
          className="flex flex-col items-center justify-center rounded-2xl border border-amber-200 bg-amber-50 px-8 py-10 text-center text-sm text-amber-800"
        >
          <p>{stoppedText}</p>
          {portalError && <p className="mt-2 text-red-700">{portalError}</p>}
          {stoppedButton && (
            <button
              type="button"
              disabled={opening}
              onClick={pressPortal}
              className="mt-4 inline-flex h-10 items-center justify-center rounded-lg bg-[var(--color-primary)] px-4 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-primary-hover)] disabled:opacity-50"
            >
              {stoppedButton}
            </button>
          )}
        </div>
      ) : (
      <div
        onClick={() => !busy && inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={handleDrop}
        className={`relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-8 py-14 text-center transition-colors ${
          busy
            ? 'border-gray-200 bg-gray-50 cursor-wait'
            : drag
            ? 'border-[var(--color-primary)] bg-[var(--color-primary-light)] cursor-pointer'
            : 'border-gray-300 bg-white hover:border-[var(--color-primary)] hover:bg-gray-50 cursor-pointer'
        }`}
      >
        {busy ? (
          <div className="flex flex-col items-center gap-3">
            <div className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--color-primary)] border-t-transparent" />
            <p className="text-sm text-gray-500">Uploading and processing…</p>
          </div>
        ) : (
          <>
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--color-primary)]">
              <svg className="h-6 w-6 text-white" fill="none" viewBox="0 0 24 24" strokeWidth={1.8} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5" />
              </svg>
            </div>
            <p className="text-[15px] font-medium text-gray-800">
              Drag &amp; drop, or <span className="text-[var(--color-primary)]">browse files</span>
            </p>
            <p className="mt-1 text-xs text-gray-400">JPEG, PNG, WebP, HEIC or PDF · Max 10 MB · multiple files welcome</p>
          </>
        )}
      </div>
      )}

      {switchNote && switchNote.orgId === activeOrgId && (
        <p role="status" className="mt-4 rounded-lg border border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {switchNote.text}
        </p>
      )}

      {/* Per-file cards — nothing disappears silently (D-14A3-7). */}
      {cards.length > 0 && (
        <ul className="mt-4 space-y-2">
          {cards.map((card) => (
            <li
              key={card.id}
              className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-gray-100 bg-white px-4 py-3"
            >
              {/* J1c-3a: at phone width a long line goes under the name and
                  wraps, instead of running past the card. */}
              <span className="min-w-[8rem] flex-1 truncate text-sm font-medium text-gray-800">{card.name}</span>
              <span className={`flex min-w-0 items-center gap-2 text-xs font-medium ${toneClass[card.tone]}`}>
                {card.state === 'uploading' && (
                  <span className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                )}
                {card.message}
                {card.duplicateOf && onOpenDocument && (
                  <button
                    type="button"
                    onClick={() => onOpenDocument(card.duplicateOf!.id)}
                    aria-label={`Open ${card.duplicateOf.name}`}
                    className="font-semibold underline underline-offset-2 hover:text-gray-900"
                  >
                    Open
                  </button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT}
        multiple
        className="hidden"
        onChange={handleChange}
      />
    </div>
  );
};

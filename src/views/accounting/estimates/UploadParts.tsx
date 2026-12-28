// CON-3U commit 3 — the Excel file comes back: by a button or dropped, from
// the list (no estimate) or from an estimate (its id is sent). While the
// server reads it: the file's name and "Reading your file…". Then:
//   201 done     → the estimate's page on the new version (the answer handed
//                  over in memory: the page says "Saved as V2 …" and the rest);
//   202 waiting  → /accounting/estimates/uploads/<id> (the questions);
//   refused      → the server's words, large; file_problems as a table;
//                  older_template / layout_changed / not_our_template with
//                  "Download the template again" when the estimate is known;
//   already_uploaded / nothing_changed → a calm line (the server's words);
//   a lost answer → the estimate is read (from its page): a new version means
//                  it is saved; else "Upload the file again"; when the same
//                  file then comes back already_uploaded: "It is saved."
// The browser checks only the file's ending and the 2 MB, in the server's words.
import { useCallback, useEffect, useId, useRef, useState, type FC } from 'react';
import { useNavigate } from 'react-router-dom';
import { useOrgContext } from '@/context/OrgContext';
import { useOrgNow } from '@/hooks/useOrgNow';
import {
  MAX_UPLOAD_BYTES,
  downloadTemplate,
  handOver,
  lostAnswer,
  readEstimate,
  sendFile,
  type FileDifference,
  type PlacedWords,
  type RateToday,
  type Res,
  type UploadAnswer,
} from '@/hooks/useEstimates';
import { button2Cls, buttonCls, money as moneyOf } from '@/views/accounting/construction/parts';
import * as T from './texts';

// xlsx_guard.WORDS (backend 111c87f), the server's own sentences for the
// checks made here first: an older Excel file (.xls) and a workbook with
// macros (.xlsm) get the sentence the server gives them (F-6), any other
// ending the "not a workbook" one, and the 2 MB.
export const NOT_AN_EXCEL_FILE = 'This is not an Excel workbook (.xlsx).';
export const OLD_OR_PROTECTED_EXCEL =
  'This is an older Excel file (.xls) or a file with a password. Save it as an Excel workbook (.xlsx) without a password and upload it again.';
export const MACROS = 'The file contains macros. Save it as an Excel workbook (.xlsx) without macros and upload it again.';
export const FILE_TOO_LARGE = 'The file is larger than 2 MB. Our template is far smaller: remove pictures and upload it again.';
const notAWorkbook = (name: string): UploadView | null => {
  if (/\.xlsx$/iu.test(name)) return null;
  if (/\.xls$/iu.test(name)) return { kind: 'refused', code: 'old_or_protected_excel', words: OLD_OR_PROTECTED_EXCEL, problems: [], count: 0 };
  if (/\.xlsm$/iu.test(name)) return { kind: 'refused', code: 'macros', words: MACROS, problems: [], count: 0 };
  return { kind: 'refused', code: 'not_an_excel_file', words: NOT_AN_EXCEL_FILE, problems: [], count: 0 };
};
const TEMPLATE_AGAIN = new Set(['older_template', 'layout_changed', 'not_our_template']);
const CALM = new Set(['already_uploaded', 'nothing_changed']);

export const ESTIMATES_BASE = '/accounting/estimates';
export const uploadPath = (uploadId: string) => `${ESTIMATES_BASE}/uploads/${encodeURIComponent(uploadId)}`;
const estimatePathOf = (estimateId: string) => `${ESTIMATES_BASE}/${encodeURIComponent(estimateId)}`;

export type Problem = { sheet: string | null; cell: string | null; code?: string; detail: string };
export type UploadView =
  | { kind: 'idle' }
  | { kind: 'running'; name: string }
  | { kind: 'refused'; code: string | null; words: string; problems: Problem[]; count: number }
  | { kind: 'calm'; code: string; words: string }
  | { kind: 'lost' }
  | { kind: 'saved' };

const fileKey = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;

// The words of a refusal: the server's detail, or a DRF field message (400
// {file: ["…"]}), else the screen's own "could not be uploaded".
const refusalOf = (res: Res): UploadView => {
  const data = res?.data;
  if (data && typeof data === 'object') {
    const code = typeof data.code === 'string' ? data.code : null;
    if (typeof data.detail === 'string') {
      const problems: Problem[] = Array.isArray(data.problems) ? data.problems : [];
      return { kind: 'refused', code, words: data.detail, problems, count: typeof data.problem_count === 'number' ? data.problem_count : problems.length };
    }
    const first = Object.values(data).find((v) => Array.isArray(v) && typeof v[0] === 'string') as string[] | undefined;
    if (first) return { kind: 'refused', code, words: first[0], problems: [], count: 0 };
  }
  return { kind: 'refused', code: null, words: T.T_UPLOAD_FAILED, problems: [], count: 0 };
};

export const useUpload = (opts: { estimateId: string | null; knownVersions?: number; onSaved?: () => void; onBusy?: (on: boolean) => void }) => {
  const { activeOrgId } = useOrgContext();
  const navigate = useNavigate();
  const [view, setView] = useState<UploadView>({ kind: 'idle' });
  const inFlight = useRef(false);
  const lostFiles = useRef(new Set<string>());
  const orgRef = useOrgNow();
  const { estimateId, knownVersions, onSaved } = opts;
  // The page is told while the file is out (F-5: no read again meanwhile).
  const onBusy = useRef(opts.onBusy);
  onBusy.current = opts.onBusy;

  const start = useCallback(
    async (file: File) => {
      if (inFlight.current) return;
      const wrongKind = notAWorkbook(file.name);
      if (wrongKind) {
        setView(wrongKind);
        return;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        setView({ kind: 'refused', code: 'file_too_large', words: FILE_TOO_LARGE, problems: [], count: 0 });
        return;
      }
      const org = orgRef.current;
      if (!org) return;
      inFlight.current = true;
      onBusy.current?.(true);
      setView({ kind: 'running', name: file.name });
      try {
        const res: Res = await sendFile(file, estimateId);
        if (orgRef.current !== org) return;
        if (res === null) {
          setView({ kind: 'idle' });
          return;
        }
        const answer = res?.data as UploadAnswer | undefined;
        if ((res?.status === 201 || res?.status === 202) && answer?.id) {
          setView({ kind: 'idle' });
          handOver(org, answer);
          if (res.status === 202) navigate(uploadPath(answer.id));
          else if (answer.estimate_id) navigate(estimatePathOf(answer.estimate_id));
          return;
        }
        if (lostAnswer(res)) {
          lostFiles.current.add(fileKey(file));
          if (estimateId && knownVersions !== undefined) {
            const now: Res = await readEstimate(estimateId);
            if (orgRef.current !== org) return;
            if (now?.status === 200 && Array.isArray(now.data?.versions) && now.data.versions.length > knownVersions) {
              setView({ kind: 'saved' });
              onSaved?.();
              return;
            }
          }
          setView({ kind: 'lost' });
          return;
        }
        const code = typeof res?.data?.code === 'string' ? res.data.code : '';
        if (code === 'already_uploaded' && lostFiles.current.has(fileKey(file))) {
          setView({ kind: 'saved' });
          onSaved?.();
          return;
        }
        if (CALM.has(code) && typeof res?.data?.detail === 'string') {
          setView({ kind: 'calm', code, words: res.data.detail });
          return;
        }
        setView(refusalOf(res));
      } finally {
        inFlight.current = false;
        onBusy.current?.(false);
      }
    },
    [estimateId, knownVersions, navigate, onSaved],
  );

  // Another business: whatever this one said is gone.
  useEffect(() => setView({ kind: 'idle' }), [activeOrgId]);

  return { view, start, clear: () => setView({ kind: 'idle' }) };
};

// ── The button, the drop and what came back ──────────────────────────────────
export const UploadControl: FC<{
  estimateId: string | null;
  label: string;
  primary?: boolean;
  // In a row of the list: the button alone (the row still takes a drop).
  compact?: boolean;
  knownVersions?: number;
  onSaved?: () => void;
  onBusy?: (on: boolean) => void;
  // nothing_changed on an estimate's page: a button to its version in force.
  current?: { no: number; onShow: () => void } | null;
}> = ({ estimateId, label, primary = false, compact = false, knownVersions, onSaved, onBusy, current }) => {
  const { view, start } = useUpload({ estimateId, knownVersions, onSaved, onBusy });
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const inputId = useId();
  const running = view.kind === 'running';
  return (
    <div
      className={compact ? (over ? 'rounded-lg bg-blue-50' : '') : `rounded-xl border-2 border-dashed p-3 transition-colors ${over ? 'border-[var(--color-primary)] bg-blue-50' : 'border-gray-200'}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const file = e.dataTransfer?.files?.[0];
        if (file) void start(file);
      }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={primary ? buttonCls : button2Cls} aria-disabled={running} onClick={() => !running && input.current?.click()}>
          {label}
        </button>
        {!compact && <span className="text-sm text-gray-600">{T.T_DROP}</span>}
        <input
          ref={input}
          id={inputId}
          type="file"
          accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void start(file);
          }}
        />
      </div>
      <UploadStatus view={view} estimateId={estimateId} current={current ?? null} />
    </div>
  );
};

// F-10: one line for the screen reader that stays in the page: the sentence
// of what happened is always this same element, only its text changes (a
// region born with its text, or replaced, may never be read). The table of
// problems and the buttons stand after it, outside the line.
const LINE_CLS: Record<UploadView['kind'], string> = {
  idle: 'sr-only',
  running: 'mt-3 text-sm text-gray-800',
  saved: 'mt-3 text-sm font-medium text-green-800',
  lost: 'mt-3 text-sm text-red-700',
  calm: 'mt-3 text-sm text-gray-800',
  refused: 'mt-3 text-lg font-semibold text-red-800',
};

export const UploadStatus: FC<{ view: UploadView; estimateId: string | null; current: { no: number; onShow: () => void } | null }> = ({ view, estimateId, current }) => (
  <>
    <p role="status" aria-live="polite" className={LINE_CLS[view.kind]}>
      {view.kind === 'running' ? (
        <>
          <span className="font-medium">{view.name}</span> · {T.T_READING}
        </>
      ) : view.kind === 'saved' ? (
        T.T_IT_IS_SAVED
      ) : view.kind === 'lost' ? (
        T.T_UPLOAD_LOST
      ) : view.kind === 'calm' || view.kind === 'refused' ? (
        view.words
      ) : null}
    </p>
    {view.kind === 'calm' && view.code === 'nothing_changed' && current && (
      <button type="button" className={`mt-2 ${button2Cls}`} onClick={current.onShow}>
        {T.openVersion(current.no)}
      </button>
    )}
    {view.kind === 'refused' && <Refused view={view} estimateId={estimateId} />}
  </>
);

const Refused: FC<{ view: Extract<UploadView, { kind: 'refused' }>; estimateId: string | null }> = ({ view, estimateId }) => {
  const [busy, setBusy] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const orgRef = useOrgNow();
  const again = async () => {
    if (!estimateId || inFlight.current) return;
    const org = orgRef.current;
    inFlight.current = true;
    setBusy(true);
    setFileError(null);
    try {
      const file = await downloadTemplate(estimateId, () => !!org && orgRef.current === org);
      if (file && !file.ok) setFileError(file.detail ?? T.T_FILE_FAILED);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  return (
    <div>
      {view.problems.length > 0 && <ProblemsTable problems={view.problems} count={view.count} />}
      {view.code && TEMPLATE_AGAIN.has(view.code) && estimateId && (
        <div className="mt-2">
          <button type="button" className={button2Cls} aria-disabled={busy} onClick={() => void again()}>
            {busy ? T.T_DOWNLOADING : T.T_TEMPLATE_AGAIN}
          </button>
          {fileError && <p className="mt-2 text-sm text-red-700">{fileError}</p>}
        </div>
      )}
    </div>
  );
};

const FIRST = 20;
// F-8: one column, the server's sentence; it already names the sheet and the
// cell (estimate_reader.problem: "<sheet> <cell>: …"), so no place is said twice.
export const ProblemsTable: FC<{ problems: Problem[]; count: number }> = ({ problems, count }) => {
  const [all, setAll] = useState(false);
  const shown = all ? problems : problems.slice(0, FIRST);
  return (
    <div className="mt-3">
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs font-medium text-gray-600">
            <tr>
              <th scope="col" className="px-3 py-2">
                {T.T_PROBLEMS_WHAT}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 align-top">
            {shown.map((p, i) => (
              <tr key={`${p.sheet}-${p.cell}-${i}`}>
                <td className="px-3 py-2 text-gray-900">{p.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {count > problems.length && <p className="mt-2 text-sm text-gray-700">{T.problemsListed(problems.length, count)}</p>}
      {!all && problems.length > FIRST && (
        <button type="button" className={`mt-2 ${button2Cls}`} onClick={() => setAll(true)}>
          {T.showAll(problems.length)}
        </button>
      )}
    </div>
  );
};

// ── What a done upload says, in order: rates, the difference, notes, warnings ─
const RATES_FIRST = 10;
const placed = (w: PlacedWords) => [w.place, w.detail].filter(Boolean).join(': ');

// The server's notes and warnings, in its words (a done upload, and above the
// questions of a waiting one: F-7).
export const NotesAndWarnings: FC<{ answer: Pick<UploadAnswer, 'notes' | 'warnings'> }> = ({ answer }) => (
  <>
    {(
      [
        [T.T_NOTES_TITLE, answer.notes ?? []],
        [T.T_WARNINGS_TITLE, answer.warnings ?? []],
      ] as const
    )
      .filter(([, list]) => list.length > 0)
      .map(([title, list]) => (
        <div key={title}>
          <h2 className="font-semibold text-gray-900">{title}</h2>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-gray-800">
            {list.map((n, i) => (
              <li key={i}>{placed(n)}</li>
            ))}
          </ul>
        </div>
      ))}
  </>
);

export const DoneReport: FC<{ answer: UploadAnswer; taxLabel: string | null }> = ({ answer, taxLabel }) => {
  const [allRates, setAllRates] = useState(false);
  const rates: RateToday[] = answer.rates_today ?? [];
  const shownRates = allRates ? rates : rates.slice(0, RATES_FIRST);
  const diff: FileDifference | null = answer.file_difference;
  // F-10: after the save the focus goes to "Saved as V<n> …" (once, when it shows).
  const savedLine = useRef<HTMLParagraphElement>(null);
  const focused = useRef(false);
  const savedShown = answer.version_no !== null && answer.contract_amount !== null && taxLabel !== null;
  useEffect(() => {
    if (!savedShown || focused.current) return;
    focused.current = true;
    savedLine.current?.focus();
  }, [savedShown]);
  return (
    <div className="mt-4 space-y-3 rounded-xl border border-green-200 bg-green-50 p-4 text-sm">
      {savedShown && (
        <p ref={savedLine} tabIndex={-1} className="text-base font-semibold text-green-900 outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]">
          {T.savedAs(answer.version_no!, moneyOf(answer.contract_amount!), taxLabel!)}
        </p>
      )}
      {rates.length > 0 && (
        <div>
          <h2 className="font-semibold text-gray-900">{T.T_RATES_TITLE}</h2>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-gray-800">
            {shownRates.map((r) => (
              <li key={`${r.kind}-${r.id}`}>{r.detail}</li>
            ))}
          </ul>
          {!allRates && rates.length > RATES_FIRST && (
            <button type="button" className={`mt-2 ${button2Cls}`} onClick={() => setAllRates(true)}>
              {T.showAll(rates.length)}
            </button>
          )}
          <p className="mt-1 text-gray-700">{T.T_RATES_HOW}</p>
        </div>
      )}
      {diff && diff.detail && (
        <div>
          <h2 className="font-semibold text-gray-900">{T.T_DIFFERENCE_TITLE}</h2>
          <p className="mt-1 text-gray-800">{diff.detail}</p>
          {diff.items && diff.items.length > 0 && (
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-gray-800">
              {diff.items.map((i) => (
                <li key={i.item}>{T.itemDiffers(i.item, i.description, i.file_unit_price, i.platform_unit_price)}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <NotesAndWarnings answer={answer} />
    </div>
  );
};


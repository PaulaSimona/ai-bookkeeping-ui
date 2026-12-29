// CON-4U — the acceptance's paper: PDF, JPEG, PNG or HEIC, by a button or a
// drop. It is sent the moment it is chosen (POST acceptance-files/): without
// a job it waits to be named in the acceptance (acceptance_file_id); with a
// job it becomes the paper the job shows, and the one before stays kept.
//
// The browser checks nothing of the file (the prompt: the server's words,
// never a copy of them): the books' check answers, word for word. Two files
// chosen quickly: only the newest answer counts. Another business chosen
// while a file is on its way: its answer is dropped (useOrgNow), so a paper
// of business A is never named under business B. A file's name is shown on
// the screen only (never an address, a title, the console or a store).
import { useId, useRef, useState, type FC } from 'react';
import { useOrgNow } from '@/hooks/useOrgNow';
import { codeOf, detailOf, lostAnswer, sendAcceptanceFile, type JobFile } from '@/hooks/useJobs';
import type { Res } from '@/hooks/useEstimates';
import { button2Cls, linkCls } from '@/views/accounting/construction/parts';
import * as T from './texts';

export const PAPER_ACCEPT = '.pdf,.jpg,.jpeg,.png,.heic,.heif,application/pdf,image/jpeg,image/png,image/heic,image/heif';

// AM-520 A F-15: in the acceptance (no job yet), a file refused or lost after
// one was kept keeps that one (`kept`): it is still named in the acceptance.
type KeptFile = JobFile & { job_id?: string | null };
export type Paper =
  | { state: 'none' }
  | { state: 'sending'; name: string; kept?: KeptFile | null }
  | { state: 'kept'; file: KeptFile }
  | { state: 'refused'; words: string; code: string | null; kept?: KeptFile | null }
  | { state: 'lost'; kept?: KeptFile | null };

// The file the acceptance names: the kept one, also beside a refusal.
export const keptOf = (paper: Paper): KeptFile | null => (paper.state === 'kept' ? paper.file : paper.state === 'none' ? null : paper.kept ?? null);

// The server's words for a refused file: its detail, else the first message
// of a field (AcceptanceFileInput's own errors, {"file": ["…"]}).
const refusalWords = (res: Res): string => {
  const detail = detailOf(res);
  if (detail) return detail;
  const data = res?.data;
  if (data && typeof data === 'object') {
    for (const value of Object.values(data as Record<string, unknown>)) {
      if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
    }
  }
  return T.T_PAPER_FAILED;
};

export const usePaper = (jobId: string | null, onKept?: (file: JobFile) => void) => {
  const [paper, setPaper] = useState<Paper>({ state: 'none' });
  const orgRef = useOrgNow();
  const round = useRef(0);
  // The acceptance's kept file (F-15); a job's paper is the job's own.
  const keptRef = useRef<KeptFile | null>(null);
  const choose = async (file: File) => {
    const org = orgRef.current;
    if (!org) return;
    round.current += 1;
    const mine = round.current;
    const kept = jobId ? null : keptRef.current;
    setPaper({ state: 'sending', name: file.name, kept });
    let res: Res;
    try {
      res = await sendAcceptanceFile(file, jobId);
    } catch (err) {
      res = (err as { response?: Res } | null)?.response;
    }
    // A newer file, another business or a page gone: this answer is silence.
    if (res === null || mine !== round.current || orgRef.current !== org) return;
    if (res?.status === 201 && typeof res.data?.id === 'string') {
      keptRef.current = jobId ? null : (res.data as KeptFile);
      setPaper({ state: 'kept', file: res.data });
      onKept?.(res.data as JobFile);
      return;
    }
    if (lostAnswer(res)) {
      setPaper({ state: 'lost', kept });
      return;
    }
    setPaper({ state: 'refused', words: refusalWords(res), code: codeOf(res), kept });
  };
  // Taking it off before the press only forgets its id.
  const takeOff = () => {
    round.current += 1;
    keptRef.current = null;
    setPaper({ state: 'none' });
  };
  return { paper, choose, takeOff };
};

export const PaperPicker: FC<{
  label: string;
  paper: Paper;
  onChoose: (file: File) => void;
  onTakeOff?: () => void;
  error?: string;
  hint?: string;
}> = ({ label, paper, onChoose, onTakeOff, error, hint }) => {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const lineId = useId();
  const sending = paper.state === 'sending';
  const kept = keptOf(paper);
  return (
    <div
      className={`rounded-xl border-2 border-dashed p-3 transition-colors ${over ? 'border-[var(--color-primary)] bg-blue-50' : 'border-gray-200'}`}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const file = e.dataTransfer?.files?.[0];
        if (file && !sending) onChoose(file);
      }}
    >
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={button2Cls}
          aria-disabled={sending}
          aria-describedby={lineId}
          onClick={() => !sending && input.current?.click()}
        >
          {label}
        </button>
        <span className="text-sm text-gray-600">{T.T_DROP_PAPER}</span>
        <input
          ref={input}
          type="file"
          accept={PAPER_ACCEPT}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) onChoose(file);
          }}
        />
      </div>
      {hint && <p className="mt-2 text-xs text-gray-600">{hint}</p>}
      <div id={lineId} aria-live="polite" className="mt-2 text-sm">
        {kept && (
          <p className="flex flex-wrap items-center gap-2 text-gray-900">
            <span className="min-w-0 break-all font-medium">{kept.shown_name}</span>
            {onTakeOff && !sending && (
              <button type="button" className={`${linkCls} min-h-11`} onClick={onTakeOff}>
                {T.T_TAKE_OFF}
              </button>
            )}
          </p>
        )}
        {paper.state === 'sending' && <p className="text-gray-800">{T.T_UPLOADING}</p>}
        {paper.state === 'refused' && (
          <p role="alert" className="font-semibold text-red-800">
            {paper.words}
          </p>
        )}
        {paper.state === 'lost' && (
          <p role="alert" className="text-red-700">
            {T.T_PAPER_LOST}
          </p>
        )}
        {error && <p className="text-red-600">{error}</p>}
      </div>
    </div>
  );
};

// /accounting/estimates/uploads/<id> (CON-3U commit 3) — the server's
// questions about a file it read: "We need N answers.", each question with
// its cells, up to 7 choices as radios, more as a list with search, "Remember
// this for next time" ticked where the server offers it; the server's notes
// and warnings stand above the questions (F-7). One button, closed until
// every question is answered (it says how many are left). "Leave it" goes
// back; to answer later the same file is uploaded again (nothing in the app
// lists a waiting upload: F-1). Reopened from the address (Back, reload, a bookmark), the
// page reads the upload again: still waiting, done (its version), or no
// longer waiting.
//
// Calls: the answer handed over by the page that sent the file, else one GET
// uploads/<id>/; GET estimates/<id>/ once when the file belongs to a known
// estimate (for "Save as V<n>"); one POST answers/ per press.
import { useEffect, useId, useMemo, useRef, useState, type FC } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useOrgContext } from '@/context/OrgContext';
import { useOrgNow } from '@/hooks/useOrgNow';
import {
  handOver,
  lostAnswer,
  readEstimate,
  readUpload,
  sendAnswers,
  takeHanded,
  type Res,
  type UploadAnswer,
  type UploadQuestion,
} from '@/hooks/useEstimates';
import { Banner, button2Cls, buttonCls, fieldCls, useOneWrite } from '@/views/accounting/construction/parts';
import { ESTIMATES_PATH, estimatePath } from './EstimatesListPage';
import { NotesAndWarnings, UploadControl } from './UploadParts';
import * as T from './texts';

const RADIOS_UP_TO = 7;

type Loaded = { orgId: string; answer: UploadAnswer | null; error: string | null; notFound: boolean };

export const UploadQuestionsPage: FC = () => {
  const { uploadId = '' } = useParams();
  const { activeOrgId } = useOrgContext();
  const orgRef = useOrgNow();
  const [loaded, setLoaded] = useState<Loaded | null>(() => {
    const handed = takeHanded(activeOrgId, (a) => a.id === uploadId);
    return handed && activeOrgId ? { orgId: activeOrgId, answer: handed, error: null, notFound: false } : null;
  });
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!activeOrgId) return;
    if (loaded && loaded.orgId === activeOrgId && loaded.answer && revision === 0) return;
    let cancelled = false;
    const orgId = activeOrgId;
    void readUpload(uploadId).then((res: Res) => {
      if (cancelled || res === null) return;
      if (res?.status === 200 && res.data?.id) setLoaded({ orgId, answer: res.data as UploadAnswer, error: null, notFound: false });
      else
        setLoaded({
          orgId,
          answer: null,
          error: res?.status === 404 && typeof res.data?.detail === 'string' ? res.data.detail : T.T_UPLOAD_READ_FAILED,
          notFound: res?.status === 404,
        });
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeOrgId, uploadId, revision]);

  const answer = loaded && loaded.orgId === activeOrgId ? loaded.answer : null;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        <Link to={answer?.estimate_id ? estimatePath(answer.estimate_id) : ESTIMATES_PATH} className="text-sm font-medium text-[var(--color-primary)] underline-offset-2 hover:underline">
          {T.T_BACK}
        </Link>
        {!answer ? (
          loaded?.orgId === activeOrgId && loaded?.error ? (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Banner text={loaded.error} className="" />
              {!loaded.notFound && (
                <button type="button" className={button2Cls} onClick={() => setRevision((r) => r + 1)}>
                  {T.T_TRY_AGAIN}
                </button>
              )}
            </div>
          ) : (
            <p className="mt-4 text-sm text-gray-500">Loading…</p>
          )
        ) : answer.state === 'waiting' ? (
          <Questions key={answer.id} answer={answer} />
        ) : answer.state === 'done' && answer.version_no !== null && answer.estimate_id ? (
          <div className="mt-4 rounded-xl border border-gray-200 bg-white p-4">
            <p className="text-base text-gray-900">{T.answeredAs(answer.version_no)}</p>
            <Link to={`${estimatePath(answer.estimate_id)}?v=${answer.version_no}`} className={`mt-3 inline-flex items-center ${button2Cls}`}>
              {T.openVersion(answer.version_no)}
            </Link>
          </div>
        ) : (
          <div className="mt-4 rounded-xl border border-gray-200 bg-white p-4">
            <p className="text-base text-gray-900">{T.T_NOT_WAITING}</p>
            <div className="mt-3">
              <UploadControl estimateId={answer.estimate_id} label={T.T_UPLOAD} primary />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const Questions: FC<{ answer: UploadAnswer }> = ({ answer }) => {
  const navigate = useNavigate();
  const { activeOrgId } = useOrgContext();
  const orgRef = useOrgNow();
  const questions = answer.questions;
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [remember, setRemember] = useState<Record<string, boolean>>(() => Object.fromEntries(questions.filter((q) => q.remember).map((q) => [q.id, true])));
  const [refusal, setRefusal] = useState<{ code: string | null; words: string } | null>(null);
  const [lost, setLost] = useState<'lost' | 'check' | null>(null);
  const [nextNo, setNextNo] = useState<number | null>(null);
  const { busy, run } = useOneWrite();
  const titleId = useId();
  const leftId = useId();

  // "Save as V<n>": the estimate's next number, when the file has a known
  // estimate and no question asks which estimate it is.
  const known = answer.estimate_id && !questions.some((q) => q.kind === 'estimate') ? answer.estimate_id : null;
  useEffect(() => {
    if (!known) return;
    let cancelled = false;
    void readEstimate(known).then((res: Res) => {
      if (cancelled || res?.status !== 200 || !Array.isArray(res.data?.versions)) return;
      const top = Math.max(0, ...(res.data.versions as { version_no: number }[]).map((v) => v.version_no));
      setNextNo(top + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [known]);

  const left = questions.filter((q) => !chosen[q.id]).length;
  const done = (a: UploadAnswer) => {
    const org = orgRef.current;
    if (!org || !a.estimate_id) return;
    handOver(org, a);
    navigate(estimatePath(a.estimate_id));
  };

  const save = async () => {
    if (busy || left > 0) return;
    const org = orgRef.current;
    setRefusal(null);
    setLost(null);
    const body = questions.map((q) => ({ question: q.id, choice: chosen[q.id], ...(q.remember ? { remember: remember[q.id] !== false } : {}) }));
    const res = await run(() => sendAnswers(answer.id, body));
    if (res === 'busy' || res === null || orgRef.current !== org) return;
    if (res?.status === 200 && res.data?.state === 'done') {
      done(res.data as UploadAnswer);
      return;
    }
    if (lostAnswer(res)) {
      await check(org);
      return;
    }
    const data = res?.data;
    if (data && typeof data.detail === 'string') setRefusal({ code: typeof data.code === 'string' ? data.code : null, words: data.detail });
    else setRefusal({ code: null, words: T.T_UPLOAD_FAILED });
  };

  // A lost answer: the upload is read; done → its version, else press again.
  const check = async (org: string | null) => {
    const now: Res = await readUpload(answer.id);
    if (orgRef.current !== org || now === null) return;
    if (now?.status === 200 && now.data?.state === 'done') {
      done(now.data as UploadAnswer);
      return;
    }
    setLost(now?.status === 200 ? 'lost' : 'check');
  };

  return (
    <form
      className="mt-4"
      aria-labelledby={titleId}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h1 id={titleId} className="text-2xl font-semibold text-gray-900">
        {T.weNeed(questions.length)}
      </h1>
      <p className="mt-1 text-sm text-gray-600">
        {T.T_YOUR_FILE}: <span className="font-medium text-gray-800">{answer.file_name}</span>
      </p>
      {(answer.notes?.length > 0 || answer.warnings?.length > 0) && (
        <div className="mt-4 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
          <NotesAndWarnings answer={answer} />
        </div>
      )}
      <ol className="mt-4 space-y-4">
        {questions.map((q, i) => (
          <li key={q.id}>
            <QuestionBox
              q={q}
              n={i + 1}
              value={chosen[q.id] ?? ''}
              onChoose={(choice) => setChosen((c) => ({ ...c, [q.id]: choice }))}
              remember={remember[q.id] !== false}
              onRemember={(on) => setRemember((r) => ({ ...r, [q.id]: on }))}
            />
          </li>
        ))}
      </ol>
      {refusal && (
        <div role="alert" className="mt-4">
          <p className="text-lg font-semibold text-red-800">{refusal.words}</p>
          {refusal.code === 'upload_expired' && (
            <div className="mt-3">
              <UploadControl estimateId={answer.estimate_id} label={T.T_UPLOAD} primary />
            </div>
          )}
        </div>
      )}
      {lost === 'lost' && <Banner text={T.T_ANSWERS_LOST} />}
      {lost === 'check' && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Banner text={T.T_CHECK_FAILED} className="" />
          <button type="button" className={button2Cls} onClick={() => void check(orgRef.current)}>
            {T.T_CHECK_AGAIN}
          </button>
        </div>
      )}
      <div className="sticky bottom-0 mt-6 border-t border-gray-200 bg-gray-50 py-3">
        {left > 0 && (
          <p id={leftId} className="mb-2 text-sm text-gray-700">
            {T.answersLeft(left)}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={buttonCls} aria-disabled={busy || left > 0} aria-describedby={left > 0 ? leftId : undefined}>
            {nextNo !== null ? T.saveAsV(nextNo) : T.T_SAVE_ESTIMATE}
          </button>
          <button type="button" className={button2Cls} onClick={() => navigate(answer.estimate_id ? estimatePath(answer.estimate_id) : ESTIMATES_PATH)}>
            {T.T_LEAVE}
          </button>
        </div>
        <p className="mt-2 text-xs text-gray-600">{T.T_LEAVE_NOTE}</p>
      </div>
    </form>
  );
};

const QuestionBox: FC<{
  q: UploadQuestion;
  n: number;
  value: string;
  onChoose: (choice: string) => void;
  remember: boolean;
  onRemember: (on: boolean) => void;
}> = ({ q, n, value, onChoose, remember, onRemember }) => {
  const legendId = useId();
  const [search, setSearch] = useState('');
  const many = q.choices.length > RADIOS_UP_TO;
  const shown = useMemo(() => {
    if (!many || !search.trim()) return q.choices;
    const s = search.trim().toLocaleLowerCase();
    // The one chosen stays in sight while searching.
    return q.choices.filter((c) => c.id === value || c.label.toLocaleLowerCase().includes(s));
  }, [many, search, q.choices, value]);
  return (
    <fieldset aria-labelledby={legendId} className="rounded-xl border border-gray-200 bg-white p-4">
      <p id={legendId} className="font-medium text-gray-900">
        <span className="mr-1 text-gray-500">{n}.</span>
        {q.text}
      </p>
      {q.places.length > 0 && <p className="mt-0.5 text-xs text-gray-600">{q.places.join(', ')}</p>}
      {many && (
        <label className="mt-3 block text-sm">
          <span className="text-gray-700">{T.T_SEARCH}</span>
          <input type="search" className={`mt-1 ${fieldCls}`} value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      )}
      <div className={`mt-3 space-y-1 ${many ? 'max-h-64 overflow-y-auto pr-1' : ''}`}>
        {shown.map((c) => (
          <label key={c.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-gray-50">
            <input type="radio" name={`q-${q.id}`} value={c.id} checked={value === c.id} onChange={() => onChoose(c.id)} className="h-4 w-4" />
            <span className="text-sm text-gray-900">{c.label}</span>
          </label>
        ))}
        {shown.length === 0 && <p className="px-2 text-sm text-gray-600">{T.T_NO_MATCH}</p>}
      </div>
      {q.remember && (
        <label className="mt-3 flex min-h-11 items-center gap-3 text-sm text-gray-800">
          <input type="checkbox" checked={remember} onChange={(e) => onRemember(e.target.checked)} className="h-4 w-4" />
          {T.T_REMEMBER}
        </label>
      )}
    </fieldset>
  );
};

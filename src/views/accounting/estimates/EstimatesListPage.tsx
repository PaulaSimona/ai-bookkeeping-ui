// /accounting/estimates (CON-3U commit 1) — the list of a construction
// business's estimates: four tiles from estimates/summary/, the filter, the
// list newest first and paged, the result changed in its row, "New
// estimate". Owner only (EstimatesGate).
//
// Calls: at the opening, estimates/summary/ and estimates/?page=1 (two); a
// new page or filter reads the list again; a result changed is one POST and
// then the counts are read again; "New estimate" reads the clients and the
// people when it opens. Nothing is kept after leaving the page.
//
// The filter and the page stand in the address (?result=won&page=2): no
// cost, rate, name or amount ever does.
//
// CON-4U commit 1 (AM-481 7, AM-496 3): Won is given by the acceptance only:
// the server's won_by_acceptance words stand in the row with "Client
// accepted, open the job" beside them (the estimate's page, ?accept=1). A
// won estimate whose job was cancelled reads "Won, then cancelled"; under
// the tiles, only when it is not 0, how many jobs were cancelled.
import { useCallback, useEffect, useId, useRef, useState, type FC } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card } from '@/components/t2/Card';
import { useOrgContext } from '@/context/OrgContext';
import { useOrgNow } from '@/hooks/useOrgNow';
import {
  LIST_PAGE_SIZE,
  RESULTS,
  downloadTemplate,
  listEstimates,
  lostAnswer,
  readEstimate,
  readSummary,
  setResult,
  type EstimateRow,
  type Res,
  type Result,
  type Summary,
} from '@/hooks/useEstimates';
import type { EstimateRowWithJob, SummaryWithJobs } from '@/hooks/useJobs';
import { Pager, SuccessMessage } from '@/views/accounting/projects/shared';
import { Banner, button2Cls, buttonCls, linkCls, money, readSetupRefusal, useOneWrite } from '@/views/accounting/construction/parts';
import { CONSTRUCTION_TAB_PATH } from '@/views/accounting/construction/ConstructionSetupPage';
import { NewEstimateBox } from './EstimateBox';
import { UploadControl } from './UploadParts';
import { TermsBox, useTerms } from './TermsBox';
import * as T from './texts';

export const ESTIMATES_PATH = '/accounting/estimates';
export const estimatePath = (id: string) => `${ESTIMATES_PATH}/${encodeURIComponent(id)}`;
export const clientPath = (id: string, no: number) => `${estimatePath(id)}/client/${no}`;
export const acceptPath = (id: string) => `${estimatePath(id)}?accept=1`;

interface Loaded<V> {
  orgId: string;
  value: V | null;
  error: string | null;
}

const filterOf = (raw: string | null): Result | null => (RESULTS.includes(raw as Result) ? (raw as Result) : null);
const pageOf = (raw: string | null): number => (raw && /^[1-9]\d{0,4}$/.test(raw) ? Number(raw) : 1);

// A read that belongs to the business it was asked for (answers that arrive
// after a change of business are dropped).
const useRead = <V,>(read: () => Promise<Res>, accept: (res: Res) => V | null, failed: string, key: string) => {
  const { activeOrgId } = useOrgContext();
  const [loaded, setLoaded] = useState<Loaded<V> | null>(null);
  const [revision, setRevision] = useState(0);
  const refetch = useCallback(() => setRevision((r) => r + 1), []);
  const readRef = useRef(read);
  readRef.current = read;
  const acceptRef = useRef(accept);
  acceptRef.current = accept;
  useEffect(() => {
    if (!activeOrgId) return;
    let cancelled = false;
    const orgId = activeOrgId;
    readRef
      .current()
      .then((res) => {
        if (cancelled || res === null) return;
        const value = res?.status === 200 ? acceptRef.current(res) : null;
        setLoaded((prev) => ({
          orgId,
          // A failed re-read keeps what is shown.
          value: value ?? (prev?.orgId === orgId ? prev.value : null),
          error: value === null ? (res?.status && res.status < 500 && typeof res?.data?.detail === 'string' ? res.data.detail : failed) : null,
        }));
      })
      .catch(() => {
        if (!cancelled) setLoaded((prev) => ({ orgId, value: prev?.orgId === orgId ? prev.value : null, error: failed }));
      });
    return () => {
      cancelled = true;
    };
  }, [activeOrgId, revision, key, failed]);
  const current = activeOrgId && loaded?.orgId === activeOrgId ? loaded : null;
  return { value: current?.value ?? null, error: current?.error ?? null, isLoading: current === null, refetch, setLoaded, orgId: activeOrgId };
};

interface Page {
  count: number;
  rows: EstimateRow[];
}

export const EstimatesListPage: FC = () => {
  const pageOrg = useOrgNow();
  const [params, setParams] = useSearchParams();
  const filter = filterOf(params.get('result'));
  const page = pageOf(params.get('page'));
  const summary = useRead<Summary>(readSummary, (res) => (res?.data && typeof res.data === 'object' ? (res.data as Summary) : null), T.T_SUMMARY_FAILED, 'summary');
  const list = useRead<Page>(
    () => listEstimates(page, filter),
    (res) => (Array.isArray(res?.data?.results) ? { count: Number(res?.data?.count ?? res?.data?.results.length), rows: res?.data?.results } : null),
    T.T_LIST_FAILED,
    `${filter ?? 'all'}:${page}`,
  );
  const [boxOpen, setBoxOpen] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; words: string } | null>(null);
  const newRef = useRef<HTMLButtonElement>(null);

  const go = (next: { result?: Result | null; page?: number }) => {
    const out = new URLSearchParams();
    const r = next.result === undefined ? filter : next.result;
    const p = next.page ?? 1;
    if (r) out.set('result', r);
    if (p > 1) out.set('page', String(p));
    setParams(out, { replace: true });
  };

  // A row changed by the server's answer (its result).
  const replaceRow = (row: Partial<EstimateRow> & { id: string }) =>
    list.setLoaded((prev) =>
      prev && prev.value ? { ...prev, value: { ...prev.value, rows: prev.value.rows.map((r) => (r.id === row.id ? { ...r, ...row } : r)) } } : prev,
    );

  const made = async (estimate: { id: string; number: string }) => {
    setBoxOpen(false);
    list.refetch();
    summary.refetch();
    const org = pageOrg.current;
    const file = await downloadTemplate(estimate.id, () => !!org && pageOrg.current === org);
    if (file === null) return;
    setNotice(file.ok ? { ok: true, words: T.made(estimate.number) } : { ok: false, words: T.madeNoFile(estimate.number) });
    newRef.current?.focus();
  };

  const empty = !list.isLoading && !list.error && list.value !== null && list.value.count === 0;
  const firstEver = empty && filter === null && summary.value?.total === 0;

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold text-gray-900">{T.T_TITLE}</h1>
            <p className="mt-1 text-sm text-gray-600">{T.T_SUBTITLE}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              ref={newRef}
              type="button"
              className={buttonCls}
              aria-expanded={boxOpen}
              onClick={() => {
                setNotice(null);
                setBoxOpen(true);
              }}
            >
              {T.T_NEW}
            </button>
          </div>
        </div>

        <div className="mt-4">
          <UploadControl estimateId={null} label={T.T_UPLOAD_FILE} />
        </div>
        <WordsOnEstimates />

        {boxOpen && (
          <div className="mt-4">
            <NewEstimateBox onMade={(e) => void made(e)} onCancel={() => setBoxOpen(false)} />
          </div>
        )}
        {notice &&
          (notice.ok ? (
            <SuccessMessage className="mt-4">{notice.words}</SuccessMessage>
          ) : (
            <Banner text={notice.words} className="mt-4" />
          ))}

        <Tiles summary={summary.value} error={summary.error} onRetry={summary.refetch} />

        {firstEver ? (
          <EmptyWay />
        ) : (
          <>
            <div role="group" aria-label={T.T_FILTER} className="mt-6 flex flex-wrap gap-2">
              <Chip active={filter === null} onClick={() => go({ result: null })}>
                {T.T_ALL}
              </Chip>
              {RESULTS.map((r) => (
                <Chip key={r} active={filter === r} onClick={() => go({ result: r })}>
                  {T.RESULT_WORDS[r]}
                </Chip>
              ))}
            </div>
            {list.error && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Banner text={list.error} className="" />
                <button type="button" className={button2Cls} onClick={list.refetch}>
                  {T.T_TRY_AGAIN}
                </button>
              </div>
            )}
            {list.isLoading ? (
              <p className="mt-4 text-sm text-gray-500">Loading…</p>
            ) : empty ? (
              <p className="mt-4 text-sm text-gray-600">{T.T_NONE_HERE}</p>
            ) : (
              list.value && (
                <>
                  <EstimateList rows={list.value.rows} onRow={replaceRow} onCounts={summary.refetch} />
                  <Pager page={page} pageSize={LIST_PAGE_SIZE} count={list.value.count} setPage={(p) => go({ page: p })} />
                </>
              )
            )}
          </>
        )}
      </div>
    </div>
  );
};

// The look of the house filter chip (components/t2/FilterChip), saying which is on.
const Chip: FC<{ active: boolean; onClick: () => void; children: string }> = ({ active, onClick, children }) => (
  <button
    type="button"
    aria-pressed={active}
    onClick={onClick}
    className={`min-h-11 rounded-lg px-3 text-[13px] font-medium transition-colors sm:min-h-8 ${
      active ? 'bg-[var(--color-navy)] text-white' : 'border border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
    }`}
  >
    {children}
  </button>
);

// ── The four tiles ───────────────────────────────────────────────────────────
const Tiles: FC<{ summary: Summary | null; error: string | null; onRetry: () => void }> = ({ summary, error, onRetry }) => {
  if (error && !summary) {
    return (
      <div className="mt-6 flex flex-wrap items-center gap-2">
        <Banner text={error} className="" />
        <button type="button" className={button2Cls} onClick={onRetry}>
          {T.T_TRY_AGAIN}
        </button>
      </div>
    );
  }
  const decided = summary ? summary.won + summary.lost : 0;
  const cancelled = (summary as SummaryWithJobs | null)?.cancelled_jobs ?? 0;
  const tile = (label: string, value: string, note?: string) => (
    <Card padding className="min-w-0">
      <p className="text-sm text-gray-600">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-gray-900">{value}</p>
      {note && <p className="mt-1 text-xs text-gray-600">{note}</p>}
    </Card>
  );
  return (
    <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-busy={summary === null}>
      {tile(T.T_PENDING, summary ? String(summary.pending) : '…')}
      {tile(T.T_WON, summary ? String(summary.won) : '…')}
      {tile(T.T_LOST, summary ? String(summary.lost) : '…')}
      {summary && summary.win_rate !== null && decided > 0
        ? tile(T.T_YOU_WIN, T.youWin(summary.won, decided))
        : tile(T.T_YOU_WIN, summary ? '—' : '…', summary ? T.T_NO_RATE : undefined)}
      {cancelled > 0 && <p className="col-span-2 text-sm text-gray-700 lg:col-span-4">{T.cancelledJobs(cancelled)}</p>}
    </div>
  );
};

// ── An empty list shows the way in ───────────────────────────────────────────
const EmptyWay: FC = () => (
  <Card padding className="mt-6">
    <ol className="list-decimal space-y-2 pl-5 text-sm text-gray-800">
      <li>{T.T_EMPTY_1}</li>
      <li>{T.T_EMPTY_2}</li>
      <li>{T.T_EMPTY_3}</li>
    </ol>
    <p className="mt-4 text-sm">
      <Link to={CONSTRUCTION_TAB_PATH} className={linkCls}>
        {T.T_SETUP_LINK}
      </Link>
    </p>
  </Card>
);

// ── The list: a table from 768 px, a block for each estimate below ───────────
const EstimateList: FC<{ rows: EstimateRow[]; onRow: (row: Partial<EstimateRow> & { id: string }) => void; onCounts: () => void }> = ({
  rows,
  onRow,
  onCounts,
}) => (
  <>
    <table className="mt-4 hidden w-full overflow-hidden rounded-xl border border-gray-200 bg-white text-sm md:table">
      <thead className="bg-gray-50 text-left text-xs font-medium uppercase tracking-wide text-gray-600">
        <tr>
          <th scope="col" className="px-4 py-3">{T.T_COL_ESTIMATE}</th>
          <th scope="col" className="px-4 py-3">{T.T_COL_CLIENT}</th>
          <th scope="col" className="px-4 py-3">{T.T_COL_VERSION}</th>
          <th scope="col" className="px-4 py-3 text-right">{T.T_COL_BEFORE_TAX}</th>
          <th scope="col" className="px-4 py-3">{T.T_COL_RESULT}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-gray-100">
        {rows.map((row) => (
          <Row key={row.id} row={row} onRow={onRow} onCounts={onCounts} as="tr" />
        ))}
      </tbody>
    </table>
    <ul className="mt-4 space-y-3 md:hidden">
      {rows.map((row) => (
        <Row key={row.id} row={row} onRow={onRow} onCounts={onCounts} as="li" />
      ))}
    </ul>
  </>
);

const Row: FC<{ row: EstimateRow; onRow: (row: Partial<EstimateRow> & { id: string }) => void; onCounts: () => void; as: 'tr' | 'li' }> = ({
  row,
  onRow,
  onCounts,
  as,
}) => {
  const job = (
    <>
      <Link to={estimatePath(row.id)} className="font-medium text-gray-900 underline-offset-2 hover:underline">
        {row.job_name}
      </Link>
      <span className="block text-xs text-gray-600">{row.number}</span>
    </>
  );
  const version = row.current_version === null ? <NoFile row={row} /> : <span>{T.versionWord(row.current_version)}</span>;
  const amount = row.contract_amount === null ? '' : money(row.contract_amount);
  // AM-520 A F-11: Won is given by the acceptance only (AM-481 7) and the
  // server then refuses any other result, so a won row says it as text.
  const result = (row as EstimateRowWithJob).won_then_cancelled ? (
    <span className="text-gray-800">{T.T_WON_THEN_CANCELLED}</span>
  ) : row.result === 'won' ? (
    <span className="text-gray-800">{T.RESULT_WORDS.won}</span>
  ) : (
    <ResultPicker row={row} onRow={onRow} onCounts={onCounts} />
  );
  if (as === 'tr') {
    return (
      <tr className="align-top">
        <td className="px-4 py-3">{job}</td>
        <td className="px-4 py-3 text-gray-700">{row.client_name}</td>
        <td className="px-4 py-3 text-gray-700">{version}</td>
        <td className="px-4 py-3 text-right tabular-nums text-gray-900">{amount}</td>
        <td className="px-4 py-3">{result}</td>
      </tr>
    );
  }
  return (
    <li className="rounded-xl border border-gray-200 bg-white p-4 text-sm">
      <div>{job}</div>
      {row.client_name && <p className="mt-1 text-gray-700">{row.client_name}</p>}
      <dl className="mt-2 grid grid-cols-2 gap-2">
        <div>
          <dt className="text-xs text-gray-600">{T.T_COL_VERSION}</dt>
          <dd className="text-gray-800">{version}</dd>
        </div>
        <div>
          <dt className="text-xs text-gray-600">{T.T_COL_BEFORE_TAX}</dt>
          <dd className="tabular-nums text-gray-900">{amount}</dd>
        </div>
      </dl>
      <div className="mt-3">{result}</div>
    </li>
  );
};

// "No file yet": the template of this estimate, downloaded again.
const NoFile: FC<{ row: EstimateRow }> = ({ row }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const orgRef = useOrgNow();
  const download = async () => {
    if (inFlight.current) return;
    const org = orgRef.current;
    inFlight.current = true;
    setBusy(true);
    setError(null);
    try {
      const file = await downloadTemplate(row.id, () => !!org && orgRef.current === org);
      if (file && !file.ok) setError(file.detail ?? T.T_FILE_FAILED);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  };
  return (
    <div className="space-y-1">
      <span className="block text-gray-600">{T.T_NO_FILE}</span>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button2Cls} aria-disabled={busy} onClick={() => void download()}>
          {busy ? T.T_DOWNLOADING : T.T_DOWNLOAD_TEMPLATE}
        </button>
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
      <UploadControl compact estimateId={row.id} label={T.T_UPLOAD} knownVersions={0} />
    </div>
  );
};

// The result, changed in its row: the server's words on a refusal.
const ResultPicker: FC<{ row: EstimateRow; onRow: (row: Partial<EstimateRow> & { id: string }) => void; onCounts: () => void }> = ({
  row,
  onRow,
  onCounts,
}) => {
  const { activeOrgId } = useOrgContext();
  const orgRef = useOrgNow();
  const { busy, run } = useOneWrite();
  const [error, setError] = useState<string | null>(null);
  // won_by_acceptance: the way to the acceptance stands beside the words.
  const [toAccept, setToAccept] = useState(false);
  const labelId = useId();
  const nameId = useId();
  const errorId = useId();

  const change = async (wanted: Result) => {
    if (busy || wanted === row.result) return;
    const org = orgRef.current;
    setError(null);
    setToAccept(false);
    const res = await run(() => setResult(row.id, wanted));
    if (res === 'busy' || res === null || orgRef.current !== org) return;
    if (res?.status === 200) {
      onRow({ id: row.id, result: res.data?.result ?? wanted });
      onCounts();
      return;
    }
    if (lostAnswer(res)) {
      // The server is asked what it holds; nothing is sent again.
      const now: Res = await readEstimate(row.id);
      if (orgRef.current !== org || now === null) return;
      if (now?.status === 200 && now.data?.result) {
        onRow({ id: row.id, result: now.data.result });
        onCounts();
        if (now.data.result !== wanted) setError(T.T_RESULT_NOT_SAVED);
        return;
      }
      setError(T.T_RESULT_LOST);
      return;
    }
    const refusal = readSetupRefusal(res, T.T_RESULT_FAILED);
    setToAccept(refusal.code === 'won_by_acceptance');
    setError(refusal.banner);
  };

  return (
    <div className="min-w-0">
      <span id={labelId} className="sr-only">
        {T.T_COL_RESULT}
      </span>
      <span id={nameId} className="sr-only">
        {row.number}
      </span>
      <select
        aria-labelledby={`${labelId} ${nameId}`}
        aria-describedby={error ? errorId : undefined}
        aria-invalid={error ? true : undefined}
        className="min-h-11 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 md:w-44"
        value={row.result}
        aria-disabled={busy}
        onChange={(e) => void change(e.target.value as Result)}
      >
        {RESULTS.map((r) => (
          <option key={r} value={r}>
            {T.RESULT_WORDS[r]}
          </option>
        ))}
      </select>
      {error && (
        <p id={errorId} className="mt-1 text-xs text-red-600">
          {error}
        </p>
      )}
      {/* F-10: the way to the acceptance only when a version is in force. */}
      {error && toAccept && row.current_version !== null && (
        <Link to={acceptPath(row.id)} className={`mt-2 inline-flex items-center ${buttonCls}`}>
          {T.T_CLIENT_ACCEPTED}
        </Link>
      )}
    </div>
  );
};

// "Words on your estimates": the company's three sentences (the words box),
// here because Settings is outside CON-3U's files (report §1). Read when opened.
const WordsOnEstimates: FC = () => {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const terms = useTerms(open);
  const opener = useRef<HTMLButtonElement>(null);
  return (
    <div className="mt-3">
      <button
        ref={opener}
        type="button"
        className={linkCls}
        aria-expanded={open}
        onClick={() => {
          setDone(false);
          setOpen((o) => !o);
        }}
      >
        {T.T_WORDS_LINK}
      </button>
      {done && <SuccessMessage className="mt-3">{T.T_WORDS_SAVED}</SuccessMessage>}
      {open && (
        <div className="mt-3">
          {terms.terms ? (
            <TermsBox
              terms={terms.terms}
              onConfirmed={(t) => {
                terms.set(t);
                setOpen(false);
                setDone(true);
                opener.current?.focus();
              }}
              onCancel={() => {
                setOpen(false);
                opener.current?.focus();
              }}
            />
          ) : terms.error ? (
            <div className="flex flex-wrap items-center gap-2">
              <Banner text={terms.error} className="" />
              <button type="button" className={button2Cls} onClick={terms.reload}>
                {T.T_TRY_AGAIN}
              </button>
            </div>
          ) : (
            <p className="text-sm text-gray-500">Loading…</p>
          )}
        </div>
      )}
    </div>
  );
};

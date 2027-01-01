// /accounting/estimates/<id> (CON-3U commit 2) — one estimate: the header,
// its versions (the one in force first), the items of the version shown,
// the indirect costs and the contract. Every number is the server's; the
// screen adds nothing up. Owner only (EstimatesGate).
//
// Calls: at the opening estimates/<id>/ and versions/<n>/ of the version
// shown (two; more when the client is a customer of the books, whose name
// is found in the customers' list, counterparties/?role=client, page by page
// until it is there: AM-520 A F-1, the books have no GET of one). Another
// version: one read the first
// time it is shown. "Download to revise": one GET of the file. "Change the
// details": the clients and the people when it opens, then one PATCH.
//
// The version shown stands in the address (?v=1): a number, never an amount.
//
// F-5 (AM-511 B 9): when the tab becomes visible again the estimate is read
// again (one GET), so a version stored meanwhile in another tab is shown in
// force; at most once in 30 seconds, never while a call of the page is out
// (a read, a download, an upload) or a box is open.
//
// CON-4U commit 1 (AM-481, AM-519): for the version in force, while nothing
// is accepted, "Client accepted, open the job" opens the acceptance on this
// page (?accept=1: Back closes it, a reload keeps it open and empty). After
// the acceptance the page says "Accepted. Job 27-001" with a link to its
// project, and the buttons the server now refuses (Download to revise,
// Upload a new version, Change the details) are gone: "Extra work goes into
// a change order." The job is found through jobs/ (report §1, gap G-1): one
// list read (more pages only while not found) and one read per job of the
// same name, newest first.
import { useCallback, useEffect, useId, useRef, useState, type FC, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Card } from '@/components/t2/Card';
import { useOrgContext } from '@/context/OrgContext';
import { useOrgNow } from '@/hooks/useOrgNow';
import { companyToday, useConstructionSettings } from '@/hooks/useConstructionSetup';
import {
  downloadRevision,
  downloadTemplate,
  readEstimate,
  onHanded,
  readVersion,
  takeHanded,
  type Estimate,
  type EstimateEmail,
  type MaterialLine,
  type ResourceLine,
  type Res,
  type UploadAnswer,
  type Version,
  type VersionItem,
  type VersionRow,
} from '@/hooks/useEstimates';
import { findClientName, findEstimateJob, projectPath, watchAccept, type ClientName, type Found, type VersionTerms } from '@/hooks/useJobs';
import { SuccessMessage } from '@/views/accounting/projects/shared';
import { AcceptForm, useAcceptPending, type ClientShown } from '@/views/accounting/jobs/AcceptForm';
import { T_CLIENT_GONE, T_LOADING, T_OPENING } from '@/views/accounting/jobs/texts';
import { Banner, button2Cls, buttonCls, money } from '@/views/accounting/construction/parts';
import { DetailsBox } from './EstimateBox';
import { DoneReport, UploadControl } from './UploadParts';
import { EmailLine, lineOf, useQuietReads } from './EmailParts';
import { DayWords } from './DayWords';
import { ESTIMATES_PATH, clientPath } from './EstimatesListPage';
import { before, longDay, percent, plain, shortDay } from './format';
import * as T from './texts';

type Loaded<V> = { orgId: string; value: V | null; error: string | null; notFound: boolean };
export const REREAD_GAP_MS = 30_000;

const errorOf = (res: Res, fallback: string) =>
  res?.status === 404 || res?.status === 403 ? (typeof res?.data?.detail === 'string' ? res.data.detail : fallback) : fallback;

// The version shown first: the one in force (current or accepted), else the newest.
export const inForceOf = (versions: VersionRow[]): VersionRow | null =>
  [...versions].sort((a, b) => b.version_no - a.version_no).find((v) => v.status === 'current' || v.status === 'accepted') ?? null;

export const EstimatePage: FC = () => {
  const { estimateId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { activeOrgId } = useOrgContext();
  const { settings } = useConstructionSettings(true);
  const today = companyToday(settings);
  const orgRef = useOrgNow();

  const [est, setEst] = useState<Loaded<Estimate> | null>(null);
  const [revision, setRevision] = useState(0);
  const [linked, setLinked] = useState<{ id: string; found: ClientName } | null>(null);
  const [linkedRound, setLinkedRound] = useState(0);
  const [versions, setVersions] = useState<Record<number, Loaded<Version>>>({});
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<string[] | null>(null);
  const changeRef = useRef<HTMLButtonElement>(null);
  const acceptRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const accepting = params.get('accept') === '1';
  // F-5: the calls of this page that are out, the box, the last estimate read.
  const out = useRef(0);
  const busy = useCallback((on: boolean) => {
    out.current = Math.max(0, out.current + (on ? 1 : -1));
  }, []);
  const tracked = useCallback(
    <V,>(call: Promise<V>): Promise<V> => {
      busy(true);
      return call.finally(() => busy(false));
    },
    [busy],
  );
  const editingRef = useRef(editing || accepting);
  editingRef.current = editing || accepting;
  const lastRead = useRef(0);
  // When the last read that came back (answered or failed) went out.
  const [readAt, setReadAt] = useState(0);
  // A done upload of this estimate, handed over in memory by the page that
  // sent the file (this one or the list, or the questions page).
  const [done, setDone] = useState<UploadAnswer | null>(null);
  useEffect(() => {
    const take = (fresh: boolean) => {
      const answer = takeHanded(orgRef.current, (a) => a.state === 'done' && a.estimate_id === estimateId);
      if (!answer) return;
      setDone(answer);
      setNotice(null);
      if (fresh) reread();
    };
    take(false);
    return onHanded(() => take(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estimateId]);
  const reread = () => {
    setVersions({});
    setRevision((r) => r + 1);
  };

  useEffect(() => {
    if (!activeOrgId) return;
    let cancelled = false;
    const orgId = activeOrgId;
    const started = Date.now();
    lastRead.current = started;
    void tracked(readEstimate(estimateId)).then((res: Res) => {
      if (cancelled || res === null) return;
      setReadAt(started);
      if (res?.status === 200 && res.data?.id) setEst({ orgId, value: res.data as Estimate, error: null, notFound: false });
      else setEst((prev) => ({ orgId, value: prev?.orgId === orgId ? prev.value : null, error: errorOf(res, T.T_ESTIMATE_FAILED), notFound: res?.status === 404 }));
    });
    return () => {
      cancelled = true;
    };
  }, [activeOrgId, estimateId, revision, tracked]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return;
      if (out.current > 0 || editingRef.current) return;
      if (Date.now() - lastRead.current < REREAD_GAP_MS) return;
      setRevision((r) => r + 1);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, []);

  const estimate = est && est.orgId === activeOrgId ? est.value : null;

  // CON-3EU (AM-567 B 4), CON-3EV (AM-570 1): opened while an e-mail is on its
  // way: read again quietly, by the rules of F-5 (no call out, no box open;
  // then a little later).
  useQuietReads(estimate?.emails, readAt, () => {
    if (out.current > 0 || editingRef.current) return false;
    setRevision((r) => r + 1);
    return true;
  });

  // A customer of the books: its name is found in the customers' list once
  // (estimate_answer has the id only; F-1).
  const linkedId = estimate && estimate.client_id && !estimate.client_name ? estimate.client_id : null;
  useEffect(() => {
    if (!linkedId) return;
    let cancelled = false;
    setLinked(null);
    void tracked(findClientName(linkedId, () => !cancelled)).then((found) => {
      if (!cancelled && found !== null) setLinked({ id: linkedId, found });
    });
    return () => {
      cancelled = true;
    };
  }, [linkedId, linkedRound, tracked]);
  const linkedNow = linked && linked.id === linkedId ? linked.found : null;
  const clientShown: ClientShown = estimate?.client_name
    ? { state: 'name', name: estimate.client_name }
    : !linkedId || !linkedNow
      ? { state: 'loading' }
      : 'name' in linkedNow
        ? { state: 'name', name: linkedNow.name }
        : 'missing' in linkedNow
          ? { state: 'missing' }
          : { state: 'failed' };

  // F-8: an acceptance of this estimate still out (its form may be gone
  // with Back): the button stays off; when the answer has come and the form
  // that pressed is not here to follow it, the estimate is read again.
  const pending = useAcceptPending(activeOrgId, estimateId);
  useEffect(
    () =>
      watchAccept((settled) => {
        if (settled && settled.estimateId === estimateId && settled.orgId === orgRef.current && !settled.presserHere) reread();
      }),
    // reread only sets this page's state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [estimateId],
  );
  // F-12: the acceptance closed by Back: the focus goes to its button, or the heading.
  const wasAccepting = useRef(accepting);
  useEffect(() => {
    if (wasAccepting.current && !accepting) {
      window.setTimeout(() => (acceptRef.current ?? headingRef.current)?.focus(), 0);
    }
    wasAccepting.current = accepting;
  }, [accepting]);

  const inForce = estimate ? inForceOf(estimate.versions) : null;
  const accepted = !!estimate && estimate.versions.some((v) => v.status === 'accepted');
  const canAccept = !!inForce && inForce.status === 'current' && !accepted;

  // An accepted estimate: its job (number and project), found through jobs/.
  const [job, setJob] = useState<{ orgId: string; estimateId: string; round: number; found: Found } | null>(null);
  const [jobRound, setJobRound] = useState(0);
  const jobName = estimate?.job_name ?? '';
  useEffect(() => {
    if (!accepted || !activeOrgId) return;
    let cancelled = false;
    const orgId = activeOrgId;
    void tracked(findEstimateJob(estimateId, jobName, () => !cancelled && orgRef.current === orgId)).then((found) => {
      if (!cancelled && found !== null) setJob({ orgId, estimateId, round: jobRound, found });
    });
    return () => {
      cancelled = true;
    };
  }, [accepted, activeOrgId, estimateId, jobName, jobRound, tracked]);
  const jobNow = job && job.orgId === activeOrgId && job.estimateId === estimateId ? job.found : null;
  const asked = Number(params.get('v'));
  const shownNo = estimate
    ? estimate.versions.some((v) => v.version_no === asked)
      ? asked
      : inForce?.version_no ?? [...estimate.versions].sort((a, b) => b.version_no - a.version_no)[0]?.version_no ?? null
    : null;

  const loadVersion = useCallback(
    (no: number) => {
      const orgId = orgRef.current;
      if (!orgId) return;
      void tracked(readVersion(estimateId, no)).then((res: Res) => {
        if (res === null || orgRef.current !== orgId) return;
        setVersions((all) => ({
          ...all,
          [no]: res?.status === 200 && res.data ? { orgId, value: res.data as Version, error: null, notFound: false } : { orgId, value: all[no]?.value ?? null, error: errorOf(res, T.T_VERSION_FAILED), notFound: false },
        }));
      });
    },
    [estimateId, tracked],
  );
  useEffect(() => {
    if (shownNo !== null && !versions[shownNo]) loadVersion(shownNo);
  }, [shownNo, versions, loadVersion]);
  // The acceptance needs the version in force (its amount, start and terms).
  const inForceNo = accepting && canAccept && inForce ? inForce.version_no : null;
  useEffect(() => {
    if (inForceNo !== null && !versions[inForceNo]) loadVersion(inForceNo);
  }, [inForceNo, versions, loadVersion]);

  const openAccept = () => {
    const next = new URLSearchParams(params);
    next.set('accept', '1');
    setNotice(null);
    setParams(next);
  };
  const closeAccept = () => {
    const next = new URLSearchParams(params);
    next.delete('accept');
    setParams(next, { replace: true });
    window.setTimeout(() => acceptRef.current?.focus(), 0);
  };

  const show = (no: number) => {
    const next = new URLSearchParams(params);
    if (inForce && no === inForce.version_no) next.delete('v');
    else next.set('v', String(no));
    setParams(next, { replace: true });
  };

  if (!estimate) {
    return (
      <Page>
        <BackLink />
        {est?.orgId === activeOrgId && est?.error ? (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Banner text={est.error} className="" />
            {!est.notFound && (
              <button type="button" className={button2Cls} onClick={() => setRevision((r) => r + 1)}>
                {T.T_TRY_AGAIN}
              </button>
            )}
          </div>
        ) : (
          <p className="mt-4 text-sm text-gray-500">Loading…</p>
        )}
      </Page>
    );
  }

  const shown = shownNo !== null ? versions[shownNo] : null;
  const version = shown && shown.orgId === activeOrgId ? shown.value : null;
  const expired = estimate.result === 'pending' && estimate.price_valid_until !== null && before(estimate.price_valid_until, today);
  const client = clientShown.state === 'name' ? clientShown.name : clientShown.state === 'missing' ? T_CLIENT_GONE : linkedId && clientShown.state === 'loading' ? T_LOADING : '';
  // F-19: while the acceptance is open, the version's other buttons are not there.
  // (A form open while another press is out keeps its own button off: AcceptForm.)
  const formOpen = accepting && canAccept;
  // AM-568 1, 2: for the version in force, when the server can e-mail it, the
  // client's page is "Send to the client". Until one e-mail of it was sent or is
  // on its way (a failed one is not) that is the next step: blue and first,
  // "Client accepted" beside it. After that the row is as it always was.
  const inForceShown = !!inForce && shownNo === inForce.version_no;
  const canSend = inForceShown && typeof estimate.client_email === 'string' && Array.isArray(estimate.emails);
  const sendFirst = canSend && canAccept && !estimate.emails?.some((m) => m.version_no === shownNo && m.status !== 'failed');
  const acceptButton = canAccept && inForceShown && !accepting && (
    <button ref={acceptRef} type="button" className={sendFirst ? button2Cls : buttonCls} onClick={openAccept}>
      {T.T_CLIENT_ACCEPTED}
    </button>
  );
  const clientLink = shownNo !== null && (
    <Link to={clientPath(estimate.id, shownNo)} className={`inline-flex items-center ${sendFirst ? buttonCls : button2Cls}`}>
      {canSend ? T.T_SEND_CLIENT : T.T_CLIENT_PDF}
    </Link>
  );
  const ordered = [...estimate.versions].sort((a, b) => {
    if (inForce && a.version_no === inForce.version_no) return -1;
    if (inForce && b.version_no === inForce.version_no) return 1;
    return b.version_no - a.version_no;
  });

  return (
    <Page>
      <BackLink />
      <div className="mt-3 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold text-gray-900 focus:outline-none">
            {estimate.job_name}
          </h1>
          <p className="mt-1 text-sm text-gray-700">{estimate.number}</p>
        </div>
        {!accepted && !formOpen && !pending && (
          <button
            ref={changeRef}
            type="button"
            className={button2Cls}
            aria-expanded={editing}
            onClick={() => {
              setNotice(null);
              setEditing(true);
            }}
          >
            {T.T_CHANGE}
          </button>
        )}
      </div>
      <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        {[
          [T.T_LABEL_CLIENT, client],
          [T.T_LABEL_SITE, estimate.site_address],
          [T.T_LABEL_CONTACT, estimate.client_contact],
          [T.T_LABEL_ESTIMATOR, estimate.estimator_name],
        ]
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="min-w-0">
              <dt className="text-xs text-gray-600">{label}</dt>
              <dd className="whitespace-pre-line break-words text-gray-900">{value}</dd>
            </div>
          ))}
      </dl>
      {accepted && <AcceptedLine found={jobNow} onRetry={() => setJobRound((r) => r + 1)} />}
      {expired && (
        <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm font-medium text-amber-900">{T.priceWasValid(shortDay(estimate.price_valid_until))}</p>
      )}
      {editing && !accepted && (
        <div className="mt-4">
          <DetailsBox
            estimate={estimate}
            onCancel={() => {
              setEditing(false);
              changeRef.current?.focus();
            }}
            onSaved={(next, notes) => {
              const { notes: _notes, ...header } = next as Estimate & { notes?: unknown };
              setEst({ orgId: activeOrgId ?? '', value: { ...estimate, ...header }, error: null, notFound: false });
              setEditing(false);
              setNotice([T.T_DETAILS_SAVED, ...notes.map((n) => n.detail ?? '').filter(Boolean)]);
              changeRef.current?.focus();
            }}
          />
        </div>
      )}
      {notice && <SuccessMessage className="mt-4">{notice.join(' ')}</SuccessMessage>}
      {formOpen && inForce && (
        versions[inForce.version_no]?.orgId === activeOrgId && versions[inForce.version_no]?.value ? (
          <AcceptForm
            key={inForce.version_no}
            estimate={estimate}
            version={versions[inForce.version_no].value as VersionTerms}
            client={clientShown}
            onClientRetry={() => setLinkedRound((r) => r + 1)}
            today={settings?.today ?? null}
            onCancel={closeAccept}
            onReread={() => {
              closeAccept();
              reread();
            }}
          />
        ) : (
          <p className="mt-4 text-sm text-gray-500">Loading…</p>
        )
      )}

      {estimate.versions.length === 0 ? (
        <NoVersion estimateId={estimate.id} onSaved={reread} onBusy={busy} />
      ) : (
        <>
          <Versions ordered={ordered} shownNo={shownNo} onShow={show} emails={estimate.emails} readAt={readAt} />
          {inForce && shownNo !== null && shownNo !== inForce.version_no && (
            <p className="mt-3 rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700">{T.lookingAt(shownNo, inForce.version_no)}</p>
          )}
          {(version as VersionTerms | null)?.planned_start && (
            <p className="mt-3 text-sm text-gray-900">
              <DayWords day={(version as VersionTerms).planned_start!} estimateDate={version!.estimate_date} words={T.plannedStart} />
            </p>
          )}
          {done && <DoneReport answer={done} taxLabel={done.version_no !== null ? versions[done.version_no]?.value?.tax_label ?? null : null} />}
          {pending && canAccept && !formOpen && (
            <div className="mt-4">
              <button type="button" className={buttonCls} aria-disabled>
                {T_OPENING}
              </button>
            </div>
          )}
          {shownNo !== null && !formOpen && !pending && (
            <Actions
              estimateId={estimate.id}
              versionNo={shownNo}
              onBusy={busy}
              revise={!accepted}
              quiet={canAccept && inForceShown && !accepting}
              lead={
                sendFirst && (
                  <>
                    {clientLink}
                    {acceptButton}
                  </>
                )
              }
              extra={
                !sendFirst && (
                  <>
                    {acceptButton}
                    {clientLink}
                  </>
                )
              }
            />
          )}
          {!accepted && !formOpen && !pending && (
            <div className="mt-3">
              <UploadControl
                estimateId={estimate.id}
                label={T.T_UPLOAD_NEW}
                knownVersions={estimate.versions.length}
                onSaved={reread}
                onBusy={busy}
                current={inForce ? { no: inForce.version_no, onShow: () => show(inForce.version_no) } : null}
              />
            </div>
          )}
          {shown?.orgId === activeOrgId && shown?.error && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Banner text={shown.error} className="" />
              <button type="button" className={button2Cls} onClick={() => shownNo !== null && loadVersion(shownNo)}>
                {T.T_TRY_AGAIN}
              </button>
            </div>
          )}
          {version ? <VersionBody version={version} /> : !shown?.error && <p className="mt-4 text-sm text-gray-500">Loading…</p>}
        </>
      )}
    </Page>
  );
};

const Page: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="min-h-screen bg-gray-50 text-gray-900">
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</div>
  </div>
);

const BackLink: FC = () => (
  <Link to={ESTIMATES_PATH} className="text-sm font-medium text-[var(--color-primary)] underline-offset-2 hover:underline">
    {T.T_BACK}
  </Link>
);

// ── The versions as buttons, the one in force first ──────────────────────────
// Each says what was e-mailed of it, to whom and when (AM-567 B 4).
const Versions: FC<{ ordered: VersionRow[]; shownNo: number | null; onShow: (no: number) => void; emails?: EstimateEmail[]; readAt: number }> = ({ ordered, shownNo, onShow, emails, readAt }) => {
  const titleId = useId();
  return (
    <section aria-labelledby={titleId} className="mt-6">
      <h2 id={titleId} className="text-base font-semibold text-gray-900">
        {T.T_VERSIONS}
      </h2>
      <div className="mt-2 flex flex-wrap gap-2">
        {ordered.map((v) => {
          const email = lineOf(emails, v.version_no, v.status);
          return (
            <button
              key={v.version_no}
              type="button"
              aria-pressed={v.version_no === shownNo}
              onClick={() => onShow(v.version_no)}
              className={`min-h-11 rounded-lg border px-3 py-2 text-left text-sm transition-colors ${
                v.version_no === shownNo ? 'border-[var(--color-primary)] bg-white ring-2 ring-[var(--color-primary)]' : 'border-gray-200 bg-white hover:bg-gray-50'
              }`}
            >
              <span className="block font-semibold text-gray-900">{T.versionName(v.version_no, v.status)}</span>
              <span className="block text-xs text-gray-600">
                {[longDay(v.estimate_date), v.change_note, v.source === 'upload' ? T.T_FROM_EXCEL : T.T_TYPED].filter(Boolean).join(' · ')}
              </span>
              <span className="block tabular-nums text-gray-900">{money(v.contract_amount)}</span>
              {email && <EmailLine email={email} readAt={readAt} className="mt-1 max-w-xs text-xs" />}
            </button>
          );
        })}
      </div>
    </section>
  );
};

// ── The version's own buttons ────────────────────────────────────────────────
// "Download to revise": a version that does not fit the Excel file is refused
// (409 version_too_long): the server's sentence under the button, no file and
// no "try again" (the button stays off for that version).
const Actions: FC<{ estimateId: string; versionNo: number; lead?: ReactNode; extra?: ReactNode; onBusy: (on: boolean) => void; revise?: boolean; quiet?: boolean }> = ({
  estimateId,
  versionNo,
  lead,
  extra,
  onBusy,
  revise: canRevise = true,
  quiet = false,
}) => {
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<{ no: number; words: string; final: boolean } | null>(null);
  const inFlight = useRef(false);
  const errorId = useId();
  const orgRef = useOrgNow();
  const here = refused && refused.no === versionNo ? refused : null;
  const revise = async () => {
    if (inFlight.current || here?.final) return;
    const org = orgRef.current;
    inFlight.current = true;
    setBusy(true);
    onBusy(true);
    setRefused(null);
    try {
      const file = await downloadRevision(estimateId, versionNo, () => !!org && orgRef.current === org);
      if (file && !file.ok) setRefused({ no: versionNo, words: file.detail ?? T.T_FILE_FAILED, final: file.code === 'version_too_long' });
    } finally {
      inFlight.current = false;
      setBusy(false);
      onBusy(false);
    }
  };
  return (
    <div className="mt-4">
      <div className="flex flex-wrap gap-2">
        {lead}
        {canRevise && (
          <button
            type="button"
            className={quiet ? button2Cls : buttonCls}
            aria-disabled={busy || !!here?.final}
            aria-describedby={here ? errorId : undefined}
            onClick={() => void revise()}
          >
            {busy ? T.T_DOWNLOADING : T.T_DOWNLOAD_REVISE}
          </button>
        )}
        {extra}
      </div>
      {here && (
        <p id={errorId} className="mt-2 text-sm text-red-700">
          {here.words}
        </p>
      )}
    </div>
  );
};

// After the acceptance: "Accepted. Job 27-001" (a link to its project) and
// the one line on extra work. A job that could not be found says so.
const AcceptedLine: FC<{ found: Found; onRetry: () => void }> = ({ found, onRetry }) => (
  <div className="mt-3 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">
    <p className="font-medium">
      {T.T_ACCEPTED}{' '}
      {found && 'job' in found && (
        <Link to={projectPath(found.job.project_id)} className="underline underline-offset-2">
          {T.jobWord(found.job.job_number)}
        </Link>
      )}
    </p>
    <p className="mt-1">{T.T_CHANGE_ORDER}</p>
    {found && 'failed' in found && (
      <p className="mt-1 flex flex-wrap items-center gap-2 text-red-700">
        {T.T_JOB_FIND_FAILED}
        <button type="button" className={button2Cls} onClick={onRetry}>
          {T.T_TRY_AGAIN}
        </button>
      </p>
    )}
  </div>
);

const NoVersion: FC<{ estimateId: string; onSaved: () => void; onBusy: (on: boolean) => void }> = ({ estimateId, onSaved, onBusy }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const orgRef = useOrgNow();
  const download = async () => {
    if (inFlight.current) return;
    const org = orgRef.current;
    inFlight.current = true;
    setBusy(true);
    onBusy(true);
    setError(null);
    try {
      const file = await downloadTemplate(estimateId, () => !!org && orgRef.current === org);
      if (file && !file.ok) setError(file.detail ?? T.T_FILE_FAILED);
    } finally {
      inFlight.current = false;
      setBusy(false);
      onBusy(false);
    }
  };
  return (
    <Card padding className="mt-6">
      <p className="text-sm text-gray-800">{T.T_NO_VERSION}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={buttonCls} aria-disabled={busy} onClick={() => void download()}>
          {busy ? T.T_DOWNLOADING : T.T_DOWNLOAD_TEMPLATE}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}
      <div className="mt-3">
        <UploadControl estimateId={estimateId} label={T.T_UPLOAD} primary knownVersions={0} onSaved={onSaved} onBusy={onBusy} />
      </div>
    </Card>
  );
};

// ── Items, indirect costs, contract ──────────────────────────────────────────
const lines = (items: (ResourceLine | MaterialLine)[], words: (l: ResourceLine | MaterialLine) => string) =>
  items.length ? (
    <ul className="mt-1 space-y-0.5 text-xs text-gray-600">
      {items.map((l) => (
        <li key={`${l.kind}-${l.position}`}>{words(l)}</li>
      ))}
    </ul>
  ) : null;
const resourceWords = (l: ResourceLine | MaterialLine) => {
  const r = l as ResourceLine;
  return T.hoursLine(r.label || r.name, plain(r.hours_regular), plain(r.hours_overtime), plain(r.hours_double));
};
const materialWords = (l: ResourceLine | MaterialLine) => {
  const m = l as MaterialLine;
  return `${m.name}, ${plain(m.quantity)} ${m.unit}`.trim();
};

const cell = (amount: string, list: ReactNode) =>
  amount && amount !== '0.00' ? (
    <>
      <span className="tabular-nums text-gray-900">{money(amount)}</span>
      {list}
    </>
  ) : (
    <span className="text-gray-500">{T.T_NONE}</span>
  );

const parts = (item: VersionItem) => {
  const crew = item.resource_lines.filter((l) => l.kind === 'crew');
  const machines = item.resource_lines.filter((l) => l.kind === 'machine');
  const materials = item.material_lines.filter((l) => l.kind === 'material');
  const subs = item.material_lines.filter((l) => l.kind === 'subcontractor');
  return {
    crew: cell(item.crew_cost, lines(crew, resourceWords)),
    equipment: cell(item.equipment_cost, lines(machines, resourceWords)),
    materials: cell(item.material_cost, lines(materials, materialWords)),
    sub: cell(item.subcontractor_cost, lines(subs, materialWords)),
  };
};

export const VersionBody: FC<{ version: Version }> = ({ version }) => {
  const itemsId = useId();
  const indirectId = useId();
  const contractId = useId();
  return (
    <>
      <section aria-labelledby={itemsId} className="mt-6">
        <h2 id={itemsId} className="text-base font-semibold text-gray-900">
          {T.T_ITEMS}
        </h2>
        <div className="mt-2 hidden overflow-x-auto rounded-xl border border-gray-200 bg-white md:block">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs font-medium text-gray-600">
              <tr>
                {[T.T_COL_ITEM, T.T_COL_CREW, T.T_COL_EQUIPMENT, T.T_COL_MATERIALS, T.T_COL_SUB, T.T_COL_MARKUP, T.T_COL_INDIRECT, T.T_COL_UNIT_PRICE, T.T_COL_ITEM_TOTAL].map((h, i) => (
                  <th key={h} scope="col" className={`px-3 py-2 ${i >= 5 ? 'text-right' : ''}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 align-top">
              {version.items.map((item) => {
                const p = parts(item);
                return (
                  <tr key={item.position}>
                    <th scope="row" className="px-3 py-2 text-left font-medium text-gray-900">
                      {item.description}
                      <span className="block text-xs font-normal text-gray-600">{`${plain(item.quantity)} ${item.unit}`.trim()}</span>
                    </th>
                    <td className="px-3 py-2">{p.crew}</td>
                    <td className="px-3 py-2">{p.equipment}</td>
                    <td className="px-3 py-2">{p.materials}</td>
                    <td className="px-3 py-2">{p.sub}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{percent(item.markup)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(item.indirect_share)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(item.unit_price)}</td>
                    <td className="px-3 py-2 text-right font-medium tabular-nums">{money(item.item_total)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <ul className="mt-2 space-y-3 md:hidden">
          {version.items.map((item) => {
            const p = parts(item);
            const row = (label: string, value: ReactNode) => (
              <div className="flex justify-between gap-3 py-1">
                <dt className="text-gray-600">{label}</dt>
                <dd className="min-w-0 text-right">{value}</dd>
              </div>
            );
            return (
              <li key={item.position} className="rounded-xl border border-gray-200 bg-white p-4 text-sm">
                <p className="font-medium text-gray-900">{item.description}</p>
                <p className="text-xs text-gray-600">{`${plain(item.quantity)} ${item.unit}`.trim()}</p>
                <dl className="mt-2 divide-y divide-gray-100">
                  {row(T.T_COL_CREW, p.crew)}
                  {row(T.T_COL_EQUIPMENT, p.equipment)}
                  {row(T.T_COL_MATERIALS, p.materials)}
                  {row(T.T_COL_SUB, p.sub)}
                  {row(T.T_COL_MARKUP, percent(item.markup))}
                  {row(T.T_COL_INDIRECT, money(item.indirect_share))}
                  {row(T.T_COL_UNIT_PRICE, money(item.unit_price))}
                  {row(T.T_COL_ITEM_TOTAL, <span className="font-medium">{money(item.item_total)}</span>)}
                </dl>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-sm text-gray-600">{T.T_TO_CHANGE}</p>
      </section>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <section aria-labelledby={indirectId}>
          <Card padding>
            <h2 id={indirectId} className="text-base font-semibold text-gray-900">
              {T.T_INDIRECT_TITLE}
            </h2>
            <dl className="mt-2 text-sm">
              {version.indirect_costs.map((c) => (
                <div key={c.position} className="flex justify-between gap-3 py-1">
                  <dt className="text-gray-700">{c.name}</dt>
                  <dd className="tabular-nums text-gray-900">{money(c.amount)}</dd>
                </div>
              ))}
              <div className="mt-1 flex justify-between gap-3 border-t border-gray-200 pt-2 font-medium">
                <dt>{T.T_SPREAD}</dt>
                <dd className="tabular-nums">{money(version.indirect_total)}</dd>
              </div>
            </dl>
          </Card>
        </section>
        <section aria-labelledby={contractId}>
          <Card padding>
            <h2 id={contractId} className="text-base font-semibold text-gray-900">
              {T.T_CONTRACT}
            </h2>
            <dl className="mt-2 text-sm">
              {[
                [T.T_COST_OF_ITEMS, version.cost_total, false],
                [T.T_INDIRECT_TITLE, version.indirect_total, false],
                [T.T_PLANNED_PROFIT, version.planned_profit, false],
                [T.T_TOTAL_BEFORE_TAX, version.contract_amount, true],
                [`${version.tax_label} ${percent(version.tax_rate)}`.trim(), version.tax_amount, false],
                [T.totalWithTax(version.tax_label), version.total_with_tax, true],
              ].map(([label, value, strong]) => (
                <div key={String(label)} className={`flex justify-between gap-3 py-1 ${strong ? 'font-semibold text-gray-900' : 'text-gray-700'}`}>
                  <dt>{label}</dt>
                  <dd className="tabular-nums">{money(String(value))}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </section>
      </div>
      <p className="mt-4 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">{T.T_CLIENT_SEES}</p>
    </>
  );
};

// CON-4U commit 2 — the job on its project's page (/accounting/projects/<id>),
// for the owner of a business with construction on (AM-481, AM-519).
//
// How the job is found (AM-519 3): the project's reference is the job's
// number: GET jobs/?q=<reference>, the row whose job_number is exactly it,
// GET jobs/<id>/, only when its project_id is this project. No reference or
// no such row: no part, no word. Right after the acceptance the page has the
// job in hand (no search). The report below waits for nothing of the job; a
// job that could not be read says so in its own part, with "Try again".
//
// The part: the head (number, name, state; client, site, the estimate and
// its version; the contract amount, and the items' sum beside it when it
// differs; holdback, days to pay, PO number), the people and the dates with
// "Change" (PATCH, only what changed; a new crew empties the foreman; after
// a new foreman "Send the job to …" is offered, never sent by itself), the
// e-mail, the paper (Open: the signed link fetched at the press, never kept;
// Replace or Add), the items with their planned costs, "Close the job"
// (open_items in words, "Close anyway"), a closed job with "Reopen". At the
// end of the page, quiet, "Undo the acceptance" (JobUndo) while it is open.
//
// Every write: one call however often it is pressed; the server's words; a
// lost answer reads the job again and shows what the server holds; another
// business chosen meanwhile: the answer is silence (the page shows the
// project as belonging to the business opened before).
//
// The review's fixes (AM-520 A): every answer about the job takes away the
// page's "Job … is open." (F-2); after job_not_open, job_not_closed or
// job_undone the job is read again and the server's words stay (F-3); a job
// whose start is after today says how to close it instead of a form that
// cannot be sent (F-4); refusals and lost answers are announced and the first
// radio in error takes the focus (F-5); a closed job has no e-mail (F-6); the
// focus goes to the sentence that says what happened, or to the job's heading
// (F-12); phones as the setup shows them, and how and when the client
// accepted, with the note, in the head (F-14).
//
// CON-7U commit 1 (AM-550 B, C): the job's page says first what needs the
// owner today, then three figures, then closed rows (JobRows.tsx). Every part
// above stands in a row, unchanged inside: People and dates and the e-mail in
// "Crew and foreman's link"; the head's details, the items, the paper, Close
// the job, Undo the acceptance and the project (with "Edit the project") in
// "Work, prices and papers"; the daily reports in their row; the project's
// report in "Costs in the books". The head: the job's name, "Job … · client",
// its state.
import { createContext, useContext, useEffect, useId, useRef, useState, type FC, type FormEvent, type ReactNode, type RefObject } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Card } from '@/components/t2/Card';
import { useOrgNow } from '@/hooks/useOrgNow';
import { showPhone } from '@/hooks/useConstructionSetup';
import type { ProjectRow } from '@/hooks/useProjects';
import type { Res } from '@/hooks/useEstimates';
import {
  closeJob,
  codeOf,
  detailOf,
  emailJob,
  findProjectJob,
  isJob,
  lostAnswer,
  openAcceptanceFile,
  MOVED_ON,
  patchJob,
  problemsOf,
  readJob,
  reopenJob,
  STATE_CODES,
  undoJob,
  type CloseBody,
  type CloseReason,
  type EmailAnswer,
  type Job,
  type JobPerson,
  type OpenItem,
  type PatchBody,
} from '@/hooks/useJobs';
import { estimatePath } from '@/views/accounting/estimates/EstimatesListPage';
import { longDay } from '@/views/accounting/estimates/format';
import { jobDays, nowWords, wasClosed } from '@/views/accounting/schedule/texts';
import { Banner, ConfirmDialog, Field, button2Cls, buttonCls, fieldCls, linkCls, money, useFocusFirstError, useOneWrite } from '@/views/accounting/construction/parts';
import { PeopleFields, emailWords, useJobLists, type PeopleValues } from './PeopleFields';
import { PaperPicker, usePaper } from './PaperParts';
import * as T from './texts';
import { DailyReports, useDailyDays, type Ask } from './DailyReports';
import { ForemanLink } from './ForemanLink';
import { T_FILL_IN, T_COPY_LINK, T_DAILY_REPORTS, T_EMAIL_LINK, firstName } from './reportTexts';
import { T_REPORTED } from './reportTexts';
import { Figures, LinkSaid, NeedsYou, Row, RowPart, SecondButton, missingLine, useLinkCopy, useRows, type Line } from './JobRows';
import { invoicePath, isZero, useJobPreview } from '@/hooks/useProgressInvoice';
import { JobInvoices, NEW_INVOICE, invoicesFact, useInvoiceParam } from './JobInvoices';
import { MakeInvoice } from './MakeInvoice';

// ── Finding the job and holding it ───────────────────────────────────────────
type JobState = { kind: 'loading' } | { kind: 'none' } | { kind: 'failed' } | { kind: 'job'; job: Job };

export interface ProjectJob {
  state: JobState | null;
  job: Job | null;
  setJob: (job: Job) => void;
  retry: () => void;
  closeOpen: boolean;
  setCloseOpen: (open: boolean) => void;
  // F-2: an answer about the job came (the page's "Job … is open." goes).
  answered: () => void;
}

export const useProjectJob = (on: boolean, project: ProjectRow | null, handed: Job | null, onAnswer?: () => void): ProjectJob => {
  const orgRef = useOrgNow();
  const projectId = project?.id ?? '';
  const reference = project?.reference ?? '';
  const [round, setRound] = useState(0);
  const key = `${projectId}|${reference}|${round}`;
  const [held, setHeld] = useState<{ key: string; value: JobState } | null>(null);
  const [closeOpen, setCloseOpen] = useState(false);
  const handedHere = handed && handed.project_id === projectId ? handed : null;

  useEffect(() => {
    if (!on || !projectId) return undefined;
    if (handedHere && round === 0) {
      setHeld({ key, value: { kind: 'job', job: handedHere } });
      return undefined;
    }
    let cancelled = false;
    const org = orgRef.current;
    setHeld({ key, value: { kind: 'loading' } });
    void findProjectJob(reference, projectId, () => !cancelled && orgRef.current === org).then((found) => {
      if (found === null || cancelled) return;
      setHeld({ key, value: 'job' in found ? { kind: 'job', job: found.job } : 'failed' in found ? { kind: 'failed' } : { kind: 'none' } });
    });
    return () => {
      cancelled = true;
    };
    // `key` carries projectId, reference and round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, key, handedHere]);

  const state = on && held && held.key === key ? held.value : null;
  return {
    state,
    job: state?.kind === 'job' ? state.job : null,
    setJob: (job: Job) => setHeld({ key, value: { kind: 'job', job } }),
    retry: () => setRound((r) => r + 1),
    closeOpen,
    setCloseOpen,
    answered: () => onAnswer?.(),
  };
};

// The page's "an answer came" (F-2), for every write of the part.
const Answered = createContext<() => void>(() => {});
// The job's heading: the focus goes there when no sentence says what happened (F-12).
export const JOB_TITLE_ID = 'job-title';
const focusLater = (el: () => HTMLElement | null | undefined) => window.setTimeout(() => el()?.focus(), 0);

// A write's answer: the job (200), a lost answer (the job read again), or a refusal.
// A refusal that names the job's state (F-3) carries the job read again in `job`.
type After =
  | { kind: 'job'; job: Job; extra: Record<string, unknown> }
  | { kind: 'reread'; job: Job }
  | { kind: 'unread' }
  | { kind: 'refused'; res: Res; state: boolean; job: Job | null }
  | null;

const useWrite = (jobId: string, answeredHere?: () => void) => {
  const orgRef = useOrgNow();
  const { busy, run } = useOneWrite();
  const answeredAbove = useContext(Answered);
  const answered = answeredHere ?? answeredAbove;
  const write = async (call: () => Promise<Res>): Promise<After | 'busy'> => {
    const org = orgRef.current;
    const res = (await run(call)) as Res | 'busy';
    if (res === 'busy') return 'busy';
    if (res === null || orgRef.current !== org) return null;
    answered();
    if (res?.status === 200 && isJob(res.data)) return { kind: 'job', job: res.data as Job, extra: res.data as unknown as Record<string, unknown> };
    const readAgain = async (): Promise<Job | null | 'gone'> => {
      const again: Res = await readJob(jobId);
      if (again === null || orgRef.current !== org) return 'gone';
      return again?.status === 200 && isJob(again.data) ? (again.data as Job) : null;
    };
    if (lostAnswer(res)) {
      const again = await readAgain();
      if (again === 'gone') return null;
      return again ? { kind: 'reread', job: again } : { kind: 'unread' };
    }
    const code = codeOf(res);
    if (code && STATE_CODES.includes(code)) {
      const again = await readAgain();
      if (again === 'gone') return null;
      return { kind: 'refused', res, state: true, job: again };
    }
    // AM-591 A 8: what it is now is shown before anything goes over it.
    if (code === MOVED_ON) {
      const again = await readAgain();
      if (again === 'gone') return null;
      return { kind: 'refused', res, state: false, job: again };
    }
    return { kind: 'refused', res, state: false, job: null };
  };
  return { busy, write };
};

const fieldProblems = (res: Res, fields: string[]): { at: Record<string, string>; rest: string | null } => {
  const at: Record<string, string> = {};
  const rest: string[] = [];
  for (const p of problemsOf(res)) {
    if (typeof p.detail !== 'string') continue;
    if (p.field && fields.includes(p.field) && !at[p.field]) at[p.field] = p.detail;
    else rest.push(p.detail);
  }
  const head = detailOf(res);
  return { at, rest: rest.length || !Object.keys(at).length ? [head, ...rest].filter(Boolean).join(' ') || null : head };
};

// ── The part ─────────────────────────────────────────────────────────────────
// CON-7U: what the project's page hands to the job's page: the project's
// heading, details and Edit (row "Work, prices and papers", at the end), and
// its report (row "Costs in the books", with its short fact).
export interface ProjectParts {
  // AM-555 B 7: "Edit the project" and its form (the project's own block, which
  // repeats the head, is left out on a job's page).
  edit: ReactNode;
  costs: ReactNode;
  costsFact: string | null;
}

export const JobPart: FC<{ pj: ProjectJob; today: string | null; onProject: () => void; parts?: ProjectParts }> = ({ pj, today, onProject, parts }) => {
  const { state } = pj;
  const invoice = useInvoiceParam();
  if (!state || state.kind === 'none') return null;
  if (state.kind === 'loading') return <p className="mt-6 text-sm text-gray-500">{T.T_JOB_LOADING}</p>;
  if (state.kind === 'failed') {
    return (
      <Card padding className="mt-6">
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-red-700">
            {T.T_JOB_FAILED}
          </p>
          <button type="button" className={button2Cls} onClick={pj.retry}>
            {T.T_TRY_AGAIN}
          </button>
        </div>
      </Card>
    );
  }
  // CON-7U (AM-551 C): "Make invoice" is a page of its own, at ?invoice= (an open job only).
  if (invoice.value && state.job.status === 'open') {
    return <MakeInvoice key={invoice.value} job={state.job} replaces={invoice.value === NEW_INVOICE ? null : invoice.value} onBack={invoice.close} />;
  }
  return <JobView key={state.job.id} job={state.job} pj={pj} today={today} onProject={onProject} parts={parts} />;
};

const Detail: FC<{ term: string; children: ReactNode }> = ({ term, children }) => (
  <div className="min-w-0">
    <dt className="text-xs font-medium text-gray-600">{term}</dt>
    <dd className="mt-0.5 break-words text-sm text-gray-900">{children}</dd>
  </div>
);

const JobView: FC<{ job: Job; pj: ProjectJob; today: string | null; onProject: () => void; parts?: ProjectParts }> = ({ job, pj, today, onProject, parts }) => {
  const open = job.status === 'open';
  const undone = job.status === 'undone';
  // A word after a write: what the server answered, or that the answer was
  // lost (announced: `alert`).
  const [said, setSaid] = useState<{ words: string; alert: boolean } | null>(null);
  const [offer, setOffer] = useState<JobPerson | null>(null);
  const [editing, setEditing] = useState(false);
  const saidRef = useRef<HTMLParagraphElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const peopleRef = useRef<HTMLHeadingElement>(null);
  const differs = job.items_total !== job.contract_amount;
  const orgRef = useOrgNow();
  const rows = useRows();
  // CON-7U: the days, read once for "Needs you today" and the row (not an undone job).
  const days = useDailyDays(job.id, !undone);
  const [ask, setAsk] = useState<Ask>(null);
  // The preview with {} (AM-551 A): invoiced, left (not an undone job).
  const [previewRound, setPreviewRound] = useState(0);
  const preview = useJobPreview(job.id, !undone, previewRound);
  const link = useLinkCopy(job.foreman);
  const invoice = useInvoiceParam();
  const navigate = useNavigate();

  const take = (next: Job) => {
    pj.setJob(next);
    if (next.status !== job.status || next.project_status !== job.project_status) onProject();
  };
  // F-12: after a write, the focus goes to the sentence that says what
  // happened, or to the job's heading when nothing is said.
  const announce = (words: string | null, alert = false) => {
    setSaid(words ? { words, alert } : null);
    focusLater(() => (words ? saidRef.current : titleRef.current));
  };
  const clear = () => setSaid(null);
  // CON-6O: after a daily report is saved, the job is read again (reported to
  // date, the counts); an answer for another business does nothing.
  const rereadJob = async () => {
    const org = orgRef.current;
    const again: Res = await readJob(job.id);
    if (again === null || orgRef.current !== org) return;
    if (again?.status === 200 && isJob(again.data)) take(again.data as Job);
  };
  // F-3: the job is not in the state the screen showed: shown as the server
  // holds it now, with the server's words.
  const onState = (next: Job | null, words: string) => {
    if (next) take(next);
    setEditing(false);
    pj.setCloseOpen(false);
    announce(words, true);
  };

  // ── Needs you today (open job only) ──
  const lines: Line[] = [];
  const workReady = open && preview.kind === 'preview' && !isZero(preview.preview.proposed_total);
  const drafts = open && preview.kind === 'preview' ? preview.preview.earlier.filter((e) => e.state === 'draft') : [];
  // con7u_review F-5 (AM-556 F): one blue button always: "Make invoice", else "Open", else the first line's.
  const firstBlue = !workReady && drafts.length === 0;
  const missing = open ? missingLine(days.value, job) : null;
  if (missing) {
    lines.push({
      key: 'missing',
      words: missing.words,
      button: (
        <SecondButton
          words={T_FILL_IN}
          blue={firstBlue}
          onPress={() => {
            rows.open('reports', false);
            if (missing.day) setAsk((a) => ({ day: missing.day!, n: (a?.n ?? 0) + 1 }));
          }}
        />
      ),
    });
  }
  // AM-555 B 1: a progress invoice of the job that is a draft (the server's
  // list, a deleted one never in it). One: "Open" opens it in the books; two
  // or more: "Open" opens the row "Invoices". "Open" is blue only when there
  // is no "Make invoice".
  if (drafts.length > 0) {
    const one = drafts.length === 1 ? drafts[0] : null;
    const press = () => {
      if (one?.invoice_id) navigate(invoicePath(one.invoice_id));
      else rows.open('invoices', false);
    };
    lines.push({
      key: 'draft',
      words: one ? T.draftWaits(one.number) : T.draftsWait(drafts.length),
      button: workReady ? (
        <SecondButton words={T.T_OPEN_DRAFT} onPress={press} />
      ) : (
        <button type="button" className={buttonCls} onClick={press}>
          {T.T_OPEN_DRAFT}
        </button>
      ),
    });
  }
  // AM-550 C 2: the work proposed now, above 0 (the server's proposed_total).
  if (workReady && preview.kind === 'preview') {
    lines.push({
      key: 'work',
      words: T.workReady(money(preview.preview.proposed_total)),
      button: (
        <button type="button" className={buttonCls} onClick={() => invoice.open(null)}>
          {T.T_MAKE_INVOICE}
        </button>
      ),
    });
  }
  // AM-553 B 3: "none" or "new" on an open job; the link is never read before a press.
  if (open && job.foreman && (job.foreman_link === 'none' || job.foreman_link === 'new')) {
    // AM-556 C 2: "E-mail the link" when he has an address, else "Copy link".
    const blue = firstBlue && lines.length === 0;
    const button = job.foreman.email ? (
      <SecondButton words={T_EMAIL_LINK} busy={link.busy} blue={blue} onPress={() => void link.email()} />
    ) : (
      <SecondButton words={T_COPY_LINK} busy={link.busy} blue={blue} onPress={() => void link.copy()} />
    );
    lines.push({ key: 'link', words: T.sendTheLink(firstName(job.foreman.full_name)), button });
  }

  const counts = (days.value.kind === 'days' ? days.value.pages[days.value.pages.length - 1].reports : null) ?? job.reports ?? null;

  return (
    <Answered.Provider value={pj.answered}>
      <section aria-labelledby={JOB_TITLE_ID} className="mt-2">
        <div>
          <h1 id={JOB_TITLE_ID} ref={titleRef} tabIndex={-1} className="break-words text-[28px] font-semibold leading-tight tracking-[-0.025em] text-gray-900 focus:outline-none">
            {job.job_name}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="min-w-0 break-words text-base text-gray-800">{T.jobLine(job.job_number, job.client_name)}</span>
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-800">{T.STATE_WORDS[job.status] ?? job.status}</span>
          </div>
          {undone && (
            <p className="mt-3 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-800">
              {T.T_UNDONE}{' '}
              <Link to={estimatePath(job.estimate_id)} className={linkCls}>
                {T.T_OPEN_ESTIMATE}
              </Link>
            </p>
          )}
          {said && (
            <p ref={saidRef} tabIndex={-1} role={said.alert ? 'alert' : 'status'} className="mt-4 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-900 focus:outline-none">
              {said.words}
            </p>
          )}
        </div>

        <NeedsYou lines={lines} after={<LinkSaid said={link.said} byHand={link.byHand} />} />
        <Figures job={job} preview={undone ? { kind: 'failed' } : preview} />

        <Card className="mt-5">
          {!undone && (
            <Row k="reports" rows={rows} title={T_DAILY_REPORTS} fact={counts ? T.reportsFact(counts.sent, counts.no_work, counts.missing) : null}>
              {/* CON-6O (AM-542 D): the daily reports (not an undone job). */}
              <DailyReports job={job} days={days} ask={ask} onJobChanged={() => void rereadJob()} />
            </Row>
          )}
          {!undone && (
            <Row k="invoices" rows={rows} title={T.T_ROW_INVOICES} fact={invoicesFact(preview)}>
              {/* CON-7U (AM-551 B): the job's progress invoices and "Make invoice". */}
              <JobInvoices preview={preview} onRetry={() => setPreviewRound((r) => r + 1)} onChanged={() => setPreviewRound((r) => r + 1)} />
            </Row>
          )}
          <Row k="crew" rows={rows} title={T.T_ROW_CREW} fact={job.foreman?.full_name ?? T.T_NO_FOREMAN}>
            <People
              job={job}
              open={open}
              editing={editing}
              onEditing={setEditing}
              headingRef={peopleRef}
              onJob={take}
              onClear={clear}
              onAnnounce={announce}
              onState={onState}
              onOffer={setOffer}
              today={today}
            />
            {open && <Email job={job} offer={offer} onOffer={setOffer} onJob={take} onState={onState} />}
          </Row>
          <Row k="work" rows={rows} title={T.T_ROW_WORK} fact={T.itemsFact(job.items.length, job.client_po)}>
            <RowPart>
              <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
                <Detail term={T.T_CLIENT}>{job.client_name || T.T_NONE}</Detail>
                <Detail term={T.T_SITE}>{job.site_address || T.T_NONE}</Detail>
                <Detail term={T.T_ESTIMATE}>
                  <Link to={`${estimatePath(job.estimate_id)}?v=${job.version_no}`} className={linkCls}>
                    {T.estimateVersion(job.estimate_number, job.version_no)}
                  </Link>
                </Detail>
                {differs ? (
                  <>
                    <Detail term={`${T.T_CONTRACT} · ${T.T_ACCEPTED_AMOUNT}`}>{money(job.contract_amount)}</Detail>
                    <Detail term={`${T.T_CONTRACT} · ${T.T_ITEMS_SUM}`}>{money(job.items_total)}</Detail>
                  </>
                ) : (
                  <Detail term={T.T_CONTRACT}>{money(job.contract_amount)}</Detail>
                )}
                <Detail term={T.T_HOLDBACK}>{T.percentWords(job.holdback_percent)}</Detail>
                <Detail term={T.T_DAYS_TO_PAY}>{String(job.payment_days)}</Detail>
                <Detail term={T.T_PO_NUMBER}>{job.client_po || T.T_NONE}</Detail>
              </dl>
              {/* F-14: how and when the client accepted, and the note the foreman got. */}
              {job.acceptance_date && <p className="mt-3 text-sm text-gray-800">{T.acceptedBy(job.acceptance_kind, longDay(job.acceptance_date))}</p>}
              {job.note && (
                <dl className="mt-3">
                  <Detail term={T.T_JOB_NOTE}>
                    <span className="whitespace-pre-line">{job.note}</span>
                  </Detail>
                </dl>
              )}
            </RowPart>
            <Items job={job} />
            <PaperOfJob job={job} undone={undone} onJob={take} onState={onState} />
            {/* AM-555 B 7: "Close the job", "Edit the project" and "Undo the
                acceptance" in one place at the end, without a card of their own.
                The same place for an undone job, so the undo's words stay. */}
            <RowPart className={undone ? '' : 'border-t border-gray-200 pt-4'}>
              <div className="flex flex-wrap items-center gap-3">
                {!undone && (
                  <Closing
                    job={job}
                    pj={pj}
                    today={today}
                    onJob={take}
                    onClear={clear}
                    onAnnounce={announce}
                    onState={onState}
                    onChangePeople={() => {
                      pj.setCloseOpen(false);
                      setEditing(true);
                      rows.open('crew', false);
                      focusLater(() => peopleRef.current);
                    }}
                  />
                )}
                {!undone && parts?.edit}
                <JobUndo pj={pj} onProject={onProject} bare />
              </div>
            </RowPart>
          </Row>
          <Row k="costs" rows={rows} title={T.T_ROW_COSTS} fact={parts?.costsFact ?? null}>
            {parts?.costs}
          </Row>
        </Card>
      </section>
    </Answered.Provider>
  );
};

type Announce = (words: string | null, alert?: boolean) => void;
type OnState = (job: Job | null, words: string) => void;

// ── People and dates ─────────────────────────────────────────────────────────
// F-14: a phone as the setup shows it (604-555-0177); the link dials the stored number.
// none: what stands for nobody (AM-527 E: "You" for the superintendent and the
// project manager).
const PersonLine: FC<{ person: JobPerson | null; none?: string }> = ({ person, none = T.T_NONE }) => {
  if (!person) return <>{none}</>;
  return (
    <span className="flex flex-col">
      <span>{person.full_name}</span>
      {person.phone && (
        <a href={`tel:${person.phone}`} className={`${linkCls} w-fit`}>
          {showPhone(person.phone)}
        </a>
      )}
      {person.email && (
        <a href={`mailto:${person.email}`} className={`${linkCls} w-fit break-all`}>
          {person.email}
        </a>
      )}
    </span>
  );
};

const valuesOf = (job: Job): PeopleValues & { po: string } => ({
  start: job.start_date ?? '',
  finish: job.finish_date ?? '',
  crewId: job.crew?.id ?? '',
  foremanId: job.foreman?.id ?? '',
  superId: job.superintendent?.id ?? '',
  pmId: job.project_manager?.id ?? '',
  po: job.client_po ?? '',
});

// What the schedule goes by: with one of these the form says what it saw.
const SCHEDULED = ['crew_id', 'foreman_id', 'start_date', 'finish_date'] as const;
// Someone changed the job while the form was open: what he chose stays, the
// rest is as it is now. A crew is chosen with its foreman.
const onTopOf = (v: ReturnType<typeof valuesOf>, before: ReturnType<typeof valuesOf>, now: ReturnType<typeof valuesOf>) => {
  const out = { ...now };
  for (const key of Object.keys(now) as (keyof typeof now)[]) if (v[key] !== before[key]) out[key] = v[key];
  if (v.crewId !== before.crewId) out.foremanId = v.foremanId;
  else if (now.crewId !== before.crewId) out.foremanId = now.foremanId;
  return out;
};

const PATCH_FIELDS = ['crew_id', 'foreman_id', 'superintendent_id', 'project_manager_id', 'start_date', 'finish_date', 'client_po'];

const People: FC<{
  job: Job;
  open: boolean;
  editing: boolean;
  onEditing: (on: boolean) => void;
  headingRef: RefObject<HTMLHeadingElement>;
  onJob: (job: Job) => void;
  onClear: () => void;
  onAnnounce: Announce;
  onState: OnState;
  onOffer: (p: JobPerson | null) => void;
  today: string | null;
}> = ({ job, open, editing, onEditing, headingRef, onJob, onClear, onAnnounce, onState, onOffer, today }) => {
  const changeRef = useRef<HTMLButtonElement>(null);
  return (
    <RowPart>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 ref={headingRef} tabIndex={-1} className="text-base font-semibold text-gray-900 focus:outline-none">
          {T.T_PEOPLE}
        </h3>
        {open && !editing && (
          <button
            ref={changeRef}
            type="button"
            className={button2Cls}
            onClick={() => {
              onClear();
              onEditing(true);
            }}
          >
            {T.T_CHANGE}
          </button>
        )}
      </div>
      {editing && open ? (
        <ChangeForm
          job={job}
          today={today}
          onJob={onJob}
          onDone={(next, words, alert, offer) => {
            onEditing(false);
            if (next) onJob(next);
            onOffer(offer);
            onAnnounce(words, alert);
          }}
          onState={onState}
          onCancel={() => {
            onEditing(false);
            focusLater(() => changeRef.current);
          }}
        />
      ) : (
        <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <Detail term={T.T_CREW}>{job.crew?.name ?? T.T_NONE}</Detail>
          <Detail term={T.T_FOREMAN}>
            <PersonLine person={job.foreman} />
            {/* CON-6O (AM-542 D 5): the foreman's link, at his name, for an open job. */}
            {open && job.foreman && <ForemanLink person={job.foreman} />}
          </Detail>
          <Detail term={T.T_SUPERINTENDENT}>
            <PersonLine person={job.superintendent} none={T.T_YOU} />
          </Detail>
          <Detail term={T.T_PROJECT_MANAGER}>
            <PersonLine person={job.project_manager} none={T.T_YOU} />
          </Detail>
          <Detail term={T.T_START}>{longDay(job.start_date)}</Detail>
          <Detail term={T.T_FINISH}>{job.finish_date ? longDay(job.finish_date) : T.T_NONE}</Detail>
        </dl>
      )}
    </RowPart>
  );
};

const ChangeForm: FC<{
  job: Job;
  today: string | null;
  onJob: (job: Job) => void;
  onDone: (job: Job | null, words: string | null, alert: boolean, offer: JobPerson | null) => void;
  onState: OnState;
  onCancel: () => void;
}> = ({ job: opened, today, onJob, onDone, onState, onCancel }) => {
  const lists = useJobLists(true);
  // The job as it was when he opened the form, or as he was shown it after
  // "Someone changed this" (AM-591 A 8): never as another read brought it.
  const [job, setBase] = useState(opened);
  const [moved, setMoved] = useState<{ words: string; now: string | null } | null>(null);
  const movedRef = useRef<HTMLDivElement>(null);
  const before = valuesOf(job);
  const [v, setV] = useState(before);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const { busy, write } = useWrite(job.id);
  const formRef = useFocusFirstError(fields);

  const bodyOf = (): PatchBody => {
    const body: PatchBody = {};
    const idOrNull = (s: string) => (s ? s : null);
    if (v.crewId !== before.crewId) body.crew_id = idOrNull(v.crewId);
    // A new crew empties the foreman (PeopleFields): that is a change too.
    if (v.foremanId !== before.foremanId) body.foreman_id = idOrNull(v.foremanId);
    if (v.superId !== before.superId) body.superintendent_id = idOrNull(v.superId);
    if (v.pmId !== before.pmId) body.project_manager_id = idOrNull(v.pmId);
    if (v.start !== before.start) body.start_date = idOrNull(v.start);
    if (v.finish !== before.finish) body.finish_date = idOrNull(v.finish);
    if (v.po.trim() !== before.po) body.client_po = v.po.trim();
    return body;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    // A cleared Start is said at the field before anything is sent (AM-520 A).
    if (!v.start) {
      setFields({ start_date: T.T_START_NEEDED });
      setBanner(null);
      return;
    }
    const body = bodyOf();
    if (!Object.keys(body).length) {
      onCancel();
      return;
    }
    if (job.seen && SCHEDULED.some((k) => k in body)) body.seen = job.seen;
    setFields({});
    setBanner(null);
    setMoved(null);
    const after = await write(() => patchJob(job.id, body));
    if (after === 'busy' || after === null) return;
    if (after.kind === 'job') {
      const foremanNow = after.job.foreman;
      const newForeman = 'foreman_id' in body && foremanNow && foremanNow.id !== job.foreman?.id ? foremanNow : null;
      onDone(after.job, T.T_CHANGED, false, newForeman);
      return;
    }
    if (after.kind === 'reread') {
      onDone(after.job, T.T_ACTION_LOST, true, null);
      return;
    }
    if (after.kind === 'unread') {
      setBanner(T.T_ACTION_CHECK_FAILED);
      return;
    }
    if (after.state) {
      onState(after.job, detailOf(after.res) ?? T.T_CHANGE_FAILED);
      return;
    }
    if (codeOf(after.res) === MOVED_ON) {
      const now = after.job;
      if (now && now.status !== 'open') {
        onState(now, wasClosed([now.job_name]));
        return;
      }
      const words = detailOf(after.res) ?? T.T_CHANGE_FAILED;
      const rows: unknown = after.res?.data?.jobs;
      const seen = Array.isArray(rows) ? (rows as { id: string; seen?: string }[]).find((j) => j.id === job.id)?.seen : undefined;
      // Not read again: he was not shown it, and the form stays on what it was.
      if (now && seen) {
        setV((prev) => onTopOf(prev, before, valuesOf(now)));
        setBase({ ...now, seen });
        onJob(now);
      }
      setMoved({ words, now: now && nowWords(jobDays(now, now.finish_date, today ?? now.start_date), [now.crew?.name ?? '', now.foreman?.full_name ?? '']) });
      focusLater(() => movedRef.current);
      return;
    }
    const { at, rest } = fieldProblems(after.res, PATCH_FIELDS);
    setFields(at);
    setBanner(rest ?? (Object.keys(at).length ? null : T.T_CHANGE_FAILED));
  };

  return (
    <form ref={formRef} noValidate className="mt-4 space-y-4" aria-label={T.T_CHANGE_TITLE} onSubmit={(e) => void submit(e)}>
      {moved && (
        <div ref={movedRef} tabIndex={-1} className="focus:outline-none">
          <Banner text={moved.words} className="" />
          {moved.now && <p className="mt-2 break-words text-base font-semibold text-gray-900">{moved.now}</p>}
        </div>
      )}
      <PeopleFields
        v={v}
        onChange={(next) => !busy && setV((prev) => ({ ...prev, ...next }))}
        lists={lists}
        fields={fields}
        busy={busy}
        crewBrings="nobody"
        startRequired
        keep={{ crew: job.crew, foreman: job.foreman, superintendent: job.superintendent, projectManager: job.project_manager }}
      />
      <Field label={T.T_PO_NUMBER} error={fields.client_po}>
        {(p) => <input {...p} type="text" maxLength={64} className={`${fieldCls} sm:max-w-xs`} value={v.po} aria-disabled={busy} onChange={(e) => !busy && setV((prev) => ({ ...prev, po: e.target.value }))} />}
      </Field>
      {lists.error && <Banner text={T.T_LISTS_FAILED} />}
      <Banner text={banner} className="" />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={buttonCls} aria-disabled={busy}>
          {busy ? T.T_SAVING : T.T_SAVE}
        </button>
        <button type="button" className={button2Cls} aria-disabled={busy} onClick={() => !busy && onCancel()}>
          {T.T_CANCEL}
        </button>
      </div>
    </form>
  );
};

// ── The e-mail (an open job only: F-6) ───────────────────────────────────────
const Email: FC<{ job: Job; offer: JobPerson | null; onOffer: (p: JobPerson | null) => void; onJob: (job: Job) => void; onState: OnState }> = ({
  job,
  offer,
  onOffer,
  onJob,
  onState,
}) => {
  const { busy, write } = useWrite(job.id);
  const [answer, setAnswer] = useState<{ words: string; bad: boolean } | null>(null);
  const foreman = job.foreman;
  const words = emailWords(
    foreman?.id ?? '',
    foreman ? [{ id: foreman.id, full_name: foreman.full_name, email: foreman.email } as never] : [],
    [],
    [job.superintendent, job.project_manager],
  ).words;

  const send = async () => {
    if (busy) return;
    setAnswer(null);
    const after = await write(() => emailJob(job.id));
    if (after === 'busy' || after === null) return;
    onOffer(null);
    if (after.kind === 'job') {
      onJob(after.job);
      const email = after.extra.email as EmailAnswer | undefined;
      setAnswer({ words: email?.detail ?? T.T_EMAIL_FAILED, bad: email?.status !== 'sending' });
      return;
    }
    if (after.kind === 'reread' || after.kind === 'unread') {
      if (after.kind === 'reread') onJob(after.job);
      setAnswer({ words: T.T_EMAIL_LOST, bad: true });
      return;
    }
    if (after.state) {
      onState(after.job, detailOf(after.res) ?? T.T_EMAIL_FAILED);
      return;
    }
    setAnswer({ words: detailOf(after.res) ?? T.T_EMAIL_FAILED, bad: true });
  };

  return (
    <RowPart>
      <h3 className="text-base font-semibold text-gray-900">{T.T_EMAIL}</h3>
      <div className="mt-2 space-y-1 text-sm text-gray-700">
        {words.map((w) => (
          <p key={w}>{w}</p>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {offer && (
          <button type="button" className={buttonCls} aria-disabled={busy} onClick={() => void send()}>
            {busy ? T.T_SENDING : T.sendTo(offer.full_name)}
          </button>
        )}
        {/* AM-555 B 9: "Send the job by e-mail" is the second kind of button. */}
        <button type="button" className={button2Cls} aria-disabled={busy} onClick={() => void send()}>
          {busy && !offer ? T.T_SENDING : T.T_SEND_EMAIL}
        </button>
      </div>
      {answer && (
        <p role={answer.bad ? 'alert' : 'status'} className={`mt-3 text-sm ${answer.bad ? 'text-red-700' : 'text-green-800'}`}>
          {answer.words}
        </p>
      )}
    </RowPart>
  );
};

// ── The paper ────────────────────────────────────────────────────────────────
const PaperOfJob: FC<{ job: Job; undone: boolean; onJob: (job: Job) => void; onState: OnState }> = ({ job, undone, onJob, onState }) => {
  const orgRef = useOrgNow();
  const answered = useContext(Answered);
  const [opening, setOpening] = useState(false);
  const [openWords, setOpenWords] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const readAgain = async (): Promise<Job | null | 'gone'> => {
    const org = orgRef.current;
    const again: Res = await readJob(job.id);
    if (again === null || orgRef.current !== org) return 'gone';
    return again?.status === 200 && isJob(again.data) ? (again.data as Job) : null;
  };
  const reread = async () => {
    const again = await readAgain();
    if (again && again !== 'gone') onJob(again);
  };
  const { paper, choose, takeOff } = usePaper(job.id, () => {
    setAdding(false);
    void reread();
  });
  const file = job.acceptance_file;
  const older = Math.max(0, job.acceptance_files_count - 1);

  const openIt = async () => {
    if (opening) return;
    const org = orgRef.current;
    setOpening(true);
    setOpenWords(null);
    const opened = await openAcceptanceFile(job.id, () => orgRef.current === org);
    if (opened === null) return;
    setOpening(false);
    if (!opened.ok) setOpenWords(opened.detail ?? T.T_OPEN_FAILED);
  };

  useEffect(() => {
    // An answer about the job's paper (F-2); a lost one reads the job again;
    // a refusal naming the job's state reads it again and keeps the words (F-3).
    if (paper.state === 'kept' || paper.state === 'refused' || paper.state === 'lost') answered();
    if (paper.state === 'lost') void reread();
    if (paper.state === 'refused' && paper.code && STATE_CODES.includes(paper.code)) {
      const words = paper.words;
      void readAgain().then((again) => {
        if (again === 'gone') return;
        setAdding(false);
        onState(again, words);
      });
    }
    // reread reads this job only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paper]);

  return (
    <RowPart>
      <h3 className="text-base font-semibold text-gray-900">{T.T_PAPER}</h3>
      {file ? (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="min-w-0 break-all text-sm text-gray-900">{file.shown_name}</span>
          <button type="button" className={button2Cls} aria-disabled={opening} onClick={() => void openIt()}>
            {opening ? T.T_OPENING_PAPER : T.T_VIEW}
          </button>
          {!undone && !adding && (
            <button type="button" className={button2Cls} onClick={() => setAdding(true)}>
              {T.T_REPLACE}
            </button>
          )}
        </div>
      ) : (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="text-sm text-gray-700">{T.T_NO_PAPER}</span>
          {!undone && !adding && (
            <button type="button" className={button2Cls} onClick={() => setAdding(true)}>
              {T.T_ADD}
            </button>
          )}
        </div>
      )}
      {older > 0 && <p className="mt-1 text-sm text-gray-700">{T.olderKept(older)}</p>}
      {openWords && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {openWords}
        </p>
      )}
      {adding && !undone && (
        <div className="mt-3">
          <PaperPicker
            label={T.T_CHOOSE_FILE}
            paper={paper.state === 'kept' ? { state: 'none' } : paper}
            onChoose={(f) => void choose(f)}
            onTakeOff={paper.state === 'sending' ? undefined : takeOff}
            hint={T.T_PAPER_HINT}
          />
          <button type="button" className={`${button2Cls} mt-2`} onClick={() => setAdding(false)}>
            {T.T_CANCEL}
          </button>
        </div>
      )}
    </RowPart>
  );
};

// ── Items and their planned costs ────────────────────────────────────────────
const COSTS = ['crew_cost', 'equipment_cost', 'material_cost', 'subcontractor_cost', 'item_cost'] as const;
const qty = (q: string, unit: string) => `${Number(q).toLocaleString('en-CA', { maximumFractionDigits: 3 })} ${unit}`.trim();

// AM-555 B 7: the items with what the client sees (Item, Quantity, Reported to
// date, Unit price, Total); the hours and the planned costs behind "Show
// planned costs", with the words that they stay with you. On a phone an item
// is its name, "400 m2 × $156.85" with the total at the right, and "Reported 40 m2".
const Items: FC<{ job: Job }> = ({ job }) => {
  const [costsOpen, setCostsOpen] = useState(false);
  const costsId = useId();
  const reported = (i: Job['items'][number]) => (i.reported_to_date === undefined ? '' : qty(i.reported_to_date, i.unit));
  return (
    <RowPart>
      <h3 className="text-base font-semibold text-gray-900">{T.T_ITEMS}</h3>
      <div className="mt-3 hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-200 text-left text-xs text-gray-600">
              <th className="py-2 pr-3 font-medium">{T.T_ITEM}</th>
              <th className="py-2 pr-3 text-right font-medium">{T.T_QUANTITY}</th>
              <th className="py-2 pr-3 text-right font-medium">{T_REPORTED}</th>
              <th className="py-2 pr-3 text-right font-medium">{T.T_UNIT_PRICE}</th>
              <th className="py-2 pr-3 text-right font-medium">{T.T_TOTAL}</th>
            </tr>
          </thead>
          <tbody>
            {job.items.map((i) => (
              <tr key={i.position} className="border-b border-gray-100 align-top">
                <td className="max-w-xs break-words py-2 pr-3 text-gray-900">{i.description}</td>
                <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{qty(i.quantity, i.unit)}</td>
                <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{reported(i)}</td>
                <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{money(i.unit_price)}</td>
                <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{money(i.item_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="mt-2 divide-y divide-gray-100 md:hidden">
        {job.items.map((i) => (
          <li key={i.position} className="py-2.5">
            <p className="break-words text-sm font-medium text-gray-900">{i.description}</p>
            <p className="mt-0.5 flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 tabular-nums text-gray-700">{T.quantityTimesPrice(qty(i.quantity, i.unit), money(i.unit_price))}</span>
              <span className="shrink-0 whitespace-nowrap font-medium tabular-nums text-gray-900">{money(i.item_total)}</span>
            </p>
            {i.reported_to_date !== undefined && <p className="mt-0.5 text-sm tabular-nums text-gray-600">{T.reportedLine(reported(i))}</p>}
          </li>
        ))}
      </ul>
      <button
        type="button"
        aria-expanded={costsOpen}
        aria-controls={costsId}
        className="mt-3 min-h-11 text-sm font-medium text-[var(--color-primary)] underline underline-offset-2"
        onClick={() => setCostsOpen((o) => !o)}
      >
        {costsOpen ? T.T_HIDE_COSTS : T.T_SHOW_COSTS}
      </button>
      <div id={costsId} hidden={!costsOpen}>
        <p className="mt-1 text-sm text-gray-700">{T.T_COSTS_PRIVATE}</p>
        <div className="mt-3 hidden overflow-x-auto md:block">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 text-left text-xs text-gray-600">
                <th className="py-2 pr-3 font-medium">{T.T_ITEM}</th>
                <th className="py-2 pr-3 text-right font-medium">{T.T_CREW_HOURS}</th>
                {COSTS.map((c) => (
                  <th key={c} className="py-2 pr-3 text-right font-medium">
                    {T.COST_WORDS[c]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {job.items.map((i) => (
                <tr key={i.position} className="border-b border-gray-100 align-top">
                  <td className="max-w-xs break-words py-2 pr-3 text-gray-900">{i.description}</td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{i.crew_hours}</td>
                  {COSTS.map((c) => (
                    <td key={c} className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">
                      {money(i[c])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="mt-2 divide-y divide-gray-100 md:hidden">
          {job.items.map((i) => (
            <li key={i.position} className="py-2.5">
              <p className="break-words text-sm font-medium text-gray-900">{i.description}</p>
              <dl className="mt-1 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                <dt className="text-gray-600">{T.T_CREW_HOURS}</dt>
                <dd className="text-right tabular-nums">{i.crew_hours}</dd>
                {COSTS.map((c) => (
                  <div key={c} className="contents">
                    <dt className="text-gray-600">{`${T.T_PLANNED_COST} · ${T.COST_WORDS[c]}`}</dt>
                    <dd className="text-right tabular-nums">{money(i[c])}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      </div>
    </RowPart>
  );
};

// ── Close, closed, reopen ────────────────────────────────────────────────────
export const CLOSE_PART_ID = 'job-close';
const CLOSE_FIELDS = ['reason', 'closed_on', 'note'];

const Closing: FC<{
  job: Job;
  pj: ProjectJob;
  today: string | null;
  onJob: (job: Job) => void;
  onClear: () => void;
  onAnnounce: Announce;
  onState: OnState;
  onChangePeople: () => void;
}> = ({ job, pj, today, onJob, onClear, onAnnounce, onState, onChangePeople }) => {
  const reopen = useWrite(job.id);
  const [reopenWords, setReopenWords] = useState<string | null>(null);
  const openRef = useRef<HTMLButtonElement>(null);

  if (job.status === 'closed') {
    const c = job.closing;
    const doReopen = async () => {
      if (reopen.busy) return;
      setReopenWords(null);
      const after = await reopen.write(() => reopenJob(job.id));
      if (after === 'busy' || after === null) return;
      if (after.kind === 'job') {
        onJob(after.job);
        onAnnounce(null);
        return;
      }
      if (after.kind === 'reread') {
        onJob(after.job);
        onAnnounce(T.T_ACTION_LOST, true);
        return;
      }
      if (after.kind === 'refused' && after.state) {
        onState(after.job, detailOf(after.res) ?? T.T_REOPEN_FAILED);
        return;
      }
      setReopenWords(after.kind === 'unread' ? T.T_ACTION_CHECK_FAILED : detailOf(after.res) ?? T.T_REOPEN_FAILED);
    };
    return (
      <div className="basis-full">
        <p className="text-sm font-medium text-gray-900">{T.closedWords(c?.reason ?? null, longDay(c?.closed_on ?? ''))}</p>
        {c?.note && <p className="mt-1 whitespace-pre-line break-words text-sm text-gray-700">{c.note}</p>}
        <button type="button" className={`${button2Cls} mt-3`} aria-disabled={reopen.busy} onClick={() => void doReopen()}>
          {T.T_REOPEN}
        </button>
        {reopenWords && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {reopenWords}
          </p>
        )}
      </div>
    );
  }
  // F-4: the close day runs from the start to today; a start after today
  // leaves no day, so the way on is said instead of a form.
  const startsLater = !!today && !!job.start_date && job.start_date > today;
  return (
    <div id={CLOSE_PART_ID} tabIndex={-1} className={`${pj.closeOpen ? 'basis-full ' : ''}focus:outline-none`}>
      {pj.closeOpen && startsLater ? (
        <StartsLater
          day={longDay(job.start_date)}
          onChange={onChangePeople}
          onCancel={() => {
            pj.setCloseOpen(false);
            focusLater(() => openRef.current);
          }}
        />
      ) : pj.closeOpen ? (
        <CloseForm
          job={job}
          today={today}
          onDone={(next, words) => {
            pj.setCloseOpen(false);
            if (next) onJob(next);
            onAnnounce(words, !!words);
          }}
          onState={onState}
          onCancel={() => {
            pj.setCloseOpen(false);
            focusLater(() => openRef.current);
          }}
        />
      ) : (
        <button
          ref={openRef}
          type="button"
          className={button2Cls}
          onClick={() => {
            onClear();
            pj.setCloseOpen(true);
          }}
        >
          {T.T_CLOSE_JOB}
        </button>
      )}
    </div>
  );
};

const StartsLater: FC<{ day: string; onChange: () => void; onCancel: () => void }> = ({ day, onChange, onCancel }) => {
  const ref = useRef<HTMLParagraphElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div className="space-y-3">
      <p ref={ref} tabIndex={-1} role="alert" className="text-sm text-gray-900 focus:outline-none">
        {T.startsLater(day)}
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={buttonCls} onClick={onChange}>
          {T.T_CHANGE}
        </button>
        <button type="button" className={button2Cls} onClick={onCancel}>
          {T.T_CANCEL}
        </button>
      </div>
    </div>
  );
};

const CloseForm: FC<{ job: Job; today: string | null; onDone: (job: Job | null, words: string | null) => void; onState: OnState; onCancel: () => void }> = ({
  job,
  today,
  onDone,
  onState,
  onCancel,
}) => {
  const titleId = useId();
  const [reason, setReason] = useState<CloseReason | ''>('');
  const [day, setDay] = useState(today ?? '');
  const [note, setNote] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [banner, setBanner] = useState<string | null>(null);
  const [open, setOpen] = useState<{ items: OpenItem[]; words: string } | null>(null);
  const { busy, write } = useWrite(job.id);
  const formRef = useFocusFirstError(fields);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);

  const submit = async (confirm: boolean) => {
    if (busy) return;
    setFields({});
    setBanner(null);
    if (!confirm) setOpen(null);
    const body: CloseBody = { ...(reason ? { reason } : {}), ...(day ? { closed_on: day } : {}), ...(note ? { note } : {}), ...(confirm ? { confirm_open: true } : {}) };
    const after = await write(() => closeJob(job.id, body));
    if (after === 'busy' || after === null) return;
    if (after.kind === 'job') {
      onDone(after.job, null);
      return;
    }
    if (after.kind === 'reread') {
      onDone(after.job, T.T_ACTION_LOST);
      return;
    }
    if (after.kind === 'unread') {
      setBanner(T.T_ACTION_CHECK_FAILED);
      return;
    }
    if (after.state) {
      onState(after.job, detailOf(after.res) ?? T.T_CLOSE_FAILED);
      return;
    }
    if (codeOf(after.res) === 'open_items' && Array.isArray(after.res?.data?.open)) {
      setOpen({ items: after.res!.data.open as OpenItem[], words: detailOf(after.res) ?? '' });
      return;
    }
    const { at, rest } = fieldProblems(after.res, CLOSE_FIELDS);
    setFields(at);
    setBanner(rest ?? (Object.keys(at).length ? null : T.T_CLOSE_FAILED));
  };

  return (
    <form ref={formRef} noValidate aria-labelledby={titleId} className="space-y-4" onSubmit={(e) => {
      e.preventDefault();
      void submit(false);
    }}>
      <h3 id={titleId} ref={headingRef} tabIndex={-1} className="text-base font-semibold text-gray-900 focus:outline-none">
        {T.T_CLOSE_JOB}
      </h3>
      {/* F-5: the radios carry the error, so the first one takes the focus. */}
      <div role="radiogroup" aria-label={T.T_WHY}>
        <div className="flex flex-wrap gap-2">
          {(['finished', 'cancelled'] as const).map((r) => (
            <label key={r} className="flex min-h-11 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900">
              <input
                type="radio"
                name={`${titleId}-reason`}
                value={r}
                checked={reason === r}
                aria-invalid={fields.reason ? true : undefined}
                aria-describedby={fields.reason ? `${titleId}-reason-error` : undefined}
                onChange={() => !busy && setReason(r)}
              />
              {T.REASON_WORDS[r]}
            </label>
          ))}
        </div>
        {fields.reason && (
          <p id={`${titleId}-reason-error`} className="mt-1 text-xs text-red-600">
            {fields.reason}
          </p>
        )}
      </div>
      <Field label={T.T_CLOSE_DAY} error={fields.closed_on}>
        {(p) => <input {...p} type="date" className={`${fieldCls} sm:max-w-xs`} value={day} min={job.start_date} max={today ?? undefined} aria-disabled={busy} onChange={(e) => !busy && setDay(e.target.value)} />}
      </Field>
      <Field label={T.T_CLOSE_NOTE} error={fields.note} hint={T.noteCount(note.length)}>
        {(p) => <textarea {...p} rows={3} maxLength={300} className={fieldCls} value={note} aria-disabled={busy} onChange={(e) => !busy && setNote(e.target.value)} />}
      </Field>
      {open && (
        <div className="rounded-lg bg-amber-50 p-3">
          <div role="alert">
            <p className="text-sm text-amber-900">{open.words}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-900">
              {open.items.map((i) => (
                <li key={i.code}>{T.openItemWords(i)}</li>
              ))}
            </ul>
          </div>
          <button type="button" className={`${buttonCls} mt-3`} aria-disabled={busy} onClick={() => void submit(true)}>
            {T.T_CLOSE_ANYWAY}
          </button>
        </div>
      )}
      <Banner text={banner} className="" />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={open ? button2Cls : buttonCls} aria-disabled={busy}>
          {busy ? T.T_CLOSING : T.T_CLOSE_JOB}
        </button>
        <button type="button" className={button2Cls} aria-disabled={busy} onClick={() => !busy && onCancel()}>
          {T.T_CANCEL}
        </button>
      </div>
    </form>
  );
};

// ── Undo the acceptance (at the end of the page, quiet) ──────────────────────
// bare (AM-555 B 7, the job's page): no frame of its own; its button stands
// beside "Close the job" and "Edit the project", its words on a line of their own.
export const JobUndo: FC<{ pj: ProjectJob; onProject: () => void; bare?: boolean }> = ({ pj, onProject, bare = false }) => {
  const job = pj.job;
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [carries, setCarries] = useState<{ words: string; found: string[] } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const saidRef = useRef<HTMLParagraphElement>(null);
  const { busy, write } = useWrite(job?.id ?? '', pj.answered);
  if (!job) return null;
  if (job.status !== 'open') {
    // Lost answers and refusals only: announced (F-5).
    return said ? (
      <p ref={saidRef} tabIndex={-1} role="alert" className={`${bare ? 'basis-full' : 'mt-8'} text-sm text-gray-800 focus:outline-none`}>
        {said}
      </p>
    ) : null;
  }

  const confirm = async () => {
    if (busy) return;
    setError(null);
    const after = await write(() => undoJob(job.id));
    if (after === 'busy' || after === null) return;
    if (after.kind === 'job' || after.kind === 'reread') {
      setAsking(false);
      const words = after.kind === 'reread' ? (after.job.status === 'undone' ? T.T_UNDO_SAVED_LOST : T.T_ACTION_LOST) : null;
      if (words) setSaid(words);
      pj.setJob(after.job);
      onProject();
      // F-12: the sentence that says what happened, or the job's heading.
      focusLater(() => (words ? saidRef.current : document.getElementById(JOB_TITLE_ID)));
      return;
    }
    if (after.kind === 'unread') {
      setError(T.T_ACTION_CHECK_FAILED);
      return;
    }
    if (after.state) {
      // F-3: another tab closed or undid the job: as the server holds it now.
      setAsking(false);
      setSaid(detailOf(after.res) ?? T.T_UNDO_FAILED);
      if (after.job) {
        pj.setJob(after.job);
        onProject();
      }
      focusLater(() => saidRef.current ?? document.getElementById(JOB_TITLE_ID));
      return;
    }
    if (codeOf(after.res) === 'job_carries_something') {
      setAsking(false);
      setCarries({ words: detailOf(after.res) ?? T.T_UNDO_FAILED, found: Array.isArray(after.res?.data?.found) ? (after.res!.data.found as string[]) : [] });
      return;
    }
    setError(detailOf(after.res) ?? T.T_UNDO_FAILED);
  };

  return (
    <div className={bare ? 'no-print contents' : 'no-print mt-10 border-t border-gray-200 pt-4'}>
      {said && (
        <p ref={saidRef} tabIndex={-1} role="alert" className={`${bare ? 'basis-full' : 'mb-3'} text-sm text-gray-800 focus:outline-none`}>
          {said}
        </p>
      )}
      {carries && (
        <div className={`${bare ? 'basis-full' : 'mb-3'} rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800`}>
          <div role="alert">
            <p>{carries.words}</p>
            {carries.found.length > 0 && <p className="mt-1">{T.foundWords(carries.found)}</p>}
          </div>
          <button
            type="button"
            className={`${linkCls} mt-1 min-h-11`}
            onClick={() => {
              setCarries(null);
              pj.setCloseOpen(true);
              window.setTimeout(() => document.getElementById(CLOSE_PART_ID)?.scrollIntoView({ block: 'center' }), 0);
            }}
          >
            {T.T_CLOSE_INSTEAD}
          </button>
        </div>
      )}
      <button
        ref={buttonRef}
        type="button"
        className="min-h-11 text-sm text-gray-600 underline underline-offset-2 hover:text-gray-900"
        onClick={() => {
          setError(null);
          setCarries(null);
          setSaid(null);
          setAsking(true);
        }}
      >
        {T.T_UNDO}
      </button>
      {asking && (
        <ConfirmDialog
          title={T.T_UNDO_TITLE}
          confirmLabel={T.T_UNDO}
          busy={busy}
          error={error}
          onConfirm={() => void confirm()}
          onClose={() => !busy && setAsking(false)}
          returnFocusTo={buttonRef}
        >
          <p>{T.undoKeeps(job.job_number)}</p>
          <p className="mt-1">{T.T_UNDO_PROJECT}</p>
          <p className="mt-1">{T.T_UNDO_ESTIMATE}</p>
          <p className="mt-1">{T.undoNobodyTold(job.foreman?.full_name ?? null)}</p>
        </ConfirmDialog>
      )}
    </div>
  );
};

// The job's number, when a job holds the project (the project's Edit shows
// its reference and customer as the job set them).
export const heldNumber = (pj: ProjectJob): string | null => (pj.job && pj.job.status !== 'undone' ? pj.job.job_number : null);
export type { Job };

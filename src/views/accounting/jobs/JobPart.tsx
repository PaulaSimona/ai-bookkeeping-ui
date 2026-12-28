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
import { useEffect, useId, useRef, useState, type FC, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Card } from '@/components/t2/Card';
import { useOrgNow } from '@/hooks/useOrgNow';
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
  patchJob,
  problemsOf,
  readJob,
  reopenJob,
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
import { Banner, ConfirmDialog, Field, button2Cls, buttonCls, fieldCls, linkCls, money, useFocusFirstError, useOneWrite } from '@/views/accounting/construction/parts';
import { PeopleFields, emailWords, useJobLists, type PeopleValues } from './PeopleFields';
import { PaperPicker, usePaper } from './PaperParts';
import * as T from './texts';

// ── Finding the job and holding it ───────────────────────────────────────────
type JobState = { kind: 'loading' } | { kind: 'none' } | { kind: 'failed' } | { kind: 'job'; job: Job };

export interface ProjectJob {
  state: JobState | null;
  job: Job | null;
  setJob: (job: Job) => void;
  retry: () => void;
  closeOpen: boolean;
  setCloseOpen: (open: boolean) => void;
}

export const useProjectJob = (on: boolean, project: ProjectRow | null, handed: Job | null): ProjectJob => {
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
  };
};

// A write's answer: the job (200), a lost answer (the job read again), or a refusal.
type After = { kind: 'job'; job: Job; extra: Record<string, unknown> } | { kind: 'reread'; job: Job } | { kind: 'unread' } | { kind: 'refused'; res: Res } | null;

const useWrite = (jobId: string) => {
  const orgRef = useOrgNow();
  const { busy, run } = useOneWrite();
  const write = async (call: () => Promise<Res>): Promise<After | 'busy'> => {
    const org = orgRef.current;
    const res = (await run(call)) as Res | 'busy';
    if (res === 'busy') return 'busy';
    if (res === null || orgRef.current !== org) return null;
    if (res?.status === 200 && isJob(res.data)) return { kind: 'job', job: res.data as Job, extra: res.data as unknown as Record<string, unknown> };
    if (lostAnswer(res)) {
      const again: Res = await readJob(jobId);
      if (again === null || orgRef.current !== org) return null;
      return again?.status === 200 && isJob(again.data) ? { kind: 'reread', job: again.data as Job } : { kind: 'unread' };
    }
    return { kind: 'refused', res };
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
export const JobPart: FC<{ pj: ProjectJob; today: string | null; onProject: () => void }> = ({ pj, today, onProject }) => {
  const { state } = pj;
  if (!state || state.kind === 'none') return null;
  if (state.kind === 'loading') return <p className="mt-6 text-sm text-gray-500">{T.T_JOB_LOADING}</p>;
  if (state.kind === 'failed') {
    return (
      <Card padding className="mt-6">
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-red-700">{T.T_JOB_FAILED}</p>
          <button type="button" className={button2Cls} onClick={pj.retry}>
            {T.T_TRY_AGAIN}
          </button>
        </div>
      </Card>
    );
  }
  return <JobView key={state.job.id} job={state.job} pj={pj} today={today} onProject={onProject} />;
};

const Detail: FC<{ term: string; children: ReactNode }> = ({ term, children }) => (
  <div className="min-w-0">
    <dt className="text-xs font-medium text-gray-600">{term}</dt>
    <dd className="mt-0.5 break-words text-sm text-gray-900">{children}</dd>
  </div>
);

const JobView: FC<{ job: Job; pj: ProjectJob; today: string | null; onProject: () => void }> = ({ job, pj, today, onProject }) => {
  const titleId = useId();
  const open = job.status === 'open';
  const undone = job.status === 'undone';
  // A word after a write: what the server answered, or that the answer was lost.
  const [said, setSaid] = useState<string | null>(null);
  const [offer, setOffer] = useState<JobPerson | null>(null);
  const differs = job.items_total !== job.contract_amount;

  const take = (next: Job) => {
    pj.setJob(next);
    if (next.status !== job.status || next.project_status !== job.project_status) onProject();
  };

  return (
    <section aria-labelledby={titleId} className="mt-6">
      <Card padding>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id={titleId} className="text-lg font-semibold text-gray-900">
            {T.jobTitle(job.job_number)}
          </h2>
          <span className="min-w-0 break-words text-sm text-gray-800">{job.job_name}</span>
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
        <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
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
        {said && (
          <p role="status" className="mt-4 rounded-lg bg-gray-50 px-3 py-2 text-sm text-gray-900">
            {said}
          </p>
        )}
      </Card>

      <People job={job} open={open} onJob={take} onSaid={setSaid} onOffer={setOffer} />
      {!undone && <Email job={job} offer={offer} onOffer={setOffer} onJob={take} />}
      <PaperOfJob job={job} undone={undone} onJob={take} />
      <Items job={job} />
      {!undone && <Closing job={job} pj={pj} today={today} onJob={take} onSaid={setSaid} />}
    </section>
  );
};

// ── People and dates ─────────────────────────────────────────────────────────
const PersonLine: FC<{ person: JobPerson | null }> = ({ person }) => {
  if (!person) return <>{T.T_NONE}</>;
  return (
    <span className="flex flex-col">
      <span>{person.full_name}</span>
      {person.phone && (
        <a href={`tel:${person.phone}`} className={`${linkCls} w-fit`}>
          {person.phone}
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
  pmPrices: job.pm_sees_prices,
  po: job.client_po ?? '',
});

const PATCH_FIELDS = ['crew_id', 'foreman_id', 'superintendent_id', 'project_manager_id', 'pm_sees_prices', 'start_date', 'finish_date', 'client_po'];

const People: FC<{ job: Job; open: boolean; onJob: (job: Job) => void; onSaid: (s: string | null) => void; onOffer: (p: JobPerson | null) => void }> = ({
  job,
  open,
  onJob,
  onSaid,
  onOffer,
}) => {
  const [editing, setEditing] = useState(false);
  const changeRef = useRef<HTMLButtonElement>(null);
  return (
    <Card padding className="mt-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-gray-900">{T.T_PEOPLE}</h3>
        {open && !editing && (
          <button
            ref={changeRef}
            type="button"
            className={button2Cls}
            onClick={() => {
              onSaid(null);
              setEditing(true);
            }}
          >
            {T.T_CHANGE}
          </button>
        )}
      </div>
      {editing && open ? (
        <ChangeForm
          job={job}
          onDone={(next, words, offer) => {
            setEditing(false);
            if (next) onJob(next);
            onSaid(words);
            onOffer(offer);
            window.setTimeout(() => changeRef.current?.focus(), 0);
          }}
          onCancel={() => {
            setEditing(false);
            window.setTimeout(() => changeRef.current?.focus(), 0);
          }}
        />
      ) : (
        <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
          <Detail term={T.T_CREW}>{job.crew?.name ?? T.T_NONE}</Detail>
          <Detail term={T.T_FOREMAN}>
            <PersonLine person={job.foreman} />
          </Detail>
          <Detail term={T.T_SUPERINTENDENT}>
            <PersonLine person={job.superintendent} />
          </Detail>
          <Detail term={T.T_PROJECT_MANAGER}>
            <PersonLine person={job.project_manager} />
          </Detail>
          <Detail term={T.T_START}>{longDay(job.start_date)}</Detail>
          <Detail term={T.T_FINISH}>{job.finish_date ? longDay(job.finish_date) : T.T_NONE}</Detail>
          {job.project_manager && <Detail term={T.T_PM_PRICES}>{job.pm_sees_prices ? 'Yes' : 'No'}</Detail>}
        </dl>
      )}
    </Card>
  );
};

const ChangeForm: FC<{ job: Job; onDone: (job: Job | null, words: string | null, offer: JobPerson | null) => void; onCancel: () => void }> = ({ job, onDone, onCancel }) => {
  const lists = useJobLists(true);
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
    const prices = v.pmId ? v.pmPrices : false;
    if (prices !== before.pmPrices) body.pm_sees_prices = prices;
    if (v.start !== before.start) body.start_date = idOrNull(v.start);
    if (v.finish !== before.finish) body.finish_date = idOrNull(v.finish);
    if (v.po.trim() !== before.po) body.client_po = v.po.trim();
    return body;
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const body = bodyOf();
    if (!Object.keys(body).length) {
      onCancel();
      return;
    }
    setFields({});
    setBanner(null);
    const after = await write(() => patchJob(job.id, body));
    if (after === 'busy' || after === null) return;
    if (after.kind === 'job') {
      const foremanNow = after.job.foreman;
      const newForeman = 'foreman_id' in body && foremanNow && foremanNow.id !== job.foreman?.id ? foremanNow : null;
      onDone(after.job, T.T_CHANGED, newForeman);
      return;
    }
    if (after.kind === 'reread') {
      onDone(after.job, T.T_ACTION_LOST, null);
      return;
    }
    if (after.kind === 'unread') {
      setBanner(T.T_ACTION_CHECK_FAILED);
      return;
    }
    const { at, rest } = fieldProblems(after.res, PATCH_FIELDS);
    setFields(at);
    setBanner(rest ?? (Object.keys(at).length ? null : T.T_CHANGE_FAILED));
  };

  return (
    <form ref={formRef} noValidate className="mt-4 space-y-4" aria-label={T.T_CHANGE_TITLE} onSubmit={(e) => void submit(e)}>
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

// ── The e-mail ───────────────────────────────────────────────────────────────
const Email: FC<{ job: Job; offer: JobPerson | null; onOffer: (p: JobPerson | null) => void; onJob: (job: Job) => void }> = ({ job, offer, onOffer, onJob }) => {
  const { busy, write } = useWrite(job.id);
  const [answer, setAnswer] = useState<{ words: string; bad: boolean } | null>(null);
  const foreman = job.foreman;
  const words = emailWords(foreman?.id ?? '', foreman ? [{ id: foreman.id, full_name: foreman.full_name, email: foreman.email } as never] : [], []).words;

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
    setAnswer({ words: detailOf(after.res) ?? T.T_EMAIL_FAILED, bad: true });
  };

  return (
    <Card padding className="mt-4">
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
        <button type="button" className={offer ? button2Cls : buttonCls} aria-disabled={busy} onClick={() => void send()}>
          {busy && !offer ? T.T_SENDING : T.T_SEND_EMAIL}
        </button>
      </div>
      {answer && (
        <p role="status" className={`mt-3 text-sm ${answer.bad ? 'text-red-700' : 'text-green-800'}`}>
          {answer.words}
        </p>
      )}
    </Card>
  );
};

// ── The paper ────────────────────────────────────────────────────────────────
const PaperOfJob: FC<{ job: Job; undone: boolean; onJob: (job: Job) => void }> = ({ job, undone, onJob }) => {
  const orgRef = useOrgNow();
  const [opening, setOpening] = useState(false);
  const [openWords, setOpenWords] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const reread = async () => {
    const org = orgRef.current;
    const again: Res = await readJob(job.id);
    if (again === null || orgRef.current !== org) return;
    if (again?.status === 200 && isJob(again.data)) onJob(again.data as Job);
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
    if (paper.state === 'lost') void reread();
    // reread reads this job only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paper.state]);

  return (
    <Card padding className="mt-4">
      <h3 className="text-base font-semibold text-gray-900">{T.T_PAPER}</h3>
      {file ? (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <span className="min-w-0 break-all text-sm text-gray-900">{file.shown_name}</span>
          <button type="button" className={button2Cls} aria-disabled={opening} onClick={() => void openIt()}>
            {opening ? T.T_OPENING_PAPER : T.T_OPEN}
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
      {openWords && <p className="mt-2 text-sm text-red-700">{openWords}</p>}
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
    </Card>
  );
};

// ── Items and their planned costs ────────────────────────────────────────────
const COSTS = ['crew_cost', 'equipment_cost', 'material_cost', 'subcontractor_cost', 'item_cost'] as const;
const qty = (q: string, unit: string) => `${Number(q).toLocaleString('en-CA', { maximumFractionDigits: 3 })} ${unit}`.trim();

const Items: FC<{ job: Job }> = ({ job }) => (
  <Card padding className="mt-4">
    <h3 className="text-base font-semibold text-gray-900">{T.T_ITEMS}</h3>
    <p className="mt-1 text-sm text-gray-700">{T.T_COSTS_PRIVATE}</p>
    <div className="mt-3 hidden overflow-x-auto md:block">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-gray-200 text-left text-xs text-gray-600">
            <th className="py-2 pr-3 font-medium">{T.T_ITEM}</th>
            <th className="py-2 pr-3 text-right font-medium">{T.T_QUANTITY}</th>
            <th className="py-2 pr-3 text-right font-medium">{T.T_UNIT_PRICE}</th>
            <th className="py-2 pr-3 text-right font-medium">{T.T_TOTAL}</th>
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
              <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{qty(i.quantity, i.unit)}</td>
              <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{money(i.unit_price)}</td>
              <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums">{money(i.item_total)}</td>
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
    <ul className="mt-3 space-y-3 md:hidden">
      {job.items.map((i) => (
        <li key={i.position} className="rounded-lg border border-gray-200 p-3">
          <p className="break-words text-sm font-medium text-gray-900">{i.description}</p>
          <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <dt className="text-gray-600">{T.T_QUANTITY}</dt>
            <dd className="text-right tabular-nums">{qty(i.quantity, i.unit)}</dd>
            <dt className="text-gray-600">{T.T_UNIT_PRICE}</dt>
            <dd className="text-right tabular-nums">{money(i.unit_price)}</dd>
            <dt className="text-gray-600">{T.T_TOTAL}</dt>
            <dd className="text-right tabular-nums">{money(i.item_total)}</dd>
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
  </Card>
);

// ── Close, closed, reopen ────────────────────────────────────────────────────
export const CLOSE_PART_ID = 'job-close';
const CLOSE_FIELDS = ['reason', 'closed_on', 'note'];

const Closing: FC<{ job: Job; pj: ProjectJob; today: string | null; onJob: (job: Job) => void; onSaid: (s: string | null) => void }> = ({ job, pj, today, onJob, onSaid }) => {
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
        onSaid(null);
        onJob(after.job);
        return;
      }
      if (after.kind === 'reread') {
        onSaid(T.T_ACTION_LOST);
        onJob(after.job);
        return;
      }
      setReopenWords(after.kind === 'unread' ? T.T_ACTION_CHECK_FAILED : detailOf(after.res) ?? T.T_REOPEN_FAILED);
    };
    return (
      <Card padding className="mt-4">
        <p className="text-sm font-medium text-gray-900">{T.closedWords(c?.reason ?? null, longDay(c?.closed_on ?? ''))}</p>
        {c?.note && <p className="mt-1 whitespace-pre-line break-words text-sm text-gray-700">{c.note}</p>}
        <button type="button" className={`${button2Cls} mt-3`} aria-disabled={reopen.busy} onClick={() => void doReopen()}>
          {T.T_REOPEN}
        </button>
        {reopenWords && <p className="mt-2 text-sm text-red-700">{reopenWords}</p>}
      </Card>
    );
  }
  return (
    <Card padding className="mt-4">
      <div id={CLOSE_PART_ID} tabIndex={-1} className="focus:outline-none">
        {pj.closeOpen ? (
          <CloseForm
            job={job}
            today={today}
            onDone={(next, words) => {
              pj.setCloseOpen(false);
              onSaid(words);
              if (next) onJob(next);
            }}
            onCancel={() => {
              pj.setCloseOpen(false);
              window.setTimeout(() => openRef.current?.focus(), 0);
            }}
          />
        ) : (
          <button
            ref={openRef}
            type="button"
            className={button2Cls}
            onClick={() => {
              onSaid(null);
              pj.setCloseOpen(true);
            }}
          >
            {T.T_CLOSE_JOB}
          </button>
        )}
      </div>
    </Card>
  );
};

const CloseForm: FC<{ job: Job; today: string | null; onDone: (job: Job | null, words: string | null) => void; onCancel: () => void }> = ({ job, today, onDone, onCancel }) => {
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
      <div role="radiogroup" aria-label={T.T_WHY} aria-invalid={fields.reason ? true : undefined}>
        <div className="flex flex-wrap gap-2">
          {(['finished', 'cancelled'] as const).map((r) => (
            <label key={r} className="flex min-h-11 items-center gap-2 rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900">
              <input type="radio" name={`${titleId}-reason`} value={r} checked={reason === r} aria-invalid={fields.reason ? true : undefined} onChange={() => !busy && setReason(r)} />
              {T.REASON_WORDS[r]}
            </label>
          ))}
        </div>
        {fields.reason && <p className="mt-1 text-xs text-red-600">{fields.reason}</p>}
      </div>
      <Field label={T.T_CLOSE_DAY} error={fields.closed_on}>
        {(p) => <input {...p} type="date" className={`${fieldCls} sm:max-w-xs`} value={day} min={job.start_date} max={today ?? undefined} aria-disabled={busy} onChange={(e) => !busy && setDay(e.target.value)} />}
      </Field>
      <Field label={T.T_CLOSE_NOTE} error={fields.note} hint={T.noteCount(note.length)}>
        {(p) => <textarea {...p} rows={3} maxLength={300} className={fieldCls} value={note} aria-disabled={busy} onChange={(e) => !busy && setNote(e.target.value)} />}
      </Field>
      {open && (
        <div className="rounded-lg bg-amber-50 p-3">
          <p className="text-sm text-amber-900">{open.words}</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-gray-900">
            {open.items.map((i) => (
              <li key={i.code}>{T.openItemWords(i)}</li>
            ))}
          </ul>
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
export const JobUndo: FC<{ pj: ProjectJob; onProject: () => void }> = ({ pj, onProject }) => {
  const job = pj.job;
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [carries, setCarries] = useState<{ words: string; found: string[] } | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { busy, write } = useWrite(job?.id ?? '');
  if (!job) return null;
  if (job.status !== 'open') {
    return said ? (
      <p role="status" className="mt-8 text-sm text-gray-800">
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
      if (after.kind === 'reread') setSaid(after.job.status === 'undone' ? T.T_UNDO_SAVED_LOST : T.T_ACTION_LOST);
      pj.setJob(after.job);
      onProject();
      return;
    }
    if (after.kind === 'unread') {
      setError(T.T_ACTION_CHECK_FAILED);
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
    <div className="no-print mt-10 border-t border-gray-200 pt-4">
      {carries && (
        <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">
          <p>{carries.words}</p>
          {carries.found.length > 0 && <p className="mt-1">{T.foundWords(carries.found)}</p>}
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

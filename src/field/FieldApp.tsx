// CON-6P — the foreman's page (AM-542 B). FieldApp is the door: it reads the
// secret from the address after "#" and opens a Session with it. A new "#…" in
// the same tab opens a new Session from nothing (B 1): the old one is
// unmounted, and whatever it still waits for is dropped.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { callerFor, type Answer, type Caller } from './api';
import { dayWords } from './days';
import { draftsOf, linkTag, loadDraft, removeDraft, saveDraft, type Draft } from './draft';
import { MessageLine, ReportForm, ReportView, type Reread } from './ReportForm';
import { asJobDetail, asStored, draftFromStored, emptyDraft, newKey, type DayRow, type JobDetail, type StoredReport } from './report';
import { secretOf } from './link';
import { W } from './words';

/** Coming back to the page after this long, the job is read again (B 10). */
export const REREAD_MS = 5 * 60 * 1000;

type Me = { first_name: string; company: string };
type JobRow = { id: string; job_number: string; job_name: string; site_address: string };
type Clock = { today: string; offer_day: string };

let opened = 0;
const readLink = () => ({ n: ++opened, secret: secretOf(window.location.hash) });

export function FieldApp() {
  const [link, setLink] = useState(readLink);
  useEffect(() => {
    const onHash = () => setLink(readLink());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  if (link.secret === null) {
    return (
      <Page>
        <Status text={W.noLink} />
      </Page>
    );
  }
  return <Session key={link.n} secret={link.secret} />;
}

function Page({ children }: { children: ReactNode }) {
  return <main className="fp-page">{children}</main>;
}

/** The one place a message is said (a screen reader reads it once). */
function Status({ text, tone }: { text: string; tone?: 'err' | 'ok' }) {
  return <MessageLine message={{ text, tone }} />;
}

const isText = (v: unknown): v is string => typeof v === 'string';
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isDay = (v: unknown): v is string => isText(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);

function asMe(v: unknown): Me | null {
  return isObj(v) && isText(v.first_name) && isText(v.company) ? { first_name: v.first_name, company: v.company } : null;
}
function asRow(v: unknown): JobRow | null {
  if (!isObj(v) || !isText(v.id) || !isText(v.job_number) || !isText(v.job_name) || !isText(v.site_address)) return null;
  return { id: v.id, job_number: v.job_number, job_name: v.job_name, site_address: v.site_address };
}
function asClock(v: unknown): Clock | null {
  return isObj(v) && isDay(v.today) && isDay(v.offer_day) ? { today: v.today, offer_day: v.offer_day } : null;
}

type Load = { state: 'loading' } | { state: 'gone' } | { state: 'failed'; tooMany: boolean } | { state: 'ready' };
type View = { name: 'job' } | { name: 'report'; draft: Draft } | { name: 'read'; reportId: string };

function failure(answers: Answer[]): Load {
  if (answers.some((a) => a.kind === 'gone')) return { state: 'gone' };
  return { state: 'failed', tooMany: answers.some((a) => a.kind === 'tooMany') };
}

function Session({ secret }: { secret: string }) {
  const call: Caller = useMemo(() => callerFor(secret), [secret]);
  const tag = useMemo(() => linkTag(secret), [secret]);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [me, setMe] = useState<Me | null>(null);
  const [clock, setClock] = useState<Clock | null>(null);
  const [jobs, setJobs] = useState<JobRow[]>([]);
  const [job, setJob] = useState<JobDetail | null>(null);
  const [view, setView] = useState<View>({ name: 'job' });
  const [formGone, setFormGone] = useState(false);
  // AM-552 B 3: said above "My jobs" when one of his jobs no longer opens.
  const [notice, setNotice] = useState<string | null>(null);
  const lastRead = useRef(0);
  const viewRef = useRef(view);
  viewRef.current = view;
  const jobRef = useRef(job);
  jobRef.current = job;

  const readJob = useCallback(
    async (id: string): Promise<Answer['kind']> => {
      const a = await call('GET', `/api/field/jobs/${encodeURIComponent(id)}/`);
      if (!alive.current) return 'offline';
      const read = a.kind === 'ok' ? asJobDetail(a.body) : null;
      if (a.kind === 'ok' && !read) return 'offline';
      if (read) {
        lastRead.current = Date.now();
        setJob(read);
        setClock({ today: read.today, offer_day: read.offer_day });
        return 'ok';
      }
      return a.kind;
    },
    [call],
  );

  const toLoad = (kind: Answer['kind']): Load => (kind === 'ok' ? { state: 'ready' } : failure([{ kind } as Answer]));

  const readList = useCallback(async (): Promise<Answer[] | JobRow[]> => {
    const b = await call('GET', '/api/field/jobs/');
    const today = b.kind === 'ok' ? asClock(b.body) : null;
    const rows = b.kind === 'ok' && isObj(b.body) && Array.isArray(b.body.jobs) ? b.body.jobs.map(asRow) : null;
    if (!today || !rows || rows.some((r) => r === null)) return [b.kind === 'ok' ? { kind: 'offline' } : b];
    if (alive.current) {
      lastRead.current = Date.now();
      setClock(today);
      setJobs(rows as JobRow[]);
    }
    return rows as JobRow[];
  }, [call]);

  // AM-552 B 3 (F-P3): one job that no longer opens: his jobs are read once more.
  // They open and the job is not among them: "This job is not on your list any
  // more." and My jobs. They do not: the words of before (the link no longer works).
  const jobGone = useCallback(
    async (id: string, linkGone: () => void): Promise<'moved' | 'gone'> => {
      const list = await readList();
      if (!alive.current) return 'gone';
      const rows = list.every((r) => !('kind' in r)) ? (list as JobRow[]) : null;
      if (!rows || rows.some((r) => r.id === id)) {
        linkGone();
        return 'gone';
      }
      setJob(null);
      setView({ name: 'job' });
      setFormGone(false);
      setNotice(W.jobNotOnList);
      setLoad({ state: 'ready' });
      return 'moved';
    },
    [readList],
  );

  const start = useCallback(async () => {
    setLoad({ state: 'loading' });
    const [a, list] = await Promise.all([call('GET', '/api/field/me/'), readList()]);
    if (!alive.current) return;
    const person = a.kind === 'ok' ? asMe(a.body) : null;
    const failed = list.length > 0 && 'kind' in list[0] ? (list as Answer[]) : null;
    if (!person || failed) {
      const first: Answer = a.kind === 'ok' && !person ? { kind: 'offline' } : a;
      setLoad(failure([first, ...(failed ?? [])].filter((x) => x.kind !== 'ok')));
      return;
    }
    setMe(person);
    const rows = list as JobRow[];
    if (rows.length === 1) {
      const kind = await readJob(rows[0].id);
      if (!alive.current) return;
      if (kind === 'gone') await jobGone(rows[0].id, () => setLoad({ state: 'gone' }));
      else setLoad(toLoad(kind));
      return;
    }
    setLoad({ state: 'ready' });
  }, [call, readList, readJob, jobGone]);

  useEffect(() => {
    void start();
  }, [start]);

  // B 10: back on the page after 5 minutes, the job (or the list) is read again.
  // What is typed stays; the day of an open report is never changed.
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === 'hidden') return;
      if (!lastRead.current || Date.now() - lastRead.current < REREAD_MS) return;
      lastRead.current = Date.now();
      const current = jobRef.current;
      if (!current) {
        void readList();
        return;
      }
      void readJob(current.id).then((kind) => {
        if (!alive.current || kind !== 'gone') return;
        void jobGone(current.id, () => (viewRef.current.name === 'report' ? setFormGone(true) : setLoad({ state: 'gone' })));
      });
    };
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('pageshow', onShow);
    window.addEventListener('focus', onShow);
    return () => {
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('focus', onShow);
    };
  }, [readJob, readList, jobGone]);

  const open = async (id: string) => {
    setLoad({ state: 'loading' });
    setNotice(null);
    const kind = await readJob(id);
    if (!alive.current) return;
    if (kind === 'gone') {
      await jobGone(id, () => setLoad({ state: 'gone' }));
      return;
    }
    setView({ name: 'job' });
    setLoad(toLoad(kind));
  };

  const backToJob = () => {
    setView({ name: 'job' });
    setFormGone(false);
    const current = jobRef.current;
    if (current) {
      void readJob(current.id).then((kind) => {
        if (alive.current && kind === 'gone') void jobGone(current.id, () => setLoad({ state: 'gone' }));
      });
    }
  };

  const reread: Reread = async () => {
    const current = jobRef.current;
    if (!current) return 'offline';
    const kind = await readJob(current.id);
    if (kind === 'gone') return jobGone(current.id, () => {});
    return kind === 'ok' ? 'ok' : 'offline';
  };

  if (load.state === 'loading') {
    return (
      <Page>
        <Status text={W.loading} />
      </Page>
    );
  }
  if (load.state === 'gone') {
    return (
      <Page>
        <Status text={W.linkGone} tone="err" />
      </Page>
    );
  }
  if (load.state === 'failed') {
    return (
      <Page>
        <Status text={load.tooMany ? W.tooManyRead : W.notLoaded} tone="err" />
        <button type="button" className="fp-primary" onClick={() => void start()}>
          {W.tryAgain}
        </button>
      </Page>
    );
  }

  let body: ReactNode;
  if (!job) {
    body = <JobList jobs={jobs} notice={notice} onOpen={(id) => void open(id)} />;
  } else if (view.name === 'report') {
    body = (
      <ReportForm
        key={`${view.draft.day}|${view.draft.key}`}
        job={job}
        firstName={me?.first_name ?? ''}
        initial={view.draft}
        call={call}
        reread={reread}
        linkGone={formGone}
        onBack={backToJob}
      />
    );
  } else if (view.name === 'read') {
    body = (
      <ReadReport
        reportId={view.reportId}
        job={job}
        call={call}
        tag={tag}
        onGone={() => void jobGone(job.id, () => setLoad({ state: 'gone' }))}
        onBack={backToJob}
        onCorrect={(stored) => setView({ name: 'report', draft: draftFromStored(stored, job, tag, Date.now()) })}
        onCorrectMine={(stored, mine) => {
          // AM-552 B 4: his numbers, as a correction of the report that counts (a new key); kept on the phone.
          const draft: Draft = { ...mine, replaces: stored.id, key: newKey(), saved: Date.now() };
          saveDraft(draft);
          setView({ name: 'report', draft });
        }}
      />
    );
  } else {
    body = (
      <JobScreen
        job={job}
        tag={tag}
        onList={jobs.length > 1 ? () => setJob(null) : undefined}
        onDay={(day) => setView({ name: 'report', draft: loadDraft(tag, job.id, day, Date.now()) ?? emptyDraft(tag, job.id, day, Date.now()) })}
        onRead={(reportId) => setView({ name: 'read', reportId })}
      />
    );
  }

  return (
    <Page>
      {me && clock && <Header me={me} clock={clock} />}
      {body}
    </Page>
  );
}

function Header({ me, clock }: { me: Me; clock: Clock }) {
  return (
    <header className="fp-head">
      <p className="fp-company">{me.company}</p>
      <h1>{W.hi(me.first_name)}</h1>
      <p className="fp-today">{dayWords(clock.today)}</p>
    </header>
  );
}

function JobList({ jobs, notice, onOpen }: { jobs: JobRow[]; notice: string | null; onOpen: (id: string) => void }) {
  return (
    <section>
      {notice && <Status text={notice} tone="err" />}
      <h2>{W.myJobs}</h2>
      <ul className="fp-list">
        {jobs.map((j) => (
          <li key={j.id}>
            <button type="button" className="fp-row" onClick={() => onOpen(j.id)}>
              <span className="fp-row-main">
                {j.job_number} · {j.job_name}
              </span>{' '}
              <span className="fp-row-sub">{j.site_address}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

type DayLook = { word: string; open: 'form' | 'read' | null; report?: string };

/** What a day says and opens (B 3). Another crew's day opens nothing; a draft on this phone wins over the rest. */
export function lookOf(row: DayRow, hasDraft: boolean): DayLook {
  const sentByOther = (row.state === 'sent' || row.state === 'no_work') && row.reports.length === 0;
  if (sentByOther) return { word: W.otherCrew, open: null };
  if (hasDraft) return { word: W.notSentYet, open: 'form' };
  if (row.state === 'sent') return { word: W.sent, open: 'read', report: row.reports[0] };
  if (row.state === 'no_work') return { word: W.noWork, open: 'read', report: row.reports[0] };
  if (row.state === 'missing') return { word: W.missing, open: 'form' };
  return { word: '', open: 'form' };
}

function JobScreen(props: {
  job: JobDetail;
  tag: string;
  onList?: () => void;
  onDay: (day: string) => void;
  onRead: (reportId: string) => void;
}) {
  const { job, tag, onList, onDay, onRead } = props;
  const drafts = useMemo(() => draftsOf(tag, job.id, Date.now()), [tag, job]);
  // AM-552 B 4 (N-P2): a report of his crew stored for a day he also typed (the
  // office's): the day says what is stored; his draft waits only when it corrects that report.
  const waits = (row: DayRow) => {
    const d = drafts.get(row.day);
    return !!d && (row.reports.length === 0 || (d.replaces !== null && row.reports.includes(d.replaces)));
  };
  const offer: DayRow = job.days.find((d) => d.day === job.offer_day) ?? { day: job.offer_day, state: 'missing', reports: [] };
  const go = (row: DayRow, look: DayLook) => {
    if (look.open === 'read' && look.report) onRead(look.report);
    else if (look.open === 'form') onDay(row.day);
  };
  const offerLook = lookOf(offer, waits(offer));
  const offerTitle = job.offer_day === job.today ? W.todaysReport : W.yesterdaysReport;
  // AM-544 1: the day to report is not over: its button never says "Missing" (the days before it do).
  const offerWord = offerLook.word === W.missing ? '' : offerLook.word;
  return (
    <section>
      {onList && (
        <button type="button" className="fp-back" onClick={onList}>
          {W.myJobs}
        </button>
      )}
      <h2>
        {job.job_number} · {job.job_name}
      </h2>
      <p className="fp-sub">{job.site_address}</p>
      {job.note && <p className="fp-office">{job.note}</p>}
      {offerLook.open ? (
        <button type="button" className="fp-primary fp-big" onClick={() => go(offer, offerLook)}>
          <span>{offerTitle}</span>
          {offerWord && (
            <>
              {' '}
              <span className="fp-big-sub">{offerWord}</span>
            </>
          )}
        </button>
      ) : (
        <div className="fp-big fp-still">
          <span>{offerTitle}</span>{' '}
          <span className="fp-big-sub">{offerLook.word}</span>
        </div>
      )}
      <ul className="fp-list fp-days">
        {job.days
          .filter((d) => d.day !== job.offer_day)
          .map((row) => {
            const look = lookOf(row, waits(row));
            const inside = (
              <>
                <span className="fp-row-main">{dayWords(row.day)}</span>
                {look.word && (
                  <>
                    {' '}
                    <span className="fp-row-sub">{look.word}</span>
                  </>
                )}
              </>
            );
            return (
              <li key={row.day}>
                {look.open ? (
                  <button type="button" className="fp-row fp-day-row" onClick={() => go(row, look)}>
                    {inside}
                  </button>
                ) : (
                  <div className="fp-row fp-day-row fp-still">{inside}</div>
                )}
              </li>
            );
          })}
      </ul>
    </section>
  );
}

function ReadReport(props: {
  reportId: string;
  job: JobDetail;
  call: Caller;
  tag: string;
  onGone: () => void;
  onBack: () => void;
  onCorrect: (stored: StoredReport) => void;
  onCorrectMine: (stored: StoredReport, mine: Draft) => void;
}) {
  const { reportId, job, call, tag, onGone, onBack, onCorrect, onCorrectMine } = props;
  const [mine, setMine] = useState<Draft | null>(null);
  const [state, setState] = useState<{ report: StoredReport | null; failed: Answer['kind'] | null }>({ report: null, failed: null });
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setState({ report: null, failed: null });
    void call('GET', `/api/field/reports/${encodeURIComponent(reportId)}/`).then((a) => {
      if (!live) return;
      const stored = a.kind === 'ok' ? asStored(a.body) : null;
      if (a.kind === 'gone') return onGone();
      // AM-552 B 4: his draft of this day, which waits no more: he may correct the
      // report with his numbers, or, when he may not, the draft is taken away.
      const draft = stored ? loadDraft(tag, job.id, stored.day, Date.now()) : null;
      if (stored && draft && !stored.may_correct) removeDraft(tag, job.id, stored.day);
      setMine(stored && draft && stored.may_correct && draft.replaces !== stored.id ? draft : null);
      setState({ report: stored, failed: stored ? null : a.kind === 'ok' ? 'offline' : a.kind });
    });
    return () => {
      live = false;
    };
  }, [reportId, call, tries]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section>
      <button type="button" className="fp-back" onClick={onBack}>
        {W.back}
      </button>
      {state.report ? (
        <>
          <h2>{dayWords(state.report.day)}</h2>
          <p className="fp-sub">
            {job.job_number} · {job.job_name}
          </p>
          <MessageLine message={null} />
          <ReportView report={state.report} job={job} />
          {state.report.may_correct && mine && (
            <button type="button" className="fp-primary" onClick={() => onCorrectMine(state.report!, mine)}>
              {W.correctWithMine}
            </button>
          )}
          {state.report.may_correct && !mine && (
            <button type="button" className="fp-primary" onClick={() => onCorrect(state.report!)}>
              {W.correct}
            </button>
          )}
        </>
      ) : state.failed ? (
        <>
          <Status text={state.failed === 'tooMany' ? W.tooManyRead : W.notLoaded} tone="err" />
          <button type="button" className="fp-primary" onClick={() => setTries((n) => n + 1)}>
            {W.tryAgain}
          </button>
        </>
      ) : (
        <Status text={W.loading} />
      )}
    </section>
  );
}

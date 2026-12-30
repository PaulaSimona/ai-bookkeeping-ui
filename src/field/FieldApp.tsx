// CON-6P — the foreman's page (AM-542 B). FieldApp is the door: it reads the
// secret from the address after "#" and opens a Session with it. A new "#…" in
// the same tab opens a new Session from nothing (B 1): the old one is
// unmounted, and whatever it still waits for is dropped.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { callerFor, type Answer, type Caller } from './api';
import { dayWords } from './days';
import { secretOf } from './link';
import { W } from './words';

type Me = { first_name: string; company: string };
type JobRow = { id: string; job_number: string; job_name: string; site_address: string; start_date: string };
type Clock = { today: string; offer_day: string };
type Job = JobRow & Clock & { note: string };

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

export function Page({ children }: { children: ReactNode }) {
  return <main className="fp-page">{children}</main>;
}

/** The one place a message is said (a screen reader reads it once). */
export function Status({ text, tone }: { text: string; tone?: 'err' | 'ok' }) {
  return (
    <p role="status" className={tone ? `fp-msg fp-msg-${tone}` : 'fp-msg'}>
      {text}
    </p>
  );
}

const isText = (v: unknown): v is string => typeof v === 'string';
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isDay = (v: unknown): v is string => isText(v) && /^\d{4}-\d{2}-\d{2}$/.test(v);

function asMe(v: unknown): Me | null {
  return isObj(v) && isText(v.first_name) && isText(v.company) ? { first_name: v.first_name, company: v.company } : null;
}
function asRow(v: unknown): JobRow | null {
  if (!isObj(v) || !isText(v.id) || !isText(v.job_number) || !isText(v.job_name) || !isText(v.site_address)) return null;
  return { id: v.id, job_number: v.job_number, job_name: v.job_name, site_address: v.site_address, start_date: String(v.start_date ?? '') };
}
function asClock(v: unknown): Clock | null {
  return isObj(v) && isDay(v.today) && isDay(v.offer_day) ? { today: v.today, offer_day: v.offer_day } : null;
}
function asJob(v: unknown): Job | null {
  const row = asRow(v);
  const clock = asClock(v);
  if (!row || !clock || !isObj(v)) return null;
  return { ...row, ...clock, note: isText(v.note) ? v.note : '' };
}

type Load = { state: 'loading' } | { state: 'gone' } | { state: 'failed'; tooMany: boolean } | { state: 'ready' };

function failure(answers: Answer[]): Load {
  if (answers.some((a) => a.kind === 'gone')) return { state: 'gone' };
  return { state: 'failed', tooMany: answers.some((a) => a.kind === 'tooMany') };
}

function Session({ secret }: { secret: string }) {
  const call: Caller = useMemo(() => callerFor(secret), [secret]);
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
  const [job, setJob] = useState<Job | null>(null);

  const readJob = useCallback(
    async (id: string): Promise<Load> => {
      const a = await call('GET', `/api/field/jobs/${encodeURIComponent(id)}/`);
      if (!alive.current) return { state: 'loading' };
      const read = a.kind === 'ok' ? asJob(a.body) : null;
      if (!read) return a.kind === 'ok' ? failure([{ kind: 'offline' }]) : failure([a]);
      setJob(read);
      setClock({ today: read.today, offer_day: read.offer_day });
      return { state: 'ready' };
    },
    [call],
  );

  const start = useCallback(async () => {
    setLoad({ state: 'loading' });
    const answers = await Promise.all([call('GET', '/api/field/me/'), call('GET', '/api/field/jobs/')]);
    if (!alive.current) return;
    const [a, b] = answers;
    const person = a.kind === 'ok' ? asMe(a.body) : null;
    const today = b.kind === 'ok' ? asClock(b.body) : null;
    const rows = b.kind === 'ok' && isObj(b.body) && Array.isArray(b.body.jobs) ? b.body.jobs.map(asRow) : null;
    if (!person || !today || !rows || rows.some((r) => r === null)) {
      setLoad(failure(answers.map((x) => (x.kind === 'ok' ? { kind: 'offline' } : x))));
      return;
    }
    setMe(person);
    setClock(today);
    setJobs(rows as JobRow[]);
    if (rows.length === 1) {
      const opened = await readJob(rows[0]!.id);
      if (!alive.current) return;
      setLoad(opened);
      return;
    }
    setLoad({ state: 'ready' });
  }, [call, readJob]);

  useEffect(() => {
    void start();
  }, [start]);

  const open = async (id: string) => {
    setLoad({ state: 'loading' });
    const opened = await readJob(id);
    if (alive.current) setLoad(opened);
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
  return (
    <Page>
      {me && clock && <Header me={me} clock={clock} />}
      {job ? (
        <JobScreen job={job} onList={jobs.length > 1 ? () => setJob(null) : undefined} />
      ) : (
        <JobList jobs={jobs} onOpen={(id) => void open(id)} />
      )}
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

function JobList({ jobs, onOpen }: { jobs: JobRow[]; onOpen: (id: string) => void }) {
  return (
    <section>
      <h2>{W.myJobs}</h2>
      <ul className="fp-list">
        {jobs.map((j) => (
          <li key={j.id}>
            <button type="button" className="fp-row" onClick={() => onOpen(j.id)}>
              <span className="fp-row-main">
                {j.job_number} · {j.job_name}
              </span>
              <span className="fp-row-sub">{j.site_address}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function JobScreen({ job, onList }: { job: Job; onList?: () => void }) {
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
    </section>
  );
}

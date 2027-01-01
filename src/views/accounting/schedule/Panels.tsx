// CON-8d (AM-581 2 to 4, 6, 7) — what opens when something of the schedule is
// pressed: the same panel from Crews, Equipment and Jobs, the "+" of an empty
// cell, "Place", another finish, and "Rain day". Few big buttons, one thing at
// a time; nothing asks "are you sure?". Every panel draws from the page as it
// is now; a form keeps what was typed and what it was opened on (`seen`).
import { useEffect, useId, useState, type FC, type ReactNode } from 'react';
import { Field, buttonCls, fieldCls } from '@/views/accounting/construction/parts';
import { isWindow, readDays, type Booking, type BookingFields, type ScheduleJob, type ScheduleWindow } from '@/hooks/useSchedule';
import { add, away, booked, isWho, jobDates, later, seenOf, takeOut, whoOf, type Change, type Label, type Who } from './changes';
import { isDay, jobEnd, jobsOn, jobsToday, nextCompanyDay, rainOpensOn, stripDays, stripGaps, touches, withDaysOf, workDaysOf, worksOn } from './days';
import { jobOf, type Model } from './model';
import { Sheet, bigButton, quietButton } from './Sheet';
import * as T from './texts';
import type { Outcome } from './useChanges';

export type PanelAt =
  | { what: 'booking'; bookingId: string; day?: string }
  | { what: 'job' | 'until' | 'place'; jobId: string }
  | { what: 'add'; who: Who; day: string }
  | { what: 'rain' };
interface Shared {
  m: Model;
  label: Label;
  // Sends it; the panel closes when it is stored, else it says why not.
  press: (change: Change) => void;
  error: string | null;
  onClose: () => void;
}
type Step = 'main' | 'away' | 'days' | 'crew' | 'machine';

const byStart = (a: ScheduleJob, b: ScheduleJob) => a.start_date.localeCompare(b.start_date) || a.job_number.localeCompare(b.job_number, 'en', { numeric: true });
// The open jobs to choose from: those of that day first.
const jobsFor = (m: Model, day: string, not?: string) => {
  const open = m.data.jobs.filter((j) => j.status === 'open' && j.seen && j.id !== not).sort(byStart);
  const here = (j: ScheduleJob) => touches(j.start_date, j.finish_date, { from: day, to: day });
  return [...open.filter(here), ...open.filter((j) => !here(j))].map((j) => ({ id: j.id, title: T.jobTitle(j), hint: T.jobDays(j, jobEnd(j), m.now) }));
};
const later2 = (a: string, b: string) => (a > b ? a : b);

// ── A list to choose one of ──
const MANY = 8;
const SHOWN = 50;
const Pick: FC<{ items: { id: string; title: string; hint: string }[]; busy: boolean; onPick: (id: string) => void }> = ({ items, busy, onPick }) => {
  const [find, setFind] = useState('');
  const words = find.trim().toLowerCase();
  const found = words ? items.filter((i) => i.title.toLowerCase().includes(words)) : items;
  return (
    <>
      {items.length > MANY && <Field label={T.S_FIND}>{(p) => <input {...p} type="text" className={fieldCls} value={find} onChange={(e) => setFind(e.target.value)} />}</Field>}
      {found.length === 0 && <p className="mt-3 text-base text-gray-700">{T.S_NOT_FOUND}</p>}
      <ul className="mt-2 grid gap-2">
        {found.slice(0, SHOWN).map((i) => (
          <li key={i.id}>
            <button type="button" className={`${bigButton} flex-col items-start!`} aria-disabled={busy} onClick={() => !busy && onPick(i.id)}>
              <span className="block break-words">{i.title}</span>
              <span className="block text-sm font-normal text-gray-600">{i.hint}</span>
            </button>
          </li>
        ))}
      </ul>
      {found.length > SHOWN && <p className="mt-2 text-sm text-gray-600">{T.andMore(found.length - SHOWN)}</p>}
    </>
  );
};

const DayField: FC<{ label: string; value: string; min?: string; max?: string; busy: boolean; onChange: (day: string) => void }> = ({ label, value, min, max, busy, onChange }) => (
  <Field label={label}>{(p) => <input {...p} type="date" className={fieldCls} value={value} min={min} max={max} aria-disabled={busy} onChange={(e) => !busy && onChange(e.target.value)} />}</Field>
);
const Tick: FC<{ label: ReactNode; on: boolean; busy: boolean; onChange: (on: boolean) => void }> = ({ label, on, busy, onChange }) => (
  <label className="flex min-h-12 cursor-pointer items-center gap-3 text-base text-gray-900">
    <input type="checkbox" className="h-6 w-6 shrink-0 accent-[var(--color-primary)]" checked={on} aria-disabled={busy} onChange={(e) => !busy && onChange(e.target.checked)} />
    <span className="min-w-0 break-words">{label}</span>
  </label>
);
const Save: FC<{ on: boolean; busy: boolean; words?: string; onSave: () => void }> = ({ on, busy, words = T.S_SAVE, onSave }) => (
  <button type="button" className={`${buttonCls} mt-4 min-h-12! w-full text-base!`} aria-disabled={busy || !on} onClick={() => on && !busy && onSave()}>
    {words}
  </button>
);

// ── "The job goes until": ten working days as buttons, or a date ──
// The days of the strip. Around a finish beyond the days that are held, the
// days off are read first: a day off never stands there as a working day.
// 'reading'; null: they could not be read, and the date field is left.
const useStrip = (data: ScheduleWindow, job: ScheduleJob): string[] | 'reading' | null => {
  const gaps = stripGaps(data, job);
  const key = gaps.map((g) => `${g.from} ${g.days}`).join();
  const [read, setRead] = useState<{ key: string; more: ScheduleWindow[] | null }>({ key: '', more: [] });
  useEffect(() => {
    if (key === '') return undefined;
    let alive = true;
    void Promise.all(
      gaps.map(async (g) => {
        try {
          const res = (await readDays(g.from, g.days)) as { status?: number; data?: unknown } | null | undefined;
          return res?.status === 200 && isWindow(res.data) ? res.data : null;
        } catch {
          return null;
        }
      }),
    ).then((all) => alive && setRead({ key, more: all.every((x) => x !== null) ? (all as ScheduleWindow[]) : null }));
    return () => {
      alive = false;
    };
  }, [key]);
  if (key === '') return stripDays(data, job);
  if (read.key !== key) return 'reading';
  return read.more && stripDays(withDaysOf(data, read.more), job);
};
const Until: FC<{ m: Model; job: ScheduleJob; press: (c: Change) => void }> = ({ m, job, press }) => {
  const id = useId();
  const [day, setDay] = useState('');
  const strip = useStrip(m.data, job);
  const go = (finish_date: string) => !m.busy && finish_date !== job.finish_date && press(jobDates(job.id, { finish_date }));
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="text-base font-semibold text-gray-900">
        {T.S_GOES_UNTIL}
      </h3>
      {strip === 'reading' && (
        <p role="status" className="mt-2 flex min-h-26 items-center text-base text-gray-600">
          {T.S_LOADING}
        </p>
      )}
      <div className="mt-2 grid grid-cols-5 gap-1.5">
        {(Array.isArray(strip) ? strip : []).map((d) => {
          const now = d === job.finish_date;
          const [name, date] = T.stripDay(d);
          return (
            <button
              key={d}
              type="button"
              aria-pressed={now}
              aria-disabled={m.busy || now}
              onClick={() => go(d)}
              className={`min-h-12 rounded-lg border px-0.5 py-1 text-center text-sm leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${
                now ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 bg-white text-gray-900 hover:bg-blue-50'
              }`}
            >
              <span className="block font-semibold">{name}</span> <span className="block whitespace-nowrap">{date}</span>
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <DayField label={T.S_ANOTHER_DAY} value={day} min={job.start_date} busy={m.busy} onChange={setDay} />
        </div>
        {isDay(day) && day !== job.finish_date && (
          <button type="button" className={buttonCls} aria-disabled={m.busy} onClick={() => go(day)}>
            {T.S_SAVE}
          </button>
        )}
      </div>
    </section>
  );
};

// ── "To another job": the job, then how long ──
const Away: FC<Shared & { booking: Booking; day: string; step: (to: string | null) => void; to: string | null; seen: string }> = ({ m, press, error, booking, day, step, to, seen }) => {
  const [typed, setTyped] = useState(day);
  const [until, setUntil] = useState('');
  const [waits, setWaits] = useState(false);
  const [toSeen, setToSeen] = useState('');
  if (to === null)
    return (
      <Pick
        items={jobsFor(m, day, booking.job_id)}
        busy={m.busy}
        onPick={(id) => {
          setToSeen(seenOf(m.data, id));
          step(id);
        }}
      />
    );
  // What he typed stays while it still fits the booking.
  const from = isDay(typed) && typed >= booking.first_day && typed <= booking.last_day ? typed : day;
  const days = workDaysOf(booking, from, 3, m.off);
  const last = isDay(until) && until >= from && until <= booking.last_day ? until : null;
  return (
    <>
      <DayField label={T.S_FROM} value={typed} min={booking.first_day} max={booking.last_day} busy={m.busy} onChange={setTyped} />
      <div className="mt-3 grid grid-cols-3 gap-2">
        {days.map((d, i) => (
          <button
            key={d}
            type="button"
            aria-pressed={last === d}
            onClick={() => setUntil(d)}
            className={`min-h-12 rounded-lg border text-base font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${last === d ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-white' : 'border-gray-300 bg-white text-gray-900 hover:bg-blue-50'}`}
          >
            {T.daysWords(i + 1)}
          </button>
        ))}
      </div>
      <div className="mt-3">
        <DayField label={T.S_OR_UNTIL} value={until} min={from} max={booking.last_day} busy={m.busy} onChange={setUntil} />
      </div>
      {last && <p className="mt-3 text-base font-medium text-gray-900">{T.longSpanOf(from, last, m.now)}</p>}
      <div className="mt-1">
        <Tick label={T.S_WAITS} on={waits} busy={m.busy} onChange={setWaits} />
      </div>
      <Save on={last !== null} busy={m.busy} onSave={() => press(away(m.label, booking, error ? seenOf(m.data, booking.job_id) : seen, { id: to, seen: error ? seenOf(m.data, to) : toSeen }, from, last!, waits))} />
    </>
  );
};

// ── "Change days", small and last ──
const Days: FC<Shared & { job: ScheduleJob; booking: Booking | null }> = ({ m, press, error, job, booking }) => {
  // As it was when he opened the form: `seen` goes with it. A refusal shows
  // the page as it is now and what he typed stays: the next "Save" is on top
  // of that.
  const [base] = useState({ booking, job });
  const was = base.booking;
  const [first, setFirst] = useState(was ? was.first_day : base.job.start_date);
  const [last, setLast] = useState(was ? was.last_day : base.job.finish_date ?? '');
  const [saturday, setSaturday] = useState(was?.saturday ?? false);
  const [sunday, setSunday] = useState(was?.sunday ?? false);
  const [start, setStart] = useState(was?.start_time ?? '');
  const [end, setEnd] = useState(was?.end_time ?? '');
  const good = isDay(first) && (isDay(last) || (!was && last === '' && base.job.finish_date === null));
  const fields: BookingFields = {};
  const dates: { start_date?: string; finish_date?: string } = {};
  if (was) {
    if (first !== was.first_day) fields.first_day = first;
    if (last !== was.last_day) fields.last_day = last;
    if (saturday !== was.saturday) fields.saturday = saturday;
    if (sunday !== was.sunday) fields.sunday = sunday;
    if ((start || null) !== was.start_time) fields.start_time = start || null;
    if ((end || null) !== was.end_time) fields.end_time = end || null;
  } else {
    if (first !== base.job.start_date) dates.start_date = first;
    if (last && last !== base.job.finish_date) dates.finish_date = last;
  }
  const some = Object.keys(was ? fields : dates).length > 0;
  const save = () => {
    if (!was) return press(jobDates(base.job.id, dates, error ? job.seen : base.job.seen));
    return press(booked(m.label, { ...was, seen: (error && booking?.seen) || was.seen }, fields));
  };
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <DayField label={T.S_FIRST_DAY} value={first} busy={m.busy} onChange={setFirst} />
        <DayField label={T.S_LAST_DAY} value={last} min={first} busy={m.busy} onChange={setLast} />
      </div>
      {was && (
        <div className="mt-2 grid grid-cols-2 gap-3">
          <Tick label={T.S_SATURDAY} on={saturday} busy={m.busy} onChange={setSaturday} />
          <Tick label={T.S_SUNDAY} on={sunday} busy={m.busy} onChange={setSunday} />
        </div>
      )}
      {was && m.byHour && (
        <div className="mt-2 grid grid-cols-2 gap-3">
          <Field label={T.S_FROM}>{(p) => <input {...p} type="time" className={fieldCls} value={start} aria-disabled={m.busy} onChange={(e) => !m.busy && setStart(e.target.value)} />}</Field>
          <Field label={T.S_TO}>{(p) => <input {...p} type="time" className={fieldCls} value={end} aria-disabled={m.busy} onChange={(e) => !m.busy && setEnd(e.target.value)} />}</Field>
        </div>
      )}
      <Save on={good && some} busy={m.busy} onSave={save} />
    </>
  );
};

// ── The panel of a bar ──
// Crews and machines to add: the free ones first. `first` to `last`: the days
// of the job that are still ahead.
const toAdd = (m: Model, kind: 'crew' | 'machine', job: ScheduleJob, first: string, last: string) => {
  const all: { id: string; title: string; state: string | null }[] =
    kind === 'crew'
      ? m.data.crews.filter((c) => c.active).map((c) => ({ id: c.id, title: m.crewLabel(c.id), state: null }))
      : m.data.machines.filter((x) => x.status !== 'retired').map((x) => ({ id: x.id, title: x.name, state: x.status === 'in_repair' ? T.S_IN_REPAIR : null }));
  return all
    .map(({ id, title, state }) => {
      const who = kind === 'crew' ? { crew_id: id } : { machine_id: id };
      const then = m.data.bookings.filter((b) => isWho(who, b) && touches(b.first_day, b.last_day, { from: first, to: last }));
      const names = [...new Set(then.map((b) => jobOf(m, b.job_id)?.job_name ?? ''))].filter(Boolean);
      return { id, title, busy: names.length > 0 || state !== null, hint: state ?? (names.length ? T.onJob(names.join(', ')) : T.S_FREE_THEN) };
    })
    .sort((a, b) => Number(a.busy) - Number(b.busy) || a.title.localeCompare(b.title, 'en', { numeric: true }));
};

const BarPanel: FC<Shared & { job: ScheduleJob; booking: Booking | null; day?: string; only?: 'until' }> = (p) => {
  const { m, label, press, error, onClose, job, booking, day, only } = p;
  const [step, setStep] = useState<Step>('main');
  const [to, setTo] = useState<string | null>(null);
  // Of the job he takes the crew from, as it was when he pressed "To another job".
  const [seen, setSeen] = useState('');
  const who = booking ? label(whoOf(booking)) : null;
  const past = job.finish_date !== null && job.finish_date < m.now;
  // Closed by someone while this was open: what the server would refuse goes.
  const shut = job.status !== 'open';
  const ahead = booking ? (day && worksOn(booking, day, m.off) ? day : workDaysOf(booking, m.now, 1, m.off)[0]) : undefined;
  const first = later2(job.start_date, m.now);
  const canAdd = job.finish_date !== null && !past && !shut;
  const sub = (
    <>
      <span className="block">{[job.job_number, who].filter(Boolean).join(' · ')}</span>
      <span className="block text-sm">{booking ? T.longSpanOf(booking.first_day, booking.last_day, m.now) : T.jobDays(job, jobEnd(job), m.now)}</span>
    </>
  );
  const shell = { busy: m.busy, error, onClose, sub, step: `${step}${to ?? ''}` };
  const back = () => (to !== null ? setTo(null) : setStep('main'));
  if (step === 'away' && booking && ahead) {
    const other = to === null ? undefined : jobOf(m, to);
    return (
      <Sheet {...shell} title={other ? T.goesTitle(who!, other) : T.S_WHICH_JOB} onBack={back}>
        <Away {...p} booking={booking} day={ahead} seen={seen} to={other ? to : null} step={setTo} />
      </Sheet>
    );
  }
  if (step === 'days')
    return (
      <Sheet {...shell} title={T.S_CHANGE_DAYS} sub={<>{[job.job_name, who].filter(Boolean).join(' · ')}</>} onBack={back}>
        <Days {...p} booking={booking} job={job} />
      </Sheet>
    );
  if (step === 'crew' || step === 'machine')
    return (
      <Sheet {...shell} title={step === 'crew' ? T.S_ADD_CREW : T.S_ADD_EQUIPMENT} onBack={back}>
        <Pick items={toAdd(m, step, job, first, job.finish_date!)} busy={m.busy} onPick={(id) => press(add(label, job.id, step === 'crew' ? { crew_id: id } : { machine_id: id }, first, job.finish_date!))} />
      </Sheet>
    );
  const big = (words: string, onPress: () => void) => (
    <button type="button" className={bigButton} aria-disabled={m.busy} onClick={() => !m.busy && onPress()}>
      {words}
    </button>
  );
  return (
    <Sheet {...shell} title={job.job_name}>
      <div className="grid gap-3">
        {!only && !past && !shut && (
          <button type="button" className={`${buttonCls} min-h-12! w-full text-base!`} aria-disabled={m.busy} onClick={() => !m.busy && press(later(m.data, [job.id], 1))}>
            {T.S_LATER}
          </button>
        )}
        {!shut && <Until m={m} job={job} press={press} />}
        {!only && (
          <>
            {booking && ahead && !past && !shut && big(T.S_TO_ANOTHER, () => {
              setSeen(seenOf(m.data, job.id));
              setStep('away');
            })}
            {booking && big(T.S_TAKE_OUT, () => press(takeOut(label, booking)))}
            {!booking && canAdd && big(T.S_ADD_CREW, () => setStep('crew'))}
            {!booking && canAdd && big(T.S_ADD_EQUIPMENT, () => setStep('machine'))}
          </>
        )}
        {big(T.S_OPEN_JOB, () => m.openJob(job.id))}
        {!only && !shut && (
          <div>
            <button type="button" className={quietButton} aria-disabled={m.busy} onClick={() => !m.busy && setStep('days')}>
              {T.S_CHANGE_DAYS}
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
};

// ── "+": that crew or machine, that day, which job ──
const AddPanel: FC<Shared & { who: Who; day: string }> = ({ m, label, press, error, onClose, who, day }) => {
  const [jobId, setJobId] = useState<string | null>(null);
  const [days, setDays] = useState<{ first: string; last: string } | null>(null);
  const [other, setOther] = useState(false);
  const job = jobId === null ? undefined : jobOf(m, jobId);
  const first = days?.first ?? day;
  const last = days?.last ?? (job?.finish_date && job.finish_date > day ? job.finish_date : day);
  return (
    <Sheet
      title={job ? T.goesTitle(label(who), job) : label(who)}
      sub={job ? undefined : `${T.longDayOf(day, m.now)}. ${T.S_WHICH_JOB}`}
      step={jobId ?? 'job'}
      busy={m.busy}
      error={error}
      onBack={job ? () => (setJobId(null), setDays(null), setOther(false)) : undefined}
      onClose={onClose}
    >
      {!job ? (
        <Pick items={jobsFor(m, day)} busy={m.busy} onPick={setJobId} />
      ) : (
        <>
          {other ? (
            <div className="grid grid-cols-2 gap-3">
              <DayField label={T.S_FIRST_DAY} value={first} busy={m.busy} onChange={(d) => setDays({ first: d, last })} />
              <DayField label={T.S_LAST_DAY} value={last} min={first} busy={m.busy} onChange={(d) => setDays({ first, last: d })} />
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-lg font-medium text-gray-900">{T.longSpanOf(first, last, m.now)}</p>
              <button type="button" className={quietButton} onClick={() => setOther(true)}>
                {T.S_OTHER_DAYS}
              </button>
            </div>
          )}
          <Save on={isDay(first) && isDay(last)} busy={m.busy} onSave={() => press(add(label, job.id, who, first, last))} />
        </>
      )}
    </Sheet>
  );
};

// ── "Place": the machines of the estimate that are not on the schedule ──
const PlacePanel: FC<Shared & { job: ScheduleJob }> = ({ m, label, press, error, onClose, job }) => {
  const open = job.machines_to_place;
  const [picked, setPicked] = useState<string | null>(null);
  const machine = open.length === 1 ? open[0] : open.find((x) => x.id === picked);
  const [first, setFirst] = useState(later2(job.start_date, m.now));
  const [last, setLast] = useState(job.finish_date !== null && job.finish_date >= later2(job.start_date, m.now) ? job.finish_date : '');
  return (
    <Sheet
      title={machine ? T.goesTitle(machine.name, job) : T.S_PLACE_EQUIPMENT}
      sub={machine ? undefined : T.jobTitle(job)}
      step={machine?.id ?? 'list'}
      busy={m.busy}
      error={error}
      onBack={machine && open.length > 1 ? () => setPicked(null) : undefined}
      onClose={onClose}
    >
      {!machine ? (
        <Pick items={open.map((x) => ({ id: x.id, title: x.name, hint: '' }))} busy={m.busy} onPick={setPicked} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <DayField label={T.S_FIRST_DAY} value={first} busy={m.busy} onChange={setFirst} />
            <DayField label={T.S_LAST_DAY} value={last} min={first} busy={m.busy} onChange={setLast} />
          </div>
          <Save on={isDay(first) && isDay(last)} busy={m.busy} onSave={() => press(add(label, job.id, { machine_id: machine.id }, first, last))} />
        </>
      )}
    </Sheet>
  );
};

// ── "Rain day" ──
const MOST_AT_ONCE = 50;
const RainJobs: FC<Pick<Shared, 'm' | 'press'> & { day: string; moved: string[] }> = ({ m, press, day, moved }) => {
  const jobs = jobsOn(m.data, day);
  // Ticked when it opens: all that this page has not moved for that day, fifty at most.
  const [ticked, setTicked] = useState(() => new Set(jobs.filter((j) => !moved.includes(j.id)).slice(0, MOST_AT_ONCE).map((j) => j.id)));
  const on = jobs.filter((j) => ticked.has(j.id));
  return (
    <>
      {jobs.length === 0 && <p className="mt-3 text-base text-gray-700">{T.S_NO_JOBS_THEN}</p>}
      <ul className="divide-y divide-gray-200">
        {jobs.map((j) => (
          <li key={j.id}>
            <Tick
              on={ticked.has(j.id)}
              busy={m.busy}
              onChange={(yes) =>
                setTicked((prev) => {
                  const next = new Set(prev);
                  if (yes && next.size < MOST_AT_ONCE) next.add(j.id);
                  else next.delete(j.id);
                  return next;
                })
              }
              label={
                <>
                  <span className="block font-semibold">{T.jobTitle(j)}</span>
                  {moved.includes(j.id) && <span className="block text-sm text-gray-600">{T.S_MOVED_ALREADY}</span>}
                </>
              }
            />
          </li>
        ))}
      </ul>
      {jobs.length > MOST_AT_ONCE && <p className="mt-2 text-sm text-gray-700">{T.S_FIFTY}</p>}
      <div className="sticky bottom-0 bg-white pb-1">
        <Save on={on.length > 0} busy={m.busy} words={T.S_MOVE_LATER} onSave={() => press(later(m.data, on.map((j) => j.id), 1, day))} />
      </div>
    </>
  );
};
// AM-586 4, AM-589 B 2: today's jobs, or those of the next day the company
// works; no "Today" when it opened without jobs today. The day it opened on, or
// he chose, stays that day, also when midnight passes while this is open.
const RainPanel: FC<Shared & { moved: Record<string, string[]> }> = ({ m, press, error, onClose, moved }) => {
  const { today } = m.data;
  const [chosen, setChosen] = useState(() => rainOpensOn(m.data));
  const day = chosen !== null && chosen > today ? chosen : today;
  const next = nextCompanyDay(m.data);
  const choices = [
    ...(day === today || jobsToday(m.data).length > 0 ? [{ d: today, words: [T.S_TODAY, T.stripDay(today).join(' ')] }] : []),
    ...(next === null ? [] : [{ d: next, words: T.nextDayWords(next, today) }]),
  ];
  return (
    <Sheet title={T.S_RAIN_DAY} step="rain" busy={m.busy} error={error} onClose={onClose}>
      <div className={`mb-2 grid gap-2 ${choices.length > 1 ? 'grid-cols-2' : ''}`}>
        {choices.map(({ d, words }) => (
          <button
            key={d}
            type="button"
            aria-pressed={d === day}
            aria-disabled={m.busy}
            onClick={() => !m.busy && setChosen(d)}
            className={`min-h-12 rounded-lg border px-2 py-1 text-center text-base leading-tight focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${
              d === day ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-300 bg-white text-gray-900 hover:bg-blue-50'
            }`}
          >
            <span className="block font-semibold">{words[0]}</span> <span className="block text-sm">{words[1]}</span>
          </button>
        ))}
      </div>
      <RainJobs key={day} m={m} press={press} day={day} moved={moved[day] ?? []} />
    </Sheet>
  );
};

export const Panels: FC<{ m: Model; at: PanelAt; label: Label; run: (change: Change) => Promise<Outcome>; moved: Record<string, string[]>; onClose: () => void }> = ({ m, at, label, run, moved, onClose }) => {
  const [error, setError] = useState<string | null>(null);
  const press = async (change: Change) => {
    setError(null);
    const out = await run(change);
    if (out === 'done') onClose();
    else if (out !== 'busy') setError(out.problem);
  };
  const shared: Shared = { m, label, error, onClose, press: (c) => void press(c) };
  if (at.what === 'rain') return <RainPanel {...shared} moved={moved} />;
  if (at.what === 'add') return <AddPanel {...shared} who={at.who} day={at.day} />;
  const booking = at.what === 'booking' ? m.data.bookings.find((b) => b.id === at.bookingId) ?? null : null;
  const job = at.what === 'booking' ? (booking ? jobOf(m, booking.job_id) : undefined) : jobOf(m, at.jobId);
  // Taken out by someone else while it was open: what was pressed is not there.
  if (!job) return <Sheet title={T.S_GONE} step="gone" busy={false} error={error} onClose={onClose}>{null}</Sheet>;
  if (at.what === 'place') return <PlacePanel {...shared} job={job} />;
  return <BarPanel {...shared} job={job} booking={booking} day={at.what === 'booking' ? at.day : undefined} only={at.what === 'until' ? 'until' : undefined} />;
};

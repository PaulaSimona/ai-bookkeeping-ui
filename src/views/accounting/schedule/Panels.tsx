// CON-8d (AM-581 2 to 4, 6, 7) — what opens when something of the schedule is
// pressed: the same panel from Crews, Equipment and Jobs, the "+" of an empty
// cell, "Place", another finish, and "Rain day". Few big buttons, one thing at
// a time; nothing asks "are you sure?".
//
// Two people at once (AM-591 A 1 to 3). A panel stands on what it was opened
// with, and sends that `seen`: what a quiet read brings in between is never
// taken for what he saw. Only "Someone changed this" (409, or the page found it
// at the press) gives it the newer one, and then the panel says under its title
// what it is now; what he typed stays. And what he chose (a machine, a crew, a
// job) is never another one by itself: gone, he is back at the list.
import { useEffect, useId, useRef, useState, type FC, type ReactNode } from 'react';
import { Field, buttonCls, fieldCls } from '@/views/accounting/construction/parts';
import { isWindow, readDays, type Booking, type BookingFields, type ScheduleJob, type ScheduleWindow } from '@/hooks/useSchedule';
import { add, away, booked, isWho, jobDates, later, takeOut, whoOf, type Change, type Label, type Moved, type Who } from './changes';
import { isDay, jobEnd, jobsOn, jobsToday, nextCompanyDay, rainOpensOn, stripDays, stripGaps, touches, withDaysOf, workDaysOf, worksOn } from './days';
import { jobOf, type Model } from './model';
import { Sheet, bigButton, quietButton } from './Sheet';
import * as T from './texts';
import type { Outcome, Refused } from './useChanges';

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
  // Why the last press was not stored; `tell`: said by the panel itself.
  told: Refused | null;
  tell: (told: Refused | null) => void;
  // What "Someone changed this" said last: also of a job or a booking that now
  // lies outside the days the page holds.
  kept: Moved | null;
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
// What a form stands on: what it was opened with, until "Someone changed this"
// said what it is now. Never what a quiet read brought.
const useBase = <V extends { id: string }>(opened: V | null, moved: V[] | undefined): [V | null, (v: V | null) => void] => {
  const [base, setBase] = useState(opened);
  const now = (base && moved?.find((x) => x.id === base.id)) ?? base;
  if (now !== base) setBase(now);
  return [now, setBase];
};
// "Now: Mon Jan 11 to Fri Jan 22, Crew 2": the days of a job and who is on it,
// or those of one booking.
const nowOfJob = (m: Model, label: Label, job: ScheduleJob, bookings: Booking[], named = false) =>
  T.nowWords(T.jobDays(job, jobEnd(job), m.now), [...new Set(bookings.filter((b) => b.job_id === job.id).sort((a, b) => Number(a.crew_id === null) - Number(b.crew_id === null)).map((b) => label(whoOf(b))))], named ? job.job_name : undefined);
const nowOfBooking = (m: Model, label: Label, b: Booking, job?: ScheduleJob) => T.nowWords(T.longSpanOf(b.first_day, b.last_day, m.now), [label(whoOf(b))], job?.job_name);
const nowOf = (m: Model, label: Label, moved: Moved | undefined, named = false): string[] =>
  !moved ? [] : moved.jobs.length ? moved.jobs.map((j) => nowOfJob(m, label, j, moved.bookings, named)) : moved.bookings.map((b) => nowOfBooking(m, label, b));
// "Change days" of a booking (AM-593): its own days, and the job's too where
// those are others.
const nowOfDays = (m: Model, label: Label, moved: Moved | undefined, booking: Booking | null): string[] => {
  const b = booking && moved?.bookings.find((x) => x.id === booking.id);
  const job = b && moved?.jobs.find((j) => j.id === b.job_id);
  if (!b || !job || (b.first_day === job.start_date && b.last_day === jobEnd(job))) return nowOf(m, label, moved);
  return [nowOfBooking(m, label, b), nowOfJob(m, label, job, moved!.bookings, true)];
};
// The job as the page has it, as "someone changed this" would say it.
const asNow = (m: Model, job: ScheduleJob): Moved => ({ jobs: [job], bookings: m.data.bookings.filter((b) => b.job_id === job.id) });
const later2 = (a: string, b: string) => (a > b ? a : b);

// ── A list to choose one of ──
const MANY = 8;
const SHOWN = 50;
const Pick: FC<{ items: { id: string; title: string; hint: string }[]; busy: boolean; onPick: (id: string) => void; last?: { title: string; hint: string; onPick: () => void } }> = ({ items, busy, onPick, last }) => {
  const [find, setFind] = useState('');
  const words = find.trim().toLowerCase();
  const found = words ? items.filter((i) => i.title.toLowerCase().includes(words)) : items;
  const row = (key: string, title: string, hint: string, go: () => void) => (
    <li key={key}>
      <button type="button" className={`${bigButton} flex-col items-start!`} aria-disabled={busy} onClick={() => !busy && go()}>
        <span className="block break-words">{title}</span>
        <span className="block text-sm font-normal text-gray-600">{hint}</span>
      </button>
    </li>
  );
  return (
    <>
      {items.length > MANY && <Field label={T.S_FIND}>{(p) => <input {...p} type="text" className={fieldCls} value={find} onChange={(e) => setFind(e.target.value)} />}</Field>}
      {found.length === 0 && <p className="mt-3 text-base text-gray-700">{T.S_NOT_FOUND}</p>}
      <ul className="mt-2 grid gap-2">
        {found.slice(0, SHOWN).map((i) => row(i.id, i.title, i.hint, () => onPick(i.id)))}
      </ul>
      {found.length > SHOWN && <p className="mt-2 text-sm text-gray-600">{T.andMore(found.length - SHOWN)}</p>}
      {last && <ul className="mt-2">{row('last', last.title, last.hint, last.onPick)}</ul>}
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
const Until: FC<{ m: Model; job: ScheduleJob; seen: string | undefined; press: (c: Change) => void }> = ({ m, job, seen, press }) => {
  const id = useId();
  const [day, setDay] = useState('');
  const strip = useStrip(m.data, job);
  const go = (finish_date: string) => !m.busy && finish_date !== job.finish_date && press(jobDates(job.id, { finish_date }, seen));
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

// ── "To another job", or none: then how long ──
// The day to begin with: the one he pressed, else the next this booking works.
const aheadOf = (m: Model, booking: Booking, day?: string): string | undefined => (day && worksOn(booking, day, m.off) ? day : workDaysOf(booking, m.now, 1, m.off)[0]);
const inside = (b: Booking, day: string) => isDay(day) && day >= b.first_day && day <= b.last_day;
// `to`: the other job as he was shown it; `alone`: no other job.
const Away: FC<Shared & { booking: Booking; job: ScheduleJob; day?: string; to: ScheduleJob | null; alone: boolean; choose: (to: ScheduleJob | null, none?: boolean) => void }> = (p) => {
  const { m, label, press, told, day, to, alone, choose } = p;
  // As he was shown them when he pressed "To another job".
  const [held] = useBase(p.booking, told?.moved?.bookings);
  const [job] = useBase<ScheduleJob>(p.job, told?.moved?.jobs);
  const booking = held!;
  const [typed, setTyped] = useState(aheadOf(m, booking, day) ?? booking.first_day);
  const [until, setUntil] = useState('');
  const [waits, setWaits] = useState(false);
  // Someone changed the booking: what he typed stays while it still fits it.
  const [at, setAt] = useState(booking);
  if (at !== booking) {
    setAt(booking);
    if (!inside(booking, typed)) setTyped(aheadOf(m, booking, day) ?? booking.first_day);
    if (until && !inside(booking, until)) setUntil('');
  }
  if (!to && !alone)
    return (
      <Pick
        items={jobsFor(m, typed || booking.first_day, job!.id)}
        busy={m.busy}
        onPick={(id) => choose(jobOf(m, id)!)}
        last={{ title: T.S_NO_OTHER_JOB, hint: T.S_OFF_OR_REPAIR, onPick: () => choose(null, true) }}
      />
    );
  const from = inside(booking, typed) ? typed : aheadOf(m, booking, day) ?? booking.first_day;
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
        <Tick label={to ? T.S_WAITS : T.S_JOB_WAITS} on={waits} busy={m.busy} onChange={setWaits} />
      </div>
      <Save on={last !== null} busy={m.busy} onSave={() => press(away(label, booking, job!.seen ?? '', to && { id: to.id, seen: to.seen ?? '' }, from, last!, waits))} />
    </>
  );
};

// ── "Change days", small and last ──
type Typed = Partial<Record<'first' | 'last' | 'start' | 'end', string> & Record<'saturday' | 'sunday', boolean>>;
const Days: FC<Shared & { job: ScheduleJob; jobSeen?: string; booking: Booking | null }> = ({ m, label, press, told, job, jobSeen, booking }) => {
  // As it was when he opened the form, or as "Someone changed this" said it is
  // now. Only what he typed himself is his: the rest follows, and is not sent.
  const [was] = useBase(booking, told?.moved?.bookings);
  const [base] = useBase<ScheduleJob>(job, told?.moved?.jobs);
  const [typed, setTyped] = useState<Typed>({});
  const set = (more: Typed) => setTyped((t) => ({ ...t, ...more }));
  const { first_day, last_day } = was ?? { first_day: base!.start_date, last_day: base!.finish_date ?? '' };
  const first = typed.first ?? first_day;
  const last = typed.last ?? last_day;
  const saturday = typed.saturday ?? was?.saturday ?? false;
  const sunday = typed.sunday ?? was?.sunday ?? false;
  const start = typed.start ?? was?.start_time ?? '';
  const end = typed.end ?? was?.end_time ?? '';
  const good = isDay(first) && (isDay(last) || (!was && last === '' && base!.finish_date === null));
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
    if (first !== base!.start_date) dates.start_date = first;
    if (last && last !== base!.finish_date) dates.finish_date = last;
  }
  const some = Object.keys(was ? fields : dates).length > 0;
  const save = () => press(was ? booked(label, was, fields, jobSeen) : jobDates(base!.id, dates, base!.seen));
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <DayField label={T.S_FIRST_DAY} value={first} busy={m.busy} onChange={(d) => set({ first: d })} />
        <DayField label={T.S_LAST_DAY} value={last} min={first} busy={m.busy} onChange={(d) => set({ last: d })} />
      </div>
      {was && (
        <div className="mt-2 grid grid-cols-2 gap-3">
          <Tick label={T.S_SATURDAY} on={saturday} busy={m.busy} onChange={(on) => set({ saturday: on })} />
          <Tick label={T.S_SUNDAY} on={sunday} busy={m.busy} onChange={(on) => set({ sunday: on })} />
        </div>
      )}
      {was && m.byHour && (
        <div className="mt-2 grid grid-cols-2 gap-3">
          <Field label={T.S_FROM}>{(p) => <input {...p} type="time" className={fieldCls} value={start} aria-disabled={m.busy} onChange={(e) => !m.busy && set({ start: e.target.value })} />}</Field>
          <Field label={T.S_TO}>{(p) => <input {...p} type="time" className={fieldCls} value={end} aria-disabled={m.busy} onChange={(e) => !m.busy && set({ end: e.target.value })} />}</Field>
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

const sameWho = (a: Who, b: Who) => JSON.stringify(a) === JSON.stringify(b);
const BarPanel: FC<Shared & { job: ScheduleJob; booking: Booking | null; day?: string; only?: 'until' }> = (p) => {
  const { m, label, press, told, tell, kept, onClose, job, booking, day, only } = p;
  const [step, setStep] = useState<Step>('main');
  const moved = told?.moved;
  // What the big buttons stand on: the panel as it was opened.
  const [base] = useBase<ScheduleJob>(job, moved?.jobs);
  const [held] = useBase(booking, moved?.bookings);
  // "To another job": the one he chose, as he was shown it, or none.
  const [to, setTo] = useBase<ScheduleJob>(null, moved?.jobs);
  const [alone, setAlone] = useState(false);
  const [lostWords, setLost] = useState<string | null>(null);
  // Someone put another crew in its place: this is not the one he chose.
  const [chosen, setChosen] = useState<Who | null>(booking && whoOf(booking));
  const other = !m.busy && !!booking && !!chosen && !sameWho(chosen, whoOf(booking));
  useEffect(() => {
    if (!other) return;
    setChosen(whoOf(booking!));
    setStep('main');
    setTo(null);
    setAlone(false);
    if (!moved) tell({ problem: T.S_MOVED_ON, moved: asNow(m, job) });
  }, [other]);
  // The other job was closed, or is not there any more: back to the list.
  const toNow = to ? jobOf(m, to.id) ?? kept?.jobs.find((j) => j.id === to.id) : undefined;
  const lost = !m.busy && !!to && toNow?.status !== 'open';
  useEffect(() => {
    if (!lost) return;
    setLost(toNow ? T.closedChoose(to!.job_name) : T.S_MOVED_ON);
    setTo(null);
  }, [lost]);
  const choose = (job: ScheduleJob | null, none = false) => {
    tell(null);
    setLost(null);
    setTo(job);
    setAlone(none);
  };
  const go = (next: Step) => {
    choose(null);
    setStep(next);
  };

  const who = booking ? label(whoOf(booking)) : null;
  const past = job.finish_date !== null && job.finish_date < m.now;
  // Closed by someone while this was open: what the server would refuse goes.
  const shut = job.status !== 'open';
  const ahead = booking ? aheadOf(m, booking, day) : undefined;
  const first = later2(job.start_date, m.now);
  const canAdd = job.finish_date !== null && !past && !shut;
  const sub = (
    <>
      <span className="block">{[job.job_number, who].filter(Boolean).join(' · ')}</span>
      {!moved && <span className="block text-sm">{booking ? T.longSpanOf(booking.first_day, booking.last_day, m.now) : T.jobDays(job, jobEnd(job), m.now)}</span>}
    </>
  );
  const shell = { busy: m.busy, error: told?.problem ?? null, now: nowOf(m, label, moved), onClose, sub, step: `${step}${alone ? 'none' : to?.id ?? ''}` };
  if (step === 'away' && booking && !other) {
    const there = lost ? null : to;
    // Which of the two jobs is meant is said by its name.
    const now = (moved?.jobs ?? []).map((j) => {
      const b = j.id === job.id ? moved!.bookings.find((x) => x.id === booking.id) : undefined;
      return b ? nowOfBooking(m, label, b, j) : nowOfJob(m, label, j, moved!.bookings, true);
    });
    return (
      <Sheet
        {...shell}
        error={lostWords ?? shell.error}
        now={now}
        title={alone ? T.offTitle(who!, job) : there ? T.goesTitle(who!, there) : T.S_WHICH_JOB}
        onBack={() => (there || alone ? choose(null) : go('main'))}
      >
        <Away {...p} booking={booking} job={job} to={there} alone={alone} choose={choose} />
      </Sheet>
    );
  }
  if (step === 'days')
    return (
      <Sheet {...shell} now={nowOfDays(m, label, moved, booking)} title={T.S_CHANGE_DAYS} sub={<>{[job.job_name, who].filter(Boolean).join(' · ')}</>} onBack={() => go('main')}>
        <Days {...p} booking={booking} job={job} jobSeen={base!.seen} />
      </Sheet>
    );
  if ((step === 'crew' || step === 'machine') && canAdd)
    return (
      <Sheet {...shell} title={step === 'crew' ? T.S_ADD_CREW : T.S_ADD_EQUIPMENT} onBack={() => go('main')}>
        <Pick items={toAdd(m, step, job, first, job.finish_date!)} busy={m.busy} onPick={(id) => press(add(label, job.id, step === 'crew' ? { crew_id: id } : { machine_id: id }, first, job.finish_date!, base!.seen))} />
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
          <button type="button" className={`${buttonCls} min-h-12! w-full text-base!`} aria-disabled={m.busy} onClick={() => !m.busy && press(later(m.data, [job.id], 1, undefined, new Map([[job.id, base!.seen ?? '']])))}>
            {T.S_LATER}
          </button>
        )}
        {!shut && <Until m={m} job={job} seen={base!.seen} press={press} />}
        {!only && (
          <>
            {booking && ahead && !past && !shut && big(T.S_TO_ANOTHER, () => go('away'))}
            {booking && big(T.S_TAKE_OUT, () => press(takeOut(label, held!)))}
            {!booking && canAdd && big(T.S_ADD_CREW, () => go('crew'))}
            {!booking && canAdd && big(T.S_ADD_EQUIPMENT, () => go('machine'))}
          </>
        )}
        {big(T.S_OPEN_JOB, () => m.openJob(job.id))}
        {!only && !shut && (
          <div>
            <button type="button" className={quietButton} aria-disabled={m.busy} onClick={() => !m.busy && go('days')}>
              {T.S_CHANGE_DAYS}
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
};

// ── "+": that crew or machine, that day, which job ──
const AddPanel: FC<Shared & { who: Who; day: string }> = ({ m, label, press, told, tell, onClose, who, day }) => {
  const moved = told?.moved;
  const [picked, setPicked] = useBase<ScheduleJob>(null, moved?.jobs);
  const [days, setDays] = useState<{ first?: string; last?: string }>({});
  const [other, setOther] = useState(false);
  const [lostWords, setLost] = useState<string | null>(null);
  const live = picked ? jobOf(m, picked.id) : undefined;
  // Closed, or not there any more: back to the list.
  const lost = !m.busy && !!picked && live?.status !== 'open';
  useEffect(() => {
    if (!lost) return;
    setLost(live ? T.closedChoose(live.job_name) : T.S_MOVED_ON);
    setPicked(null);
  }, [lost]);
  const choose = (next: ScheduleJob | null) => {
    tell(null);
    setLost(null);
    setPicked(next);
    setDays({});
    setOther(false);
  };
  const job = picked && !lost ? live ?? picked : null;
  // AM-591 A 7: a job that begins later is filled in with its own days.
  const begins = job && job.start_date > day ? job.start_date : day;
  const first = days.first ?? begins;
  const last = days.last ?? (job?.finish_date && job.finish_date > begins ? job.finish_date : begins);
  return (
    <Sheet
      title={job ? T.goesTitle(label(who), job) : label(who)}
      sub={job ? undefined : `${T.longDayOf(day, m.now)}. ${T.S_WHICH_JOB}`}
      step={job?.id ?? 'job'}
      busy={m.busy}
      error={lostWords ?? told?.problem ?? null}
      now={nowOf(m, label, moved)}
      onBack={job ? () => choose(null) : undefined}
      onClose={onClose}
    >
      {!job ? (
        <Pick items={jobsFor(m, day)} busy={m.busy} onPick={(id) => choose(jobOf(m, id)!)} />
      ) : (
        <>
          {other ? (
            <div className="grid grid-cols-2 gap-3">
              <DayField label={T.S_FIRST_DAY} value={first} busy={m.busy} onChange={(d) => setDays((x) => ({ ...x, first: d }))} />
              <DayField label={T.S_LAST_DAY} value={last} min={first} busy={m.busy} onChange={(d) => setDays((x) => ({ ...x, last: d }))} />
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-lg font-medium text-gray-900">{T.longSpanOf(first, last, m.now)}</p>
              <button type="button" className={quietButton} onClick={() => setOther(true)}>
                {T.S_OTHER_DAYS}
              </button>
            </div>
          )}
          {isDay(first) && first < job.start_date && <p className="mt-3 text-base font-medium text-gray-900">{T.willBegin(job, first, m.now)}</p>}
          <Save on={isDay(first) && isDay(last)} busy={m.busy} onSave={() => press(add(label, job.id, who, first, last, picked!.seen))} />
        </>
      )}
    </Sheet>
  );
};

// ── "Place": the machines of the estimate that are not on the schedule ──
const PlacePanel: FC<Shared & { job: ScheduleJob }> = ({ m, label, press, told, tell, onClose, job }) => {
  const open = job.machines_to_place;
  const moved = told?.moved;
  const [base] = useBase<ScheduleJob>(job, moved?.jobs);
  // The one he picked, or the only one there was when this opened: never
  // another one because that one is gone (AM-591 A 1).
  const [picked, setPicked] = useState(open.length === 1 ? open[0] : null);
  const lost = !m.busy && !!picked && !open.some((x) => x.id === picked.id);
  useEffect(() => {
    if (!lost) return;
    setPicked(null);
    if (!moved) tell({ problem: T.S_MOVED_ON, moved: asNow(m, job) });
  }, [lost]);
  const pick = (next: { id: string; name: string } | null) => {
    tell(null);
    setPicked(next);
  };
  const machine = lost ? null : picked;
  const [typed, setTyped] = useState<{ first?: string; last?: string }>({});
  const begins = later2(job.start_date, m.now);
  const first = typed.first ?? begins;
  const last = typed.last ?? (job.finish_date !== null && job.finish_date >= begins ? job.finish_date : '');
  return (
    <Sheet
      title={machine ? T.goesTitle(machine.name, job) : T.S_PLACE_EQUIPMENT}
      sub={machine ? undefined : T.jobTitle(job)}
      step={machine?.id ?? 'list'}
      busy={m.busy}
      error={told?.problem ?? null}
      now={nowOf(m, label, moved)}
      onBack={machine && open.length > 1 ? () => pick(null) : undefined}
      onClose={onClose}
    >
      {!machine ? (
        <Pick items={open.map((x) => ({ id: x.id, title: x.name, hint: '' }))} busy={m.busy} onPick={(id) => pick(open.find((x) => x.id === id)!)} />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3">
            <DayField label={T.S_FIRST_DAY} value={first} busy={m.busy} onChange={(d) => setTyped((x) => ({ ...x, first: d }))} />
            <DayField label={T.S_LAST_DAY} value={last} min={first} busy={m.busy} onChange={(d) => setTyped((x) => ({ ...x, last: d }))} />
          </div>
          <Save on={isDay(first) && isDay(last)} busy={m.busy} onSave={() => press(add(label, job.id, { machine_id: machine.id }, first, last, base!.seen))} />
        </>
      )}
    </Sheet>
  );
};

// ── "Rain day" ──
const MOST_AT_ONCE = 50;
// So many jobs say under the title what they are now; the others in their row.
const FEW_NOW = 3;
const RainJobs: FC<Shared & { day: string; moved: string[]; seen: ReadonlyMap<string, string> }> = ({ m, label, press, told, day, moved, seen }) => {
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
                  {(told?.moved?.jobs ?? []).slice(FEW_NOW).map((x) => x.id).includes(j.id) && <span className="block text-sm font-semibold text-gray-900">{nowOfJob(m, label, j, m.data.bookings)}</span>}
                  {moved.includes(j.id) && <span className="block text-sm text-gray-600">{T.S_MOVED_ALREADY}</span>}
                </>
              }
            />
          </li>
        ))}
      </ul>
      {jobs.length > MOST_AT_ONCE && <p className="mt-2 text-sm text-gray-700">{T.S_FIFTY}</p>}
      <div className="sticky bottom-0 bg-white pb-1">
        <Save on={on.length > 0} busy={m.busy} words={T.S_MOVE_LATER} onSave={() => press(later(m.data, on.map((j) => j.id), 1, day, seen))} />
      </div>
    </>
  );
};
// AM-586 4, AM-589 B 2: today's jobs, or those of the next day the company
// works; no "Today" when it opened without jobs today. The day it opened on, or
// he chose, stays that day, also when midnight passes while this is open.
const RainPanel: FC<Shared & { moved: Record<string, string[]> }> = (p) => {
  const { m, label, told, onClose, moved } = p;
  const { today } = m.data;
  const [chosen, setChosen] = useState(() => rainOpensOn(m.data));
  const day = chosen !== null && chosen > today ? chosen : today;
  // Each job as this panel first showed it, or as "Someone changed this" did.
  const seen = useRef(new Map<string, string>()).current;
  for (const j of m.data.jobs) if (j.seen && !seen.has(j.id)) seen.set(j.id, j.seen);
  for (const j of told?.moved?.jobs ?? []) if (j.seen) seen.set(j.id, j.seen);
  const now = nowOf(m, label, told?.moved, true);
  const nowFew = now.length > FEW_NOW ? [...now.slice(0, FEW_NOW), T.andMore(now.length - FEW_NOW)] : now;
  const next = nextCompanyDay(m.data);
  const choices = [
    ...(day === today || jobsToday(m.data).length > 0 ? [{ d: today, words: [T.S_TODAY, T.stripDay(today).join(' ')] }] : []),
    ...(next === null ? [] : [{ d: next, words: T.nextDayWords(next, today) }]),
  ];
  return (
    <Sheet title={T.S_RAIN_DAY} step="rain" busy={m.busy} error={told?.problem ?? null} now={nowFew} onClose={onClose}>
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
      <RainJobs key={day} {...p} day={day} moved={moved[day] ?? []} seen={seen} />
    </Sheet>
  );
};

export const Panels: FC<{ m: Model; at: PanelAt; label: Label; run: (change: Change) => Promise<Outcome>; moved: Record<string, string[]>; onClose: () => void }> = ({ m, at, label, run, moved, onClose }) => {
  const [told, tell] = useState<Refused | null>(null);
  const [kept, setKept] = useState<Moved | null>(null);
  const lastJob = useRef<ScheduleJob | null>(null);
  const press = async (change: Change) => {
    if (m.busy) return;
    tell(null);
    const out = await run(change);
    if (out === 'done') onClose();
    else if (out !== 'busy') {
      tell(out);
      if (out.moved) setKept(out.moved);
      else if (out.gone) setKept(null);
    }
  };
  const shared: Shared = { m, label, told, tell, kept, onClose, press: (c) => void press(c) };
  if (at.what === 'rain') return <RainPanel {...shared} moved={moved} />;
  if (at.what === 'add') return <AddPanel {...shared} who={at.who} day={at.day} />;
  const booking = at.what === 'booking' ? (m.data.bookings.find((b) => b.id === at.bookingId) ?? kept?.bookings.find((b) => b.id === at.bookingId) ?? null) : null;
  const jobId = at.what === 'booking' ? booking?.job_id : at.jobId;
  const there = jobId === undefined ? undefined : jobOf(m, jobId) ?? kept?.jobs.find((j) => j.id === jobId);
  if (there) lastJob.current = there;
  const job = there ?? (kept && booking && lastJob.current?.id === jobId ? lastJob.current : undefined);
  // Taken out by someone else while it was open: what was pressed is not there.
  if (!job) return <Sheet title={T.S_GONE} step="gone" busy={false} error={told?.problem ?? null} onClose={onClose}>{null}</Sheet>;
  if (at.what === 'place') return <PlacePanel {...shared} job={job} />;
  return <BarPanel {...shared} job={job} booking={booking} day={at.what === 'booking' ? at.day : undefined} only={at.what === 'until' ? 'until' : undefined} />;
};

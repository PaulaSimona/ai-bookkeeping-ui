// CON-8c — what the page, the phone's list and the sheet of paper all read:
// one answer of the server with the days that are shown, and the small parts
// they share.
import { useId, type FC, type ReactNode } from 'react';
import { Hidden, button2Cls, linkCls } from '@/views/accounting/construction/parts';
import type { AskedJob, Booking, Conflict, ScheduleCrew, ScheduleJob, ScheduleWindow } from '@/hooks/useSchedule';
import { jobEnd, lanesOf, plusDays, redOf, touches, worksWithin, type Bar, type Column, type Span, type View } from './days';
import * as T from './texts';
import { tintOf, type Tint } from './tints';
import type { Label } from './changes';

export interface Model {
  data: ScheduleWindow;
  view: View;
  span: Span;
  columns: Column[];
  off: Map<string, string>;
  now: string;
  byHour: boolean;
  crewLabel: (id: string) => string;
  // A crew or a machine by its name.
  label: Label;
  // The conflicts that touch the days shown.
  conflicts: Conflict[];
  pointed: string[];
  openJob: (jobId: string, dates?: boolean) => void;
  putAway: (job: ScheduleJob) => void;
  busy: boolean;
  tints: Map<string, Tint>;
  // The crews of the jobs past their finish, from there to today (drawn only).
  late: Booking[];
  // The foremen of each crew, for the paper.
  foremen: Map<string, string[]>;
  // There is an open job to choose in the days that are held: else no "+".
  canAdd: boolean;
  // What opens the panel; null on an older server, where a bar opens its job.
  open: Opens | null;
}
export interface Opens {
  // `day`: the day of the bar that was pressed, when the grid knows it.
  booking: (b: Booking, day?: string) => void;
  job: (jobId: string) => void;
  // Another finish for a job of a list; `hint`: a day on which it is there.
  until: (jobId: string, hint?: string) => void;
  place: (jobId: string) => void;
  // An empty cell, or the "+" beside a name.
  add: (who: { crew_id: string } | { machine_id: string }, day: string) => void;
}

const byName = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

export const jobOf = (m: Model, jobId: string) => m.data.jobs.find((j) => j.id === jobId);
export const lanesFor = (m: Model, bookings: Booking[]): Bar[][] => lanesOf(bookings, m.columns, m.off);
// Who works in the days shown, not whose booking only touches them (R-12).
const worksHere = (m: Model) => (b: Booking) => worksWithin(b, m.span.from, m.span.to, m.off);
export const redHere = (m: Model, b: Booking, span: Span = m.span) => redOf(m.conflicts, b, span, m.data.bookings, m.off, m.byHour);
export const isLate = (m: Model, b: Booking) => m.late.includes(b);
export const tintFor = (m: Model, job: ScheduleJob | undefined): Tint => (job && m.tints.get(job.id)) || tintOf(job?.job_number ?? '');
export const crewsOf = (m: Model): { crew: ScheduleCrew; label: string; bookings: Booking[] }[] =>
  m.data.crews
    .map((crew) => ({ crew, label: m.crewLabel(crew.id), bookings: [...m.data.bookings, ...m.late].filter((b) => b.crew_id === crew.id).filter(worksHere(m)) }))
    .filter((r) => r.crew.active || r.bookings.length > 0)
    .sort((a, b) => byName(a.label, b.label));
export const machinesOf = (m: Model) =>
  m.data.machines
    .map((machine) => {
      const bookings = m.data.bookings.filter((b) => b.machine_id === machine.id).filter(worksHere(m));
      return { machine, bookings, booked: lanesFor(m, bookings).length > 0 };
    })
    .sort((a, b) => byName(a.machine.name, b.machine.name));
// The jobs of the days shown; a job that is asked for a date stands in its
// own group and is named once.
export const jobsOf = (m: Model): ScheduleJob[] => {
  const asked = new Set(needDate(m.data).map((a) => a.job_id));
  return m.data.jobs.filter((j) => !asked.has(j.id) && (touches(j.start_date, jobEnd(j), m.span) || m.data.bookings.some((b) => b.job_id === j.id && touches(b.first_day, b.last_day, m.span))));
};
export const crewsOn = (m: Model, job: ScheduleJob): string[] => {
  const ids = new Set(m.data.bookings.filter((b) => b.job_id === job.id && b.crew_id && touches(b.first_day, b.last_day, m.span)).map((b) => b.crew_id as string));
  return [...ids].map(m.crewLabel).sort(byName);
};

// The machines booked on the job of this booking in the days of the sheet.
export const machinesWith = (m: Model, booking: Booking): string[] => {
  const ids = new Set(m.data.bookings.filter((b) => b.machine_id !== null && b.job_id === booking.job_id).filter(worksHere(m)).map((b) => b.machine_id));
  return m.data.machines.filter((x) => ids.has(x.id)).map((x) => x.name).sort(byName);
};

// The jobs that need a date: those the server asks about, and a job on the
// schedule whose finish was taken away (R-7). A job past its finish has one:
// it stands in a list of its own (AM-577 C 1).
export const needDate = (data: ScheduleWindow): AskedJob[] => data.asked.filter((a) => a.ask !== 'past_finish');
export const askedOf = (m: Model): AskedJob[] => {
  const known = new Set(needDate(m.data).map((a) => a.job_id));
  const lost = m.data.jobs.filter((j) => j.status === 'open' && j.finish_date === null && !known.has(j.id));
  return [...needDate(m.data), ...lost.map((j) => ({ job_id: j.id, job_number: j.job_number, job_name: j.job_name, ask: 'finish' as const }))];
};

// "Crew 2 on 27-001 Maple St, Mon Jan 4 to Fri Jan 15. Crew 2 on two jobs, Tue Jan 12."
export const bookingSentence = (m: Model, b: Booking, who: string): string => {
  const job = jobOf(m, b.job_id);
  const hours = T.hoursOf(b, m.byHour);
  if (job && isLate(m, b)) return `${who} on ${T.jobTitle(job)}, ${T.S_PAST_FINISH}. ${T.finishWas(plusDays(b.first_day, -1), m.now)}`;
  const wrong = redHere(m, b).map((c) => T.conflictWords(c, m.data, m.crewLabel));
  return [`${who} on ${job ? T.jobTitle(job) : 'a job'}, ${T.longSpanOf(b.first_day, b.last_day, m.now)}${hours ? `, ${hours}` : ''}${job?.status === 'closed' ? ', closed' : ''}`, ...wrong].join('. ') + '.';
};
export const crewAmber = (m: Model, crewId: string): string | null => {
  const c = m.conflicts.find((x) => x.crew_id === crewId && (x.kind === 'crew_nobody' || x.kind === 'crew_no_foreman'));
  return c ? (c.kind === 'crew_nobody' ? T.S_NOBODY : T.S_NO_FOREMAN) : null;
};
// "No crew yet" for a job nobody is booked on at all; else the days.
export const noCrew = (m: Model, job: ScheduleJob): string | null => {
  const mine = m.conflicts.filter((c) => c.kind === 'job_no_crew' && c.job_id === job.id);
  if (!mine.length) return null;
  const never = !m.data.bookings.some((b) => b.job_id === job.id && b.crew_id);
  if (never && job.start_date >= m.data.from && job.finish_date !== null && job.finish_date <= m.data.to) return T.S_NO_CREW_YET;
  // Cut at the last day that is on the page: never "to Sunday".
  const end = m.columns[m.columns.length - 1];
  const edge = end.week ? plusDays(end.last, -2) : end.last;
  const clip = (c: Conflict) => [c.first_day > m.span.from ? c.first_day : m.span.from, c.last_day < edge ? c.last_day : edge] as const;
  return T.noCrewWords(...clip(mine[0]), m.now) + mine.slice(1).map((c) => `, ${T.spanOf(...clip(c), m.now)}`).join('');
};

// ── Small parts ──────────────────────────────────────────────────────────────
// The amber box is left for a job without a crew and a job without a date
// (AM-575 3); a crew says what it misses in amber words, without a box.
export const AmberWords: FC<{ children: ReactNode }> = ({ children }) => <span className="text-sm font-medium text-amber-800">{children}</span>;
export const Amber: FC<{ children: ReactNode }> = ({ children }) => (
  <span className="inline-block rounded-md border border-amber-300 bg-amber-100 px-2 py-0.5 text-sm font-medium text-amber-900 [print-color-adjust:exact]">{children}</span>
);
export const Red: FC<{ children: ReactNode }> = ({ children }) => (
  <span className="inline-block rounded-md border border-red-600 bg-red-50 px-2 py-0.5 text-sm font-semibold text-red-800">{children}</span>
);
export const Grey: FC<{ children: ReactNode }> = ({ children }) => (
  <span className="inline-block rounded-md bg-gray-100 px-2 py-0.5 text-sm font-medium text-gray-600">{children}</span>
);

export const smallButton = `${button2Cls} bg-white`;
// 44 px to press on a phone, a small link to look at.
const smallLink = `${linkCls} inline-flex min-h-6 items-center text-sm max-md:min-h-11`;
// A button named by its own words and the job's (never an aria-label: R-4).
export const JobButton: FC<{ words: string; title: string; off?: boolean; link?: boolean; onPress: () => void }> = ({ words, title, off = false, link = false, onPress }) => {
  const own = useId();
  const job = useId();
  return (
    <>
      <Hidden id={job}>{title}</Hidden>
      <button id={own} type="button" aria-labelledby={`${own} ${job}`} aria-disabled={off} className={link ? smallLink : smallButton} onClick={() => !off && onPress()}>
        {words}
      </button>
    </>
  );
};

// What is said about a job under its bar: grey for the first plan, amber for
// what is missing. Null when there is nothing to say.
export const jobNotes = (m: Model, job: ScheduleJob): ReactNode => {
  const planned = T.plannedWords(job, m.now);
  const crew = noCrew(m, job);
  const place = job.machines_to_place;
  const until = job.status === 'open' && job.finish_date === null;
  if (!planned && !crew && !place.length && !until) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {crew && <Amber>{crew}</Amber>}
      {place.length > 0 && (
        <span className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-gray-600">{T.toPlaceWords(place)}</span>
          {m.open && <JobButton link words={T.S_PLACE} title={T.jobTitle(job)} off={m.busy} onPress={() => m.open!.place(job.id)} />}
          <JobButton link words={T.S_NOT_NEEDED} title={T.jobTitle(job)} off={m.busy} onPress={() => m.putAway(job)} />
        </span>
      )}
      {until && (
        <span className="flex flex-wrap items-center gap-2">
          <Amber>{T.S_NEEDS_DATE}</Amber>
          <JobButton words={T.S_UNTIL_WHEN} title={T.jobTitle(job)} onPress={() => (m.open ? m.open.until(job.id) : m.openJob(job.id, true))} />
        </span>
      )}
      {planned && <span className="text-sm text-gray-500">{planned}</span>}
    </div>
  );
};

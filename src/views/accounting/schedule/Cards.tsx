// CON-8c, CON-8d — the three cards from 768 px up (trace 8.2): Crews, Equipment,
// Jobs, each a grid over the same days. Also the crews' grid on paper.
import { useState, type FC, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { button2Cls, linkCls } from '@/views/accounting/construction/parts';
import { CONSTRUCTION_TAB_PATH } from '@/views/accounting/construction/ConstructionSetupPage';
import type { AskedJob, Booking, ScheduleJob } from '@/hooks/useSchedule';
import { cutAt, jobEnd, jobPieces, noJobAtAll, worksAfter, worksBefore, type Bar } from './days';
import { BarBox, GridTable, type Cell, type GridRow } from './GridTable';
import { AmberWords, Grey, JobButton, Red, bookingSentence, crewAmber, crewsOf, crewsOn, isLate, jobNotes, jobOf, jobsOf, lanesFor, machinesOf, machinesWith, needDate, redHere, tintFor, type Model } from './model';
import * as T from './texts';

// Not t2/Card: that one hides what overflows, and the days' heads stick to
// the top of the page while fifty crews go by.
export const Panel: FC<{ id: string; title: string; right?: ReactNode; children: ReactNode }> = ({ id, title, right, children }) => (
  <section aria-labelledby={`${id}-title`} className="mt-5 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h2 id={`${id}-title`} tabIndex={-1} className="text-xl font-semibold text-gray-900 focus:outline-none">
        {title}
      </h2>
      {right}
    </div>
    {children}
  </section>
);

const bars = (m: Model, bookings: Booking[], who: string, paper: boolean): Cell[][] => {
  const wrong = (booking: Booking, column: number) => redHere(m, booking, { from: m.columns[column].first, to: m.columns[column].last });
  const cell = ({ booking, piece }: Bar, _: number, lane: Bar[]): Cell => {
    const mine = lane.filter((b) => b.booking === booking);
    const job = jobOf(m, booking.job_id);
    const here = { from: m.columns[piece.at].first, to: m.columns[piece.at + piece.wide - 1].last };
    const red = redHere(m, booking, here);
    const late = isLate(m, booking);
    const twice = T.most(red.filter((c) => c.kind !== 'machine_in_repair'), m.data);
    const hours = T.hoursOf(booking, m.byHour);
    const narrow = m.columns.length > 8;
    // One narrow column has room for the number only (R-14); the sentence says
    // the rest, and "In repair now" stands at the machine's name.
    const tight = narrow && piece.wide === 1;
    const word = !red.length ? null : !tight ? T.barWord(twice ?? red[0], m.data) : twice ? T.barNumber(twice, m.data) : null;
    return {
      ...piece,
      node: (
        <BarBox
          id={booking.id}
          tone={red.length ? 'red' : late ? 'amber' : 'plain'}
          tint={tintFor(m, job)}
          sentence={bookingSentence(m, booking, who)}
          before={worksBefore(booking, m.span.from, m.off) && piece === mine[0].piece}
          after={worksAfter(booking, m.span.to, m.off) && piece === mine[mine.length - 1].piece}
          pointed={m.pointed.includes(booking.id)}
          tight={tight}
          onOpen={paper ? undefined : (part) => openBooking(m, booking, part === null || m.view === 'all' ? undefined : m.columns[piece.at + Math.floor(part * piece.wide)].first)}
        >
          {narrow ? (
            <span className="block truncate text-xs font-semibold">{job ? T.barTitle(job) : ''}</span>
          ) : (
            <>
              <span className="block truncate text-sm font-semibold">{job?.job_name}</span>
              <span className="block truncate text-xs">{job?.job_number}</span>
            </>
          )}
          {hours && !tight && <span className="block text-xs">{hours}</span>}
          {word && <span className="block text-xs font-bold text-red-700">{word}</span>}
          {job?.status === 'closed' && !tight && <span className="block text-xs">{T.S_CLOSED}</span>}
          {late && <span className={`block font-bold text-amber-900 ${tight ? 'text-[10px] leading-3' : 'text-xs'}`}>{T.S_PAST_FINISH}</span>}
          {paper && job?.site_address && <span className="block break-words text-xs">{job.site_address}</span>}
          {paper && m.view !== 'all' && machinesWith(m, booking).length > 0 && <span className="block break-words text-xs">{machinesWith(m, booking).join(', ')}</span>}
        </BarBox>
      ),
    };
  };
  return lanesFor(m, bookings).map((lane) =>
    lane.flatMap(({ booking, piece }) => cutAt(piece, (column) => wrong(booking, column).length > 0).map((part) => ({ booking, piece: part }))).map(cell),
  );
};

// On an older server, and for a closed job, a bar opens its job.
export const openBooking = (m: Model, b: Booking, day?: string) => (m.open && jobOf(m, b.job_id)?.status === 'open' ? m.open.booking(b, day) : m.openJob(b.job_id));
export const openJobBar = (m: Model, job: ScheduleJob) => (m.open && job.status === 'open' ? m.open.job(job.id) : m.openJob(job.id));

const crewRows = (m: Model, paper: boolean): GridRow[] =>
  crewsOf(m).map(({ crew, label, bookings }) => {
    const amber = crewAmber(m, crew.id);
    return {
      id: crew.id,
      head: (
        <>
          <span className="block break-words text-sm font-semibold text-gray-900">{label}</span>
          {!amber && crew.active && <span className="block text-xs text-gray-500">{T.people(crew.people)}</span>}
          {amber && <AmberWords>{amber}</AmberWords>}
          {!crew.active && <Grey>{T.S_ARCHIVED}</Grey>}
          {paper && !!m.foremen.get(crew.id)?.length && <span className="block break-words text-xs">{T.foremanWords(m.foremen.get(crew.id)!)}</span>}
        </>
      ),
      lanes: bars(m, bookings, label, paper),
      add: m.open && m.canAdd && crew.active ? { who: label, onAdd: (day) => m.open!.add({ crew_id: crew.id }, day) } : undefined,
    };
  });

export const CrewsGrid: FC<{ m: Model; paper?: boolean }> = ({ m, paper = false }) => (
  <GridTable caption={T.sheetTitle(m.view, m.span, m.now)} corner="Crew" columns={m.columns} now={m.now} rows={crewRows(m, paper)} paper={paper} />
);

export const SetupLink: FC<{ children: string }> = ({ children }) => (
  <Link to={CONSTRUCTION_TAB_PATH} className={`${linkCls} inline-flex min-h-11 items-center`}>
    {children}
  </Link>
);
export const NoCrews: FC = () => (
  <p className="text-base text-gray-700">
    {T.S_NO_CREWS} <SetupLink>{T.S_ADD_CREWS}</SetupLink>
  </p>
);

const CrewsCard: FC<{ m: Model }> = ({ m }) => (
  <Panel id="schedule-crews" title={T.S_CREWS}>
    {crewsOf(m).length ? <CrewsGrid m={m} /> : <NoCrews />}
  </Panel>
);

export const MachineState: FC<{ m: Model; id: string; status: string }> = ({ m, id, status }) => {
  if (status === 'available') return null;
  const word = status === 'retired' ? T.S_RETIRED : T.S_IN_REPAIR;
  // Red only while it is booked: a machine in repair that nobody needs is a fact, not a problem.
  return m.conflicts.some((c) => c.kind === 'machine_in_repair' && c.machine_id === id) ? <Red>{word}</Red> : <Grey>{word}</Grey>;
};

const EquipmentCard: FC<{ m: Model }> = ({ m }) => {
  const [all, setAll] = useState(false);
  const machines = machinesOf(m);
  const shown = machines.filter((r) => all || r.booked);
  const rows: GridRow[] = shown.map(({ machine, bookings }) => ({
    id: machine.id,
    head: (
      <>
        <span className="block break-words text-sm font-semibold text-gray-900">{machine.name}</span>
        <MachineState m={m} id={machine.id} status={machine.status} />
      </>
    ),
    lanes: bars(m, bookings, machine.name, false),
    add: m.open && m.canAdd && machine.status !== 'retired' ? { who: machine.name, onAdd: (day) => m.open!.add({ machine_id: machine.id }, day) } : undefined,
  }));
  const more = machines.some((r) => !r.booked);
  return (
    <Panel
      id="schedule-equipment"
      title={T.S_EQUIPMENT}
      right={
        more && (
          <button type="button" className={button2Cls} aria-pressed={all} onClick={() => setAll((a) => !a)}>
            {all ? T.S_SHOW_BOOKED : T.showAll(machines.length)}
          </button>
        )
      }
    >
      {machines.length === 0 ? (
        <p className="text-base text-gray-700">
          {T.S_NO_MACHINES} <SetupLink>{T.S_ADD_MACHINES}</SetupLink>
        </p>
      ) : rows.length === 0 ? (
        <p className="text-base text-gray-700">{T.S_NO_MACHINE_BOOKED}</p>
      ) : (
        <GridTable caption={T.S_EQUIPMENT} corner="Machine" columns={m.columns} now={m.now} rows={rows} />
      )}
    </Panel>
  );
};

// "Needs a date": the open jobs that cannot be on the schedule until the
// owner answers. The press opens the job, at its dates.
export const AskedList: FC<{ m: Model; jobs: AskedJob[] }> = ({ m, jobs }) => (
  <ul className="mt-1 divide-y divide-amber-200">
    {jobs.map((a) => (
      <li key={a.job_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
        <span className="min-w-0 text-sm text-gray-900">
          <span className="block break-words font-semibold">{T.jobTitle(a)}</span>
          <span className="block text-gray-700">{T.askWords(a)}</span>
        </span>
        <JobButton words={T.S_UNTIL_WHEN} title={T.jobTitle(a)} onPress={() => (m.open ? m.open.until(a.job_id) : m.openJob(a.job_id, true))} />
      </li>
    ))}
  </ul>
);
export const NeedsDate: FC<{ m: Model }> = ({ m }) =>
  needDate(m.data).length === 0 ? null : (
    <div className="mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3">
      <h3 className="text-base font-semibold text-amber-900">{T.S_NEEDS_DATE}</h3>
      <AskedList m={m} jobs={needDate(m.data)} />
    </div>
  );

export const jobSentence = (m: Model, job: Parameters<typeof jobEnd>[0]) => {
  const crews = crewsOn(m, job);
  return `${[T.jobTitle(job), T.jobDays(job, jobEnd(job), m.now), ...crews, ...(job.status === 'closed' ? [T.S_CLOSED] : [])].join(', ')}.`;
};

const JobsCard: FC<{ m: Model }> = ({ m }) => {
  const rows: GridRow[] = jobsOf(m)
    .map((job) => ({ job, pieces: jobPieces(job, m.columns) }))
    .filter(({ pieces }) => pieces.length > 0)
    .map(({ job, pieces }) => {
      const end = jobEnd(job);
      const crews = crewsOn(m, job);
      return {
        id: job.id,
        head: (
          <>
            <span className="block break-words text-sm font-semibold text-gray-900">{job.job_name}</span>
            <span className="block text-xs text-gray-500">{job.job_number}</span>
          </>
        ),
        lanes: [
          pieces.map((piece) => ({
            ...piece,
            node: (
              <BarBox
                id={job.id}
                tone="plain"
                tint={tintFor(m, job)}
                sentence={jobSentence(m, job)}
                before={job.start_date < m.span.from}
                after={end === null || end > m.span.to}
                pointed={m.pointed.includes(job.id)}
                onOpen={() => openJobBar(m, job)}
              >
                <span className="block truncate text-xs font-semibold">
                  {job.status === 'closed' ? T.S_CLOSED : crews.length ? crews.join(', ') : end ? T.spanOf(job.start_date, end, m.now) : ''}
                </span>
              </BarBox>
            ),
          })),
        ],
        notes: jobNotes(m, job),
      };
    });
  return (
    <Panel id="schedule-jobs" title={T.S_JOBS}>
      <NeedsDate m={m} />
      {rows.length ? <GridTable caption={T.S_JOBS} corner="Job" columns={m.columns} now={m.now} rows={rows} /> : <p className="text-base text-gray-700">{T.S_NO_JOBS}</p>}
    </Panel>
  );
};

export const WideCards: FC<{ m: Model }> = ({ m }) => (
  <>
    <CrewsCard m={m} />
    <EquipmentCard m={m} />
    {!noJobAtAll(m.data) && <JobsCard m={m} />}
  </>
);

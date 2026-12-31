// CON-8c — the page under 768 px (trace 8.3): no grid, a list from the same
// answer, one card at a time. Each line is a button of 44 px or more.
import type { FC, ReactNode } from 'react';
import type { Booking, ScheduleJob } from '@/hooks/useSchedule';
import { useState } from 'react';
import { button2Cls } from '@/views/accounting/construction/parts';
import { jobEnd, redOf } from './days';
import { MachineState, NeedsDate, NoCrews, Panel, SetupLink, jobSentence } from './Cards';
import { AmberWords, Grey, bookingSentence, crewAmber, crewsOf, crewsOn, jobNotes, jobOf, jobsOf, machinesOf, type Model } from './model';
import * as T from './texts';
import { tintOf, type Tint } from './tints';

export type Tab = 'crews' | 'equipment' | 'jobs';
export const TABS: { tab: Tab; words: string }[] = [
  { tab: 'crews', words: T.S_CREWS },
  { tab: 'equipment', words: T.S_EQUIPMENT },
  { tab: 'jobs', words: T.S_JOBS },
];

const Line: FC<{ id: string; red: boolean; tint: Tint; pointed: boolean; sentence: string; onOpen: () => void; children: ReactNode }> = ({ id, red, tint, pointed, sentence, onOpen, children }) => (
  <button
    type="button"
    data-bar={id}
    data-tone={red ? 'red' : 'plain'}
    onClick={onOpen}
    style={red ? undefined : { backgroundColor: tint.ground, borderColor: tint.edge }}
    className={`mt-2 flex min-h-12 w-full items-center gap-2 rounded-lg px-3 py-2 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)] ${
      red ? 'border-2 border-red-600 bg-red-50' : 'border'
    } ${pointed ? 'ring-4 ring-red-300' : ''}`}
  >
    <span className="sr-only">{sentence}</span>
    <span aria-hidden="true" className="min-w-0 flex-1">
      {children}
    </span>
    <span aria-hidden="true" className="shrink-0 text-xl text-gray-600">
      ›
    </span>
  </button>
);

const BookingLines: FC<{ m: Model; bookings: Booking[]; who: string }> = ({ m, bookings, who }) => {
  if (!bookings.length) return <p className="mt-1 text-base text-gray-500">{T.S_FREE}</p>;
  const order = [...bookings].sort((a, b) => a.first_day.localeCompare(b.first_day) || (a.start_time ?? '').localeCompare(b.start_time ?? ''));
  return (
    <>
      {order.map((b) => {
        const job = jobOf(m, b.job_id);
        const red = redOf(m.conflicts, b.id, m.span);
        const hours = T.hoursOf(b, m.byHour);
        return (
          <Line key={b.id} id={b.id} red={red.length > 0} tint={tintOf(job?.job_number ?? '')} pointed={m.pointed.includes(b.id)} sentence={bookingSentence(m, b, who)} onOpen={() => m.openJob(b.job_id)}>
            <span className="block break-words text-base font-semibold text-gray-900">{job ? T.jobTitle(job) : ''}</span>
            <span className="block text-sm text-gray-700">
              {T.longSpanOf(b.first_day, b.last_day, m.now)}
              {hours && `, ${hours}`}
            </span>
            {red.map((c, i) => (
              <span key={i} className="block text-sm font-bold text-red-700">
                {T.barWord(c, m.data)}, {T.longSpanOf(c.first_day, c.last_day, m.now)}
              </span>
            ))}
          </Line>
        );
      })}
    </>
  );
};

const Block: FC<{ head: ReactNode; children: ReactNode }> = ({ head, children }) => (
  <li className="py-4 first:pt-1 last:pb-1">
    {head}
    {children}
  </li>
);
const Name: FC<{ children: ReactNode }> = ({ children }) => <h3 className="min-w-0 break-words text-lg font-semibold text-gray-900">{children}</h3>;

const JobBlock: FC<{ m: Model; job: ScheduleJob }> = ({ m, job }) => {
  const crews = crewsOn(m, job);
  const notes = jobNotes(m, job);
  return (
    <li className="py-3 first:pt-1 last:pb-1">
      <Line id={job.id} red={false} tint={tintOf(job.job_number)} pointed={m.pointed.includes(job.id)} sentence={jobSentence(m, job)} onOpen={() => m.openJob(job.id)}>
        <span className="block break-words text-base font-semibold text-gray-900">{T.jobTitle(job)}</span>
        <span className="block text-sm text-gray-700">{T.jobDays(job, jobEnd(job), m.now)}</span>
        {crews.length > 0 && <span className="block text-sm text-gray-700">{crews.join(', ')}</span>}
        {job.status === 'closed' && <span className="block text-sm font-semibold text-gray-700">{T.S_CLOSED}</span>}
      </Line>
      {notes && <div className="mt-2">{notes}</div>}
    </li>
  );
};

export const PhoneList: FC<{ m: Model; tab: Tab; onTab: (tab: Tab) => void }> = ({ m, tab, onTab }) => {
  const [all, setAll] = useState(false);
  const machines = machinesOf(m);
  const crews = crewsOf(m);
  const jobs = jobsOf(m);
  return (
    <>
      <div role="group" aria-label="What to show" className="mt-4 grid grid-cols-3 gap-1 rounded-xl bg-gray-200 p-1">
        {TABS.map((t) => (
          <button
            key={t.tab}
            type="button"
            aria-pressed={tab === t.tab}
            onClick={() => onTab(t.tab)}
            className={`min-h-11 rounded-lg px-1 text-base font-semibold ${tab === t.tab ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-600'}`}
          >
            {t.words}
          </button>
        ))}
      </div>
      {tab === 'crews' && (
        <Panel id="schedule-crews" title={T.S_CREWS}>
          {crews.length === 0 ? (
            <NoCrews />
          ) : (
            <ul className="divide-y divide-gray-200">
              {crews.map(({ crew, label, bookings }) => {
                const amber = crewAmber(m, crew.id);
                return (
                  <Block
                    key={crew.id}
                    head={
                      <div className="flex flex-wrap items-center gap-2">
                        <Name>{label}</Name>
                        {amber ? <AmberWords>{amber}</AmberWords> : crew.active ? <span className="text-sm text-gray-500">{T.people(crew.people)}</span> : <Grey>{T.S_ARCHIVED}</Grey>}
                      </div>
                    }
                  >
                    <BookingLines m={m} bookings={bookings} who={label} />
                  </Block>
                );
              })}
            </ul>
          )}
        </Panel>
      )}
      {tab === 'equipment' && (
        <Panel id="schedule-equipment" title={T.S_EQUIPMENT}>
          {machines.length === 0 ? (
            <p className="text-base text-gray-700">
              {T.S_NO_MACHINES} <SetupLink>{T.S_ADD_MACHINES}</SetupLink>
            </p>
          ) : (
            <>
              {!all && !machines.some((r) => r.booked) && <p className="text-base text-gray-700">{T.S_NO_MACHINE_BOOKED}</p>}
              <ul className="divide-y divide-gray-200">
                {machines
                  .filter((r) => all || r.booked)
                  .map(({ machine, bookings }) => (
                    <Block
                      key={machine.id}
                      head={
                        <div className="flex flex-wrap items-center gap-2">
                          <Name>{machine.name}</Name>
                          <MachineState m={m} id={machine.id} status={machine.status} />
                        </div>
                      }
                    >
                      <BookingLines m={m} bookings={bookings} who={machine.name} />
                    </Block>
                  ))}
              </ul>
              {machines.some((r) => !r.booked) && (
                <button type="button" className={`${button2Cls} mt-3`} aria-pressed={all} onClick={() => setAll((a) => !a)}>
                  {all ? T.S_SHOW_BOOKED : T.showAll(machines.length)}
                </button>
              )}
            </>
          )}
        </Panel>
      )}
      {tab === 'jobs' && (
        <Panel id="schedule-jobs" title={T.S_JOBS}>
          <NeedsDate m={m} />
          {jobs.length ? (
            <ul className="divide-y divide-gray-200">
              {jobs.map((job) => (
                <JobBlock key={job.id} m={m} job={job} />
              ))}
            </ul>
          ) : (
            <p className="text-base text-gray-700">{T.S_NO_JOBS}</p>
          )}
        </Panel>
      )}
    </>
  );
};

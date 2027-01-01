// CON-8d (AM-581 10) — a colour for each job, the same in Crews, Equipment and
// Jobs, on the phone and on paper. Twelve calm tints: no red and no amber (they
// mean something here), no grey (a day off). Given in the order of the jobs'
// numbers, one light and one deeper in turn, so that two that follow each other
// differ on a grey printer too. All readable with INK, 4.5 to 1 and more. The
// colour is never the only sign: the name always stands on the bar.
import type { Booking, ScheduleJob } from '@/hooks/useSchedule';

export const INK = '#0f172a';
export interface Tint {
  ground: string;
  edge: string;
}
export const TINTS: Tint[] = [
  { ground: '#cfe2ff', edge: '#60a5fa' }, // blue
  { ground: '#86d99c', edge: '#2f9e50' }, // green, deeper
  { ground: '#f3d6fb', edge: '#d16fea' }, // orchid
  { ground: '#6fd0cb', edge: '#1f8f89' }, // teal, deeper
  { ground: '#e6f5b8', edge: '#9cc52a' }, // lime
  { ground: '#b7a3f7', edge: '#7c5ce6' }, // violet, deeper
  { ground: '#c9f7dc', edge: '#4ade80' }, // mint
  { ground: '#8fbdf7', edge: '#3b82f6' }, // blue, deeper
  { ground: '#e2dafe', edge: '#a08bf5' }, // lavender
  { ground: '#b5d25c', edge: '#7a9a1e' }, // olive, deeper
  { ground: '#c6f3f0', edge: '#2bb8b1' }, // aqua
  { ground: '#dd9df0', edge: '#b04ccc' }, // orchid, deeper
];

// The counter in the job's number, "27-001" or "GVA-01.27": it never changes.
const counter = (jobNumber: string) => Number(/(\d+)(?:\.\d+)?$/.exec(jobNumber)?.[1] ?? 0);
export const tintOf = (jobNumber: string): Tint => TINTS[counter(jobNumber) % TINTS.length];

// Job 1 and job 13 have the same place. Where two such jobs share a crew or a
// machine their bars can stand side by side: then the later number takes the
// next tint that none of the jobs beside it has.
export const tintsFor = (jobs: Pick<ScheduleJob, 'id' | 'job_number'>[], bookings: Pick<Booking, 'job_id' | 'crew_id' | 'machine_id'>[]): Map<string, Tint> => {
  const rows = new Map<string, Set<string>>();
  const mine = new Map<string, Set<string>>();
  const add = (map: Map<string, Set<string>>, key: string, value: string) => void (map.get(key) ?? map.set(key, new Set()).get(key)!).add(value);
  for (const b of bookings) {
    const who = b.crew_id ?? b.machine_id ?? '';
    add(rows, who, b.job_id);
    add(mine, b.job_id, who);
  }
  const order = [...jobs].sort((a, b) => counter(a.job_number) - counter(b.job_number) || a.job_number.localeCompare(b.job_number) || a.id.localeCompare(b.id));
  const given = new Map<string, number>();
  for (const job of order) {
    const beside = new Set<number>();
    for (const who of mine.get(job.id) ?? []) for (const other of rows.get(who)!) if (given.has(other)) beside.add(given.get(other)!);
    const first = counter(job.job_number) % TINTS.length;
    const free = TINTS.map((_, i) => (first + i) % TINTS.length).find((i) => !beside.has(i));
    given.set(job.id, free ?? first);
  }
  return new Map([...given].map(([id, i]) => [id, TINTS[i]]));
};

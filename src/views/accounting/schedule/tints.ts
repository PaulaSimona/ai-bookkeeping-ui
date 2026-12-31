// CON-8c — a colour for each job (AM-575 5), the same in Crews, Equipment and
// Jobs, on the phone and on paper. Calm tints: no red and no amber (they mean
// something here), no grey (a day off). All readable with INK, 4.5 to 1 and
// more. The colour is never the only sign: the name always stands on the bar.
export const INK = '#0f172a';
export interface Tint {
  ground: string;
  edge: string;
}
export const TINTS: Tint[] = [
  { ground: '#c7dfff', edge: '#60a5fa' }, // blue
  { ground: '#c3f5d3', edge: '#4ade80' }, // green
  { ground: '#f1d0fb', edge: '#d16fea' }, // orchid
  { ground: '#b2efeb', edge: '#2bb8b1' }, // teal
  { ground: '#d8cdfd', edge: '#a08bf5' }, // violet
  { ground: '#e1f3ae', edge: '#9cc52a' }, // lime
];

// The counter in the job's number, "27-001" or "GVA-01.27": it never changes,
// so the colour does not either, and two jobs opened one after the other differ.
export const tintOf = (jobNumber: string): Tint => {
  const count = Number(/(\d+)(?:\.\d+)?$/.exec(jobNumber)?.[1] ?? 0);
  return TINTS[count % TINTS.length];
};

// CON-6S commit 2 (AM-560 5, F-R4): two rules of the phone that a mutant of the
// CON-6R review could break without a test noticing.
// X1: an old total that divides by its people to more than 24 h each is kept
// as a total, not split. X3: a 200 answer that holds another split (the same
// total) is not taken as what was sent.
import { describe, expect, it } from 'vitest';
import { splitTotal } from './numbers';
import { sameAsSent, type Body, type StoredReport } from './report';

describe('F-R4 (X1): an old total is split only to at most 24 h each', () => {
  it.each([
    [4800, 2, 2400],
    [4798, 2, 2399],
    [4802, 2, null],
    [5000, 2, null],
    [2401, 1, null],
    [1600, 3, null],
    [0, 2, null],
  ])('%i hundredths by %i people → %s', (units, people, each) => {
    expect(splitTotal(units, people)).toBe(each);
  });
});

describe('F-R4 (X3): a 200 with another split is not what was sent', () => {
  const stored = (workers: number | null, each: string | null, crew: string): StoredReport =>
    ({
      id: 'r1', day: '2026-12-29', no_work: false, no_work_reason: null, no_work_note: '', note: '',
      people: [{ person_id: 'p1', name: 'Dave Miller', hours: '8.00' }],
      items: [{ job_item_id: 'i1', description: 'Slab on grade', quantity: '10.000', crew_hours: crew, workers, hours_each: each }],
      machines: [],
    }) as unknown as StoredReport;
  const body = (item: Body['items'] extends (infer I)[] | undefined ? I : never): Body => ({
    job_id: 'j1', day: '2026-12-29', client_key: 'k1', people: [{ person_id: 'p1', hours: '8' }], items: [item],
  });

  it('the same pair: the same', () => {
    expect(sameAsSent(stored(4, '2.00', '8.00'), body({ job_item_id: 'i1', quantity: '10', workers: 4, hours_each: '2' }))).toBe(true);
  });
  it('4 × 2 stored, 2 × 4 sent (the same 8 h): not the same', () => {
    expect(sameAsSent(stored(4, '2.00', '8.00'), body({ job_item_id: 'i1', quantity: '10', workers: 2, hours_each: '4' }))).toBe(false);
  });
  it('a pair stored, the total sent: not the same', () => {
    expect(sameAsSent(stored(4, '2.00', '8.00'), body({ job_item_id: 'i1', quantity: '10', crew_hours: '8' }))).toBe(false);
  });
  it('a total stored (an old server), the pair sent with the same product: the same', () => {
    expect(sameAsSent(stored(null, null, '8.00'), body({ job_item_id: 'i1', quantity: '10', workers: 2, hours_each: '4' }))).toBe(true);
  });
});

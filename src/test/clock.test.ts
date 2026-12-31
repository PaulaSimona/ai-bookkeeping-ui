// AM-576: no test may depend on the day it is run. The clock is in setup.ts;
// this file fails when it is taken away.
import { describe, expect, it, vi } from 'vitest';
import { STATE } from './subscriptionFixtures';

const NOW = '2026-12-30T18:00:00.000Z';
const now = () => [new Date().toISOString(), new Date(Date.now()).toISOString()];

describe('the clock of the tests', () => {
  it('"now" is one fixed moment; the timers are real', async () => {
    expect(now()).toEqual([NOW, NOW]);
    const before = performance.now();
    await new Promise((r) => setTimeout(r, 20));
    expect(performance.now() - before).toBeGreaterThan(10);
    expect(now()).toEqual([NOW, NOW]);
  });

  it('a date that is given stays as given', () => {
    expect(new Date('2028-02-29T18:00:00Z').toISOString()).toBe('2028-02-29T18:00:00.000Z');
    expect(new Date(2028, 1, 29, 10).getDate()).toBe(29);
    expect(new Date(0).getTime()).toBe(0);
    expect(new Date()).toBeInstanceOf(Date);
  });

  it('fake timers start from it, with or without Date, and give it back', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    expect(now()).toEqual([NOW, NOW]);
    vi.useFakeTimers();
    expect(now()).toEqual([NOW, NOW]);
    vi.setSystemTime(new Date('2027-07-01T06:30:00Z'));
    expect(now()[0]).toBe('2027-07-01T06:30:00.000Z');
    vi.useRealTimers();
    expect(now()).toEqual([NOW, NOW]);
  });

  it.each(['with fake timers', 'with the date alone'])('a test that sets its own time keeps it (%s) …', (how) => {
    expect(now()).toEqual([NOW, NOW]);
    if (how === 'with fake timers') vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2027-03-14T18:00:00Z'));
    expect(now()[0]).toBe('2027-03-14T18:00:00.000Z');
  });

  it('… and the next test has the fixed moment again', () => {
    expect(now()).toEqual([NOW, NOW]);
  });

  it('the trial of the fixtures is still running', () => {
    const { ends_at: endsAt } = STATE.trialing.trial as { ends_at: string };
    expect(Date.parse(endsAt)).toBeGreaterThan(Date.now());
  });
});

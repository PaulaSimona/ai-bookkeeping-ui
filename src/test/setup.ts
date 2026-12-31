// Vitest setup (O-S84-4). Registers the jest-dom matchers on Vitest's expect and
// unmounts rendered trees after each test. Testing Library only auto-registers
// its cleanup when a global afterEach exists; tests here import from 'vitest'
// explicitly (no globals), so the cleanup is wired by hand.
import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// AM-561 1: Testing Library waits up to 5,000 ms (findBy*, waitFor) instead of
// 1,000. A right test ends as fast as before; only a slow machine waits longer
// (CI runs 52844638207 and 52858622877 each lost one test at 1,000 ms).
configure({ asyncUtilTimeout: 5_000 });

// AM-576: the tests have a clock of their own. "Now" is the same moment in every
// test file, on a day before the trial of subscriptionFixtures.tsx ends, so no
// test depends on the day it is run. Date only: the timers stay real. A Date of
// our own, not vi.setSystemTime: vi.useRealTimers(), or fake timers without
// 'Date', would put the real day back in the middle of a test.
const TEST_NOW = Date.parse('2026-12-30T18:00:00Z');
class TestDate extends Date {
  constructor(...args: [] | ConstructorParameters<typeof Date>) {
    super(...((args.length === 0 ? [TEST_NOW] : args) as [number]));
  }
  static now() {
    return TEST_NOW;
  }
}
globalThis.Date = TestDate as DateConstructor;

afterEach(() => {
  cleanup();
  // A test that set its own time has had it; the next one starts from ours.
  vi.useRealTimers();
  globalThis.Date = TestDate as DateConstructor;
});

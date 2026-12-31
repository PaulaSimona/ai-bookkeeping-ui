// Vitest setup (O-S84-4). Registers the jest-dom matchers on Vitest's expect and
// unmounts rendered trees after each test. Testing Library only auto-registers
// its cleanup when a global afterEach exists; tests here import from 'vitest'
// explicitly (no globals), so the cleanup is wired by hand.
import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

// AM-561 1: Testing Library waits up to 5,000 ms (findBy*, waitFor) instead of
// 1,000. A right test ends as fast as before; only a slow machine waits longer
// (CI runs 52844638207 and 52858622877 each lost one test at 1,000 ms).
configure({ asyncUtilTimeout: 5_000 });

afterEach(() => {
  cleanup();
});

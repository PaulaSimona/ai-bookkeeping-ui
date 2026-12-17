// The page after the checkout (S98 G15 B6b, trace 8.3; texts W34, W35, item
// 18): no "Payment received." while it waits; at the timeout the status is
// read: incomplete → W35 and "Go to plans"; anything else → today's words.
import { act, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { SUB_TEXT } from '@/hooks/useSubscriptionStatus';
import { ok, renderWithStatus, serveGet, STATE, STATUS_URL, statusCalls } from '@/test/subscriptionFixtures';
import { AdvancedPlansSuccess } from './AdvancedPlansSuccess';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const ME = { status: 200, data: { user: { email: 'owner@example.test', has_tier2: false, memberships: [] } } };
const TODAY_TIMEOUT = 'This can take a moment. You can check again, or come back shortly — your access will be ready soon.';

const advance = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

beforeEach(() => {
  get.mockReset();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('while it waits (W34)', () => {
  it.each(['trialing', 'active', 'none'])('%s: W34, never "Payment received."', async (status) => {
    serveGet(get, { [STATUS_URL]: ok(STATE[status]), '/api/user/me': ME });
    renderWithStatus(<AdvancedPlansSuccess />, { hasTier2: false });
    await advance(0);
    expect(screen.getByText('Setting up your Bookkeeping Service… This takes a few seconds.')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Payment received');
  });
});

describe('at the timeout the status is read (W35)', () => {
  it('incomplete: W35 and "Go to plans"', async () => {
    serveGet(get, { [STATUS_URL]: ok({ ...STATE.incomplete, has_access: false }), '/api/user/me': ME });
    renderWithStatus(<AdvancedPlansSuccess />, { hasTier2: false });
    await advance(0);
    const before = statusCalls(get);
    await advance(60_000);
    expect(statusCalls(get)).toBe(before + 1);
    expect(screen.getByText(SUB_TEXT.w35)).toBeInTheDocument();
    expect(screen.queryByText(TODAY_TIMEOUT)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Go to plans' }));
    expect(screen.getByTestId('location')).toHaveTextContent('/accounting/subscription');
  });

  it.each([
    ['none', ok(STATE.none)],
    ['trialing', ok(STATE.trialing)],
    ['a failed read', { status: 500, data: {} }],
    ['an unknown status', ok({ ...STATE.active, status: 'something_new' })],
  ])('%s: today\'s timeout words', async (_l, answer) => {
    serveGet(get, { [STATUS_URL]: answer, '/api/user/me': ME });
    renderWithStatus(<AdvancedPlansSuccess />, { hasTier2: false });
    await advance(60_000);
    expect(screen.getByText(TODAY_TIMEOUT)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(SUB_TEXT.w35);
  });

  it('before the timeout the payment words never show', async () => {
    serveGet(get, { [STATUS_URL]: ok(STATE.incomplete), '/api/user/me': ME });
    renderWithStatus(<AdvancedPlansSuccess />, { hasTier2: false });
    await advance(58_000);
    expect(document.body.textContent).not.toContain(SUB_TEXT.w35);
  });
});

// AM-266 (7): the timeout's status read is raced against 10 s.
describe('a hung status read at the timeout', () => {
  it('DENY: never stuck on "Activating…": today\'s timeout words and buttons 10 s after the timeout', async () => {
    let calls = 0;
    get.mockImplementation((url: string) => {
      if (url === STATUS_URL) {
        calls += 1;
        // The mount read answers; the timeout's read never does.
        return calls === 1 ? Promise.resolve(ok(STATE.none)) : new Promise(() => {});
      }
      return Promise.resolve(ME);
    });
    renderWithStatus(<AdvancedPlansSuccess />, { hasTier2: false });
    await advance(60_000);
    expect(calls).toBe(2);
    await advance(9_999);
    expect(screen.queryByText(TODAY_TIMEOUT)).not.toBeInTheDocument();
    await advance(1);
    expect(screen.getByText(TODAY_TIMEOUT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Check again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to plans' })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(SUB_TEXT.w35);
  });

  it('no timer is left after unmount during the race', async () => {
    get.mockImplementation((url: string) =>
      url === STATUS_URL ? new Promise(() => {}) : Promise.resolve(ME));
    const { unmount } = renderWithStatus(<AdvancedPlansSuccess />, { hasTier2: false });
    await advance(60_000);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});

// S98 G61b, commit 4 (G61 review R-5): the success page's root was
// min-h-screen; under the 56-px menu bar a short page then scrolled by 56 px of
// nothing. min-h-full fills <main> instead (MEASURED: grey to the bottom at
// 320–1280, empty scroll 56 → 0 under 768, from 768 up unchanged).
import { act } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { ok, renderWithStatus, serveGet, STATE, STATUS_URL } from '@/test/subscriptionFixtures';
import { AdvancedPlansSuccess } from './AdvancedPlansSuccess';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const ME = { status: 200, data: { user: { email: 'owner@example.test', has_tier2: false, memberships: [] } } };

beforeEach(() => {
  get.mockReset();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('G61b R-5: the success page fills <main>, not the screen', () => {
  it('its root is min-h-full with the grey background, never min-h-screen', async () => {
    serveGet(get, { [STATUS_URL]: ok(STATE.trialing), '/api/user/me': ME });
    renderWithStatus(<AdvancedPlansSuccess />, { hasTier2: false });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    const root = document.querySelector('div.bg-gray-50.text-gray-900') as HTMLElement;
    expect(root).not.toBeNull();
    expect(root).toHaveClass('min-h-full');
    expect(root).not.toHaveClass('min-h-screen');
    // Its height classes exactly (G61b review R-8: h-screen, h-dvh or min-h-dvh
    // next to min-h-full would bring the 56 px of empty scroll back).
    const heights = Array.from(root.classList).filter((c) => /^(min-|max-)?h-/.test(c.split(':').pop() as string));
    expect(heights).toEqual(['min-h-full']);
  });
});

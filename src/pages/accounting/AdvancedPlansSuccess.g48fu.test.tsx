// S98 G48-FU F2 (G48 review F-1, AM-302): at the flip the page goes to
// /onboarding at once; the "trial started" conversion is sent only when the
// fresh subscription read made at the flip answers 'trialing'. Any other
// status, an unknown answer, an error or no answer sends nothing. The page is
// mounted inside <Routes>, so it really unmounts at /onboarding and a late
// answer arrives after it is gone.
import { act, screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { ok, renderWithStatus, serveGet, STATE, STATUS_URL } from '@/test/subscriptionFixtures';
import { commands, conversions, expectedSetup, googleScripts, resetAdsTag, stubScriptElement } from '@/test/adsTagStub';
import { AdvancedPlansSuccess } from './AdvancedPlansSuccess';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const PATH = '/accounting/subscription/success';
const conversionWith = (extra: Record<string, unknown> = {}) => [
  'event',
  'conversion',
  {
    send_to: 'AW-18642798802/pFBHCM6PsM8dENKRyrlF',
    value: 1.0,
    currency: 'CAD',
    page_location: `${window.location.origin}/accounting/subscription/success`,
    ...extra,
  },
];
// The same signed-in user and business as the session store (as in
// production: /me at the flip answers for the user already in the store),
// now with has_tier2 true.
const ME_FLIPPED = {
  status: 200,
  data: {
    user: {
      email: 'owner@example.test',
      first_name: 'Olive',
      has_tier2: true,
      memberships: [{ org_id: 'org-77', org_name: 'Business org-77', role: 'owner' }],
    },
  },
};

// The status endpoint: the first read (on mount) answers `onMount`; the read
// made at the flip answers `atFlip` (a value, an Error, or a promise).
const serveStatus = (onMount: unknown, atFlip: unknown) => {
  let reads = 0;
  serveGet(get, {
    [STATUS_URL]: () => {
      reads += 1;
      return reads === 1 ? onMount : atFlip;
    },
    '/api/user/me': ME_FLIPPED,
  });
  return () => reads;
};

const mountPage = () =>
  renderWithStatus(
    <Routes>
      <Route path={PATH} element={<AdvancedPlansSuccess />} />
      <Route path="/onboarding" element={<p>onboarding page</p>} />
    </Routes>,
    { hasTier2: false, orgs: ['org-77'], path: `${PATH}?session_id=cs_live_abc` },
  );

const advance = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

const expectOnboardingAndNothingSent = () => {
  expect(screen.getByTestId('location')).toHaveTextContent('/onboarding');
  expect(screen.getByText('onboarding page')).toBeInTheDocument();
  expect(googleScripts()).toHaveLength(0);
  expect(window.dataLayer).toBeUndefined();
  expect(window.gtag).toBeUndefined();
};

let consoleError: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  get.mockReset();
  resetAdsTag();
  stubScriptElement();
  consoleError = vi.spyOn(console, 'error');
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  consoleError.mockRestore();
  resetAdsTag();
});

describe('F2 the flip + a trialing read', () => {
  it('→ the tag, exactly one conversion, /onboarding', async () => {
    const reads = serveStatus(ok(STATE.active), ok(STATE.trialing));
    mountPage();
    await advance(2000);
    await advance(0);
    expect(reads()).toBe(2);
    expect(googleScripts()).toHaveLength(1);
    expect(commands()).toEqual([...expectedSetup(expect.any(Date)), conversionWith()]);
    expect(conversions()).toEqual([conversionWith()]);
    expect(screen.getByTestId('location')).toHaveTextContent('/onboarding');
    expect(screen.getByText('onboarding page')).toBeInTheDocument();
    const json = JSON.stringify(window.dataLayer);
    for (const p of ['cs_live', 'cs_test', '?', '#', '@', 'org-77', 'session']) expect(json).not.toContain(p);
  });

  it('a trialing answer that arrives after the page has unmounted → still sent, once; no React error', async () => {
    let answer: (v: unknown) => void = () => {};
    serveStatus(
      ok(STATE.trialing),
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    mountPage();
    await advance(2000);
    // Navigated without waiting: the page is gone, nothing sent yet.
    expectOnboardingAndNothingSent();
    await act(async () => {
      answer(ok(STATE.trialing));
    });
    await advance(0);
    expect(conversions()).toEqual([conversionWith()]);
    expect(googleScripts()).toHaveLength(1);
    await advance(60_000);
    expect(conversions()).toHaveLength(1);
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('F2 the flip + any other answer → nothing sent, still /onboarding', () => {
  it.each([
    ['active', ok(STATE.active)],
    ['incomplete', ok({ ...STATE.incomplete, has_access: false })],
    ['past_due', ok({ ...STATE.trialing, status: 'past_due' })],
    ['an unknown status word', ok({ ...STATE.trialing, status: 'trial_started' })],
    ['a body without a status', ok({})],
    ['a 404', { status: 404, data: {} }],
    ['a 500', { status: 500, data: {} }],
    ['a rejected request', new Error('network down')],
    ['a cancelled request (null)', null],
  ])('%s', async (_label, atFlip) => {
    // The read on mount said trialing: only the fresh read at the flip counts.
    const reads = serveStatus(ok(STATE.trialing), atFlip);
    mountPage();
    await advance(2000);
    await advance(0);
    expect(reads()).toBe(2);
    expectOnboardingAndNothingSent();
    await advance(60_000);
    expect(window.dataLayer).toBeUndefined();
  });

  it('a read that never answers → /onboarding at once, nothing sent', async () => {
    serveStatus(ok(STATE.trialing), new Promise(() => {}));
    mountPage();
    await advance(2000);
    expectOnboardingAndNothingSent();
    await advance(120_000);
    expectOnboardingAndNothingSent();
    expect(consoleError).not.toHaveBeenCalled();
  });
});

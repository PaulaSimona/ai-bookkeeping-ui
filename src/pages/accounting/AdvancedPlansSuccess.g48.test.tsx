// S98 G48 T4, T5: the trial-success page. The Stripe session_id leaves the
// address bar on mount; the flip loads the Google Ads tag and sends the
// "trial started" conversion once per business in this browser, then
// /onboarding; the timeout and payment-failed paths send nothing.
import { act, fireEvent, screen } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { SUB_TEXT } from '@/hooks/useSubscriptionStatus';
import { ok, renderWithStatus, serveGet, STATE, STATUS_URL } from '@/test/subscriptionFixtures';
import { commands, conversions, expectedSetup, googleScripts, resetAdsTag, stubScriptElement } from '@/test/adsTagStub';
import { AdvancedPlansSuccess } from './AdvancedPlansSuccess';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const PATH = '/accounting/subscription/success';
// G48-FU (F-4): the page address is fixed; jsdom's referrer is empty, so no page_referrer key.
const CONVERSION = [
  'event',
  'conversion',
  {
    send_to: 'AW-18642798802/pFBHCM6PsM8dENKRyrlF',
    value: 1.0,
    currency: 'CAD',
    page_location: window.location.origin + PATH,
  },
];
const meOf = (hasTier2: boolean, orgs: string[] = ['org-77'], id: string | undefined = 'user-42') => ({
  status: 200,
  data: {
    user: {
      ...(id ? { id } : {}),
      email: 'owner@example.test',
      first_name: 'Olive',
      has_tier2: hasTier2,
      memberships: orgs.map((o) => ({ org_id: o, org_name: `Business ${o}`, role: 'owner' })),
    },
  },
});
const TODAY_TIMEOUT = 'This can take a moment. You can check again, or come back shortly — your access will be ready soon.';

const SearchProbe = () => <output data-testid="search">{useLocation().search}</output>;
const mountPage = (path = `${PATH}?session_id=cs_test_x`) =>
  renderWithStatus(
    <>
      <AdvancedPlansSuccess />
      <SearchProbe />
    </>,
    { hasTier2: false, path },
  );

const advance = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

// Every dataLayer this file produced, for T5.
const personal = ['cs_test', '@', 'user-42', 'org-77', 'org-88', '?'];
const expectNothingPersonal = () => {
  const json = JSON.stringify(window.dataLayer ?? []);
  for (const p of personal) expect(json).not.toContain(p);
};

beforeEach(() => {
  get.mockReset();
  resetAdsTag();
  stubScriptElement();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  resetAdsTag();
});

describe('T4 the session_id', () => {
  it('?session_id=cs_test_x → after mount the search is empty, the path kept', async () => {
    serveGet(get, { [STATUS_URL]: ok(STATE.trialing), '/api/user/me': meOf(false) });
    mountPage();
    await advance(0);
    expect(screen.getByTestId('search').textContent).toBe('');
    expect(screen.getByTestId('location')).toHaveTextContent(PATH);
  });

  it('no tag is loaded while it waits', async () => {
    serveGet(get, { [STATUS_URL]: ok(STATE.trialing), '/api/user/me': meOf(false) });
    mountPage();
    await advance(10_000);
    expect(googleScripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
  });
});

describe('T4 the flip', () => {
  it('→ the tag, exactly one conversion, then /onboarding', async () => {
    serveGet(get, { [STATUS_URL]: ok(STATE.trialing), '/api/user/me': meOf(true) });
    mountPage();
    await advance(0);
    expect(window.dataLayer).toBeUndefined();
    await advance(2000);
    expect(googleScripts()).toHaveLength(1);
    expect(commands()).toEqual([...expectedSetup(expect.any(Date)), CONVERSION]);
    expect(conversions()).toEqual([CONVERSION]);
    expect(screen.getByTestId('location')).toHaveTextContent('/onboarding');
    expectNothingPersonal();
  });

  it('a second mount with the flag set (a reload) → no second conversion', async () => {
    serveGet(get, { [STATUS_URL]: ok(STATE.trialing), '/api/user/me': meOf(true) });
    const first = mountPage();
    await advance(2000);
    expect(conversions()).toHaveLength(1);
    first.unmount();
    // A reload: a fresh page (no script, no dataLayer); localStorage stays.
    googleScripts().forEach((s) => s.remove());
    delete window.dataLayer;
    delete window.gtag;

    mountPage();
    await advance(2000);
    expect(commands()).toEqual(expectedSetup(expect.any(Date)));
    expect(conversions()).toHaveLength(0);
    expect(screen.getByTestId('location')).toHaveTextContent('/onboarding');
  });

  it('another business in the same browser sends its own conversion', async () => {
    serveGet(get, { [STATUS_URL]: ok(STATE.trialing), '/api/user/me': meOf(true, ['org-77']) });
    const first = mountPage();
    await advance(2000);
    first.unmount();
    serveGet(get, { [STATUS_URL]: ok(STATE.trialing), '/api/user/me': meOf(true, ['org-88']) });
    mountPage();
    await advance(2000);
    expect(conversions()).toEqual([CONVERSION, CONVERSION]);
    expectNothingPersonal();
  });

  it('no business in the answer → keyed on the user id, still never sent', async () => {
    serveGet(get, { [STATUS_URL]: ok(STATE.trialing), '/api/user/me': meOf(true, []) });
    mountPage();
    await advance(2000);
    expect(conversions()).toEqual([CONVERSION]);
    expectNothingPersonal();
  });
});

describe('T4 the paths that send nothing', () => {
  it.each([
    ['timeout', ok(STATE.trialing), TODAY_TIMEOUT],
    ['payment_failed', ok({ ...STATE.incomplete, has_access: false }), SUB_TEXT.w35],
  ])('%s → no tag, no conversion', async (_l, status, words) => {
    serveGet(get, { [STATUS_URL]: status, '/api/user/me': meOf(false) });
    mountPage();
    await advance(60_000);
    await advance(0);
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(googleScripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
  });

  it('"Check again" from the timeout screen flips → /onboarding, no conversion', async () => {
    let flipped = false;
    serveGet(get, { [STATUS_URL]: ok(STATE.trialing), '/api/user/me': () => meOf(flipped) });
    mountPage();
    await advance(60_000);
    await advance(0);
    expect(screen.getByText(TODAY_TIMEOUT)).toBeInTheDocument();
    flipped = true;
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await advance(0);
    expect(screen.getByTestId('location')).toHaveTextContent('/onboarding');
    expect(window.dataLayer).toBeUndefined();
  });
});

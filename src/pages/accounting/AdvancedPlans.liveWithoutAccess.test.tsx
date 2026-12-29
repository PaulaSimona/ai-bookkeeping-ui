// S98 G15 B6c, AM-267 (3) and AM-278 (4): a live plan (trialing, active,
// past due) whose has_access is exactly false. The owner sees only W21, the
// accountant only W23; no plan-card button, no "Manage subscription", no
// W9/W13/W14/W15/W16/W17/W20, no W29 read, no banner. In B6b's order the
// line takes the status step's place: W23, W24 and W22 still come first.
// With has_access true or absent: today's output, measured at a7f4736 with
// this file's capture (the TODAY table below). Invented fixtures only.
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { isLiveWithoutAccess, parseSubscriptionStatus, SUB_TEXT } from '@/hooks/useSubscriptionStatus';
import { bannerContentOf, SubscriptionBanner } from '@/components/accounting/SubscriptionBanner';
import {
  ALL_STATUSES,
  ok,
  PACKAGE_URL,
  renderWithStatus,
  serveGet,
  STATE,
  STATUS_URL,
  statusCalls,
  without,
} from '@/test/subscriptionFixtures';
import { AdvancedPlans } from './AdvancedPlans';

// The cards read their price ids when the module loads: fixed here, before
// the import, so the run does not depend on any local .env.
vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;

const LIVE = ['trialing', 'active', 'past_due'];
// "rich": a plan set to end (W17) and an upgrade waiting for payment (W16).
const RICH = { cancel_at_period_end: true, upgrade_pending: true, billed_plan: 'pro' };

type Access = 'true' | 'absent' | 'false';
type Role = 'owner' | 'accountant';
type Variant = 'plain' | 'rich';

const bodyOf = (status: string, access: Access, role: Role, variant: Variant) => {
  let b: Record<string, unknown> = {
    ...STATE[status],
    ...(variant === 'rich' ? RICH : {}),
    can_manage: role === 'owner',
  };
  if (access === 'absent') b = without(b, 'has_access');
  else b.has_access = access === 'true';
  return b;
};

interface Capture {
  state: string | null;
  buttons: Array<string | null>;
  manage: boolean;
  current: number;
  waiting: boolean;
  packageRead: boolean;
  banner: string | null;
}

// The plans page, then the banner on another page, for one status answer.
const capture = async (b: Record<string, unknown>, role: Role): Promise<Capture> => {
  serveGet(get, { [STATUS_URL]: ok(b), [PACKAGE_URL]: ok({ has_subscription: true }) });
  renderWithStatus(<AdvancedPlans constructionForSale />, { path: '/accounting/subscription', role });
  await waitFor(() => expect(statusCalls(get)).toBe(1));
  await act(async () => {});
  await act(async () => {});
  const page = {
    state: screen.queryByTestId('plan-state')?.textContent ?? null,
    buttons: screen.queryAllByRole('button').map((x) => x.textContent),
    manage: screen.queryByText('Manage subscription') !== null,
    current: screen.queryAllByText(SUB_TEXT.currentPlan).length,
    waiting: (document.body.textContent ?? '').includes('Waiting for payment.'),
    packageRead: get.mock.calls.some(([u]) => u === PACKAGE_URL),
  };
  cleanup();
  get.mockReset();
  serveGet(get, { [STATUS_URL]: ok(b) });
  renderWithStatus(
    <SubscriptionBanner>
      <p>the page</p>
    </SubscriptionBanner>,
    { path: '/accounting/dashboard', role },
  );
  await waitFor(() => expect(statusCalls(get)).toBe(1));
  await act(async () => {});
  const banner = screen.queryByTestId('subscription-banner')?.textContent ?? null;
  return { ...page, banner };
};

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  post.mockResolvedValue({ status: 500, data: {} });
  sessionStorage.clear();
});

afterEach(() => {
  cleanup();
});

const CASES: Array<[string, Variant]> = LIVE.flatMap((s) => [
  [s, 'plain'],
  [s, 'rich'],
] as Array<[string, Variant]>);

// Words a live plan's page or banner would show; none may show without access.
const RUNNING_WORDS = [
  SUB_TEXT.w13Date('31 December 2026'),
  SUB_TEXT.w13NoDate,
  SUB_TEXT.w14,
  SUB_TEXT.w15,
  SUB_TEXT.w17('31 December 2026'),
  SUB_TEXT.w17('31 January 2027'),
  SUB_TEXT.w7, // W20 (and the banner's W7)
  SUB_TEXT.w29,
  SUB_TEXT.w1('31 December 2026'),
  SUB_TEXT.w2('31 December 2026'),
  'Waiting for payment.', // W16
  SUB_TEXT.currentPlan, // W9
];

// ── DENY ────────────────────────────────────────────────────────────────────
describe('DENY 1: the owner of a live plan without access sees W21 only', () => {
  it.each(CASES)('%s (%s): W21, 0 buttons, no portal block, no W29 read, no banner', async (status, variant) => {
    const c = await capture(bodyOf(status, 'false', 'owner', variant), 'owner');
    expect(c.state).toBe(SUB_TEXT.w21);
    expect(c.buttons).toEqual(['Request setup']);
    expect(c.manage).toBe(false);
    expect(c.current).toBe(0);
    expect(c.waiting).toBe(false);
    expect(c.packageRead).toBe(false);
    expect(c.banner).toBeNull();
  });

  it.each(CASES)('%s (%s): none of the running-service words, and the W21 link to support', async (status, variant) => {
    serveGet(get, { [STATUS_URL]: ok(bodyOf(status, 'false', 'owner', variant)) });
    renderWithStatus(<AdvancedPlans constructionForSale />, { path: '/accounting/subscription' });
    await waitFor(() => expect(statusCalls(get)).toBe(1));
    await act(async () => {});
    const t = document.body.textContent ?? '';
    for (const w of RUNNING_WORDS) expect(t).not.toContain(w);
    for (const b of ['Start Free Trial', SUB_TEXT.subscribe, SUB_TEXT.changePlan, SUB_TEXT.updateCard, 'Open billing portal']) {
      expect(screen.queryByRole('button', { name: b })).not.toBeInTheDocument();
    }
    expect(screen.getByRole('link', { name: SUB_TEXT.w21Link })).toHaveAttribute('href', '/support');
  });
});

describe('DENY 2: the accountant of a live plan without access sees W23 only (AM-278 (4))', () => {
  it.each(CASES)('%s (%s): W23, 0 buttons, no portal block, no banner', async (status, variant) => {
    const c = await capture(bodyOf(status, 'false', 'accountant', variant), 'accountant');
    expect(c.state).toBe(SUB_TEXT.w23);
    expect(c.buttons).toEqual([]);
    expect(c.manage).toBe(false);
    expect(c.current).toBe(0);
    expect(c.waiting).toBe(false);
    expect(c.packageRead).toBe(false);
    expect(c.banner).toBeNull();
  });
});

describe('DENY 3: B6b\'s order — W24 and W22 still come before W21 (AM-278 (4))', () => {
  it.each(LIVE)('%s, a deletion open: W24 only, 0 buttons, no banner', async (status) => {
    const b = { ...bodyOf(status, 'false', 'owner', 'rich'), deletion_scheduled_for: '2027-01-07T08:00:00Z' };
    const c = await capture(b, 'owner');
    expect(c.state).toBe(SUB_TEXT.w24Server + SUB_TEXT.w24Where);
    expect(c.buttons).toEqual([]);
    expect(c.manage).toBe(false);
    expect(c.current).toBe(0);
    expect(c.waiting).toBe(false);
    expect(c.banner).toBeNull();
  });

  it.each(LIVE)('%s, complimentary: W22 only, 0 buttons, no banner', async (status) => {
    const b = { ...bodyOf(status, 'false', 'owner', 'plain'), complimentary: true };
    const c = await capture(b, 'owner');
    expect(c.state).toBe(SUB_TEXT.w22);
    expect(c.buttons).toEqual(['Request setup']);
    expect(c.manage).toBe(false);
    expect(c.banner).toBeNull();
  });
});

describe('DENY 4: the banner claims no running service for a live plan without access', () => {
  it.each(LIVE.flatMap((s) => [[s, true], [s, false]] as Array<[string, boolean]>))(
    '%s, can_manage %s: bannerContentOf is null',
    (status, canManage) => {
      const parsed = parseSubscriptionStatus({ ...STATE[status], has_access: false, can_manage: canManage });
      expect(parsed).not.toBeNull();
      expect(bannerContentOf(parsed!)).toBeNull();
    },
  );
});

describe('isLiveWithoutAccess: live status AND has_access exactly false', () => {
  it.each(ALL_STATUSES.flatMap((s) => [[s, 'true'], [s, 'absent'], [s, 'false']] as Array<[string, Access]>))(
    '%s, has_access %s',
    (status, access) => {
      const raw = access === 'absent' ? without(STATE[status], 'has_access') : { ...STATE[status], has_access: access === 'true' };
      const parsed = parseSubscriptionStatus(raw);
      expect(parsed).not.toBeNull();
      expect(isLiveWithoutAccess(parsed!)).toBe(LIVE.includes(status) && access === 'false');
    },
  );
});

// ── With has_access true or absent: exactly today ─────────────────────────
// Measured at a7f4736 (S98 G15 B6c), the same capture as above.
const TODAY: Record<string, Capture> = {
  // re-measured at G49 (AM-339): a trial shows Choose this plan on all three cards
  'trialing|true|owner|plain': {
    state: 'Free trial ends on 31 December 2026.A smaller plan chosen during the trial starts when the trial ends.Your Receipt Automation plan will be set to end when your paid Bookkeeping Service plan starts. You can check it in Settings → Subscription → Manage billing.',
    buttons: ['Choose this plan', 'Choose this plan', 'Choose this plan', 'Open billing portal'],
    manage: true, current: 0, waiting: false, packageRead: true,
    banner: 'Free trial: ends on 31 December 2026. Your plan starts then if a card is on file.Manage billing',
  },
  // re-measured at G49 (AM-339): a trial shows Choose this plan on all three cards
  'trialing|true|owner|rich': {
    state: 'Free trial ends on 31 December 2026.A smaller plan chosen during the trial starts when the trial ends.Your plan ends on 31 December 2026 and will not renew.Your Receipt Automation plan will be set to end when your paid Bookkeeping Service plan starts. You can check it in Settings → Subscription → Manage billing.',
    buttons: ['Choose this plan', 'Choose this plan', 'Choose this plan', 'Open billing portal'],
    manage: true, current: 0, waiting: true, packageRead: true,
    banner: 'Free trial: ends on 31 December 2026. Your plan starts then if a card is on file.Manage billing',
  },
  'trialing|true|accountant|plain': {
    state: 'Only the business owner can change the plan or billing.',
    buttons: [],
    manage: false, current: 0, waiting: false, packageRead: false,
    banner: 'Free trial: ends on 31 December 2026. The plan starts then if the owner has a card on file.',
  },
  'trialing|true|accountant|rich': {
    state: 'Only the business owner can change the plan or billing.',
    buttons: [],
    manage: false, current: 0, waiting: false, packageRead: false,
    banner: 'Free trial: ends on 31 December 2026. The plan starts then if the owner has a card on file.',
  },
  // re-measured at G49 (AM-339): a trial shows Choose this plan on all three cards
  'trialing|absent|owner|plain': {
    state: 'Free trial ends on 31 December 2026.A smaller plan chosen during the trial starts when the trial ends.Your Receipt Automation plan will be set to end when your paid Bookkeeping Service plan starts. You can check it in Settings → Subscription → Manage billing.',
    buttons: ['Choose this plan', 'Choose this plan', 'Choose this plan', 'Open billing portal'],
    manage: true, current: 0, waiting: false, packageRead: true,
    banner: 'Free trial: ends on 31 December 2026. Your plan starts then if a card is on file.Manage billing',
  },
  // re-measured at G49 (AM-339): a trial shows Choose this plan on all three cards
  'trialing|absent|owner|rich': {
    state: 'Free trial ends on 31 December 2026.A smaller plan chosen during the trial starts when the trial ends.Your plan ends on 31 December 2026 and will not renew.Your Receipt Automation plan will be set to end when your paid Bookkeeping Service plan starts. You can check it in Settings → Subscription → Manage billing.',
    buttons: ['Choose this plan', 'Choose this plan', 'Choose this plan', 'Open billing portal'],
    manage: true, current: 0, waiting: true, packageRead: true,
    banner: 'Free trial: ends on 31 December 2026. Your plan starts then if a card is on file.Manage billing',
  },
  'trialing|absent|accountant|plain': {
    state: 'Only the business owner can change the plan or billing.',
    buttons: [],
    manage: false, current: 0, waiting: false, packageRead: false,
    banner: 'Free trial: ends on 31 December 2026. The plan starts then if the owner has a card on file.',
  },
  'trialing|absent|accountant|rich': {
    state: 'Only the business owner can change the plan or billing.',
    buttons: [],
    manage: false, current: 0, waiting: false, packageRead: false,
    banner: 'Free trial: ends on 31 December 2026. The plan starts then if the owner has a card on file.',
  },
  'active|true|owner|plain': {
    state: 'A larger plan starts as soon as its payment goes through. A smaller plan starts at your next billing date.',
    buttons: ['Change plan', 'Change plan', 'Open billing portal'],
    manage: true, current: 1, waiting: false, packageRead: false,
    banner: null,
  },
  'active|true|owner|rich': {
    state: 'A larger plan starts as soon as its payment goes through. A smaller plan starts at your next billing date.Your plan ends on 31 January 2027 and will not renew.',
    buttons: ['Change plan', 'Change plan', 'Open billing portal'],
    manage: true, current: 1, waiting: true, packageRead: false,
    banner: null,
  },
  'active|true|accountant|plain': {
    state: 'Only the business owner can change the plan or billing.',
    buttons: [],
    manage: false, current: 0, waiting: false, packageRead: false,
    banner: null,
  },
  'active|true|accountant|rich': {
    state: 'Only the business owner can change the plan or billing.',
    buttons: [],
    manage: false, current: 0, waiting: false, packageRead: false,
    banner: null,
  },
  'active|absent|owner|plain': {
    state: 'A larger plan starts as soon as its payment goes through. A smaller plan starts at your next billing date.',
    buttons: ['Change plan', 'Change plan', 'Open billing portal'],
    manage: true, current: 1, waiting: false, packageRead: false,
    banner: null,
  },
  'active|absent|owner|rich': {
    state: 'A larger plan starts as soon as its payment goes through. A smaller plan starts at your next billing date.Your plan ends on 31 January 2027 and will not renew.',
    buttons: ['Change plan', 'Change plan', 'Open billing portal'],
    manage: true, current: 1, waiting: true, packageRead: false,
    banner: null,
  },
  'active|absent|accountant|plain': {
    state: 'Only the business owner can change the plan or billing.',
    buttons: [],
    manage: false, current: 0, waiting: false, packageRead: false,
    banner: null,
  },
  'active|absent|accountant|rich': {
    state: 'Only the business owner can change the plan or billing.',
    buttons: [],
    manage: false, current: 0, waiting: false, packageRead: false,
    banner: null,
  },
  'past_due|true|owner|plain': {
    state: 'Your last payment did not go through. The service is still running; please update your card.Update cardA larger plan starts as soon as its payment goes through. A smaller plan starts at your next billing date.',
    buttons: ['Update card', 'Change plan', 'Change plan', 'Open billing portal'],
    manage: true, current: 1, waiting: false, packageRead: false,
    banner: 'Your last payment did not go through. The service is still running; please update your card.Update card',
  },
  'past_due|true|owner|rich': {
    state: 'Your last payment did not go through. The service is still running; please update your card.Update cardA larger plan starts as soon as its payment goes through. A smaller plan starts at your next billing date.Your plan ends on 31 January 2027 and will not renew.',
    buttons: ['Update card', 'Change plan', 'Change plan', 'Open billing portal'],
    manage: true, current: 1, waiting: true, packageRead: false,
    banner: 'Your last payment did not go through. The service is still running; please update your card.Update card',
  },
  'past_due|true|accountant|plain': {
    state: 'Only the business owner can change the plan or billing.',
    buttons: [],
    manage: false, current: 0, waiting: false, packageRead: false,
    banner: null,
  },
  'past_due|true|accountant|rich': {
    state: 'Only the business owner can change the plan or billing.',
    buttons: [],
    manage: false, current: 0, waiting: false, packageRead: false,
    banner: null,
  },
  'past_due|absent|owner|plain': {
    state: 'Your last payment did not go through. The service is still running; please update your card.Update cardA larger plan starts as soon as its payment goes through. A smaller plan starts at your next billing date.',
    buttons: ['Update card', 'Change plan', 'Change plan', 'Open billing portal'],
    manage: true, current: 1, waiting: false, packageRead: false,
    banner: 'Your last payment did not go through. The service is still running; please update your card.Update card',
  },
  'past_due|absent|owner|rich': {
    state: 'Your last payment did not go through. The service is still running; please update your card.Update cardA larger plan starts as soon as its payment goes through. A smaller plan starts at your next billing date.Your plan ends on 31 January 2027 and will not renew.',
    buttons: ['Update card', 'Change plan', 'Change plan', 'Open billing portal'],
    manage: true, current: 1, waiting: true, packageRead: false,
    banner: 'Your last payment did not go through. The service is still running; please update your card.Update card',
  },
  'past_due|absent|accountant|plain': {
    state: 'Only the business owner can change the plan or billing.',
    buttons: [],
    manage: false, current: 0, waiting: false, packageRead: false,
    banner: null,
  },
  'past_due|absent|accountant|rich': {
    state: 'Only the business owner can change the plan or billing.',
    buttons: [],
    manage: false, current: 0, waiting: false, packageRead: false,
    banner: null,
  },
};

describe('has_access true or absent: today\'s output (measured at a7f4736)', () => {
  const keys = Object.keys(TODAY);
  it('the table covers every live status x true/absent x owner/accountant x plain/rich', () => {
    expect(keys).toHaveLength(LIVE.length * 2 * 2 * 2);
  });
  it.each(keys)('%s', async (key) => {
    const [status, access, role, variant] = key.split('|') as [string, Access, Role, Variant];
    expect(await capture(bodyOf(status, access, role, variant), role)).toEqual(role === 'owner' ? { ...TODAY[key], buttons: [...TODAY[key].buttons.filter((x) => x !== 'Open billing portal'), 'Request setup', ...TODAY[key].buttons.filter((x) => x === 'Open billing portal')] } : TODAY[key]);
  });
});

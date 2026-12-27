// S98 G61 (AM-448): the plans page's box — Paula's four lines — and the start
// buttons while a start is out: R-2 (busy while the browser leaves for Stripe,
// live again on a page restored by Back or after 15 seconds), R-9 (every start
// button off, only the pressed one says "Starting…"), R-7 (the "Your choice"
// colour on a white card). R-4 (no price ID → no box) has its own file, the
// price IDs being read when the page's module loads.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { body, CHECKOUT_URL, ok, renderWithStatus, serveGet, STATE, STATUS_URL, statusCalls } from '@/test/subscriptionFixtures';
import { AdvancedPlans } from './AdvancedPlans';

vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;

const CARD_BUTTON = 'Start Free Trial';
const CARD_BELOW = '15-day free trial · no card needed · cancel anytime';
const BOX_BUTTON = 'Start my free trial';
const BOX_BELOW = 'No card needed. Nothing is charged during the 15 days. Cancel anytime.';
const GONE = 'Want another plan? Choose it below.';
const STRIPE = { status: 200, data: { url: 'https://checkout.stripe.test/c/pay_g61' } };
const SIZES = [
  ['starter', 'Starter', '150 documents a month. $99 CAD/USD per month after your 15-day free trial.'],
  ['growth', 'Growth', '250 documents a month. $199 CAD/USD per month after your 15-day free trial.'],
  ['pro', 'Pro', '500 documents a month. $399 CAD/USD per month after your 15-day free trial.'],
] as const;

const renderPlans = async (status: unknown, search = '') => {
  serveGet(get, { [STATUS_URL]: status });
  const out = renderWithStatus(<AdvancedPlans />, { path: `/accounting/subscription${search}` });
  await waitFor(() => expect(statusCalls(get)).toBe(1));
  await act(async () => {});
  await screen.findAllByTestId(/^plan-card-/);
  return out;
};
const firstTrial = (search = '?size=growth') => renderPlans(ok(STATE.none), search);

const box = () => screen.queryByTestId('plan-chosen');
const boxButton = () => within(box() as HTMLElement).getByRole('button');
const cardButton = (key: string) => within(screen.getByTestId(`plan-card-${key}`)).getByRole('button');
const checkoutCalls = () => post.mock.calls.filter(([url]) => url === CHECKOUT_URL);
const press = async (el: HTMLElement) => {
  await act(async () => {
    fireEvent.click(el);
  });
};
// A checkout answer held open until release() is called.
const holdCheckout = () => {
  let release: (v: unknown) => void = () => {};
  post.mockImplementation(() => new Promise((r) => (release = r)));
  return (v: unknown) => act(async () => release(v));
};
const pageshow = (persisted: boolean) =>
  act(async () => {
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted }));
  });

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  post.mockResolvedValue({ status: 500, data: {} });
  sessionStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('G61 the box says exactly Paula\'s four lines', () => {
  it.each(SIZES)('%s: name, documents and price from the plan; the cards keep their words', async (size, name, terms) => {
    await firstTrial(`?size=${size}`);

    const lines = Array.from((box() as HTMLElement).children).map((el) => el.textContent);
    expect(lines).toEqual([`You chose ${name}`, terms, BOX_BUTTON, BOX_BELOW]);
    expect(boxButton()).toBeEnabled();
    expect(screen.queryByText(GONE)).toBeNull();
    expect(screen.getAllByRole('button', { name: CARD_BUTTON })).toHaveLength(3);
    expect(screen.getAllByText(CARD_BELOW)).toHaveLength(3);
    expect(screen.getByTestId(`plan-badge-${size}`)).toHaveTextContent('Your choice');
  });

  it('on a phone the box\'s button has the full width of the box (from 768 px up as before)', async () => {
    await firstTrial();

    expect(boxButton()).toHaveClass('max-md:w-full');
    expect(Array.from(boxButton().classList).filter((c) => c.includes('w-'))).toEqual(['max-md:w-full']);
  });

  const others: [string, unknown][] = [
    ['had a trial', ok(body({ ...STATE.none, had_trial: true }))],
    ['trial running', ok(STATE.trialing)],
    ['active', ok(STATE.active)],
    ['past due', ok(STATE.past_due)],
    ['paused', ok(STATE.paused)],
    ['ended', ok(STATE.ended)],
    ['cannot manage', ok(body({ ...STATE.none, can_manage: false }))],
    ['complimentary', ok(body({ ...STATE.none, complimentary: true }))],
    ['deletion scheduled', ok(body({ ...STATE.none, deletion_scheduled_for: '2027-01-20T00:00:00Z' }))],
    ['checkout not allowed', ok(body({ ...STATE.none, can_start_checkout: false }))],
  ];
  it.each(others)('%s: no box and none of its words', async (_label, status) => {
    await renderPlans(status, '?size=growth');

    expect(box()).toBeNull();
    expect(screen.queryByText(/^You chose/)).toBeNull();
    expect(screen.queryByText(BOX_BELOW)).toBeNull();
    expect(screen.queryByRole('button', { name: BOX_BUTTON })).toBeNull();
  });
});

describe('G61 R-9: while one start is out, every start button is off', () => {
  it('the box pressed: only the box says "Starting…"; the three cards are off and keep their words; a press sends nothing', async () => {
    await firstTrial();
    holdCheckout();

    await press(boxButton());

    expect(boxButton()).toHaveTextContent('Starting…');
    expect(boxButton()).toBeDisabled();
    for (const key of ['starter', 'growth', 'pro']) {
      expect(cardButton(key)).toBeDisabled();
      expect(cardButton(key)).toHaveTextContent(CARD_BUTTON);
    }
    await press(cardButton('pro'));
    await press(cardButton('growth'));
    expect(checkoutCalls()).toEqual([[CHECKOUT_URL, { price_id: 'price_test_growth' }]]);
  });

  it('a card pressed: only that card says "Starting…"; the box and the other cards are off', async () => {
    await firstTrial();
    holdCheckout();

    await press(cardButton('pro'));

    expect(cardButton('pro')).toHaveTextContent('Starting…');
    expect(boxButton()).toBeDisabled();
    expect(boxButton()).toHaveTextContent(BOX_BUTTON);
    for (const key of ['starter', 'growth']) {
      expect(cardButton(key)).toBeDisabled();
      expect(cardButton(key)).toHaveTextContent(CARD_BUTTON);
    }
    expect(screen.getAllByText('Starting…')).toHaveLength(1);
  });

  it('without a size: the pressed card says "Starting…", the other two are off', async () => {
    await firstTrial('');
    holdCheckout();

    await press(cardButton('starter'));

    expect(screen.getAllByText('Starting…')).toHaveLength(1);
    expect(cardButton('starter')).toHaveTextContent('Starting…');
    expect(cardButton('growth')).toBeDisabled();
    expect(cardButton('pro')).toBeDisabled();
  });

  it('the answer (an error) puts every button back', async () => {
    await firstTrial();
    const answer = holdCheckout();
    await press(boxButton());

    await answer({ status: 500, data: { error: 'Stripe is down.' } });

    expect(boxButton()).toBeEnabled();
    expect(boxButton()).toHaveTextContent(BOX_BUTTON);
    for (const key of ['starter', 'growth', 'pro']) expect(cardButton(key)).toBeEnabled();
    expect(screen.queryByText('Starting…')).toBeNull();
  });
});

describe('G61 R-2: "go to Stripe" keeps the button busy while the browser leaves', () => {
  it('after the answer: still "Starting…" and off; another press sends nothing', async () => {
    await firstTrial();
    post.mockResolvedValue(STRIPE);

    await press(boxButton());
    await act(async () => {});

    expect(boxButton()).toHaveTextContent('Starting…');
    expect(boxButton()).toBeDisabled();
    for (const key of ['starter', 'growth', 'pro']) expect(cardButton(key)).toBeDisabled();
    await press(boxButton());
    await press(cardButton('growth'));
    expect(checkoutCalls()).toHaveLength(1);
  });

  it('Back from Stripe brings the page back as it was: pageshow (persisted) makes it live, the status is read again', async () => {
    await firstTrial();
    post.mockResolvedValue(STRIPE);
    await press(boxButton());
    await act(async () => {});
    expect(boxButton()).toHaveTextContent('Starting…');

    await pageshow(false);
    expect(boxButton()).toHaveTextContent('Starting…');

    await pageshow(true);

    expect(boxButton()).toHaveTextContent(BOX_BUTTON);
    expect(boxButton()).toBeEnabled();
    for (const key of ['starter', 'growth', 'pro']) expect(cardButton(key)).toBeEnabled();
    await waitFor(() => expect(statusCalls(get)).toBe(2));
    await press(boxButton());
    expect(checkoutCalls()).toHaveLength(2);
  });

  it('a page that never leaves: live again after 15 seconds, not one millisecond before', async () => {
    await firstTrial();
    post.mockResolvedValue(STRIPE);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });

    await press(boxButton());
    await act(async () => {});
    await act(async () => {
      vi.advanceTimersByTime(14999);
    });
    expect(boxButton()).toHaveTextContent('Starting…');
    expect(boxButton()).toBeDisabled();

    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(boxButton()).toHaveTextContent(BOX_BUTTON);
    expect(boxButton()).toBeEnabled();
  });

  it('a card\'s start is held the same way', async () => {
    await firstTrial('');
    post.mockResolvedValue(STRIPE);

    await press(cardButton('pro'));
    await act(async () => {});

    expect(cardButton('pro')).toHaveTextContent('Starting…');
    await press(cardButton('starter'));
    expect(checkoutCalls()).toHaveLength(1);
    await pageshow(true);
    expect(cardButton('pro')).toHaveTextContent(CARD_BUTTON);
    expect(cardButton('pro')).toBeEnabled();
  });
});

describe('G61 R-7: "Your choice" on a white card', () => {
  it('uses the darker blue on a white card; the dark card keeps its own colours', async () => {
    await firstTrial('?size=starter');
    expect(screen.getByTestId('plan-badge-starter')).toHaveClass('text-[var(--color-primary-hover)]');
    expect(screen.getByTestId('plan-badge-starter')).not.toHaveClass('text-[var(--color-primary)]');
    expect(screen.getByTestId('plan-badge-growth')).toHaveClass('text-blue-300');
  });
});

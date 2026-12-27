// S98 G61 (R-6 of the G60 review): three behaviours of the start buttons that
// were right in the code and pinned by no test — an error, then a second press
// sends a second call; without a size a card pressed twice sends one call; a
// second card pressed while a call is out sends none — and the other answers
// that must put the buttons back (only "go to Stripe" keeps them busy, R-2).
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { SUB_TEXT } from '@/hooks/useSubscriptionStatus';
import { CHECKOUT_URL, ok, renderWithStatus, serveGet, STATE, STATUS_URL, statusCalls } from '@/test/subscriptionFixtures';
import { AdvancedPlans } from './AdvancedPlans';

vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;

const renderPlans = async (status: unknown, search = '') => {
  serveGet(get, { [STATUS_URL]: status });
  renderWithStatus(<AdvancedPlans />, { path: `/accounting/subscription${search}` });
  await waitFor(() => expect(statusCalls(get)).toBe(1));
  await act(async () => {});
  await screen.findAllByTestId(/^plan-card-/);
};
const box = () => screen.getByTestId('plan-chosen');
const boxButton = () => within(box()).getByRole('button');
const cardButton = (key: string) => within(screen.getByTestId(`plan-card-${key}`)).getByRole('button');
const sent = () => post.mock.calls.filter(([url]) => url === CHECKOUT_URL).map(([, b]) => (b as { price_id: string }).price_id);
const press = async (...els: HTMLElement[]) => {
  // All presses in ONE tick: no render between them.
  await act(async () => {
    for (const el of els) fireEvent.click(el);
  });
};
const hold = () => {
  let release: (v: unknown) => void = () => {};
  post.mockImplementation(() => new Promise((r) => (release = r)));
  return (v: unknown) => act(async () => release(v));
};

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  sessionStorage.clear();
});

describe('G61 R-6: after an error the next press sends again', () => {
  it('the box: 500, then a second press sends a second call', async () => {
    await renderPlans(ok(STATE.none), '?size=growth');
    post.mockResolvedValue({ status: 500, data: { error: 'Stripe is down.' } });

    await press(boxButton());
    expect(await screen.findByText('Stripe is down.')).toBeInTheDocument();
    expect(boxButton()).toBeEnabled();
    await press(boxButton());

    expect(sent()).toEqual(['price_test_growth', 'price_test_growth']);
  });

  it('a card without a size: 500, then a second press sends a second call', async () => {
    await renderPlans(ok(STATE.none));
    post.mockResolvedValue({ status: 500, data: { error: 'Stripe is down.' } });

    await press(cardButton('pro'));
    await screen.findByText('Stripe is down.');
    await press(cardButton('pro'));

    expect(sent()).toEqual(['price_test_pro', 'price_test_pro']);
  });

  it('503 (billing not configured): the buttons are live again, the next press sends again', async () => {
    await renderPlans(ok(STATE.none), '?size=growth');
    post.mockResolvedValue({ status: 503, data: {} });

    await press(boxButton());
    expect(await screen.findByText('Billing is not configured yet — please contact support.')).toBeInTheDocument();
    expect(boxButton()).toBeEnabled();
    expect(cardButton('starter')).toBeEnabled();
    await press(cardButton('starter'));

    expect(sent()).toEqual(['price_test_growth', 'price_test_starter']);
  });

  it('a cancelled request (no answer): live again', async () => {
    await renderPlans(ok(STATE.none), '?size=growth');
    post.mockResolvedValue(null);

    await press(boxButton());
    expect(await screen.findByText('Request was cancelled — please try again.')).toBeInTheDocument();
    expect(boxButton()).toBeEnabled();
    expect(screen.queryByText('Starting…')).toBeNull();
  });
});

describe('G61 R-6: one call per start, whichever buttons are pressed', () => {
  it('without a size, a card pressed twice before a render: one call', async () => {
    await renderPlans(ok(STATE.none));
    hold();

    await press(cardButton('growth'), cardButton('growth'));

    expect(sent()).toEqual(['price_test_growth']);
  });

  it('without a size, another card pressed in the same tick: none for it', async () => {
    await renderPlans(ok(STATE.none));
    hold();

    await press(cardButton('growth'), cardButton('pro'), cardButton('starter'));

    expect(sent()).toEqual(['price_test_growth']);
  });

  it('another card pressed while the call is out (after a render): none', async () => {
    await renderPlans(ok(STATE.none));
    const answer = hold();
    await press(cardButton('starter'));

    await press(cardButton('pro'));
    await press(cardButton('growth'));
    expect(sent()).toEqual(['price_test_starter']);

    await answer({ status: 500, data: {} });
    await press(cardButton('pro'));
    expect(sent()).toEqual(['price_test_starter', 'price_test_pro']);
  });

  it('the box and then a card in the same tick: the box\'s plan only', async () => {
    await renderPlans(ok(STATE.none), '?size=starter');
    hold();

    await press(boxButton(), cardButton('pro'));

    expect(sent()).toEqual(['price_test_starter']);
  });

  it('"Subscribe" after a plan ended: one call, the other cards off while it is out', async () => {
    await renderPlans(ok(STATE.ended));
    hold();

    await press(cardButton('pro'), cardButton('pro'));

    expect(sent()).toEqual(['price_test_pro']);
    expect(cardButton('pro')).toHaveTextContent('Starting…');
    expect(cardButton('starter')).toBeDisabled();
    expect(cardButton('starter')).toHaveTextContent(SUB_TEXT.subscribe);
    expect(cardButton('growth')).toBeDisabled();
  });
});

describe('G61 a refused start (409) re-reads the status and draws that state', () => {
  it('the box goes with the first-trial state; nothing stays busy', async () => {
    let reads = 0;
    serveGet(get, { [STATUS_URL]: () => (++reads === 1 ? ok(STATE.none) : ok(STATE.trialing)) });
    renderWithStatus(<AdvancedPlans />, { path: '/accounting/subscription?size=growth' });
    await screen.findByTestId('plan-chosen');
    post.mockResolvedValue({ status: 409, data: { code: 'already_trialing' } });

    await press(boxButton());

    await waitFor(() => expect(screen.queryByTestId('plan-chosen')).toBeNull());
    expect(screen.queryByText('Starting…')).toBeNull();
    expect(sent()).toEqual(['price_test_growth']);
  });
});

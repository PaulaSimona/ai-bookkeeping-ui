// The subscription banner (S98 G15 B6b, trace 5.1, 5.3; texts W1–W8).
// DENY first: no request for a Receipt Automation user; nothing on a failed
// read; no button for an accountant; then each state's words verbatim.
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { SUB_TEXT } from '@/hooks/useSubscriptionStatus';
import {
  ALL_STATUSES,
  body,
  ok,
  PORTAL_URL,
  renderWithStatus,
  serveGet,
  STATE,
  STATUS_URL,
  statusCalls,
  without,
} from '@/test/subscriptionFixtures';
import { SubscriptionBanner } from './SubscriptionBanner';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;

const page = <SubscriptionBanner><p>the page</p></SubscriptionBanner>;

const renderBanner = async (answer: unknown, opts: { path?: string; hasTier2?: boolean } = {}) => {
  serveGet(get, { [STATUS_URL]: answer });
  renderWithStatus(page, { path: opts.path ?? '/accounting/dashboard', hasTier2: opts.hasTier2 ?? true });
  if (opts.hasTier2 !== false) await waitFor(() => expect(statusCalls(get)).toBe(1));
  await act(async () => {});
};

const banner = () => screen.queryByTestId('subscription-banner');

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  post.mockResolvedValue({ status: 500, data: {} });
});

describe('DENY: no request, no banner', () => {
  it('a Receipt Automation user (has_tier2 false): the page as is, no request', async () => {
    await renderBanner(ok(STATE.paused), { hasTier2: false });
    expect(screen.getByText('the page')).toBeInTheDocument();
    expect(banner()).not.toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it.each(['/accounting/subscription', '/accounting/subscription/success', '/onboarding'])(
    'not on %s, and no request from the banner there',
    async (path) => {
      serveGet(get, { [STATUS_URL]: ok(STATE.paused) });
      renderWithStatus(page, { path });
      await act(async () => {});
      expect(banner()).not.toBeInTheDocument();
      expect(get).not.toHaveBeenCalled();
    },
  );

  it.each([
    ['null', null],
    ['401', { status: 401, data: {} }],
    ['403', { status: 403, data: {} }],
    ['404', { status: 404, data: {} }],
    ['429', { status: 429, data: {} }],
    ['500', { status: 500, data: {} }],
    ['an unknown status', ok(body({ status: 'something_new' }))],
    ['no status', ok(without(body(), 'status'))],
  ])('a failed read (%s): no banner', async (_l, answer) => {
    await renderBanner(answer);
    expect(banner()).not.toBeInTheDocument();
    expect(screen.getByText('the page')).toBeInTheDocument();
  });

  it('a rejected read: no banner', async () => {
    await renderBanner(new Error('network'));
    expect(banner()).not.toBeInTheDocument();
  });

  it('while loading: no banner', async () => {
    get.mockImplementation(() => new Promise(() => {}));
    renderWithStatus(page, { path: '/accounting/dashboard' });
    await act(async () => {});
    expect(banner()).not.toBeInTheDocument();
  });

  it.each(ALL_STATUSES)('an accountant (%s): no button', async (status) => {
    await renderBanner(ok({ ...STATE[status], can_manage: false }));
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(post).not.toHaveBeenCalled();
  });

  it.each(['active', 'none', 'ended'])('%s: nothing', async (status) => {
    await renderBanner(ok(STATE[status]));
    expect(banner()).not.toBeInTheDocument();
  });

  it('complimentary: nothing', async () => {
    await renderBanner(ok({ ...STATE.none, complimentary: true }));
    expect(banner()).not.toBeInTheDocument();
  });

  it.each([false, undefined])('paused with has_access %s: nothing', async (access) => {
    await renderBanner(ok(access === undefined ? without(STATE.paused, 'has_access') : { ...STATE.paused, has_access: access }));
    expect(banner()).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(SUB_TEXT.od1);
  });

  it('trialing with no end date: no banner (never "Invalid Date")', async () => {
    await renderBanner(ok({ ...STATE.trialing, trial: { ...(STATE.trialing.trial as object), ends_at: null } }));
    expect(banner()).not.toBeInTheDocument();
  });

  it('an account deletion in its 7 days: the words, no button', async () => {
    await renderBanner(ok({ ...STATE.past_due, deletion_scheduled_for: '2026-12-23T18:00:00Z' }));
    expect(banner()).toHaveTextContent(SUB_TEXT.w7);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('nothing in G18’s scope: no count for a trialing answer', async () => {
    await renderBanner(ok(STATE.trialing));
    const t = banner()?.textContent ?? '';
    expect(t).not.toContain('143');
    expect(t).not.toMatch(/\b7\b/);
    expect(t).not.toMatch(/\bused\b|\bleft\b|remaining/i);
  });
});

describe('the words, per state and role (W1–W8)', () => {
  it.each([
    ['trialing', 'owner', 'Free trial: ends on 31 December 2026. Your plan starts then if a card is on file.', 'Manage billing'],
    ['trialing', 'accountant', 'Free trial: ends on 31 December 2026. The plan starts then if the owner has a card on file.', null],
    ['paused', 'owner', 'Your trial has ended. Add a card to continue; your documents are kept.', 'Add a card and resume'],
    ['paused', 'accountant', 'The free trial has ended. The documents are kept; the owner can add a card to continue.', null],
    ['unpaid', 'owner', 'A payment did not go through, so new documents are not being processed. Your documents are kept. Update your card to continue.', 'Update card'],
    ['unpaid', 'accountant', 'A payment did not go through, so new documents are not being processed. The documents are kept; the owner can update the card.', null],
    ['incomplete', 'owner', 'A payment did not go through, so new documents are not being processed. Your documents are kept. Update your card to continue.', 'Update card'],
    ['incomplete', 'accountant', 'A payment did not go through, so new documents are not being processed. The documents are kept; the owner can update the card.', null],
    ['past_due', 'owner', 'Your last payment did not go through. The service is still running; please update your card.', 'Update card'],
  ])('%s, %s', async (status, role, words, button) => {
    await renderBanner(ok({ ...STATE[status], can_manage: role === 'owner' }));
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.queryAllByRole('button').map((b) => b.textContent)).toEqual(button ? [button] : []);
  });

  it('past_due, accountant: nothing (W8)', async () => {
    await renderBanner(ok({ ...STATE.past_due, can_manage: false }));
    expect(banner()).not.toBeInTheDocument();
  });

  it('OD-1 is not shown for unpaid, incomplete, past_due or trialing', async () => {
    for (const status of ['unpaid', 'incomplete', 'past_due', 'trialing']) {
      get.mockReset();
      serveGet(get, { [STATUS_URL]: ok(STATE[status]) });
      const { unmount } = renderWithStatus(page, { path: '/accounting/dashboard' });
      await waitFor(() => expect(banner()).toBeInTheDocument());
      expect(banner()?.textContent).not.toContain(SUB_TEXT.od1);
      unmount();
    }
  });

  it.each([
    ['trialing', 'Manage billing'],
    ['paused', 'Add a card and resume'],
    ['unpaid', 'Update card'],
    ['past_due', 'Update card'],
  ])('%s: "%s" calls the portal route with no body', async (status, label) => {
    const user = userEvent.setup();
    await renderBanner(ok(STATE[status]));
    await user.click(screen.getByRole('button', { name: label }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0]).toEqual([PORTAL_URL]);
  });
});

// AM-266 (2), (3): W5/W6 need has_access === true, as OD-1 does; a
// complimentary business with an old stopped row gets nothing.
describe('AM-266: access and complimentary in the banner', () => {
  it.each([
    ['unpaid', false],
    ['unpaid', undefined],
    ['incomplete', false],
    ['incomplete', undefined],
  ])('DENY: %s with has_access %s: no banner for the owner or the accountant', async (status, access) => {
    for (const owner of [true, false]) {
      get.mockReset();
      const base = { ...STATE[status], can_manage: owner };
      serveGet(get, { [STATUS_URL]: ok(access === undefined ? without(base, 'has_access') : { ...base, has_access: access }) });
      const { unmount } = renderWithStatus(page, { path: '/accounting/dashboard' });
      await waitFor(() => expect(statusCalls(get)).toBe(1));
      await act(async () => {});
      expect(banner()).not.toBeInTheDocument();
      expect(screen.queryAllByRole('button')).toHaveLength(0);
      unmount();
    }
  });

  it.each(['paused', 'unpaid', 'incomplete'])('DENY: complimentary with an old %s row: no banner', async (status) => {
    await renderBanner(ok({ ...STATE[status], complimentary: true }));
    expect(banner()).not.toBeInTheDocument();
  });
});

// CON-14c (AM-507, AM-518 C): while construction is not for sale the plans
// page is today's, byte for byte. The snapshot file next to this one was
// written by THIS test on origin/main 4b67c90 (before the Construction card
// came in), so the tip must give the same markup and the same calls in every
// state below, by the page's own parameter (constructionForSale={false}),
// never by the constant.
import { act, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { ALL_STATUSES, body, ok, renderWithStatus, serveGet, STATE, STATUS_URL, statusCalls } from '@/test/subscriptionFixtures';
import { AdvancedPlans } from './AdvancedPlans';

vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

// The page as it stands once the status read has landed: its whole markup
// and every call it made.
const page = async (status: unknown, opts: { path?: string; role?: string } = {}) => {
  serveGet(get, { [STATUS_URL]: status });
  const view = renderWithStatus(<AdvancedPlans constructionForSale={false} />, {
    path: opts.path ?? '/accounting/subscription',
    role: opts.role ?? 'owner',
  });
  await waitFor(() => expect(statusCalls(get)).toBe(1));
  await act(async () => {});
  await act(async () => {});
  const calls = [...get.mock.calls.map(([u]) => `GET ${u}`), ...post.mock.calls.map(([u]) => `POST ${u}`)];
  const markup = document.body.innerHTML;
  view.unmount();
  return { markup, calls };
};

describe("not for sale: the plans page is today's, byte for byte", () => {
  for (const status of ALL_STATUSES) {
    for (const role of ['owner', 'accountant']) {
      it(`${status}, ${role}`, async () => {
        const st = role === 'owner' ? STATE[status] : { ...STATE[status], can_manage: false };
        expect(await page(ok(st), { role })).toMatchSnapshot();
      });
    }
  }

  it('the owner, a deletion open', async () => {
    expect(await page(ok({ ...STATE.none, deletion_scheduled_for: '2027-01-20' }))).toMatchSnapshot();
  });

  it('the owner, complimentary', async () => {
    expect(await page(ok({ ...STATE.active, complimentary: true }))).toMatchSnapshot();
  });

  it('the status read failed (500)', async () => {
    expect(await page({ status: 500, data: {} })).toMatchSnapshot();
  });

  it('an unknown body', async () => {
    expect(await page(ok(body({ status: 'weird' })))).toMatchSnapshot();
  });

  it("the chosen plan's box (?size=growth)", async () => {
    expect(await page(ok(STATE.none), { path: '/accounting/subscription?size=growth' })).toMatchSnapshot();
  });
});

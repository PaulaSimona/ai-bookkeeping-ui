// CON-14a: the phone and the message go into the POST's body and nowhere
// else: no tag (the Google tag's dataLayer, a script or image address, an
// attribute of any element but the fields' own value), no browser store
// (localStorage, sessionStorage, cookies), no address (the router's or the
// window's, the history state), no Sentry breadcrumb (a real Sentry client
// with its breadcrumbs integration records every crumb here; nothing is
// sent), no console line. A positive control shows the probe sees crumbs.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as Sentry from '@sentry/react';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { ok, renderWithStatus, serveGet, STATE, STATUS_URL, statusCalls } from '@/test/subscriptionFixtures';
import { AdvancedPlans } from './AdvancedPlans';
import { SUPPORT_URL } from './ConstructionCard';

vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;

const CANARY_PHONE = '7770001234';
const CANARY_MESSAGE = 'canarymsgQz81';
const CANARIES = [CANARY_PHONE, CANARY_MESSAGE];

const crumbs: string[] = [];
const sent: unknown[] = [];

beforeAll(() => {
  Sentry.init({
    dsn: 'https://public@o0.ingest.invalid/0',
    defaultIntegrations: false,
    integrations: [Sentry.breadcrumbsIntegration({ console: true, dom: true, fetch: true, history: true, xhr: true })],
    beforeBreadcrumb: (b) => {
      crumbs.push(JSON.stringify(b));
      return b;
    },
    beforeSend: () => null,
    sendClientReports: false,
    transport: () => ({
      send: async (env: unknown) => {
        sent.push(env);
        return {};
      },
      flush: async () => true,
    }),
  });
});
afterAll(async () => {
  await Sentry.close();
});

const cookieAndStores = (): string => {
  const out: string[] = [document.cookie];
  for (const s of [localStorage, sessionStorage]) {
    for (let i = 0; i < s.length; i += 1) {
      const k = s.key(i) as string;
      out.push(k, s.getItem(k) ?? '');
    }
  }
  return out.join('\n');
};

// Every attribute of every element, except the fields' own value.
const attributes = (): string => {
  const out: string[] = [];
  document.querySelectorAll('*').forEach((el) => {
    for (const a of Array.from(el.attributes)) {
      const field = el.tagName === 'INPUT' || el.tagName === 'TEXTAREA';
      if (field && a.name === 'value') continue;
      out.push(`${a.name}=${a.value}`);
    }
  });
  return out.join('\n');
};

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  localStorage.clear();
  sessionStorage.clear();
  crumbs.length = 0;
});

describe('the canary phone and message go only into the POST body', () => {
  it.each([
    ['sent (201 with a ticket)', { status: 201, data: { ticket_number: 'AIB-20270103-1111' } }],
    ['refused (429)', { status: 429, data: {} }],
    ['failed (500)', { status: 500, data: {} }],
    ['dropped (undefined)', undefined],
  ])('%s', async (_name, answer) => {
    const logs: string[] = [];
    for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) {
      vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
        logs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
      });
    }
    window.dataLayer = [];
    serveGet(get, { [STATUS_URL]: ok(STATE.active) });
    post.mockResolvedValue(answer);
    renderWithStatus(<AdvancedPlans constructionForSale />, { path: '/accounting/subscription' });
    await waitFor(() => expect(statusCalls(get)).toBe(1));
    const user = userEvent.setup();
    const card = await screen.findByTestId('plan-construction');
    await user.click(await within(card).findByRole('button', { name: 'Request setup' }));
    await user.type(screen.getByLabelText('Phone (optional)'), CANARY_PHONE);
    await user.type(screen.getByLabelText('Message (optional)'), CANARY_MESSAGE);
    await user.click(within(card).getByRole('button', { name: 'Send request' }));
    await act(async () => {});
    await act(async () => {});

    // The body carries both (the probe is not blind).
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][0]).toBe(SUPPORT_URL);
    expect(JSON.stringify(post.mock.calls[0][1])).toContain(CANARY_PHONE);
    expect(JSON.stringify(post.mock.calls[0][1])).toContain(CANARY_MESSAGE);
    // Positive control: the real client recorded the typing and the clicks.
    expect(crumbs.some((c) => c.includes('"ui.click"'))).toBe(true);
    expect(crumbs.some((c) => c.includes('"ui.input"'))).toBe(true);

    const places: Record<string, string> = {
      breadcrumbs: crumbs.join('\n'),
      sentEnvelopes: JSON.stringify(sent),
      tag: JSON.stringify(window.dataLayer ?? null),
      scriptsAndImages: Array.from(document.querySelectorAll('script,img,link,iframe'))
        .map((e) => `${e.getAttribute('src')}|${e.getAttribute('href')}`)
        .join('\n'),
      attributes: attributes(),
      stores: cookieAndStores(),
      address: `${window.location.href}\n${JSON.stringify(window.history.state)}\n${screen.getByTestId('location').textContent}`,
      title: document.title,
      console: logs.join('\n'),
    };
    for (const [where, value] of Object.entries(places)) {
      for (const c of CANARIES) expect({ where, has: value.includes(c) }).toEqual({ where, has: false });
    }
    expect(window.dataLayer).toEqual([]);
    delete window.dataLayer;
  });

  it('the form gives the browser no submit to remember (no action, no method, no navigation)', async () => {
    serveGet(get, { [STATUS_URL]: ok(STATE.active) });
    post.mockResolvedValue({ status: 500, data: {} });
    renderWithStatus(<AdvancedPlans constructionForSale />, { path: '/accounting/subscription' });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: 'Request setup' }));
    const form = screen.getByTestId('construction-form');
    expect(form).not.toHaveAttribute('action');
    expect(form).not.toHaveAttribute('method');
    const before = window.location.href;
    await act(async () => {
      fireEvent.submit(form);
    });
    expect(window.location.href).toBe(before);
    expect(screen.getByTestId('location').textContent).toBe('/accounting/subscription');
  });
});

// S98 G48 T3 (+ T5 for the route rule): the Google Ads tag loads only on the
// six public pages, never on an app route (AM-293 (2)).
import { act, render } from '@testing-library/react';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AdsTagRoute } from './AdsTagRoute';
import { commands, expectedSetup, googleScripts, resetAdsTag, stubScriptElement, TAG_SRC } from '@/test/adsTagStub';

const PUBLIC = ['/', '/pricing', '/faq', '/register', '/privacy-policy', '/terms-of-service'];
const APP = [
  '/dashboard',
  '/documents',
  '/settings',
  '/login',
  '/onboarding',
  '/accounting/ledger',
  '/accounting/subscription',
  '/accounting/subscription/success',
  '/internal/queue',
  '/accountant/ledger',
  '/check-email',
  '/verify-email',
  '/forgot-password',
  '/reset-password',
  '/invite/accept',
  '/staff-invite/accept',
  '/no-such-page',
  '/pricing/extra',
];

let nav: NavigateFunction;
const Nav = () => {
  nav = useNavigate();
  return null;
};
const mount = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <AdsTagRoute />
      <Nav />
    </MemoryRouter>,
  );
const go = async (to: string) => {
  await act(async () => {
    nav(to);
  });
};

const expectOneTag = () => {
  expect(googleScripts()).toHaveLength(1);
  expect(googleScripts()[0].getAttribute('src')).toBe(TAG_SRC);
  expect(commands()).toEqual(expectedSetup(expect.any(Date)));
};
const expectNoTag = () => {
  expect(googleScripts()).toHaveLength(0);
  expect(window.dataLayer).toBeUndefined();
  expect(window.gtag).toBeUndefined();
};

beforeEach(() => {
  resetAdsTag();
  stubScriptElement();
});
afterEach(() => {
  resetAdsTag();
});

describe('T3 the route rule', () => {
  it.each(PUBLIC)('%s → one script, the commands once', (path) => {
    mount(path);
    expectOneTag();
  });

  it.each(PUBLIC)('%s with a query → one script; the query is never in the dataLayer', (path) => {
    mount(`${path}?gclid=TEST&utm_source=google`);
    expectOneTag();
  });

  it.each(APP)('%s → no script, no dataLayer', (path) => {
    mount(path);
    expectNoTag();
  });

  it('app → app navigation never loads it', async () => {
    mount('/dashboard');
    for (const to of ['/documents', '/onboarding', '/accounting/ledger', '/login', '/internal/queue']) {
      await go(to);
      expectNoTag();
    }
  });

  it('app → public loads it on arrival', async () => {
    mount('/login');
    expectNoTag();
    await go('/register');
    expectOneTag();
  });

  it('public → app → public → still one script and the commands once', async () => {
    mount('/');
    expectOneTag();
    await go('/dashboard');
    expectOneTag();
    await go('/pricing');
    expectOneTag();
    await go('/faq');
    expectOneTag();
  });
});

describe('T5 the route rule sends nothing personal', () => {
  it.each(PUBLIC)('%s with a query, then every app path: no session id, no e-mail, no query', async (path) => {
    mount(`${path}?gclid=TEST&session_id=cs_test_x&email=owner@example.test`);
    for (const to of APP) await go(`${to}?session_id=cs_test_x&org=org-77`);
    await go(`${path}?again=1`);
    expect(commands()).toHaveLength(5);
    const json = JSON.stringify(window.dataLayer);
    expect(json).not.toContain('cs_test');
    expect(json).not.toContain('@');
    expect(json).not.toContain('?');
    expect(json).not.toContain('gclid');
    expect(json).not.toContain('org-77');
  });
});

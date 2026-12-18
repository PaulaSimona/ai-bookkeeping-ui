// S98 G48-FU F1 (G48 review F-2, AM-302): the route rule never loads the
// Google Ads tag for a signed-in visitor (a sign-in token stored), even on
// the six public pages. Once the token is gone, the next navigation to a
// public page loads it, once.
import { act, render } from '@testing-library/react';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { removeAuth, setRefresh, setToken } from '@/utils/auth';
import { AdsTagRoute } from './AdsTagRoute';
import { commands, expectedSetup, googleScripts, resetAdsTag, stubScriptElement, TAG_SRC } from '@/test/adsTagStub';

const PUBLIC = ['/', '/pricing', '/faq', '/register', '/privacy-policy', '/terms-of-service'];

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

const expectNoTag = () => {
  expect(googleScripts()).toHaveLength(0);
  expect(window.dataLayer).toBeUndefined();
  expect(window.gtag).toBeUndefined();
};
const expectOneTag = () => {
  expect(googleScripts()).toHaveLength(1);
  expect(googleScripts()[0].getAttribute('src')).toBe(TAG_SRC);
  expect(commands()).toEqual(expectedSetup(expect.any(Date)));
};

const signIn = () => {
  setToken('header.payload.signature');
  setRefresh('refresh.payload.signature');
};

beforeEach(() => {
  resetAdsTag();
  stubScriptElement();
});
afterEach(() => {
  resetAdsTag();
});

describe('F1 signed in: never the tag', () => {
  it.each(PUBLIC)('%s with a token stored → no script, no dataLayer', (path) => {
    signIn();
    mount(path);
    expectNoTag();
  });

  it.each(PUBLIC)('%s with a query and a token stored → no script, no dataLayer', (path) => {
    signIn();
    mount(`${path}?gclid=TEST`);
    expectNoTag();
  });

  it('a signed-in visitor moving through all six public pages → never the tag', async () => {
    signIn();
    mount('/dashboard');
    for (const p of PUBLIC) await go(p);
    await go('/settings');
    await go('/faq');
    expectNoTag();
  });
});

describe('F1 the token removed, then a navigation', () => {
  it.each(PUBLIC)('signed in at %s; signed out; the next public page → the tag once', async (path) => {
    signIn();
    mount(path);
    expectNoTag();
    removeAuth();
    await go(path === '/pricing' ? '/faq' : '/pricing');
    expectOneTag();
    await go('/dashboard');
    await go(path);
    expectOneTag();
  });

  it('signed out, then an app path → still no tag', async () => {
    signIn();
    mount('/faq');
    removeAuth();
    await go('/dashboard');
    expectNoTag();
  });
});

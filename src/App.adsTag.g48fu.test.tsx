// S98 G48-FU F1 (G48 review F-2, AM-302), through the real App as the
// review's probe did: real pages, only the api client and useUser mocked.
// A visitor with a sign-in token stored who opens '/' sees the landing page
// until the user loads (HomeRedirect), then the redirect: the Google Ads tag
// is never loaded on the way. The same visit without a token loads it.
import { act, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { makeStore } from '@/store/store';
import { setInProgress, setUser } from '@/store/features/authSlice';
import { setRefresh, setToken } from '@/utils/auth';
import { googleScripts, resetAdsTag, stubScriptElement, TAG_SRC } from '@/test/adsTagStub';
import App from './App';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn(), delete: vi.fn() },
  revokeRefreshToken: vi.fn(),
}));
vi.mock('@/api/user/useUser', () => ({ useUser: () => ({ getUser: vi.fn() }) }));

const get = api.get as unknown as Mock;

const ME = {
  user: {
    id: 'user-42',
    email: 'owner@example.test',
    first_name: 'Olive',
    has_tier2: false,
    memberships: [{ org_id: 'org-77', org_name: 'Business org-77', role: 'owner' }],
  },
};

const PathProbe = () => <output data-testid="path">{useLocation().pathname}</output>;
const renderApp = (path: string) => {
  const store = makeStore();
  store.dispatch(setInProgress(false));
  const utils = render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <App />
        <PathProbe />
      </MemoryRouter>
    </Provider>,
  );
  return { store, ...utils };
};

beforeAll(() => {
  // jsdom has no scrollIntoView (some app pages call it).
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};
});
beforeEach(() => {
  resetAdsTag();
  stubScriptElement();
  get.mockResolvedValue({ status: 404, data: {} });
});
afterEach(() => {
  resetAdsTag();
});

describe('F1 HomeRedirect through the real App', () => {
  it('a token stored, the user not yet loaded: the landing page, no script', async () => {
    setToken('header.payload.signature');
    setRefresh('refresh.payload.signature');
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(screen.getByTestId('path').textContent).toBe('/');
    expect(googleScripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
  });

  it('a token stored, then the user loads → the redirect; still no script', async () => {
    setToken('header.payload.signature');
    setRefresh('refresh.payload.signature');
    const { store } = renderApp('/');
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    await act(async () => {
      store.dispatch(setUser(ME));
    });
    expect(screen.getByTestId('path').textContent).not.toBe('/');
    expect(googleScripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
    expect(window.gtag).toBeUndefined();
  });

  it('?gclid=TEST with a token stored → no script', async () => {
    setToken('header.payload.signature');
    renderApp('/?gclid=TEST');
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(googleScripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
  });

  it('no token: the same visit loads the tag, once', async () => {
    renderApp('/');
    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(googleScripts()).toHaveLength(1);
    expect(googleScripts()[0].getAttribute('src')).toBe(TAG_SRC);
  });
});

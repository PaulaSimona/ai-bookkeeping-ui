// S98 G48 T3 (the mount): App.tsx mounts the route rule inside the router,
// so the real route table loads the tag on a public page and not on sign-in.
// The pages are stubbed: what a page shows is that page's own test.
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { makeStore } from '@/store/store';
import { setInProgress } from '@/store/features/authSlice';
import { googleScripts, resetAdsTag, stubScriptElement, TAG_SRC } from '@/test/adsTagStub';
import App from './App';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() },
  revokeRefreshToken: vi.fn(),
}));
vi.mock('@/api/user/useUser', () => ({ useUser: () => ({ getUser: vi.fn() }) }));
vi.mock('@/pages/LandingPage', () => ({ LandingPage: () => <p>landing page</p> }));
vi.mock('@/views/pricing', () => ({ Pricing: () => <p>pricing page</p> }));
vi.mock('@/views/faq', () => ({ FAQ: () => <p>faq page</p> }));
vi.mock('@/views/auth/Login', () => ({ Login: () => <p>login page</p> }));
vi.mock('@/views/auth/CheckEmail', () => ({ CheckEmail: () => <p>check email page</p> }));

const get = api.get as unknown as Mock;

const renderApp = (path: string) => {
  const store = makeStore();
  store.dispatch(setInProgress(false));
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </Provider>,
  );
};

beforeEach(() => {
  resetAdsTag();
  stubScriptElement();
  get.mockResolvedValue({ status: 404, data: {} });
});
afterEach(() => {
  resetAdsTag();
});

describe('App mounts the route rule', () => {
  it.each([
    ['/', 'landing page'],
    ['/pricing', 'pricing page'],
    ['/faq', 'faq page'],
  ])('%s → the tag, once', async (path, text) => {
    renderApp(path);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(googleScripts()).toHaveLength(1);
    expect(googleScripts()[0].getAttribute('src')).toBe(TAG_SRC);
  });

  it.each([
    ['/login', 'login page'],
    ['/check-email', 'check email page'],
  ])('%s → no tag', async (path, text) => {
    renderApp(path);
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(googleScripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
  });
});

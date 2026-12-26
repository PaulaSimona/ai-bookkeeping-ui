// S98 G56-FU (AM-435, Tier 1 exception; G56 review F-2 and F-7): on the
// "email confirmed" page, with another account signed in in this browser, the
// "Sign in" button is off while that account is still loading, and after the
// first click. With the REAL useUser (a mocked one cannot load a user late):
// the /me answer is held open, so the page renders while the load runs.
// Through the real route table (App.tsx). Invented fixtures; every call is
// canned. DENY first.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import axios from 'axios';
import { Provider } from 'react-redux';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api, { revokeRefreshToken } from '@/utils/api';
import { API_DOMAIN } from '@/utils';
import { makeStore } from '@/store/store';
import { ok, STATE, STATUS_URL } from '@/test/subscriptionFixtures';
import App from './App';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), put: vi.fn() },
  revokeRefreshToken: vi.fn(),
}));
vi.mock('@/api/auth/useLogin', () => ({
  useLogin: () => ({ login: vi.fn(), success: false, error: '', errorCode: '', inProgress: false }),
}));
vi.mock('@/views/dashboard', () => ({ Dashboard: () => <p>receipt automation dashboard</p> }));
vi.mock('@/views/documents', () => ({ Documents: () => <p>receipt automation documents</p> }));
vi.mock('@/views/settings', () => ({ Settings: () => <p>settings page</p> }));

const apiGet = api.get as unknown as Mock;
const revoke = revokeRefreshToken as unknown as Mock;
const ME_URL = `${API_DOMAIN}/api/user/me`;
const OTHER_SESSION =
  'You are signed in to another account in this browser. Signing in to your new account signs that one out.';
const OTHER_ME = {
  email: 'canary.owner@example.test',
  first_name: 'Cal',
  has_tier2: false,
  memberships: [{ org_id: 'org-9', org_name: 'Business org-9', role: 'owner' }],
};

const LocationProbe = () => {
  const l = useLocation();
  return <output data-testid="location">{l.pathname + l.search}</output>;
};
const location = () => screen.getByTestId('location').textContent;

let answerMe: (v: unknown) => void;

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('ai-bk-token', 'other-access');
  localStorage.setItem('ai-bk-refresh', 'other-refresh');
  apiGet.mockReset();
  apiGet.mockImplementation((url: string) => {
    if (url === ME_URL) return new Promise((resolve) => { answerMe = resolve; });
    if (url === STATUS_URL) return Promise.resolve(ok(STATE.none));
    return Promise.reject(new Error('not canned'));
  });
  revoke.mockReset();
  revoke.mockResolvedValue(undefined);
  vi.spyOn(axios, 'get').mockImplementation((url: string) =>
    url.startsWith(`${API_DOMAIN}/api/auth/verify-email/`)
      ? Promise.resolve({ status: 200, data: { message: 'Email verified successfully.', verified: true } })
      : Promise.resolve({ status: 404, data: {} }),
  );
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('G56-FU "Sign in" waits for the session (real useUser)', () => {
  it('off while the other account loads; one click signs out once; a double click does not repeat it', async () => {
    const store = makeStore(); // inProgress true, as on a real page load
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={['/verify-email?token=tok-fu1&plan=bookkeeping']}>
          <App />
          <LocationProbe />
        </MemoryRouter>
      </Provider>,
    );
    await screen.findByText('Email verified!');
    expect(screen.getByText(OTHER_SESSION)).toBeInTheDocument();
    await waitFor(() => expect(apiGet).toHaveBeenCalledWith(ME_URL));
    expect(store.getState().auth.inProgress).toBe(true);

    // While the load runs: the button is off and a click does nothing.
    const button = screen.getByRole('button', { name: 'Sign in →' });
    expect(button).toBeDisabled();
    await act(async () => {
      fireEvent.click(button);
    });
    expect(revoke).not.toHaveBeenCalled();
    expect(localStorage.getItem('ai-bk-token')).toBe('other-access');

    // The other account has loaded: the button is on.
    await act(async () => {
      answerMe({ status: 200, data: OTHER_ME });
    });
    await waitFor(() => expect(store.getState().auth.inProgress).toBe(false));
    expect(store.getState().auth.user).toMatchObject({ email: OTHER_ME.email });
    const ready = screen.getByRole('button', { name: 'Sign in →' });
    expect(ready).toBeEnabled();

    // A double click: one sign-out, one navigation.
    let finishRevoke: () => void = () => {};
    revoke.mockImplementation(() => new Promise<void>((resolve) => { finishRevoke = resolve; }));
    await act(async () => {
      fireEvent.click(ready);
      fireEvent.click(ready);
    });
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(ready).toBeDisabled();
    await act(async () => {
      finishRevoke();
    });
    await waitFor(() => expect(location()).toBe('/login?next=%2Faccounting%2Fsubscription'));
    expect(revoke).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem('ai-bk-token')).toBeNull();
    expect(store.getState().auth.user).toBeNull();
    expect(screen.getByText('Welcome back')).toBeInTheDocument();
  });
});

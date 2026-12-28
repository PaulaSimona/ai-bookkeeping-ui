// CON-14a, the review's fixes (con14a_review.md F-1, F-2, F-6; AM-484 3).
// F-1: a line break in the business's or the person's name becomes a space in
// what is sent (no forged lines in the mail to us).
// F-2: this one request ends after 30 seconds as "Could not send …".
// F-6: once "Use the Document Organizer instead" is pressed nothing of the
// card can be pressed, and that link is off while a request is out.
// Invented fixtures only.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { makeStore } from '@/store/store';
import { setInProgress, setUser } from '@/store/features/authSlice';
import { OrgProvider } from '@/context/OrgContext';
import { SubscriptionStatusProvider } from '@/context/SubscriptionStatusProvider';
import { ok, serveGet, STATE, STATUS_URL } from '@/test/subscriptionFixtures';
import * as signupChoice from '@/utils/signupChoice';
import { AdvancedPlans } from './AdvancedPlans';
import { REQUEST_TIMEOUT_MS, SUPPORT_URL, requestBody } from './ConstructionCard';

vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;
const LINK = 'Use the Document Organizer instead';
const FAILED = 'Could not send your request. Please try again, or use Contact support below.';
const NEW_OWNER = { ...STATE.none, can_manage: true, can_start_checkout: true, had_trial: false };

const supportCalls = () => post.mock.calls.filter(([u]) => u === SUPPORT_URL);
const dismissCalls = () => post.mock.calls.filter(([u]) => u === signupChoice.DISMISS_URL);
const card = () => screen.getByTestId('plan-construction');
const requestButton = () => within(card()).queryByRole('button', { name: 'Request setup' });

// The account: a server choice (the dismissal link shows), an org name and a
// first name chosen by the test.
const openPage = async ({
  orgName = 'Business org-1',
  firstName = 'Olive',
  lastName = '',
  status = NEW_OWNER as unknown,
} = {}) => {
  const store = makeStore();
  store.dispatch(
    setUser({
      user: {
        email: 'owner@example.test',
        first_name: firstName,
        last_name: lastName,
        has_tier2: false,
        memberships: [{ org_id: 'org-1', org_name: orgName, role: 'owner' }],
        signup_choice: { plan: 'bookkeeping', size: null },
      },
    }),
  );
  store.dispatch(setInProgress(false));
  serveGet(get, { [STATUS_URL]: ok(status) });
  render(
    <Provider store={store}>
      <MemoryRouter initialEntries={['/accounting/subscription']}>
        <OrgProvider>
          <SubscriptionStatusProvider>
            <AdvancedPlans constructionForSale />
          </SubscriptionStatusProvider>
        </OrgProvider>
      </MemoryRouter>
    </Provider>,
  );
  await screen.findByRole('button', { name: 'Request setup' });
};

let supportAnswer: () => Promise<unknown> = () => Promise.resolve({ status: 201, data: { ticket_number: 'AIB-20270103-1111' } });
let dismissAnswer: () => Promise<unknown> = () => new Promise(() => {});

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  supportAnswer = () => Promise.resolve({ status: 201, data: { ticket_number: 'AIB-20270103-1111' } });
  dismissAnswer = () => new Promise(() => {});
  post.mockImplementation((url: string, _data: unknown, config?: { timeout?: number }) => {
    if (url === signupChoice.DISMISS_URL) return dismissAnswer();
    if (url === SUPPORT_URL) {
      // The real client: on its own timeout axios rejects without a response,
      // and the response interceptor turns that into a RESOLVED undefined.
      const answer = supportAnswer();
      if (!config?.timeout) return answer;
      return Promise.race([answer, new Promise((resolve) => setTimeout(() => resolve(undefined), config.timeout))]);
    }
    return Promise.resolve({ status: 404, data: {} });
  });
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('F-1: one line per name in what is sent', () => {
  it('a line break in the business\'s name becomes a space: no forged line in the message', async () => {
    await openPage({ orgName: 'Martin Paving\nPhone: 999 FAKE' });
    const user = userEvent.setup();
    await user.click(requestButton()!);
    await user.type(screen.getByLabelText('Phone (optional)'), '604 555 0100');
    await act(async () => {
      fireEvent.click(within(card()).getByRole('button', { name: 'Send request' }));
    });
    const message = supportCalls()[0][1].message as string;
    expect(message).toBe('Business: Martin Paving Phone: 999 FAKE\nPhone: 604 555 0100\n\nNo message.');
    expect(message.split('\n').filter((l) => l.startsWith('Phone:'))).toEqual(['Phone: 604 555 0100']);
  });

  it('a line break in the person\'s name becomes a space in the name sent', async () => {
    await openPage({ firstName: 'Olive\r\nFrom: someone else', lastName: 'Martin' });
    const user = userEvent.setup();
    await user.click(requestButton()!);
    await act(async () => {
      fireEvent.click(within(card()).getByRole('button', { name: 'Send request' }));
    });
    expect(supportCalls()[0][1].name).toBe('Olive From: someone else Martin');
  });

  it('every kind of line break, and the spaces around it, give one space', () => {
    const acc = { user: { email: 'a@example.test', first_name: 'A B', last_name: 'C\rD' } };
    for (const name of ['X\nY', 'X\r\nY', 'X \n\n Y', 'X\rY', 'X Y', 'X Y', 'X\u0085Y', 'X\vY', 'X\fY']) {
      expect(requestBody(acc, name, '', '').message.split('\n')[0]).toBe('Business: X Y');
    }
    expect(requestBody(acc, null, '', '').name).toBe('A B C D');
    expect(requestBody(acc, '\n\n', '', '').message.split('\n')[0]).toBe('Business: not given');
  });
});

describe('F-2: the request ends after 30 seconds', () => {
  it('the POST carries a 30-second timeout', async () => {
    await openPage();
    const user = userEvent.setup();
    await user.click(requestButton()!);
    await act(async () => {
      fireEvent.click(within(card()).getByRole('button', { name: 'Send request' }));
    });
    expect(REQUEST_TIMEOUT_MS).toBe(30000);
    expect(supportCalls()[0][2]).toEqual({ timeout: 30000 });
  });

  it('a server that never answers: "Sending…" until 30 s, then "Could not send", the text kept, Cancel works', async () => {
    supportAnswer = () => new Promise(() => {});
    await openPage();
    const user = userEvent.setup();
    await user.click(requestButton()!);
    await user.type(screen.getByLabelText('Message (optional)'), 'Two crews.');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await act(async () => {
      fireEvent.click(within(card()).getByRole('button', { name: 'Send request' }));
    });
    await act(async () => {
      vi.advanceTimersByTime(29_900);
    });
    expect(within(card()).getByRole('button', { name: 'Sending…' })).toBeInTheDocument();
    expect(within(card()).queryByRole('alert')).not.toBeInTheDocument();
    await act(async () => {
      vi.advanceTimersByTime(200);
    });
    await waitFor(() => expect(within(card()).getByRole('alert').textContent).toBe(FAILED));
    expect(screen.getByLabelText('Message (optional)')).toHaveValue('Two crews.');
    expect(screen.getByLabelText('Message (optional)')).not.toHaveAttribute('readonly');
    fireEvent.click(within(card()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('construction-form')).not.toBeInTheDocument();
    expect(supportCalls()).toHaveLength(1);
  });
});

describe('F-6: no two leavings at once', () => {
  it('once the link is pressed: no "Request setup", no form, nothing of the card to press', async () => {
    await openPage();
    const user = userEvent.setup();
    await user.click(requestButton()!);
    expect(screen.getByTestId('construction-form')).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: LINK }));
    });
    expect(dismissCalls()).toHaveLength(1);
    expect(screen.queryByTestId('construction-form')).not.toBeInTheDocument();
    expect(requestButton()).not.toBeInTheDocument();
    expect(within(card()).queryAllByRole('button')).toHaveLength(0);
  });

  it('the link, then Send in the same tick: no request', async () => {
    await openPage();
    const user = userEvent.setup();
    await user.click(requestButton()!);
    const send = within(card()).getByRole('button', { name: 'Send request' });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: LINK }));
      fireEvent.click(send);
    });
    expect(dismissCalls()).toHaveLength(1);
    expect(supportCalls()).toHaveLength(0);
  });

  it('while a request is out the link is off, and a press sends no dismissal', async () => {
    supportAnswer = () => new Promise(() => {});
    await openPage();
    const user = userEvent.setup();
    await user.click(requestButton()!);
    await act(async () => {
      fireEvent.click(within(card()).getByRole('button', { name: 'Send request' }));
    });
    expect(screen.getByRole('button', { name: LINK })).toBeDisabled();
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: LINK }));
    });
    expect(dismissCalls()).toHaveLength(0);
  });

  it('Send, then the link in the same tick: no dismissal', async () => {
    supportAnswer = () => new Promise(() => {});
    await openPage();
    const user = userEvent.setup();
    await user.click(requestButton()!);
    const send = within(card()).getByRole('button', { name: 'Send request' });
    await act(async () => {
      fireEvent.click(send);
      fireEvent.click(screen.getByRole('button', { name: LINK }));
    });
    expect(supportCalls()).toHaveLength(1);
    expect(dismissCalls()).toHaveLength(0);
  });

  it('the request answered (sent or refused): the link is on again', async () => {
    let release: (v: unknown) => void = () => {};
    supportAnswer = () =>
      new Promise((r) => {
        release = r;
      });
    await openPage();
    const user = userEvent.setup();
    await user.click(requestButton()!);
    await act(async () => {
      fireEvent.click(within(card()).getByRole('button', { name: 'Send request' }));
    });
    expect(screen.getByRole('button', { name: LINK })).toBeDisabled();
    await act(async () => {
      release({ status: 500, data: {} });
    });
    expect(screen.getByRole('button', { name: LINK })).toBeEnabled();
  });
});

// SubscriptionStatusProvider (S98 G15 B6b, trace 5.2; items 12, R1): reads
// only when asked; one request per page load for the banner, the plans page
// and the upload zone together; one more for a second business, whose screen
// never shows the first business's answer; once more when a trial's end has
// passed.
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { OrgProvider, useOrgContext } from '@/context/OrgContext';
import { SUB_TEXT, useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { SubscriptionBanner } from '@/components/accounting/SubscriptionBanner';
import { AdvancedPlans } from '@/pages/accounting/AdvancedPlans';
import { Tier2UploadZone } from '@/views/accounting/documents/Tier2UploadZone';
import {
  makeSessionStore,
  ok,
  renderWithStatus,
  serveGet,
  STATE,
  STATUS_URL,
  statusCalls,
} from '@/test/subscriptionFixtures';
import { SubscriptionStatusProvider } from './SubscriptionStatusProvider';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;

const Phase = () => {
  const { phase, data } = useSubscriptionStatus();
  return <output data-testid="phase">{`${phase}:${data?.status ?? '-'}`}</output>;
};

beforeEach(() => {
  get.mockReset();
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('reads only when asked', () => {
  it('no screen asks: no request', async () => {
    serveGet(get, { [STATUS_URL]: ok(STATE.active) });
    renderWithStatus(<p>a Receipt Automation page</p>);
    await act(async () => {});
    expect(get).not.toHaveBeenCalled();
  });

  it('a screen asks: loading, then ready', async () => {
    let resolve: (v: unknown) => void = () => {};
    get.mockImplementation(() => new Promise((r) => { resolve = r; }));
    renderWithStatus(<Phase />);
    expect(screen.getByTestId('phase')).toHaveTextContent('loading:-');
    await act(async () => resolve(ok(STATE.paused)));
    expect(screen.getByTestId('phase')).toHaveTextContent('ready:paused');
  });

  it('without a provider the hook says unknown and calls nothing', async () => {
    render(<Phase />);
    await act(async () => {});
    expect(screen.getByTestId('phase')).toHaveTextContent('unknown:-');
    expect(get).not.toHaveBeenCalled();
  });

  it('an unknown status word is unknown, not a state', async () => {
    serveGet(get, { [STATUS_URL]: ok({ ...STATE.active, status: 'something_new' }) });
    renderWithStatus(<Phase />);
    await waitFor(() => expect(screen.getByTestId('phase')).toHaveTextContent('unknown:-'));
  });
});

describe('item 12: one request per page load, per business', () => {
  it('the banner, the plans page and the upload zone together: one request', async () => {
    serveGet(get, { [STATUS_URL]: ok(STATE.paused) });
    renderWithStatus(
      <SubscriptionBanner>
        <AdvancedPlans />
        <Tier2UploadZone />
      </SubscriptionBanner>,
      { path: '/accounting/documents' },
    );
    await waitFor(() => expect(screen.getByTestId('subscription-banner')).toBeInTheDocument());
    await act(async () => {});
    expect(statusCalls(get)).toBe(1);
    expect(screen.getByTestId('upload-stopped-card')).toBeInTheDocument();
  });

  it('a second business: one more request; the first business\'s answer is never shown for it', async () => {
    const user = userEvent.setup();
    const Switch = () => {
      const { setActiveOrgId, activeOrgId } = useOrgContext();
      return (
        <>
          <output data-testid="org">{activeOrgId}</output>
          <button type="button" onClick={() => setActiveOrgId('org-2')}>switch</button>
        </>
      );
    };
    let second: (v: unknown) => void = () => {};
    get.mockImplementationOnce(() => Promise.resolve(ok(STATE.paused)));
    get.mockImplementationOnce(() => new Promise((r) => { second = r; }));
    localStorage.setItem('t2.activeOrg.owner@example.test', 'org-1');
    const store = makeSessionStore({ orgs: ['org-1', 'org-2'] });
    render(
      <Provider store={store}>
        <MemoryRouter>
          <OrgProvider>
            <SubscriptionStatusProvider>
              <Switch />
              <Phase />
            </SubscriptionStatusProvider>
          </OrgProvider>
        </MemoryRouter>
      </Provider>,
    );
    // Whatever business is active first, its answer lands.
    await waitFor(() => expect(screen.getByTestId('phase')).toHaveTextContent('ready:paused'));
    expect(screen.getByTestId('org')).toHaveTextContent('org-1');
    await user.click(screen.getByRole('button', { name: 'switch' }));
    // The first business's "paused" is not shown while the second loads.
    expect(screen.getByTestId('phase')).toHaveTextContent('loading:-');
    expect(statusCalls(get)).toBe(2);
    await act(async () => second(ok(STATE.active)));
    expect(screen.getByTestId('phase')).toHaveTextContent('ready:active');
  });

  it('an answer that lands after the business changed is dropped', async () => {
    const user = userEvent.setup();
    const Switch = () => {
      const { setActiveOrgId } = useOrgContext();
      return <button type="button" onClick={() => setActiveOrgId('org-2')}>switch</button>;
    };
    let first: (v: unknown) => void = () => {};
    get.mockImplementationOnce(() => new Promise((r) => { first = r; }));
    get.mockImplementationOnce(() => new Promise(() => {}));
    localStorage.setItem('t2.activeOrg.owner@example.test', 'org-1');
    const store = makeSessionStore({ orgs: ['org-1', 'org-2'] });
    render(
      <Provider store={store}>
        <MemoryRouter>
          <OrgProvider>
            <SubscriptionStatusProvider>
              <Switch />
              <Phase />
            </SubscriptionStatusProvider>
          </OrgProvider>
        </MemoryRouter>
      </Provider>,
    );
    await waitFor(() => expect(statusCalls(get)).toBe(1));
    await user.click(screen.getByRole('button', { name: 'switch' }));
    await act(async () => first(ok(STATE.paused)));
    expect(screen.getByTestId('phase')).toHaveTextContent('loading:-');
    expect(document.body.textContent).not.toContain(SUB_TEXT.od1);
  });
});

describe('the trial\'s end on the browser\'s clock (R1)', () => {
  it('reads once more when trial.ends_at passes, and only once', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(new Date('2026-12-31T19:59:00Z'));
    serveGet(get, { [STATUS_URL]: ok(STATE.trialing) }); // ends 2026-12-31T20:00:00Z
    renderWithStatus(<Phase />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(statusCalls(get)).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(59_000);
    });
    expect(statusCalls(get)).toBe(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(statusCalls(get)).toBe(2);
    // Still trialing (the webhook is late): no loop.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600_000);
    });
    expect(statusCalls(get)).toBe(2);
  });

  it('a trial whose end has already passed: one more read, not a loop', async () => {
    serveGet(get, { [STATUS_URL]: ok({ ...STATE.trialing, trial: { ...(STATE.trialing.trial as object), ends_at: '2020-01-01T00:00:00Z' } }) });
    renderWithStatus(<Phase />);
    await waitFor(() => expect(statusCalls(get)).toBe(2));
    await act(async () => {});
    expect(statusCalls(get)).toBe(2);
  });
});

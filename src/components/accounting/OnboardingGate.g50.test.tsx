// S98 G50 (AM-352): the onboarding banner says what is left — the tax profile
// (N1) or where the books start (N2) — then offers a person's help (N3), with
// the same show/hide rule as before. Texts are written out here, not imported,
// so a changed source text fails.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { makeSessionStore } from '@/test/subscriptionFixtures';
import { OnboardingGate } from './OnboardingGate';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;

const N1 =
  'One step left before we can record your documents: your tax profile (about 2 minutes). We keep everything you upload and record it as soon as this is done.';
const N2 = 'Last step: tell us where your books start.';
const N3 = 'Not sure what to choose? Email Paula, our human bookkeeper, at support@ai-bookkeeping.ai.';
const OLD = "the accounting agent can't post documents until setup is complete";
const ME_URL = '/api/accounting/me/';

const me = (hasTaxProfile: boolean | undefined, choice: string | null) => ({
  status: 200,
  data: {
    org_id: 'org-1',
    org_name: 'Acme Ltd',
    role: 'owner',
    base_currency: 'CAD',
    ...(hasTaxProfile === undefined ? {} : { has_tax_profile: hasTaxProfile }),
    opening_balance_choice: choice,
    books_start_date: null,
  },
});

const renderGate = async (answer: unknown, path = '/accounting/dashboard') => {
  get.mockImplementation((url: string) =>
    url === ME_URL ? (answer instanceof Promise ? answer : Promise.resolve(answer)) : Promise.resolve({ status: 404, data: {} }),
  );
  render(
    <Provider store={makeSessionStore({ hasTier2: true })}>
      <MemoryRouter initialEntries={[path]}>
        <OnboardingGate>
          <p>the page</p>
        </OnboardingGate>
      </MemoryRouter>
    </Provider>,
  );
  await waitFor(() => expect(get.mock.calls.filter(([u]) => u === ME_URL).length).toBeGreaterThan(0));
  await act(async () => {});
};

const banner = () => screen.queryByTestId('onboarding-banner');
const bannerText = () => banner()!.querySelector('span')!.textContent;

beforeEach(() => {
  get.mockReset();
  sessionStorage.clear();
  // The once-per-session redirect has already happened: the banner is what is left.
  sessionStorage.setItem('onboarding_redirect_done', '1');
});

describe('DENY: no banner (H3, the rule as before)', () => {
  it('tax profile and opening balance set: no banner', async () => {
    await renderGate(me(true, 'starting_fresh'));
    expect(screen.getByText('the page')).toBeInTheDocument();
    expect(banner()).toBeNull();
    expect(screen.queryByText(/Email Paula/)).toBeNull();
  });

  it('opening balances recorded: no banner', async () => {
    await renderGate(me(true, 'opening_balances'));
    expect(banner()).toBeNull();
  });

  it('while loading: no banner, the page shows', async () => {
    await renderGate(new Promise(() => {}));
    expect(screen.getByText('the page')).toBeInTheDocument();
    expect(banner()).toBeNull();
  });

  it('unknown (org load failed, hasTaxProfile undefined): no banner', async () => {
    await renderGate({ status: 500, data: { detail: 'boom' } });
    expect(screen.getByText('the page')).toBeInTheDocument();
    expect(banner()).toBeNull();
  });

  it('unknown (has_tax_profile missing from the answer): no banner', async () => {
    await renderGate(me(undefined, null));
    expect(banner()).toBeNull();
  });

  it('on /onboarding: no banner, in either incomplete state', async () => {
    await renderGate(me(false, null), '/onboarding');
    expect(banner()).toBeNull();
  });

  it('on /onboarding with the opening balance unset: no banner', async () => {
    await renderGate(me(true, null), '/onboarding');
    expect(banner()).toBeNull();
  });

  it('a Receipt Automation user (has_tier2 false): no request, no banner', async () => {
    get.mockResolvedValue(me(false, null));
    render(
      <Provider store={makeSessionStore({ hasTier2: false })}>
        <MemoryRouter initialEntries={['/accounting/dashboard']}>
          <OnboardingGate>
            <p>the page</p>
          </OnboardingGate>
        </MemoryRouter>
      </Provider>,
    );
    await act(async () => {});
    expect(get).not.toHaveBeenCalled();
    expect(banner()).toBeNull();
  });
});

const expectHelpAndFinish = (b: HTMLElement) => {
  const mail = within(b).getByRole('link', { name: 'support@ai-bookkeeping.ai' });
  expect(mail.getAttribute('href')).toBe('mailto:support@ai-bookkeeping.ai');
  expect(mail.textContent).toBe('support@ai-bookkeeping.ai');
  const finish = within(b).getByRole('link', { name: 'Finish setup' });
  expect(finish.getAttribute('href')).toBe('/onboarding');
  expect(within(b).getAllByRole('link')).toHaveLength(2);
  expect(b.textContent).not.toContain(OLD);
  expect(b.textContent).not.toContain('Finish setting up your books');
};

describe('H1: no tax profile → N1 then N3', () => {
  it('shows N1 + N3 exactly, the mailto link and "Finish setup"; the old sentence is gone', async () => {
    await renderGate(me(false, null));
    const b = await screen.findByTestId('onboarding-banner');
    expect(bannerText()).toBe(`${N1} ${N3}`);
    expect(b.textContent).toBe(`${N1} ${N3}Finish setup`);
    expect(b.textContent).not.toContain(N2);
    expectHelpAndFinish(b);
    expect(screen.getByText('the page')).toBeInTheDocument();
  });

  it('N1 wins even when an opening balance is somehow recorded', async () => {
    await renderGate(me(false, 'starting_fresh'));
    const b = await screen.findByTestId('onboarding-banner');
    expect(bannerText()).toBe(`${N1} ${N3}`);
    expectHelpAndFinish(b);
  });
});

describe('H2: tax profile, opening balance unset → N2 then N3', () => {
  it('shows N2 + N3 exactly; N1 and the old sentence are absent', async () => {
    await renderGate(me(true, null));
    const b = await screen.findByTestId('onboarding-banner');
    expect(bannerText()).toBe(`${N2} ${N3}`);
    expect(b.textContent).toBe(`${N2} ${N3}Finish setup`);
    expect(b.textContent).not.toContain('One step left');
    expect(b.textContent).not.toContain('tax profile');
    expectHelpAndFinish(b);
  });
});

// S98 FX-UI R3 (AM-130 #1, review finding L-1): at every mount site of the tax
// form (the Tax Profile page, the Settings tab, Onboarding step 1), a failed
// read (any status but 200 or 404, or no response) shows the error and
// "Try again", never the form; "Try again" re-reads. A 404 still renders the
// create form (D1); a 200 renders the form, as before. Reads are mocked in
// the RESOLVED shape the real client delivers, and once rejected. Invented
// fixtures only.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { TaxProfile } from './TaxProfile';
import { Onboarding } from './Onboarding';
import { TaxProfileTab } from '@/views/settings/TaxProfileTab';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), put: vi.fn() } }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => ({ activeOrgId: '11111111-1111-4111-8111-111111111111' }),
}));

const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;

const TAX = '/api/accounting/tax-profile/';
const NO_RESPONSE = "Couldn't load the tax profile. Check your connection and try again.";
const FALLBACK = 'Failed to load tax profile';
const NO_PROFILE = 'No tax profile configured for this organization.';

const PROFILE = {
  country: 'CA',
  gst_hst_registered: true,
  gst_hst_number: '123456789RT0001',
  filing_frequency: 'quarterly',
  province: 'BC',
  fiscal_year_end: null,
  home_currency: 'CAD',
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-01T00:00:00Z',
  country_locked: false,
};

const ME = {
  status: 200,
  data: {
    org_id: '11111111-1111-4111-8111-111111111111',
    org_name: 'Invented Co',
    role: 'owner',
    base_currency: 'CAD',
    // Onboarding opens on step 1 (the tax form) for a business without one.
    has_tax_profile: false,
    opening_balance_choice: null,
    books_start_date: null,
  },
};

// The tax-profile read answers each call from `answers` in turn (the last one
// repeats); every other read gets a harmless answer.
const serve = (...answers: Array<() => Promise<unknown>>) => {
  let n = 0;
  get.mockImplementation((url: string) => {
    if (url === '/api/accounting/me/') return Promise.resolve(ME);
    if (url === TAX) {
      const answer = answers[Math.min(n, answers.length - 1)];
      n += 1;
      return answer();
    }
    if (url === '/api/accounting/accounts/') {
      return Promise.resolve({ status: 200, data: { count: 0, next: null, previous: null, results: [] } });
    }
    return Promise.resolve({ status: 404, data: {} });
  });
};

const taxReads = () => get.mock.calls.filter(([url]) => url === TAX).length;

const SITES: Array<[string, () => void]> = [
  ['the Tax Profile page', () => render(<TaxProfile />)],
  ['the Settings tab', () => render(<TaxProfileTab onSaved={vi.fn()} />)],
  ['Onboarding step 1', () => render(<MemoryRouter><Onboarding /></MemoryRouter>)],
];

const FAILED_READS: Array<[string, () => Promise<unknown>, string]> = [
  ['a resolved 502', () => Promise.resolve({ status: 502, data: '<html>Bad gateway</html>' }), FALLBACK],
  ['a resolved 500', () => Promise.resolve({ status: 500, data: { detail: 'Invented: server error.' } }), 'Invented: server error.'],
  ['no response (resolved undefined)', () => Promise.resolve(undefined), NO_RESPONSE],
  ['a rejected network error', () => Promise.reject(new Error('Network Error')), FALLBACK],
];

const formShown = () => screen.queryByRole('combobox', { name: 'Country' });
const saveShown = () => screen.queryByRole('button', { name: 'Save tax profile' });

beforeEach(() => {
  get.mockReset();
});

describe.each(SITES)('%s: a failed read shows the error and Try again, never the form', (_site, renderSite) => {
  it.each(FAILED_READS)('%s: no form, the error, Try again', async (_l, answer, words) => {
    serve(answer);
    renderSite();
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(formShown()).not.toBeInTheDocument();
    expect(saveShown()).not.toBeInTheDocument();
  });

  it('Try again re-reads; a 200 then shows the form', async () => {
    serve(() => Promise.resolve({ status: 502, data: '' }), () => Promise.resolve({ status: 200, data: PROFILE }));
    renderSite();
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(formShown()).toBeInTheDocument());
    expect(taxReads()).toBe(2);
    expect(formShown()).toHaveValue('CA');
    expect(screen.getByRole('combobox', { name: 'Province' })).toHaveValue('BC');
    expect(screen.queryByText(FALLBACK)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('Try again after no response re-reads; a second failure shows the error again', async () => {
    serve(() => Promise.resolve(undefined));
    renderSite();
    await userEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(taxReads()).toBe(2));
    expect(await screen.findByText(NO_RESPONSE)).toBeInTheDocument();
    expect(formShown()).not.toBeInTheDocument();
  });

  it('a 404 still renders the create form (D1)', async () => {
    serve(() => Promise.resolve({ status: 404, data: { detail: NO_PROFILE, country_locked: false } }));
    renderSite();
    await waitFor(() => expect(formShown()).toBeInTheDocument());
    expect(saveShown()).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Province' })).toHaveValue('');
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
    expect(screen.queryByText(NO_PROFILE)).not.toBeInTheDocument();
  });

  it('a rejected 404 also renders the create form', async () => {
    serve(() =>
      Promise.reject(
        Object.assign(new Error('HTTP 404'), { response: { status: 404, data: { detail: NO_PROFILE } } }),
      ),
    );
    renderSite();
    await waitFor(() => expect(formShown()).toBeInTheDocument());
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it('a 200 renders the form from the profile, as before', async () => {
    serve(() => Promise.resolve({ status: 200, data: PROFILE }));
    renderSite();
    await waitFor(() => expect(formShown()).toBeInTheDocument());
    expect(screen.getByRole('combobox', { name: 'Province' })).toHaveValue('BC');
    expect(screen.getByDisplayValue('123456789RT0001')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });

  it("the interceptor's cancel marker (resolved null) stays silent", async () => {
    serve(() => Promise.resolve(null));
    renderSite();
    await waitFor(() => expect(taxReads()).toBe(1));
    await waitFor(() => expect(saveShown()).toBeInTheDocument());
    expect(screen.queryByText(NO_RESPONSE)).not.toBeInTheDocument();
    expect(screen.queryByText(FALLBACK)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });
});

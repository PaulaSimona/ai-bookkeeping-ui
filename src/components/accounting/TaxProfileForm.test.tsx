// S98 FX-UI items 1-4 (AM-110 #2, AM-116 #4, AM-120 #4, AM-125 D1-D3): the
// tax form shows refusals in full, takes a US state, starts from the
// business's registered country and currency, binds the currency to the
// country, and shows the country fixed once the business has data. Refusals
// are mocked in the RESOLVED shape the real client delivers (R1). Invented
// fixtures only.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { CA_PROVINCES, US_STATES } from '@/utils/constants';
import type { TaxProfile as TaxProfileType } from '@/hooks/useTaxProfile';
import { TaxProfile } from '@/pages/accounting/TaxProfile';
import { COUNTRY_FIXED_NOTE, TaxProfileForm } from './TaxProfileForm';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), put: vi.fn() } }));

const get = api.get as unknown as Mock<(url: string) => Promise<unknown>>;
const put = api.put as unknown as Mock<(url: string, body: unknown) => Promise<unknown>>;

const D3 =
  "This business's country can't be changed once it has documents, bank accounts or entries. Please contact support if it needs to be corrected.";
const LOCKED_OLDER =
  "This organization's country cannot be changed once accounting activity has been recorded. Please contact support if this needs to be corrected.";
const REGION_REQUIRED =
  "Choose a province or state of the new country to change this business's country.";

const CA_PROFILE: TaxProfileType = {
  country: 'CA',
  gst_hst_registered: false,
  gst_hst_number: null,
  filing_frequency: null,
  province: 'ON',
  fiscal_year_end: null,
  home_currency: 'CAD',
  created_at: '2026-11-01T00:00:00Z',
  updated_at: '2026-11-01T00:00:00Z',
};

const country = () => screen.getByRole('combobox', { name: 'Country' });
const province = () => screen.getByRole('combobox', { name: 'Province' });
const usState = () => screen.getByRole('combobox', { name: 'State' });
const saveButton = () => screen.getByRole('button', { name: 'Save tax profile' });
const lastPayload = () => put.mock.calls[put.mock.calls.length - 1][1] as Record<string, unknown>;
const optionCodes = (select: HTMLElement) =>
  within(select).getAllByRole('option').map((o) => (o as HTMLOptionElement).value).filter(Boolean);

const renderForm = (props: Partial<Parameters<typeof TaxProfileForm>[0]> = {}) => {
  const onSaved = vi.fn();
  render(<TaxProfileForm profile={CA_PROFILE} isOwner onSaved={onSaved} {...props} />);
  return { onSaved };
};

const refuse = async (status: number, data: unknown) => {
  put.mockResolvedValue({ status, data });
  await userEvent.click(saveButton());
  await waitFor(() => expect(put).toHaveBeenCalled());
};

beforeEach(() => {
  get.mockReset();
  put.mockReset();
});

describe('item 1: refusals are readable', () => {
  it('a string detail is shown whole, not its first letter', async () => {
    renderForm();
    await refuse(403, { detail: 'Only the organization owner can update the tax profile.' });
    expect(await screen.findByText('Only the organization owner can update the tax profile.')).toBeInTheDocument();
    expect(screen.queryByText('O')).not.toBeInTheDocument();
  });

  it('an array detail shows its first entry', async () => {
    renderForm();
    await refuse(400, { detail: ['First sentence of the refusal.', 'Second sentence.'] });
    expect(await screen.findByText('First sentence of the refusal.')).toBeInTheDocument();
    expect(screen.queryByText('Second sentence.')).not.toBeInTheDocument();
  });

  it('non_field_errors show their first entry', async () => {
    renderForm();
    await refuse(400, { non_field_errors: ['GST/HST registration applies to Canadian businesses only.'] });
    expect(await screen.findByText('GST/HST registration applies to Canadian businesses only.')).toBeInTheDocument();
  });

  it('a province error shows under the Province select (CA)', async () => {
    renderForm();
    await refuse(400, { province: [REGION_REQUIRED] });
    const msg = await screen.findByText(REGION_REQUIRED);
    expect(province().parentElement).toContainElement(msg);
  });

  it('a province error shows under the State select (US)', async () => {
    renderForm();
    await userEvent.selectOptions(country(), 'US');
    await refuse(400, { province: [REGION_REQUIRED] });
    const msg = await screen.findByText(REGION_REQUIRED);
    expect(usState().parentElement).toContainElement(msg);
  });

  it('a home_currency error shows under the currency', async () => {
    renderForm();
    await refuse(400, { home_currency: ["The home currency must be this business's currency, USD."] });
    const msg = await screen.findByText("The home currency must be this business's currency, USD.");
    expect(screen.getByText('Currency: CAD').parentElement).toContainElement(msg);
  });

  it('another field error shows under its own field', async () => {
    renderForm();
    await refuse(400, { fiscal_year_end: ['Enter a valid date.'] });
    expect(await screen.findByText('Enter a valid date.')).toBeInTheDocument();
  });
});

describe('item 2: the US state', () => {
  it('US shows a State select with the 51 US_STATES codes, sent as province', async () => {
    renderForm();
    await userEvent.selectOptions(country(), 'US');
    expect(screen.queryByRole('combobox', { name: 'Province' })).not.toBeInTheDocument();
    expect(optionCodes(usState())).toEqual(US_STATES.map((s) => s.code));
    expect(optionCodes(usState())).toHaveLength(51);
    await userEvent.selectOptions(usState(), 'NY');
    put.mockResolvedValue({ status: 200, data: { ...CA_PROFILE, country: 'US', province: 'NY', home_currency: 'USD' } });
    await userEvent.click(saveButton());
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(lastPayload()).toMatchObject({ country: 'US', province: 'NY', home_currency: 'USD', gst_hst_registered: false });
  });

  it('CA keeps the Province select and sends the province, as before', async () => {
    renderForm();
    expect(optionCodes(province())).toEqual(CA_PROVINCES.map((p) => p.code));
    expect(screen.queryByRole('combobox', { name: 'State' })).not.toBeInTheDocument();
    await userEvent.selectOptions(province(), 'BC');
    put.mockResolvedValue({ status: 200, data: { ...CA_PROFILE, province: 'BC' } });
    await userEvent.click(saveButton());
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(lastPayload()).toMatchObject({ country: 'CA', province: 'BC', home_currency: 'CAD' });
  });

  it('switching the country clears the region, both ways', async () => {
    renderForm();
    expect(province()).toHaveValue('ON');
    await userEvent.selectOptions(country(), 'US');
    expect(usState()).toHaveValue('');
    await userEvent.selectOptions(usState(), 'TX');
    await userEvent.selectOptions(country(), 'CA');
    expect(province()).toHaveValue('');
    put.mockResolvedValue({ status: 200, data: CA_PROFILE });
    await userEvent.click(saveButton());
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(lastPayload()).toMatchObject({ country: 'CA', province: '' });
  });
});

describe('item 3: the registered country and currency (D1, D2)', () => {
  it('no profile and base_currency USD: the form starts at US / USD', () => {
    renderForm({ profile: null, baseCurrency: 'USD' });
    expect(country()).toHaveValue('US');
    expect(screen.getByText('Currency: USD')).toBeInTheDocument();
  });

  it('no profile and base_currency CAD: the form starts at CA / CAD', () => {
    renderForm({ profile: null, baseCurrency: 'CAD' });
    expect(country()).toHaveValue('CA');
    expect(screen.getByText('Currency: CAD')).toBeInTheDocument();
  });

  it('an existing profile starts from the profile, not from base_currency', () => {
    renderForm({ profile: CA_PROFILE, baseCurrency: 'USD' });
    expect(country()).toHaveValue('CA');
    expect(screen.getByText('Currency: CAD')).toBeInTheDocument();
  });

  it('no currency control is rendered: the currency is text and follows the country', async () => {
    renderForm();
    const names = screen.getAllByRole('combobox').map((c) => c.getAttribute('aria-label'));
    expect(names).toEqual(['Country', 'Province']);
    expect(screen.queryByRole('option', { name: /USD/ })).not.toBeInTheDocument();
    expect(screen.getByText('Currency: CAD')).toBeInTheDocument();
    await userEvent.selectOptions(country(), 'US');
    expect(screen.getByText('Currency: USD')).toBeInTheDocument();
    expect(screen.queryByText('Currency: CAD')).not.toBeInTheDocument();
  });

  it.each([
    ['CA', 'CAD'],
    ['US', 'USD'],
  ])('the payload home_currency always matches the country (%s -> %s)', async (c, cur) => {
    // A legacy profile whose stored currency disagrees with its country still
    // sends the country's currency.
    renderForm({ profile: { ...CA_PROFILE, home_currency: 'USD' } });
    await userEvent.selectOptions(country(), c);
    put.mockResolvedValue({ status: 200, data: CA_PROFILE });
    await userEvent.click(saveButton());
    await waitFor(() => expect(put).toHaveBeenCalledTimes(1));
    expect(lastPayload()).toMatchObject({ country: c, home_currency: cur });
  });
});

describe('item 4: the country fixed (FX-1d, I-1, D3)', () => {
  it('the D3 sentence is the backend COUNTRY_LOCKED_BY_DATA, exactly', () => {
    expect(COUNTRY_FIXED_NOTE).toBe(D3);
  });

  it('countryLocked true: the select is disabled, the D3 sentence under it, the currency as is', () => {
    renderForm({ countryLocked: true });
    expect(country()).toBeDisabled();
    expect(country().parentElement).toContainElement(screen.getByText(D3));
    expect(screen.getByText('Currency: CAD')).toBeInTheDocument();
  });

  it('countryLocked false: the select is enabled and no sentence', () => {
    renderForm({ countryLocked: false });
    expect(country()).toBeEnabled();
    expect(screen.queryByText(D3)).not.toBeInTheDocument();
  });

  it.each([
    ['with code country_locked', { code: 'country_locked', detail: D3 }, D3],
    ['without a code (posted activity)', { detail: LOCKED_OLDER }, LOCKED_OLDER],
  ])('a 409 %s: the detail whole, the select disabled, the country back as read', async (_l, body, words) => {
    renderForm();
    await userEvent.selectOptions(country(), 'US');
    await refuse(409, body);
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(screen.getAllByText(words)).toHaveLength(1);
    expect(country()).toBeDisabled();
    expect(country()).toHaveValue('CA');
    expect(province()).toHaveValue('ON');
    expect(screen.getByText('Currency: CAD')).toBeInTheDocument();
  });

  it('after a 409 the country stays fixed through the next save, until the next read', async () => {
    const { rerender } = render(<TaxProfileForm profile={CA_PROFILE} isOwner onSaved={vi.fn()} />);
    await userEvent.selectOptions(country(), 'US');
    await refuse(409, { detail: LOCKED_OLDER });
    await waitFor(() => expect(country()).toBeDisabled());
    // Another save (any other field) clears the banner, not the fixed state.
    put.mockResolvedValue({ status: 400, data: { fiscal_year_end: ['Enter a valid date.'] } });
    await userEvent.click(saveButton());
    await screen.findByText('Enter a valid date.');
    expect(country()).toBeDisabled();
    expect(screen.getByText(LOCKED_OLDER)).toBeInTheDocument();
    // The next read (a new profile from the page's refetch) ends it.
    rerender(<TaxProfileForm profile={{ ...CA_PROFILE }} isOwner onSaved={vi.fn()} />);
    await waitFor(() => expect(country()).toBeEnabled());
  });
});

// ── R3 (AM-130 #3, review I-2): a refused country change keeps other edits ────

const registered = () => screen.getByRole('checkbox', { name: 'Registered for GST/HST' });
const gstNumber = () => screen.getByPlaceholderText('e.g. 123456789RT0001');
const frequency = () =>
  screen.getAllByRole('combobox').find((s) => within(s).queryByRole('option', { name: 'Monthly' }))!;
const yearEnd = () => document.querySelector('input[type="date"]') as HTMLInputElement;

const REGISTERED_CA: TaxProfileType = {
  ...CA_PROFILE,
  gst_hst_registered: true,
  gst_hst_number: '111111111RT0001',
  filing_frequency: 'quarterly',
  fiscal_year_end: '2000-12-31',
};

describe('after a 409 only the country, the region and the currency go back (AM-130 #3)', () => {
  it('the GST/HST number, the frequency and the year end stay as the owner left them', async () => {
    renderForm({ profile: REGISTERED_CA });
    await userEvent.clear(gstNumber());
    await userEvent.type(gstNumber(), '987654321RT0001');
    await userEvent.selectOptions(frequency(), 'monthly');
    await userEvent.selectOptions(province(), 'BC');
    fireEvent.change(yearEnd(), { target: { value: '2000-06-30' } });
    await userEvent.selectOptions(country(), 'US');
    await userEvent.selectOptions(usState(), 'NY');
    await refuse(409, { detail: LOCKED_OLDER });
    // The server's words stay on screen.
    expect(await screen.findByText(LOCKED_OLDER)).toBeInTheDocument();
    // Reverted to the read: the country, the region, the currency.
    await waitFor(() => expect(country()).toHaveValue('CA'));
    expect(province()).toHaveValue('ON');
    expect(screen.getByText('Currency: CAD')).toBeInTheDocument();
    // Kept: everything else, as the owner left it.
    expect(registered()).toBeChecked();
    expect(gstNumber()).toHaveValue('987654321RT0001');
    expect(frequency()).toHaveValue('monthly');
    expect(yearEnd()).toHaveValue('2000-06-30');
    expect(screen.getByText(LOCKED_OLDER)).toBeInTheDocument();
    // The next save sends the kept edits with the country as read.
    put.mockResolvedValue({ status: 200, data: REGISTERED_CA });
    await userEvent.click(saveButton());
    await waitFor(() => expect(put).toHaveBeenCalledTimes(2));
    expect(lastPayload()).toEqual({
      country: 'CA',
      gst_hst_registered: true,
      gst_hst_number: '987654321RT0001',
      filing_frequency: 'monthly',
      province: 'ON',
      fiscal_year_end: '2000-06-30',
      home_currency: 'CAD',
    });
  });

  it('a registration the owner added before the switch is kept, with its number', async () => {
    renderForm({ profile: CA_PROFILE });
    await userEvent.click(registered());
    await userEvent.type(gstNumber(), '222222222RT0001');
    await userEvent.selectOptions(frequency(), 'annual');
    await userEvent.selectOptions(country(), 'US');
    await refuse(409, { code: 'country_locked', detail: D3 });
    await waitFor(() => expect(country()).toHaveValue('CA'));
    expect(province()).toHaveValue('ON');
    expect(registered()).toBeChecked();
    expect(gstNumber()).toHaveValue('222222222RT0001');
    expect(frequency()).toHaveValue('annual');
    expect(screen.getByText(D3)).toBeInTheDocument();
  });

  it('an owner who unticked the registration before the switch keeps it unticked', async () => {
    renderForm({ profile: REGISTERED_CA });
    await userEvent.click(registered());
    await userEvent.selectOptions(country(), 'US');
    await refuse(409, { detail: LOCKED_OLDER });
    await waitFor(() => expect(country()).toHaveValue('CA'));
    expect(registered()).not.toBeChecked();
  });
});

// ── The pages, through the real hooks (resolved shapes, as production) ────────

const ORG_ME = (base_currency: string) => ({
  status: 200,
  data: {
    org_id: 'org-1',
    org_name: 'Invented Co',
    role: 'owner',
    base_currency,
    has_tax_profile: false,
    opening_balance_choice: null,
    books_start_date: null,
  },
});

const routeGet = (taxProfile: unknown, base = 'CAD') =>
  get.mockImplementation((url: string) => {
    if (url === '/api/accounting/me/') return Promise.resolve(ORG_ME(base));
    if (url === '/api/accounting/tax-profile/') return Promise.resolve(taxProfile);
    return Promise.resolve({ status: 404, data: {} });
  });

describe('the tax profile page reads country_locked and the 404 (R1, I-3)', () => {
  it('a 200 with country_locked true: the select disabled with the D3 sentence', async () => {
    routeGet({ status: 200, data: { ...CA_PROFILE, country_locked: true } });
    render(<TaxProfile />);
    await waitFor(() => expect(country()).toBeDisabled());
    expect(screen.getByText(D3)).toBeInTheDocument();
  });

  it('a 404 with country_locked true: the create form, select disabled, D3, from base_currency', async () => {
    routeGet(
      { status: 404, data: { detail: 'No tax profile configured for this organization.', country_locked: true } },
      'USD',
    );
    render(<TaxProfile />);
    await waitFor(() => expect(country()).toHaveValue('US'));
    expect(country()).toBeDisabled();
    expect(screen.getByText(D3)).toBeInTheDocument();
    expect(screen.getByText('Currency: USD')).toBeInTheDocument();
    expect(screen.queryByText('No tax profile configured for this organization.')).not.toBeInTheDocument();
  });

  it('a 404 with country_locked false: the select enabled', async () => {
    routeGet({ status: 404, data: { detail: 'No tax profile configured for this organization.', country_locked: false } });
    render(<TaxProfile />);
    await waitFor(() => expect(country()).toHaveValue('CA'));
    expect(country()).toBeEnabled();
    expect(screen.queryByText(D3)).not.toBeInTheDocument();
  });

  it('a business with no profile: the first save says "Tax profile created."', async () => {
    routeGet({ status: 404, data: { detail: 'No tax profile configured for this organization.', country_locked: false } });
    render(<TaxProfile />);
    await waitFor(() => expect(country()).toHaveValue('CA'));
    await userEvent.selectOptions(province(), 'ON');
    put.mockResolvedValue({ status: 201, data: CA_PROFILE });
    await userEvent.click(saveButton());
    expect(await screen.findByText('Tax profile created.')).toBeInTheDocument();
  });

  it('a 403 read shows the page error banner in the server words', async () => {
    routeGet({ status: 403, data: { detail: 'Not available on your plan.' } });
    render(<TaxProfile />);
    expect(await screen.findByText('Not available on your plan.')).toBeInTheDocument();
  });

  it('a refused save (resolved 409) shows its message', async () => {
    routeGet({ status: 200, data: { ...CA_PROFILE, country_locked: false } });
    render(<TaxProfile />);
    await waitFor(() => expect(country()).toBeEnabled());
    await userEvent.selectOptions(country(), 'US');
    await refuse(409, { code: 'country_locked', detail: D3 });
    expect(await screen.findByText(D3)).toBeInTheDocument();
    expect(country()).toBeDisabled();
  });
});

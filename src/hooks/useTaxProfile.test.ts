// S98 FX-UI (Manager ruling R1): the api client RESOLVES every non-401 HTTP
// error with its response (utils/api.tsx), so the tax-profile hooks
// status-check the resolved response. Each case is tested in BOTH shapes: the
// resolved non-2xx response (what production delivers) and a rejected one (a
// real thrown error). Invented fixtures only.
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { useSaveTaxProfile, useTaxProfile, type TaxProfilePayload } from './useTaxProfile';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), put: vi.fn() } }));

const get = api.get as unknown as Mock<(url: string) => Promise<unknown>>;
const put = api.put as unknown as Mock<(url: string, body: unknown) => Promise<unknown>>;

const PROFILE = {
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
const NO_PROFILE = 'No tax profile configured for this organization.';
const LOCKED_BY_DATA =
  "This business's country can't be changed once it has documents, bank accounts or entries. Please contact support if it needs to be corrected.";
const LOCKED_OLDER =
  "This organization's country cannot be changed once accounting activity has been recorded. Please contact support if this needs to be corrected.";

const rejected = (status: number, data: unknown) =>
  Promise.reject(Object.assign(new Error(`HTTP ${status}`), { response: { status, data } }));

const PAYLOAD: TaxProfilePayload = {
  country: 'US',
  gst_hst_registered: false,
  province: 'NY',
  home_currency: 'USD',
};

const read = async () => {
  const hook = renderHook(() => useTaxProfile());
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  return hook.result.current;
};

beforeEach(() => {
  get.mockReset();
  put.mockReset();
});

describe('useTaxProfile reads the resolved response (R1)', () => {
  it('R1: a RESOLVED 404 gives profile null, no error, and its country_locked', async () => {
    get.mockResolvedValue({ status: 404, data: { detail: NO_PROFILE, country_locked: true } });
    const r = await read();
    expect(r.profile).toBeNull();
    expect(r.error).toBeNull();
    expect(r.countryLocked).toBe(true);
  });

  it('a resolved 404 with country_locked false, or absent, reads false', async () => {
    get.mockResolvedValue({ status: 404, data: { detail: NO_PROFILE, country_locked: false } });
    expect((await read()).countryLocked).toBe(false);
    get.mockResolvedValue({ status: 404, data: { detail: NO_PROFILE } });
    expect((await read()).countryLocked).toBe(false);
  });

  it('a 200 gives the profile without country_locked mixed in, and the flag beside it', async () => {
    get.mockResolvedValue({ status: 200, data: { ...PROFILE, country_locked: true } });
    const r = await read();
    expect(r.profile).toEqual(PROFILE);
    expect(r.profile).not.toHaveProperty('country_locked');
    expect(r.countryLocked).toBe(true);
    expect(r.error).toBeNull();
  });

  it('a 200 with country_locked false reads false', async () => {
    get.mockResolvedValue({ status: 200, data: { ...PROFILE, country_locked: false } });
    expect((await read()).countryLocked).toBe(false);
  });

  it('a resolved 403 gives profile null and the error in the server words', async () => {
    get.mockResolvedValue({ status: 403, data: { detail: 'Not available on your plan.' } });
    const r = await read();
    expect(r.profile).toBeNull();
    expect(r.error).toBe('Not available on your plan.');
    expect(r.countryLocked).toBe(false);
  });

  it('a resolved error without a string detail falls back to the existing sentence', async () => {
    get.mockResolvedValue({ status: 500, data: '<html>' });
    const r = await read();
    expect(r.profile).toBeNull();
    expect(r.error).toBe('Failed to load tax profile');
  });

  it('a rejected 404 gives profile null and its country_locked', async () => {
    get.mockImplementation(() => rejected(404, { detail: NO_PROFILE, country_locked: true }));
    const r = await read();
    expect(r.profile).toBeNull();
    expect(r.error).toBeNull();
    expect(r.countryLocked).toBe(true);
  });

  it('a rejected 403 gives the error, as before', async () => {
    get.mockImplementation(() => rejected(403, { detail: 'Not available on your plan.' }));
    const r = await read();
    expect(r.profile).toBeNull();
    expect(r.error).toBe('Not available on your plan.');
  });

  it('a cancelled read (resolved null) is no profile and no error', async () => {
    get.mockResolvedValue(null);
    const r = await read();
    expect(r.profile).toBeNull();
    expect(r.error).toBeNull();
  });
});

describe('a failed read is an error, never "no profile" (AM-130 #1, L-1)', () => {
  const NO_RESPONSE = "Couldn't load the tax profile. Check your connection and try again.";

  it('no response (resolved undefined) is the connection error, not a cancel', async () => {
    get.mockResolvedValue(undefined);
    const r = await read();
    expect(r.profile).toBeNull();
    expect(r.error).toBe(NO_RESPONSE);
    expect(r.countryLocked).toBe(false);
  });

  it('a resolved 502 is an error', async () => {
    get.mockResolvedValue({ status: 502, data: '<html>Bad gateway</html>' });
    const r = await read();
    expect(r.profile).toBeNull();
    expect(r.error).toBe('Failed to load tax profile');
  });

  it('a rejected network error (no response) is an error', async () => {
    get.mockImplementation(() => Promise.reject(new Error('Network Error')));
    const r = await read();
    expect(r.profile).toBeNull();
    expect(r.error).toBe('Failed to load tax profile');
  });

  it("the hook's own cancel (a refetch before the answer) stays silent", async () => {
    let answerFirst: (v: unknown) => void = () => {};
    get
      .mockImplementationOnce(() => new Promise((resolve) => { answerFirst = resolve; }))
      .mockResolvedValueOnce({ status: 200, data: { ...PROFILE, country_locked: false } });
    const hook = renderHook(() => useTaxProfile());
    act(() => hook.result.current.refetch());
    await waitFor(() => expect(hook.result.current.profile).not.toBeNull());
    // The first, cancelled read now answers with no response: dropped.
    await act(async () => { answerFirst(undefined); });
    expect(hook.result.current.error).toBeNull();
    expect(hook.result.current.profile).not.toBeNull();
  });
});

describe('useSaveTaxProfile reads the resolved response (R1)', () => {
  const save = async () => {
    const hook = renderHook(() => useSaveTaxProfile());
    let res: { ok: boolean } | undefined;
    await act(async () => {
      res = await hook.result.current.saveTaxProfile(PAYLOAD);
    });
    return { res: res!, state: hook.result.current, hook };
  };

  it('R1: a RESOLVED 409 sets errors to its body and fixes the country', async () => {
    put.mockResolvedValue({ status: 409, data: { code: 'country_locked', detail: LOCKED_BY_DATA } });
    const { res, state } = await save();
    expect(res.ok).toBe(false);
    expect(state.errors).toEqual({ code: 'country_locked', detail: LOCKED_BY_DATA });
    expect(state.countryFixed).toBe(true);
    expect(state.countryFixedDetail).toBe(LOCKED_BY_DATA);
  });

  it('a resolved 409 without a code (posted activity) also fixes the country', async () => {
    put.mockResolvedValue({ status: 409, data: { detail: LOCKED_OLDER } });
    const { state } = await save();
    expect(state.errors).toEqual({ detail: LOCKED_OLDER });
    expect(state.countryFixed).toBe(true);
    expect(state.countryFixedDetail).toBe(LOCKED_OLDER);
  });

  it('a rejected 409 sets errors and fixes the country', async () => {
    put.mockImplementation(() => rejected(409, { detail: LOCKED_OLDER }));
    const { state } = await save();
    expect(state.errors).toEqual({ detail: LOCKED_OLDER });
    expect(state.countryFixed).toBe(true);
  });

  it('resetCountryFixed (the next read) clears the fixed state', async () => {
    put.mockResolvedValue({ status: 409, data: { detail: LOCKED_OLDER } });
    const { hook } = await save();
    act(() => hook.result.current.resetCountryFixed());
    expect(hook.result.current.countryFixed).toBe(false);
    expect(hook.result.current.countryFixedDetail).toBeNull();
  });

  it('a resolved 400 keeps the field errors and does not fix the country', async () => {
    const body = { province: ["Choose a province or state of the new country to change this business's country."] };
    put.mockResolvedValue({ status: 400, data: body });
    const { res, state } = await save();
    expect(res.ok).toBe(false);
    expect(state.errors).toEqual(body);
    expect(state.countryFixed).toBe(false);
  });

  it('a resolved 403 keeps its detail', async () => {
    put.mockResolvedValue({ status: 403, data: { detail: 'Only the organization owner can update the tax profile.' } });
    const { state } = await save();
    expect(state.errors).toEqual({ detail: 'Only the organization owner can update the tax profile.' });
    expect(state.countryFixed).toBe(false);
  });

  it('a rejected 400 keeps the field errors, as before', async () => {
    put.mockImplementation(() => rejected(400, { home_currency: ["The home currency must be this business's currency, CAD."] }));
    const { state } = await save();
    expect(state.errors).toEqual({ home_currency: ["The home currency must be this business's currency, CAD."] });
  });

  it('201 and 200 are ok, with the body as data and no errors', async () => {
    put.mockResolvedValue({ status: 201, data: { ...PROFILE, country: 'US', home_currency: 'USD' } });
    const created = await save();
    expect(created.res).toEqual({ ok: true, data: { ...PROFILE, country: 'US', home_currency: 'USD' } });
    expect(created.state.errors).toBeNull();
    put.mockResolvedValue({ status: 200, data: PROFILE });
    expect((await save()).res.ok).toBe(true);
  });
});

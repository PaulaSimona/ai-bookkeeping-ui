import { useState, useEffect, useCallback } from 'react';
import api from '@/utils/api';

// ── Types ───────────────────────────────────────────────────────────────────
// Mirrors the owner-gated backend at GET/PUT /api/accounting/tax-profile/.
// Writable fields = the 7 below; created_at / updated_at are server-set and
// read-only (returned by GET, never sent on PUT).

export type TaxProfileCountry = 'CA' | 'US';
export type FilingFrequency = 'monthly' | 'quarterly' | 'annual';
export type HomeCurrency = 'CAD' | 'USD';

export interface TaxProfile {
  country: TaxProfileCountry;
  // CA only; the backend forces this false when country is 'US'.
  gst_hst_registered: boolean;
  gst_hst_number: string | null;
  filing_frequency: FilingFrequency | '' | null;
  province: string | null;
  // ISO date string, e.g. '2024-12-31'. The server normalizes the year to 2000.
  fiscal_year_end: string | null;
  home_currency: HomeCurrency;
  created_at: string;
  updated_at: string;
}

// What PUT accepts — the writable fields only. The page sends exactly what it
// has; this layer never injects or mutates fields.
export interface TaxProfilePayload {
  country: TaxProfileCountry;
  gst_hst_registered: boolean;
  gst_hst_number?: string;
  filing_frequency?: FilingFrequency | '';
  province?: string;
  fiscal_year_end?: string | null;
  home_currency: HomeCurrency;
}

// PUT echoes the saved profile and may add a chart_reseeded flag on a country
// change (see the backend reseed-on-country-change path).
export type SaveTaxProfileResult = TaxProfile & { chart_reseeded?: boolean };

// ── Response reading ──────────────────────────────────────────────────────────
// S98 FX-UI (R1): the api interceptor (utils/api.tsx) RESOLVES every non-401
// HTTP error with its response; it does not throw. So both hooks status-check
// the resolved response, like the other hooks; the catch paths stay for a real
// thrown error (network, or a test that rejects).

const bodyOf = (data: unknown): Record<string, unknown> | null =>
  data != null && typeof data === 'object' && !Array.isArray(data)
    ? (data as Record<string, unknown>)
    : null;

// FX-1d: the GET's 200 and 404 bodies say whether the business's data fixes
// its country. Anything but a literal true reads as false.
const lockedIn = (data: unknown): boolean => bodyOf(data)?.country_locked === true;

const LOAD_FALLBACK = 'Failed to load tax profile';

// AM-130 #1: the read got no response at all (offline, a dropped connection,
// a timeout). The interceptor resolves that to `undefined`.
export const NO_RESPONSE_ERROR =
  "Couldn't load the tax profile. Check your connection and try again.";

// ── useTaxProfile ─────────────────────────────────────────────────────────────
// `profile` is the TaxProfile alone; `country_locked` is taken out of the 200
// body and exposed beside it as `countryLocked` (never mixed into the type).

export const useTaxProfile = () => {
  const [profile, setProfile] = useState<TaxProfile | null>(null);
  const [countryLocked, setCountryLocked] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);

  const refetch = useCallback(() => setRevision((r) => r + 1), []);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    api.get('/api/accounting/tax-profile/')
      .then((res) => {
        // The hook's own cancel: an unmount or a refetch set `cancelled`, and
        // that answer is dropped silently. (The hook never asks axios to
        // cancel; this flag is its only cancel.)
        if (cancelled) return;
        // null = the interceptor's marker for an axios cancel (axios.isCancel).
        if (res === null) {
          setProfile(null);
          return;
        }
        // undefined = no response (network error or timeout): an error, never
        // read as "no profile", so the page shows no create form (AM-130 #1).
        if (res === undefined) {
          setProfile(null);
          setCountryLocked(false);
          setError(NO_RESPONSE_ERROR);
          return;
        }
        if (res.status === 200) {
          const { country_locked: locked, ...rest } = (bodyOf(res.data) ?? {}) as Record<
            string,
            unknown
          >;
          setProfile(rest as unknown as TaxProfile);
          setCountryLocked(locked === true);
          return;
        }
        // 404 = a fresh org with no profile configured yet. That is a valid
        // empty state, not an error — profile = null so the page renders the
        // create form. Its body still says whether the country is fixed.
        if (res.status === 404) {
          setProfile(null);
          setCountryLocked(lockedIn(res.data));
          return;
        }
        setProfile(null);
        setCountryLocked(false);
        const detail = bodyOf(res.data)?.detail;
        setError(typeof detail === 'string' && detail ? detail : LOAD_FALLBACK);
      })
      .catch((err) => {
        if (cancelled) return;
        // A thrown error, handled as before; a thrown 404 also carries the flag.
        if (err?.response?.status === 404) {
          setProfile(null);
          setCountryLocked(lockedIn(err?.response?.data));
          return;
        }
        setError(err?.response?.data?.detail ?? LOAD_FALLBACK);
      })
      .finally(() => { if (!cancelled) setIsLoading(false); });

    return () => { cancelled = true; };
  }, [revision]);

  return { profile, countryLocked, isLoading, error, refetch };
};

// ── useSaveTaxProfile ─────────────────────────────────────────────────────────
// Thin PUT wrapper. Sends exactly the payload it is given — no US/GST coupling
// and no owner-gating here; those are page concerns layered on top later.
//
// A refusal's body is kept as `errors` as the server sent it: a field-keyed
// map of arrays, or `detail` (a string for 403/409, possibly with `code`).
// Any 409 (with code "country_locked" or the older one without a code) means
// the business's country is fixed: `countryFixed` turns true and stays so
// until the consumer calls resetCountryFixed() on its next read;
// `countryFixedDetail` keeps that 409's own words (its `detail`) meanwhile.

export type TaxProfileErrors = Record<string, unknown>;

export const useSaveTaxProfile = () => {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState<TaxProfileErrors | null>(null);
  // null = not fixed by a refusal; else the 409's detail (null when absent).
  const [fixedBy409, setFixedBy409] = useState<{ detail: string | null } | null>(null);

  const markFixed = (data: unknown) => {
    const detail = bodyOf(data)?.detail;
    setFixedBy409({ detail: typeof detail === 'string' && detail ? detail : null });
  };

  const saveTaxProfile = useCallback(async (payload: TaxProfilePayload) => {
    setIsSubmitting(true);
    setErrors(null);
    try {
      const res = await api.put('/api/accounting/tax-profile/', payload);
      // 201 on create / 200 on update; the body may carry chart_reseeded.
      if (res?.status === 200 || res?.status === 201) {
        return { ok: true, data: res.data as SaveTaxProfileResult };
      }
      // A resolved refusal (400 / 403 / 409): what production delivers.
      const body = bodyOf(res?.data);
      if (body) setErrors(body);
      if (res?.status === 409) markFixed(res?.data);
      return { ok: false, data: null };
    } catch (err: any) {
      // A thrown error (network, or a client that rejects): as before.
      const data = err?.response?.data;
      if (data && typeof data === 'object') setErrors(data);
      if (err?.response?.status === 409) markFixed(err?.response?.data);
      return { ok: false, data: null };
    } finally {
      setIsSubmitting(false);
    }
  }, []);

  const clearErrors = useCallback(() => setErrors(null), []);
  const resetCountryFixed = useCallback(() => setFixedBy409(null), []);

  return {
    saveTaxProfile,
    isSubmitting,
    errors,
    clearErrors,
    countryFixed: fixedBy409 != null,
    countryFixedDetail: fixedBy409?.detail ?? null,
    resetCountryFixed,
  };
};

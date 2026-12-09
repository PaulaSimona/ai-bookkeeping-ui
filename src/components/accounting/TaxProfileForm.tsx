// Shared tax-profile form (§14 14A-2, ruling R-a) — the single form body used
// by BOTH the Tax Profile settings page and the onboarding wizard's step 1.
// Extracted verbatim from pages/accounting/TaxProfile.tsx; logic unchanged,
// styling moved to the light content-area standard (s14/a0 precedent).
//
// The component owns form state and submission (useSaveTaxProfile). Success
// presentation stays with the consumer: onSaved receives the save result —
// including chart_reseeded, which is ABSENT (not false) on a PUT that did not
// change the country, so consumers keep the truthy check.
import { type FC, type FormEvent, useEffect, useRef, useState } from 'react';
// O-S33-1: the canonical table. The local copy removed from here held the
// same 13 codes in the same order — the only difference is the label
// 'Quebec' where this file said 'Québec'; the canonical spelling matches
// the backend chart fixture.
import { CA_PROVINCES, US_STATES } from '@/utils/constants';
import { errorText } from './errorText';
import {
  useSaveTaxProfile,
  type TaxProfile,
  type TaxProfileCountry,
  type FilingFrequency,
  type HomeCurrency,
  type TaxProfilePayload,
  type SaveTaxProfileResult,
} from '@/hooks/useTaxProfile';

// ─── Constants ──────────────────────────────────────────────────────────────
// CA provinces/territories live HERE (not imported from the Tier 1 settings
// view) so the Tier 2 data layer stays self-contained. PST provinces are
// flagged for the inline hint.


// S98 FX-UI (AM-125 D2): one currency per business, bound to its country
// (FX-1b keeps the business's base_currency and the profile's home_currency
// together). Never a free choice: shown as text, sent derived.
const CURRENCY_BY_COUNTRY: Record<TaxProfileCountry, HomeCurrency> = { CA: 'CAD', US: 'USD' };
// AM-125 D1: a new profile starts from the business's registered currency.
const COUNTRY_BY_CURRENCY: Record<string, TaxProfileCountry> = { CAD: 'CA', USD: 'US' };

// AM-125 D3: shown under the country when the read says it is fixed and no
// save has brought the server's own words yet. Exactly the backend's
// COUNTRY_LOCKED_BY_DATA.
export const COUNTRY_FIXED_NOTE =
  "This business's country can't be changed once it has documents, bank accounts or entries. Please contact support if it needs to be corrected.";

const FILING_FREQUENCIES: { value: FilingFrequency; label: string }[] = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'annual', label: 'Annual' },
];

// ─── Local form shape ─────────────────────────────────────────────────────────

interface FormState {
  country: TaxProfileCountry;
  gst_hst_registered: boolean;
  gst_hst_number: string;
  filing_frequency: FilingFrequency | '';
  // The region: a CA province or, for the US, a state (sent as `province`).
  province: string;
  fiscal_year_end: string; // '' or 'YYYY-MM-DD'
}

const DEFAULTS: FormState = {
  country: 'CA',
  gst_hst_registered: false,
  gst_hst_number: '',
  filing_frequency: '',
  province: '',
  fiscal_year_end: '',
};

// The form as read: from the profile when one exists, else (404) from the
// business's registered currency (D1); CA when that is unknown.
const seedFrom = (profile: TaxProfile | null, baseCurrency?: string | null): FormState => {
  if (profile) {
    return {
      country: profile.country,
      gst_hst_registered: profile.gst_hst_registered,
      gst_hst_number: profile.gst_hst_number ?? '',
      filing_frequency: (profile.filing_frequency ?? '') as FilingFrequency | '',
      province: profile.province ?? '',
      fiscal_year_end: profile.fiscal_year_end ?? '',
    };
  }
  const country = COUNTRY_BY_CURRENCY[(baseCurrency ?? '').trim().toUpperCase()] ?? DEFAULTS.country;
  return { ...DEFAULTS, country };
};

// ─── Shared field styling (light content-area standard) ───────────────────────

const inputCls =
  'w-full rounded-lg border border-gray-300 bg-white px-3.5 py-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0066FF] focus:border-transparent transition disabled:opacity-60 disabled:cursor-not-allowed';

const Field: FC<{ label: string; hint?: string; children: React.ReactNode }> = ({
  label, hint, children,
}) => (
  <div>
    <label className="block text-xs font-medium text-gray-500 mb-1.5">{label}</label>
    {children}
    {hint && <p className="mt-1.5 text-xs text-gray-400">{hint}</p>}
  </div>
);

// ─── Form ──────────────────────────────────────────────────────────────────────

export interface TaxProfileFormProps {
  /** Current profile, or null for a fresh org (404 empty state → create form). */
  profile: TaxProfile | null;
  /** Non-owners see every field disabled and no Save button. */
  isOwner: boolean;
  /** Called on a successful save with the result (incl. chart_reseeded when present). */
  onSaved: (result: SaveTaxProfileResult) => void;
  /** FX-1d: the read (200 or 404) says the business's data fixes its country. */
  countryLocked?: boolean;
  /** useOrgMe's base_currency: where a new profile starts (D1). */
  baseCurrency?: string | null;
}

export const TaxProfileForm: FC<TaxProfileFormProps> = ({
  profile, isOwner, onSaved, countryLocked = false, baseCurrency,
}) => {
  const {
    saveTaxProfile, isSubmitting, errors, clearErrors,
    countryFixed, countryFixedDetail, resetCountryFixed,
  } = useSaveTaxProfile();

  const [form, setForm] = useState<FormState>(() => seedFrom(profile, baseCurrency));
  // The form as last read: a refused country change returns to it.
  const seed = useRef<FormState>(form);
  // The GST/HST registration as the owner left it when they last switched
  // CA -> US (the switch clears it; the owner did not). null = no such switch
  // since the last read.
  const registeredAtSwitch = useRef<boolean | null>(null);

  // Seed the form when the profile loads (or, with no profile, when the
  // business's currency is known). The currency only matters with no profile.
  const newProfileCurrency = profile ? null : baseCurrency ?? null;
  useEffect(() => {
    const next = seedFrom(profile, newProfileCurrency);
    seed.current = next;
    registeredAtSwitch.current = null;
    setForm(next);
  }, [profile, newProfileCurrency]);

  // A 409 on save fixes the country until the next read.
  useEffect(() => {
    resetCountryFixed();
  }, [profile, countryLocked, resetCountryFixed]);

  // The save refused a country change (409): the business keeps its country.
  // AM-130 #3: only the country, the region and (derived from the country) the
  // currency return to the values as read; every other field stays as the
  // owner left it. Going back to CA from the refused US also gives back the
  // registration the switch to US had cleared, so the kept GST/HST number and
  // frequency show and are sent again.
  useEffect(() => {
    if (!countryFixed) return;
    const read = seed.current;
    setForm((f) => ({
      ...f,
      country: read.country,
      province: read.province,
      gst_hst_registered:
        read.country === 'CA' && f.country === 'US' && registeredAtSwitch.current != null
          ? registeredAtSwitch.current
          : f.gst_hst_registered,
    }));
  }, [countryFixed]);

  // Country switch carries the conditional logic that mirrors the backend
  // validator: US forces gst_hst_registered=false; CA reveals the CA-only
  // fields again. The region belongs to a country, so a switch clears it; the
  // currency follows the country (derived, D2).
  const onCountryChange = (next: TaxProfileCountry) => {
    if (next === 'US' && form.country === 'CA') registeredAtSwitch.current = form.gst_hst_registered;
    setForm((f) => {
      if (next === f.country) return f;
      if (next === 'US') {
        return { ...f, country: 'US', gst_hst_registered: false, province: '' };
      }
      return { ...f, country: 'CA', province: '' };
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearErrors();

    // Build exactly the writable fields. Enforce the US rule client-side:
    // a US business never carries GST/HST registration or CA-only fields.
    // The region (a province, or a US state) travels in `province`.
    const isCA = form.country === 'CA';
    const payload: TaxProfilePayload = {
      country: form.country,
      gst_hst_registered: isCA ? form.gst_hst_registered : false,
      gst_hst_number: isCA && form.gst_hst_registered ? form.gst_hst_number : '',
      filing_frequency: isCA && form.gst_hst_registered ? form.filing_frequency : '',
      province: form.province,
      fiscal_year_end: form.fiscal_year_end ? form.fiscal_year_end : null,
      home_currency: CURRENCY_BY_COUNTRY[form.country],
    };

    const res = await saveTaxProfile(payload);
    if (res.ok && res.data) {
      onSaved(res.data);
    }
    // 400 (validation) / 403 (non-owner) / 409 (country fixed) surface via
    // `errors` below.
  };

  const isCA = form.country === 'CA';
  const showRegisteredFields = isCA && form.gst_hst_registered;
  const currency = CURRENCY_BY_COUNTRY[form.country];
  const fieldErr = (f: string) => errorText(errors?.[f]);
  const topErr = errorText(errors?.detail) ?? errorText(errors?.non_field_errors);

  // Fixed by the read (FX-1d) or by a 409 on save (until the next read).
  const isCountryFixed = countryLocked || countryFixed;
  // Under the country: the server's own words after a 409 (D3: "use the
  // backend's own words when it sends them"); else the D3 sentence.
  const countryNote = isCountryFixed
    ? (countryFixed && countryFixedDetail) || COUNTRY_FIXED_NOTE
    : undefined;
  // The banner does not repeat the sentence already under the country.
  const banner = topErr && topErr !== countryNote ? topErr : undefined;

  return (
    <form onSubmit={handleSubmit} className="rounded-2xl bg-white border border-gray-100 shadow-sm p-6 space-y-5">

      {/* Save error banner (validation / permission) */}
      {banner && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">
          {banner}
        </div>
      )}

      {/* Country */}
      <Field label="Country">
        <select
          value={form.country}
          aria-label="Country"
          disabled={!isOwner || isCountryFixed}
          onChange={(e) => onCountryChange(e.target.value as TaxProfileCountry)}
          className={inputCls}
        >
          <option value="CA">Canada</option>
          <option value="US">United States</option>
        </select>
        {countryNote && <p className="mt-1.5 text-xs text-gray-600">{countryNote}</p>}
        {fieldErr('country') && <p className="mt-1 text-xs text-red-600">{fieldErr('country')}</p>}
      </Field>

      {/* GST/HST registration — CA only */}
      {isCA && (
        <div>
          <label className="flex items-center gap-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={form.gst_hst_registered}
              disabled={!isOwner}
              onChange={(e) => setForm((f) => ({ ...f, gst_hst_registered: e.target.checked }))}
              className="h-4 w-4 rounded border-gray-300 text-[#0066FF] focus:ring-[#0066FF] disabled:opacity-60"
            />
            <span className="text-sm text-gray-700">Registered for GST/HST</span>
          </label>
          {fieldErr('gst_hst_registered') && (
            <p className="mt-1 text-xs text-red-600">{fieldErr('gst_hst_registered')}</p>
          )}
        </div>
      )}

      {/* GST/HST number + filing frequency — CA + registered only */}
      {showRegisteredFields && (
        <>
          <Field label="GST/HST number">
            <input
              type="text"
              value={form.gst_hst_number}
              disabled={!isOwner}
              onChange={(e) => setForm((f) => ({ ...f, gst_hst_number: e.target.value }))}
              placeholder="e.g. 123456789RT0001"
              className={inputCls}
            />
            {fieldErr('gst_hst_number') && (
              <p className="mt-1 text-xs text-red-600">{fieldErr('gst_hst_number')}</p>
            )}
          </Field>

          <Field label="Filing frequency">
            <select
              value={form.filing_frequency}
              disabled={!isOwner}
              onChange={(e) => setForm((f) => ({ ...f, filing_frequency: e.target.value as FilingFrequency | '' }))}
              className={inputCls}
            >
              <option value="">— Not set —</option>
              {FILING_FREQUENCIES.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
            {fieldErr('filing_frequency') && (
              <p className="mt-1 text-xs text-red-600">{fieldErr('filing_frequency')}</p>
            )}
          </Field>
        </>
      )}

      {/* Province — CA only */}
      {isCA && (
        <Field label="Province" hint="BC, SK, MB and QC have provincial sales tax (PST) that affects tax treatment.">
          <select
            value={form.province}
            aria-label="Province"
            disabled={!isOwner}
            onChange={(e) => setForm((f) => ({ ...f, province: e.target.value }))}
            className={inputCls}
          >
            <option value="">— Select province —</option>
            {CA_PROVINCES.map((p) => (
              <option key={p.code} value={p.code}>{p.name}</option>
            ))}
          </select>
          {fieldErr('province') && <p className="mt-1 text-xs text-red-600">{fieldErr('province')}</p>}
        </Field>
      )}

      {/* State — US only (FX-UI item 2); sent as `province` */}
      {!isCA && (
        <Field label="State">
          <select
            value={form.province}
            aria-label="State"
            disabled={!isOwner}
            onChange={(e) => setForm((f) => ({ ...f, province: e.target.value }))}
            className={inputCls}
          >
            <option value="">— Select state —</option>
            {US_STATES.map((s) => (
              <option key={s.code} value={s.code}>{s.name}</option>
            ))}
          </select>
          {fieldErr('province') && <p className="mt-1 text-xs text-red-600">{fieldErr('province')}</p>}
        </Field>
      )}

      {/* Fiscal year end */}
      <Field
        label="Fiscal year end (month & day)"
        hint="Only the month and day matter — the year is ignored."
      >
        <input
          type="date"
          value={form.fiscal_year_end}
          disabled={!isOwner}
          onChange={(e) => setForm((f) => ({ ...f, fiscal_year_end: e.target.value }))}
          className={inputCls}
        />
        {fieldErr('fiscal_year_end') && (
          <p className="mt-1 text-xs text-red-600">{fieldErr('fiscal_year_end')}</p>
        )}
      </Field>

      {/* Currency — follows the country (AM-125 D2); text, not a control */}
      <div>
        <p className="text-sm text-gray-700">Currency: {currency}</p>
        {fieldErr('home_currency') && (
          <p className="mt-1 text-xs text-red-600">{fieldErr('home_currency')}</p>
        )}
      </div>

      {/* Save — owners only */}
      {isOwner && (
        <div className="pt-2">
          <button
            type="submit"
            disabled={isSubmitting}
            className="flex items-center justify-center gap-2 rounded-xl bg-[#0066FF] hover:bg-[#0052cc] disabled:opacity-60 px-5 py-2.5 text-sm font-semibold text-white transition-colors"
          >
            {isSubmitting && (
              <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            )}
            {isSubmitting ? 'Saving…' : 'Save tax profile'}
          </button>
        </div>
      )}
    </form>
  );
};

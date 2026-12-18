// S98 G48 (AM-293 to AM-295): the plain Google Ads tag (gtag.js, an AW- ID).
// Never Google Tag Manager: the app keeps its sign-in tokens in localStorage
// (utils/auth.tsx), and a GTM container would let script into the page
// without a code review.
//
// The tag loads only on the public pages (components/AdsTagRoute.tsx) and on
// the trial-success page at the moment the trial is confirmed
// (pages/accounting/AdvancedPlansSuccess.tsx). Nothing about a customer is
// ever passed to gtag: no e-mail, user id, business id, Stripe id or address
// with a query. Both functions do nothing during the SSR prerender.

export const AW_ID = 'AW-18642798802';
// "Bookkeeping Service trial started" (AM-295).
export const TRIAL_CONVERSION = 'AW-18642798802/pFBHCM6PsM8dENKRyrlF';
export const GTAG_SRC = `https://www.googletagmanager.com/gtag/js?id=${AW_ID}`;

const SCRIPT_ID = 'g48-ads-tag';
// The local once-only flag for the conversion. The key it carries stays in
// this browser; it is never sent.
const SENT_PREFIX = 'g48.trialConversionSent.';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const hasDom = (): boolean => typeof window !== 'undefined' && typeof document !== 'undefined';

// Loads the tag once. Idempotent: a second call finds the script and returns.
export function ensureAdsTag(): void {
  if (!hasDom()) return;
  if (document.getElementById(SCRIPT_ID)) return;

  window.dataLayer = window.dataLayer || [];
  // Google's form: gtag.js reads Arguments objects from the dataLayer, not arrays.
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  const gtag = window.gtag;

  // Consent Mode (AM-293 (3)): ad storage on, personalisation and analytics
  // off; every storage type off for Quebec (Law 25) until a consent banner exists.
  gtag('consent', 'default', {
    ad_storage: 'granted',
    ad_user_data: 'granted',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
  });
  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'denied',
    region: ['CA-QC'],
  });
  gtag('set', 'ads_data_redaction', true);
  gtag('js', new Date());
  gtag('config', AW_ID, { send_page_view: false, allow_ad_personalization_signals: false });

  const script = document.createElement('script');
  script.id = SCRIPT_ID;
  script.async = true;
  script.src = GTAG_SRC;
  document.head.appendChild(script);
}

// S98 G48-FU (G48 review F-4, AM-302): the conversion's page and referrer are
// fixed, not left to gtag.js. The page is always the success page's address
// with no query or hash, whatever page the visitor is on when gtag.js
// arrives. The referrer (Stripe Checkout, whose path holds the session id) is
// reduced to its origin, and left out when it is not an http(s) address.
const SUCCESS_PATH = '/accounting/subscription/success';

const referrerOrigin = (): string | null => {
  try {
    const url = new URL(document.referrer);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return `${url.origin}/`;
  } catch {
    return null;
  }
};

// Sends the "trial started" conversion at most once per localKey in this
// browser. Only send_to, value, currency, the fixed page address and the
// referrer's origin are passed; localKey never is.
export function reportTrialStarted(localKey: string): void {
  if (!hasDom()) return;
  const gtag = window.gtag;
  if (!gtag) return;
  const flag = SENT_PREFIX + localKey;
  try {
    if (window.localStorage.getItem(flag)) return;
    window.localStorage.setItem(flag, '1');
  } catch {
    // Storage unavailable: no flag can be kept; the page flips only once.
  }
  const referrer = referrerOrigin();
  gtag('event', 'conversion', {
    send_to: TRIAL_CONVERSION,
    value: 1.0,
    currency: 'CAD',
    page_location: window.location.origin + SUCCESS_PATH,
    ...(referrer ? { page_referrer: referrer } : {}),
  });
}

// S98 G48 test helpers. Nothing here loads gtag.js: every <script> the code
// under test creates is given a non-executable type before it is attached,
// and jsdom in this suite loads no external resources anyway. Tests read
// window.dataLayer and the <head> only.
import { vi } from 'vitest';

export const TAG_SRC = 'https://www.googletagmanager.com/gtag/js?id=AW-18642798802';

// Every created <script> becomes inert (type text/x-g48-test-stub).
export const stubScriptElement = () => {
  const real = document.createElement.bind(document);
  return vi
    .spyOn(document, 'createElement')
    .mockImplementation(((tag: string, options?: ElementCreationOptions) => {
      const el = real(tag, options);
      if (tag.toLowerCase() === 'script') (el as HTMLScriptElement).type = 'text/x-g48-test-stub';
      return el;
    }) as typeof document.createElement);
};

// Any Google tag script in the document (gtag.js or a GTM loader).
export const googleScripts = (): HTMLScriptElement[] =>
  Array.from(document.querySelectorAll('script')).filter((s) =>
    /googletagmanager|gtag|gtm/i.test(s.getAttribute('src') ?? ''),
  );

// The dataLayer as plain arrays (gtag pushes Arguments objects).
export const commands = (): unknown[][] =>
  (window.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>));

export const conversions = (): unknown[][] =>
  commands().filter((c) => c[0] === 'event' && c[1] === 'conversion');

// A fresh page: no tag, no dataLayer, no local flags.
export const resetAdsTag = () => {
  googleScripts().forEach((s) => s.remove());
  delete window.dataLayer;
  delete window.gtag;
  window.localStorage.clear();
};

// The five commands ensureAdsTag must push, in order (AM-293 (3), the prompt's A1).
export const expectedSetup = (anyDate: unknown) => [
  [
    'consent',
    'default',
    { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'denied', analytics_storage: 'denied' },
  ],
  [
    'consent',
    'default',
    {
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      analytics_storage: 'denied',
      region: ['CA-QC'],
    },
  ],
  ['set', 'ads_data_redaction', true],
  ['js', anyDate],
  ['config', 'AW-18642798802', { send_page_view: false, allow_ad_personalization_signals: false }],
];

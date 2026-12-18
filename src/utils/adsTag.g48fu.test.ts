// S98 G48-FU F3 (G48 review F-4, AM-302): the conversion's page address is
// fixed (the success page, no query or hash) and its referrer is reduced to
// an origin, or left out. F4 (G48 review F-5): a query in the page's own
// address never reaches the script's src.
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ensureAdsTag, GTAG_SRC, reportTrialStarted } from './adsTag';
import { conversions, googleScripts, resetAdsTag, stubScriptElement, TAG_SRC } from '@/test/adsTagStub';

const SUCCESS = `${window.location.origin}/accounting/subscription/success`;
const BASE = {
  send_to: 'AW-18642798802/pFBHCM6PsM8dENKRyrlF',
  value: 1.0,
  currency: 'CAD',
  page_location: SUCCESS,
};

const setReferrer = (value: string) => {
  Object.defineProperty(document, 'referrer', { configurable: true, get: () => value });
};
const START = window.location.pathname;

beforeEach(() => {
  resetAdsTag();
  stubScriptElement();
});
afterEach(() => {
  // Back to the prototype's referrer and the starting address.
  delete (document as unknown as Record<string, unknown>).referrer;
  window.history.replaceState({}, '', START);
  resetAdsTag();
});

const sendOnce = () => {
  ensureAdsTag();
  reportTrialStarted('org-77');
};

describe('F3 the conversion payload', () => {
  it('a Stripe Checkout referrer with a session id, a query and a hash → its origin only', () => {
    setReferrer('https://checkout.stripe.com/c/pay/cs_live_abc?x=1#y');
    sendOnce();
    expect(conversions()).toEqual([
      ['event', 'conversion', { ...BASE, page_referrer: 'https://checkout.stripe.com/' }],
    ]);
    // Exactly these five keys, in this order.
    expect(Object.keys(conversions()[0][2] as object)).toEqual([
      'send_to',
      'value',
      'currency',
      'page_location',
      'page_referrer',
    ]);
  });

  it('the dataLayer holds no session id, query, hash, e-mail or local key', () => {
    setReferrer('https://checkout.stripe.com/c/pay/cs_live_abc?x=1#y');
    window.history.replaceState({}, '', '/onboarding?session_id=cs_test_x&e=a%40b#frag');
    sendOnce();
    const json = JSON.stringify(window.dataLayer);
    for (const p of ['cs_live', 'cs_test', '?', '#', '@', '%40', 'org-77', 'session', '/c/pay']) {
      expect(json).not.toContain(p);
    }
  });

  it('an empty referrer → no page_referrer key', () => {
    setReferrer('');
    sendOnce();
    expect(conversions()).toEqual([['event', 'conversion', BASE]]);
    expect(conversions()[0][2]).not.toHaveProperty('page_referrer');
  });

  it.each([
    ['not a URL', 'checkout.stripe.com/c/pay/cs_live_abc'],
    ['an android-app referrer', 'android-app://com.google.android.gm/'],
    ['a javascript: address', 'javascript:alert(1)'],
    ['a file: address', 'file:///Users/x/cs_live_abc.html'],
  ])('%s → no page_referrer key', (_label, value) => {
    setReferrer(value);
    sendOnce();
    expect(conversions()).toEqual([['event', 'conversion', BASE]]);
  });

  it('an http referrer with credentials and a port → scheme, host and port only', () => {
    setReferrer('http://user:pw@example.test:8080/path/cs_live_abc?q=1');
    sendOnce();
    expect(conversions()).toEqual([
      ['event', 'conversion', { ...BASE, page_referrer: 'http://example.test:8080/' }],
    ]);
  });

  it('page_location is the success page whatever the current address is', () => {
    window.history.replaceState({}, '', '/settings?tab=chart#top');
    sendOnce();
    expect((conversions()[0][2] as Record<string, unknown>).page_location).toBe(SUCCESS);
    expect(SUCCESS).toMatch(/^https?:\/\/[^/?#]+\/accounting\/subscription\/success$/);
  });
});

describe('F4 the page query never reaches the script src', () => {
  it("/?gclid=x&e=a%40b in the page's address → the src is exactly GTAG_SRC", () => {
    window.history.replaceState({}, '', '/?gclid=x&e=a%40b');
    expect(window.location.search).toBe('?gclid=x&e=a%40b');
    ensureAdsTag();
    expect(googleScripts()).toHaveLength(1);
    expect(googleScripts()[0].getAttribute('src')).toBe(GTAG_SRC);
    expect(GTAG_SRC).toBe(TAG_SRC);
    expect(JSON.stringify(window.dataLayer)).not.toContain('gclid');
  });
});

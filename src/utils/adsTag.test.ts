// S98 G48 T1, T2: the Google Ads tag module (AM-293 to AM-295).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ensureAdsTag, reportTrialStarted } from './adsTag';
import { commands, conversions, expectedSetup, googleScripts, resetAdsTag, stubScriptElement, TAG_SRC } from '@/test/adsTagStub';

beforeEach(() => {
  resetAdsTag();
  stubScriptElement();
});
afterEach(() => {
  vi.unstubAllGlobals();
  resetAdsTag();
});

describe('T1 ensureAdsTag', () => {
  it('twice → exactly one async script with the exact src, in <head>', () => {
    ensureAdsTag();
    ensureAdsTag();
    const scripts = googleScripts();
    expect(scripts).toHaveLength(1);
    expect(scripts[0].getAttribute('src')).toBe(TAG_SRC);
    expect(scripts[0].async).toBe(true);
    expect(scripts[0].parentElement).toBe(document.head);
    expect(document.querySelectorAll('script')).toHaveLength(1);
  });

  it('twice → the dataLayer holds exactly the five commands, in order', () => {
    ensureAdsTag();
    ensureAdsTag();
    expect(commands()).toEqual(expectedSetup(expect.any(Date)));
    expect(commands()[3][1]).toBeInstanceOf(Date);
  });

  it("gtag pushes Arguments objects (Google's form), not arrays", () => {
    ensureAdsTag();
    for (const entry of window.dataLayer ?? []) {
      expect(Object.prototype.toString.call(entry)).toBe('[object Arguments]');
    }
  });

  it('no GTM container and no other script', () => {
    ensureAdsTag();
    const html = document.documentElement.outerHTML;
    expect(html).not.toContain('gtm.js');
    expect(html).not.toMatch(/GTM-/);
  });
});

describe('reportTrialStarted', () => {
  it('sends exactly { send_to, value 1.0, currency CAD, page_location }, once per key', () => {
    ensureAdsTag();
    reportTrialStarted('org-77');
    reportTrialStarted('org-77');
    expect(conversions()).toEqual([
      [
        'event',
        'conversion',
        {
          send_to: 'AW-18642798802/pFBHCM6PsM8dENKRyrlF',
          value: 1.0,
          currency: 'CAD',
          // G48-FU (F-4): fixed page; jsdom's referrer is empty, so no page_referrer key.
          page_location: window.location.origin + '/accounting/subscription/success',
        },
      ],
    ]);
    expect(JSON.stringify(window.dataLayer)).not.toContain('org-77');
  });

  it('a second business in the same browser sends its own conversion', () => {
    ensureAdsTag();
    reportTrialStarted('org-1');
    reportTrialStarted('org-2');
    expect(conversions()).toHaveLength(2);
  });

  it('without the tag loaded it sends nothing and sets no flag', () => {
    reportTrialStarted('org-77');
    expect(window.dataLayer).toBeUndefined();
    ensureAdsTag();
    reportTrialStarted('org-77');
    expect(conversions()).toHaveLength(1);
  });
});

describe('T2 SSR safety', () => {
  it('ensureAdsTag and reportTrialStarted are no-ops without window/document', () => {
    vi.stubGlobal('window', undefined);
    vi.stubGlobal('document', undefined);
    expect(() => {
      ensureAdsTag();
      reportTrialStarted('org-77');
    }).not.toThrow();
    vi.unstubAllGlobals();
    expect(googleScripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
    expect(window.gtag).toBeUndefined();
  });

  it("entry-server's render and renderClient (the full App) add no tag", async () => {
    const { render, renderClient } = await import('@/entry-server');
    for (const url of ['/', '/pricing', '/faq']) {
      for (const html of [render(url), renderClient(url)]) {
        expect(html).not.toContain('googletagmanager');
        expect(html).not.toContain('dataLayer');
      }
    }
    expect(googleScripts()).toHaveLength(0);
    expect(window.dataLayer).toBeUndefined();
  });
});

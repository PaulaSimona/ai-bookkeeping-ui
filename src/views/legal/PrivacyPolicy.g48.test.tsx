// S98 G48 T6: the Privacy Policy's advertising words, verbatim (W60b AM-303,
// which replaced W60 in G48-FU; W61, W62 AM-295).
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { PrivacyPolicy } from './PrivacyPolicy';

const W60b =
  "Advertising measurement. Our website uses Google's advertising tag and its cookies to measure whether visits from our Google ads lead to a sign-up or a free trial. Google may receive the information every browser sends with a request (such as your IP address and browser type), an identifier for an ad click, the public pages you visit and whether a trial started. It does not receive your documents, your books or your bank data. For visitors in Quebec, these cookies are off. You can block or delete them in your browser settings, and you can manage your Google ad settings at https://myadcenter.google.com.";
const W61 =
  "We do not use analytics services. The only advertising technology we use is Google's advertising tag, to measure our own ads, as described below.";
const TOKENS =
  'When you sign in, the service uses authentication tokens stored on your device solely to keep you signed in; they are removed when you sign out.';
const W62 = 'Advertising measurement: Google (Google Ads)';
const OLD = 'We do not use advertising cookies, analytics services, or tracking technologies.';
// W63 (AM-295): its own last commit, replaceable on the release day. CON-1
// screens (commit 3, approved by Paula on 2026-12-27): December 28, 2026.
const W63 = 'Effective date: December 28, 2026 · Time2Win Inc.';

const renderPolicy = () =>
  render(
    <MemoryRouter>
      <PrivacyPolicy />
    </MemoryRouter>,
  );
const sectionOf = (title: string): HTMLElement => {
  const h2 = screen.getByRole('heading', { level: 2, name: title });
  return h2.closest('section') as HTMLElement;
};
const texts = (els: Iterable<Element>) => Array.from(els).map((e) => e.textContent);

describe('T6 §11 Cookies and tracking', () => {
  it('W61 replaces the first sentence; the sign-in tokens sentence stays; W60b follows', () => {
    renderPolicy();
    expect(texts(sectionOf('11. Cookies and tracking').querySelectorAll('p'))).toEqual([`${W61} ${TOKENS}`, W60b]);
  });

  it('W60b leads with "Advertising measurement." in bold', () => {
    renderPolicy();
    const p = sectionOf('11. Cookies and tracking').querySelectorAll('p')[1];
    expect(p.firstElementChild?.tagName).toBe('STRONG');
    expect(p.firstElementChild?.textContent).toBe('Advertising measurement.');
  });

  it('the myadcenter address is a link opening in a new tab, noopener noreferrer', () => {
    renderPolicy();
    const a = screen.getByRole('link', { name: 'https://myadcenter.google.com' });
    expect(a.getAttribute('href')).toBe('https://myadcenter.google.com');
    expect(a.getAttribute('target')).toBe('_blank');
    expect(a.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('the old sentence is gone from the page', () => {
    renderPolicy();
    expect(document.body.textContent).not.toContain(OLD);
    expect(document.body.textContent).not.toContain('tracking technologies');
  });
});

describe('T6 §6 Third-party service providers', () => {
  it('W62 is the last item; the seven before it unchanged', () => {
    renderPolicy();
    const items = texts(sectionOf('6. Third-party service providers').querySelectorAll('li'));
    expect(items).toEqual([
      'Hosting: Railway (application and database hosting)',
      'Document storage: Cloudflare R2',
      'AI processing: Anthropic',
      'Bank connections: Plaid',
      'Payments: Stripe',
      'Email delivery: SendGrid',
      'Error monitoring: Sentry',
      W62,
    ]);
    expect(sectionOf('6. Third-party service providers').querySelectorAll('li strong')[7].textContent).toBe(
      'Advertising measurement:',
    );
  });
});

describe('T6 W63 the effective date', () => {
  it('the effective date line', () => {
    renderPolicy();
    expect(screen.getByText(/^Effective date:/).textContent).toBe(W63);
  });
});

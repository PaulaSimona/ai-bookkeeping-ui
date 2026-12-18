// S98 G48-FU F5 (G48 review F-3, F-6; AM-302, AM-303): the Privacy Policy's
// §11 advertising paragraph is W60b, verbatim; the old W60 is gone.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { PrivacyPolicy } from './PrivacyPolicy';

// W60b (AM-303), apostrophes U+0027.
const W60b =
  "Advertising measurement. Our website uses Google's advertising tag and its cookies to measure whether visits from our Google ads lead to a sign-up or a free trial. Google may receive the information every browser sends with a request (such as your IP address and browser type), an identifier for an ad click, the public pages you visit and whether a trial started. It does not receive your documents, your books or your bank data. For visitors in Quebec, these cookies are off. You can block or delete them in your browser settings, and you can manage your Google ad settings at https://myadcenter.google.com.";
// W60 (AM-294), replaced.
const W60 =
  "Advertising measurement. When you reach our website from one of our Google ads, we use Google's advertising tag and its cookies to measure whether the visit led to a sign-up or a free trial. Google receives an identifier for the ad click, the public pages you visit and whether a trial started. It does not receive your documents, your books or your bank data. For visitors in Quebec, these cookies are off. You can block or delete them in your browser settings, and you can manage your Google ad settings at https://myadcenter.google.com.";

const renderPolicy = () =>
  render(
    <MemoryRouter>
      <PrivacyPolicy />
    </MemoryRouter>,
  );
const section11 = (): HTMLElement =>
  screen.getByRole('heading', { level: 2, name: '11. Cookies and tracking' }).closest('section') as HTMLElement;

describe('F5 W60b', () => {
  it('§11 second paragraph is W60b, character for character', () => {
    renderPolicy();
    const p = section11().querySelectorAll('p')[1];
    expect(p.textContent).toBe(W60b);
    expect(p.firstElementChild?.tagName).toBe('STRONG');
    expect(p.firstElementChild?.textContent).toBe('Advertising measurement.');
    expect(W60b).not.toContain('\u2019');
  });

  it('W60b appears once on the page; its link opens in a new tab, noopener noreferrer', () => {
    renderPolicy();
    expect(document.body.textContent?.split(W60b)).toHaveLength(2);
    const links = section11().querySelectorAll('a');
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('https://myadcenter.google.com');
    expect(links[0].getAttribute('target')).toBe('_blank');
    expect(links[0].getAttribute('rel')).toBe('noopener noreferrer');
    expect(links[0].textContent).toBe('https://myadcenter.google.com');
  });

  it('the old W60 is absent, and so are its two distinctive sentences', () => {
    renderPolicy();
    const text = document.body.textContent ?? '';
    expect(text).not.toContain(W60);
    expect(text).not.toContain('When you reach our website from one of our Google ads');
    expect(text).not.toContain('Google receives an identifier for the ad click');
  });
});

// S98 G46 (Paula's exception, AM-263; U5 LandingPage.tsx): the Bookkeeping
// Service buttons carry ?plan=bookkeeping — the hero (:443), the three plan
// cards (:940) and the final block (:1131). The header (:363), the mobile menu
// (:400), the three Receipt Automation cards (:985) and the footer (:1208) stay
// the bare /register. Every /register link on the page, in page order.
// S98 G60 (AM-444): restated — each of the three plan cards now carries its
// own size beside the marker; the hero and the final block keep the marker
// alone.
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { LandingPage } from './LandingPage';

const MARKED = '/register?plan=bookkeeping';
const BARE = '/register';
const STARTER = '/register?plan=bookkeeping&size=starter';
const GROWTH = '/register?plan=bookkeeping&size=growth';
const PRO = '/register?plan=bookkeeping&size=pro';

const registerLinks = () =>
  Array.from(document.querySelectorAll('a'))
    .filter((a) => (a.getAttribute('href') ?? '').startsWith('/register'))
    .map((a) => [a.textContent?.trim(), a.getAttribute('href')]);

const renderLanding = () =>
  render(
    <MemoryRouter initialEntries={['/']}>
      <LandingPage />
    </MemoryRouter>,
  );

describe('the landing page\'s /register links', () => {
  it('menu closed: each link, in page order', () => {
    renderLanding();
    expect(registerLinks()).toEqual([
      ['Start free trial', BARE], // :363 header
      ['Start your 15-day free trial', MARKED], // :443 hero
      ['Start 15-day free trial', STARTER], // :940 Bookkeeping Service cards ×3, each its own size
      ['Start 15-day free trial', GROWTH],
      ['Start 15-day free trial', PRO],
      ['Start free trial', BARE], // :985 Receipt Automation cards ×3
      ['Start free trial', BARE],
      ['Start free trial', BARE],
      ['Start your 15-day free trial', MARKED], // :1131 final block
      ['Start free trial', BARE], // :1208 footer
    ]);
  });

  it('menu open: the mobile menu\'s link (:400) stays bare', () => {
    renderLanding();
    fireEvent.click(screen.getByRole('button', { name: 'Toggle menu' }));
    const links = registerLinks();
    expect(links).toHaveLength(11);
    expect(links[0]).toEqual(['Start free trial', BARE]); // :363
    expect(links[1]).toEqual(['Start free trial', BARE]); // :400
    expect(links.filter(([, href]) => href === MARKED)).toHaveLength(2);
    expect(links.filter(([, href]) => [STARTER, GROWTH, PRO].includes(href as string)).map(([, h]) => h)).toEqual([
      STARTER,
      GROWTH,
      PRO,
    ]);
  });
});

// S98 G15 B6c: the [B7] words where they show, verbatim (the approved file
// G15_B6_TEXTS_APPROVED_2026-12-16.md), and today's words gone where they are
// replaced. The FAQ's W41, W42, W44 are in useSubscriptionStatus.test.tsx.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { ok, renderWithStatus, serveGet, STATE, STATUS_URL, statusCalls } from '@/test/subscriptionFixtures';
import { AdvancedPlans } from '@/pages/accounting/AdvancedPlans';
import { TermsOfService } from '@/views/legal/TermsOfService';
import { LandingPage } from '@/pages/LandingPage';

// The cards read their price ids when the module loads: fixed here, before
// the import, so the run does not depend on any local .env.
vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;

// W12 [B7]
const W12 = '15-day free trial · no card needed · cancel anytime';
const W12_TODAY = '15-day free trial · cancel anytime';

// W36–W39 (the Terms, OD-11) and W46 (the landing FAQ, AM-260), verbatim.
const W36_RA = 'Receipt Automation: new accounts receive a free trial with access to 5 document uploads. No credit card is required, and you will not be charged unless you choose a paid plan.';
const W36_BS = 'Bookkeeping Service: each business can have one free trial of 15 days. No credit card is needed to start it, and nothing is charged during it. The trial includes your chosen plan\'s number of documents for the whole 15 days.';
const W36_BULLETS = [
  'If you add a card during the trial, your paid plan starts when the trial ends and the first monthly charge is made that day, unless you cancel before.',
  'If no card is on file when the trial ends, the service pauses: nothing is charged and nothing is deleted. While it is paused you can still sign in and view and export your books and documents. New documents and bank transactions are kept but not processed.',
  'To continue, add a card and resume your plan in the billing portal. The first monthly charge is made that day, your paid month starts that day, and the documents that waited are processed automatically.',
  'A paused business is kept until you cancel the subscription or delete your account.',
];
const W37 = 'AI Bookkeeping offers two products, each with Starter, Growth and Pro plans: Receipt Automation, with different document upload limits and storage quotas, and the Bookkeeping Service, with a monthly number of documents. Plans and prices are shown on our pricing page and in your account, and may change with notice.';
const BILLING_KEPT =
  'Subscriptions are billed monthly. Payments are processed by Stripe. By providing payment information, you authorize Time2Win Inc. to charge your payment method for all subscription fees and applicable taxes.';
const W38 = 'Customers in Canada are charged in Canadian dollars (CAD) and customers in the United States in US dollars (USD). Prices exclude applicable taxes.';
const W39_INTRO = 'You may cancel at any time:';
const W39_ITEMS = [
  'Receipt Automation: under Settings → Subscription → Manage billing.',
  'The Bookkeeping Service: on its plans page, under Manage subscription → Open billing portal. A paused Bookkeeping Service can be cancelled there too.',
];
const W39_END = 'Cancellation takes effect at the end of the current billing period. During a Bookkeeping Service trial, the trial runs to its end and nothing is charged. No refunds are provided for unused portions of a billing period.';
// T5 (W40) is its own last commit: this line follows it.
// CON-14d (AM-530 2): the date of the Human Review change.
const EFFECTIVE = 'Effective date: December 30, 2026 · Time2Win Inc.';
const W46 = 'After 15 days the service pauses until you add a card; nothing is charged and nothing is deleted.';
const LANDING_TODAY =
  "No. The Bookkeeping Service trial runs 15 days with no credit card. Receipt Automation's free trial covers 5 documents, also with no credit card.";

beforeEach(() => {
  get.mockReset();
  sessionStorage.clear();
});

describe('W12: the plans page, no subscription yet', () => {
  it('each "Start Free Trial" card carries W12; today\'s line is gone', async () => {
    serveGet(get, { [STATUS_URL]: ok(STATE.none) });
    renderWithStatus(<AdvancedPlans />, { path: '/accounting/subscription' });
    await waitFor(() => expect(statusCalls(get)).toBe(1));
    await act(async () => {});
    expect(await screen.findAllByRole('button', { name: 'Start Free Trial' })).toHaveLength(3);
    expect(screen.getAllByText(W12)).toHaveLength(3);
    expect(screen.queryByText(W12_TODAY)).not.toBeInTheDocument();
    expect((document.body.textContent ?? '').split(W12).length - 1).toBe(3);
  });

  it.each(['trialing', 'active', 'past_due', 'paused', 'ended'])('%s: no W12 (not offered a trial)', async (status) => {
    serveGet(get, { [STATUS_URL]: ok(STATE[status]) });
    renderWithStatus(<AdvancedPlans />, { path: '/accounting/subscription' });
    await waitFor(() => expect(statusCalls(get)).toBe(1));
    await act(async () => {});
    expect(document.body.textContent ?? '').not.toContain('no card needed');
  });
});

// ── The Terms (TermsOfService.tsx, OD-11) ──────────────────────────────────
const renderTerms = () =>
  render(
    <MemoryRouter>
      <TermsOfService />
    </MemoryRouter>,
  );

// The texts of one sub-section's paragraphs and list items, in page order.
const subTexts = (title: string) => {
  const h = screen.getByRole('heading', { level: 3, name: title });
  const box = h.nextElementSibling as HTMLElement;
  return Array.from(box.querySelectorAll('p, li')).map((e) => e.textContent);
};

describe('the Terms: W37, W36, W38, W39 verbatim, in their sub-sections', () => {
  it('Plans: W37 only', () => {
    renderTerms();
    expect(subTexts('Plans')).toEqual([W37]);
  });

  it('Free Trial: the two product paragraphs, then the four bullets as a list', () => {
    renderTerms();
    expect(subTexts('Free Trial')).toEqual([W36_RA, W36_BS, ...W36_BULLETS]);
    const box = screen.getByRole('heading', { level: 3, name: 'Free Trial' }).nextElementSibling as HTMLElement;
    expect(within(box).getAllByRole('listitem').map((li) => li.textContent)).toEqual(W36_BULLETS);
    expect(within(box).getByText('Receipt Automation:')).toHaveClass('font-semibold');
    expect(within(box).getByText('Bookkeeping Service:')).toHaveClass('font-semibold');
  });

  it('Billing: the sentences before it kept, then W38', () => {
    renderTerms();
    expect(subTexts('Billing')).toEqual([`${BILLING_KEPT} ${W38}`]);
  });

  it('Cancellation: W39 (the intro, two items, the closing paragraph)', () => {
    renderTerms();
    expect(subTexts('Cancellation')).toEqual([W39_INTRO, ...W39_ITEMS, W39_END]);
    const box = screen.getByRole('heading', { level: 3, name: 'Cancellation' }).nextElementSibling as HTMLElement;
    expect(within(box).getAllByRole('listitem').map((li) => li.textContent)).toEqual(W39_ITEMS);
  });

  it('today\'s replaced words are gone', () => {
    renderTerms();
    const t = document.body.textContent ?? '';
    for (const gone of [
      'app.ai-bookkeeping.ai/subscription',
      'paid subscription plans (Starter, Growth, Pro)',
      'No credit card is required to start the trial',
      'New accounts receive a free trial',
      'All prices are in Canadian dollars (CAD) and exclusive of applicable taxes.',
      'through the billing portal in Settings',
    ]) {
      expect(t).not.toContain(gone);
    }
  });

  it('the neighbouring sub-section is untouched (Price Changes)', () => {
    renderTerms();
    expect(subTexts('Price Changes')).toEqual([
      "We may change subscription prices. We will provide at least 30 days' notice of any price increase via email. Your continued use of the service after the price change takes effect constitutes acceptance of the new price.",
    ]);
  });

  it('the effective date line', () => {
    renderTerms();
    expect(screen.getByText(/^Effective date:/).textContent).toBe(EFFECTIVE);
  });
});

// ── The landing page's FAQ (LandingPage.tsx:240, AM-260) ─────────────────────
describe('W46: the landing FAQ', () => {
  // Every answer, opened one at a time (answers render only when opened).
  const landingAnswers = () => {
    render(
      <MemoryRouter initialEntries={['/']}>
        <LandingPage />
      </MemoryRouter>,
    );
    const faq = document.getElementById('faq') as HTMLElement;
    const out: Record<string, string> = {};
    for (const b of within(faq).getAllByRole('button')) {
      fireEvent.click(b);
      out[b.textContent?.replace(/[+–]$/, '') ?? ''] = (b.nextElementSibling as HTMLElement | null)?.textContent ?? '';
    }
    return out;
  };

  it('"Is a credit card required for the trial?": today\'s answer, then W46 at its end', () => {
    const a = landingAnswers();
    expect(a['Is a credit card required for the trial?']).toBe(`${LANDING_TODAY} ${W46}`);
  });

  it('W46 is in no other answer', () => {
    const a = landingAnswers();
    const carrying = Object.entries(a).filter(([, t]) => t.includes(W46)).map(([q]) => q);
    expect(carrying).toEqual(['Is a credit card required for the trial?']);
    expect(Object.keys(a).length).toBeGreaterThan(3);
  });
});

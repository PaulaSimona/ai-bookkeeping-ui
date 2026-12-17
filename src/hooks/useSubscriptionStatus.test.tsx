// The status answer's parsing, the date rule, and the approved words (S98 G15
// B6b): every [B6] string verbatim, OD-1 equal to the backend's sentence, the
// FAQ's four answers (W43, W45, W45b, W45c), and (S98 G15 B6c) each [B7]
// string exactly where approved and nowhere else in the shipped source.
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { FAQ } from '@/views/faq';
import { body, STATE, without } from '@/test/subscriptionFixtures';
import {
  isStoppedWithCard,
  parseSubscriptionStatus,
  SUB_TEXT,
  utcDateOf,
} from './useSubscriptionStatus';

describe('parseSubscriptionStatus: only a known status is an answer', () => {
  it.each(['none', 'trialing', 'active', 'past_due', 'paused', 'unpaid', 'incomplete', 'ended'])('%s', (status) => {
    expect(parseSubscriptionStatus(body({ status }))?.status).toBe(status);
  });
  it.each([
    ['an unknown word', body({ status: 'something_new' })],
    ['no status', without(body(), 'status')],
    ['a number', body({ status: 3 })],
    ['null', null],
    ['a list', []],
    ['a string', 'active'],
  ])('%s → unknown (null)', (_l, b) => {
    expect(parseSubscriptionStatus(b)).toBeNull();
  });
  it('has_access: a boolean is kept; absent or not a boolean stays absent', () => {
    expect(parseSubscriptionStatus(body({ has_access: false }))?.has_access).toBe(false);
    expect(parseSubscriptionStatus(without(body(), 'has_access'))).not.toHaveProperty('has_access');
    expect(parseSubscriptionStatus(body({ has_access: 'true' }))).not.toHaveProperty('has_access');
  });
  // AM-266 (2), (3): every stopped status needs has_access === true and no
  // complimentary grant (was: unpaid and incomplete whatever has_access said).
  it('isStoppedWithCard: paused, unpaid, incomplete only with has_access true and not complimentary', () => {
    const p = (b: Record<string, unknown>) => isStoppedWithCard(parseSubscriptionStatus(b));
    for (const s of ['paused', 'unpaid', 'incomplete']) {
      expect(p(STATE[s])).toBe(true);
      expect(p({ ...STATE[s], has_access: false })).toBe(false);
      expect(p(without(STATE[s], 'has_access'))).toBe(false);
      expect(p({ ...STATE[s], complimentary: true })).toBe(false);
    }
    for (const s of ['none', 'trialing', 'active', 'past_due', 'ended']) expect(p(STATE[s])).toBe(false);
  });
});

describe('utcDateOf (R10)', () => {
  const savedTz = process.env.TZ;
  afterEach(() => {
    process.env.TZ = savedTz;
  });
  it('writes the UTC calendar date as the texts do', () => {
    expect(utcDateOf('2026-12-31T20:00:00Z')).toBe('31 December 2026');
  });
  it('null, empty or unreadable: no date (never "Invalid Date" or "NaN")', () => {
    expect(utcDateOf(null)).toBeNull();
    expect(utcDateOf(undefined)).toBeNull();
    expect(utcDateOf('')).toBeNull();
    expect(utcDateOf('not a date')).toBeNull();
  });
  it.each([
    ['America/Vancouver', '2027-01-01T03:00:00Z', 31, '1 January 2027'],
    ['Asia/Tokyo', '2026-12-31T20:00:00Z', 1, '31 December 2026'],
  ])('%s: %s', (tz, iso, localDay, expected) => {
    process.env.TZ = tz;
    expect(new Date(iso).getDate()).toBe(localDay); // the local day really differs
    expect(utcDateOf(iso)).toBe(expected);
  });
});

describe('the approved words, character for character', () => {
  it('OD-1 equals the backend\'s TRIAL_ENDED_SENTENCE (accounting/quotas.py at fb03921 :98-100)', () => {
    // Copied from the backend file at fb039218a235ac81591ff7fcb13557b7458fa403.
    const BACKEND_TRIAL_ENDED_SENTENCE = 'Your trial has ended. Add a card to continue; your documents are kept.';
    expect(SUB_TEXT.od1).toBe(BACKEND_TRIAL_ENDED_SENTENCE);
  });

  it('every [B6] sentence and button', () => {
    expect(SUB_TEXT.w1('31 December 2026')).toBe('Free trial: ends on 31 December 2026. Your plan starts then if a card is on file.');
    expect(SUB_TEXT.w2('31 December 2026')).toBe('Free trial: ends on 31 December 2026. The plan starts then if the owner has a card on file.');
    expect(SUB_TEXT.w4).toBe('The free trial has ended. The documents are kept; the owner can add a card to continue.');
    expect(SUB_TEXT.w5).toBe('A payment did not go through, so new documents are not being processed. Your documents are kept. Update your card to continue.');
    expect(SUB_TEXT.w6).toBe('A payment did not go through, so new documents are not being processed. The documents are kept; the owner can update the card.');
    expect(SUB_TEXT.w7).toBe('Your last payment did not go through. The service is still running; please update your card.');
    expect(SUB_TEXT.w11).toBe('Your free trial has been used. Your plan starts today and is charged today.');
    expect(SUB_TEXT.w13Date('31 December 2026')).toBe('Free trial ends on 31 December 2026.');
    expect(SUB_TEXT.w13NoDate).toBe('You are in your free trial.');
    expect(SUB_TEXT.w14).toBe('A smaller plan chosen during the trial starts when the trial ends.');
    expect(SUB_TEXT.w15).toBe('A larger plan starts as soon as its payment goes through. A smaller plan starts at your next billing date.');
    expect(SUB_TEXT.w16('Starter')).toBe('Waiting for payment. Your Starter plan stays in place until the payment goes through.');
    expect(SUB_TEXT.w17('31 January 2027')).toBe('Your plan ends on 31 January 2027 and will not renew.');
    expect(SUB_TEXT.w21).toBe('Your Bookkeeping Service is switched off. Please contact support and we will help you.');
    expect(SUB_TEXT.w22).toBe('Your Bookkeeping Service access is provided by AI Bookkeeping. No plan is needed.');
    expect(SUB_TEXT.w23).toBe('Only the business owner can change the plan or billing.');
    expect(SUB_TEXT.w24Server).toBe('Cancel the account deletion first.');
    expect(SUB_TEXT.w24Where).toBe('You can do this in Settings → Security.');
    expect(SUB_TEXT.w25).toBe('We could not load your plan.');
    expect(SUB_TEXT.w27).toBe('A change can take a minute to show here.');
    expect(SUB_TEXT.w28).toBe('Your plan could not be started right now. Reload the page to see your current plan.');
    expect(SUB_TEXT.w29).toBe('Your Receipt Automation plan will be set to end when your paid Bookkeeping Service plan starts. You can check it in Settings → Subscription → Manage billing.');
    expect(SUB_TEXT.w33).toBe('Kept. It will be processed once your plan is running.');
    expect(SUB_TEXT.w34).toBe('Setting up your Bookkeeping Service… This takes a few seconds.');
    expect(SUB_TEXT.w35).toBe('Your payment did not go through, so your plan has not started. Go to the plans page to update your card.');
    expect([
      SUB_TEXT.manageBilling, SUB_TEXT.addCardResume, SUB_TEXT.updateCard, SUB_TEXT.changePlan,
      SUB_TEXT.currentPlan, SUB_TEXT.subscribe, SUB_TEXT.tryAgain, SUB_TEXT.checkAgain, SUB_TEXT.goToPlans,
    ]).toEqual([
      'Manage billing', 'Add a card and resume', 'Update card', 'Change plan',
      'Current plan', 'Subscribe', 'Try again', 'Check again', 'Go to plans',
    ]);
  });
});

// The FAQ writes every answer into its FAQPage structured data.
const faqAnswers = (): Record<string, string> => {
  render(
    <MemoryRouter>
      <FAQ />
    </MemoryRouter>,
  );
  const ld = document.getElementById('ld-faq');
  const data = JSON.parse(ld?.textContent ?? '{}') as {
    mainEntity: Array<{ name: string; acceptedAnswer: { text: string } }>;
  };
  return Object.fromEntries(data.mainEntity.map((q) => [q.name, q.acceptedAnswer.text]));
};

describe('the FAQ (R11): W43, W45, W45b, W45c', () => {
  it('the four answers, verbatim', () => {
    const a = faqAnswers();
    expect(a['Can I upgrade or downgrade my plan?']).toBe(
      "Yes. Receipt Automation plans are changed on the Subscription page; a new plan's document allowance starts at your next billing date. Bookkeeping Service plans are changed in the billing portal: a larger plan starts as soon as its payment goes through, a smaller one at your next billing date, or when your free trial ends.",
    );
    expect(a['How do I cancel my subscription?']).toBe(
      'Receipt Automation: go to Settings → Subscription → Manage billing. Bookkeeping Service: open its plans page (Settings → Manage subscription) and choose Open billing portal. Your access continues until the end of your current billing period, or of your free trial. There are no cancellation fees.',
    );
    expect(a['Do you offer refunds?']).toBe(
      'No. Payments are not refunded for unused parts of a billing period, as our Terms of Service say. If you think a charge is wrong, contact us at support@ai-bookkeeping.ai.',
    );
    expect(a['Are prices in Canadian dollars?']).toBe(
      'Customers in Canada pay in Canadian dollars (CAD) and customers in the United States in US dollars (USD). Prices exclude taxes.',
    );
  });

  // S98 G15 B6c (pre-ruled change): W41, W42 and W44 are in the FAQ now.
  it('the [B7] answers W41, W42, W44, verbatim and where approved', () => {
    const a = faqAnswers();
    expect(a['Is there a free trial?']).toBe(
      'Yes. Receipt Automation: 5 documents included, no credit card required. Bookkeeping Service: a 15-day free trial with no credit card needed; if no card is added by the end, the service pauses and nothing is charged or deleted. Paid plans are billed monthly and you can cancel at any time.',
    );
    const questions = Object.keys(a);
    expect(questions.indexOf('What happens when my free trial ends?')).toBe(questions.indexOf('Is there a free trial?') + 1);
    expect(a['What happens when my free trial ends?']).toBe(
      'If a card is on file, your plan starts and the first monthly charge is made that day. If not, the service pauses: nothing is charged and nothing is deleted. You can still view and export your books. New documents are kept and processed once you add a card and resume your plan in the billing portal.',
    );
    expect(a['What happens to my data if I cancel or delete my account?']).toContain(
      'so download your reports before it ends. ' + 'A trial that ends without a card is paused, not ended: your screens and exports stay available.' + ' Deleting a document',
    );
    // Today's W41 sentence is gone.
    expect(Object.values(a).join('\n')).not.toContain('Bookkeeping Service: a 15-day free trial. Paid plans');
  });
});

// Every shipped source file (tests excluded: they name the strings to forbid).
const SOURCES = import.meta.glob(['/src/**/*.{ts,tsx}', '!/src/**/*.test.{ts,tsx}'], {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>;

// Distinctive words of each [B7] item (W12's new line, W36–W42, W44, W46) and
// the one source file approved to carry them (S98 G15 B6c, pre-ruled change).
// JSX wraps text across lines, so whitespace is
// collapsed before searching (AM-278 (1)).
const B7_PLACES: Array<[string, string]> = [
  ['no card needed · cancel anytime', '/src/pages/accounting/AdvancedPlans.tsx'], // W12 [B7]
  ['each business can have one free trial of 15 days', '/src/views/legal/TermsOfService.tsx'], // W36
  ['If no card is on file when the trial ends, the service pauses', '/src/views/legal/TermsOfService.tsx'], // W36
  ['AI Bookkeeping offers two products, each with Starter, Growth and Pro plans', '/src/views/legal/TermsOfService.tsx'], // W37
  ['Customers in Canada are charged in Canadian dollars', '/src/views/legal/TermsOfService.tsx'], // W38
  ['A paused Bookkeeping Service can be cancelled there too', '/src/views/legal/TermsOfService.tsx'], // W39
  ['a 15-day free trial with no credit card needed', '/src/views/faq/index.tsx'], // W41
  ['A trial that ends without a card is paused, not ended', '/src/views/faq/index.tsx'], // W42
  ['What happens when my free trial ends?', '/src/views/faq/index.tsx'], // W44
  ['After 15 days the service pauses until you add a card', '/src/pages/LandingPage.tsx'], // W46
];

const flat = (src: string) => src.replace(/\s+/g, ' ');

describe('each [B7] string appears exactly where approved and nowhere else', () => {
  it('the source scan reads the shipped files', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(100);
    expect(Object.keys(SOURCES).some((p) => p.endsWith('/src/hooks/useSubscriptionStatus.ts'))).toBe(true);
    expect(Object.keys(SOURCES).some((p) => p.endsWith('.test.tsx'))).toBe(false);
  });
  it.each(B7_PLACES)('"%s": only in %s, once', (s, file) => {
    const hits = Object.entries(SOURCES).filter(([, src]) => flat(src).includes(s)).map(([p]) => p);
    expect(hits).toEqual([file]);
    expect(flat(SOURCES[file]).split(s).length - 1).toBe(1);
  });
});

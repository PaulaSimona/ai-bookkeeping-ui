// CON-14d (AM-526, AM-527 B, AM-535 S-1): the "*" and its note where a
// customer compares what a plan contains, shown only while construction is
// for sale. Each state is chosen by the page's own parameter
// (constructionForSale), never by editing the constant.
//
// Not for sale: the landing page and /pricing are today's, byte for byte. The
// snapshot file next to this one was written by THIS test on origin/main
// 6547b81 (before CON-14d). The plans page has its own byte-for-byte snapshot
// (AdvancedPlans.con14c.test.tsx).
//
// For sale: the test walks every tick-list item and every table cell of the
// three pages. Each promise of staff review there carries a "*", with the note
// directly under its own list or table, and the "*"s stand exactly at the
// places of AM-527 B. Invented fixtures only.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { makeStore } from '@/store/store';
import { setInProgress, setUser } from '@/store/features/authSlice';
import { ok, renderWithStatus, serveGet, STATE, STATUS_URL, statusCalls } from '@/test/subscriptionFixtures';
import { LandingPage } from '@/pages/LandingPage';
import { Pricing } from '@/views/pricing';
import { AdvancedPlans } from '@/pages/accounting/AdvancedPlans';
import * as sale from '@/constants/constructionSale';
import { CONSTRUCTION_FOR_SALE as passedOn } from '@/pages/accounting/ConstructionCard';

vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
const get = api.get as unknown as Mock;

// AM-527 B, typed here again on purpose.
const NOTE = '* With the construction module, review is arranged separately.';
const SENTENCE = 'With the construction module, review is arranged separately.';
const HUMAN_ANSWER =
  'Yes, on the Bookkeeping Service. Trained reviewers on our staff work the review queue. You never see that queue, and you are never asked to resolve an entry yourself.';
const STARRED = {
  landing: ['Human reviewer resolves anything the AI cannot settle*', 'Trained reviewers on our staff*'],
  pricing: ['Human bookkeeper review included*'],
  plans: ['Trained reviewers on our staff*'],
};
// A promise of staff review, as the three pages word it.
const PROMISE = /\bstaff\b|\breviewers?\b|bookkeeper review/i;

beforeEach(() => {
  get.mockReset();
  localStorage.clear();
  sessionStorage.clear();
});

const publicPage = (page: 'landing' | 'pricing', forSale?: boolean) => {
  const store = makeStore();
  store.dispatch(setUser(null));
  store.dispatch(setInProgress(false));
  const props = forSale === undefined ? {} : { constructionForSale: forSale };
  const ui = page === 'landing' ? <LandingPage {...props} /> : <Pricing {...props} />;
  return render(
    <Provider store={store}>
      <MemoryRouter initialEntries={[page === 'landing' ? '/' : '/pricing']}>
        <Routes>
          <Route path="*" element={ui} />
        </Routes>
      </MemoryRouter>
    </Provider>,
  );
};

const markupOf = (page: 'landing' | 'pricing', forSale?: boolean) => {
  const view = publicPage(page, forSale);
  const markup = view.container.innerHTML;
  view.unmount();
  return markup;
};

const plansPage = async (forSale: boolean) => {
  serveGet(get, { [STATUS_URL]: ok(STATE.active) });
  const view = renderWithStatus(<AdvancedPlans constructionForSale={forSale} />, { path: '/accounting/subscription', role: 'owner' });
  await waitFor(() => expect(statusCalls(get)).toBe(1));
  await act(async () => {});
  return view;
};

// Every tick-list item and every table cell: <li>, <td>, <th>, and the
// landing page's tick rows (a ✓ followed by the words).
const walk = (root: HTMLElement): HTMLElement[] => {
  const ticks = Array.from(root.querySelectorAll('span[aria-hidden="true"]'))
    .filter((s) => s.textContent?.trim() === '✓')
    .map((s) => s.parentElement as HTMLElement);
  // In the order a reader meets them.
  return [...Array.from(root.querySelectorAll<HTMLElement>('li, td, th')), ...ticks].sort((x, y) =>
    x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1,
  );
};
const wordsOf = (el: HTMLElement) => (el.textContent ?? '').replace(/✓/g, '').trim();
const containerOf = (el: HTMLElement) => (el.closest('table, ul, ol') as HTMLElement | null) ?? (el.parentElement as HTMLElement);
// The note directly under a list or table: the list's own last line, the
// element right after it, or right after the box that holds the table.
const noteUnder = (container: HTMLElement): HTMLElement | null => {
  const candidates = [container.lastElementChild, container.nextElementSibling, container.parentElement?.nextElementSibling];
  return (candidates.find((c) => c?.textContent === NOTE) as HTMLElement | undefined) ?? null;
};

const starsOf = (root: HTMLElement) => {
  const items = walk(root);
  const promises = items.filter((el) => PROMISE.test(wordsOf(el)));
  return { items, promises, starred: items.filter((el) => wordsOf(el).endsWith('*')).map(wordsOf) };
};

describe('DENY, not for sale: the three pages are today\'s', () => {
  it('the switch is on since the release (CON-REL); the card passes on the one switch', () => {
    expect(sale.CONSTRUCTION_FOR_SALE).toBe(true);
    expect(passedOn).toBe(sale.CONSTRUCTION_FOR_SALE);
  });

  it('the switch\'s file imports nothing, so the public pages load no signed-in machinery through it', () => {
    const src = readFileSync(join(process.cwd(), 'src/constants/constructionSale.ts'), 'utf8');
    expect(src).not.toMatch(/^\s*import\s|\sfrom\s+['"]|\brequire\(|\bimport\(/m);
    expect(src).toMatch(/^export const CONSTRUCTION_FOR_SALE = true;$/m);
  });

  for (const page of ['landing', 'pricing'] as const) {
    it(`${page}: byte for byte as before the sale, by the parameter; the default is the page for sale`, () => {
      const off = markupOf(page, false);
      expect(off).toMatchSnapshot();
      const on = markupOf(page, true);
      expect(markupOf(page)).toBe(on);
      expect(on).not.toBe(off);
    });

    it(`${page}: no "*", no note, no new word "construction"`, () => {
      publicPage(page, false);
      const text = document.body.textContent ?? '';
      expect(text).not.toContain('*');
      expect(text).not.toContain(SENTENCE);
      expect(text.match(/construction/gi) ?? []).toHaveLength(0);
    });
  }

  it('landing: the answer to "Is a human involved?" is today\'s', () => {
    publicPage('landing', false);
    fireEvent.click(screen.getByRole('button', { name: 'Is a human involved?' }));
    expect(screen.getByText(HUMAN_ANSWER)).toBeInTheDocument();
  });

  it('the plans page: no "*", no note', async () => {
    await plansPage(false);
    const text = document.body.textContent ?? '';
    expect(text).not.toContain('*');
    expect(text).not.toContain(SENTENCE);
  });
});

describe('for sale: no promise of staff review without its note', () => {
  const check = (root: HTMLElement, expected: string[]) => {
    const { items, promises, starred } = starsOf(root);
    expect(items.length).toBeGreaterThan(0);
    // Every promise found in a list or a table carries its "*" …
    for (const el of promises) expect(wordsOf(el)).toMatch(/\*$/);
    // … the "*"s are exactly the places of AM-527 B …
    expect(starred).toEqual(expected);
    // … and each list or table with a "*" has the note directly under it,
    // readable by a screen reader.
    const containers = new Set(items.filter((el) => wordsOf(el).endsWith('*')).map(containerOf));
    for (const c of containers) {
      const note = noteUnder(c);
      expect(note).not.toBeNull();
      expect(note!.closest('[aria-hidden="true"]')).toBeNull();
    }
    // One note per such list or table, and no other.
    const notes = Array.from(root.querySelectorAll('p')).filter((p) => p.textContent === NOTE);
    expect(notes).toHaveLength(containers.size);
    // No "*" anywhere else on the page.
    expect((root.textContent ?? '').split('*').length - 1).toBe(expected.length + notes.length);
  };

  it('landing: the plan box and the comparison', () => {
    publicPage('landing', true);
    check(document.body, STARRED.landing);
  });

  it('pricing: the Bookkeeping Service list', () => {
    publicPage('pricing', true);
    check(document.body, STARRED.pricing);
  });

  it('the plans page: the comparison table', async () => {
    await plansPage(true);
    check(document.body, STARRED.plans);
  });

  it('landing: the answer to "Is a human involved?" ends with the sentence, no "*"; the other answers are today\'s', () => {
    publicPage('landing', true);
    fireEvent.click(screen.getByRole('button', { name: 'Is a human involved?' }));
    expect(screen.getByText(`${HUMAN_ANSWER} ${SENTENCE}`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: "What happens if the AI isn't sure?" }));
    expect(document.body.textContent).not.toContain(`regardless of confidence. ${SENTENCE}`);
  });

  it('the notes are small and readable: their colours, never a light grey', () => {
    publicPage('landing', true);
    const [box, table] = Array.from(document.querySelectorAll('p')).filter((p) => p.textContent === NOTE);
    expect(box.style.color).toBe('rgb(199, 203, 216)'); // #C7CBD8 on #111827: 11.6:1
    expect(table.style.color).toBe('rgb(75, 85, 99)'); // #4B5563 on #F9FAFB: 7.2:1
    cleanup();
    publicPage('pricing', true);
    const note = within(document.body).getByText(NOTE);
    expect(note.className).toContain('text-gray-600'); // #4B5563 on #F9FAFB: 7.2:1
  });
});

describe('the card, for sale (AM-527 D)', () => {
  it('the new price and what it includes; "250" and "1,000" nowhere on the card', async () => {
    await plansPage(true);
    const card = screen.getByTestId('plan-construction');
    expect(within(card).getByText('$1,500 CAD/USD set-up, then $399 CAD/USD per month, plus applicable taxes')).toBeInTheDocument();
    expect(
      within(card).getByText(
        'Includes the Bookkeeping Service with 500 documents a month. Your books also need a reviewer: your own person, or our staff for an extra fee. We go over it in the demo.',
      ),
    ).toBeInTheDocument();
    const text = card.textContent ?? '';
    expect(text).not.toContain('250');
    expect(text).not.toContain('1,000');
    expect(text).not.toContain('Each extra 500 documents');
  });
});

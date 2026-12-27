// CON-1 screens, commit 3: the two paragraphs about the people who work for a
// construction business, character for character, in the words of AM-482 B 8
// (true on the day they go out: no hours are recorded before CON-6; restated
// from the words Paula approved in the build tab on 2026-12-27), and in their
// places: Section 3 right after
// "Financial records you upload or connect" and its list (its first sentence
// bold); Section 9 as its new last bullet. Nothing else of these sections
// moves.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { PrivacyPolicy } from './PrivacyPolicy';

const PEOPLE =
  'People who work for you. If you use the construction tools, you may enter the names, phone numbers and e-mail addresses of your crew members and office staff, and the hourly cost you set for each crew member. You decide what to enter. We use it only to run those tools for you.';
const PEOPLE_BOLD = 'People who work for you.';
const REMOVE =
  "You can remove a crew member's details at any time. Their past hourly costs stay in your records without their name.";

const renderPolicy = () =>
  render(
    <MemoryRouter>
      <PrivacyPolicy />
    </MemoryRouter>,
  );
const sectionOf = (title: string): HTMLElement =>
  screen.getByRole('heading', { level: 2, name: title }).closest('section') as HTMLElement;
const texts = (els: Iterable<Element>) => Array.from(els).map((e) => e.textContent);

describe('CON-1 commit 3: Section 3, people who work for you', () => {
  it('stands right after "Financial records you upload or connect" and its list, word for word, its first sentence bold', () => {
    renderPolicy();
    const section = sectionOf('3. Information we collect');
    const records = Array.from(section.querySelectorAll('p')).find((p) =>
      p.textContent?.startsWith('Financial records you upload or connect.'),
    )!;
    const list = records.nextElementSibling!;
    expect(list.tagName).toBe('UL');
    const people = list.nextElementSibling as HTMLElement;
    expect(people.tagName).toBe('P');
    expect(people.textContent).toBe(PEOPLE);
    expect(people.firstElementChild?.tagName).toBe('STRONG');
    expect(people.firstElementChild?.textContent).toBe(PEOPLE_BOLD);
    expect(people.querySelectorAll('strong')).toHaveLength(1);
    // Once on the page.
    expect(document.body.textContent?.split(PEOPLE)).toHaveLength(2);
  });

  it('keeps the other paragraphs of Section 3 in their order', () => {
    renderPolicy();
    const bold = texts(sectionOf('3. Information we collect').querySelectorAll('p > strong:first-child'));
    expect(bold).toEqual([
      'Account information.',
      'Financial records you upload or connect.',
      'People who work for you.',
      'Bank connection information.',
      'Payment information.',
      'Service and technical information.',
    ]);
  });
});

describe('CON-1 commit 3: Section 9, removing a crew member', () => {
  it('is the new last bullet of Section 9, word for word; the five before it stay', () => {
    renderPolicy();
    const items = sectionOf('9. Data retention and deletion').querySelectorAll('li');
    expect(items).toHaveLength(6);
    expect(items[5].textContent).toBe(REMOVE);
    expect(items[0].textContent).toBe('We retain your information while your account is active, so the service can do its job.');
    expect(items[4].textContent).toBe('You may request erasure of your personal information at any time by contacting support@ai-bookkeeping.ai.');
    expect(document.body.textContent?.split(REMOVE)).toHaveLength(2);
  });
});

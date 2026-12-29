// CON-14d (AM-527 C, AM-530): the Terms say who reviews documents. Section 6,
// "Human Review": three short paragraphs, each product's name in bold as
// elsewhere on the page; the effective date of the change. Not behind the
// sale's switch. The words are the Manager's (AM-527 C), approved by Paula
// (AM-530 1), typed here again on purpose.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { TermsOfService } from './TermsOfService';

const PARAGRAPHS = [
  ['Receipt Automation:', ' our staff do not review your financial documents as part of normal service. In limited cases (e.g., investigating reported errors or legal requests), authorized Time2Win Inc. personnel may review relevant content.'],
  ['Bookkeeping Service:', ' human review is part of the service. Reviewers on our staff open your documents and records to check larger amounts and entries the system is not sure about before they go into your books.'],
  ['Construction module:', ' who reviews your books is agreed with you separately, in writing. It is our staff, or a person you choose. A person you choose gets access to your books only.'],
];
// If the page goes live on another day, the Manager says the day: this one
// line and the date in TermsOfService.tsx move together (AM-530 2).
const EFFECTIVE = 'Effective date: December 30, 2026 · Time2Win Inc.';

beforeEach(() => {
  render(
    <MemoryRouter>
      <TermsOfService />
    </MemoryRouter>,
  );
});

const section = () => screen.getByRole('heading', { name: 'Human Review' }).parentElement as HTMLElement;

describe('the Terms: Human Review', () => {
  it('three paragraphs, word for word, in order, each one visible', () => {
    const ps = Array.from(section().querySelectorAll('p'));
    expect(ps.map((p) => p.textContent)).toEqual(PARAGRAPHS.map(([a, b]) => a + b));
    // AM-536 A 2: words that are there but hidden are not said.
    for (const p of ps) expect(p).toBeVisible();
  });

  it("each product's name in bold, as elsewhere on the page", () => {
    const ps = Array.from(section().querySelectorAll('p'));
    ps.forEach((p, i) => {
      const bold = p.firstElementChild as HTMLElement;
      expect(bold.tagName).toBe('SPAN');
      expect(bold.textContent).toBe(PARAGRAPHS[i][0]);
      expect(bold.className).toBe('font-semibold text-gray-800');
    });
  });

  it("today's wrong sentence is gone from the whole page", () => {
    expect(document.body.textContent).not.toContain('We do not have human staff review');
  });

  it('the effective date of the change', () => {
    expect(screen.getByText(/^Effective date:/).textContent).toBe(EFFECTIVE);
  });
});

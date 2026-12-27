// S98 G61b, commit 1: under 768 px every field has 16 px text (src/index.css),
// so a select is wider than before. The supplier select is as wide as its
// longest supplier name; with 16 px text a long name made it wider than a
// 375-px phone and the page scrolled sideways (MEASURED: 54 px). Under 768 px,
// screen only, its label may not grow past the row: the select then fits.
// jsdom has no layout, so the class contract is pinned here; the width was
// measured in a real browser for the report.
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DocumentFilters } from './DocumentFilters';

const LONG = { id: 'c0c0c0c0-0000-4000-8000-000000000003', name: 'Cedar Street Dental Professional Corporation' };

describe('G61b: the supplier filter fits a phone', () => {
  it('its label cannot grow past the row under 768 px (screen only), and keeps its shape from 768 px up', () => {
    render(
      <DocumentFilters filters={{}} suppliers={[LONG]} onChange={vi.fn()} onClear={vi.fn()} statusLabel={null} />,
    );
    const label = screen.getByRole('combobox', { name: 'Supplier' }).closest('label') as HTMLElement;

    expect(label).toHaveClass('not-print:max-md:min-w-0', 'not-print:max-md:max-w-full');
    // Nothing else changed on it: the classes of the other filter labels, plus the two phone classes.
    const others = screen.getByLabelText('Document date from').closest('label') as HTMLElement;
    expect(Array.from(label.classList).filter((c) => !c.startsWith('not-print:max-md:'))).toEqual(
      Array.from(others.classList),
    );
  });
});

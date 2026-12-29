// S98 G61b (R-12): under 768 px (screen only) the invoice table is at least
// 36rem wide and its card scrolls sideways, so "Total" can be reached on a
// phone. From 768 px up and on paper nothing changes: the wrapper classes are
// all `not-print:max-md:` and TableShell keeps its own minWidth-free root.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { InvoiceList } from './InvoiceList';

vi.mock('@/hooks/usePaginatedList', () => ({
  usePaginatedList: () => ({
    items: [],
    count: 0,
    page: 1,
    setPage: () => {},
    pageSize: 25,
    isLoading: false,
    error: null,
  }),
}));
vi.mock('@/hooks/useAccounts', () => ({ useOrgMe: () => ({ role: 'owner' }) }));
vi.mock('@/hooks/useSalesInvoices', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useSalesInvoices')>()),
  useCounterpartyOptions: () => ({ byId: {}, options: [], isLoading: false }),
}));

const tableRoot = () => {
  render(
    <MemoryRouter>
      <InvoiceList />
    </MemoryRouter>,
  );
  const header = screen.getByText('Total');
  const root = header.closest('.overflow-hidden') as HTMLElement | null;
  expect(root).not.toBeNull();
  return root as HTMLElement;
};

describe('G61b R-12: the invoice table scrolls sideways on a phone', () => {
  // CON-14c (widths of the four lists, restated as listed before writing):
  // the frame is TableShell's own phone frame, 42rem.
  it('under 768 px the table is at least 42rem wide inside its own sideways frame', () => {
    const root = tableRoot();
    const minW = root.firstElementChild as HTMLElement;
    expect(minW.className).toBe('not-print:max-md:min-w-[var(--t2-phone-floor)]');
    expect(minW.style.getPropertyValue('--t2-phone-floor')).toBe('42rem');
    expect(root.className).toBe('overflow-hidden not-print:max-md:overflow-x-auto');
  });

  it('from 768 px up nothing changes: TableShell has no minWidth of its own', () => {
    const root = tableRoot();
    expect(root.className).toBe('overflow-hidden not-print:max-md:overflow-x-auto');
    // No element of the table carries a min-width (G61b review R-9: true with
    // and without the inner wrapper that con1-setup's TableShell drops).
    expect(root.querySelector('[style*="min-width"]')).toBeNull();
  });
});

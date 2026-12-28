// CON-14c (AM-500): on a phone (under 768 px, on a screen) the Clients,
// Suppliers and Invoices lists slide sideways inside their own frame instead
// of laying columns over each other; from 768 px up, and on paper, the frame
// is today's `overflow-hidden` block and the inner div a plain block (its only
// style is a custom property, which lays out nothing). Projects keeps its own
// minWidth (52rem, every width): see projects/ProjectsPage.con14c.test.tsx.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { TableRow, TableShell, type T2Column } from '@/components/t2/TableShell';
import { Clients } from './Clients';
import { Suppliers } from './Suppliers';
import { InvoiceList } from './invoices/InvoiceList';

const FRAME = 'overflow-hidden not-print:max-md:overflow-x-auto';
const FLOOR = 'not-print:max-md:min-w-[var(--t2-phone-floor)]';
const LONG_NAME = 'Supercalifragilisticexpialidocious Renovations and Restorations Limited';

vi.mock('@/hooks/useCounterpartyBalances', () => ({
  useCounterpartyBalances: ({ archived }: { archived: boolean }) => ({
    summary: { balance: '0.00', aging: { current: '0.00', d31_60: '0.00', d61_90: '0.00', d90_plus: '0.00' } },
    items: archived
      ? []
      : [
          {
            id: 'cp-1',
            name: LONG_NAME,
            archived: false,
            contact_name: 'Pat Lee',
            email: 'pat@example.com',
            city: 'Toronto',
            payment_terms: 'net_30',
            balance: '10.00',
            aging: { current: '10.00', d31_60: '0.00', d61_90: '0.00', d90_plus: '0.00' },
            entry_count: 1,
            last_activity: null,
          },
        ],
    count: archived ? 0 : 1,
    page: 1,
    setPage: () => {},
    pageSize: 25,
    isLoading: false,
    error: null,
    refetch: () => {},
  }),
}));

vi.mock('@/hooks/usePaginatedList', () => ({
  usePaginatedList: () => ({
    items: [
      {
        id: 'inv-1',
        invoice_number: 7,
        kind: 'invoice',
        counterparty: 'cp-1',
        issue_date: '2026-12-01',
        due_date: '2026-12-31',
        status: 'sent',
        is_overdue: false,
        total: '10.00',
        currency: 'CAD',
      },
    ],
    count: 1,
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
  useCounterpartyOptions: () => ({
    byId: { 'cp-1': { id: 'cp-1', name: LONG_NAME } },
    options: [],
    isLoading: false,
  }),
}));

const COLUMNS: T2Column[] = [{ label: 'Name' }, { label: 'Amount', align: 'right' }];

// The table's outer div: the nearest ancestor of a header cell that holds the
// header row (TableShell's root).
const tableRoot = (header: string) => {
  const cell = screen.getByText(header);
  const root = cell.closest('.overflow-hidden') as HTMLElement | null;
  expect(root).not.toBeNull();
  return root as HTMLElement;
};

describe('CON-14c: TableShell phoneMinWidth', () => {
  it('draws a frame that scrolls only under 768 px (screen), holding one block at least that wide there', () => {
    const { container } = render(
      <TableShell columns={COLUMNS} phoneMinWidth="40rem">
        <TableRow columns={COLUMNS} cells={['Lumber', '$1.00']} />
      </TableShell>,
    );
    const outer = container.firstElementChild as HTMLElement;
    expect(outer.className).toBe(FRAME);
    expect(outer.children).toHaveLength(1);
    const inner = outer.children[0] as HTMLElement;
    expect(inner.className).toBe(FLOOR);
    expect(inner.style.getPropertyValue('--t2-phone-floor')).toBe('40rem');
    // No min-width of its own at any width: the floor is the class above,
    // which works only under 768 px on a screen.
    expect(inner.style.minWidth).toBe('');
    expect(container.querySelector('[style*="min-width"]')).toBeNull();
    expect(inner.children).toHaveLength(2);
    expect(inner.children[0].textContent).toBe('NameAmount');
    expect(inner.children[1].textContent).toBe('Lumber$1.00');
  });

  it('the empty text sits inside the same block', () => {
    const { container } = render(
      <TableShell columns={COLUMNS} phoneMinWidth="40rem" isEmpty empty="Nothing yet." />,
    );
    const inner = (container.firstElementChild as HTMLElement).children[0] as HTMLElement;
    expect(inner.children[1].textContent).toBe('Nothing yet.');
  });

  it('minWidth wins when both are given: the markup is minWidth\'s, as today', () => {
    const { container } = render(
      <TableShell columns={COLUMNS} minWidth="34rem" phoneMinWidth="40rem" isEmpty empty="Nothing yet." />,
    );
    const outer = container.firstElementChild as HTMLElement;
    expect(outer.className).toBe('overflow-x-auto');
    const inner = outer.children[0] as HTMLElement;
    expect(inner.style.minWidth).toBe('34rem');
    expect(inner.getAttribute('class')).toBeNull();
    expect(inner.style.getPropertyValue('--t2-phone-floor')).toBe('');
  });

  it('without either: one overflow-hidden div holding the header row, as today', () => {
    const { container } = render(<TableShell columns={COLUMNS} isEmpty empty="Nothing yet." />);
    const outer = container.firstElementChild as HTMLElement;
    expect(outer.className).toBe('overflow-hidden');
    expect(outer.children).toHaveLength(2);
    expect(outer.children[0].textContent).toBe('NameAmount');
    expect(container.innerHTML).not.toContain('t2-phone-floor');
  });
});

describe('CON-14c: Clients and Suppliers slide inside their frame on a phone', () => {
  for (const [label, Page, column] of [
    ['Clients', Clients, 'Client'],
    ['Suppliers', Suppliers, 'Supplier'],
  ] as const) {
    it(`${label}: the table is at least 56rem wide under 768 px, in its own frame`, () => {
      render(
        <MemoryRouter>
          <Page />
        </MemoryRouter>,
      );
      const root = tableRoot(column);
      expect(root.className).toBe(FRAME);
      const inner = root.firstElementChild as HTMLElement;
      expect(inner.className).toBe(FLOOR);
      expect(inner.style.getPropertyValue('--t2-phone-floor')).toBe('56rem');
      expect(root.querySelector('[style*="min-width"]')).toBeNull();
      // The row is inside the frame.
      expect(root.textContent).toContain(LONG_NAME);
    });
  }
});

describe('CON-14c: Invoices on a phone', () => {
  const renderList = () =>
    render(
      <MemoryRouter>
        <InvoiceList />
      </MemoryRouter>,
    );

  it('the table is at least 42rem wide under 768 px, in its own frame (one frame, no extra wrapper)', () => {
    renderList();
    const root = tableRoot('Total');
    expect(root.className).toBe(FRAME);
    const inner = root.firstElementChild as HTMLElement;
    expect(inner.className).toBe(FLOOR);
    expect(inner.style.getPropertyValue('--t2-phone-floor')).toBe('42rem');
    // The G61b wrappers are gone: the frame is the card's only child.
    expect(root.parentElement?.children).toHaveLength(1);
    expect(document.body.innerHTML).not.toContain('min-w-[36rem]');
  });

  it('a long customer name wraps inside its column on a phone, and is cut with … from 768 px up', () => {
    renderList();
    const name = screen.getByText(LONG_NAME);
    expect(name.tagName).toBe('SPAN');
    expect(name.className).toBe(
      'truncate not-print:max-md:whitespace-normal not-print:max-md:[overflow-wrap:anywhere]',
    );
  });

  it('under 768 px the header buttons go under the title when both do not fit', () => {
    renderList();
    const title = screen.getByRole('heading', { name: 'Invoices' });
    const wrap = title.closest('.not-print\\:max-md\\:\\[\\&\\>div\\]\\:flex-wrap') as HTMLElement | null;
    expect(wrap).not.toBeNull();
    expect((wrap as HTMLElement).className).toBe('not-print:max-md:[&>div]:flex-wrap');
    // Its only child is the page header, whose own row is the div that wraps.
    expect((wrap as HTMLElement).children).toHaveLength(1);
    expect((wrap as HTMLElement).firstElementChild?.tagName).toBe('DIV');
    expect((wrap as HTMLElement).firstElementChild?.contains(title)).toBe(true);
  });
});

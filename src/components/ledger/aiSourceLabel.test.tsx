// The "AI" label (S98 D16, R12): an entry the AI posted reads "AI" — not "Ai" —
// on every screen that names an entry's source, in both lanes, through the one
// label map (entrySourceLabel). Sites covered here: the account ledger table
// (owner page with no lane; staff page with lane="staff"), the entry drawer,
// and the accountant Ledger's row badge. The staff queue's site has its own
// file (views/internal/InternalQueue.aiSource.test.tsx).
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { type LedgerLine } from '@/hooks/useReports';
import { AccountantLedger } from '@/views/accountant/Ledger';
import { type AccountantLedgerRow } from '@/views/accountant/hooks/useAccountantLedger';
import { LedgerTable, type EntryState } from './LedgerTable';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => ({
    activeOrgId: '11111111-1111-4111-8111-111111111111',
    activeOrg: { org_name: 'Invented Birch Inc' },
    needsSelection: false,
  }),
}));
vi.mock('react-redux', () => ({ useSelector: () => 'user-1', useDispatch: () => vi.fn() }));
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));

const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;

const line = (over: Partial<LedgerLine>): LedgerLine =>
  ({
    entry_id: 'e-1',
    entry_number: 601,
    entry_date: '2026-03-02',
    description: 'Invented AI line',
    counterparty: null,
    source: 'ai',
    source_document_id: null,
    debit: '10.00',
    credit: null,
    running_balance: '10.00',
    ...over,
  }) as LedgerLine;

const LINES = [
  line({}),
  line({ entry_id: 'e-2', entry_number: 602, description: 'Invented second line', source: 'staff_correction' }),
];

const ROW = {
  id: 'e-1',
  entry_number: 601,
  entry_number_display: 'JE-0601',
  entry_date: '2026-03-02',
  description: 'Invented AI entry',
  source: 'ai',
  status: 'posted',
  needs_review: false,
  created_by: 'someone-else',
  voided_at: null,
  voided_by: null,
  void_reason: '',
  source_document_id: null,
  total_debits: '10.00',
  total_credits: '10.00',
  lines: [],
  display_status: 'posted',
  corrected_by: null,
  live_entry: { id: 'e-1', number: 'JE-0601' },
  chain_root: { id: 'e-1', number: 'JE-0601' },
  chain: [{ id: 'e-1', number: 'JE-0601', date: '2026-03-02', role: 'original', display_status: 'posted' }],
  chain_truncated: false,
} as unknown as AccountantLedgerRow;

const READY: EntryState = { kind: 'ready', row: ROW };

const renderTable = (lane?: 'customer' | 'staff') =>
  render(
    <LedgerTable
      lines={LINES}
      expandedId="e-1"
      onRowToggle={vi.fn()}
      entry={READY}
      readOnly
      count={2}
      first={1}
      last={2}
      hasPrevious={false}
      hasNext={false}
      onPrevious={vi.fn()}
      onNext={vi.fn()}
      documentUrl={() => null}
      lane={lane}
    />,
  );

// The Source cell of the line with this description (the fifth column).
const sourceCell = (description: string): HTMLElement => {
  const row = screen.getByText(description).closest('tr') as HTMLElement;
  return within(row).getAllByRole('cell')[4];
};
const drawerHeader = (): HTMLElement =>
  screen.getAllByText('JE-0601')[0].parentElement as HTMLElement;

beforeEach(() => {
  get.mockReset();
});

describe('"AI" — the account ledger table and the entry drawer', () => {
  it.each([undefined, 'customer', 'staff'] as const)('lane %s: the column and the drawer read "AI"', (lane) => {
    renderTable(lane);
    expect(sourceCell('Invented AI line')).toHaveTextContent(/^AI$/);
    expect(sourceCell('Invented AI line')).toHaveAttribute('title', 'AI');
    expect(within(drawerHeader()).getByText('AI')).toBeInTheDocument();
    expect(screen.queryByText('Ai')).not.toBeInTheDocument();
    expect(screen.queryByText('ai')).not.toBeInTheDocument();
  });

  it('a staff correction still reads "Correction" in the customer lane', () => {
    renderTable();
    expect(sourceCell('Invented second line')).toHaveTextContent(/^Correction$/);
    expect(screen.queryByText(/staff/i)).not.toBeInTheDocument();
  });

  it('and "Staff correction" in the staff lane', () => {
    renderTable('staff');
    expect(sourceCell('Invented second line')).toHaveTextContent(/^Staff correction$/);
  });
});

describe('"AI" — the accountant Ledger row badge', () => {
  const page = (results: unknown[]) => ({
    status: 200,
    data: { count: results.length, next: null, previous: null, results },
  });

  it('an AI entry reads "AI"; a staff correction reads "Correction"', async () => {
    const staffRow = {
      ...ROW, id: 'e-2', entry_number: 602, entry_number_display: 'JE-0602',
      description: 'Invented staff entry', source: 'staff_correction',
      live_entry: { id: 'e-2', number: 'JE-0602' }, chain_root: { id: 'e-2', number: 'JE-0602' }, chain: [],
    };
    get.mockImplementation(async (url) =>
      url === '/api/accounting/entries/' ? page([ROW, staffRow]) : page([]),
    );
    render(
      <MemoryRouter>
        <AccountantLedger />
      </MemoryRouter>,
    );

    const aiRow = (await screen.findByText('Invented AI entry')).parentElement as HTMLElement;
    expect(within(aiRow).getByText('AI')).toBeInTheDocument();
    const correctionRow = screen.getByText('Invented staff entry').parentElement as HTMLElement;
    expect(within(correctionRow).getByText('Correction')).toBeInTheDocument();
    expect(screen.queryByText('Ai')).not.toBeInTheDocument();
    expect(screen.queryByText(/staff correction/i)).not.toBeInTheDocument();
  });
});

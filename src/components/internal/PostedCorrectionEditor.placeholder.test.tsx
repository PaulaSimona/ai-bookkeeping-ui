// PostedCorrectionEditor (S98 D16): the Reason field says where the reason
// goes — the audit log, not the client. Nothing else in the editor changed.
import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { PostedCorrectionEditor } from './PostedCorrectionEditor';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;

const ORG = '11111111-1111-4111-8111-111111111111';
const ENTRY_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

const account = (code: string, name: string, type: string) => ({
  id: `acc-${code}`, org_id: ORG, code, name, type, normal_balance: 'debit', is_active: true,
  parent_account_id: null, parent_account_code: null, full_name: `${code} — ${name}`,
  has_posted_lines: false, children: [],
});

const entryLine = (id: string, code: string, name: string, debit: string | null, credit: string | null, order: number) => ({
  id, account_id: `acc-${code}`, account_code: code, account_name: name, debit, credit,
  description: '', tax_code: '', line_order: order, reverses_line_id: null,
});

const ENTRY = {
  id: ENTRY_ID,
  entry_number: 12,
  entry_number_display: 'JE-0012',
  entry_date: '2026-09-30',
  description: 'Invented September rent',
  source: 'ai',
  status: 'posted',
  created_by: 'agent',
  total_debits: '100.00',
  total_credits: '100.00',
  corrects_entry_id: null,
  corrects_entry_number_display: null,
  lines: [
    entryLine('line-1', '5000', 'Invented rent', '100.00', null, 0),
    entryLine('line-2', '1000', 'Invented cash', null, '100.00', 1),
  ],
  display_status: 'posted',
  corrected_by: null,
  live_entry: { id: ENTRY_ID, number: 'JE-0012' },
  chain_root: { id: ENTRY_ID, number: 'JE-0012' },
  chain: [{ id: ENTRY_ID, number: 'JE-0012', date: '2026-09-30', role: 'original', display_status: 'posted' }],
  chain_truncated: false,
};

const ACCOUNTS = [account('1000', 'Invented cash', 'asset'), account('5000', 'Invented rent', 'expense')];

beforeEach(() => {
  get.mockReset();
  get.mockImplementation((url) => {
    if (url === `/api/accounting/staff/entries/${ENTRY_ID}/`) return Promise.resolve({ status: 200, data: ENTRY });
    if (url === `/api/accounting/staff/orgs/${ORG}/accounts/`) {
      return Promise.resolve({
        status: 200,
        data: { count: ACCOUNTS.length, next: null, previous: null, results: ACCOUNTS },
      });
    }
    return Promise.resolve({ status: 404, data: { detail: 'Not found.' } });
  });
});

describe('PostedCorrectionEditor — the Reason placeholder', () => {
  it('says the reason is kept in the audit log and not shown to the client', async () => {
    render(
      <PostedCorrectionEditor
        orgId={ORG}
        entry={{ id: ENTRY_ID, entry_number: 12 }}
        onClose={vi.fn()}
        onChanged={vi.fn()}
        notify={vi.fn()}
        onOpenEntry={vi.fn()}
      />,
    );
    await screen.findByText('Corrected lines');
    // AM-561 2: first the form's own field, then its accounts read (no longer satisfied before the form stands).
    await screen.findByPlaceholderText(/Why this entry is wrong/);
    await waitFor(() => expect(screen.queryByText('Loading accounts…')).not.toBeInTheDocument());

    const reason = screen.getByPlaceholderText(
      'Why this entry is wrong — kept in the audit log, not shown to the client',
    );
    expect(reason).toHaveAttribute('maxlength', '500');
    expect(reason).toHaveValue('');
    // Exactly one field carries a "Why this entry is wrong" placeholder.
    expect(screen.getAllByPlaceholderText(/Why this entry is wrong/)).toHaveLength(1);
  });
});

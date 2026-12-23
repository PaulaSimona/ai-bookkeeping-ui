// InternalBankRows (S98 G35c-UI, AM-390, AM-392): the row's bank-report buttons
// and the "Bank reported" panel read open_bank_report — what the server says is
// open on the row's LINE — as well as the ticket's reason. A report beside a
// ticket in review for another reason offers its buttons and shows in the
// panel (beside, the removal part only while the ticket is in review: AM-397);
// both open shows both sections, the change first, and no "Keep row" beside the
// ticket (under the removal reason Keep row shows, as at 9cef2cf: AM-397);
// a card hold with an open report loses confirm, manual match and unmatch
// (reject stays); a row under another reason keeps them. Existing texts only.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { type BankRow, type BankRowMatchSummary } from '@/hooks/useStaffBankRows';
import { InternalBankRows } from './InternalBankRows';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

type Params = Record<string, string | number | boolean>;
const get = api.get as unknown as Mock<
  (url: string, config?: { params?: Params }) => Promise<unknown>
>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const ROWS_URL = '/api/accounting/review/bank/';
const ORGS_URL = '/api/accounting/orgs/';
const ME_URL = '/api/accounting/staff/me/';

// Invented fixtures only (the repo is public).
const ORG = '35c0035c-0000-4000-8000-000000000031';
const FEED = '35c0035c-0000-4000-8000-0000000000f4';
let nextId = 0;
const newId = () => `35c0035c-0000-4000-8000-${String(++nextId).padStart(12, '0')}`;

const CHANGE = 'plaid_modified_after_posting';
const REMOVAL = 'plaid_posted_removal_reported';
const CHANGE_LABEL = 'Changed by the bank after posting';
const REMOVAL_LABEL = 'Removed by the bank after posting';
const CARD = 'card_unregistered';
const CARD_LABEL = 'Card payment not registered';
const REMOVAL_SENTENCE = 'The bank says this settled row was removed. Keep the row, or accept the removal.';

const SUGGESTION: BankRowMatchSummary = {
  id: '35c0035c-0000-4000-8000-0000000000a1',
  state: 'suggested',
  similarity: '0.91',
  date_delta_days: 1,
  rationale: 'Same amount, one day apart.',
  created_at: '2026-09-21T10:00:00Z',
  journal_line_id: '35c0035c-0000-4000-8000-0000000000a2',
  entry_id: '35c0035c-0000-4000-8000-0000000000a3',
  entry_date: '2026-09-20',
  entry_description: 'Invented supplier',
  line_debit: null,
  line_credit: '156.80',
  account_code: '1010',
};

// A row in review, as the server sends it after G35c-2.
const bankRow = (description: string, over: Partial<BankRow> = {}): BankRow => ({
  id: newId(),
  org_id: ORG,
  org_name: 'Invented Signs Ltd',
  bank_account_id: FEED,
  bank_account_name: 'Operating chequing',
  feed_mask: '6060',
  feed_account_code: '1010',
  date: '2026-09-20',
  direction: 'money_out',
  amount: '156.80',
  currency: 'CAD',
  counterparty_name: 'Invented Supplier',
  description,
  source: 'plaid',
  suggested_match: null,
  settled_match: null,
  row_kind: 'unmatched',
  pending: false,
  excluded: false,
  excluded_reason: '',
  ticket_status: 'needs_review',
  ticket_status_label: 'Needs Review',
  routing_reason: null,
  routing_reason_label: null,
  resolution_note: null,
  duplicate_sibling: null,
  reported_amount: null,
  reported_direction: null,
  reported_date: null,
  reported_at: null,
  routed_from_status: null,
  routed_from_reason: null,
  open_bank_report: 'none',
  ...over,
});
// The bank's values of a stored change.
const VALUES: Partial<BankRow> = {
  reported_amount: '160.10',
  reported_direction: 'money_out',
  reported_date: '2026-09-21',
  reported_at: '2026-09-22T14:05:00Z',
};
// A list read before G35c-2: no open_bank_report key.
const old = (r: BankRow): BankRow => {
  const copy = { ...r };
  delete copy.open_bank_report;
  return copy;
};
const card = (description: string, over: Partial<BankRow> = {}) =>
  bankRow(description, { routing_reason: CARD, routing_reason_label: CARD_LABEL, ...over });

const serve = (rows: BankRow[], me: 'super' | 'reviewer' = 'super') => {
  get.mockImplementation((url) => {
    if (url === ME_URL) {
      return Promise.resolve({
        status: 200,
        data: { is_staff_member: true, is_super_user: me === 'super', role_type: me === 'super' ? 'super_user' : 'reviewer' },
      });
    }
    if (url === ORGS_URL) return Promise.resolve({ status: 200, data: [{ id: ORG, name: 'Invented Signs Ltd' }] });
    if (url === ROWS_URL) {
      return Promise.resolve({ status: 200, data: { count: rows.length, next: null, previous: null, results: rows } });
    }
    return Promise.resolve({ status: 404, data: {} });
  });
};

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
const openRow = async (user: ReturnType<typeof userEvent.setup>, description: string) => {
  const cell = await screen.findByText(description);
  await user.click(cell.closest('tr') as HTMLElement);
  return screen.getByRole('region', { name: 'Bank row detail' });
};
const panel = () => screen.queryByRole('region', { name: 'Bank reported' });

// The match and bank-report buttons the open row offers, in page order.
const WATCHED = [
  'Confirm match',
  'Reject match',
  'Match to a line…',
  'Unmatch',
  'Accept bank change',
  'Keep as posted',
  'Bank removed it',
  'Keep row',
];
const actions = () =>
  within(screen.getByRole('region', { name: 'Bank row detail' }))
    .queryAllByRole('button')
    .map((b) => b.textContent?.trim() ?? '')
    .filter((name) => WATCHED.includes(name));

// The panel's parts, in order: the change values (dl), the removal label line,
// the removal sentence.
const parts = (p: HTMLElement) => {
  const out: string[] = [];
  p.querySelectorAll('dl, p').forEach((el) => {
    if (el.tagName === 'DL') out.push('change');
    else if (el.textContent === REMOVAL_SENTENCE) out.push('removal sentence');
    else out.push(`label: ${el.textContent}`);
  });
  return out;
};
const value = (p: HTMLElement, label: string) => within(p).getByText(label).nextElementSibling?.textContent;

beforeEach(() => {
  get.mockReset();
  post.mockReset();
});

// ─── T1 (the panel): an old payload shows as at 9cef2cf ───────────────────────────

describe('T1: the panel for a list read before G35c-2', () => {
  it('removal reason: label and sentence only, even with a stored change; change reason or stored values: the values', async () => {
    const user = userEvent.setup();
    serve([
      old(bankRow('OLD REMOVAL', { routing_reason: REMOVAL, routing_reason_label: REMOVAL_LABEL, ...VALUES })),
      old(bankRow('OLD CHANGE', { routing_reason: CHANGE, routing_reason_label: CHANGE_LABEL, ...VALUES })),
      old(bankRow('OLD STORED', { ticket_status: 'waiting_document', ...VALUES })),
      old(card('OLD CARD')),
    ]);
    render(<InternalBankRows />);

    await openRow(user, 'OLD REMOVAL');
    let p = panel() as HTMLElement;
    expect(parts(p)).toEqual([`label: ${REMOVAL_LABEL}`, 'removal sentence']);
    expect(p.children).toHaveLength(3);

    await openRow(user, 'OLD CHANGE');
    p = panel() as HTMLElement;
    expect(parts(p)).toEqual(['change']);
    expect(p.children).toHaveLength(2);
    expect(value(p, 'Bank amount')).toBe('160.10');

    await openRow(user, 'OLD STORED');
    expect(parts(panel() as HTMLElement)).toEqual(['change']);

    await openRow(user, 'OLD CARD');
    expect(panel()).not.toBeInTheDocument();
  });
});

// ─── T5 (the render): which rows keep their match actions ─────────────────────────

describe('T5: match actions on a row with a report beside its ticket', () => {
  it('a card hold with an open report hides confirm, manual match and unmatch, keeps reject', async () => {
    const user = userEvent.setup();
    serve([
      card('CARD SUGGESTED', { open_bank_report: 'change', ...VALUES, row_kind: 'suggested', suggested_match: SUGGESTION }),
      card('CARD UNMATCHED', { open_bank_report: 'removal' }),
      card('CARD SETTLED', { open_bank_report: 'both', ...VALUES, row_kind: 'matched', settled_match: { ...SUGGESTION, state: 'auto_matched' } }),
      card('CARD NONE', { row_kind: 'suggested', suggested_match: SUGGESTION }),
    ]);
    render(<InternalBankRows />);

    await openRow(user, 'CARD UNMATCHED');
    await waitFor(() => expect(actions()).toEqual(['Bank removed it', 'Keep row']));

    await openRow(user, 'CARD SUGGESTED');
    await waitFor(() => expect(actions()).toEqual(['Reject match', 'Accept bank change', 'Keep as posted']));

    await openRow(user, 'CARD SETTLED');
    await waitFor(() => expect(actions()).toEqual(['Accept bank change', 'Keep as posted', 'Bank removed it']));

    // No open report: the card hold's match actions as before.
    await openRow(user, 'CARD NONE');
    await waitFor(() => expect(actions()).toEqual(['Confirm match', 'Reject match']));
    expect(post).not.toHaveBeenCalled();
  });

  it('a row under another reason with an open report keeps its match actions (F-5)', async () => {
    const user = userEvent.setup();
    serve([
      bankRow('TRANSFER SUGGESTED', { routing_reason: 'possible_transfer', open_bank_report: 'change', ...VALUES, row_kind: 'suggested', suggested_match: SUGGESTION }),
      bankRow('STALE UNMATCHED', { routing_reason: 'stale_match', open_bank_report: 'removal' }),
      bankRow('CAP SETTLED', { routing_reason: 'amount_cap', open_bank_report: 'both', ...VALUES, row_kind: 'matched', settled_match: { ...SUGGESTION, state: 'auto_matched' } }),
    ]);
    render(<InternalBankRows />);

    await openRow(user, 'STALE UNMATCHED');
    await waitFor(() => expect(actions()).toEqual(['Match to a line…', 'Bank removed it', 'Keep row']));

    await openRow(user, 'TRANSFER SUGGESTED');
    await waitFor(() =>
      expect(actions()).toEqual(['Confirm match', 'Reject match', 'Accept bank change', 'Keep as posted']),
    );

    await openRow(user, 'CAP SETTLED');
    await waitFor(() =>
      expect(actions()).toEqual(['Unmatch', 'Accept bank change', 'Keep as posted', 'Bank removed it']),
    );
    expect(post).not.toHaveBeenCalled();
  });
});

// ─── T6: the panel reads open_bank_report ──────────────────────────────────────────

describe('T6: the "Bank reported" panel', () => {
  it('removal only, change only, both (change first), none', async () => {
    const user = userEvent.setup();
    serve([
      card('BESIDE REMOVAL', { open_bank_report: 'removal' }),
      card('BESIDE CHANGE', { open_bank_report: 'change', ...VALUES }),
      card('BESIDE BOTH', { open_bank_report: 'both', ...VALUES }),
      card('BESIDE NONE', { open_bank_report: 'none' }),
      bankRow('REMOVAL REASON BOTH', { routing_reason: REMOVAL, routing_reason_label: REMOVAL_LABEL, open_bank_report: 'both', ...VALUES }),
      bankRow('REMOVAL REASON STORED', { routing_reason: REMOVAL, routing_reason_label: REMOVAL_LABEL, open_bank_report: 'removal', ...VALUES }),
    ]);
    render(<InternalBankRows />);

    // A removal beside a card hold: the sentence, no label line (the ticket's
    // reason is not the report's; it stays in the Routing reason field).
    let pane = await openRow(user, 'BESIDE REMOVAL');
    let p = panel() as HTMLElement;
    expect(parts(p)).toEqual(['removal sentence']);
    expect(within(p).queryByText(CARD_LABEL)).not.toBeInTheDocument();
    expect(within(pane).getByText(CARD_LABEL)).toBeInTheDocument();

    await openRow(user, 'BESIDE CHANGE');
    p = panel() as HTMLElement;
    expect(parts(p)).toEqual(['change']);
    expect(value(p, 'Bank amount')).toBe('160.10');
    expect(value(p, 'Bank date')).toBe('2026-09-21');

    await openRow(user, 'BESIDE BOTH');
    p = panel() as HTMLElement;
    expect(parts(p)).toEqual(['change', 'removal sentence']);
    expect(screen.getAllByRole('region', { name: 'Bank reported' })).toHaveLength(1);

    pane = await openRow(user, 'BESIDE NONE');
    expect(within(pane).getByText(CARD_LABEL)).toBeInTheDocument();
    expect(panel()).not.toBeInTheDocument();

    // On the removal reason with a change open too: both, the change first.
    await openRow(user, 'REMOVAL REASON BOTH');
    expect(parts(panel() as HTMLElement)).toEqual(['change', `label: ${REMOVAL_LABEL}`, 'removal sentence']);

    // Only the removal open: a stored (decided) change stays hidden, as today.
    await openRow(user, 'REMOVAL REASON STORED');
    expect(parts(panel() as HTMLElement)).toEqual([`label: ${REMOVAL_LABEL}`, 'removal sentence']);
  });

  it('a removal beside a ticket not in review shows no removal part; under the removal reason it does (AM-397, F-2)', async () => {
    const user = userEvent.setup();
    const waiting = { ticket_status: 'waiting_document', ticket_status_label: 'Waiting for Document' };
    serve([
      card('WAITING CARD REMOVAL', { ...waiting, open_bank_report: 'removal' }),
      card('WAITING CARD BOTH', { ...waiting, open_bank_report: 'both', ...VALUES }),
      bankRow('WAITING OTHER REMOVAL', { ...waiting, routing_reason: 'possible_transfer', open_bank_report: 'removal' }),
      bankRow('WAITING OTHER BOTH', { ...waiting, routing_reason: 'possible_transfer', open_bank_report: 'both', ...VALUES }),
      bankRow('WAITING NO REASON STORED', { ...waiting, open_bank_report: 'removal', ...VALUES }),
      bankRow('WAITING REMOVAL REASON', { ...waiting, routing_reason: REMOVAL, routing_reason_label: REMOVAL_LABEL, open_bank_report: 'removal' }),
      card('REVIEW CARD REMOVAL', { open_bank_report: 'removal' }),
    ]);
    render(<InternalBankRows />);

    // Removal only: no panel at all, and no button.
    await openRow(user, 'WAITING CARD REMOVAL');
    expect(panel()).not.toBeInTheDocument();
    expect(screen.queryByText(REMOVAL_SENTENCE)).not.toBeInTheDocument();
    expect(actions()).toEqual([]);

    await openRow(user, 'WAITING OTHER REMOVAL');
    expect(panel()).not.toBeInTheDocument();

    // Both: the change values only, no removal sentence.
    await openRow(user, 'WAITING CARD BOTH');
    expect(parts(panel() as HTMLElement)).toEqual(['change']);
    expect(screen.queryByText(REMOVAL_SENTENCE)).not.toBeInTheDocument();

    await openRow(user, 'WAITING OTHER BOTH');
    expect(parts(panel() as HTMLElement)).toEqual(['change']);

    // A stored (decided) change beside an open removal still stays hidden there:
    // the change part reads what is open, as at c1c880c.
    await openRow(user, 'WAITING NO REASON STORED');
    expect(panel()).not.toBeInTheDocument();

    // Under the removal reason the panel shows whatever the status, as at 9cef2cf.
    await openRow(user, 'WAITING REMOVAL REASON');
    expect(parts(panel() as HTMLElement)).toEqual([`label: ${REMOVAL_LABEL}`, 'removal sentence']);

    // The same removal beside a ticket in review shows.
    await openRow(user, 'REVIEW CARD REMOVAL');
    expect(parts(panel() as HTMLElement)).toEqual(['removal sentence']);
  });

  it("the merge marker's survivor shows — for the bank's amount and date", async () => {
    const user = userEvent.setup();
    serve([bankRow('SURVIVOR', { routing_reason: 'stale_match', open_bank_report: 'change' })]);
    render(<InternalBankRows />);

    await openRow(user, 'SURVIVOR');
    const p = panel() as HTMLElement;
    expect(parts(p)).toEqual(['change']);
    expect(value(p, 'Books amount')).toBe('156.80 CAD');
    expect(value(p, 'Bank amount')).toBe('—');
    expect(value(p, 'Bank date')).toBe('—');
    expect(value(p, 'Reported')).toBe('—');
  });

  // The server's own marker (F-4): reported_at set, the bank's amount, direction
  // and date null.
  it("the survivor as the server marks it: — for the bank's amount and date, Reported the time, Keep as posted only", async () => {
    const user = userEvent.setup();
    serve([
      bankRow('SURVIVOR MARKED', { routing_reason: 'stale_match', open_bank_report: 'change', reported_at: '2026-09-22T14:05:00Z' }),
    ]);
    render(<InternalBankRows />);

    await openRow(user, 'SURVIVOR MARKED');
    const p = panel() as HTMLElement;
    expect(parts(p)).toEqual(['change']);
    expect(value(p, 'Books amount')).toBe('156.80 CAD');
    expect(value(p, 'Bank amount')).toBe('—');
    expect(value(p, 'Bank date')).toBe('—');
    expect(value(p, 'Reported')).toBe('2026-09-22T14:05:00Z');
    // Of the report buttons, Keep as posted only (the match action is the row's own).
    await waitFor(() => expect(actions()).toEqual(['Match to a line…', 'Keep as posted']));
  });
});

// ─── T7: one render, the review's §12 cases the payload can express ───────────────

describe("T7: each button's visibility on the review's §12 cases", () => {
  it('one render, a super user', async () => {
    const user = userEvent.setup();
    const CASES: [string, BankRow, string[]][] = [
      // The 11 under a report reason: their buttons as before (s18, s19).
      ['ON REMOVAL', old(bankRow('ON REMOVAL', { routing_reason: REMOVAL, routing_reason_label: REMOVAL_LABEL, row_kind: 'matched' })), ['Bank removed it', 'Keep row']],
      ['ON CHANGE', old(bankRow('ON CHANGE', { routing_reason: CHANGE, routing_reason_label: CHANGE_LABEL, row_kind: 'matched', ...VALUES })), ['Accept bank change', 'Keep as posted']],
      // A report reason with both open (s20, s21): that reason's buttons, Keep row
      // included under the removal reason, as at 9cef2cf (AM-397, until G35d).
      ['ON REMOVAL BOTH', bankRow('ON REMOVAL BOTH', { routing_reason: REMOVAL, routing_reason_label: REMOVAL_LABEL, row_kind: 'matched', open_bank_report: 'both', ...VALUES }), ['Bank removed it', 'Keep row']],
      ['ON CHANGE BOTH', bankRow('ON CHANGE BOTH', { routing_reason: CHANGE, routing_reason_label: CHANGE_LABEL, row_kind: 'matched', open_bank_report: 'both', ...VALUES }), ['Accept bank change', 'Keep as posted']],
      // A card hold with a report beside it (c06–c08 show the removal pair; the server decides).
      ['CARD CHANGE', card('CARD CHANGE', { open_bank_report: 'change', ...VALUES }), ['Accept bank change', 'Keep as posted']],
      ['CARD REMOVAL', card('CARD REMOVAL', { open_bank_report: 'removal' }), ['Bank removed it', 'Keep row']],
      ['CARD BOTH', card('CARD BOTH', { open_bank_report: 'both', ...VALUES }), ['Accept bank change', 'Keep as posted', 'Bank removed it']],
      // A re-routed draft under another reason (its match actions stay).
      ['REROUTED CHANGE', bankRow('REROUTED CHANGE', { routing_reason: 'possible_transfer', open_bank_report: 'change', ...VALUES }), ['Match to a line…', 'Accept bank change', 'Keep as posted']],
      // The marker's survivor, no stored values (s17): Keep as posted only.
      ['SURVIVOR', bankRow('SURVIVOR', { routing_reason: 'stale_match', open_bank_report: 'change' }), ['Match to a line…', 'Keep as posted']],
      // A ticket not in review (c05, s22, s23, s29, s30): no report button.
      ['NOT IN REVIEW', bankRow('NOT IN REVIEW', { ticket_status: 'waiting_document', ticket_status_label: 'Waiting for Document', open_bank_report: 'change', ...VALUES }), ['Match to a line…']],
      ['CARD NOT IN REVIEW', card('CARD NOT IN REVIEW', { ticket_status: 'waiting_document', ticket_status_label: 'Waiting for Document', open_bank_report: 'removal' }), []],
    ];
    serve(CASES.map(([, r]) => r));
    render(<InternalBankRows />);
    await settle();

    const seen: Record<string, string[]> = {};
    for (const [description, , expected] of CASES) {
      await openRow(user, description);
      await waitFor(() => expect(actions()).toEqual(expected));
      seen[description] = actions();
    }
    expect(seen).toEqual(Object.fromEntries(CASES.map(([d, , e]) => [d, e])));
    expect(post).not.toHaveBeenCalled();
  });

  it('a reviewer is not shown Bank removed it, beside or on the reason', async () => {
    const user = userEvent.setup();
    serve(
      [
        card('CARD BOTH', { open_bank_report: 'both', ...VALUES }),
        card('CARD REMOVAL', { open_bank_report: 'removal' }),
        bankRow('ON REMOVAL BOTH', { routing_reason: REMOVAL, routing_reason_label: REMOVAL_LABEL, row_kind: 'matched', open_bank_report: 'both', ...VALUES }),
      ],
      'reviewer',
    );
    render(<InternalBankRows />);
    await settle();

    await openRow(user, 'CARD REMOVAL');
    await waitFor(() => expect(actions()).toEqual(['Keep row']));
    await openRow(user, 'CARD BOTH');
    await waitFor(() => expect(actions()).toEqual(['Accept bank change', 'Keep as posted']));
    // Under the removal reason with both open: Keep row, as at 9cef2cf (AM-397).
    await openRow(user, 'ON REMOVAL BOTH');
    await waitFor(() => expect(actions()).toEqual(['Keep row']));
  });
});

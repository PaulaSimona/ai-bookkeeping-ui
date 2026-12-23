// S98 G35c-UI (AM-390, AM-392): the bank-report predicates read what the server
// says about the LINE (open_bank_report), not only the ticket's reason. A report
// beside a ticket in review for another reason (a card hold, a re-routed or
// merged draft) offers its two buttons; "Keep row" is not offered beside the
// ticket while both a change and a removal are open (under the removal reason it
// is, as at 9cef2cf: AM-397); accepting needs the bank's values; a card hold
// with a report open beside it loses its match actions, as the server refuses
// them. A list read before G35c-2 (no open_bank_report) answers as at 9cef2cf,
// except accept on a change-reason row with no stored amount (AM-392).
import { describe, expect, it } from 'vitest';
import {
  BANK_CHANGE_REASON,
  BANK_REMOVAL_REASON,
  CARD_HOLD_REASONS,
  canAcceptBankChange,
  canKeepAsPosted,
  canKeepBankRow,
  canMarkBankRemoved,
  hasOpenBankReport,
  openReportIncludes,
  type BankRow,
} from './useStaffBankRows';

type Open = NonNullable<BankRow['open_bank_report']>;
const VALUES: Open[] = ['none', 'change', 'removal', 'both'];

// Invented fixtures only (the repo is public).
const row = (over: Partial<BankRow> = {}): BankRow => ({
  id: '35c0035c-0000-4000-8000-000000000001',
  org_id: null,
  org_name: null,
  bank_account_id: '35c0035c-0000-4000-8000-0000000000f1',
  bank_account_name: 'Chequing',
  feed_mask: '1234',
  feed_account_code: '1010',
  date: '2026-09-20',
  direction: 'money_out',
  amount: '156.80',
  currency: 'CAD',
  counterparty_name: '',
  description: '',
  source: 'plaid',
  suggested_match: null,
  settled_match: null,
  row_kind: 'matched',
  pending: false,
  excluded: false,
  excluded_reason: '',
  ticket_status: 'needs_review',
  ticket_status_label: 'Needs Review',
  routing_reason: null,
  routing_reason_label: null,
  resolution_note: null,
  duplicate_sibling: null,
  reported_amount: '160.10',
  reported_direction: 'money_out',
  reported_date: '2026-09-21',
  reported_at: '2026-09-22T14:05:00Z',
  routed_from_status: null,
  routed_from_reason: null,
  ...over,
});

// A list read before G35c-2: the key is not there at all.
const oldPayload = (over: Partial<BankRow> = {}): BankRow => {
  const r = row(over);
  delete r.open_bank_report;
  return r;
};

// The predicates exactly as at 9cef2cf (useStaffBankRows.ts:482-503 there).
const onTicket = (r: BankRow, reason: string) =>
  r.ticket_status === 'needs_review' && r.routing_reason === reason && !r.pending && !r.excluded;
const AT_9CEF2CF = {
  hasOpenBankReport: (r: BankRow) =>
    r.routing_reason === BANK_CHANGE_REASON || r.routing_reason === BANK_REMOVAL_REASON,
  canAcceptBankChange: (r: BankRow) => onTicket(r, BANK_CHANGE_REASON),
  canKeepAsPosted: (r: BankRow) => onTicket(r, BANK_CHANGE_REASON),
  canMarkBankRemoved: (r: BankRow) => onTicket(r, BANK_REMOVAL_REASON),
  canKeepBankRow: (r: BankRow) => onTicket(r, BANK_REMOVAL_REASON),
};
const NOW = { hasOpenBankReport, canAcceptBankChange, canKeepAsPosted, canMarkBankRemoved, canKeepBankRow };
const NAMES = Object.keys(AT_9CEF2CF) as (keyof typeof AT_9CEF2CF)[];

const CARD = 'card_unregistered';
// Reasons that are neither a report reason nor a card hold.
const OTHER_REASONS = ['possible_transfer', 'amount_cap', 'stale_match', 'unmatched_by_staff'];

describe('the card-hold reasons', () => {
  it('are the three backend codes', () => {
    expect([...CARD_HOLD_REASONS]).toEqual(['card_unregistered', 'card_ambiguous', 'card_clearing_conflict']);
  });

  it('openReportIncludes reads both as each half, and missing as none', () => {
    const answers = VALUES.map((v) => [
      openReportIncludes(row({ open_bank_report: v }), 'change'),
      openReportIncludes(row({ open_bank_report: v }), 'removal'),
    ]);
    expect(answers).toEqual([
      [false, false],
      [true, false],
      [false, true],
      [true, true],
    ]);
    expect(openReportIncludes(oldPayload(), 'change')).toBe(false);
    expect(openReportIncludes(oldPayload(), 'removal')).toBe(false);
  });
});

// ─── T1: an old payload answers as at 9cef2cf (AM-392's one exception) ──────────

describe('T1: a list read before G35c-2', () => {
  // The card codes are written out: the table must not depend on the module.
  const REASONS = [
    BANK_CHANGE_REASON,
    BANK_REMOVAL_REASON,
    'card_unregistered',
    'card_ambiguous',
    'card_clearing_conflict',
    ...OTHER_REASONS,
    'possible_duplicate_bank_row',
    null,
  ];
  const STATUSES = ['needs_review', 'waiting_document', 'closed', 'pending', null];
  const FLAGS: Partial<BankRow>[] = [{}, { pending: true }, { excluded: true }];
  const AMOUNTS = [null, '160.10'];
  const cases: BankRow[] = [];
  for (const routing_reason of REASONS)
    for (const ticket_status of STATUSES)
      for (const flags of FLAGS)
        for (const reported_amount of AMOUNTS)
          cases.push(oldPayload({ routing_reason, ticket_status, reported_amount, ...flags }));

  it('every predicate answers as at 9cef2cf, except accept with no stored amount', () => {
    expect(cases).toHaveLength(11 * 5 * 3 * 2);
    let exceptions = 0;
    let truths = 0;
    for (const r of cases) {
      for (const name of NAMES) {
        const before = AT_9CEF2CF[name](r);
        const expected =
          name === 'canAcceptBankChange' && r.reported_amount == null ? false : before;
        if (expected !== before) exceptions += 1;
        if (expected) truths += 1;
        expect({ name, reason: r.routing_reason, status: r.ticket_status, pending: r.pending, excluded: r.excluded, amount: r.reported_amount, answer: NOW[name](r) }).toEqual({ name, reason: r.routing_reason, status: r.ticket_status, pending: r.pending, excluded: r.excluded, amount: r.reported_amount, answer: expected });
      }
    }
    // The table is not vacuous: buttons are offered, and the exception is the
    // one AM-392 names (the change-reason row in review, no stored amount).
    expect(truths).toBeGreaterThan(0);
    expect(exceptions).toBe(1);
  });

  it("an explicit 'none' answers as a missing key", () => {
    for (const r of cases) {
      const none = { ...r, open_bank_report: 'none' as const };
      for (const name of NAMES) expect(NOW[name](none)).toBe(NOW[name](r));
    }
  });
});

// ─── T2: each predicate over reason × open_bank_report × the ticket's state ─────

interface Expect {
  accept: boolean;
  keepPosted: boolean;
  removed: boolean;
  keepRow: boolean;
  blocks: boolean;
}
const answer = (r: BankRow): Expect => ({
  accept: canAcceptBankChange(r),
  keepPosted: canKeepAsPosted(r),
  removed: canMarkBankRemoved(r),
  keepRow: canKeepBankRow(r),
  blocks: hasOpenBankReport(r),
});
const isChange = (v: Open) => v === 'change' || v === 'both';
const isRemoval = (v: Open) => v === 'removal' || v === 'both';

describe('T2: the predicates over reason × open_bank_report', () => {
  it('under the change reason: its two buttons whatever the value, never the removal ones', () => {
    for (const v of VALUES) {
      expect({ v, ...answer(row({ routing_reason: BANK_CHANGE_REASON, open_bank_report: v })) }).toEqual({
        v,
        accept: true,
        keepPosted: true,
        removed: false,
        keepRow: false,
        blocks: true,
      });
    }
  });

  it('under the removal reason: its two buttons whatever the value (Keep row on both too, AM-397), never the change ones', () => {
    for (const v of VALUES) {
      expect({ v, ...answer(row({ routing_reason: BANK_REMOVAL_REASON, open_bank_report: v })) }).toEqual({
        v,
        accept: false,
        keepPosted: false,
        removed: true,
        keepRow: true,
        blocks: true,
      });
    }
  });

  it('under each card-hold reason: the open half, and the match actions blocked when any is open', () => {
    for (const reason of CARD_HOLD_REASONS) {
      for (const v of VALUES) {
        expect({ reason, v, ...answer(row({ routing_reason: reason, open_bank_report: v })) }).toEqual({
          reason,
          v,
          accept: isChange(v),
          keepPosted: isChange(v),
          removed: isRemoval(v),
          keepRow: v === 'removal',
          blocks: v !== 'none',
        });
      }
    }
  });

  it('under another reason (or none): the open half, and the match actions kept', () => {
    for (const reason of [...OTHER_REASONS, null]) {
      for (const v of VALUES) {
        expect({ reason, v, ...answer(row({ routing_reason: reason, open_bank_report: v })) }).toEqual({
          reason,
          v,
          accept: isChange(v),
          keepPosted: isChange(v),
          removed: isRemoval(v),
          keepRow: v === 'removal',
          blocks: false,
        });
      }
    }
  });

  it('a ticket not in review offers no report button; a card hold still blocks its match actions', () => {
    for (const ticket_status of ['waiting_document', 'closed', 'pending', 'no_document_needed', null]) {
      for (const reason of [CARD, 'possible_transfer']) {
        for (const v of VALUES) {
          expect({
            ticket_status,
            reason,
            v,
            ...answer(row({ ticket_status, routing_reason: reason, open_bank_report: v })),
          }).toEqual({
            ticket_status,
            reason,
            v,
            accept: false,
            keepPosted: false,
            removed: false,
            keepRow: false,
            blocks: reason === CARD && v !== 'none',
          });
        }
      }
    }
  });

  it('a pending or excluded row offers no report button', () => {
    for (const flags of [{ pending: true }, { excluded: true }]) {
      for (const reason of [CARD, 'possible_transfer', BANK_CHANGE_REASON, BANK_REMOVAL_REASON]) {
        for (const v of VALUES) {
          const got = answer(row({ ...flags, routing_reason: reason, open_bank_report: v }));
          expect({ flags, reason, v, accept: got.accept, keepPosted: got.keepPosted, removed: got.removed, keepRow: got.keepRow }).toEqual({
            flags,
            reason,
            v,
            accept: false,
            keepPosted: false,
            removed: false,
            keepRow: false,
          });
        }
      }
    }
  });
});

// ─── T3: no Keep row beside the ticket while both are open ────────────────────────

describe('T3: both open', () => {
  it('beside the ticket: Keep row is not offered, Bank removed it still is', () => {
    for (const reason of [CARD, 'stale_match']) {
      const both = row({ routing_reason: reason, open_bank_report: 'both' });
      expect({ reason, keepRow: canKeepBankRow(both), removed: canMarkBankRemoved(both) }).toEqual({
        reason,
        keepRow: false,
        removed: true,
      });
      // The same row with only the removal open offers Keep row.
      expect(canKeepBankRow({ ...both, open_bank_report: 'removal' })).toBe(true);
    }
  });

  it('under the removal reason: Keep row and Bank removed it are both offered, as at 9cef2cf (AM-397)', () => {
    const both = row({ routing_reason: BANK_REMOVAL_REASON, open_bank_report: 'both' });
    expect({ keepRow: canKeepBankRow(both), removed: canMarkBankRemoved(both) }).toEqual({
      keepRow: true,
      removed: true,
    });
    expect(canKeepBankRow({ ...both, open_bank_report: 'removal' })).toBe(true);
  });
});

// ─── T4: accept needs the bank's values ──────────────────────────────────────────

describe("T4: the merge marker's survivor", () => {
  const survivor = row({
    routing_reason: 'stale_match',
    open_bank_report: 'change',
    reported_amount: null,
    reported_direction: null,
    reported_date: null,
    reported_at: null,
  });

  it('offers Keep as posted, not Accept', () => {
    expect(canAcceptBankChange(survivor)).toBe(false);
    expect(canKeepAsPosted(survivor)).toBe(true);
    // The same row with the bank's values offers both.
    expect(canAcceptBankChange({ ...survivor, reported_amount: '160.10' })).toBe(true);
  });

  // The server's own marker (F-4): reported_at set, the bank's values null.
  it('the same with reported_at set, as the server marks it', () => {
    const marked = { ...survivor, reported_at: '2026-09-22T14:05:00Z' };
    expect(canAcceptBankChange(marked)).toBe(false);
    expect(canKeepAsPosted(marked)).toBe(true);
  });

  it('the same on a card hold and under the change reason', () => {
    for (const reason of [CARD, BANK_CHANGE_REASON]) {
      const r = { ...survivor, routing_reason: reason };
      expect({ reason, accept: canAcceptBankChange(r), keepPosted: canKeepAsPosted(r) }).toEqual({
        reason,
        accept: false,
        keepPosted: true,
      });
    }
  });
});

// ─── T5: which rows lose their match actions (the server's rule) ───────────────────

describe('T5: an open report blocks the match actions on a card hold only', () => {
  it('a card hold with any open value blocks; with none it does not', () => {
    for (const reason of CARD_HOLD_REASONS) {
      expect(VALUES.map((v) => hasOpenBankReport(row({ routing_reason: reason, open_bank_report: v })))).toEqual([
        false,
        true,
        true,
        true,
      ]);
      expect(hasOpenBankReport(oldPayload({ routing_reason: reason }))).toBe(false);
    }
  });

  it('a row under another reason with an open value keeps its match actions (F-5)', () => {
    for (const reason of [...OTHER_REASONS, null]) {
      for (const v of VALUES) expect(hasOpenBankReport(row({ routing_reason: reason, open_bank_report: v }))).toBe(false);
    }
  });
});

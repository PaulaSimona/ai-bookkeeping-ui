// S98 FX-UI items 6-7 (AM-105 #6, AM-112, AM-116 #4, AM-125 D4-D5): the staff
// queue shows the document's total and currency, the two totals side by side
// on every document draft, the total-mismatch label and note, the
// foreign-currency steps, and Approve refusals in the server's words.
// Invented fixtures only; responses in the RESOLVED shape the client delivers.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import type { ReviewEntry } from '@/hooks/useInternalReview';
import { TAX_DECISION_REFUSALS } from '@/components/internal/TaxDecisionForm';
import { InternalQueue } from './InternalQueue';
import { QUEUE_REASON_LABELS, checkTotals, toCents } from './queueTotals';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const LABEL = 'Total does not match the document';
const DIFFER = "The draft's debits differ from the document's total.";
const NO_TOTAL = 'No total was read from the document';
const D5 = [
  "Post this through Reject & correct, in the business's currency, at the amount the card or bank charged. For a bill paid in another currency on this business's card or account:",
  '1. Wait for the bank line. Leave this draft held until it arrives.',
  "2. Post the bank line's draft first.",
  "3. Reject & correct this draft at exactly the bank line's amount, on the same account.",
  '4. Merge this entry into the bank entry.',
  'Never stop after step 3: that alone records the expense twice.',
];

let seq = 0;
const entry = (over: Partial<ReviewEntry>): ReviewEntry => {
  seq += 1;
  return {
    id: `eeeeeeee-0000-4000-8000-${String(seq).padStart(12, '0')}`,
    entry_number: `JE-${seq}`,
    entry_date: '2026-11-20',
    description: `Invented draft ${seq}`,
    status: 'draft',
    source: 'ai',
    org_id: '11111111-1111-4111-8111-111111111111',
    org_name: 'Invented Co',
    confidence: '0.80',
    agent_rationale: null,
    needs_review: true,
    routing_reason: 'low_confidence',
    source_document_id: 700 + seq,
    source_document_name: `receipt-${seq}.pdf`,
    source_document_url: null,
    suspected_duplicate_of_id: null,
    suspected_duplicate_of_name: null,
    suspected_duplicate_of_url: null,
    related_document_id: null,
    related_document_name: null,
    related_document_url: null,
    possible_bank_draft_state_id: null,
    possible_bank_draft_txn_summary: null,
    possible_bank_draft_entry_id: null,
    document_total: '113.00',
    document_currency: 'CAD',
    total_debits: '113.00',
    total_credits: '113.00',
    lines: [],
    created_at: '2026-11-20T10:00:00Z',
    updated_at: '2026-11-20T10:00:00Z',
    ...over,
  };
};

const showQueue = async (rows: ReviewEntry[]) => {
  get.mockImplementation((url: string) =>
    url === '/api/accounting/review/'
      ? Promise.resolve({ status: 200, data: { count: rows.length, next: null, previous: null, results: rows } })
      : Promise.resolve({ status: 404, data: {} }),
  );
  render(<InternalQueue />);
  await screen.findByText(`Queue (${rows.length})`);
};

const open = async (e: ReviewEntry) => {
  await userEvent.click(screen.getByText(e.description!));
  return screen.findByTestId('document-totals').catch(() => null);
};

const panel = () => screen.getByText('Routing reason').closest('.space-y-5') as HTMLElement;

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  seq = 0;
});

describe('the total_mismatch label (D4)', () => {
  it('reads "Total does not match the document" on the list Pill and in the panel', async () => {
    const e = entry({ routing_reason: 'total_mismatch', total_debits: '20.01', document_total: '20.00' });
    await showQueue([e]);
    expect(screen.getByText(LABEL)).toBeInTheDocument();
    expect(screen.queryByText('Total Mismatch')).not.toBeInTheDocument();
    await open(e);
    expect(within(panel()).getByText(LABEL)).toBeInTheDocument();
  });

  it('other reasons are humanized as before', async () => {
    await showQueue([entry({ routing_reason: 'low_confidence' })]);
    expect(screen.getByText('Low Confidence')).toBeInTheDocument();
  });

  it('lives in the queue map only; TaxDecisionForm keeps its own sentence', () => {
    expect(TAX_DECISION_REFUSALS.get('total_mismatch')).toBe(
      'The target lines must total the current treatment.',
    );
    expect([...TAX_DECISION_REFUSALS.values()]).not.toContain(LABEL);
    expect(QUEUE_REASON_LABELS.get('total_mismatch')).toBe(LABEL);
  });
});

describe('the document total on the list (item 6)', () => {
  it('a row with a document_total shows "Document total 113.00 CAD"', async () => {
    await showQueue([entry({})]);
    expect(screen.getByText('Document total 113.00 CAD')).toBeInTheDocument();
  });

  it('a row with no document_total shows nothing on the list', async () => {
    await showQueue([entry({ document_total: null, document_currency: null })]);
    expect(screen.queryByText(/^Document total/)).not.toBeInTheDocument();
    expect(screen.queryByText(NO_TOTAL)).not.toBeInTheDocument();
  });
});

describe('the two totals side by side (item 7)', () => {
  it('a draft under another reason shows both numbers; equal -> no difference line', async () => {
    const e = entry({ routing_reason: 'low_confidence' });
    await showQueue([e]);
    const totals = (await open(e))!;
    expect(within(totals).getByText('Document total')).toBeInTheDocument();
    expect(within(totals).getByText('113.00 CAD')).toBeInTheDocument();
    expect(within(totals).getByText('Draft debits')).toBeInTheDocument();
    expect(within(totals).getByText('113.00')).toBeInTheDocument();
    expect(screen.queryByText(DIFFER)).not.toBeInTheDocument();
  });

  it('a draft under another reason whose totals differ shows the line', async () => {
    const e = entry({ routing_reason: 'card_unresolved', document_total: '113.00', total_debits: '131.00' });
    await showQueue([e]);
    await open(e);
    expect(screen.getByText(DIFFER)).toBeInTheDocument();
  });

  it('a one-cent difference shows the line', async () => {
    const e = entry({ routing_reason: 'total_mismatch', document_total: '20.00', total_debits: '20.01' });
    await showQueue([e]);
    await open(e);
    expect(screen.getByText(DIFFER)).toBeInTheDocument();
  });

  it('the note never blocks: Approve and Reject & correct stay', async () => {
    const e = entry({ routing_reason: 'total_mismatch', document_total: '20.00', total_debits: '20.01' });
    await showQueue([e]);
    await open(e);
    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Reject & correct' })).toBeEnabled();
  });

  it('a document draft with no total: the null sentence, no comparison', async () => {
    const e = entry({ document_total: null, document_currency: null });
    await showQueue([e]);
    const totals = (await open(e))!;
    expect(within(totals).getByText(NO_TOTAL)).toBeInTheDocument();
    expect(screen.queryByText(DIFFER)).not.toBeInTheDocument();
  });

  it.each(['credit_note_received_manual_review', 'credit_note_issued_manual_review'])(
    'a credit note (%s) printed -20.00 against a 20.00 draft is equal',
    async (reason) => {
      const e = entry({ routing_reason: reason, document_total: '-20.00', total_debits: '20.00' });
      await showQueue([e]);
      await open(e);
      expect(screen.queryByText(DIFFER)).not.toBeInTheDocument();
    },
  );

  it('a credit note of another size still differs', async () => {
    const e = entry({ routing_reason: 'credit_note_received_manual_review', document_total: '-25.00', total_debits: '20.00' });
    await showQueue([e]);
    await open(e);
    expect(screen.getByText(DIFFER)).toBeInTheDocument();
  });

  it('a bank draft (no document) shows no totals block', async () => {
    const e = entry({ source_document_id: null, source_document_name: null, document_total: null, document_currency: null });
    await showQueue([e]);
    await userEvent.click(screen.getByText(e.description!));
    await screen.findByText('Routing reason');
    expect(screen.queryByTestId('document-totals')).not.toBeInTheDocument();
    expect(screen.queryByText(NO_TOTAL)).not.toBeInTheDocument();
  });
});

describe('a foreign draft (item 6, D5)', () => {
  it('no comparison, and the D5 block verbatim', async () => {
    const e = entry({
      routing_reason: 'foreign_currency',
      document_total: '84.00',
      document_currency: 'USD',
      total_debits: '115.50',
    });
    await showQueue([e]);
    expect(screen.getByText('Document total 84.00 USD')).toBeInTheDocument();
    const totals = (await open(e))!;
    expect(within(totals).getByText('84.00 USD')).toBeInTheDocument();
    expect(screen.queryByText(DIFFER)).not.toBeInTheDocument();
    const steps = screen.getByTestId('foreign-steps');
    expect([...steps.querySelectorAll('p')].map((p) => p.textContent)).toEqual(D5);
  });

  it('no D5 block on a draft under another reason', async () => {
    const e = entry({});
    await showQueue([e]);
    await open(e);
    expect(screen.queryByTestId('foreign-steps')).not.toBeInTheDocument();
  });
});

describe('a foreign bank draft gets D6, not the four steps (AM-130 #2, L-2)', () => {
  const D6 =
    "This bank line is in another currency, and the app does not convert currencies yet. Leave it held for now, or post it through Reject & correct in the business's currency if you know the amount it came to.";

  it('beside a foreign document draft: D5, and no D6', async () => {
    const e = entry({ routing_reason: 'foreign_currency', document_total: '84.00', document_currency: 'USD' });
    await showQueue([e]);
    await open(e);
    const steps = screen.getByTestId('foreign-steps');
    expect([...steps.querySelectorAll('p')].map((p) => p.textContent)).toEqual(D5);
    expect(screen.queryByText(D6)).not.toBeInTheDocument();
    expect(screen.queryByTestId('foreign-bank-note')).not.toBeInTheDocument();
  });

  it('beside a foreign bank draft (no source_document_id): D6 verbatim, and none of D5', async () => {
    const e = entry({
      routing_reason: 'foreign_currency',
      source_document_id: null,
      source_document_name: null,
      document_total: null,
      document_currency: null,
    });
    await showQueue([e]);
    await userEvent.click(screen.getByText(e.description!));
    await screen.findByText('Routing reason');
    const note = screen.getByTestId('foreign-bank-note');
    expect([...note.querySelectorAll('p')].map((p) => p.textContent)).toEqual([D6]);
    expect(screen.queryByTestId('foreign-steps')).not.toBeInTheDocument();
    for (const line of D5) expect(screen.queryByText(line)).not.toBeInTheDocument();
    // Still no totals block on a bank draft (choice 10).
    expect(screen.queryByTestId('document-totals')).not.toBeInTheDocument();
  });

  it('a bank draft under another reason gets neither', async () => {
    const e = entry({ source_document_id: null, source_document_name: null, document_total: null });
    await showQueue([e]);
    await userEvent.click(screen.getByText(e.description!));
    await screen.findByText('Routing reason');
    expect(screen.queryByTestId('foreign-bank-note')).not.toBeInTheDocument();
    expect(screen.queryByTestId('foreign-steps')).not.toBeInTheDocument();
  });
});

describe('other open items beside the totals (item 7, R1 #4)', () => {
  it('the related document and a possible bank entry show beside the totals', async () => {
    const e = entry({
      routing_reason: 'total_mismatch',
      related_document_id: 42,
      related_document_name: 'original-invoice.pdf',
      related_document_url: 'https://example.invalid/original-invoice.pdf',
      possible_bank_draft_state_id: 'state-1',
      possible_bank_draft_txn_summary: {
        amount: '113.00',
        date: '2026-11-21',
        counterparty_name: 'Invented Supplier',
        currency: 'CAD',
      },
      possible_bank_draft_entry_id: 'entry-9',
    });
    await showQueue([e]);
    const totals = (await open(e))!;
    expect(within(totals).getByRole('link', { name: 'original-invoice.pdf' })).toBeInTheDocument();
    expect(within(totals).getByText(/^Related document:/)).toBeInTheDocument();
    expect(
      within(totals).getByText('May belong to a waiting bank entry: 113.00 CAD on 2026-11-21 (Invented Supplier)'),
    ).toBeInTheDocument();
  });

  it('the suspected duplicate and the rationale keep their own blocks', async () => {
    const e = entry({
      routing_reason: 'total_mismatch',
      agent_rationale: 'Invented rationale.',
      suspected_duplicate_of_id: 9,
      suspected_duplicate_of_name: 'copy.pdf',
    });
    await showQueue([e]);
    await open(e);
    expect(screen.getByText('Agent rationale')).toBeInTheDocument();
    expect(screen.getByText('Invented rationale.')).toBeInTheDocument();
    expect(screen.getByText(/This document may be a duplicate of copy\.pdf/)).toBeInTheDocument();
  });
});

describe('Approve refusals in the server words (item 6)', () => {
  it.each([
    [{ code: 'foreign_currency_requires_correction', detail: 'Invented: this draft is in another currency.' }],
    [{ code: 'tax_condition_open', detail: 'Invented: a tax condition is open on this draft.' }],
  ])('a resolved 409 shows its detail', async (body) => {
    const e = entry({});
    await showQueue([e]);
    await open(e);
    post.mockResolvedValue({ status: 409, data: body });
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm approve' }));
    expect(await screen.findByText(body.detail)).toBeInTheDocument();
    expect(screen.queryByText('Approval failed.')).not.toBeInTheDocument();
    await waitFor(() => expect(post).toHaveBeenCalledWith(`/api/accounting/review/${e.id}/approve/`, {}));
  });
});

describe('the comparison helpers', () => {
  it('toCents reads decimals exactly, without floats', () => {
    expect(toCents('113.00')).toBe(11300n);
    expect(toCents('-20.00')).toBe(-2000n);
    expect(toCents('0.1')).toBe(10n);
    expect(toCents('20.005')).toBe(2001n);
    expect(toCents('20.004')).toBe(2000n);
    expect(toCents(12)).toBe(1200n);
    expect(toCents('90071992547409.93')).toBe(9007199254740993n);
    expect(toCents('abc')).toBeNull();
    expect(toCents('')).toBeNull();
    expect(toCents(null)).toBeNull();
  });

  it('checkTotals compares on every reason, by size for credit notes, never for foreign', () => {
    const base = { document_total: '50.00', total_debits: '50.00', routing_reason: 'duplicate_suspected' };
    expect(checkTotals(base)).toBe('equal');
    expect(checkTotals({ ...base, total_debits: '50.01' })).toBe('differ');
    expect(checkTotals({ ...base, document_total: '-50.00' })).toBe('differ');
    expect(checkTotals({ ...base, document_total: '-50.00', routing_reason: 'credit_note_issued_manual_review' })).toBe('equal');
    expect(checkTotals({ ...base, total_debits: '1.00', routing_reason: 'foreign_currency' })).toBe('foreign');
    expect(checkTotals({ ...base, document_total: null })).toBe('no_total');
    expect(checkTotals({ ...base, total_debits: null })).toBe('unknown');
  });
});

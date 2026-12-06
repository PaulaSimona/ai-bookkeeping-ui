// S98 A1b-4-UI (D6; backend A1b-4, report §4): the "Problems only" filter's
// query string and the retry request — the body is {confirm} and nothing
// else, and every refusal comes back in the server's own words.
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { bankRowParams, retryBankRow, type BankRetryPlan } from '@/hooks/useStaffBankRows';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const ROW = '5a5a5a5a-0000-4000-8000-00000000a1b4';
const FEED = 'f0f0f0f0-0000-4000-8000-0000000000f0';
const RETRY_URL = `/api/accounting/staff/bank-rows/${ROW}/retry/`;
const FALLBACK = 'Could not retry the ticket.';
const LIMIT = 'The hourly limit for this action has been reached. Try again later.';

// A plan exactly as the server sends it (report §4.1): the ticket BEFORE.
const RETRY_PLAN: BankRetryPlan = {
  row_id: ROW,
  row: { date: '2026-08-14', direction: 'money_out', amount: '42.00', currency: 'CAD' },
  ticket: {
    before: {
      status: 'failed',
      routing_reason: null,
      attempts: 5,
      reap_count: 2,
      last_error_code: 'timeout',
      next_attempt_at: '2026-12-03T18:40:00.123456Z',
    },
    after: { status: 'pending', routing_reason: null, attempts: 0 },
  },
  org_eligible: true,
};

const ok = (executed: boolean, plan: unknown) => ({ status: 200, data: { executed, plan } });

beforeEach(() => {
  post.mockReset();
});

describe('the Problems only filter', () => {
  it('sends problems=1 when it is ticked', () => {
    expect(bankRowParams({ problems: true })).toEqual({ problems: '1' });
  });

  it('sends nothing for it when it is not ticked or not set', () => {
    expect(bankRowParams({ problems: false })).toEqual({});
    expect(bankRowParams({ problems: undefined })).toEqual({});
    expect(bankRowParams({})).toEqual({});
  });

  it('combines with every other filter', () => {
    expect(
      bankRowParams({
        ticketStatus: 'failed',
        possibleDuplicate: true,
        bankAccountId: FEED,
        dateFrom: '2026-08-01',
        dateTo: '2026-08-31',
        problems: true,
      }),
    ).toEqual({
      ticket_status: 'failed',
      possible_duplicate: '1',
      bank_account_id: FEED,
      date_from: '2026-08-01',
      date_to: '2026-08-31',
      problems: '1',
    });
    // Unticked beside the others: the others alone.
    expect(
      bankRowParams({
        ticketStatus: 'needs_review',
        possibleDuplicate: true,
        bankAccountId: FEED,
        dateFrom: '2026-08-01',
        dateTo: '2026-08-31',
        problems: false,
      }),
    ).toEqual({
      ticket_status: 'needs_review',
      possible_duplicate: '1',
      bank_account_id: FEED,
      date_from: '2026-08-01',
      date_to: '2026-08-31',
    });
  });
});

describe('retry a stuck ticket', () => {
  it('asks for the plan with the body {confirm: false} and nothing else', async () => {
    post.mockResolvedValue(ok(false, RETRY_PLAN));

    const outcome = await retryBankRow(ROW, false);

    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]).toEqual([RETRY_URL, { confirm: false }]);
    expect(outcome).toEqual({ ok: true, executed: false, plan: RETRY_PLAN });
  });

  it('confirms with the body {confirm: true} and nothing else', async () => {
    post.mockResolvedValue(ok(true, RETRY_PLAN));

    const outcome = await retryBankRow(ROW, true);

    expect(post.mock.calls[0]).toEqual([RETRY_URL, { confirm: true }]);
    expect(outcome).toEqual({ ok: true, executed: true, plan: RETRY_PLAN });
  });

  it('counts a confirm as carried out only when the server says executed true', async () => {
    post.mockResolvedValue(ok(false, RETRY_PLAN));
    expect(await retryBankRow(ROW, true)).toEqual({ ok: true, executed: false, plan: RETRY_PLAN });
  });

  // Report §4.1, in the server's order and words.
  const REFUSALS: [string, string][] = [
    ['row_excluded', 'This row is excluded; it has left the books.'],
    ['bank_pending', 'This transaction is still pending at the bank.'],
    ['no_ticket', 'This row has no ticket to retry.'],
    ['already_pending', 'This ticket is already waiting for the agent.'],
    [
      'not_retryable',
      'Only a failed ticket, or one in review for a bank escalation reason, can be retried.',
    ],
    ['has_entry', 'This ticket holds an entry; a retry would draft a second one.'],
    ['settled_match', 'This row is already matched in the books.'],
  ];

  it.each(REFUSALS)('hands back a 409 %s with its code and its own words', async (code, detail) => {
    post.mockResolvedValue({ status: 409, data: { code, detail } });

    const outcome = await retryBankRow(ROW, false);

    expect(outcome).toEqual({
      ok: false,
      refusal: { status: 409, code, detail, context: { code, detail } },
    });
  });

  it('reports the staff lane 404 as not found, and invents no plan', async () => {
    post.mockResolvedValue({ status: 404, data: { detail: 'Not found.' } });

    expect(await retryBankRow(ROW, false)).toEqual({
      ok: false,
      refusal: { status: 404, detail: 'Not found', context: { detail: 'Not found.' } },
    });
  });

  it('reads a 429 as the hourly limit of the action', async () => {
    const throttled = 'Request was throttled. Expected available in 3600 seconds.';
    post.mockResolvedValue({ status: 429, data: { detail: throttled } });

    expect(await retryBankRow(ROW, false)).toEqual({
      ok: false,
      refusal: { status: 429, detail: LIMIT, context: { detail: throttled } },
    });
  });

  it('hands back a 400 in the words the server gave', async () => {
    post.mockResolvedValueOnce({ status: 400, data: { detail: 'The body must be an object.' } });
    expect(await retryBankRow(ROW, false)).toEqual({
      ok: false,
      refusal: {
        status: 400,
        code: undefined,
        detail: 'The body must be an object.',
        context: { detail: 'The body must be an object.' },
      },
    });

    post.mockResolvedValueOnce({ status: 400, data: { confirm: 'Must be true or false.' } });
    expect(await retryBankRow(ROW, false)).toEqual({
      ok: false,
      refusal: {
        status: 400,
        code: undefined,
        detail: 'Must be true or false.',
        context: { confirm: 'Must be true or false.' },
      },
    });
  });

  it('says it could not retry when no answer came at all', async () => {
    post.mockRejectedValue(new Error('network down'));

    expect(await retryBankRow(ROW, true)).toEqual({
      ok: false,
      refusal: { detail: FALLBACK, context: {} },
    });
  });
});

// InternalBankRows (S98 A1b-4-UI, D6; backend A1b-4, report §4): the
// "Problems only" filter, the ticket's counters in the row's pane, and the
// Retry button with its plan. Retry is offered exactly when the server says
// retry_allowed, to every staff viewer; it asks for the plan first (confirm
// false), shows it, and sends the same request with confirm true on Confirm.
// The error's text (last_error) is never on the page.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { type BankRetryPlan, type BankRow } from '@/hooks/useStaffBankRows';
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
const ORG = '31313131-0000-4000-8000-000000000031';
const FEED = 'f4f4f4f4-0000-4000-8000-0000000000f4';
const STUCK_ID = 'a1b4a1b4-0000-4000-8000-000000000001';
const REAPED_ID = 'a1b4a1b4-0000-4000-8000-000000000002';
const HELD_ID = 'a1b4a1b4-0000-4000-8000-000000000003';
const BARE_ID = 'a1b4a1b4-0000-4000-8000-000000000004';
const FRESH_ID = 'a1b4a1b4-0000-4000-8000-000000000005';
const OLD_ID = 'a1b4a1b4-0000-4000-8000-000000000006';
const RETRY_URL = (id: string) => `/api/accounting/staff/bank-rows/${id}/retry/`;

const NEXT_AT = '2026-12-03T18:40:00.123456Z';
const RETRY_TITLE = 'Retry this ticket?';
const RETRY_DONE = 'Sent back to the agent. It drafts this line on its next run.';
const NOT_CARRIED_OUT = 'The server did not carry this out.';
const SENTENCE = 'The agent drafts this line again on its next run. Nothing is posted until then.';
const NOT_ELIGIBLE =
  'This business has no active subscription. The ticket waits and is drafted only when the subscription is active again.';
const LIMIT = 'The hourly limit for this action has been reached. Try again later.';
const ROW_GONE = 'This row is no longer available.';
const REAPED_LABEL = 'Picked up again too many times';

// A row as the server sends it after A1b-4 (report §4.2).
const bankRow = (over: Partial<BankRow> = {}): BankRow => ({
  id: STUCK_ID,
  org_id: ORG,
  org_name: 'Invented Signs Ltd',
  bank_account_id: FEED,
  bank_account_name: 'Operating chequing',
  feed_mask: '6060',
  feed_account_code: '1010',
  date: '2026-08-14',
  direction: 'money_out',
  amount: '42.00',
  currency: 'CAD',
  counterparty_name: 'Invented Courier',
  description: 'STUCK LINE 0001',
  source: 'plaid',
  suggested_match: null,
  settled_match: null,
  row_kind: 'unmatched',
  pending: false,
  excluded: false,
  excluded_reason: '',
  ticket_status: 'failed',
  ticket_status_label: 'Failed',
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
  attempts: 5,
  reap_count: 2,
  last_error_code: 'timeout',
  next_attempt_at: NEXT_AT,
  retry_allowed: true,
  ...over,
});

// A failed ticket the server says can be retried.
const STUCK = bankRow();
// In review for a bank escalation reason, retryable; it never failed a call.
const REAPED = bankRow({
  id: REAPED_ID,
  date: '2026-08-20',
  direction: 'money_in',
  amount: '310.55',
  description: 'REAPED LINE 0002',
  ticket_status: 'needs_review',
  ticket_status_label: 'Needs Review',
  routing_reason: 'reaped_repeatedly',
  routing_reason_label: REAPED_LABEL,
  attempts: 0,
  reap_count: 3,
  last_error_code: '',
  next_attempt_at: null,
});
// A problem row the server will not retry (it holds an entry): still listed.
const HELD = bankRow({ id: HELD_ID, description: 'HELD ENTRY 0003', retry_allowed: false });
// No ticket at all: null counters, retry_allowed false.
const BARE = bankRow({
  id: BARE_ID,
  description: 'NO TICKET 0004',
  ticket_status: null,
  ticket_status_label: null,
  attempts: null,
  reap_count: null,
  last_error_code: null,
  next_attempt_at: null,
  retry_allowed: false,
});
// A ticket that never failed: 0, 0, '' and null.
const FRESH = bankRow({
  id: FRESH_ID,
  description: 'FRESH LINE 0005',
  ticket_status: 'pending',
  ticket_status_label: 'Pending',
  attempts: 0,
  reap_count: 0,
  last_error_code: '',
  next_attempt_at: null,
  retry_allowed: false,
});
// A read from before A1b-4: none of the five keys.
const OLD: BankRow = (() => {
  const row = bankRow({ id: OLD_ID, description: 'OLD READ 0006' });
  delete row.attempts;
  delete row.reap_count;
  delete row.last_error_code;
  delete row.next_attempt_at;
  delete row.retry_allowed;
  return row;
})();

// The plan exactly as the server sends it (report §4.1): the ticket BEFORE.
const planFor = (row: BankRow, over: Partial<BankRetryPlan> = {}): BankRetryPlan => ({
  row_id: row.id,
  row: { date: row.date, direction: row.direction, amount: row.amount, currency: row.currency },
  ticket: {
    before: {
      status: row.ticket_status ?? 'failed',
      routing_reason: row.routing_reason,
      attempts: row.attempts ?? 0,
      reap_count: row.reap_count ?? 0,
      last_error_code: row.last_error_code ?? '',
      next_attempt_at: row.next_attempt_at ?? null,
    },
    after: { status: 'pending', routing_reason: null, attempts: 0 },
  },
  org_eligible: true,
  ...over,
});

const planned = (executed: boolean, plan: unknown) => ({ status: 200, data: { executed, plan } });

interface Served {
  rows?: BankRow[];
  count?: number;
  // Who GET staff/me/ says the viewer is. Left out: a 404 (role not known).
  me?: 'super' | 'reviewer';
}

const serve = ({ rows = [STUCK, REAPED, HELD, BARE, FRESH], count, me }: Served = {}) => {
  get.mockImplementation((url) => {
    if (url === ME_URL && me) {
      return Promise.resolve({
        status: 200,
        data: {
          is_staff_member: true,
          is_super_user: me === 'super',
          role_type: me === 'super' ? 'super_user' : 'reviewer',
        },
      });
    }
    if (url === ORGS_URL) return Promise.resolve({ status: 200, data: [{ id: ORG, name: 'Invented Signs Ltd' }] });
    if (url === ROWS_URL) {
      return Promise.resolve({
        status: 200,
        data: { count: count ?? rows.length, next: null, previous: null, results: rows },
      });
    }
    return Promise.resolve({ status: 404, data: {} });
  });
};

const rowRequests = (): (Params | undefined)[] =>
  get.mock.calls.filter(([url]) => url === ROWS_URL).map(([, config]) => config?.params);
const lastRowRequest = () => rowRequests().at(-1);

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });

const rowOf = async (description: string) =>
  (await screen.findByText(description)).closest('tr') as HTMLElement;
const openRow = async (user: ReturnType<typeof userEvent.setup>, description: string) => {
  await user.click(await rowOf(description));
  return screen.getByRole('region', { name: 'Bank row detail' });
};
const button = (name: string) => screen.getByRole('button', { name });
const pane = () => screen.queryByRole('region', { name: 'Bank row detail' });
const problemsBox = () => screen.getByRole('checkbox', { name: 'Problems only' });
// A Detail field's value in the pane: the <dd> beside its label.
const field = (container: HTMLElement, label: string) =>
  within(container).getByText(label).nextElementSibling?.textContent;

beforeEach(() => {
  get.mockReset();
  post.mockReset();
});

// ─── The Problems only filter ──────────────────────────────────────────────────

describe('the Problems only filter', () => {
  it('sends problems=1 when ticked, and nothing for it when unticked', async () => {
    const user = userEvent.setup();
    serve();
    render(<InternalBankRows />);
    await rowOf('STUCK LINE 0001');
    expect(lastRowRequest()).toEqual({ page: 1, page_size: 50 });
    expect(problemsBox()).not.toBeChecked();

    await user.click(problemsBox());
    await settle();
    expect(problemsBox()).toBeChecked();
    expect(lastRowRequest()).toEqual({ problems: '1', page: 1, page_size: 50 });

    await user.click(problemsBox());
    await settle();
    expect(lastRowRequest()).toEqual({ page: 1, page_size: 50 });
  });

  it('combines with every other filter', async () => {
    const user = userEvent.setup();
    serve();
    render(<InternalBankRows />);
    await rowOf('STUCK LINE 0001');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Ticket status' }), 'failed');
    await user.click(screen.getByRole('checkbox', { name: 'Possible duplicates only' }));
    await user.click(problemsBox());
    fireEvent.change(screen.getByLabelText('From date'), { target: { value: '2026-08-01' } });
    fireEvent.change(screen.getByLabelText('To date'), { target: { value: '2026-08-31' } });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Feed' }), FEED);
    await settle();
    expect(lastRowRequest()).toEqual({
      ticket_status: 'failed',
      possible_duplicate: '1',
      problems: '1',
      bank_account_id: FEED,
      date_from: '2026-08-01',
      date_to: '2026-08-31',
      page: 1,
      page_size: 50,
    });
  });

  it('goes back to the first page when ticked, as Possible duplicates only does', async () => {
    const user = userEvent.setup();
    serve({ count: 120 });
    render(<InternalBankRows />);
    await rowOf('STUCK LINE 0001');

    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(await screen.findByText('Page 2 of 3')).toBeInTheDocument();

    await user.click(problemsBox());
    expect(await screen.findByText('Page 1 of 3')).toBeInTheDocument();
    expect(lastRowRequest()).toEqual({ problems: '1', page: 1, page_size: 50 });
    expect(rowRequests()).not.toContainEqual({ problems: '1', page: 2, page_size: 50 });
  });

  it('keeps a problem row the server will not retry in the list, with no Retry', async () => {
    const user = userEvent.setup();
    serve({ rows: [HELD] });
    render(<InternalBankRows />);
    await user.click(await screen.findByRole('checkbox', { name: 'Problems only' }));
    await settle();
    expect(lastRowRequest()).toEqual({ problems: '1', page: 1, page_size: 50 });

    const opened = await openRow(user, 'HELD ENTRY 0003');
    expect(field(opened, 'Ticket')).toBe('Failed');
    expect(within(opened).queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });
});

// ─── The ticket's counters ─────────────────────────────────────────────────────

describe("the ticket's counters in the row's pane", () => {
  it('shows Attempts, Reaped, Last error and Next attempt after Routing reason, as sent', async () => {
    const user = userEvent.setup();
    serve();
    render(<InternalBankRows />);
    const opened = await openRow(user, 'STUCK LINE 0001');

    expect(field(opened, 'Attempts')).toBe('5');
    expect(field(opened, 'Reaped')).toBe('2');
    expect(field(opened, 'Last error')).toBe('timeout');
    // The server's own string, untouched (as Reported shows reported_at).
    expect(field(opened, 'Next attempt')).toBe(NEXT_AT);

    // In that order, right after Routing reason.
    const labels = within(opened)
      .getAllByRole('term')
      .map((term) => term.textContent);
    const at = labels.indexOf('Routing reason');
    expect(labels.slice(at, at + 5)).toEqual([
      'Routing reason',
      'Attempts',
      'Reaped',
      'Last error',
      'Next attempt',
    ]);
  });

  it("shows a ticket that never failed as 0, 0 and dashes for '' and null", async () => {
    const user = userEvent.setup();
    serve();
    render(<InternalBankRows />);
    const opened = await openRow(user, 'FRESH LINE 0005');

    expect(field(opened, 'Attempts')).toBe('0');
    expect(field(opened, 'Reaped')).toBe('0');
    expect(field(opened, 'Last error')).toBe('—');
    expect(field(opened, 'Next attempt')).toBe('—');
  });

  it('shows none of the four on a row with no ticket', async () => {
    const user = userEvent.setup();
    serve();
    render(<InternalBankRows />);
    const opened = await openRow(user, 'NO TICKET 0004');

    expect(field(opened, 'Ticket')).toBe('—');
    for (const label of ['Attempts', 'Reaped', 'Last error', 'Next attempt']) {
      expect(within(opened).queryByText(label)).not.toBeInTheDocument();
    }
  });
});

// ─── The Retry button ──────────────────────────────────────────────────────────

describe('who is offered Retry, and on which row', () => {
  it('never offers Retry when retry_allowed is false, missing, or the row has no ticket', async () => {
    const user = userEvent.setup();
    serve({ rows: [HELD, OLD, BARE, FRESH], me: 'super' });
    render(<InternalBankRows />);
    await settle();

    for (const description of ['HELD ENTRY 0003', 'OLD READ 0006', 'NO TICKET 0004', 'FRESH LINE 0005']) {
      const opened = await openRow(user, description);
      expect(within(opened).getByText(description)).toBeInTheDocument();
      expect(within(opened).queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
    }
    expect(post).not.toHaveBeenCalled();
  });

  it.each([
    ['an assigned reviewer', 'reviewer' as const],
    ['a super user', 'super' as const],
    ['a viewer whose role is not known yet', undefined],
  ])('offers Retry on a row the server allows, to %s', async (_who, me) => {
    const user = userEvent.setup();
    serve({ me });
    render(<InternalBankRows />);
    await settle();

    const stuck = await openRow(user, 'STUCK LINE 0001');
    expect(within(stuck).getByRole('button', { name: 'Retry' })).toBeEnabled();
    const reaped = await openRow(user, 'REAPED LINE 0002');
    expect(within(reaped).getByRole('button', { name: 'Retry' })).toBeEnabled();
    expect(post).not.toHaveBeenCalled();
  });
});

describe('the retry: plan first, then the confirm', () => {
  it('asks for the plan with exactly {confirm: false}, and shows it', async () => {
    const user = userEvent.setup();
    serve();
    post.mockResolvedValueOnce(planned(false, planFor(STUCK)));
    render(<InternalBankRows />);
    await openRow(user, 'STUCK LINE 0001');

    await user.click(button('Retry'));
    expect(await screen.findByRole('heading', { name: RETRY_TITLE })).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]).toEqual([RETRY_URL(STUCK_ID), { confirm: false }]);

    const plan = screen.getByRole('region', { name: 'Retry plan' });
    expect(within(plan).getByText('Date').nextElementSibling?.textContent).toBe('2026-08-14');
    expect(within(plan).getByText('Amount').nextElementSibling?.textContent).toBe(
      'Money out 42.00 CAD',
    );
    expect(
      within(plan).getByText('Now: Failed · — · attempts 5 · reaped 2 · last error timeout'),
    ).toBeInTheDocument();
    expect(within(plan).getByText('After: Pending · attempts 0')).toBeInTheDocument();
    expect(within(plan).getByText(SENTENCE)).toBeInTheDocument();
    expect(within(plan).queryByText(NOT_ELIGIBLE)).not.toBeInTheDocument();
  });

  it("names the status and reason by the row's labels, and a '' error as a dash", async () => {
    const user = userEvent.setup();
    serve();
    post.mockResolvedValueOnce(planned(false, planFor(REAPED)));
    render(<InternalBankRows />);
    await openRow(user, 'REAPED LINE 0002');

    await user.click(button('Retry'));
    const plan = await screen.findByRole('region', { name: 'Retry plan' });
    expect(
      within(plan).getByText(
        `Now: Needs Review · ${REAPED_LABEL} · attempts 0 · reaped 3 · last error —`,
      ),
    ).toBeInTheDocument();
    expect(within(plan).getByText('Amount').nextElementSibling?.textContent).toBe(
      'Money in 310.55 CAD',
    );
  });

  it("shows a plan code the row does not carry exactly as it was sent", async () => {
    const user = userEvent.setup();
    serve();
    // The ticket moved since the list was read: the plan's codes are not the row's.
    const moved = planFor(STUCK);
    moved.ticket.before = {
      ...moved.ticket.before,
      status: 'needs_review',
      routing_reason: 'drain_error_repeated',
    };
    post.mockResolvedValueOnce(planned(false, moved));
    render(<InternalBankRows />);
    await openRow(user, 'STUCK LINE 0001');

    await user.click(button('Retry'));
    const plan = await screen.findByRole('region', { name: 'Retry plan' });
    expect(
      within(plan).getByText(
        'Now: needs_review · drain_error_repeated · attempts 5 · reaped 2 · last error timeout',
      ),
    ).toBeInTheDocument();
    expect(plan).not.toHaveTextContent('Failed');
  });

  it('warns when the business has no active subscription, and Confirm stays available', async () => {
    const user = userEvent.setup();
    serve();
    post
      .mockResolvedValueOnce(planned(false, planFor(STUCK, { org_eligible: false })))
      .mockResolvedValueOnce(planned(true, planFor(STUCK, { org_eligible: false })));
    render(<InternalBankRows />);
    await openRow(user, 'STUCK LINE 0001');

    await user.click(button('Retry'));
    const plan = await screen.findByRole('region', { name: 'Retry plan' });
    expect(within(plan).getByText(NOT_ELIGIBLE)).toBeInTheDocument();
    expect(button('Confirm')).toBeEnabled();

    await user.click(button('Confirm'));
    expect(await screen.findByText(RETRY_DONE)).toBeInTheDocument();
    expect(post.mock.calls[1]).toEqual([RETRY_URL(STUCK_ID), { confirm: true }]);
  });

  it('confirms with exactly {confirm: true}, says so, closes the pane and reads the list again', async () => {
    const user = userEvent.setup();
    serve();
    post
      .mockResolvedValueOnce(planned(false, planFor(STUCK)))
      .mockResolvedValueOnce(planned(true, planFor(STUCK)));
    render(<InternalBankRows />);
    await openRow(user, 'STUCK LINE 0001');
    await user.click(button('Retry'));
    await screen.findByRole('heading', { name: RETRY_TITLE });

    await user.click(button('Confirm'));

    expect(await screen.findByText(RETRY_DONE)).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(2);
    expect(post.mock.calls[0]).toEqual([RETRY_URL(STUCK_ID), { confirm: false }]);
    expect(post.mock.calls[1]).toEqual([RETRY_URL(STUCK_ID), { confirm: true }]);
    await waitFor(() => expect(rowRequests()).toHaveLength(2));
    await rowOf('STUCK LINE 0001');
    expect(screen.queryByRole('heading', { name: RETRY_TITLE })).not.toBeInTheDocument();
    expect(pane()).not.toBeInTheDocument();
    expect(screen.queryByText(NOT_CARRIED_OUT)).not.toBeInTheDocument();
  });

  it('claims nothing when the confirm comes back not executed: names the row and reads the list again', async () => {
    const user = userEvent.setup();
    serve();
    post
      .mockResolvedValueOnce(planned(false, planFor(STUCK)))
      .mockResolvedValueOnce(planned(false, planFor(STUCK)));
    render(<InternalBankRows />);
    await openRow(user, 'STUCK LINE 0001');
    await user.click(button('Retry'));
    await screen.findByRole('heading', { name: RETRY_TITLE });

    await user.click(button('Confirm'));

    const notice = (await screen.findByText(NOT_CARRIED_OUT)).closest('[role="alert"]') as HTMLElement;
    expect(within(notice).getByText('a1b4a1b4')).toHaveAttribute('title', STUCK_ID);
    expect(post.mock.calls[1]).toEqual([RETRY_URL(STUCK_ID), { confirm: true }]);
    expect(screen.queryByText(RETRY_DONE)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: RETRY_TITLE })).not.toBeInTheDocument();
    await waitFor(() => expect(rowRequests()).toHaveLength(2));
    // The list is back (the row is still in it, and its pane may stay open).
    expect((await screen.findAllByText('STUCK LINE 0001')).length).toBeGreaterThan(0);
    expect(screen.getByText(NOT_CARRIED_OUT)).toBeInTheDocument();
    expect(screen.queryByText(RETRY_DONE)).not.toBeInTheDocument();
  });

  it('keeps the confirm open when the connection is lost, and Confirm sends the same request again', async () => {
    const user = userEvent.setup();
    serve();
    post
      .mockResolvedValueOnce(planned(false, planFor(STUCK)))
      .mockRejectedValueOnce(new Error('network down'));
    render(<InternalBankRows />);
    await openRow(user, 'STUCK LINE 0001');
    await user.click(button('Retry'));
    await screen.findByRole('heading', { name: RETRY_TITLE });

    await user.click(button('Confirm'));

    const failure = await screen.findByRole('alert');
    expect(failure.textContent).toBe('Could not retry the ticket.');
    expect(screen.getByRole('heading', { name: RETRY_TITLE })).toBeInTheDocument();
    expect(button('Confirm')).toBeEnabled();
    expect(button('Cancel')).toBeEnabled();
    expect(screen.queryByText(RETRY_DONE)).not.toBeInTheDocument();
    expect(screen.queryByText(NOT_CARRIED_OUT)).not.toBeInTheDocument();
    expect(rowRequests()).toHaveLength(1);

    post.mockResolvedValueOnce(planned(true, planFor(STUCK)));
    await user.click(button('Confirm'));
    expect(await screen.findByText(RETRY_DONE)).toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(3);
    expect(post.mock.calls[2]).toEqual([RETRY_URL(STUCK_ID), { confirm: true }]);
  });

  it('does nothing on Cancel: no confirm is sent', async () => {
    const user = userEvent.setup();
    serve();
    post.mockResolvedValueOnce(planned(false, planFor(STUCK)));
    render(<InternalBankRows />);
    await openRow(user, 'STUCK LINE 0001');
    await user.click(button('Retry'));
    await screen.findByRole('heading', { name: RETRY_TITLE });

    await user.click(button('Cancel'));
    expect(screen.queryByRole('heading', { name: RETRY_TITLE })).not.toBeInTheDocument();
    expect(post).toHaveBeenCalledTimes(1);
    expect(pane()).toBeInTheDocument();
  });
});

describe('a retry the server refuses', () => {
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

  it.each(REFUSALS)('shows a 409 %s at the dry run in its own words, with its code', async (code, detail) => {
    const user = userEvent.setup();
    serve();
    post.mockResolvedValueOnce({ status: 409, data: { code, detail } });
    render(<InternalBankRows />);
    await openRow(user, 'STUCK LINE 0001');

    await user.click(button('Retry'));
    const refusal = await screen.findByRole('alert');
    expect(refusal).toHaveTextContent(detail);
    expect(within(refusal).getByText(code)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: RETRY_TITLE })).not.toBeInTheDocument();
    expect(pane()).toBeInTheDocument();
    expect(rowRequests()).toHaveLength(1);
  });

  it('shows a 409 at the confirm in its own words: the dialog closes, nothing is claimed', async () => {
    const user = userEvent.setup();
    serve();
    const detail = 'This ticket is already waiting for the agent.';
    post
      .mockResolvedValueOnce(planned(false, planFor(STUCK)))
      .mockResolvedValueOnce({ status: 409, data: { code: 'already_pending', detail } });
    render(<InternalBankRows />);
    await openRow(user, 'STUCK LINE 0001');
    await user.click(button('Retry'));
    await screen.findByRole('heading', { name: RETRY_TITLE });

    await user.click(button('Confirm'));
    const refusal = await screen.findByRole('alert');
    expect(refusal).toHaveTextContent(detail);
    expect(within(refusal).getByText('already_pending')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: RETRY_TITLE })).not.toBeInTheDocument();
    expect(screen.queryByText(RETRY_DONE)).not.toBeInTheDocument();
    expect(rowRequests()).toHaveLength(1);
  });

  it('says the row is no longer available on a 404, with a refresh', async () => {
    const user = userEvent.setup();
    serve();
    post.mockResolvedValueOnce({ status: 404, data: { detail: 'Not found.' } });
    render(<InternalBankRows />);
    await openRow(user, 'STUCK LINE 0001');

    await user.click(button('Retry'));
    const refusal = await screen.findByRole('alert');
    expect(refusal).toHaveTextContent(ROW_GONE);
    expect(refusal).not.toHaveTextContent('Not found.');
    await user.click(within(refusal).getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(rowRequests()).toHaveLength(2));
  });

  it('reads a 429 as the hourly limit', async () => {
    const user = userEvent.setup();
    serve();
    const throttled = 'Request was throttled. Expected available in 3600 seconds.';
    post.mockResolvedValueOnce({ status: 429, data: { detail: throttled } });
    render(<InternalBankRows />);
    await openRow(user, 'STUCK LINE 0001');

    await user.click(button('Retry'));
    const refusal = await screen.findByRole('alert');
    expect(refusal.textContent).toBe(LIMIT);
  });

  it('shows a 400 in the words the server gave', async () => {
    const user = userEvent.setup();
    serve();
    post
      .mockResolvedValueOnce({ status: 400, data: { detail: 'The body must be an object.' } })
      .mockResolvedValueOnce({ status: 400, data: { confirm: 'Must be true or false.' } });
    render(<InternalBankRows />);
    await openRow(user, 'STUCK LINE 0001');

    await user.click(button('Retry'));
    expect(await screen.findByRole('alert')).toHaveTextContent('The body must be an object.');

    await user.click(button('Retry'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Must be true or false.'));
    expect(screen.getByRole('alert')).not.toHaveTextContent('The body must be an object.');
  });
});

describe("the error's text is never on the page", () => {
  it('a row and a plan that wrongly carry last_error never show it', async () => {
    const user = userEvent.setup();
    const leaky = { ...STUCK, last_error: 'SECRET-TEXT' } as BankRow;
    serve({ rows: [leaky] });
    const plan = planFor(STUCK);
    const leakyPlan = {
      ...plan,
      last_error: 'SECRET-TEXT',
      ticket: { ...plan.ticket, before: { ...plan.ticket.before, last_error: 'SECRET-TEXT' } },
    };
    post.mockResolvedValueOnce(planned(false, leakyPlan));
    render(<InternalBankRows />);

    await rowOf('STUCK LINE 0001');
    expect(document.body).not.toHaveTextContent('SECRET-TEXT');
    await openRow(user, 'STUCK LINE 0001');
    expect(document.body).not.toHaveTextContent('SECRET-TEXT');
    await user.click(button('Retry'));
    await screen.findByRole('region', { name: 'Retry plan' });
    expect(document.body).not.toHaveTextContent('SECRET-TEXT');
    expect(document.body.innerHTML).not.toContain('SECRET-TEXT');
  });
});

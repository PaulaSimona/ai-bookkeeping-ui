// S98 G15 B5-UI (AM-210 OD-B5-17, AM-240): Settings → Security → Delete account,
// and the FAQ answer. The approved strings below are copied character for
// character from items/G15/G15_B5UI_TEXTS_APPROVED_2026-12-16.md; the fixtures
// are invented. Error sentences in the fixtures deliberately differ from every
// approved string, to prove the UI shows the server's own words.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { DeleteAccountSection } from './DeleteAccountSection';
import { FAQ } from '@/views/faq';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), delete: vi.fn(), put: vi.fn(), patch: vi.fn() },
}));

const get = api.get as unknown as Mock<(url: string) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body: unknown) => Promise<unknown>>;
const del = api.delete as unknown as Mock<(url: string) => Promise<unknown>>;

const URL_STATUS = '/api/accounting/account-deletion/';
const URL_PREVIEW = '/api/accounting/account-deletion/preview/';

// ─── The approved texts (verbatim) ────────────────────────────────────────────
const S1_TEXT =
  'Delete your account and the books of every business you own alone. You have 7 days to change your mind.';
const S1_BUTTON = 'Delete my account…';
const S2_TITLE = 'Delete your account?';
const S2_DELETED = 'Deleted, with all their books:';
const S2_LEFT = 'You only leave these businesses (they are not deleted):';
const S2_RA =
  'Receipt Automation plan: will not renew. It ends when the account is deleted, with no refund for the unused part.';
const S2_PLAN_LATER =
  'Bookkeeping Service plan: will not renew. It ends when the account is deleted, with no refund for the unused part.';
const NOTICE =
  'Tax law may require you to keep your business records. Download your reports and documents before you confirm: we cannot restore anything after the deletion.';
const S4_CANCELLED = 'The deletion is cancelled. Your account and your books stay as they are.';
const STARTED = 'The deletion has started and can no longer be cancelled.';
const FAQ_ANSWER =
  'Cancelling does not delete your records. When a Bookkeeping Service subscription ends, its screens and exports are no longer available, so download your reports before it ends. Deleting a document in Receipt Automation erases the file from storage. To delete your account, go to Settings, choose Delete account, enter your password and type DELETE. Your account and the books of every business you own alone are deleted on or shortly after 7 days; until then you can sign in, download your reports and cancel the deletion. Your paid plans do not renew, accountants who work in your businesses lose access, and nothing can be restored after the deletion. If you cannot sign in, email support@ai-bookkeeping.ai. Where the law requires records to be kept, they are retained for that period and no longer.';
const s2Intro = (date: string) =>
  `Your account will be deleted on or shortly after ${date}. Until then you can sign in, download your reports and documents, and cancel the deletion in Settings.`;
const s3Message = (date: string) =>
  `Your account will be deleted on or shortly after ${date}. We sent you an e-mail with the details.`;
const s4Text = (date: string) =>
  `Your account will be deleted on or shortly after ${date}. Until then you can sign in and download your reports and documents.`;

// ─── Fixtures (invented) ──────────────────────────────────────────────────────
const PREVIEW_FULL = {
  businesses_deleted: [
    {
      name: 'Maple Rivet Studio',
      documents: 42,
      posted_entries: 17,
      bank_connections: 2,
      other_members: { count: 1, roles: { accountant: 1 } },
      subscriptions: [
        { status: 'active', current_period_end: '2027-03-10T08:00:00Z', ends_before_the_deletion: true },
      ],
    },
    {
      name: 'Quill & Pine Bakery',
      documents: 0,
      posted_entries: 0,
      bank_connections: 0,
      other_members: { count: 0, roles: {} },
      subscriptions: [],
    },
  ],
  businesses_left: [{ name: 'Harbour Lane Consulting' }],
  receipt_automation_subscription: true,
  completes_at: '2027-03-12T23:30:00Z',
  export_path: '/accounting/reports',
  notice: NOTICE,
};

const PREVIEW_BARE = {
  businesses_deleted: [
    {
      name: 'Northwind Tiles',
      documents: 5,
      posted_entries: 3,
      bank_connections: 1,
      other_members: { count: 2, roles: { accountant: 2 } },
      subscriptions: [
        { status: 'active', current_period_end: '2027-04-01T00:00:00Z', ends_before_the_deletion: false },
      ],
    },
  ],
  businesses_left: [],
  receipt_automation_subscription: false,
  completes_at: '2027-03-12T23:30:00Z',
  export_path: '/reports',
  notice: NOTICE,
};

const pending = (scheduled_for = '2027-03-12T23:30:00Z') => ({
  status: 'pending',
  requested_at: '2027-03-05T23:30:00Z',
  scheduled_for,
  plan_end_pending: false,
});

const routeGets = (deletion: unknown, preview: unknown = { status: 200, data: PREVIEW_FULL }) => {
  get.mockImplementation(async (url: string) => {
    if (url === URL_STATUS) return { status: 200, data: { deletion } };
    if (url === URL_PREVIEW) return preview;
    throw new Error(`unexpected GET ${url}`);
  });
};

const renderSection = () =>
  render(
    <MemoryRouter>
      <DeleteAccountSection />
    </MemoryRouter>,
  );

const user = () => userEvent.setup();

const openWindow = async (u: ReturnType<typeof userEvent.setup>) => {
  await u.click(await screen.findByRole('button', { name: S1_BUTTON }));
  return screen.findByRole('dialog', { name: S2_TITLE });
};

// Every visible line of the window, in order: headings, paragraphs, list items
// that hold text directly, field labels and buttons.
const windowLines = (dialog: HTMLElement) =>
  Array.from(dialog.querySelectorAll('h3, p, li, label, button'))
    .filter((el) => !(el.tagName === 'LI' && el.querySelector('p')))
    .map((el) => el.textContent);

const passwordInput = () => screen.getByLabelText('Password') as HTMLInputElement;
const wordInput = () => screen.getByLabelText('Type DELETE to confirm') as HTMLInputElement;
const deleteButton = () => screen.getByRole('button', { name: 'Delete my account' });

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  del.mockReset();
});

// ─── Section 1 ───────────────────────────────────────────────────────────────
describe('Delete account: no deletion open (section 1)', () => {
  it('shows the title, the text and the button, from GET account-deletion/', async () => {
    routeGets(null);
    renderSection();
    expect(await screen.findByRole('button', { name: S1_BUTTON })).toBeEnabled();
    expect(screen.getByRole('heading', { name: 'Delete account' })).toBeInTheDocument();
    expect(screen.getByText(S1_TEXT)).toBeInTheDocument();
    expect(get).toHaveBeenCalledWith(URL_STATUS);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('a preview refusal shows the server sentence as the support link, and no button', async () => {
    const detail = 'Fixture refusal: not here, talk to support (server words).';
    routeGets(null, { status: 409, data: { detail, code: 'account_deletion_refused' } });
    const u = user();
    renderSection();
    await u.click(await screen.findByRole('button', { name: S1_BUTTON }));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe(detail);
    expect(within(alert).getByRole('link', { name: detail })).toHaveAttribute('href', '/support');
    expect(get).toHaveBeenCalledWith(URL_PREVIEW);
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(S1_TEXT)).toBeInTheDocument();
  });
});

// ─── Section 2: the window ───────────────────────────────────────────────────
describe('The confirmation window (section 2)', () => {
  it('shows exactly section 2 from the preview: two deleted businesses, one left, Receipt Automation', async () => {
    routeGets(null);
    const u = user();
    renderSection();
    const dialog = await openWindow(u);
    expect(windowLines(dialog)).toEqual([
      S2_TITLE,
      s2Intro('12 March 2027'),
      S2_DELETED,
      'Maple Rivet Studio: 42 documents, 17 posted entries, 2 bank connections',
      '1 other person loses access (1 accountant)',
      'Bookkeeping Service plan: ends on 10 March 2027 and will not renew.',
      'Quill & Pine Bakery: 0 documents, 0 posted entries, 0 bank connections',
      S2_LEFT,
      'Harbour Lane Consulting',
      S2_RA,
      `${NOTICE} Go to your reports`,
      'Password',
      'Type DELETE to confirm',
      'Keep my account',
      'Delete my account',
    ]);
    // The notice is the preview's field and equals the approved sentence.
    expect(within(dialog).getByText(NOTICE).textContent).toBe(PREVIEW_FULL.notice);
    expect(PREVIEW_FULL.notice).toBe(NOTICE);
    expect(within(dialog).getByRole('link', { name: 'Go to your reports' })).toHaveAttribute(
      'href',
      '/accounting/reports',
    );
    expect(passwordInput()).toHaveAttribute('type', 'password');
    expect(passwordInput()).toHaveAttribute('autocomplete', 'current-password');
    expect(passwordInput()).toHaveFocus();
    // The section's own button is replaced by the window.
    expect(screen.queryByRole('button', { name: S1_BUTTON })).not.toBeInTheDocument();
  });

  it('without a left business or a Receipt Automation plan: those lines are absent', async () => {
    routeGets(null, { status: 200, data: PREVIEW_BARE });
    const u = user();
    renderSection();
    const dialog = await openWindow(u);
    expect(windowLines(dialog)).toEqual([
      S2_TITLE,
      s2Intro('12 March 2027'),
      S2_DELETED,
      'Northwind Tiles: 5 documents, 3 posted entries, 1 bank connection',
      '2 other people lose access (2 accountants)',
      S2_PLAN_LATER,
      `${NOTICE} Go to your reports`,
      'Password',
      'Type DELETE to confirm',
      'Keep my account',
      'Delete my account',
    ]);
    expect(within(dialog).queryByText(S2_LEFT)).not.toBeInTheDocument();
    expect(within(dialog).queryByText(S2_RA)).not.toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Go to your reports' })).toHaveAttribute('href', '/reports');
  });

  // AM-242: each count on its own takes the singular at exactly 1; 0 and 2
  // take the plural. Each field gets 0, 1 and 2 across the four businesses.
  it('AM-242: the singular at 1, the plural at 0 and 2, for each count and for the other people', async () => {
    const business = (
      name: string,
      [documents, posted_entries, bank_connections]: number[],
      other_members: { count: number; roles: Record<string, number> },
    ) => ({ name, documents, posted_entries, bank_connections, other_members, subscriptions: [] });
    routeGets(null, {
      status: 200,
      data: {
        ...PREVIEW_BARE,
        businesses_deleted: [
          business('Aster Ltd', [0, 1, 2], { count: 1, roles: { accountant: 1 } }),
          business('Birch Ltd', [1, 2, 0], { count: 2, roles: { accountant: 2 } }),
          business('Cedar Ltd', [2, 0, 1], { count: 2, roles: { accountant: 1, reviewer: 1 } }),
          business('Dune Ltd', [1, 1, 1], { count: 0, roles: {} }),
        ],
      },
    });
    const u = user();
    renderSection();
    const dialog = await openWindow(u);
    expect(windowLines(dialog).slice(2, 10)).toEqual([
      S2_DELETED,
      'Aster Ltd: 0 documents, 1 posted entry, 2 bank connections',
      '1 other person loses access (1 accountant)',
      'Birch Ltd: 1 document, 2 posted entries, 0 bank connections',
      '2 other people lose access (2 accountants)',
      'Cedar Ltd: 2 documents, 0 posted entries, 1 bank connection',
      '2 other people lose access (1 accountant)',
      'Dune Ltd: 1 document, 1 posted entry, 1 bank connection',
    ]);
    expect(windowLines(dialog)[10]).toBe(`${NOTICE} Go to your reports`);
  });

  it('the notice is the server field as sent, not a UI constant', async () => {
    const notice = 'Fixture notice: whatever the server sends is shown.';
    routeGets(null, { status: 200, data: { ...PREVIEW_BARE, notice } });
    const u = user();
    renderSection();
    const dialog = await openWindow(u);
    expect(within(dialog).getByText(notice)).toBeInTheDocument();
    expect(within(dialog).queryByText(NOTICE)).not.toBeInTheDocument();
  });

  it('"Keep my account" closes the window, sends nothing and clears both fields', async () => {
    routeGets(null);
    const u = user();
    renderSection();
    await openWindow(u);
    await u.type(passwordInput(), 'fixture-pass');
    await u.type(wordInput(), 'DELETE');
    await u.click(screen.getByRole('button', { name: 'Keep my account' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(post).not.toHaveBeenCalled();
    await openWindow(u);
    expect(passwordInput().value).toBe('');
    expect(wordInput().value).toBe('');
  });
});

// ─── The button ──────────────────────────────────────────────────────────────
describe('"Delete my account": a password and the exact word DELETE', () => {
  it.each(['', 'delete', 'Delete', 'DELETE ', ' DELETE'])('disabled for the word %j', async (word) => {
    routeGets(null);
    const u = user();
    renderSection();
    await openWindow(u);
    await u.type(passwordInput(), 'fixture-pass');
    if (word) await u.type(wordInput(), word);
    expect(wordInput().value).toBe(word);
    expect(deleteButton()).toBeDisabled();
  });

  it('disabled with an empty password; enabled for "DELETE" and a password', async () => {
    routeGets(null);
    const u = user();
    renderSection();
    await openWindow(u);
    await u.type(wordInput(), 'DELETE');
    expect(deleteButton()).toBeDisabled();
    await u.type(passwordInput(), 'fixture-pass');
    expect(deleteButton()).toBeEnabled();
  });
});

// ─── POST ────────────────────────────────────────────────────────────────────
describe('The request (POST)', () => {
  it.each([201, 200])('%i: posts exactly {password, confirm}; section 3 message, then section 4', async (code) => {
    routeGets(null);
    post.mockResolvedValue({ status: code, data: { deletion: pending() } });
    del.mockResolvedValue({ status: 200, data: { deletion: null } });
    const u = user();
    renderSection();
    await openWindow(u);
    await u.type(passwordInput(), 'fixture-pass');
    await u.type(wordInput(), 'DELETE');
    await u.click(deleteButton());

    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0][0]).toBe(URL_STATUS);
    expect(post.mock.calls[0][1]).toStrictEqual({ password: 'fixture-pass', confirm: 'DELETE' });
    expect(await screen.findByText(s3Message('12 March 2027'))).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByText(s4Text('12 March 2027'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel deletion' })).toBeInTheDocument();

    // Both fields were cleared: cancel, open the window again, nothing is there.
    await u.click(screen.getByRole('button', { name: 'Cancel deletion' }));
    await openWindow(u);
    expect(passwordInput().value).toBe('');
    expect(wordInput().value).toBe('');
  });

  it.each([
    [400, 'password_required'],
    [400, 'confirm_word'],
    [400, 'wrong_password'],
    [429, 'too_many_attempts'],
    [429, 'too_many_requests'],
    [409, 'account_deletion_refused'],
  ])('%i %s: the server detail as sent, the password cleared, the window open', async (code, errorCode) => {
    const detail = `Fixture server detail for ${errorCode} (not an approved string).`;
    routeGets(null);
    post.mockResolvedValue({ status: code, data: { detail, code: errorCode } });
    const u = user();
    renderSection();
    const dialog = await openWindow(u);
    await u.type(passwordInput(), 'fixture-pass');
    await u.type(wordInput(), 'DELETE');
    await u.click(deleteButton());

    const alert = await within(dialog).findByRole('alert');
    expect(alert.textContent).toBe(detail);
    expect(passwordInput().value).toBe('');
    expect(wordInput().value).toBe('DELETE');
    expect(screen.getByRole('dialog', { name: S2_TITLE })).toBeInTheDocument();
    expect(screen.queryByText(/We sent you an e-mail/)).not.toBeInTheDocument();
  });
});

// ─── Section 4 ───────────────────────────────────────────────────────────────
describe('A pending deletion (section 4)', () => {
  it('shows the date and "Cancel deletion"; 200 → the cancel message, back to section 1', async () => {
    routeGets(pending());
    del.mockResolvedValue({ status: 200, data: { deletion: null } });
    const u = user();
    renderSection();
    expect(await screen.findByText(s4Text('12 March 2027'))).toBeInTheDocument();
    await u.click(screen.getByRole('button', { name: 'Cancel deletion' }));
    expect(del).toHaveBeenCalledWith(URL_STATUS);
    expect(await screen.findByText(S4_CANCELLED)).toBeInTheDocument();
    expect(screen.getByText(S1_TEXT)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: S1_BUTTON })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel deletion' })).not.toBeInTheDocument();
  });

  it('409 → the server detail as sent', async () => {
    const detail = 'Fixture: too late to cancel (server words).';
    routeGets(pending());
    del.mockResolvedValue({ status: 409, data: { detail, code: 'deletion_started' } });
    const u = user();
    renderSection();
    await u.click(await screen.findByRole('button', { name: 'Cancel deletion' }));
    expect((await screen.findByRole('alert')).textContent).toBe(detail);
    expect(screen.queryByText(S4_CANCELLED)).not.toBeInTheDocument();
    expect(screen.queryByText(STARTED)).not.toBeInTheDocument();
  });

  it.each(['completing', 'held'])('status %s → the started sentence and no button', async (status) => {
    routeGets({ ...pending(), status });
    renderSection();
    expect(await screen.findByText(STARTED)).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByText(s4Text('12 March 2027'))).not.toBeInTheDocument();
  });
});

// ─── Dates: the UTC calendar date, whatever the browser's zone ────────────────
describe('Dates are the UTC calendar date', () => {
  const savedTz = process.env.TZ;
  afterEach(() => {
    if (savedTz === undefined) delete process.env.TZ;
    else process.env.TZ = savedTz;
  });

  // [zone, instant, UTC date shown, the local day of the month in that zone]
  it.each([
    ['America/Vancouver', '2027-03-12T23:30:00Z', '12 March 2027', 12],
    ['Pacific/Auckland', '2027-03-12T23:30:00Z', '12 March 2027', 13],
    ['America/Vancouver', '2027-03-13T02:00:00Z', '13 March 2027', 12],
    ['Pacific/Auckland', '2027-03-13T02:00:00Z', '13 March 2027', 13],
  ])('%s, %s → "%s"', async (zone, iso, shown, localDay) => {
    process.env.TZ = zone;
    // The zone is really in effect: the local day is the one expected there.
    expect(new Date(iso).getDate()).toBe(localDay);
    routeGets(pending(iso), {
      status: 200,
      data: { ...PREVIEW_BARE, completes_at: iso },
    });
    renderSection();
    expect(await screen.findByText(s4Text(shown))).toBeInTheDocument();
  });

  it('in the window and the plan line too (Pacific/Auckland)', async () => {
    process.env.TZ = 'Pacific/Auckland';
    expect(new Date('2027-03-12T23:30:00Z').getDate()).toBe(13);
    routeGets(null, {
      status: 200,
      data: {
        ...PREVIEW_FULL,
        businesses_deleted: [
          {
            ...PREVIEW_FULL.businesses_deleted[0],
            subscriptions: [
              { status: 'active', current_period_end: '2027-03-10T23:30:00Z', ends_before_the_deletion: true },
            ],
          },
        ],
      },
    });
    const u = user();
    renderSection();
    const dialog = await openWindow(u);
    expect(within(dialog).getByText(s2Intro('12 March 2027'))).toBeInTheDocument();
    expect(
      within(dialog).getByText('Bookkeeping Service plan: ends on 10 March 2027 and will not renew.'),
    ).toBeInTheDocument();
  });

  it('the section 3 message (America/Vancouver)', async () => {
    process.env.TZ = 'America/Vancouver';
    const iso = '2027-03-13T02:00:00Z';
    expect(new Date(iso).getDate()).toBe(12);
    routeGets(null);
    post.mockResolvedValue({ status: 201, data: { deletion: pending(iso) } });
    const u = user();
    renderSection();
    await openWindow(u);
    await u.type(passwordInput(), 'fixture-pass');
    await u.type(wordInput(), 'DELETE');
    await u.click(deleteButton());
    expect(await screen.findByText(s3Message('13 March 2027'))).toBeInTheDocument();
    await waitFor(() => expect(screen.getByText(s4Text('13 March 2027'))).toBeInTheDocument());
  });
});

// ─── The FAQ answer (section 5) ──────────────────────────────────────────────
describe('FAQ: what happens to my data if I cancel or delete my account', () => {
  it('the answer is the approved section 5 text', async () => {
    const u = user();
    render(
      <MemoryRouter>
        <FAQ />
      </MemoryRouter>,
    );
    const question = screen.getByRole('button', {
      name: 'What happens to my data if I cancel or delete my account?',
    });
    await u.click(question);
    const answer = question.parentElement?.querySelector('p');
    expect(answer?.textContent).toBe(FAQ_ANSWER);
  });
});

// The upload zone and the subscription's state (S98 G15 B6b, trace 6.3; texts
// W30–W33). DENY first: a failed or loading read keeps the drop zone exactly
// as today; an accountant gets no button; OD-1 only for a paused business
// with access. Then the race: a refused upload reads the status again.
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { fileSha256 } from '@/utils/fileSha256';
import { SUB_TEXT } from '@/hooks/useSubscriptionStatus';
import {
  ALL_STATUSES,
  body,
  ok,
  PORTAL_URL,
  renderWithStatus,
  serveGet,
  STATE,
  STATUS_URL,
  statusCalls,
  without,
} from '@/test/subscriptionFixtures';
import { Tier2UploadZone } from './Tier2UploadZone';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/utils/fileSha256', () => ({ fileSha256: vi.fn() }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;
const sha = fileSha256 as unknown as Mock;

const UPLOAD_URL = '/api/documents/upload';
const PRECHECK_URL = '/api/accounting/documents/precheck/';
const EXTRACT_URL = '/api/accounting/documents/41/extract/';

const DROP_ZONE = 'JPEG, PNG, WebP, HEIC or PDF · Max 10 MB · multiple files welcome';

const file = (name = 'receipt.pdf') =>
  new File([new TextEncoder().encode('%PDF-1.4 receipt')], name, { type: 'application/pdf' });

const servePost = (answers: Record<string, unknown>) => {
  post.mockImplementation((url: string) => Promise.resolve(answers[url] ?? { status: 404, data: {} }));
};

const upload = async (user: ReturnType<typeof userEvent.setup>) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  await user.upload(input, file());
};

const renderZone = async (answer: unknown) => {
  serveGet(get, { [STATUS_URL]: answer });
  renderWithStatus(<Tier2UploadZone />, { path: '/accounting/documents' });
  await waitFor(() => expect(statusCalls(get)).toBe(1));
  await act(async () => {});
};

const card = () => screen.queryByTestId('upload-stopped-card');

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  sha.mockReset();
  sha.mockResolvedValue(null);
});

describe('DENY: a failed or loading read keeps the drop zone as today', () => {
  it.each([
    ['null', null],
    ['401', { status: 401, data: {} }],
    ['403', { status: 403, data: {} }],
    ['404', { status: 404, data: {} }],
    ['429', { status: 429, data: {} }],
    ['500', { status: 500, data: {} }],
    ['an unknown status', ok(body({ status: 'something_new' }))],
    ['no status', ok(without(body(), 'status'))],
  ])('%s: the zone, no OD-1, no payment sentence', async (_l, answer) => {
    await renderZone(answer);
    expect(screen.getByText(DROP_ZONE)).toBeInTheDocument();
    expect(card()).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(SUB_TEXT.od1);
    expect(document.body.textContent).not.toContain(SUB_TEXT.w5);
  });

  it('a rejected read: the zone', async () => {
    await renderZone(new Error('network'));
    expect(screen.getByText(DROP_ZONE)).toBeInTheDocument();
  });

  it('while loading: the zone, and an upload goes through as today', async () => {
    const user = userEvent.setup();
    get.mockImplementation(() => new Promise(() => {}));
    servePost({ [UPLOAD_URL]: { status: 201, data: { document_id: 41 } }, [EXTRACT_URL]: { status: 200, data: {} } });
    renderWithStatus(<Tier2UploadZone />);
    expect(screen.getByText(DROP_ZONE)).toBeInTheDocument();
    await upload(user);
    expect(await screen.findByText('Uploaded')).toBeInTheDocument();
  });

  it.each(['trialing', 'active', 'past_due', 'none', 'ended'])('%s: the zone', async (status) => {
    await renderZone(ok(STATE[status]));
    expect(screen.getByText(DROP_ZONE)).toBeInTheDocument();
    expect(card()).not.toBeInTheDocument();
  });

  it.each([false, undefined])('paused with has_access %s: the zone, never OD-1', async (access) => {
    await renderZone(ok(access === undefined ? without(STATE.paused, 'has_access') : { ...STATE.paused, has_access: access }));
    expect(screen.getByText(DROP_ZONE)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(SUB_TEXT.od1);
  });

  it.each(ALL_STATUSES)('an accountant (%s): no button', async (status) => {
    await renderZone(ok({ ...STATE[status], can_manage: false }));
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('an account deletion in its 7 days: the card, no button', async () => {
    await renderZone(ok({ ...STATE.paused, deletion_scheduled_for: '2026-12-23T18:00:00Z' }));
    expect(card()).toHaveTextContent(SUB_TEXT.od1);
    expect(screen.queryAllByRole('button')).toHaveLength(0);
  });

  it('nothing in G18’s scope: no count, no meter', async () => {
    await renderZone(ok(STATE.trialing));
    const t = document.body.textContent ?? '';
    expect(t).not.toContain('143');
    expect(t).not.toMatch(/\b7\b|\bused\b|\bleft\b|remaining/i);
  });
});

describe('the card instead of the drop zone (W30–W32)', () => {
  it.each([
    ['paused', true, 'Your trial has ended. Add a card to continue; your documents are kept.', 'Add a card and resume'],
    ['paused', false, 'The free trial has ended. The documents are kept; the owner can add a card to continue.', null],
    ['unpaid', true, 'A payment did not go through, so new documents are not being processed. Your documents are kept. Update your card to continue.', 'Update card'],
    ['unpaid', false, 'A payment did not go through, so new documents are not being processed. The documents are kept; the owner can update the card.', null],
    ['incomplete', true, 'A payment did not go through, so new documents are not being processed. Your documents are kept. Update your card to continue.', 'Update card'],
    ['incomplete', false, 'A payment did not go through, so new documents are not being processed. The documents are kept; the owner can update the card.', null],
  ])('%s, owner %s', async (status, owner, words, button) => {
    await renderZone(ok({ ...STATE[status], can_manage: owner }));
    expect(card()).toBeInTheDocument();
    expect(screen.getByText(words)).toBeInTheDocument();
    expect(screen.queryByText(DROP_ZONE)).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button').map((b) => b.textContent)).toEqual(button ? [button] : []);
  });

  it('OD-1 only for paused: not for unpaid or incomplete', async () => {
    await renderZone(ok(STATE.unpaid));
    expect(card()?.textContent).not.toContain(SUB_TEXT.od1);
  });

  it('"Add a card and resume" calls the portal, never the checkout', async () => {
    const user = userEvent.setup();
    post.mockResolvedValue({ status: 500, data: {} });
    await renderZone(ok(STATE.paused));
    await user.click(screen.getByRole('button', { name: 'Add a card and resume' }));
    await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
    expect(post.mock.calls[0]).toEqual([PORTAL_URL]);
  });
});

describe('the race: the plan stops while the page is open (W33)', () => {
  const race = async (uploadAnswer: unknown, extractAnswer: unknown, reread: unknown) => {
    const user = userEvent.setup();
    let n = 0;
    serveGet(get, { [STATUS_URL]: () => (++n === 1 ? ok(STATE.trialing) : reread) });
    servePost({ [PRECHECK_URL]: ok({ exists: false }), [UPLOAD_URL]: uploadAnswer, [EXTRACT_URL]: extractAnswer });
    renderWithStatus(<Tier2UploadZone />);
    await waitFor(() => expect(statusCalls(get)).toBe(1));
    await upload(user);
  };
  const REFUSED_400 = { status: 400, data: { error: "You don't have enough documents to upload", error_code: 'not_enough_documents' } };
  const CREATED = { status: 201, data: { document_id: 41 } };
  const FORBIDDEN = { status: 403, data: { detail: 'x' } };

  // AM-266 (1): a refused upload stores nothing — never "Kept" on its line
  // (was: W33 on this line).
  it.each([
    ['paused', STATE.paused],
    ['unpaid', STATE.unpaid],
  ])('DENY: 400 not_enough_documents, re-read %s: the card swaps in, the line keeps today\'s words, no W33', async (_s, b) => {
    await race(REFUSED_400, undefined, ok(b));
    expect(await screen.findByText('Document limit reached for your plan')).toBeInTheDocument();
    await waitFor(() => expect(card()).toBeInTheDocument());
    expect(screen.queryByText(SUB_TEXT.w33)).not.toBeInTheDocument();
    expect(statusCalls(get)).toBe(2);
  });

  it('400 not_enough_documents, re-read active: today\'s words, the zone stays', async () => {
    await race(REFUSED_400, undefined, ok(STATE.active));
    expect(await screen.findByText('Document limit reached for your plan')).toBeInTheDocument();
    expect(card()).not.toBeInTheDocument();
    expect(screen.queryByText(SUB_TEXT.w33)).not.toBeInTheDocument();
  });

  it('400 not_enough_documents, re-read fails: today\'s words', async () => {
    await race(REFUSED_400, undefined, { status: 500, data: {} });
    expect(await screen.findByText('Document limit reached for your plan')).toBeInTheDocument();
    expect(screen.queryByText(SUB_TEXT.w33)).not.toBeInTheDocument();
  });

  it('201 then extract 403, re-read unpaid: the card swaps in, the line says kept', async () => {
    await race(CREATED, FORBIDDEN, ok(STATE.unpaid));
    expect(await screen.findByText(SUB_TEXT.w33)).toBeInTheDocument();
    expect(card()).toHaveTextContent(SUB_TEXT.w5);
    expect(screen.queryByText('Uploaded — processing delayed')).not.toBeInTheDocument();
  });

  it('201 then extract 403, re-read still trialing: today\'s "processing delayed"', async () => {
    await race(CREATED, FORBIDDEN, ok(STATE.trialing));
    expect(await screen.findByText('Uploaded — processing delayed')).toBeInTheDocument();
    expect(card()).not.toBeInTheDocument();
  });

  it('201 then extract 500 (not a 403): no re-read, today\'s words', async () => {
    await race(CREATED, { status: 500, data: {} }, ok(STATE.paused));
    expect(await screen.findByText('Uploaded — processing delayed')).toBeInTheDocument();
    expect(statusCalls(get)).toBe(1);
  });

  it('G14: a 429 without a code shows W50, byte for byte', async () => {
    await race(CREATED, { status: 429, data: {} }, ok(STATE.paused));
    expect(await screen.findByText('Uploaded — waiting to be processed. No action needed.')).toBeInTheDocument();
    expect(statusCalls(get)).toBe(1);
  });
});

// AM-266 (1)–(3): W33 only for a stored file of a business with access and no
// complimentary grant; a complimentary or switched-off business keeps its zone.
describe('AM-266: who gets the card and the "Kept" line', () => {
  const CREATED = { status: 201, data: { document_id: 41 } };
  const FORBIDDEN = { status: 403, data: { detail: 'x' } };
  const raceAfter = async (reread: unknown) => {
    const user = userEvent.setup();
    let n = 0;
    serveGet(get, { [STATUS_URL]: () => (++n === 1 ? ok(STATE.trialing) : reread) });
    servePost({ [UPLOAD_URL]: CREATED, [EXTRACT_URL]: FORBIDDEN });
    renderWithStatus(<Tier2UploadZone />);
    await waitFor(() => expect(statusCalls(get)).toBe(1));
    await upload(user);
  };

  it.each([
    ['paused, has_access false', { ...STATE.paused, has_access: false }],
    ['paused, has_access absent', without(STATE.paused, 'has_access')],
    ['unpaid, has_access false', { ...STATE.unpaid, has_access: false }],
    ['incomplete, has_access absent', without(STATE.incomplete, 'has_access')],
    ['paused, complimentary', { ...STATE.paused, complimentary: true }],
    ['unpaid, complimentary', { ...STATE.unpaid, complimentary: true }],
  ])('DENY: 201 then extract 403, re-read %s: today\'s "processing delayed", no W33, no card', async (_l, b) => {
    await raceAfter(ok(b));
    expect(await screen.findByText('Uploaded — processing delayed')).toBeInTheDocument();
    expect(screen.queryByText(SUB_TEXT.w33)).not.toBeInTheDocument();
    expect(card()).not.toBeInTheDocument();
  });

  it.each([
    ['paused', STATE.paused],
    ['incomplete', STATE.incomplete],
  ])('201 then extract 403, re-read %s with access: W33 and the card', async (_l, b) => {
    await raceAfter(ok(b));
    expect(await screen.findByText(SUB_TEXT.w33)).toBeInTheDocument();
    expect(card()).toBeInTheDocument();
  });

  it.each([
    ['paused', { ...STATE.paused, complimentary: true }],
    ['unpaid', { ...STATE.unpaid, complimentary: true }],
    ['incomplete', { ...STATE.incomplete, complimentary: true }],
  ])('DENY: complimentary with an old %s row: the drop zone, no card, no button', async (_l, b) => {
    await renderZone(ok(b));
    expect(screen.getByText(DROP_ZONE)).toBeInTheDocument();
    expect(card()).not.toBeInTheDocument();
    expect(screen.queryAllByRole('button')).toHaveLength(0);
    expect(document.body.textContent).not.toContain(SUB_TEXT.od1);
    expect(document.body.textContent).not.toContain(SUB_TEXT.w5);
  });

  it.each([
    ['unpaid', false],
    ['unpaid', undefined],
    ['incomplete', false],
    ['incomplete', undefined],
  ])('DENY: %s with has_access %s: the drop zone as today (owner and accountant)', async (status, access) => {
    for (const owner of [true, false]) {
      get.mockReset();
      const base = { ...STATE[status], can_manage: owner };
      const b = access === undefined ? without(base, 'has_access') : { ...base, has_access: access };
      serveGet(get, { [STATUS_URL]: ok(b) });
      const { unmount } = renderWithStatus(<Tier2UploadZone />);
      await waitFor(() => expect(statusCalls(get)).toBe(1));
      await act(async () => {});
      expect(screen.getByText(DROP_ZONE)).toBeInTheDocument();
      expect(card()).not.toBeInTheDocument();
      expect(document.body.textContent).not.toContain(SUB_TEXT.w5);
      expect(document.body.textContent).not.toContain(SUB_TEXT.w6);
      unmount();
    }
  });
});

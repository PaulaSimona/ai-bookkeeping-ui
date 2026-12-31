// CON-3EV (AM-570): the corrected address wins, "on its way" is read again, and
// a lost answer sends nothing twice. The review of CON-3EU, R-1 to R-4, R-6, R-7.
// Every timer runs on a made clock: go(ms) is the only way time passes.
import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { DROPPED, LOST, constructionOrg, renderEstimates, wireEstimates, type ApiMock, type EstWired } from '@/test/estimatesHarness';
import { seedMaple, type StubEmail, type StubEstimate } from '@/test/estimatesStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

const OLD = 'office@harbour.test';
const RIGHT = 'office@harbourview.test';
const NO_ANSWER = 'We got no answer. Look at the estimate before you try again.';
const JUST_SENT = { status: 409, data: { code: 'estimate_just_sent', detail: 'This estimate was sent to this address a moment ago.' } };
const FAILED_READ = { status: 500, data: {} };
const ON_ITS_WAY = (a: string) => `The estimate is on its way to ${a}.`;
const SENT = (a: string) => `Sent to ${a}, Dec 31, 2026`;
const FAILED = (a: string) => `Could not be sent to ${a}. Check the address and send it again.`;
const AMBER = (a: string) => `We do not know if it reached ${a}. Ask your client before you send it again.`;
const ONLY = (a: string) => `Only for this time. The client's address stays ${a}.`;

const NOW = new Date('2026-12-31T18:06:00Z');
const SECOND = 1_000;
const MINUTE = 60 * SECOND;

let w: EstWired;
let e: StubEstimate;

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireEstimates(mock, () => h.org.activeOrgId);
  w.cs.orgs['org-1'] = constructionOrg();
  w.cs.today = '2026-12-31';
  w.cs.sendsToday = true;
  const o = w.es.of('org-1');
  o.mail = true;
  o.mailNow = NOW.toISOString();
  o.terms.confirmed_at = '2026-12-20T10:00:00+00:00';
  o.clients.push({ id: 'cl-1', name: 'Harbourview Property Group', is_client: true, archived: false, email: OLD });
  e = seedMaple(w.es, 'org-1');
  e.client_id = 'cl-1';
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const go = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
// The answers that are ready, without a second passing.
const settle = async () => { for (let i = 0; i < 5; i += 1) await go(0); };
const pathOf = (no: number) => `/accounting/estimates/${e.id}/client/${no}`;
const open = async (no = 2) => {
  const view = renderEstimates({ path: pathOf(no) });
  await settle();
  expect(screen.getByRole('article')).toBeInTheDocument();
  return view;
};
const openEstimate = async () => {
  const view = renderEstimates({ path: `/accounting/estimates/${e.id}` });
  await settle();
  expect(screen.getByRole('button', { name: /^V2, / })).toBeInTheDocument();
  return view;
};
const field = () => {
  const input = screen.queryByLabelText('Send to') as HTMLInputElement | null;
  expect(input, 'the window is open').not.toBeNull();
  return input!;
};
const windowOpen = () => screen.queryByLabelText('Send to') !== null;
const press = () => fireEvent.click(screen.getByRole('button', { name: 'E-mail to the client' }));
const openWindow = async () => { press(); await settle(); };
const type = (to: string) => fireEvent.change(field(), { target: { value: to } });
const send = () => fireEvent.submit(field().form!);
const sendAndSettle = async () => { send(); await settle(); };
const sentTo = () => w.configs().filter((c) => c.method === 'POST').map((c) => (c.body as { to: string }).to);
const isRead = (u: string) => u.endsWith(`/estimates/${e.id}/`);
const isMail = (u: string) => u.endsWith('/email/');
const reads = () => w.sent().filter((s) => s === `GET /estimates/${e.id}/`).length;
const mail = (over: Partial<StubEmail> = {}): StubEmail => ({ version_no: 2, to: OLD, status: 'sent', created_at: '2026-12-31T18:05:12.345678+00:00', ...over });
const madeAgo = (ms: number, over: Partial<StubEmail> = {}) => mail({ status: 'queued', created_at: new Date(NOW.getTime() - ms).toISOString(), ...over });
const correct = (to: string) => { w.es.of('org-1').clients.find((c) => c.id === 'cl-1')!.email = to; };
const says = (words: string) => expect(screen.getByText(words)).toBeInTheDocument();
const saysNot = (words: string | RegExp) => expect(screen.queryByText(words)).toBeNull();

describe('AM-570 1: "on its way" is read again after 4, 15 and 45 seconds', () => {
  const pressed = async () => {
    await open();
    await openWindow();
    await sendAndSettle();
    says(ON_ITS_WAY(OLD));
    return reads();
  };

  it('DENY: the page is left: nothing is read any more, after a press or on its way to the amber words', async () => {
    const view = await open();
    await openWindow();
    await sendAndSettle();
    const before = reads();
    view.unmount();
    await go(11 * MINUTE);
    expect(reads()).toBe(before);
  });

  it('DENY: it stays queued: 4, 15 and 45 seconds, and not once more before the ten minutes', async () => {
    const before = await pressed();
    const seen: number[] = [];
    for (let s = 1; s <= 9 * 60; s += 1) {
      const had = reads();
      await go(SECOND);
      if (reads() > had) seen.push(s);
    }
    expect(seen).toEqual([4, 15, 45]);
    expect(reads()).toBe(before + 3);
    says(ON_ITS_WAY(OLD));
  });

  it.each([
    ['sent', SENT(OLD)],
    ['failed', FAILED(OLD)],
  ] as const)('a mail of 6 seconds, %s: the read after 15 seconds says it, and it is the last one', async (status, words) => {
    const before = await pressed();
    await go(6 * SECOND);
    says(ON_ITS_WAY(OLD));
    e.emails![0].status = status;
    await go(9 * SECOND);
    says(words);
    saysNot(/on its way/);
    expect(reads()).toBe(before + 2);
    await go(11 * MINUTE);
    expect(reads()).toBe(before + 2);
  });

  it('a read that fails is not an answer: the next one still comes', async () => {
    await pressed();
    e.emails![0].status = 'sent';
    w.answerNext('GET', isRead, FAILED_READ);
    await go(4 * SECOND);
    says(ON_ITS_WAY(OLD));
    await go(11 * SECOND);
    says(SENT(OLD));
  });

  it('an older read that answers late does not take back what a newer one said', async () => {
    await pressed();
    const release = w.holdNext('GET', isRead);
    await go(4 * SECOND);
    e.emails![0].status = 'sent';
    await go(11 * SECOND);
    says(SENT(OLD));
    release();
    await settle();
    says(SENT(OLD));
    saysNot(/on its way/);
  });

  it('a page opened, or loaded again, while it is on its way: the same reads', async () => {
    e.emails = [madeAgo(MINUTE)];
    await open();
    const before = reads();
    await go(4 * SECOND);
    expect(reads()).toBe(before + 1);
    e.emails[0].status = 'sent';
    await go(11 * SECOND);
    says(SENT(OLD));
    await go(MINUTE);
    expect(reads()).toBe(before + 2);
  });

  it('a second e-mail, after the first was sent: it is read again too', async () => {
    await pressed();
    e.emails![0].status = 'sent';
    await go(4 * SECOND);
    says(SENT(OLD));
    await openWindow();
    type('chen@harbour.test');
    w.es.of('org-1').mailNow = new Date(Date.now()).toISOString();
    await sendAndSettle();
    says(ON_ITS_WAY('chen@harbour.test'));
    e.emails![0].status = 'sent';
    await go(4 * SECOND);
    says(SENT('chen@harbour.test'));
  });
});

describe('AM-570 1: before the amber words the page reads once more', () => {
  const lateBy = 3 * SECOND;
  // A page opened three seconds before the ten minutes are over.
  const nearTheEnd = async () => {
    e.emails = [madeAgo(10 * MINUTE - lateBy)];
    await open();
    says(ON_ITS_WAY(OLD));
  };

  it.each([
    ['sent', SENT(OLD)],
    ['failed', FAILED(OLD)],
  ] as const)('the server knows it is %s: the page says that, never the amber words', async (status, words) => {
    await nearTheEnd();
    const before = reads();
    e.emails![0].status = status;
    await go(lateBy);
    expect(reads()).toBe(before + 1);
    says(words);
    saysNot(/We do not know/);
  });

  it('DENY: while that read is out the amber words do not stand there; still queued: they do, and nothing is read any more', async () => {
    await nearTheEnd();
    const release = w.holdNext('GET', isRead);
    await go(lateBy);
    saysNot(/We do not know/);
    says(ON_ITS_WAY(OLD));
    release();
    await settle();
    says(AMBER(OLD));
    saysNot(/on its way/);
    const before = reads();
    await go(30 * MINUTE);
    expect(reads()).toBe(before);
  });

  it('that read fails: we do not know, and the page says so', async () => {
    await nearTheEnd();
    w.answerNext('GET', isRead, FAILED_READ);
    await go(lateBy);
    says(AMBER(OLD));
  });

  it('left before the ten minutes are over: no read', async () => {
    e.emails = [madeAgo(10 * MINUTE - lateBy)];
    const view = await open();
    const before = reads();
    view.unmount();
    await go(MINUTE);
    expect(reads()).toBe(before);
  });
});

describe("AM-570 1: the same on the estimate's own page", () => {
  const card = () => within(screen.getByRole('button', { name: /^V2, / }));

  it('4, 15 and 45 seconds, then not before the ten minutes; the first answer that says sent is the last read', async () => {
    e.emails = [madeAgo(MINUTE)];
    await openEstimate();
    const before = reads();
    await go(4 * SECOND);
    expect(reads()).toBe(before + 1);
    await go(11 * SECOND);
    expect(reads()).toBe(before + 2);
    expect(card().getByText(ON_ITS_WAY(OLD))).toBeInTheDocument();
    e.emails![0].status = 'sent';
    await go(30 * SECOND);
    expect(reads()).toBe(before + 3);
    expect(card().getByText(SENT(OLD))).toBeInTheDocument();
    await go(11 * MINUTE);
    expect(reads()).toBe(before + 3);
  });

  it('the ten minutes are over while it is open: read first, then the amber words', async () => {
    e.emails = [madeAgo(10 * MINUTE - 3 * SECOND)];
    await openEstimate();
    const release = w.holdNext('GET', isRead);
    await go(3 * SECOND);
    expect(card().queryByText(/We do not know/)).toBeNull();
    release();
    await settle();
    expect(card().getByText(AMBER(OLD))).toBeInTheDocument();
  });

  it('that read says sent: never the amber words', async () => {
    e.emails = [madeAgo(10 * MINUTE - 3 * SECOND)];
    await openEstimate();
    e.emails![0].status = 'sent';
    await go(3 * SECOND);
    expect(card().getByText(SENT(OLD))).toBeInTheDocument();
  });

  it('DENY: while the acceptance is open nothing is read under it (F-5); closed, the read that was due comes', async () => {
    e.emails = [madeAgo(MINUTE)];
    await openEstimate();
    fireEvent.click(screen.getByRole('button', { name: 'Client accepted, open the job' }));
    await settle();
    const before = reads();
    await go(MINUTE);
    expect(reads()).toBe(before);
    e.emails![0].status = 'sent';
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await go(4 * SECOND);
    expect(reads()).toBe(before + 1);
    expect(card().getByText(SENT(OLD))).toBeInTheDocument();
  });

  it('DENY: the page is left: nothing is read any more', async () => {
    e.emails = [madeAgo(MINUTE)];
    const view = await openEstimate();
    const before = reads();
    view.unmount();
    await go(11 * MINUTE);
    expect(reads()).toBe(before);
  });
});

describe("AM-570 2: the window opens with the client's address of today", () => {
  it('DENY: the address failed, the client was corrected: the right one is in the field, and it is the one that is sent', async () => {
    e.emails = [mail({ status: 'failed' })];
    correct(RIGHT);
    await open();
    says(FAILED(OLD));
    await openWindow();
    expect(field().value).toBe(RIGHT);
    saysNot(/Only for this time/);
    await sendAndSettle();
    expect(sentTo()).toEqual([RIGHT]);
  });

  it('a mistyped address failed: the client\'s own is in the field, not the mistyped one', async () => {
    e.emails = [mail({ status: 'failed', to: 'ofice@harbour.test' })];
    await open();
    await openWindow();
    expect(field().value).toBe(OLD);
  });

  it('the client has no address: the one that failed is in the field, to be checked; it is not said that one must be typed', async () => {
    e.emails = [mail({ status: 'failed', to: 'ofice@harbour.test' })];
    correct('');
    await open();
    await openWindow();
    expect(field().value).toBe('ofice@harbour.test');
    saysNot(/no e-mail address yet/);
    saysNot(/Only for this time/);
  });

  it('no address, and the newest e-mail of this version did not fail: the field is empty', async () => {
    e.emails = [mail({ to: 'good@harbour.test' }), mail({ status: 'failed', to: 'bad@harbour.test' })];
    correct('');
    await open();
    await openWindow();
    expect(field().value).toBe('');
    says('This client has no e-mail address yet. Type one.');
  });
});

describe('AM-570 3: opening the window reads the estimate again', () => {
  it('corrected in another window: the untouched field takes the right address, and that one is sent', async () => {
    await open();
    correct(RIGHT);
    const before = reads();
    const release = w.holdNext('GET', isRead);
    press();
    expect(field().value).toBe(OLD);
    expect(field()).toHaveFocus();
    release();
    await settle();
    expect(reads()).toBe(before + 1);
    expect(field().value).toBe(RIGHT);
    saysNot(/Only for this time/);
    await sendAndSettle();
    expect(sentTo()).toEqual([RIGHT]);
  });

  it('there was no address, or only the one that failed: the field takes the one stored meanwhile', async () => {
    e.emails = [mail({ status: 'failed', to: 'ofice@harbour.test' })];
    correct('');
    await open();
    correct(RIGHT);
    const release = w.holdNext('GET', isRead);
    press();
    expect(field().value).toBe('ofice@harbour.test');
    release();
    await settle();
    expect(field().value).toBe(RIGHT);
  });

  it('DENY: what he typed stays; the line names the new address', async () => {
    await open();
    correct(RIGHT);
    const release = w.holdNext('GET', isRead);
    press();
    type('chen@harbour.test');
    release();
    await settle();
    expect(field().value).toBe('chen@harbour.test');
    says(ONLY(RIGHT));
  });

  it('DENY: the read fails: nothing changes, no word of it, it can be sent', async () => {
    await open();
    w.answerNext('GET', isRead, FAILED_READ);
    await openWindow();
    expect(field().value).toBe(OLD);
    saysNot(/no answer|went wrong|could not/i);
    await sendAndSettle();
    expect(sentTo()).toEqual([OLD]);
  });

  it('DENY: pressed while the read is out: what stood in the field goes, once; the field does not change under it, and the late answer does not take "on its way" back', async () => {
    await open();
    correct(RIGHT);
    const releaseRead = w.holdNext('GET', isRead);
    press();
    const releasePost = w.holdNext('POST', isMail);
    send();
    send();
    releaseRead();
    await settle();
    expect(field().value).toBe(OLD);
    releasePost();
    await settle();
    expect(windowOpen()).toBe(false);
    expect(sentTo()).toEqual([OLD]);
    says(ON_ITS_WAY(OLD));
  });

  it('the server took it before the read of the opening answered: "on its way" stays there', async () => {
    await open();
    const release = w.holdNext('GET', isRead);
    press();
    await sendAndSettle();
    says(ON_ITS_WAY(OLD));
    release();
    await settle();
    says(ON_ITS_WAY(OLD));
  });

  it("refused while the client's address changed: the words speak of the address in the field, the line names the right one", async () => {
    await open();
    correct(RIGHT);
    const release = w.holdNext('GET', isRead);
    press();
    w.answerNext('POST', isMail, JUST_SENT);
    await sendAndSettle();
    release();
    await settle();
    says(JUST_SENT.data.detail);
    expect(field().value).toBe(OLD);
    says(ONLY(RIGHT));
  });
});

describe('AM-570 4: after a lost answer', () => {
  // No network: the press is lost (done or not), and so is every read.
  const loseThePress = async (answer: typeof LOST | typeof DROPPED) => {
    w.answerNext('POST', isMail, answer);
    w.answerNext('GET', isRead, DROPPED);
    await sendAndSettle();
    says(NO_ANSWER);
    expect(sentTo()).toHaveLength(1);
  };

  it('DENY: it was sent: the next press reads, posts nothing, the window closes and the page says where it stands', async () => {
    await open();
    await openWindow();
    await loseThePress(LOST);
    e.emails![0].status = 'sent';
    await sendAndSettle();
    expect(sentTo()).toHaveLength(1);
    expect(windowOpen()).toBe(false);
    says(SENT(OLD));
  });

  it('it was not sent: the next press reads first, then posts, once', async () => {
    await open();
    await openWindow();
    await loseThePress(DROPPED);
    const before = w.sent().length;
    send();
    await sendAndSettle();
    expect(w.sent().slice(before)).toEqual([`GET /estimates/${e.id}/`, `POST /estimates/${e.id}/versions/2/email/`]);
    expect(windowOpen()).toBe(false);
    says(ON_ITS_WAY(OLD));
  });

  it.each([
    ['dropped', DROPPED],
    ['a 500', FAILED_READ],
  ])('DENY: no answer to that read (%s): the words, nothing is posted; the press after it reads again', async (_name, answer) => {
    await open();
    await openWindow();
    await loseThePress(LOST);
    w.answerNext('GET', isRead, answer);
    const before = reads();
    await sendAndSettle();
    expect(reads()).toBe(before + 1);
    says(NO_ANSWER);
    expect(windowOpen()).toBe(true);
    expect(sentTo()).toHaveLength(1);
    await sendAndSettle();
    expect(sentTo()).toHaveLength(1);
    expect(windowOpen()).toBe(false);
    says(ON_ITS_WAY(OLD));
  });

  it('while that read is out: one read, "Working…", nothing closes the window', async () => {
    await open();
    await openWindow();
    await loseThePress(DROPPED);
    const before = reads();
    const release = w.holdNext('GET', isRead);
    send();
    send();
    await settle();
    expect(reads()).toBe(before + 1);
    // It has the time limit of the press itself: "Working…" ends.
    expect(w.configs().filter((c) => c.method === 'GET' && isRead(c.url)).at(-1)!.config).toEqual({ timeout: 60_000 });
    expect(within(field().form!).getByRole('button', { name: 'Working…' })).toBeDisabled();
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(windowOpen()).toBe(true);
    release();
    await settle();
    expect(sentTo()).toHaveLength(2);
  });

  it('DENY: the page is left while that read is out: nothing is posted', async () => {
    const view = await open();
    await openWindow();
    await loseThePress(DROPPED);
    const release = w.holdNext('GET', isRead);
    send();
    await settle();
    view.unmount();
    release();
    await settle();
    expect(sentTo()).toHaveLength(1);
  });

  it('DENY: the window was closed and opened again: the next press still reads first', async () => {
    await open();
    await openWindow();
    await loseThePress(LOST);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    w.answerNext('GET', isRead, DROPPED);
    await openWindow();
    saysNot(NO_ANSWER);
    await sendAndSettle();
    expect(sentTo()).toHaveLength(1);
    expect(windowOpen()).toBe(false);
    says(ON_ITS_WAY(OLD));
  });

  it('the page had shown that e-mail before the window was opened again: a new press sends it again', async () => {
    await open();
    await openWindow();
    await loseThePress(LOST);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    e.emails![0].status = 'sent';
    await go(4 * SECOND);
    says(SENT(OLD));
    await go(2 * MINUTE);
    await openWindow();
    await sendAndSettle();
    expect(sentTo()).toEqual([OLD, OLD]);
  });

  it.each([
    ['another version', { version_no: 1 }],
    ['another address', { to: 'chen@harbour.test' }],
    ['made long before the press', { created_at: '2026-12-31T15:00:00+00:00' }],
  ])('an e-mail that is not that one (%s) does not stop the next press', async (_name, over) => {
    await open();
    w.answerNext('GET', isRead, DROPPED);
    await openWindow();
    await loseThePress(DROPPED);
    // Sent from another window; this page did not know it.
    e.emails = [mail(over)];
    await sendAndSettle();
    expect(sentTo()).toEqual([OLD, OLD]);
  });

  it('two answers lost, one after the other: the first e-mail still counts', async () => {
    await open();
    await openWindow();
    await loseThePress(DROPPED);
    w.answerNext('POST', isMail, LOST);
    send();
    await go(0);
    await settle();
    expect(sentTo()).toHaveLength(2);
    expect(windowOpen()).toBe(false);
    says(ON_ITS_WAY(OLD));
  });

  it('the client was corrected meanwhile: the untouched field takes the right address', async () => {
    await open();
    await openWindow();
    await loseThePress(DROPPED);
    correct(RIGHT);
    await go(4 * SECOND);
    says(NO_ANSWER);
    expect(field().value).toBe(RIGHT);
    await sendAndSettle();
    expect(sentTo()).toEqual([OLD, RIGHT]);
  });
});

describe('AM-570 5: "V2 was replaced by V3. Send V3." has a way to V3', () => {
  it('"Open V3" beside the words: V3 as the client sees it, the window closed, the focus on the heading; V3 can be sent', async () => {
    await open();
    await openWindow();
    expect(screen.queryByRole('link', { name: /^Open V/ })).toBeNull();
    w.es.storeVersion(e, { ...e.versions[1].answer }, 'upload', 'Again');
    await sendAndSettle();
    const words = screen.getByText(/V2 was replaced by V3\. Send V3\./);
    const link = within(words).getByRole('link', { name: 'Open V3' });
    expect(link).toHaveAttribute('href', pathOf(3));
    fireEvent.click(link);
    await settle();
    expect(screen.getByTestId('location').textContent).toBe(pathOf(3));
    expect(windowOpen()).toBe(false);
    expect(screen.getByRole('heading', { name: 'V3 as the client sees it' })).toHaveFocus();
    await openWindow();
    await sendAndSettle();
    expect(w.configs().filter((c) => c.method === 'POST').map((c) => c.url.replace(/.*versions/, ''))).toEqual(['/2/email/', '/3/email/']);
  });

  it('DENY: any other refusal has no such link', async () => {
    await open();
    await openWindow();
    w.answerNext('POST', isMail, JUST_SENT);
    await sendAndSettle();
    says(JUST_SENT.data.detail);
    expect(screen.queryByRole('link', { name: /^Open V/ })).toBeNull();
  });
});

describe('AM-570 6: "valid until" is held against the company\'s day, not the phone\'s', () => {
  const until = (day: string) => { e.versions[1].pages.at(-1)!.document.price_valid_until = day; };

  it('the phone is a day ahead, the company still on the last day: not a word', async () => {
    vi.setSystemTime(new Date('2027-01-02T18:00:00Z'));
    until('2026-12-31');
    await open();
    await openWindow();
    saysNot(/was valid until/);
  });

  it('the phone is a day behind, the company past the last day: the amber line', async () => {
    vi.setSystemTime(new Date('2026-12-29T18:00:00Z'));
    until('2026-12-30');
    await open();
    await openWindow();
    says('This estimate was valid until Dec 30, 2026.');
  });
});

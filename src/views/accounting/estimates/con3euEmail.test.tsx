// CON-3EU (AM-567 B): "E-mail to the client" on a version's client page, the
// window "E-mail the estimate" (the invoice's "Send" window), and "Sent to …"
// under the buttons and beside the version on the estimate's own page.
// The server's half: items/CON/con3e_report.md, "FOR THE SCREENS".
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { DROPPED, LOST, constructionOrg, renderEstimates, wireEstimates, type ApiMock, type EstWired } from '@/test/estimatesHarness';
import { seedMaple, type StubEmail, type StubEstimate } from '@/test/estimatesStub';
import { QUIET_READ_MS } from './EmailParts';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

const ADDRESS = 'office@harbour.test';
const HINT = 'We e-mail the PDF to this address.';
const NO_ADDRESS = 'This client has no e-mail address yet. Type one.';
const NO_ANSWER = 'We got no answer. Look at the estimate before you try again.';
const ON_ITS_WAY = (a: string) => `The estimate is on its way to ${a}.`;
const FAILED = (a: string) => `Could not be sent to ${a}. Check the address and send it again.`;
const BLUE = 'bg-[var(--color-primary)]';

let w: EstWired;
let e: StubEstimate;
// The quiet reads waiting for their moment ("a few seconds after the press").
let later: (() => void)[];

beforeEach(() => {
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
  o.terms.confirmed_at = '2026-12-20T10:00:00+00:00';
  o.clients.push({ id: 'cl-1', name: 'Harbourview Property Group', is_client: true, archived: false, email: ADDRESS });
  e = seedMaple(w.es, 'org-1');
  e.client_id = 'cl-1';
  later = [];
  const real = window.setTimeout;
  vi.spyOn(window, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
    if (ms !== QUIET_READ_MS) return real(fn, ms);
    later.push(fn);
    return 0 as unknown as ReturnType<typeof setTimeout>;
  }) as typeof setTimeout);
});
afterEach(() => vi.restoreAllMocks());

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const aFewSecondsLater = async () => {
  expect(later.length).toBeGreaterThan(0);
  await act(async () => { later.splice(0).forEach((fn) => fn()); });
  await settle();
};
const pathOf = (no: number) => `/accounting/estimates/${e.id}/client/${no}`;
const open = async (no = 2) => {
  const view = renderEstimates({ path: pathOf(no) });
  await screen.findByRole('article');
  await settle();
  return view;
};
const emailButton = () => screen.getByRole('button', { name: 'E-mail to the client' });
const noEmailButton = () => expect(screen.queryByRole('button', { name: 'E-mail to the client' })).toBeNull();
const pdfButton = () => screen.getByRole('button', { name: 'Download the PDF' });
const isBlue = (b: HTMLElement) => b.className.split(' ').includes(BLUE);
const field = () => screen.getByLabelText('Send to') as HTMLInputElement;
const windowOpen = () => screen.queryByLabelText('Send to') !== null;
const openWindow = () => { fireEvent.click(emailButton()); expect(windowOpen()).toBe(true); };
const send = () => fireEvent.submit(field().form!);
const posts = () => w.configs().filter((c) => c.method === 'POST');
const reads = () => w.sent().filter((s) => s === `GET /estimates/${e.id}/`).length;
const mail = (over: Partial<StubEmail> = {}): StubEmail => ({ version_no: 2, to: ADDRESS, status: 'sent', created_at: '2026-12-31T18:05:12.345678+00:00', ...over });
const URL_2 = () => `/api/accounting/construction/estimates/${e.id}/versions/2/email/`;

describe('DENY: who and what gets no button', () => {
  it.each(['accountant', 'reviewer', 'staff', null])('the role %s: not the page, no call of an estimate', async (role) => {
    h.org.activeRole = role;
    renderEstimates({ path: pathOf(2) });
    expect(await screen.findByText('dashboard')).toBeInTheDocument();
    noEmailButton();
    expect(w.sent().filter((s) => s.includes('/estimates/'))).toEqual([]);
  });

  it('an older server (no keys): only "Download the PDF", blue, as today; no line', async () => {
    w.es.of('org-1').mail = false;
    e.emails = [mail()];
    await open();
    noEmailButton();
    expect(isBlue(pdfButton())).toBe(true);
    expect(screen.queryByText(/Sent to/)).toBeNull();
  });

  it('a replaced version: only the PDF', async () => {
    await open(1);
    noEmailButton();
    expect(isBlue(pdfButton())).toBe(true);
    expect(pdfButton()).toHaveAccessibleDescription('Replaced by V2');
  });

  it("the company's words not confirmed: the words box, neither button", async () => {
    w.es.of('org-1').terms.confirmed_at = null;
    renderEstimates({ path: pathOf(2) });
    await screen.findByRole('form', { name: 'Words on your estimates' });
    await settle();
    noEmailButton();
    expect(screen.queryByRole('button', { name: 'Download the PDF' })).toBeNull();
  });

  it('the estimate could not be read: only the PDF', async () => {
    w.answerNext('GET', (u) => u.endsWith(`/estimates/${e.id}/`), { status: 500, data: {} });
    await open();
    noEmailButton();
    expect(isBlue(pdfButton())).toBe(true);
  });

  it('opening the page and the window sends nothing; an empty or a wrong address is not sent', async () => {
    e.client_id = null;
    await open();
    openWindow();
    send();
    fireEvent.change(field(), { target: { value: 'bob@' } });
    send();
    await settle();
    expect(posts()).toEqual([]);
    expect(windowOpen()).toBe(true);
  });
});

describe('B 1: the buttons', () => {
  it.each(['current', 'accepted'] as const)('a version that is %s: "E-mail to the client" first and blue, at least 44 px; "Download the PDF" second', async (status) => {
    e.versions[1].status = status;
    await open();
    expect(isBlue(emailButton())).toBe(true);
    expect(emailButton().className.split(' ')).toContain('min-h-11');
    expect(isBlue(pdfButton())).toBe(false);
    expect(emailButton().compareDocumentPosition(pdfButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('letters the PDF cannot print are said at both buttons', async () => {
    w.es.of('org-1').cannotPrint = ['Łódź'];
    await open();
    expect(emailButton()).toHaveAccessibleDescription('These words have letters we cannot print: Łódź');
    expect(pdfButton()).toHaveAccessibleDescription('These words have letters we cannot print: Łódź');
  });
});

describe('B 2: the window "E-mail the estimate"', () => {
  it("the client's address in the field; what stands in the field is posted, once, with the time limit; the window closes", async () => {
    await open();
    openWindow();
    expect(screen.getByRole('heading', { name: 'E-mail the estimate' })).toBeInTheDocument();
    expect(field().value).toBe(ADDRESS);
    expect(field()).toHaveFocus();
    expect(screen.getByText(HINT)).toBeInTheDocument();
    expect(screen.getByText("Your client's answer goes to your e-mail address.")).toBeInTheDocument();
    expect(screen.queryByText(/Only for this time|was valid until/)).toBeNull();
    send();
    await waitFor(() => expect(windowOpen()).toBe(false));
    expect(posts().map(({ url, body, config }) => ({ url, body, config }))).toEqual([{ url: URL_2(), body: { to: ADDRESS }, config: { timeout: 60_000 } }]);
    expect(emailButton()).toHaveFocus();
  });

  it('another address typed: "Only for this time. …", and the typed one is posted', async () => {
    await open();
    openWindow();
    fireEvent.change(field(), { target: { value: ' chen@harbour.test ' } });
    expect(screen.getByText(`Only for this time. The client's address stays ${ADDRESS}.`)).toBeInTheDocument();
    send();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body).toEqual({ to: 'chen@harbour.test' });
    expect(await screen.findByText(ON_ITS_WAY('chen@harbour.test'))).toBeInTheDocument();
  });

  it('no address: the field empty, "This client has no e-mail address yet. Type one.", Send is grey until one is typed', async () => {
    e.client_id = null;
    await open();
    openWindow();
    const button = within(field().form!).getByRole('button', { name: 'Send' });
    expect(field().value).toBe('');
    expect(screen.getByText(NO_ADDRESS)).toBeInTheDocument();
    expect(button).toBeDisabled();
    fireEvent.change(field(), { target: { value: 'chen@harbour.test' } });
    expect(button).not.toBeDisabled();
    send();
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(posts()[0].body).toEqual({ to: 'chen@harbour.test' });
  });

  it('Cancel and Escape close it, nothing is sent, the focus is back on its button', async () => {
    await open();
    openWindow();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(windowOpen()).toBe(false);
    expect(emailButton()).toHaveFocus();
    openWindow();
    fireEvent.keyDown(field(), { key: 'Escape' });
    expect(windowOpen()).toBe(false);
    expect(posts()).toEqual([]);
  });

  it('one press, one request; while it is on its way nothing closes the window', async () => {
    await open();
    openWindow();
    const release = w.holdNext('POST', (u) => u.endsWith('/email/'));
    act(() => {
      send();
      send();
    });
    send();
    expect(within(field().form!).getByRole('button', { name: 'Working…' })).toBeDisabled();
    fireEvent.keyDown(field(), { key: 'Escape' });
    fireEvent.click(screen.getByRole('button', { name: '✕' }));
    expect(windowOpen()).toBe(true);
    release();
    await waitFor(() => expect(windowOpen()).toBe(false));
    expect(posts()).toHaveLength(1);
  });
});

describe('B 3: past "valid until"', () => {
  const until = (day: string) => { e.versions[1].pages.at(-1)!.document.price_valid_until = day; };
  it('the day after: amber in the window; it is sent all the same', async () => {
    until('2026-12-30');
    await open();
    expect(screen.queryByText(/This estimate was valid until/)).toBeNull();
    openWindow();
    expect(screen.getByText('This estimate was valid until Dec 30, 2026.').className).toContain('text-amber-900');
    expect(field()).toHaveAccessibleDescription(expect.stringContaining('This estimate was valid until Dec 30, 2026.'));
    send();
    await waitFor(() => expect(posts()).toHaveLength(1));
  });

  it('on the last day itself, and later days: not a word', async () => {
    until('2026-12-31');
    await open();
    openWindow();
    expect(screen.queryByText(/was valid until/)).toBeNull();
  });
});

describe("the server's refusals, in its words, in the window", () => {
  const problems = [{ place: 'estimate', field: 'to', code: 'invalid', detail: 'Enter a valid email address.' }];
  it.each([
    ['invalid', { status: 400, data: { code: 'invalid', detail: 'The body has problems. Nothing was stored.', problems } }, 'Enter a valid email address.'],
    ['a role changed meanwhile', { status: 403, data: { detail: 'Only the organization owner can use construction setup.' } }, 'Only the organization owner can use construction setup.'],
    ['construction_off', { status: 403, data: { code: 'construction_off', detail: 'Construction is not switched on for this business.' } }, 'Construction is not switched on for this business.'],
    ['not_found', { status: 404, data: { code: 'not_found', detail: 'Not found.' } }, 'Not found.'],
    ['client_page_missing', { status: 409, data: { code: 'client_page_missing', detail: 'This version has no client page.' } }, 'This version has no client page.'],
    ['estimate_just_sent', { status: 409, data: { code: 'estimate_just_sent', detail: 'This estimate was sent to this address a moment ago.' } }, 'This estimate was sent to this address a moment ago.'],
    ['estimate_email_limit', { status: 429, data: { code: 'estimate_email_limit', detail: 'This estimate was e-mailed 10 times in the last 24 hours. Try again tomorrow.' } }, 'This estimate was e-mailed 10 times in the last 24 hours. Try again tomorrow.'],
    ['the throttle', { status: 429, data: { detail: 'Request was throttled. Expected available in 1234 seconds.' } }, 'Request was throttled. Expected available in 1234 seconds.'],
  ])('%s: the window stays with the words and the address; nothing "on its way"', async (_name, answer, words) => {
    await open();
    openWindow();
    fireEvent.change(field(), { target: { value: 'chen@harbour.test' } });
    w.answerNext('POST', (u) => u.endsWith('/email/'), answer);
    send();
    expect(await screen.findByText(words)).toBeInTheDocument();
    await settle();
    expect(field().value).toBe('chen@harbour.test');
    expect(screen.queryByText(/on its way|We got no answer/)).toBeNull();
    expect(posts()).toHaveLength(1);
    send();
    await waitFor(() => expect(windowOpen()).toBe(false));
  });

  it('replaced meanwhile in another window: "V2 was replaced by V3. Send V3."; closed, only the PDF is left, with the focus', async () => {
    await open();
    openWindow();
    w.es.storeVersion(e, { ...e.versions[1].answer }, 'upload', 'Again');
    send();
    expect(await screen.findByText('V2 was replaced by V3. Send V3.')).toBeInTheDocument();
    await settle();
    expect(windowOpen()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    noEmailButton();
    expect(pdfButton()).toHaveAccessibleDescription('Replaced by V3');
    expect(pdfButton()).toHaveFocus();
  });

  it('client_terms_not_confirmed: the words box takes the place of the page and of the window', async () => {
    await open();
    openWindow();
    w.es.of('org-1').terms.confirmed_at = null;
    send();
    expect(await screen.findByRole('form', { name: 'Words on your estimates' })).toBeInTheDocument();
    expect(windowOpen()).toBe(false);
    expect(e.emails ?? []).toEqual([]);
  });
});

describe('no answer (AM-566 4)', () => {
  it.each([
    ['the connection dropped', DROPPED],
    ['a gateway without words', { status: 502, data: '<html>' }],
  ])('%s, not done: the words, one quiet read, no second request by itself', async (_name, answer) => {
    await open();
    openWindow();
    const before = reads();
    w.answerNext('POST', (u) => u.endsWith('/email/'), answer);
    send();
    expect(await screen.findByText(NO_ANSWER)).toBeInTheDocument();
    await waitFor(() => expect(reads()).toBe(before + 1));
    await aFewSecondsLater();
    expect(reads()).toBe(before + 2);
    expect(screen.getByText(NO_ANSWER)).toBeInTheDocument();
    expect(posts()).toHaveLength(1);
    expect(document.body.textContent).not.toMatch(/cancelled/i);
  });

  it('lost but done: the read shows the e-mail, the window closes, the page says it', async () => {
    e.emails = [mail({ created_at: '2026-12-30T18:00:00+00:00' })];
    await open();
    openWindow();
    w.answerNext('POST', (u) => u.endsWith('/email/'), LOST);
    send();
    await waitFor(() => expect(windowOpen()).toBe(false));
    expect(screen.getByText(ON_ITS_WAY(ADDRESS))).toBeInTheDocument();
    expect(posts()).toHaveLength(1);
  });

  it('not done, an older e-mail to the same address stands there: the window stays (the old one is not the new one)', async () => {
    e.emails = [mail({ created_at: '2026-12-30T18:00:00+00:00' })];
    await open();
    openWindow();
    w.answerNext('POST', (u) => u.endsWith('/email/'), DROPPED);
    send();
    await screen.findByText(NO_ANSWER);
    await settle();
    expect(windowOpen()).toBe(true);
  });

  it('closed and opened again before the quiet read answers: the new window stays', async () => {
    await open();
    openWindow();
    w.answerNext('POST', (u) => u.endsWith('/email/'), LOST);
    const release = w.holdNext('GET', (u) => u.endsWith(`/estimates/${e.id}/`));
    send();
    await screen.findByText(NO_ANSWER);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    openWindow();
    expect(screen.queryByText(NO_ANSWER)).toBeNull();
    release();
    await settle();
    expect(windowOpen()).toBe(true);
  });
});

describe('B 4: after the press, and what stands there', () => {
  it('"on its way", then the quiet read a few seconds later: "Sent to …"; the page never leaves', async () => {
    await open();
    const before = reads();
    openWindow();
    send();
    const line = await screen.findByText(ON_ITS_WAY(ADDRESS));
    expect(line.closest('[role="status"]')).not.toBeNull();
    await settle();
    expect(reads()).toBe(before);
    e.emails![0].status = 'sent';
    await aFewSecondsLater();
    expect(reads()).toBe(before + 1);
    expect(screen.getByText(`Sent to ${ADDRESS}, Dec 31, 2026`)).toBeInTheDocument();
    expect(screen.queryByText(/on its way/)).toBeNull();
    expect(screen.getByRole('article')).toBeInTheDocument();
  });

  it('the send broke: red, "Could not be sent to …"; it can be sent again', async () => {
    await open();
    openWindow();
    send();
    await screen.findByText(ON_ITS_WAY(ADDRESS));
    e.emails![0].status = 'failed';
    await aFewSecondsLater();
    expect(screen.getByText(FAILED(ADDRESS)).className).toContain('text-red-700');
    openWindow();
  });

  it('the quiet read fails: "on its way" stays, no error, the page stays', async () => {
    await open();
    openWindow();
    send();
    await screen.findByText(ON_ITS_WAY(ADDRESS));
    w.answerNext('GET', (u) => u.endsWith(`/estimates/${e.id}/`), { status: 500, data: {} });
    await aFewSecondsLater();
    expect(screen.getByText(ON_ITS_WAY(ADDRESS))).toBeInTheDocument();
    expect(emailButton()).toBeInTheDocument();
  });

  it('the newest of this version counts, not one of another version', async () => {
    e.emails = [mail({ version_no: 1, to: 'one@harbour.test' }), mail({ to: 'new@harbour.test' }), mail({ to: 'old@harbour.test', status: 'failed' })];
    await open();
    expect(screen.getByText('Sent to new@harbour.test, Dec 31, 2026')).toBeInTheDocument();
    expect(screen.queryByText(/one@|old@/)).toBeNull();
  });

  it("the day is the reader's day, not the server's: 5 pm on Dec 31 in Vancouver is not Jan 1", async () => {
    vi.spyOn(Date.prototype, 'getFullYear').mockReturnValue(2026);
    vi.spyOn(Date.prototype, 'getMonth').mockReturnValue(11);
    vi.spyOn(Date.prototype, 'getDate').mockReturnValue(31);
    e.emails = [mail({ created_at: '2027-01-01T01:00:00+00:00' })];
    await open();
    expect(screen.getByText(`Sent to ${ADDRESS}, Dec 31, 2026`)).toBeInTheDocument();
  });

  it('a replaced version: "Sent to …" stays true; a failed one asks for nothing', async () => {
    e.emails = [mail({ version_no: 1, status: 'failed', to: 'bad@harbour.test' }), mail({ version_no: 1 })];
    await open(1);
    expect(screen.getByText(`Sent to ${ADDRESS}, Dec 31, 2026`)).toBeInTheDocument();
    expect(screen.queryByText(/Could not be sent/)).toBeNull();
  });

  it('left before the few seconds are over, and another business chosen in the middle: nothing is read or shown', async () => {
    w.cs.orgs['org-2'] = constructionOrg();
    const view = await open();
    openWindow();
    const release = w.holdNext('POST', (u) => u.endsWith('/email/'));
    send();
    await waitFor(() => expect(posts()).toHaveLength(1));
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle();
    expect(later).toEqual([]);
    expect(document.body.textContent).not.toContain(ADDRESS);
  });
});

describe("the estimate's own page: beside the version", () => {
  const openEstimate = async () => {
    renderEstimates({ path: `/accounting/estimates/${e.id}` });
    await screen.findByRole('button', { name: /^V2, / });
    await settle();
  };
  const card = (no: number) => screen.getByRole('button', { name: new RegExp(`^V${no}, `) });

  it('each version says its own: V1 sent, V2 not yet', async () => {
    e.emails = [mail({ version_no: 1 })];
    await openEstimate();
    expect(card(1).textContent).toContain(`Sent to ${ADDRESS}, Dec 31, 2026`);
    expect(card(2).textContent).not.toMatch(/Sent|sent|on its way/);
  });

  it('a failed one is red', async () => {
    e.emails = [mail({ status: 'failed' })];
    await openEstimate();
    expect(within(card(2)).getByText(FAILED(ADDRESS)).className).toContain('text-red-700');
  });

  it('opened while it is on its way: read once more a few seconds later, not for ever', async () => {
    e.emails = [mail({ status: 'queued' })];
    await openEstimate();
    expect(card(2).textContent).toContain(ON_ITS_WAY(ADDRESS));
    const before = reads();
    await aFewSecondsLater();
    expect(reads()).toBe(before + 1);
    expect(later).toEqual([]);
  });

  it('an older server, or nothing sent: no line, no second read', async () => {
    w.es.of('org-1').mail = false;
    await openEstimate();
    expect(screen.queryByText(/Sent to|on its way/)).toBeNull();
    expect(later).toEqual([]);
  });
});

describe('privacy', () => {
  it('no address in the page address, the title, a store or the console', async () => {
    const log = vi.spyOn(console, 'log');
    const warn = vi.spyOn(console, 'warn');
    const error = vi.spyOn(console, 'error');
    await open();
    openWindow();
    send();
    await screen.findByText(ON_ITS_WAY(ADDRESS));
    expect(screen.getByTestId('location').textContent).toBe(pathOf(2));
    expect(document.title).not.toContain(ADDRESS);
    expect(posts()[0].url).not.toContain('@');
    for (const store of [window.localStorage, window.sessionStorage]) expect(JSON.stringify(store)).not.toContain(ADDRESS);
    for (const spy of [log, warn, error]) expect(JSON.stringify(spy.mock.calls)).not.toContain(ADDRESS);
  });
});

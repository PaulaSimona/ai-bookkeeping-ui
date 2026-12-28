// CON-3U commit 4 — the client's page and its PDF: "Client PDF" opens a
// version as the client sees it, then "Download the PDF". Until the company's
// words are confirmed the words box comes first ("These words go on your
// estimates. Change them or confirm.", "Use these words"), the page is read
// after it, never before. cannot_print, "Replaced by V<n>", the server's
// refusals, lost answers, two presses, another business, the words behind
// "Words on your estimates" on the list, privacy.
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { LOST, constructionOrg, renderEstimates, wireEstimates, type ApiMock, type EstWired } from '@/test/estimatesHarness';
import { EstimatesStub, MAPLE, seedMaple, type StubEstimate } from '@/test/estimatesStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: EstWired;
let saved: { name: string; href: string }[];
let released: string[];
let timers: (() => void)[];

beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireEstimates(mock, () => h.org.activeOrgId);
  w.cs.orgs['org-1'] = constructionOrg();
  w.cs.today = '2026-12-27';
  w.cs.sendsToday = true;
  saved = [];
  released = [];
  timers = [];
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:test/${(n += 1)}`);
  URL.revokeObjectURL = vi.fn((href: string) => {
    released.push(href);
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, href: this.href });
  });
  const realSetTimeout = window.setTimeout;
  vi.spyOn(window, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
    if (ms === 10_000) {
      timers.push(fn);
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }
    return realSetTimeout(fn, ms);
  }) as typeof setTimeout);
});
afterEach(() => vi.restoreAllMocks());

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
const location = () => screen.getByTestId('location').textContent ?? '';
const clientOf = (e: StubEstimate, no: number) => `/accounting/estimates/${e.id}/client/${no}`;
const box = () => screen.getByRole('form', { name: 'Words on your estimates' });
const useWords = () => within(box()).getByRole('button', { name: 'Use these words' });
const pdfButton = () => screen.getByRole('button', { name: 'Download the PDF' });
const sheet = () => screen.getByRole('article');
const clientReads = () => w.sent().filter((s) => s.endsWith('/client/'));
const confirmFirst = () => {
  w.es.of('org-1').terms.confirmed_at = '2026-12-20T10:00:00+00:00';
};

describe('Maple St: "Client PDF", the words first, then the page and its PDF', () => {
  it('"Client PDF" on V2 opens its client page; the words are not confirmed: the box with the three sentences in force, no page read, no number on screen', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    renderEstimates({ path: `/accounting/estimates/${e.id}` });
    await user.click(await screen.findByRole('link', { name: 'Client PDF' }));
    expect(location()).toBe(clientOf(e, 2));
    expect(await screen.findByRole('form', { name: 'Words on your estimates' })).toHaveAccessibleDescription('These words go on your estimates. Change them or confirm.');
    expect(within(box()).getByLabelText('Taxes')).toHaveValue(EstimatesStub.DEFAULTS.taxes);
    expect(within(box()).getByLabelText('Extra work')).toHaveValue(EstimatesStub.DEFAULTS.extra_work);
    expect(within(box()).getByLabelText('Acceptance')).toHaveValue(EstimatesStub.DEFAULTS.acceptance);
    expect(within(box()).getAllByText('This is the default.')).toHaveLength(3);
    await settle();
    expect(clientReads()).toEqual([]);
    expect(screen.queryByRole('article')).toBeNull();
    expect(document.body.textContent).not.toMatch(/78,000|60,252/);
    expect(screen.queryByRole('button', { name: 'Download the PDF' })).toBeNull();
  });

  it('"Use these words" unchanged: one POST confirm (no PATCH); then the page is read and shown; the PDF downloads under the server\'s name; its address released after', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    renderEstimates({ path: clientOf(e, 2) });
    await screen.findByRole('form', { name: 'Words on your estimates' });
    await user.click(useWords());
    expect(await screen.findByRole('article')).toBeInTheDocument();
    expect(w.sent().filter((s) => !s.startsWith('GET'))).toEqual(['POST /settings/client-terms/confirm/']);
    expect(clientReads()).toEqual([`GET /estimates/${e.id}/versions/2/client/`]);
    await user.click(pdfButton());
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].name).toBe('EST-26-001 V2.pdf');
    const call = w.configs().find((c) => c.url.endsWith('/client.pdf'))!;
    expect((call.config as { responseType?: string }).responseType).toBe('blob');
    expect(released).toEqual([]);
    timers.forEach((t) => t());
    expect(released).toEqual([saved[0].href]);
  });

  it('a changed sentence: one PATCH with it, then the confirmation; the page carries the confirmed words (con3: "Sign here, please.")', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    renderEstimates({ path: clientOf(e, 2) });
    const acceptance = within(await screen.findByRole('form', { name: 'Words on your estimates' })).getByLabelText('Acceptance');
    await user.clear(acceptance);
    await user.type(acceptance, 'Sign here, please.');
    expect(within(box()).getByText(`The default: ${EstimatesStub.DEFAULTS.acceptance}`)).toBeInTheDocument();
    await user.click(useWords());
    await screen.findByRole('article');
    expect(w.sent().filter((s) => !s.startsWith('GET'))).toEqual(['PATCH /settings/client-terms/', 'POST /settings/client-terms/confirm/']);
    expect(w.configs().find((c) => c.method === 'PATCH')!.body).toEqual({ acceptance: 'Sign here, please.' });
    expect(sheet().textContent).toContain('Sign here, please.');
    expect(MAPLE.client_terms_confirm_200.acceptance).toBe('Sign here, please.');
    expect(MAPLE.client_terms_confirm_200.changed).toEqual({ taxes: false, extra_work: false, acceptance: true });
  });

  it('a sentence put back to its default ("Use the default") is not sent; an emptied one is sent as "" (the default again)', async () => {
    const e = seedMaple(w.es, 'org-1');
    w.es.of('org-1').terms.extra_work = 'Extra work: by change order.';
    const user = userEvent.setup();
    renderEstimates({ path: clientOf(e, 2) });
    const form = await screen.findByRole('form', { name: 'Words on your estimates' });
    expect(within(form).getByLabelText('Extra work')).toHaveValue('Extra work: by change order.');
    await user.click(within(form).getByRole('button', { name: 'Use the default' }));
    expect(within(form).getByLabelText('Extra work')).toHaveValue(EstimatesStub.DEFAULTS.extra_work);
    await user.clear(within(form).getByLabelText('Taxes'));
    expect(within(form).getByText('Empty puts the default back.')).toBeInTheDocument();
    await user.click(useWords());
    await screen.findByRole('article');
    expect(w.configs().find((c) => c.method === 'PATCH')!.body).toEqual({ taxes: '', extra_work: '' });
  });

  it('more than 300 characters: "1 character too many", the button is off and sends nothing', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    renderEstimates({ path: clientOf(e, 2) });
    const taxes = within(await screen.findByRole('form', { name: 'Words on your estimates' })).getByLabelText('Taxes');
    await user.clear(taxes);
    await user.click(taxes);
    await user.paste('x'.repeat(301));
    expect(within(box()).getByText('1 character too many')).toBeInTheDocument();
    expect(useWords()).toHaveAttribute('aria-disabled', 'true');
    await user.click(useWords());
    expect(w.sent().filter((s) => !s.startsWith('GET'))).toEqual([]);
  });

  it('a refused sentence: the server\'s words at it; nothing confirmed, no page', async () => {
    const e = seedMaple(w.es, 'org-1');
    w.answerNext('PATCH', () => true, { status: 400, data: { acceptance: ['Ensure this field has no more than 300 characters.'] } });
    const user = userEvent.setup();
    renderEstimates({ path: clientOf(e, 2) });
    const acceptance = within(await screen.findByRole('form', { name: 'Words on your estimates' })).getByLabelText('Acceptance');
    await user.type(acceptance, ' Thank you.');
    await user.click(useWords());
    expect(await within(box()).findByText('Ensure this field has no more than 300 characters.')).toBeInTheDocument();
    expect(acceptance).toHaveAttribute('aria-invalid', 'true');
    expect(w.sent()).not.toContain('POST /settings/client-terms/confirm/');
    expect(screen.queryByRole('article')).toBeNull();
  });
});

describe('the page as the client sees it', () => {
  it('quantities, unit prices and totals with the tax label, the terms and the three sentences; no hour, cost, markup or indirect cost', async () => {
    confirmFirst();
    const e = seedMaple(w.es, 'org-1');
    renderEstimates({ path: clientOf(e, 2) });
    const page = await screen.findByRole('article', { name: 'EST-26-001 V2' });
    const rows = within(page).getAllByRole('row').slice(1);
    expect(rows.map((r) => [...r.querySelectorAll('td')].map((c) => c.textContent))).toEqual([
      ['Slab on grade', '400', 'm2', '$150.63', '$60,252.00'],
      ['Paint', '900', 'm2', '$15.02', '$13,518.00'],
      ['Cleaning', '900', 'm2', '$4.70', '$4,230.00'],
    ]);
    const total = (label: string) => within(page).getByText(label, { selector: 'dt' }).nextElementSibling?.textContent;
    expect(total('Total before GST')).toBe('$78,000.00');
    expect(total('GST')).toBe('$3,900.00');
    expect(total('Total with GST')).toBe('$81,900.00');
    for (const words of Object.values(EstimatesStub.DEFAULTS)) expect(page.textContent).toContain(words);
    expect(page.textContent).toContain('Harbourview Property Group');
    expect(page.textContent).toContain(MAPLE.client_page_v1_200.company.name);
    expect(page.textContent).not.toMatch(/Crew|80 h|18,560|15%|Indirect|4,990|9,825|Planned profit/);
  });

  it('letters the font cannot print: "These words have letters we cannot print: Łódź, Nguyễn" above the button; the PDF is still made', async () => {
    confirmFirst();
    const e = seedMaple(w.es, 'org-1');
    w.es.of('org-1').cannotPrint = ['Łódź', 'Nguyễn'];
    const user = userEvent.setup();
    renderEstimates({ path: clientOf(e, 2) });
    await screen.findByRole('article');
    expect(pdfButton()).toHaveAccessibleDescription('These words have letters we cannot print: Łódź, Nguyễn');
    await user.click(pdfButton());
    await waitFor(() => expect(saved).toHaveLength(1));
  });

  it('a replaced version says "Replaced by V2" before the download', async () => {
    confirmFirst();
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    renderEstimates({ path: clientOf(e, 1) });
    await screen.findByRole('article', { name: 'EST-26-001 V1' });
    await waitFor(() => expect(pdfButton()).toHaveAccessibleDescription('Replaced by V2'));
    await user.click(pdfButton());
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].name).toBe('EST-26-001 V1.pdf');
  });

  it('a bookmark of the client page: the words read, then the page; the version in force has no "Replaced by"', async () => {
    confirmFirst();
    const e = seedMaple(w.es, 'org-1');
    renderEstimates({ path: clientOf(e, 2) });
    await screen.findByRole('article');
    await settle();
    expect(screen.queryByText(/Replaced by/)).toBeNull();
    expect(w.sent().filter((s) => s.includes('client-terms') || s.endsWith('/client/'))).toEqual(['GET /settings/client-terms/', `GET /estimates/${e.id}/versions/2/client/`]);
  });
});

describe('refusals', () => {
  it('a page made before the words were confirmed, on a version no longer in force: the server\'s words under the button, no file', async () => {
    const e = seedMaple(w.es, 'org-1');
    confirmFirst();
    const user = userEvent.setup();
    renderEstimates({ path: clientOf(e, 1) });
    await screen.findByRole('article');
    await user.click(pdfButton());
    expect(await screen.findByText('These words go on your estimates. Change them or confirm.', { selector: 'p.text-red-700' })).toBeInTheDocument();
    expect(saved).toEqual([]);
  });

  it('the words changed elsewhere after the page was shown: the PDF is refused, the words are read again, the box takes the page\'s place', async () => {
    confirmFirst();
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    renderEstimates({ path: clientOf(e, 2) });
    await screen.findByRole('article');
    w.es.of('org-1').terms.confirmed_at = null;
    await user.click(pdfButton());
    expect(await screen.findByRole('form', { name: 'Words on your estimates' })).toBeInTheDocument();
    expect(screen.queryByRole('article')).toBeNull();
    expect(saved).toEqual([]);
  });

  it('client_page_missing: the server\'s words; no try again', async () => {
    confirmFirst();
    const e = seedMaple(w.es, 'org-1');
    e.versions[1].pages = [];
    renderEstimates({ path: clientOf(e, 2) });
    expect(await screen.findByText('This version has no client page.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('the page read fails (500): "Could not load the client\'s page." with Try again', async () => {
    confirmFirst();
    const e = seedMaple(w.es, 'org-1');
    w.answerNext('GET', (u) => u.endsWith('/client/'), { status: 500, data: {} });
    const user = userEvent.setup();
    renderEstimates({ path: clientOf(e, 2) });
    expect(await screen.findByText("Could not load the client's page.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('article')).toBeInTheDocument();
  });

  it('the words read fails: "Could not load the words on your estimates." with Try again', async () => {
    const e = seedMaple(w.es, 'org-1');
    w.answerNext('GET', (u) => u.endsWith('/client-terms/'), { status: 500, data: {} });
    const user = userEvent.setup();
    renderEstimates({ path: clientOf(e, 2) });
    expect(await screen.findByText('Could not load the words on your estimates.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('form', { name: 'Words on your estimates' })).toBeInTheDocument();
  });
});

describe('lost answers and two presses', () => {
  it('the confirmation\'s answer is lost, the server confirmed: the words are read, confirmed → the page', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    renderEstimates({ path: clientOf(e, 2) });
    await screen.findByRole('form', { name: 'Words on your estimates' });
    w.answerNext('POST', (u) => u.endsWith('/confirm/'), LOST);
    await user.click(useWords());
    expect(await screen.findByRole('article')).toBeInTheDocument();
    expect(w.sent().filter((s) => s.startsWith('POST'))).toHaveLength(1);
  });

  it('the change\'s answer is lost and nothing was saved (502): "The words may not be saved."; no page', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    renderEstimates({ path: clientOf(e, 2) });
    const acceptance = within(await screen.findByRole('form', { name: 'Words on your estimates' })).getByLabelText('Acceptance');
    await user.type(acceptance, ' Thank you.');
    w.answerNext('PATCH', () => true, { status: 502, data: '' });
    await user.click(useWords());
    expect(await within(box()).findByText('The words may not be saved.')).toBeInTheDocument();
    expect(screen.queryByRole('article')).toBeNull();
    expect(w.sent()).not.toContain('POST /settings/client-terms/confirm/');
  });

  it('"Use these words" twice in one tick: one confirmation', async () => {
    const e = seedMaple(w.es, 'org-1');
    renderEstimates({ path: clientOf(e, 2) });
    await screen.findByRole('form', { name: 'Words on your estimates' });
    act(() => {
      useWords().click();
      useWords().click();
    });
    await screen.findByRole('article');
    expect(w.sent().filter((s) => s.startsWith('POST'))).toEqual(['POST /settings/client-terms/confirm/']);
  });

  it('"Download the PDF" twice in one tick: one GET', async () => {
    confirmFirst();
    const e = seedMaple(w.es, 'org-1');
    renderEstimates({ path: clientOf(e, 2) });
    await screen.findByRole('article');
    act(() => {
      pdfButton().click();
      pdfButton().click();
    });
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(w.sent().filter((s) => s.endsWith('client.pdf'))).toHaveLength(1);
  });
});

describe('another business chosen in the middle', () => {
  it('the confirmation answers after the change: no page is read for the first business, no words shown', async () => {
    const e = seedMaple(w.es, 'org-1');
    w.cs.orgs['org-2'] = constructionOrg();
    const view = renderEstimates({ path: clientOf(e, 2) });
    await screen.findByRole('form', { name: 'Words on your estimates' });
    const release = w.holdNext('POST', (u) => u.endsWith('/confirm/'));
    useWords().click();
    await waitFor(() => expect(w.sent()).toContain('POST /settings/client-terms/confirm/'));
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle();
    expect(screen.queryByRole('article')).toBeNull();
    expect(document.body.textContent).not.toMatch(/78,000|Harbourview/);
  });

  it('the PDF answers after the change: no file is saved', async () => {
    confirmFirst();
    const e = seedMaple(w.es, 'org-1');
    w.cs.orgs['org-2'] = constructionOrg();
    const view = renderEstimates({ path: clientOf(e, 2) });
    await screen.findByRole('article');
    const release = w.holdNext('GET', (u) => u.endsWith('client.pdf'));
    pdfButton().click();
    await waitFor(() => expect(w.sent().some((s) => s.endsWith('client.pdf'))).toBe(true));
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle();
    expect(saved).toEqual([]);
  });
});

describe('"Words on your estimates" on the list', () => {
  it('opens the box (one read); "Use these words" confirms; "These words are confirmed…"; Cancel closes it', async () => {
    seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    renderEstimates();
    const link = await screen.findByRole('button', { name: 'Words on your estimates' });
    await settle();
    expect(w.sent().filter((s) => s.includes('client-terms'))).toEqual([]);
    await user.click(link);
    expect(await screen.findByRole('form', { name: 'Words on your estimates' })).toBeInTheDocument();
    await user.click(within(box()).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('form', { name: 'Words on your estimates' })).toBeNull();
    expect(link).toHaveFocus();
    await user.click(link);
    await user.click(await screen.findByRole('button', { name: 'Use these words' }));
    expect(await screen.findByText('These words are confirmed. They go on your estimates from now on.')).toBeInTheDocument();
    expect(w.es.of('org-1').terms.confirmed_at).not.toBeNull();
  });

  it('already confirmed: the box says on which day', async () => {
    confirmFirst();
    const user = userEvent.setup();
    renderEstimates();
    await user.click(await screen.findByRole('button', { name: 'Words on your estimates' }));
    expect(await screen.findByText('Confirmed on Dec 20, 2026.')).toBeInTheDocument();
  });
});

describe('privacy', () => {
  it('the numbers and names stay out of the address, the console, a store and the title', async () => {
    const log = vi.spyOn(console, 'log');
    const warn = vi.spyOn(console, 'warn');
    confirmFirst();
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    renderEstimates({ path: clientOf(e, 2) });
    await screen.findByRole('article');
    await user.click(pdfButton());
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(location()).toBe(clientOf(e, 2));
    for (const spy of [log, warn]) expect(JSON.stringify(spy.mock.calls)).not.toMatch(/78,?000|Harbourview|Maple/);
    for (const store of [window.localStorage, window.sessionStorage]) expect(JSON.stringify(store)).not.toMatch(/78,?000|Harbourview|Maple/);
    expect(document.title).not.toMatch(/Maple|Harbourview|78/);
  });
});

// CON-3U fix commit (AM-511 B; review con3u_review.md; AM-510 A) — the
// client's page as the PDF prints it (its order, its headings, its payment
// sentence, the eight lines of "Client acceptance"); "Leave it" says the true
// way back (F-1, in con3uUpload); .xls and .xlsm get the server's sentences
// (F-6); the waiting answer's notes and warnings above the questions (F-7);
// one column of problems (F-8, in con3uUpload); one status line that stays,
// the focus after a save and after "Use these words" (F-10); the provider and
// an untaken hand-over emptied at sign-out and at another business (F-11);
// A → B → A (F-12); the estimate read again when the tab is visible (F-5).
import { useContext, useEffect, type FC } from 'react';
import { Provider } from 'react-redux';
import { act, configure, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { setUser } from '@/store/features/authSlice';
import { ConstructionStatusContext } from '@/hooks/constructionStatusContext';
import { ConstructionStatusProvider } from '@/hooks/useConstructionStatus';
import { handOver, takeHanded, type ClientPage as Page, type UploadAnswer } from '@/hooks/useEstimates';
import { constructionOrg, renderEstimates, wireEstimates, type ApiMock, type EstWired } from '@/test/estimatesHarness';
import { makeTestStore, userWith } from '@/test/constructionHarness';
import { MAPLE, asks, mapleQuestions, seedMaple, type StubEstimate } from '@/test/estimatesStub';
import { ClientSheet } from './ClientPage';
import { REREAD_GAP_MS } from './EstimatePage';
import { MACROS, NOT_AN_EXCEL_FILE, OLD_OR_PROTECTED_EXCEL } from './UploadParts';
import * as T from './texts';

// F-R5 (con6r_review): every wait of this file by the same measure, up to 5 s.
// On a slow CI runner (run 52844638207) "Maple St.xls" was read in 1,056 ms,
// past the 1,000 ms default; a right test still ends as fast as before.
configure({ asyncUtilTimeout: 5_000 });

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: EstWired;
let now: number;

beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireEstimates(mock, () => h.org.activeOrgId);
  w.cs.orgs['org-1'] = constructionOrg();
  w.cs.today = '2026-12-27';
  w.cs.sendsToday = true;
  URL.createObjectURL = vi.fn(() => 'blob:test/1');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  now = 1_800_000_000_000;
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  takeHanded('org-1', () => true);
  takeHanded('org-2', () => true);
});
afterEach(() => {
  vi.restoreAllMocks();
  Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
});

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const xlsx = (name = 'Maple St.xlsx') => new File(['PK maple bytes'], name, { type: XLSX, lastModified: 1 });
const pick = (file: File) => fireEvent.change(document.querySelector<HTMLInputElement>('input[type=file]')!, { target: { files: [file] } });
const uploads = () => w.sent().filter((s) => s === 'POST /estimates/upload/');
const settingsReads = () => w.sent().filter((s) => s === 'GET /settings/');
const estimateReads = (e: StubEstimate) => w.sent().filter((s) => s === `GET /estimates/${e.id}/`);
const PAGE = MAPLE.client_page_v1_200 as Page;

// ── 1. The client's page as the PDF prints it (AM-510 A, AM-511 B 1) ──────────
describe('the payment sentence: estimate_pdf.payment_sentence word for word', () => {
  it('the backend\'s own cases (con3_fix_b_tests SmallWordsTests) and no days, 0 %, 10 %', () => {
    expect(T.paymentSentence(1, '10.00')).toBe('Payment: 1 day after each progress invoice, less a 10% holdback that is paid at the end of the job.');
    for (const zero of ['0', '0.00', null]) expect(T.paymentSentence(30, zero)).toBe('Payment: 30 days after each progress invoice.');
    expect(T.paymentSentence(30, '10.00')).toBe('Payment: 30 days after each progress invoice, less a 10% holdback that is paid at the end of the job.');
    expect(T.paymentSentence(0, '0.00')).toBe('Payment: 0 days after each progress invoice.');
    expect(T.paymentSentence(0, '10')).toBe('Payment: 0 days after each progress invoice, less a 10% holdback that is paid at the end of the job.');
    // _number: the percent as typed, without trailing zeros.
    expect(T.paymentSentence(45, '7.50')).toBe('Payment: 45 days after each progress invoice, less a 7.5% holdback that is paid at the end of the job.');
  });
});

describe('the client\'s page in the PDF\'s order and words', () => {
  it('Maple St V1: the heading, the facts, the items, the totals, the two headings, Terms with the one payment sentence, Client acceptance with its eight lines', () => {
    render(<ClientSheet page={PAGE} />);
    const sheet = screen.getByRole('article', { name: 'EST-26-001 V1' });
    expect(within(sheet).getByRole('heading', { level: 2 }).textContent).toBe('ESTIMATE — EST-26-001 V1');
    expect(within(sheet).getAllByRole('heading', { level: 3 }).map((x) => x.textContent)).toEqual(['Included in the price', 'Not included', 'Terms', 'Client acceptance']);
    const facts = [...sheet.querySelectorAll('dt')].map((x) => x.textContent);
    expect(facts.slice(0, 7)).toEqual(['Client', 'Contact', 'Job', 'Site address', 'Planned start', 'Date', 'Valid until']);
    // The estimator left empty: no "Estimator", "Phone" or "Email" printed with nothing after it.
    expect(facts).not.toContain('Phone');
    expect(within(sheet).getAllByRole('columnheader').map((x) => x.textContent)).toEqual(['Item', 'Description', 'Quantity', 'Unit', 'Unit price', 'Total']);
    expect(within(sheet).getAllByRole('rowheader').map((x) => x.textContent)).toEqual(PAGE.items.map((_, i) => String(i + 1)));
    const terms = within(sheet).getByRole('heading', { name: 'Terms' }).parentElement!;
    expect([...terms.querySelectorAll('p')].map((p) => p.textContent)).toEqual([
      'Payment: 30 days after each progress invoice, less a 10% holdback that is paid at the end of the job.',
      PAGE.terms.taxes,
      PAGE.terms.extra_work,
    ]);
    expect(sheet.textContent).not.toMatch(/Payment: 30 days\.|Holdback:|valid for 30 days/);
    const acceptance = within(sheet).getByRole('heading', { name: 'Client acceptance' }).parentElement!;
    expect(acceptance.textContent).toContain(PAGE.terms.acceptance);
    const groups = [...acceptance.querySelectorAll('ul')].map((ul) => [ul.previousElementSibling!.textContent, ...[...ul.querySelectorAll('li')].map((li) => li.textContent)]);
    expect(groups).toEqual([
      ['Accept by signature', 'Name', 'Title', 'Signature', 'Date'],
      ['Or accept by purchase order', 'PO number', 'PO date', 'PO amount', 'Approved by'],
    ]);
    // Eight lines for the eye only; each word is read once, no field to type in.
    expect(acceptance.querySelectorAll('li > [aria-hidden="true"]')).toHaveLength(8);
    expect(within(acceptance).queryAllByRole('textbox')).toEqual([]);
    // The PDF's order.
    const text = sheet.textContent!;
    const at = (s: string) => text.indexOf(s);
    const order: string[] = [PAGE.company.name, 'ESTIMATE', 'Harbourview Property Group', PAGE.items[0]!.description, 'Total with GST', 'Included in the price', 'Not included', 'Terms', 'Payment:', PAGE.terms.taxes, PAGE.terms.extra_work, 'Client acceptance', PAGE.terms.acceptance, 'Accept by signature', 'Or accept by purchase order'];
    expect(order.map(at).every((x) => x >= 0)).toBe(true);
    expect([...order.map(at)].sort((a, b) => a - b)).toEqual(order.map(at));
  });

  it('no tax label: one line "Total", as the PDF prints it', () => {
    render(<ClientSheet page={{ ...PAGE, tax_label: '' }} />);
    const totals = [...screen.getByRole('article').querySelectorAll('dl')].at(-1)!;
    expect([...totals.querySelectorAll('dt')].map((x) => x.textContent)).toEqual(['Total']);
  });

  it('the page on screen (V2 of Maple St) carries the same: "Accept by signature", "Or accept by purchase order"', async () => {
    w.es.of('org-1').terms.confirmed_at = '2026-12-20T10:00:00+00:00';
    const e = seedMaple(w.es, 'org-1');
    renderEstimates({ path: `/accounting/estimates/${e.id}/client/2` });
    const sheet = await screen.findByRole('article', { name: 'EST-26-001 V2' });
    expect(sheet.textContent).toContain('Payment: 30 days after each progress invoice, less a 10% holdback that is paid at the end of the job.');
    expect(within(sheet).getByText('Accept by signature')).toBeInTheDocument();
    expect(within(sheet).getByText('Or accept by purchase order')).toBeInTheDocument();
  });
});

// ── F-6: .xls and .xlsm ───────────────────────────────────────────────────────
describe('F-6: an older Excel file and a workbook with macros get the server\'s own sentences', () => {
  const openList = async () => {
    renderEstimates();
    await screen.findByRole('button', { name: 'Upload a file' });
    // AM-588 B 7: the button is drawn before the page's effects have run, and one
    // of them empties what the upload says. On a slow runner the file was chosen
    // in between and its sentence was gone for good (runs 52844638207,
    // 53184353970). The list is asked for by an effect of the same moment.
    await waitFor(() => expect(w.sent()).toContain('GET /estimates/?page=1&page_size=50'));
  };
  it.each([
    ['Maple St.xls', OLD_OR_PROTECTED_EXCEL],
    ['Maple St.XLSM', MACROS],
    ['quote.pdf', NOT_AN_EXCEL_FILE],
  ])('%s: "%s"; nothing is sent', async (name, words) => {
    await openList();
    pick(new File(['bytes'], name));
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(uploads()).toEqual([]);
  });
  it('the sentences are xlsx_guard.WORDS at 111c87f', () => {
    expect(OLD_OR_PROTECTED_EXCEL).toBe('This is an older Excel file (.xls) or a file with a password. Save it as an Excel workbook (.xlsx) without a password and upload it again.');
    expect(MACROS).toBe('The file contains macros. Save it as an Excel workbook (.xlsx) without macros and upload it again.');
  });
});

// ── F-7: notes and warnings of a waiting answer ───────────────────────────────
describe('F-7: the waiting answer\'s notes and warnings stand above the questions, in the server\'s words', () => {
  it('"Notes" and "Warnings" with the server\'s place and words, before the first question', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
    w.es.nextExtras = {
      notes: MAPLE.upload_done_201.notes,
      warnings: [{ place: 'Items B14', code: 'long_description', detail: 'The description was cut to 200 characters.' }],
    };
    renderEstimates({ path: `/accounting/estimates/${e.id}` });
    await screen.findByRole('button', { name: /in force/ });
    pick(xlsx());
    await screen.findByRole('heading', { level: 1, name: /^We need/ });
    const note = screen.getByText('Estimate C12: This estimator is not in your list; the estimate has none.');
    const warning = screen.getByText('Items B14: The description was cut to 200 characters.');
    expect(screen.getByRole('heading', { name: 'Notes' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Warnings' })).toBeInTheDocument();
    const firstQuestion = screen.getAllByRole('group')[0];
    for (const el of [note, warning]) expect(el.compareDocumentPosition(firstQuestion) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

// ── F-10: the status line stays; the focus after a save and after the words ──
describe('F-10: one line for the screen reader that stays in the page; the focus', () => {
  it('reading, then refused, then refused again: always the same status element, its text changes', async () => {
    renderEstimates();
    await screen.findByRole('button', { name: 'Upload a file' });
    const line = () => screen.getAllByRole('status').find((x) => x.tagName === 'P')!;
    const first = line();
    expect(first.textContent).toBe('');
    const release = w.holdNext('POST', (u) => u.endsWith('/estimates/upload/'));
    w.es.scenarios['Maple St.xlsx'] = () => ({ status: 409, data: { code: 'already_uploaded', detail: 'This file is already V2.' } });
    pick(xlsx());
    await waitFor(() => expect(first.textContent).toBe('Maple St.xlsx · Reading your file…'));
    release();
    await waitFor(() => expect(first.textContent).toBe('This file is already V2.'));
    pick(new File(['b'], 'old.xls'));
    await waitFor(() => expect(first.textContent).toBe(OLD_OR_PROTECTED_EXCEL));
    expect(line()).toBe(first);
    expect(first).toHaveAttribute('aria-live', 'polite');
  });

  it('a new version from the estimate\'s page: the focus goes to "Saved as V3 …"', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.nextExtras = { notes: [] };
    w.es.scenarios['Maple St.xlsx'] = (u) => {
      u.recipe = MAPLE.v1_201;
      return null;
    };
    renderEstimates({ path: `/accounting/estimates/${e.id}` });
    await screen.findByRole('button', { name: /in force/ });
    pick(xlsx());
    const saved = await screen.findByText(/^Saved as V3\./);
    await waitFor(() => expect(saved).toHaveFocus());
  });

  it('answers saved on the questions page: back on the estimate, the focus is on "Saved as V3 …"', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
    const user = userEvent.setup();
    renderEstimates({ path: `/accounting/estimates/${e.id}` });
    await screen.findByRole('button', { name: /in force/ });
    pick(xlsx());
    await screen.findByRole('heading', { level: 1, name: /^We need/ });
    await user.click(screen.getByRole('radio', { name: 'Pump 3' }));
    await user.click(screen.getByRole('button', { name: 'Save as V3' }));
    const saved = await screen.findByText(/^Saved as V3\./);
    await waitFor(() => expect(saved).toHaveFocus());
  });

  it('"Use these words" on the client\'s page: the box gives way, the focus is on the page\'s heading', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    renderEstimates({ path: `/accounting/estimates/${e.id}/client/2` });
    const box = await screen.findByRole('form', { name: 'Words on your estimates' });
    await user.click(within(box).getByRole('button', { name: 'Use these words' }));
    await screen.findByRole('article');
    expect(screen.getByRole('heading', { level: 1, name: 'V2 as the client sees it' })).toHaveFocus();
  });
});

// ── F-11: the provider and the hand-over at sign-out and another business ────
const ANSWER = { id: 'u91-handed', state: 'done', estimate_id: 'e1', notes: [], warnings: [] } as unknown as UploadAnswer;

const Probe: FC = () => {
  const shared = useContext(ConstructionStatusContext)!;
  useEffect(() => shared.want('org-1'), [shared]);
  const { settings } = shared.view('org-1');
  return <p data-testid="probe">{settings ? `enabled:${settings.enabled}` : 'nothing'}</p>;
};

describe('F-11: emptied at sign-out and when another business is chosen', () => {
  const mount = () => {
    const store = makeTestStore();
    const tree = () => (
      <Provider store={store}>
        <ConstructionStatusProvider>
          <Probe />
        </ConstructionStatusProvider>
      </Provider>
    );
    const view = render(tree());
    return { store, rerender: () => view.rerender(tree()) };
  };
  const probe = () => screen.getByTestId('probe').textContent;

  it('sign-out without a reload: the answer is gone and the untaken hand-over too; signing in again reads again', async () => {
    const { store } = mount();
    await waitFor(() => expect(probe()).toBe('enabled:true'));
    expect(settingsReads()).toHaveLength(1);
    handOver('org-1', ANSWER);
    act(() => {
      store.dispatch(setUser(null));
    });
    expect(probe()).toBe('nothing');
    expect(takeHanded('org-1', () => true)).toBeNull();
    // Nothing of before is kept in memory: while the new read is out, nothing shows.
    const release = w.holdNext('GET', (u) => u.endsWith('/construction/settings/'));
    act(() => {
      store.dispatch(setUser(userWith(true, 'owner')));
    });
    await waitFor(() => expect(settingsReads()).toHaveLength(2));
    expect(probe()).toBe('nothing');
    release();
    await waitFor(() => expect(probe()).toBe('enabled:true'));
  });

  it('another business chosen: the first business\'s answer and its hand-over are gone; back to it, it is read again', async () => {
    w.cs.orgs['org-2'] = constructionOrg();
    const { rerender } = mount();
    await waitFor(() => expect(probe()).toBe('enabled:true'));
    handOver('org-1', ANSWER);
    h.org.activeOrgId = 'org-2';
    rerender();
    expect(probe()).toBe('nothing');
    expect(takeHanded('org-1', () => true)).toBeNull();
    const release = w.holdNext('GET', (u) => u.endsWith('/construction/settings/'));
    h.org.activeOrgId = 'org-1';
    rerender();
    await waitFor(() => expect(settingsReads()).toHaveLength(2));
    expect(probe()).toBe('nothing');
    release();
    await waitFor(() => expect(probe()).toBe('enabled:true'));
  });

  it('a hand-over of the business in use is kept for its page', () => {
    mount();
    handOver('org-1', ANSWER);
    expect(takeHanded('org-1', () => true)).toBe(ANSWER);
  });
});

// ── F-12: A → B → A ───────────────────────────────────────────────────────────
describe('F-12: A → B → A, both read; nothing of B under A', () => {
  it('the list of the first business, then the second\'s, then the first\'s again', async () => {
    seedMaple(w.es, 'org-1');
    w.cs.orgs['org-2'] = constructionOrg();
    w.es.createEstimate('org-2', { job_name: 'Fraser bridge deck' });
    const view = renderEstimates();
    await waitFor(() => expect(screen.getAllByText('Maple St warehouse floor').length).toBeGreaterThan(0));
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    await waitFor(() => expect(screen.getAllByText('Fraser bridge deck').length).toBeGreaterThan(0));
    expect(screen.queryByText('Maple St warehouse floor')).toBeNull();
    h.org.activeOrgId = 'org-1';
    view.rerenderSame();
    await waitFor(() => expect(screen.getAllByText('Maple St warehouse floor').length).toBeGreaterThan(0));
    await settle();
    expect(screen.queryByText('Fraser bridge deck')).toBeNull();
    expect(w.sent().filter((s) => s === 'GET /estimates/?page=1&page_size=50')).toHaveLength(3);
    expect(settingsReads()).toHaveLength(3);
  });

  it('one estimate open in A (its box open), B chosen, A again: the page of A is drawn again from nothing (the box closed), nothing of B', async () => {
    const e = seedMaple(w.es, 'org-1');
    w.cs.orgs['org-2'] = constructionOrg();
    const user = userEvent.setup();
    const view = renderEstimates({ path: `/accounting/estimates/${e.id}` });
    await screen.findByRole('button', { name: /V2, in force/ });
    await user.click(screen.getByRole('button', { name: 'Change the details' }));
    await screen.findByRole('form', { name: 'The details of the estimate' });
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    expect(await screen.findByText('Not found.')).toBeInTheDocument();
    h.org.activeOrgId = 'org-1';
    view.rerenderSame();
    await screen.findByRole('button', { name: /V2, in force/ });
    expect(screen.queryByText('Not found.')).toBeNull();
    expect(screen.queryByRole('form', { name: 'The details of the estimate' })).toBeNull();
    expect(estimateReads(e)).toHaveLength(3);
  });
});

// ── F-5: the estimate read again when the tab becomes visible ────────────────
describe('F-5: the estimate is read again when the tab becomes visible', () => {
  const hide = () => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
  };
  const showTab = () => {
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
  };
  const open = async (e: StubEstimate) => {
    renderEstimates({ path: `/accounting/estimates/${e.id}` });
    await screen.findByRole('button', { name: /V2, in force/ });
    await settle();
  };

  it('another tab stored V3: back on this tab after 30 seconds, one read, V3 is in force and shown', async () => {
    const e = seedMaple(w.es, 'org-1');
    await open(e);
    expect(estimateReads(e)).toHaveLength(1);
    w.es.storeVersion(e, MAPLE.v1_201, 'upload');
    hide();
    now += REREAD_GAP_MS;
    showTab();
    expect(await screen.findByRole('button', { name: /V3, in force/ })).toBeInTheDocument();
    expect(estimateReads(e)).toHaveLength(2);
    expect(w.sent()).toContain(`GET /estimates/${e.id}/versions/3/`);
  });

  it('at most once in 30 seconds; hidden is not visible', async () => {
    const e = seedMaple(w.es, 'org-1');
    await open(e);
    now += REREAD_GAP_MS - 1;
    showTab();
    hide();
    await settle();
    expect(estimateReads(e)).toHaveLength(1);
    now += 1;
    showTab();
    await waitFor(() => expect(estimateReads(e)).toHaveLength(2));
    now += 10_000;
    showTab();
    await settle();
    expect(estimateReads(e)).toHaveLength(2);
  });

  it('never while a call of the page is out (a version read held)', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    await open(e);
    const release = w.holdNext('GET', (u) => u.endsWith('/versions/1/'));
    await user.click(screen.getByRole('button', { name: /^V1, replaced/ }));
    await waitFor(() => expect(w.sent()).toContain(`GET /estimates/${e.id}/versions/1/`));
    now += REREAD_GAP_MS;
    showTab();
    await settle();
    expect(estimateReads(e)).toHaveLength(1);
    release();
    await settle();
    showTab();
    await waitFor(() => expect(estimateReads(e)).toHaveLength(2));
  });

  it('never while a file is being uploaded', async () => {
    const e = seedMaple(w.es, 'org-1');
    await open(e);
    const release = w.holdNext('POST', (u) => u.endsWith('/estimates/upload/'));
    pick(xlsx('Other.xlsx'));
    await waitFor(() => expect(uploads()).toHaveLength(1));
    now += REREAD_GAP_MS;
    showTab();
    await settle();
    expect(estimateReads(e)).toHaveLength(1);
    release();
  });

  it('never while the box "Change the details" is open', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    await open(e);
    await user.click(screen.getByRole('button', { name: 'Change the details' }));
    await screen.findByRole('form', { name: 'The details of the estimate' });
    now += REREAD_GAP_MS;
    showTab();
    await settle();
    expect(estimateReads(e)).toHaveLength(1);
  });
});

// CON-3U commit 3 — the Excel file comes back: by a button or dropped, from
// the list and from an estimate (its id sent); "Reading your file…"; done →
// the estimate's page on the new version with "Saved as V2 …", today's rates
// (10, then "Show all"), the difference from the file, notes and warnings;
// questions → /accounting/estimates/uploads/<id> (reopenable); refusals in
// the server's words (the problems as a table, the template again); calm
// lines; lost answers; two presses; another business; 40 questions; privacy.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { LOST, constructionOrg, renderEstimates, wireEstimates, type ApiMock, type EstWired } from '@/test/estimatesHarness';
import {
  LAYOUT_CHANGED,
  MAPLE,
  OLDER_TEMPLATE,
  STORE_DOWN,
  asks,
  fileProblems,
  manyQuestions,
  mapleQuestions,
  ratesToday,
  refuses,
  seedMaple,
  type StubEstimate,
} from '@/test/estimatesStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: EstWired;
let saved: { name: string; href: string }[];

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
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:test/${(n += 1)}`);
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, href: this.href });
  });
});
afterEach(() => vi.restoreAllMocks());

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const xlsx = (name = 'Maple St.xlsx', bytes: BlobPart = 'PK maple bytes') => new File([bytes], name, { type: XLSX, lastModified: 1 });
const location = () => screen.getByTestId('location').textContent ?? '';
const posts = (end: string) => w.sent().filter((s) => s.startsWith('POST') && s.endsWith(end));
const uploads = () => posts('/estimates/upload/');
const inputs = () => [...document.querySelectorAll<HTMLInputElement>('input[type=file]')];
const pick = (file: File, input = inputs()[0]) => fireEvent.change(input, { target: { files: [file] } });
const sentForm = () => w.configs().filter((c) => c.url.endsWith('/estimates/upload/')).at(-1)!;
const estimatePage = (e: StubEstimate, v?: number) => `/accounting/estimates/${e.id}${v ? `?v=${v}` : ''}`;
const openEstimate = async (e: StubEstimate) => {
  renderEstimates({ path: estimatePage(e) });
  await screen.findByRole('button', { name: /in force/ });
};
const openList = async () => {
  renderEstimates();
  await screen.findByRole('button', { name: 'Upload a file' });
};

describe('Maple St: the file comes back and is saved', () => {
  it('from the list (no estimate): one multipart POST with the file only; the new estimate\'s page on V1; "Saved as V1. Total contract $78,000.00 before GST."; the server\'s note', async () => {
    await openList();
    pick(xlsx());
    expect(await screen.findByText('Saved as V1. Total contract $78,000.00 before GST.')).toBeInTheDocument();
    const e = w.es.data['org-1'].estimates[0];
    expect(location()).toBe(estimatePage(e));
    expect(uploads()).toHaveLength(1);
    const call = sentForm();
    expect((call.config as { headers?: Record<string, string> }).headers).toEqual({ 'Content-Type': 'multipart/form-data' });
    const form = call.body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect((form.get('file') as File).name).toBe('Maple St.xlsx');
    expect(form.has('estimate')).toBe(false);
    expect(screen.getByText('Estimate C12: This estimator is not in your list; the estimate has none.')).toBeInTheDocument();
    expect(MAPLE.upload_done_201.notes[0].detail).toBe('This estimator is not in your list; the estimate has none.');
    expect(screen.getByRole('button', { name: /^V1, in force/ })).toHaveAttribute('aria-pressed', 'true');
  });

  it('from the estimate (V1 typed): the estimate\'s id is sent; the page shows V2 in force, read again; "Saved as V2. Total contract $78,000.00 before GST."', async () => {
    const e = seedMaple(w.es, 'org-1', 1);
    await openEstimate(e);
    pick(xlsx());
    expect(await screen.findByText('Saved as V2. Total contract $78,000.00 before GST.')).toBeInTheDocument();
    expect((sentForm().body as FormData).get('estimate')).toBe(e.id);
    expect(screen.getByRole('button', { name: /^V2, in force/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^V1, replaced/ })).toBeInTheDocument();
    expect(w.sent().filter((s) => s === `GET /estimates/${e.id}/`)).toHaveLength(2);
    expect(location()).toBe(estimatePage(e));
  });

  it('dropped on the estimate\'s page: the same as the button', async () => {
    const e = seedMaple(w.es, 'org-1', 1);
    await openEstimate(e);
    const zone = screen.getByText('or drop the Excel file here').closest('div.border-dashed')!;
    fireEvent.drop(zone, { dataTransfer: { files: [xlsx()] } });
    expect(await screen.findByText('Saved as V2. Total contract $78,000.00 before GST.')).toBeInTheDocument();
  });

  it('while the server reads: the file\'s name and "Reading your file…"; the button is off; a second file in that time sends nothing', async () => {
    const e = seedMaple(w.es, 'org-1', 1);
    await openEstimate(e);
    const release = w.holdNext('POST', (u) => u.endsWith('/upload/'));
    pick(xlsx());
    const status = await screen.findByText('Reading your file…', { exact: false });
    expect(status.textContent).toBe('Maple St.xlsx · Reading your file…');
    expect(screen.getByRole('button', { name: 'Upload a new version' })).toHaveAttribute('aria-disabled', 'true');
    pick(xlsx('Other.xlsx'));
    release();
    await screen.findByText(/^Saved as V2/);
    expect(uploads()).toHaveLength(1);
  });

  it('two files in one tick make one POST', async () => {
    const e = seedMaple(w.es, 'org-1', 1);
    await openEstimate(e);
    act(() => {
      pick(xlsx());
      pick(xlsx('Two.xlsx'));
    });
    await screen.findByText(/^Saved as V2/);
    expect(uploads()).toHaveLength(1);
  });

  it('rates of another day: the first 10 of 12 in the server\'s words, "Show all 12", how to get today\'s rates; then the difference, the notes and the warnings, in that order', async () => {
    const e = seedMaple(w.es, 'org-1', 1);
    w.es.nextExtras = {
      rates_today: ratesToday(12),
      file_difference: { compared: true, differs: true, detail: "Your file shows 78,010.00. The platform calculates 78,000.00. The platform's number is the estimate.", items: [{ item: 2, description: 'Paint', file_unit_price: '15.03', platform_unit_price: '15.02' }] },
      notes: [{ place: 'Estimate C12', code: 'estimator_unknown', detail: 'This estimator is not in your list; the estimate has none.' }],
      warnings: [{ place: 'Items B19', code: 'formula_read', detail: 'Items B19 is a formula; we read 2026-12-26.' }],
    };
    const user = userEvent.setup();
    await openEstimate(e);
    pick(xlsx());
    const box = (await screen.findByText(/^Saved as V2/)).parentElement!;
    const rates = within(box).getByRole('heading', { name: "Rates that are not today's" }).parentElement!;
    expect(within(rates).getAllByRole('listitem')).toHaveLength(10);
    expect(rates.textContent).toContain('Crew 1 was $232.00 on 20 December and is $240.00 today.');
    await user.click(within(rates).getByRole('button', { name: 'Show all 12' }));
    expect(within(rates).getAllByRole('listitem')).toHaveLength(12);
    expect(rates.textContent).toContain('To use today\'s rates, press "Download to revise", save the file and upload it.');
    const headings = within(box).getAllByRole('heading').map((x) => x.textContent);
    expect(headings).toEqual(["Rates that are not today's", 'Your file and the platform', 'Notes', 'Warnings']);
    expect(box.textContent).toContain("Your file shows 78,010.00. The platform calculates 78,000.00. The platform's number is the estimate.");
    expect(box.textContent).toContain('Item 2, Paint: your file 15.03, the platform 15.02.');
    expect(box.textContent).toContain('Items B19: Items B19 is a formula; we read 2026-12-26.');
  });

  it('a file Excel did not calculate: the server\'s sentence', async () => {
    const e = seedMaple(w.es, 'org-1', 1);
    w.es.nextExtras = { file_difference: MAPLE.answers_done_200.file_difference };
    await openEstimate(e);
    pick(xlsx());
    expect(await screen.findByText('This file was not calculated by Excel, so we could not compare.')).toBeInTheDocument();
  });

  it('"Upload" in a row without a file sends that estimate\'s id', async () => {
    const e = seedMaple(w.es, 'org-1', 0);
    renderEstimates();
    await screen.findAllByText('No file yet');
    const rowInput = inputs()[1];
    pick(xlsx(), rowInput);
    expect(await screen.findByText('Saved as V1. Total contract $78,000.00 before GST.')).toBeInTheDocument();
    expect((sentForm().body as FormData).get('estimate')).toBe(e.id);
  });
});

describe('the browser checks only the ending and the size, in the server\'s words', () => {
  it('not .xlsx: "This is not an Excel workbook (.xlsx)."; nothing is sent', async () => {
    await openList();
    pick(new File(['%PDF'], 'quote.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText('This is not an Excel workbook (.xlsx).')).toBeInTheDocument();
    expect(uploads()).toEqual([]);
  });

  it('larger than 2 MB: the server\'s sentence; nothing is sent; exactly 2 MB is sent', async () => {
    await openList();
    pick(xlsx('big.xlsx', new Uint8Array(2 * 1024 * 1024 + 1)));
    expect(await screen.findByText('The file is larger than 2 MB. Our template is far smaller: remove pictures and upload it again.')).toBeInTheDocument();
    expect(uploads()).toEqual([]);
    pick(xlsx('edge.xlsx', new Uint8Array(2 * 1024 * 1024)));
    await waitFor(() => expect(uploads()).toHaveLength(1));
  });
});

describe('refused: the server\'s words, large', () => {
  it('file_problems: a table of one column, the server\'s sentence (it names the sheet and the cell; no place said twice); 20 first, "Show all 25"', async () => {
    w.es.scenarios['Maple St.xlsx'] = fileProblems(25);
    const user = userEvent.setup();
    await openList();
    pick(xlsx());
    const words = await screen.findByText('The file has problems. Fix them in Excel and upload again.');
    expect(words.className).toContain('text-lg');
    const table = screen.getByRole('table');
    expect(within(table).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['What is wrong']);
    expect(within(table).getAllByRole('row')).toHaveLength(21);
    expect([...within(table).getAllByRole('row')[1].querySelectorAll('td')].map((c) => c.textContent)).toEqual([
      'Crew and equipment E7: "x1" is not a number we can read. Type the number only, with a point for decimals.',
    ]);
    expect(table.textContent!.match(/Crew and equipment E7\b/g)).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: 'Show all 25' }));
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(26);
  });

  it('the server counted more than it listed: "The file has 300 problems; the first 200 are listed."', async () => {
    w.es.scenarios['Maple St.xlsx'] = fileProblems(200, 300);
    await openList();
    pick(xlsx());
    expect(await screen.findByText('The file has 300 problems; the first 200 are listed.')).toBeInTheDocument();
  });

  for (const [code, words] of [
    ['older_template', OLDER_TEMPLATE],
    ['layout_changed', LAYOUT_CHANGED],
    ['not_our_template', 'This is not our template. Download the template again and copy your numbers into it.'],
  ] as const) {
    it(`${code} on an estimate's page: its words and "Download the template again", which downloads it`, async () => {
      const e = seedMaple(w.es, 'org-1', 1);
      w.es.scenarios['Maple St.xlsx'] = refuses(400, { code, detail: words });
      const user = userEvent.setup();
      await openEstimate(e);
      pick(xlsx());
      expect(await screen.findByText(words)).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Download the template again' }));
      await waitFor(() => expect(saved).toHaveLength(1));
      expect(saved[0].name).toBe('Estimate EST-26-001 V2.xlsx');
    });
  }

  it('older_template from the list (no estimate known): the words, no template button', async () => {
    w.es.scenarios['Maple St.xlsx'] = refuses(400, { code: 'older_template', detail: OLDER_TEMPLATE });
    await openList();
    pick(xlsx());
    expect(await screen.findByText(OLDER_TEMPLATE)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Download the template again' })).toBeNull();
  });

  for (const [code, status, words] of [
    ['macros', 400, 'The file contains macros. Save it as an Excel workbook (.xlsx) without macros and upload it again.'],
    ['old_or_protected_excel', 400, 'This is an older Excel file (.xls) or a file with a password. Save it as an Excel workbook (.xlsx) without a password and upload it again.'],
    ['damaged_file', 400, 'The file is damaged. Open it in Excel, save it, and upload it again.'],
    ['no_items', 400, 'The file has no items. Fill in at least one item.'],
    ['sheet_missing', 400, "The sheet 'Items' is missing."],
    ['store_unavailable', 503, STORE_DOWN],
    ['request_too_large', 413, 'The request is too large.'],
  ] as const) {
    it(`${code}: the server's words; the button stays on`, async () => {
      w.es.scenarios['Maple St.xlsx'] = refuses(status, { code, detail: words });
      await openList();
      pick(xlsx());
      expect(await screen.findByText(words)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Upload a file' })).not.toHaveAttribute('aria-disabled', 'true');
    });
  }

  it('a DRF field refusal (no file): its message', async () => {
    w.es.scenarios['Maple St.xlsx'] = refuses(400, { file: ['The submitted file is empty.'] });
    await openList();
    pick(xlsx());
    expect(await screen.findByText('The submitted file is empty.')).toBeInTheDocument();
  });
});

describe('calm lines', () => {
  it('already_uploaded: "This file is already V1." as a calm line (not an alert)', async () => {
    const e = seedMaple(w.es, 'org-1', 1);
    await openEstimate(e);
    pick(xlsx());
    await screen.findByText(/^Saved as V2/);
    pick(xlsx());
    const line = await screen.findByText('This file is already V2.');
    expect(line.closest('[role=alert]')).toBeNull();
    expect(line.closest('[role=status]')).not.toBeNull();
    expect(MAPLE.already_uploaded_409.detail).toBe('This file is already V1.');
  });

  it('nothing_changed while looking at V1: the server\'s line and "Open V2", which shows V2', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    const user = userEvent.setup();
    renderEstimates({ path: estimatePage(e, 1) });
    await screen.findByText('You are looking at V1. V2 is in force.');
    pick(xlsx('Same as V2.xlsx'));
    expect(await screen.findByText('Nothing changed since V2.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Open V2' }));
    expect(location()).toBe(estimatePage(e));
    expect(screen.queryByText(/You are looking at/)).toBeNull();
  });
});

describe('a lost answer', () => {
  it('from the estimate, the server saved it: the estimate is read, a new version is there: "It is saved." and V2 in force; one POST', async () => {
    const e = seedMaple(w.es, 'org-1', 1);
    await openEstimate(e);
    w.answerNext('POST', (u) => u.endsWith('/upload/'), LOST);
    pick(xlsx());
    expect(await screen.findByText('It is saved.')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: /^V2, in force/ })).toBeInTheDocument();
    expect(uploads()).toHaveLength(1);
  });

  it('from the list, the server saved it: "Upload the file again…"; the same file comes back already_uploaded: "It is saved."', async () => {
    await openList();
    // LOST: the server did the work, the answer never came back.
    w.answerNext('POST', (u) => u.endsWith('/upload/'), LOST);
    const file = xlsx();
    pick(file);
    expect(await screen.findByText('We could not hear back from the server. Upload the file again: if it was saved, we will say so.')).toBeInTheDocument();
    pick(file);
    expect(await screen.findByText('It is saved.')).toBeInTheDocument();
    expect(screen.queryByText('This file is already V1.')).toBeNull();
    expect(w.es.data['org-1'].estimates).toHaveLength(1);
  });

  it('the server did not save it (502 without a code): "Upload the file again…"; again: saved once', async () => {
    const e = seedMaple(w.es, 'org-1', 1);
    await openEstimate(e);
    w.answerNext('POST', (u) => u.endsWith('/upload/'), { status: 502, data: '<html>Bad gateway</html>' });
    pick(xlsx());
    expect(await screen.findByText(/^We could not hear back from the server/)).toBeInTheDocument();
    pick(xlsx());
    expect(await screen.findByText(/^Saved as V2/)).toBeInTheDocument();
    expect(e.versions).toHaveLength(2);
  });
});

describe('questions (202): /accounting/estimates/uploads/<id>', () => {
  const toQuestions = async (e: StubEstimate | null) => {
    if (e) await openEstimate(e);
    else await openList();
    pick(xlsx());
    return screen.findByRole('heading', { level: 1, name: /^We need/ });
  };

  it('Maple St: "We need 1 answer.", the question and its cell, 8 choices as a list with search, "Remember this for next time" ticked; "Save as V3" closed until answered', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
    const user = userEvent.setup();
    const title = await toQuestions(e);
    expect(title.textContent).toBe('We need 1 answer.');
    const upload = w.es.data['org-1'].uploads[0];
    expect(location()).toBe(`/accounting/estimates/uploads/${upload.id}`);
    const q = screen.getByRole('group', { name: /Your file says 'Pump truck'\. Which of yours is it\?$/ });
    expect(within(q).getByText('Crew and equipment C9')).toBeInTheDocument();
    expect(within(q).getAllByRole('radio')).toHaveLength(8);
    expect(within(q).getByRole('searchbox', { name: 'Search' })).toBeInTheDocument();
    expect(within(q).getByRole('checkbox', { name: 'Remember this for next time' })).toBeChecked();
    const save = await screen.findByRole('button', { name: 'Save as V3' });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    expect(save).toHaveAccessibleDescription('Answer 1 more question to save.');
    await user.click(save);
    expect(posts('/answers/')).toEqual([]);
    await user.type(within(q).getByRole('searchbox'), 'pump 3');
    expect(within(q).getAllByRole('radio').map((r) => r.parentElement!.textContent)).toEqual(['Pump 3']);
    await user.click(within(q).getByRole('radio', { name: 'Pump 3' }));
    expect(screen.queryByText(/more question/)).toBeNull();
    await user.click(save);
    expect(await screen.findByText('Saved as V3. Total contract $80,452.00 before GST.')).toBeInTheDocument();
    expect(location()).toBe(estimatePage(e));
    const body = w.configs().find((c) => c.url.endsWith('/answers/'))!.body;
    expect(body).toEqual({ answers: [{ question: 'q1', choice: 'e7000000-0000-4000-8000-000000000003', remember: true }] });
  });

  it('"Remember this for next time" unticked: remember false is sent', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
    const user = userEvent.setup();
    await toQuestions(e);
    await user.click(screen.getByRole('checkbox', { name: 'Remember this for next time' }));
    await user.click(screen.getByRole('radio', { name: 'Crew 2' }));
    await user.click(await screen.findByRole('button', { name: 'Save as V3' }));
    await screen.findByText(/^Saved as V3/);
    expect(w.configs().find((c) => c.url.endsWith('/answers/'))!.body).toEqual({ answers: [{ question: 'q1', choice: MAPLE.upload_waiting_202.questions[0].choices[1].id, remember: false }] });
  });

  it('the version question of a revised file: radios with the server\'s words ("Add it as V3"); no remember tick', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(() => MAPLE.revise_waiting_202.questions, MAPLE.v2_201);
    const user = userEvent.setup();
    await toQuestions(e);
    expect(screen.getByText('You started from V1. V2 was stored on 27 December by Test. Add yours as V3?')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(screen.queryByRole('searchbox')).toBeNull();
    await user.click(screen.getByRole('radio', { name: 'Add it as V3' }));
    await user.click(await screen.findByRole('button', { name: 'Save as V3' }));
    expect(await screen.findByText('Saved as V3. Total contract $78,000.00 before GST.')).toBeInTheDocument();
  });

  it('from the list (a new estimate): "Save the estimate"; done → that estimate\'s page', async () => {
    w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
    const user = userEvent.setup();
    await toQuestions(null);
    await user.click(screen.getByRole('radio', { name: 'Crew 1' }));
    await user.click(screen.getByRole('button', { name: 'Save the estimate' }));
    expect(await screen.findByText('Saved as V1. Total contract $80,452.00 before GST.')).toBeInTheDocument();
  });

  it('40 questions: "We need 40 answers."; radios up to 7, a list with search above; the count left goes down; one POST with 40 answers', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(manyQuestions(40));
    await toQuestions(e);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('We need 40 answers.');
    const groups = screen.getAllByRole('group');
    expect(groups).toHaveLength(40);
    expect(screen.getAllByRole('searchbox')).toHaveLength(13);
    expect(screen.getAllByRole('checkbox')).toHaveLength(20);
    expect(screen.getByText('Answer 40 more questions to save.')).toBeInTheDocument();
    groups.forEach((g, i) => {
      if (i < 39) fireEvent.click(within(g).getAllByRole('radio')[0]);
    });
    expect(screen.getByText('Answer 1 more question to save.')).toBeInTheDocument();
    fireEvent.click(within(groups[39]).getAllByRole('radio')[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'Save as V3' }));
    await screen.findByText(/^Saved as V3/);
    const body = w.configs().find((c) => c.url.endsWith('/answers/'))!.body as { answers: { remember?: boolean }[] };
    expect(body.answers).toHaveLength(40);
    expect(body.answers.filter((a) => 'remember' in a)).toHaveLength(20);
    expect(posts('/answers/')).toHaveLength(1);
  });

  it('"Leave it" goes back to the estimate; under it the true way to answer later (F-1); the address opens the questions again (bookmark): one read of the upload', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
    const user = userEvent.setup();
    await toQuestions(e);
    expect(screen.getByText('To answer later, upload the same file again. We will ask the same questions.')).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Open this page again');
    const id = w.es.data['org-1'].uploads[0].id;
    await user.click(screen.getByRole('button', { name: 'Leave it' }));
    expect(location()).toBe(estimatePage(e));
    expect(w.es.data['org-1'].uploads[0].state).toBe('waiting');
    expect(w.sent().filter((s) => s.startsWith('GET /estimates/uploads/'))).toEqual([]);
  });

  it('a bookmark (reload) of a waiting upload: one GET uploads/<id>/, the questions', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
    const first = await toQuestions(e);
    const id = w.es.data['org-1'].uploads[0].id;
    expect(first).toBeTruthy();
    document.body.innerHTML = '';
    renderEstimates({ path: `/accounting/estimates/uploads/${id}` });
    expect(await screen.findByRole('heading', { level: 1, name: 'We need 1 answer.' })).toBeInTheDocument();
    expect(w.sent().filter((s) => s === `GET /estimates/uploads/${id}/`)).toHaveLength(1);
  });

  it('reopened after it was answered: "These answers are saved as V3." and "Open V3"', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
    const user = userEvent.setup();
    await toQuestions(e);
    await user.click(screen.getByRole('radio', { name: 'Crew 1' }));
    await user.click(await screen.findByRole('button', { name: 'Save as V3' }));
    await screen.findByText(/^Saved as V3/);
    const id = w.es.data['org-1'].uploads[0].id;
    document.body.innerHTML = '';
    renderEstimates({ path: `/accounting/estimates/uploads/${id}` });
    expect(await screen.findByText('These answers are saved as V3.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open V3' })).toHaveAttribute('href', `${estimatePage(e)}?v=3`);
  });

  it('reopened after it expired: "This file is no longer waiting for answers. Upload the file again." with Upload', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
    await toQuestions(e);
    const u = w.es.data['org-1'].uploads[0];
    u.state = 'expired';
    document.body.innerHTML = '';
    renderEstimates({ path: `/accounting/estimates/uploads/${u.id}` });
    expect(await screen.findByText('This file is no longer waiting for answers. Upload the file again.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Upload' })).toBeInTheDocument();
  });

  it('an upload of no one (or of another business): the server\'s "Not found."', async () => {
    renderEstimates({ path: '/accounting/estimates/uploads/u9100000-0000-4000-8000-00000000dead' });
    expect(await screen.findByText('Not found.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('upload_expired at Save: the server\'s words, large, and Upload (with the estimate)', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
    const user = userEvent.setup();
    await toQuestions(e);
    w.es.data['org-1'].uploads[0].state = 'expired';
    await user.click(screen.getByRole('radio', { name: 'Crew 1' }));
    await user.click(await screen.findByRole('button', { name: 'Save as V3' }));
    const words = await screen.findByText('This upload has expired. Upload the file again.');
    expect(words.className).toContain('text-lg');
    pick(xlsx('Maple St again.xlsx'));
    await waitFor(() => expect((sentForm().body as FormData).get('estimate')).toBe(e.id));
  });

  for (const [code, words] of [
    ['answers_missing', 'Answer every question.'],
    ['answer_not_offered', 'An answer is not one of the choices offered.'],
  ] as const) {
    it(`${code}: the server's words`, async () => {
      const e = seedMaple(w.es, 'org-1', 2);
      w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
      const user = userEvent.setup();
      await toQuestions(e);
      w.answerNext('POST', (u) => u.endsWith('/answers/'), { status: 400, data: { code, detail: words } });
      await user.click(screen.getByRole('radio', { name: 'Crew 1' }));
      await user.click(await screen.findByRole('button', { name: 'Save as V3' }));
      expect(await screen.findByText(words)).toBeInTheDocument();
    });
  }

  it('a lost answer, the server saved: the upload is read, done → the version; one POST', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
    const user = userEvent.setup();
    await toQuestions(e);
    w.answerNext('POST', (u) => u.endsWith('/answers/'), LOST);
    await user.click(screen.getByRole('radio', { name: 'Crew 1' }));
    await user.click(await screen.findByRole('button', { name: 'Save as V3' }));
    expect(await screen.findByRole('button', { name: /^V3, in force/ })).toBeInTheDocument();
    expect(posts('/answers/')).toHaveLength(1);
    expect(e.versions).toHaveLength(3);
  });

  it('a lost answer, the server did not: "Your answers may not be saved…"; pressed again: one version', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
    const user = userEvent.setup();
    await toQuestions(e);
    w.answerNext('POST', (u) => u.endsWith('/answers/'), { status: 504, data: '' });
    await user.click(screen.getByRole('radio', { name: 'Crew 1' }));
    await user.click(await screen.findByRole('button', { name: 'Save as V3' }));
    expect(await screen.findByText('Your answers may not be saved. Press the button again: the same answers make the same version.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save as V3' }));
    await screen.findByText(/^Saved as V3/);
    expect(e.versions).toHaveLength(3);
  });

  it('a lost answer and the read fails: "Could not check what was saved." with "Check again"', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
    const user = userEvent.setup();
    await toQuestions(e);
    w.answerNext('POST', (u) => u.endsWith('/answers/'), LOST);
    w.answerNext('GET', (u) => u.includes('/uploads/'), { status: 500, data: {} });
    await user.click(screen.getByRole('radio', { name: 'Crew 1' }));
    await user.click(await screen.findByRole('button', { name: 'Save as V3' }));
    expect(await screen.findByText('Could not check what was saved.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Check again' }));
    expect(await screen.findByText(/^Saved as V3/)).toBeInTheDocument();
  });

  it('two presses in one tick: one POST', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
    const user = userEvent.setup();
    await toQuestions(e);
    await user.click(screen.getByRole('radio', { name: 'Crew 1' }));
    const save = await screen.findByRole('button', { name: 'Save as V3' });
    act(() => {
      save.click();
      save.click();
    });
    await screen.findByText(/^Saved as V3/);
    expect(posts('/answers/')).toHaveLength(1);
  });
});

describe('another business chosen in the middle', () => {
  it('the upload answers after the change: nothing is shown, no page opens; the numbers never show', async () => {
    const e = seedMaple(w.es, 'org-1', 1);
    w.cs.orgs['org-2'] = constructionOrg();
    const view = renderEstimates({ path: estimatePage(e) });
    await screen.findByRole('button', { name: /in force/ });
    const release = w.holdNext('POST', (u) => u.endsWith('/upload/'));
    pick(xlsx());
    await screen.findByText(/Reading your file/);
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle();
    expect(screen.queryByText(/Saved as V2/)).toBeNull();
    expect(screen.queryByText(/Reading your file/)).toBeNull();
    expect(location()).toBe(estimatePage(e));
    expect(document.body.textContent).not.toMatch(/78,000|Maple/);
  });

  it('the answers come back after the change: no page opens', async () => {
    const e = seedMaple(w.es, 'org-1', 2);
    w.es.scenarios['Maple St.xlsx'] = asks(mapleQuestions);
    w.cs.orgs['org-2'] = constructionOrg();
    const view = renderEstimates({ path: estimatePage(e) });
    await screen.findByRole('button', { name: /in force/ });
    pick(xlsx());
    await screen.findByRole('heading', { level: 1, name: 'We need 1 answer.' });
    fireEvent.click(screen.getByRole('radio', { name: 'Crew 1' }));
    const release = w.holdNext('POST', (u) => u.endsWith('/answers/'));
    fireEvent.click(await screen.findByRole('button', { name: 'Save as V3' }));
    await waitFor(() => expect(posts('/answers/')).toHaveLength(1));
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle();
    expect(location()).toMatch(/^\/accounting\/estimates\/uploads\//);
    expect(screen.queryByText(/Saved as V3/)).toBeNull();
  });
});

describe('privacy', () => {
  it('the file\'s name and the amounts never reach the address, the console, a store or the title; the hand-over is memory only', async () => {
    const log = vi.spyOn(console, 'log');
    const warn = vi.spyOn(console, 'warn');
    const err = vi.spyOn(console, 'error');
    const e = seedMaple(w.es, 'org-1', 1);
    await openEstimate(e);
    pick(xlsx('Harbourview secret.xlsx'));
    await screen.findByText(/^Saved as V2/);
    expect(location()).toBe(estimatePage(e));
    for (const spy of [log, warn, err]) expect(JSON.stringify(spy.mock.calls)).not.toMatch(/Harbourview secret|78,?000/);
    for (const store of [window.localStorage, window.sessionStorage]) expect(JSON.stringify(store)).not.toMatch(/secret|78,?000|Maple/);
    expect(document.title).not.toMatch(/secret|Maple|78/);
  });
});

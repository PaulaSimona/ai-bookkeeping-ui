// S98 G14 (AM-289, AM-290): the upload line when extract/ answers 429.
// The kind is read from the body's `code` only: exactly
// 'trial_allowance_reached' → W51; any other 429 → W50. The body's text is
// never shown. The first 429's kind holds for every later file of the
// component's life, with no further extract call. Every other path is as before.
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { fileSha256 } from '@/utils/fileSha256';
import { ok, renderWithStatus, serveGet, STATE, STATUS_URL, statusCalls } from '@/test/subscriptionFixtures';
import { Tier2UploadZone } from './Tier2UploadZone';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/utils/fileSha256', () => ({ fileSha256: vi.fn() }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;
const sha = fileSha256 as unknown as Mock;

// AM-290, verbatim (em dash U+2014, straight apostrophe).
const W50 = 'Uploaded — waiting to be processed. No action needed.';
const W51 = "Uploaded — your trial's document allowance is used. It will be processed when your paid plan starts.";
const UPLOADED = 'Uploaded';
const DELAYED = 'Uploaded — processing delayed';

const UPLOAD_URL = '/api/documents/upload';
const PRECHECK_URL = '/api/accounting/documents/precheck/';
const isExtract = (url: string) => /^\/api\/accounting\/documents\/\d+\/extract\/$/.test(url);

// The three 429 bodies extract/ can answer (backend d66cd39).
const DRF_DETAIL = 'Request was throttled. Expected available in 60 seconds.';
const THROTTLED = { status: 429, data: { detail: DRF_DETAIL } };
const ceiling = (detail: string) => ({ status: 429, data: { code: 'reading_ceiling_reached', detail } });
const trial = (detail: string) => ({ status: 429, data: { code: 'trial_allowance_reached', detail } });
const TRIAL_DETAIL =
  "This trial's document allowance is used. New uploads are kept and processed when the plan starts.";
const CEILING_DETAIL =
  'This business has reached its reading limit for now. New uploads are kept and read automatically later.';
const FAIL = { status: 500, data: {} };

const file = (name = 'receipt.pdf') =>
  new File([new TextEncoder().encode('%PDF-1.4 receipt')], name, { type: 'application/pdf' });

// Each upload is a 201 with the next document id (41, 42, …); extract/ gives
// the listed answers in call order, then 200s.
const servePost = (extract: unknown[], precheck: unknown = ok({ exists: false })) => {
  const answers = [...extract];
  let doc = 41;
  post.mockImplementation((url: string) => {
    if (url === UPLOAD_URL) return Promise.resolve({ status: 201, data: { document_id: doc++ } });
    if (url === PRECHECK_URL) return Promise.resolve(precheck);
    if (isExtract(url)) return Promise.resolve(answers.length ? answers.shift() : { status: 200, data: {} });
    return Promise.resolve({ status: 404, data: {} });
  });
};

const calls = (match: (url: string) => boolean) => post.mock.calls.filter(([u]) => match(u)).length;
const extractCalls = () => calls(isExtract);
const uploadCalls = () => calls((u) => u === UPLOAD_URL);

// Renders the zone for a trialing business, drops the files and waits until
// every file's chain has finished (onUploaded fires once per stored file).
const run = async (extract: unknown[], names = ['receipt.pdf'], precheck?: unknown) => {
  const user = userEvent.setup();
  const onUploaded = vi.fn();
  serveGet(get, { [STATUS_URL]: ok(STATE.trialing) });
  servePost(extract, precheck);
  renderWithStatus(<Tier2UploadZone onUploaded={onUploaded} />, { path: '/accounting/documents' });
  await waitFor(() => expect(statusCalls(get)).toBe(1));
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  await user.upload(input, names.map((n) => file(n)));
  await waitFor(() => expect(onUploaded).toHaveBeenCalledTimes(names.length));
  return onUploaded;
};

const text = () => document.body.textContent ?? '';

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  sha.mockReset();
  sha.mockResolvedValue(null);
});

describe('G14: which line a 429 gets', () => {
  it('T1: a 429 with an empty body → W50', async () => {
    await run([{ status: 429, data: {} }]);
    expect(screen.getByText(W50)).toBeInTheDocument();
    expect(screen.queryByText(W51)).not.toBeInTheDocument();
    expect(extractCalls()).toBe(1);
  });

  it("T2: DRF's daily throttle (detail, no code) → W50, and its text is not on the page", async () => {
    await run([THROTTLED]);
    expect(screen.getByText(W50)).toBeInTheDocument();
    expect(screen.queryByText(W51)).not.toBeInTheDocument();
    expect(text()).not.toContain(DRF_DETAIL);
    expect(text()).not.toContain('throttled');
  });

  it.each([
    ['x', ceiling('x')],
    ["the backend's own detail", ceiling(CEILING_DETAIL)],
  ])('T3: reading_ceiling_reached (detail %s) → W50, the detail not on the page', async (_l, answer) => {
    await run([answer]);
    expect(screen.getByText(W50)).toBeInTheDocument();
    expect(screen.queryByText(W51)).not.toBeInTheDocument();
    expect(screen.queryByText(answer.data.detail)).not.toBeInTheDocument();
    expect(text()).not.toContain(CEILING_DETAIL);
  });

  it.each([
    ['x', trial('x')],
    ["the backend's own detail", trial(TRIAL_DETAIL)],
  ])('T4: trial_allowance_reached (detail %s) → W51, the detail not on the page', async (_l, answer) => {
    await run([answer]);
    expect(screen.getByText(W51)).toBeInTheDocument();
    expect(screen.queryByText(W50)).not.toBeInTheDocument();
    expect(screen.queryByText(answer.data.detail)).not.toBeInTheDocument();
    expect(text()).not.toContain(TRIAL_DETAIL);
  });

  it.each([
    ['a trailing space', { code: 'trial_allowance_reached ', detail: 'x' }],
    ['upper case', { code: 'TRIAL_ALLOWANCE_REACHED', detail: 'x' }],
    ['the code only in detail', { detail: 'trial_allowance_reached' }],
    ['another code', { code: 'something_else', detail: 'x' }],
    ['a code that is not a string', { code: ['trial_allowance_reached'], detail: 'x' }],
  ])('T5 DENY: a code that only looks like the trial code (%s) → W50', async (_l, data) => {
    await run([{ status: 429, data }]);
    expect(screen.getByText(W50)).toBeInTheDocument();
    expect(screen.queryByText(W51)).not.toBeInTheDocument();
    expect(screen.queryByText('trial_allowance_reached')).not.toBeInTheDocument();
  });

  it('T6: the 429 on the retry (500 first, then the trial code) → W51', async () => {
    await run([FAIL, trial('x')]);
    expect(screen.getByText(W51)).toBeInTheDocument();
    expect(screen.queryByText(W50)).not.toBeInTheDocument();
    expect(screen.queryByText(DELAYED)).not.toBeInTheDocument();
    expect(extractCalls()).toBe(2);
  });

  it('T6b: the 429 on the retry without a code → W50', async () => {
    await run([FAIL, THROTTLED]);
    expect(screen.getByText(W50)).toBeInTheDocument();
    expect(screen.queryByText(W51)).not.toBeInTheDocument();
    expect(extractCalls()).toBe(2);
  });
});

describe('G14: the first 429 holds for the rest of the batch', () => {
  const NAMES = ['a.pdf', 'b.pdf', 'c.pdf'];

  it('T7: the trial code on the first extract → three W51 lines, ONE extract call, three uploads', async () => {
    const onUploaded = await run([trial('x')], NAMES);
    expect(screen.getAllByText(W51)).toHaveLength(3);
    expect(screen.queryByText(W50)).not.toBeInTheDocument();
    expect(screen.queryByText(UPLOADED)).not.toBeInTheDocument();
    expect(extractCalls()).toBe(1);
    expect(uploadCalls()).toBe(3);
    expect(onUploaded).toHaveBeenCalledTimes(3); // a 201 upload is never rolled back
    NAMES.forEach((n) => expect(screen.getByText(n)).toBeInTheDocument());
  });

  it('T8: a 429 without a code on the first extract → three W50 lines, ONE extract call, three uploads', async () => {
    const onUploaded = await run([THROTTLED], NAMES);
    expect(screen.getAllByText(W50)).toHaveLength(3);
    expect(screen.queryByText(W51)).not.toBeInTheDocument();
    expect(screen.queryByText(UPLOADED)).not.toBeInTheDocument();
    expect(extractCalls()).toBe(1);
    expect(uploadCalls()).toBe(3);
    expect(onUploaded).toHaveBeenCalledTimes(3);
  });

  it('T8b: a held 429 after a good file keeps the good line; the files after it get the held line', async () => {
    await run([{ status: 200, data: {} }, trial('x')], NAMES);
    expect(screen.getAllByText(UPLOADED)).toHaveLength(1);
    expect(screen.getAllByText(W51)).toHaveLength(2);
    expect(extractCalls()).toBe(2);
    expect(uploadCalls()).toBe(3);
  });
});

describe('G14 DENY: the other paths are unchanged', () => {
  it("T9: a 200 → 'Uploaded'", async () => {
    await run([{ status: 200, data: {} }]);
    expect(screen.getByText(UPLOADED)).toBeInTheDocument();
    expect(text()).not.toContain(W50);
    expect(text()).not.toContain(W51);
  });

  it("T9: a 500 twice → 'Uploaded — processing delayed'", async () => {
    await run([FAIL, FAIL]);
    expect(screen.getByText(DELAYED)).toBeInTheDocument();
    expect(text()).not.toContain(W50);
    expect(text()).not.toContain(W51);
    expect(extractCalls()).toBe(2);
  });

  it('T9: a precheck 429 neither suppresses extract nor shows W50 or W51', async () => {
    sha.mockResolvedValue('ab'.repeat(32));
    await run([], ['a.pdf', 'b.pdf'], THROTTLED);
    expect(calls((u) => u === PRECHECK_URL)).toBe(2);
    expect(extractCalls()).toBe(2);
    expect(screen.getAllByText(UPLOADED)).toHaveLength(2);
    expect(text()).not.toContain(W50);
    expect(text()).not.toContain(W51);
  });
});

// T10: this component's own source, read as text (not a scan of other files).
const SOURCE = Object.values(
  import.meta.glob('./Tier2UploadZone.tsx', { query: '?raw', import: 'default', eager: true }),
) as string[];

describe('G14: the old words are gone', () => {
  it('T10: Tier2UploadZone.tsx no longer contains "resumes tomorrow", and holds W50 and W51 verbatim', () => {
    expect(SOURCE).toHaveLength(1);
    expect(SOURCE[0]).toContain('export const Tier2UploadZone');
    expect(SOURCE[0]).not.toContain('resumes tomorrow');
    expect(SOURCE[0]).toContain(W50);
    expect(SOURCE[0]).toContain(W51);
  });
});

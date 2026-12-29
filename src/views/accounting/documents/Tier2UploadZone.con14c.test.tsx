// CON-14c (AM-500 D): extract/ answers 409 duplicate_document for a file whose
// bytes are already in the books. The file's line says "Already uploaded as
// <name>." with the server's name when its answer gives one ("Already
// uploaded." when not), never "Uploaded — processing delayed", never the
// server's own sentence, and the reading is not asked again. Every other
// answer is as before. DENY first.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { fileSha256 } from '@/utils/fileSha256';
import { ProjectSettingsContext, type ProjectSettings, type ProjectSettingsValue } from '@/hooks/useProjectSettings';
import { alreadyUploaded, Tier2UploadZone } from './Tier2UploadZone';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/utils/fileSha256', () => ({ fileSha256: vi.fn() }));

const org = vi.hoisted(() => ({ activeOrgId: 'org-1', activeRole: 'owner' as string | null }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => org, useOptionalOrgContext: () => org }));

const get = api.get as unknown as Mock<(url: string, config?: unknown) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;
const sha = fileSha256 as unknown as Mock<(file: Blob) => Promise<string | null>>;

const PROJECTS_URL = '/api/accounting/projects/';
const UPLOAD_URL = '/api/documents/upload';
const PRECHECK_URL = '/api/accounting/documents/precheck/';
const DELAYED = 'Uploaded — processing delayed';
// The server's own sentence (accounting/extraction_service.py DUPLICATE_DETAIL): never shown.
const SERVER_DETAIL = 'This file is already in your books.';
const duplicate = (extra: Record<string, unknown> = {}) => ({
  status: 409,
  data: { code: 'duplicate_document', detail: SERVER_DETAIL, ...extra },
});

const ON: ProjectSettings = { projects_enabled: true, projects_tracking_from: '2026-01-01', projects_on: true };
const OFF: ProjectSettings = { projects_enabled: false, projects_tracking_from: null, projects_on: false };
const KITCHEN = {
  id: '5a1d2f1c-0000-4000-8000-000000000001', number: 1, reference: '', name: 'Kitchen',
  customer_id: null, customer_name: null, project_type_id: null, project_type_name: null,
  status: 'active', start_date: null, end_date: null,
  created_at: '2026-11-01T10:00:00Z', updated_at: '2026-11-01T10:00:00Z',
};

const file = (name: string) => new File([new TextEncoder().encode(`%PDF-1.4 ${name}`)], name, { type: 'application/pdf' });

let extractAnswers: unknown[] = [];
const onUploaded = vi.fn();

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  sha.mockReset();
  onUploaded.mockReset();
  sha.mockResolvedValue(null);
  extractAnswers = [];
  let nextId = 41;
  get.mockImplementation(async (url) =>
    url === PROJECTS_URL ? { status: 200, data: { count: 1, next: null, previous: null, results: [KITCHEN] } } : { status: 404, data: {} },
  );
  post.mockImplementation(async (url) => {
    if (url === PRECHECK_URL) return { status: 200, data: { exists: false } };
    if (url === UPLOAD_URL) return { status: 201, data: { document_id: nextId++ } };
    if (String(url).endsWith('/extract/')) return extractAnswers.length ? extractAnswers.shift() : { status: 200, data: {} };
    return { status: 404, data: {} };
  });
});

const ui = (settings: ProjectSettings) => (
  <MemoryRouter>
    <ProjectSettingsContext.Provider
      value={{ settings, projectsOn: settings.projects_on, isLoading: false, error: null, refetch: vi.fn(), save: vi.fn() } as ProjectSettingsValue}
    >
      <Tier2UploadZone onUploaded={onUploaded} />
    </ProjectSettingsContext.Provider>
  </MemoryRouter>
);
const extractCalls = () => post.mock.calls.filter(([u]) => String(u).endsWith('/extract/'));
const text = () => document.body.textContent ?? '';
const drop = async (names: string[], settings = OFF, pick?: string) => {
  const user = userEvent.setup();
  render(ui(settings));
  if (pick) {
    await screen.findByRole('option', { name: pick });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Project for the next files' }), pick);
  }
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  await user.upload(input, names.map(file));
  await waitFor(() => expect(onUploaded).toHaveBeenCalledTimes(names.length));
};

describe('DENY: a file already in the books is never "processing delayed"', () => {
  it('409 duplicate_document with the server\'s name: "Already uploaded as <name>.", one extract call, not the server\'s sentence', async () => {
    extractAnswers = [duplicate({ name: 'Costco Wholesale' })];
    await drop(['receipt.pdf']);
    expect(await screen.findByText('Already uploaded as Costco Wholesale.')).toBeInTheDocument();
    expect(text()).not.toContain(DELAYED);
    expect(text()).not.toContain(SERVER_DETAIL);
    expect(extractCalls()).toHaveLength(1);
  });

  it('409 duplicate_document without a name (as the server answers today): "Already uploaded."', async () => {
    extractAnswers = [duplicate()];
    await drop(['receipt.pdf']);
    expect(await screen.findByText('Already uploaded.')).toBeInTheDocument();
    expect(text()).not.toContain(DELAYED);
    expect(text()).not.toContain(SERVER_DETAIL);
    expect(extractCalls()).toHaveLength(1);
  });

  it.each([
    ['an empty name', ''],
    ['a name of spaces', '   '],
    ['a number for a name', 42],
  ])('%s counts as no name: "Already uploaded."', async (_l, name) => {
    extractAnswers = [duplicate({ name })];
    await drop(['receipt.pdf']);
    expect(await screen.findByText('Already uploaded.')).toBeInTheDocument();
  });

  it('the name is trimmed', async () => {
    extractAnswers = [duplicate({ name: '  Costco Wholesale  ' })];
    await drop(['receipt.pdf']);
    expect(await screen.findByText('Already uploaded as Costco Wholesale.')).toBeInTheDocument();
  });

  it('a 409 duplicate on the automatic retry (after a 502) is said too', async () => {
    extractAnswers = [{ status: 502, data: {} }, duplicate({ name: 'Costco Wholesale' })];
    await drop(['receipt.pdf']);
    expect(await screen.findByText('Already uploaded as Costco Wholesale.')).toBeInTheDocument();
    expect(extractCalls()).toHaveLength(2);
  });

  it('the line is drawn as a duplicate (amber), as the precheck\'s copy line', async () => {
    extractAnswers = [duplicate({ name: 'Costco Wholesale' })];
    await drop(['receipt.pdf']);
    expect(await screen.findByText('Already uploaded as Costco Wholesale.')).toHaveClass('text-amber-700');
  });
});

describe('DENY: every other answer is as before', () => {
  it.each([
    ['a 409 with another code', { status: 409, data: { code: 'already_rejected', detail: 'Document is already rejected.' } }],
    ['a 409 with no body', { status: 409, data: {} }],
    ['a 409 whose code is only in error_code', { status: 409, data: { error_code: 'duplicate_document' } }],
  ])('%s, twice: "processing delayed"', async (_l, answer) => {
    extractAnswers = [answer, answer];
    await drop(['receipt.pdf']);
    expect(await screen.findByText(DELAYED)).toBeInTheDocument();
    expect(text()).not.toContain('Already uploaded');
    expect(extractCalls()).toHaveLength(2);
  });

  it('a 200: "Uploaded"', async () => {
    await drop(['receipt.pdf']);
    expect(await screen.findByText('Uploaded')).toBeInTheDocument();
  });
});

describe('With a project chosen', () => {
  it('"Already uploaded as <name>. No project was set." and no second call', async () => {
    extractAnswers = [duplicate({ name: 'Costco Wholesale' })];
    await drop(['receipt.pdf'], ON, '1 · Kitchen');
    expect(await screen.findByText('Already uploaded as Costco Wholesale. No project was set.')).toBeInTheDocument();
    expect(extractCalls()).toHaveLength(1);
  });

  it('two files, the first already in the books: each line its own', async () => {
    extractAnswers = [duplicate({ name: 'Costco Wholesale' })];
    await drop(['a.pdf', 'b.pdf']);
    expect(await screen.findByText('Already uploaded as Costco Wholesale.')).toBeInTheDocument();
    expect(screen.getByText('Uploaded')).toBeInTheDocument();
  });
});

it('the words', () => {
  expect(alreadyUploaded('Costco Wholesale')).toBe('Already uploaded as Costco Wholesale.');
  expect(alreadyUploaded(null)).toBe('Already uploaded.');
});

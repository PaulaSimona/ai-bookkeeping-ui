// J1c-3a review follow-ups on the upload area (AM-446 ruling 3):
//   F-R2  after a switch of business during a reading that answers 502 or a
//         project refusal, the one retry does NOT go out under the new business
//   F-R3  a drop stopped by a switch leaves one line under the new business:
//         how many files were not sent, and an uploaded file that was not read.
//         Counts only, never a file name; gone when the first business is back.
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { fileSha256 } from '@/utils/fileSha256';
import {
  ProjectSettingsContext,
  type ProjectSettings,
  type ProjectSettingsValue,
} from '@/hooks/useProjectSettings';
import { notSentText, Tier2UploadZone } from './Tier2UploadZone';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/utils/fileSha256', () => ({ fileSha256: vi.fn() }));

const org = vi.hoisted(() => ({ activeOrgId: 'org-1', activeRole: 'owner' as string | null }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => org,
  useOptionalOrgContext: () => org,
}));

const get = api.get as unknown as Mock<(url: string) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;
const sha = fileSha256 as unknown as Mock<(file: Blob) => Promise<string | null>>;

const PROJECTS_URL = '/api/accounting/projects/';
const UPLOAD_URL = '/api/documents/upload';
const PRECHECK_URL = '/api/accounting/documents/precheck/';
const ON: ProjectSettings = { projects_enabled: true, projects_tracking_from: '2026-01-01', projects_on: true };
const KITCHEN = {
  id: '5a1d2f1c-0000-4000-8000-000000000001', number: 1, reference: '', name: 'Kitchen',
  customer_id: null, customer_name: null, project_type_id: null, project_type_name: null,
  status: 'active', start_date: null, end_date: null,
  created_at: '2026-11-01T10:00:00Z', updated_at: '2026-11-01T10:00:00Z',
};

const file = (name: string) =>
  new File([new TextEncoder().encode(`%PDF-1.4 ${name}`)], name, { type: 'application/pdf' });

let nextId = 41;
let upload: () => unknown;
let extract: (body: unknown) => unknown;

beforeEach(() => {
  org.activeOrgId = 'org-1';
  nextId = 41;
  get.mockReset();
  post.mockReset();
  sha.mockReset();
  sha.mockResolvedValue(null);
  upload = () => ({ status: 201, data: { document_id: nextId++ } });
  extract = () => ({ status: 200, data: {} });
  get.mockImplementation(async (url) =>
    url === PROJECTS_URL
      ? { status: 200, data: { count: 1, next: null, previous: null, results: [KITCHEN] } }
      : { status: 404, data: {} },
  );
  post.mockImplementation(async (url, body) => {
    if (url === PRECHECK_URL) return { status: 200, data: { exists: false } };
    if (url === UPLOAD_URL) return upload();
    if (String(url).endsWith('/extract/')) return extract(body);
    return { status: 404, data: {} };
  });
});

const ui = () => (
  <MemoryRouter>
    <ProjectSettingsContext.Provider
      value={{
        settings: ON, projectsOn: true, isLoading: false, error: null, refetch: vi.fn(), save: vi.fn(),
      } as ProjectSettingsValue}
    >
      <Tier2UploadZone onUploaded={vi.fn()} />
    </ProjectSettingsContext.Provider>
  </MemoryRouter>
);
const extractCalls = () => post.mock.calls.filter(([u]) => String(u).endsWith('/extract/'));
const uploadCalls = () => post.mock.calls.filter(([u]) => u === UPLOAD_URL);
const drop = async (user: ReturnType<typeof userEvent.setup>, files: File[]) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  await user.upload(input, files);
};
const idle = async () => {
  await waitFor(() => expect(screen.queryByText('Uploading and processing…')).not.toBeInTheDocument());
  await new Promise((r) => setTimeout(r, 0));
};
// A reading that answers only when the test says so.
const heldReading = () => {
  let answer: (value: unknown) => void = () => {};
  extract = () => new Promise((resolve) => { answer = resolve; });
  return (value: unknown) => answer(value);
};

describe('F-R3: the words', () => {
  it('counts files, never names them', () => {
    expect(notSentText(0, 1)).toBe('1 file was not sent because you switched business.');
    expect(notSentText(0, 3)).toBe('3 files were not sent because you switched business.');
    expect(notSentText(1, 0)).toBe('1 uploaded file was not read because you switched business.');
    expect(notSentText(1, 2)).toBe(
      '1 uploaded file was not read and 2 files were not sent because you switched business.',
    );
  });
});

describe('F-R2: no retry after a switch', () => {
  it('a reading that answers 502 after the switch is not asked again', async () => {
    const user = userEvent.setup();
    const view = render(ui());
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Project for the next files' }), '1 · Kitchen');
    const answer = heldReading();
    await drop(user, [file('a.pdf'), file('b.pdf')]);
    await waitFor(() => expect(extractCalls()).toHaveLength(1));

    org.activeOrgId = 'org-2';
    view.rerender(ui());
    answer({ status: 502, data: {} });
    await idle();
    expect(extractCalls()).toHaveLength(1);
    expect(uploadCalls()).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent(
      '1 uploaded file was not read and 1 file was not sent because you switched business.',
    );
    expect(screen.queryByText('a.pdf')).not.toBeInTheDocument();
    expect(screen.queryByText('b.pdf')).not.toBeInTheDocument();
  });

  it('a project refusal (409 projects_off) after the switch: no retry without the project either', async () => {
    const user = userEvent.setup();
    const view = render(ui());
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await user.selectOptions(screen.getByRole('combobox', { name: 'Project for the next files' }), '1 · Kitchen');
    const answer = heldReading();
    await drop(user, [file('a.pdf')]);
    await waitFor(() => expect(extractCalls()).toHaveLength(1));

    org.activeOrgId = 'org-2';
    view.rerender(ui());
    answer({ status: 409, data: { error_code: 'projects_off', detail: 'Projects is turned off.' } });
    await idle();
    expect(extractCalls()).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent(
      '1 uploaded file was not read because you switched business.',
    );
  });

  it('with no switch the one retry still goes out (unchanged)', async () => {
    const user = userEvent.setup();
    render(ui());
    await screen.findByRole('option', { name: '1 · Kitchen' });
    let n = 0;
    extract = () => (n++ === 0 ? { status: 502, data: {} } : { status: 200, data: {} });
    await drop(user, [file('a.pdf')]);
    await idle();
    expect(extractCalls()).toHaveLength(2);
    expect(screen.queryByText(/because you switched business/)).not.toBeInTheDocument();
  });
});

describe('F-R3: one line for what a switch left behind', () => {
  it('a switch during an upload: that file is not read, the rest is not sent, and the line says so', async () => {
    const user = userEvent.setup();
    let finish: (value: unknown) => void = () => {};
    upload = () => new Promise((resolve) => { finish = resolve; });
    const view = render(ui());
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await drop(user, [file('a.pdf'), file('b.pdf'), file('c.pdf')]);
    await waitFor(() => expect(uploadCalls()).toHaveLength(1));

    org.activeOrgId = 'org-2';
    view.rerender(ui());
    finish({ status: 201, data: { document_id: 41 } });
    await idle();
    expect(extractCalls()).toEqual([]);
    expect(screen.getByRole('status')).toHaveTextContent(
      '1 uploaded file was not read and 2 files were not sent because you switched business.',
    );
    // Never a name of the first business's files.
    for (const name of ['a.pdf', 'b.pdf', 'c.pdf']) expect(screen.queryByText(name)).not.toBeInTheDocument();
  });

  it('a switch while file 1 is read (and read fine): the two others were not sent', async () => {
    const user = userEvent.setup();
    const view = render(ui());
    await screen.findByRole('option', { name: '1 · Kitchen' });
    const answer = heldReading();
    await drop(user, [file('a.pdf'), file('b.pdf'), file('c.pdf')]);
    await waitFor(() => expect(extractCalls()).toHaveLength(1));

    org.activeOrgId = 'org-2';
    view.rerender(ui());
    answer({ status: 200, data: {} });
    await idle();
    expect(uploadCalls()).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent('2 files were not sent because you switched business.');
  });

  it('the line belongs to the business that was active when the drop stopped: gone on return to the first', async () => {
    const user = userEvent.setup();
    const view = render(ui());
    await screen.findByRole('option', { name: '1 · Kitchen' });
    const answer = heldReading();
    await drop(user, [file('a.pdf'), file('b.pdf')]);
    await waitFor(() => expect(extractCalls()).toHaveLength(1));
    org.activeOrgId = 'org-2';
    view.rerender(ui());
    answer({ status: 200, data: {} });
    await idle();
    expect(screen.getByText('1 file was not sent because you switched business.')).toBeInTheDocument();

    org.activeOrgId = 'org-1';
    view.rerender(ui());
    await waitFor(() =>
      expect(screen.queryByText(/because you switched business/)).not.toBeInTheDocument(),
    );
  });

  it('a drop that ends with no switch leaves no such line', async () => {
    const user = userEvent.setup();
    render(ui());
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await drop(user, [file('a.pdf'), file('b.pdf')]);
    await idle();
    expect(uploadCalls()).toHaveLength(2);
    expect(screen.queryByText(/because you switched business/)).not.toBeInTheDocument();
  });
});

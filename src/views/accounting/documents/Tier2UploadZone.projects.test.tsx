// The upload area's project picker (J1c-2, D-J1C-4, R-J1C-4): owner only and
// only while Projects is on; default "No project"; it always says in words
// which project the next files go to; it applies to every file of that drop
// (the extract trigger's optional project_id, extraction_views.py:175-189);
// it is forgotten when the business changes and never sent for another one.
// With no project the extract body stays {} exactly as before.
import { render, screen, waitFor, within } from '@testing-library/react';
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
import { Tier2UploadZone } from './Tier2UploadZone';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));
vi.mock('@/utils/fileSha256', () => ({ fileSha256: vi.fn() }));

const org = vi.hoisted(() => ({ activeOrgId: 'org-1', activeRole: 'owner' as string | null }));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => org,
  useOptionalOrgContext: () => org,
}));

type Config = { params?: Record<string, unknown> };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;
const post = api.post as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;
const sha = fileSha256 as unknown as Mock<(file: Blob) => Promise<string | null>>;

const PROJECTS_URL = '/api/accounting/projects/';
const UPLOAD_URL = '/api/documents/upload';
const PRECHECK_URL = '/api/accounting/documents/precheck/';
const extractUrl = (id: number) => `/api/accounting/documents/${id}/extract/`;

const ON: ProjectSettings = { projects_enabled: true, projects_tracking_from: '2026-01-01', projects_on: true };
const OFF: ProjectSettings = { projects_enabled: false, projects_tracking_from: null, projects_on: false };

const project = (n: number, status: string, name: string) => ({
  id: `5a1d2f1c-0000-4000-8000-00000000000${n}`, number: n, reference: '', name,
  customer_id: null, customer_name: null, project_type_id: null, project_type_name: null,
  status, start_date: null, end_date: null,
  created_at: '2026-11-01T10:00:00Z', updated_at: '2026-11-01T10:00:00Z',
});
const KITCHEN = project(1, 'active', 'Kitchen');
const SHED = project(3, 'archived', 'Shed');

const file = (name: string) =>
  new File([new TextEncoder().encode(`%PDF-1.4 ${name}`)], name, { type: 'application/pdf' });

// Each upload gets the next document id; extract answers come from `extract`.
let nextId = 41;
let extract: (body: unknown) => unknown = () => ({ status: 200, data: {} });
const refetchSettings = vi.fn();

beforeEach(() => {
  org.activeOrgId = 'org-1';
  org.activeRole = 'owner';
  nextId = 41;
  extract = () => ({ status: 200, data: {} });
  get.mockReset();
  post.mockReset();
  sha.mockReset();
  refetchSettings.mockReset();
  sha.mockResolvedValue(null);
  get.mockImplementation(async (url) =>
    url === PROJECTS_URL
      ? { status: 200, data: { count: 2, next: null, previous: null, results: [KITCHEN, SHED] } }
      : { status: 404, data: {} },
  );
  post.mockImplementation(async (url, body) => {
    if (url === PRECHECK_URL) return { status: 200, data: { exists: false } };
    if (url === UPLOAD_URL) return { status: 201, data: { document_id: nextId++ } };
    if (String(url).endsWith('/extract/')) return extract(body);
    return { status: 404, data: {} };
  });
});

const ui = (settings: ProjectSettings) => (
  <MemoryRouter>
    <ProjectSettingsContext.Provider
      value={{
        settings,
        projectsOn: settings.projects_on,
        isLoading: false,
        error: null,
        refetch: refetchSettings,
        save: vi.fn(),
      } as ProjectSettingsValue}
    >
      <Tier2UploadZone onUploaded={vi.fn()} />
    </ProjectSettingsContext.Provider>
  </MemoryRouter>
);

const picker = () => screen.getByRole('combobox', { name: 'Project for the next files' });
const nextFiles = () => screen.getByText(/Next files go to:/);
const extractBodies = () => post.mock.calls.filter(([u]) => String(u).endsWith('/extract/'));
const drop = async (user: ReturnType<typeof userEvent.setup>, files: File[]) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  await user.upload(input, files);
};

describe('the upload picker: who sees it', () => {
  it('shows the owner "No project" by default, says so in words, and never offers an archived project', async () => {
    render(ui(ON));
    await screen.findByRole('option', { name: '1 · Kitchen' });

    expect(picker()).toHaveValue('');
    expect(within(picker()).getAllByRole('option').map((o) => o.textContent)).toEqual(['No project', '1 · Kitchen']);
    expect(nextFiles()).toHaveTextContent('Next files go to: No project');
  });

  it('is not shown to the accountant or a reviewer, nor while Projects is off', async () => {
    for (const role of ['accountant', 'reviewer']) {
      org.activeRole = role;
      const view = render(ui(ON));
      expect(screen.queryByRole('combobox', { name: 'Project for the next files' })).not.toBeInTheDocument();
      expect(screen.queryByText(/Next files go to:/)).not.toBeInTheDocument();
      view.unmount();
    }
    org.activeRole = 'owner';
    render(ui(OFF));
    expect(screen.queryByRole('combobox', { name: 'Project for the next files' })).not.toBeInTheDocument();
    await waitFor(() => expect(get).not.toHaveBeenCalled());
  });
});

describe('the upload picker: what each file is sent with', () => {
  it('sends the chosen project with every file of the drop, and says which project each went to', async () => {
    const user = userEvent.setup();
    render(ui(ON));
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await user.selectOptions(picker(), '1 · Kitchen');
    expect(nextFiles()).toHaveTextContent('Next files go to: 1 · Kitchen');

    await drop(user, [file('a.pdf'), file('b.pdf')]);

    await waitFor(() => expect(extractBodies()).toHaveLength(2));
    expect(extractBodies()).toEqual([
      [extractUrl(41), { project_id: KITCHEN.id }],
      [extractUrl(42), { project_id: KITCHEN.id }],
    ]);
    await waitFor(() => expect(screen.getAllByText('Uploaded — project 1 · Kitchen')).toHaveLength(2));
  });

  it('sends {} with "No project", exactly as before', async () => {
    const user = userEvent.setup();
    render(ui(ON));
    await screen.findByRole('option', { name: '1 · Kitchen' });

    await drop(user, [file('a.pdf')]);

    await waitFor(() => expect(extractBodies()).toEqual([[extractUrl(41), {}]]));
    expect(await screen.findByText('Uploaded')).toBeInTheDocument();
  });

  it('reads the file with no project when the server refuses the project, and says why', async () => {
    const user = userEvent.setup();
    extract = (body) =>
      (body as { project_id?: string }).project_id
        ? { status: 400, data: { detail: 'This project is archived and cannot be used.', error_code: 'project_archived' } }
        : { status: 200, data: {} };
    render(ui(ON));
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await user.selectOptions(picker(), '1 · Kitchen');

    await drop(user, [file('a.pdf')]);

    expect(await screen.findByText('Uploaded with no project — This project is archived and cannot be used.')).toBeInTheDocument();
    expect(extractBodies()).toEqual([
      [extractUrl(41), { project_id: KITCHEN.id }],
      [extractUrl(41), {}],
    ]);
  });

  it('on 409 projects_off, says Projects is turned off with the link, reads the switch again, and reads the file anyway', async () => {
    const user = userEvent.setup();
    extract = (body) =>
      (body as { project_id?: string }).project_id
        ? { status: 409, data: { detail: 'Projects is turned off for this organization.', error_code: 'projects_off' } }
        : { status: 200, data: {} };
    render(ui(ON));
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await user.selectOptions(picker(), '1 · Kitchen');

    await drop(user, [file('a.pdf')]);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Projects is turned off. Turn it on in Settings → Projects.');
    expect(refetchSettings).toHaveBeenCalledTimes(1);
    expect(await screen.findByText('Uploaded with no project — Projects is turned off for this organization.')).toBeInTheDocument();
  });

  it('says so when a chosen project could not be set because the reading is held', async () => {
    const user = userEvent.setup();
    extract = () => ({ status: 429, data: {} });
    render(ui(ON));
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await user.selectOptions(picker(), '1 · Kitchen');

    await drop(user, [file('a.pdf')]);

    expect(
      await screen.findByText('Uploaded — waiting to be processed. No action needed. No project was set.'),
    ).toBeInTheDocument();
  });
});

describe('the upload picker: switching business', () => {
  it('forgets the choice when the business changes, and does not bring it back on return', async () => {
    const user = userEvent.setup();
    const view = render(ui(ON));
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await user.selectOptions(picker(), '1 · Kitchen');
    expect(nextFiles()).toHaveTextContent('1 · Kitchen');

    org.activeOrgId = 'org-2';
    view.rerender(ui(ON));
    expect(picker()).toHaveValue('');
    expect(nextFiles()).toHaveTextContent('Next files go to: No project');

    org.activeOrgId = 'org-1';
    view.rerender(ui(ON));
    expect(picker()).toHaveValue('');
    expect(nextFiles()).toHaveTextContent('Next files go to: No project');

    await drop(user, [file('a.pdf')]);
    await waitFor(() => expect(extractBodies()).toEqual([[extractUrl(41), {}]]));
  });
});

// ── J1c-3a commit 1 (AM-431 ruling 2): F4, F10, F12 ──────────────────────────
const BARN = { ...project(7, 'active', 'Barn'), id: '5a1d2f1c-0000-4000-8000-000000000007' };
const serveProjectsByBusiness = () => {
  get.mockImplementation(async (url) => {
    if (url !== PROJECTS_URL) return { status: 404, data: {} };
    const rows = org.activeOrgId === 'org-2' ? [BARN] : [KITCHEN, SHED];
    return { status: 200, data: { count: rows.length, next: null, previous: null, results: rows } };
  });
};
const uploadCalls = () => post.mock.calls.filter(([u]) => u === UPLOAD_URL);

describe('the upload picker: J1c-3a F4, the business of a drop', () => {
  it('offers only the projects of the business that is active now', async () => {
    serveProjectsByBusiness();
    const view = render(ui(ON));
    await screen.findByRole('option', { name: '1 · Kitchen' });

    org.activeOrgId = 'org-2';
    view.rerender(ui(ON));
    // Never the first business's list, not even before the new one arrives.
    expect(screen.queryByRole('option', { name: '1 · Kitchen' })).not.toBeInTheDocument();
    expect(await screen.findByRole('option', { name: '7 · Barn' })).toBeInTheDocument();
    expect(get.mock.calls.filter(([u]) => u === PROJECTS_URL)).toHaveLength(2);
  });

  it('a switch while a file is uploading: no reading is asked for it, the rest of the drop is not sent, and nothing of it stays shown', async () => {
    const user = userEvent.setup();
    let finishUpload: (value: unknown) => void = () => {};
    post.mockImplementation(async (url, body) => {
      if (url === PRECHECK_URL) return { status: 200, data: { exists: false } };
      if (url === UPLOAD_URL) return new Promise((resolve) => { finishUpload = resolve; });
      if (String(url).endsWith('/extract/')) return extract(body);
      return { status: 404, data: {} };
    });
    const view = render(ui(ON));
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await user.selectOptions(picker(), '1 · Kitchen');

    await drop(user, [file('a.pdf'), file('b.pdf')]);
    await waitFor(() => expect(uploadCalls()).toHaveLength(1));
    expect(screen.getByText('a.pdf')).toBeInTheDocument();

    org.activeOrgId = 'org-2';
    view.rerender(ui(ON));
    finishUpload({ status: 201, data: { document_id: 41 } });

    // The zone is free again once the drop has stopped.
    await waitFor(() => expect(screen.queryByText('Uploading and processing…')).not.toBeInTheDocument());
    await new Promise((r) => setTimeout(r, 0));
    expect(extractBodies()).toEqual([]);
    expect(uploadCalls()).toHaveLength(1);
    expect(screen.queryByText('a.pdf')).not.toBeInTheDocument();
    expect(screen.queryByText('b.pdf')).not.toBeInTheDocument();
  });
});

describe('the upload picker: J1c-3a F12 and F10, a passing failure', () => {
  it('a 502 with a project chosen is not a project refusal: the one retry keeps the project', async () => {
    const user = userEvent.setup();
    let calls = 0;
    extract = () => (calls++ === 0 ? { status: 502, data: {} } : { status: 200, data: {} });
    render(ui(ON));
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await user.selectOptions(picker(), '1 · Kitchen');

    await drop(user, [file('a.pdf')]);

    await waitFor(() => expect(extractBodies()).toHaveLength(2));
    expect(extractBodies()).toEqual([
      [extractUrl(41), { project_id: KITCHEN.id }],
      [extractUrl(41), { project_id: KITCHEN.id }],
    ]);
    expect(await screen.findByText('Uploaded — project 1 · Kitchen')).toBeInTheDocument();
  });

  it('F10: puts a full stop between "processing delayed" and "No project was set."', async () => {
    const user = userEvent.setup();
    extract = () => ({ status: 502, data: {} });
    render(ui(ON));
    await screen.findByRole('option', { name: '1 · Kitchen' });
    await user.selectOptions(picker(), '1 · Kitchen');

    await drop(user, [file('a.pdf')]);

    await waitFor(() => expect(screen.queryByText('Uploaded — processing delayed. No project was set.')).toBeInTheDocument());
  });
});

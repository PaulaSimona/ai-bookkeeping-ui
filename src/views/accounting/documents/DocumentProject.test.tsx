// A document's project on the documents page (J1c-2, D-J1C-4; AM-427).
//
// Two payload shapes of the documents/status/ row:
//   - today's server (fec4af1, document_status_views.py:181-188) sends NO
//     `project` key → nothing is shown, no control, no request;
//   - the CON-1 contract (AM-427 §2) sends `project`: {id, name} or null.
// An explicit null reads "No project"; a project reads its name. The owner
// may change it (PATCH documents/<id>/project/, document_views.py:188-242);
// the accountant and a reviewer read. After an accepted change the answer's
// project_id and project_name are shown. Projects off → nothing.
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { type DocumentRow } from '@/hooks/useDocumentList';
import {
  ProjectSettingsContext,
  type ProjectSettings,
  type ProjectSettingsValue,
} from '@/hooks/useProjectSettings';
import { DocumentProject } from './DocumentProject';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), patch: vi.fn() } }));

type Config = { params?: Record<string, unknown> };
const get = api.get as unknown as Mock<(url: string, config?: Config) => Promise<unknown>>;
const patch = api.patch as unknown as Mock<(url: string, body?: unknown) => Promise<unknown>>;

const PROJECTS_URL = '/api/accounting/projects/';
const PATCH_URL = '/api/accounting/documents/41/project/';

const ON: ProjectSettings = { projects_enabled: true, projects_tracking_from: '2026-01-01', projects_on: true };
const OFF: ProjectSettings = { projects_enabled: false, projects_tracking_from: null, projects_on: false };

const KITCHEN = {
  id: '5a1d2f1c-0000-4000-8000-000000000001', number: 1, reference: '', name: 'Kitchen',
  customer_id: null, customer_name: null, project_type_id: null, project_type_name: null,
  status: 'active', start_date: null, end_date: null,
  created_at: '2026-11-01T10:00:00Z', updated_at: '2026-11-01T10:00:00Z',
};
const DECK = { ...KITCHEN, id: '5a1d2f1c-0000-4000-8000-000000000002', number: 2, name: 'Deck' };

// The documents/status/ row as today's server sends it: no `project` key.
const ROW_FROM_TODAYS_SERVER_WITHOUT_PROJECT_KEY: DocumentRow = {
  document_id: 41,
  name: 'IMG_0042.jpg',
  created_at: '2026-05-05T10:00:00Z',
  extraction_status: 'done',
  accounting_status: 'posted',
  routing_reason: null,
  display_name: 'Home Depot',
  display_name_source: 'supplier',
  document_date: '2026-05-04',
  uploaded_at: '2026-05-05T10:00:01Z',
  counterparty: null,
  read_as: null,
  total: '120.00',
  currency: 'CAD',
  document_type: 'receipt',
  duplicate_of: null,
};
// The same row under the AM-427 contract: an explicit null, or a project.
const ROW_UNDER_AM427_WITH_PROJECT_NULL: DocumentRow = { ...ROW_FROM_TODAYS_SERVER_WITHOUT_PROJECT_KEY, project: null };
const ROW_UNDER_AM427_WITH_PROJECT: DocumentRow = {
  ...ROW_FROM_TODAYS_SERVER_WITHOUT_PROJECT_KEY,
  project: { id: KITCHEN.id, name: 'Kitchen' },
};

const refetchSettings = vi.fn();

const ui = (row: DocumentRow, role: string | null = 'owner', settings: ProjectSettings = ON) => (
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
      <dl>
        <DocumentProject row={row} role={role} />
      </dl>
    </ProjectSettingsContext.Provider>
  </MemoryRouter>
);

const changeButton = () => screen.queryByRole('button', { name: 'Change project' });

beforeEach(() => {
  get.mockReset();
  patch.mockReset();
  refetchSettings.mockReset();
  get.mockImplementation(async (url) =>
    url === PROJECTS_URL
      ? { status: 200, data: { count: 2, next: null, previous: null, results: [KITCHEN, DECK] } }
      : { status: 404, data: {} },
  );
});

describe('a document\'s project: what is shown', () => {
  it('shows nothing for a row without the key — no text, no control, no request', async () => {
    const { container } = render(ui(ROW_FROM_TODAYS_SERVER_WITHOUT_PROJECT_KEY));

    expect(container.querySelector('dl')).toBeEmptyDOMElement();
    expect(screen.queryByText('No project')).not.toBeInTheDocument();
    expect(changeButton()).not.toBeInTheDocument();
    await waitFor(() => expect(get).not.toHaveBeenCalled());
    expect(patch).not.toHaveBeenCalled();
  });

  it('shows "No project" for an explicit null, and the owner the control with the words about posted lines', () => {
    render(ui(ROW_UNDER_AM427_WITH_PROJECT_NULL));

    expect(screen.getByText('Project')).toBeInTheDocument();
    expect(screen.getByText('No project')).toBeInTheDocument();
    expect(changeButton()).toBeInTheDocument();
    expect(screen.getByText('Lines already posted keep their own project.')).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
  });

  it('shows the project\'s name', () => {
    render(ui(ROW_UNDER_AM427_WITH_PROJECT));
    expect(screen.getByText('Kitchen')).toBeInTheDocument();
  });

  it('gives the accountant and a reviewer the name without the control', () => {
    for (const role of ['accountant', 'reviewer']) {
      const view = render(ui(ROW_UNDER_AM427_WITH_PROJECT, role));
      expect(screen.getByText('Kitchen')).toBeInTheDocument();
      expect(changeButton()).not.toBeInTheDocument();
      view.unmount();
    }
  });

  it('shows nothing while Projects is off', () => {
    const { container } = render(ui(ROW_UNDER_AM427_WITH_PROJECT, 'owner', OFF));
    expect(container.querySelector('dl')).toBeEmptyDOMElement();
    expect(changeButton()).not.toBeInTheDocument();
  });
});

describe('a document\'s project: the owner changes it', () => {
  it('sends the chosen project and then shows the answer\'s project', async () => {
    patch.mockResolvedValue({ status: 200, data: { document_id: 41, project_id: DECK.id, project_name: 'Deck' } });
    render(ui(ROW_UNDER_AM427_WITH_PROJECT));

    await userEvent.click(changeButton()!);
    const select = screen.getByRole('combobox', { name: 'Project of this document' });
    await within(select).findByRole('option', { name: '2 · Deck' });
    expect(select).toHaveValue(KITCHEN.id);
    await userEvent.selectOptions(select, '2 · Deck');
    await userEvent.click(screen.getByRole('button', { name: 'Save project' }));

    await waitFor(() => expect(screen.getByText('Deck')).toBeInTheDocument());
    expect(patch).toHaveBeenCalledWith(PATCH_URL, { project_id: DECK.id });
    expect(screen.queryByRole('combobox', { name: 'Project of this document' })).not.toBeInTheDocument();
  });

  it('shows what the server answered, not what was chosen', async () => {
    patch.mockResolvedValue({ status: 200, data: { document_id: 41, project_id: KITCHEN.id, project_name: 'Kitchen (server)' } });
    render(ui(ROW_UNDER_AM427_WITH_PROJECT_NULL));

    await userEvent.click(changeButton()!);
    const select = screen.getByRole('combobox', { name: 'Project of this document' });
    await within(select).findByRole('option', { name: '1 · Kitchen' });
    await userEvent.selectOptions(select, '1 · Kitchen');
    await userEvent.click(screen.getByRole('button', { name: 'Save project' }));

    expect(await screen.findByText('Kitchen (server)')).toBeInTheDocument();
  });

  it('clears the project with null', async () => {
    patch.mockResolvedValue({ status: 200, data: { document_id: 41, project_id: null, project_name: null } });
    render(ui(ROW_UNDER_AM427_WITH_PROJECT));

    await userEvent.click(changeButton()!);
    const select = screen.getByRole('combobox', { name: 'Project of this document' });
    await within(select).findByRole('option', { name: '2 · Deck' });
    await userEvent.selectOptions(select, 'No project');
    await userEvent.click(screen.getByRole('button', { name: 'Save project' }));

    expect(await screen.findByText('No project')).toBeInTheDocument();
    expect(patch).toHaveBeenCalledWith(PATCH_URL, { project_id: null });
  });

  it('shows the server detail once for a refusal, and keeps what the row had', async () => {
    patch.mockResolvedValue({
      status: 400,
      data: { detail: 'This project is archived and cannot be used.', error_code: 'project_archived' },
    });
    render(ui(ROW_UNDER_AM427_WITH_PROJECT));
    await userEvent.click(changeButton()!);
    const select = screen.getByRole('combobox', { name: 'Project of this document' });
    await within(select).findByRole('option', { name: '2 · Deck' });
    await userEvent.selectOptions(select, '2 · Deck');
    await userEvent.click(screen.getByRole('button', { name: 'Save project' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This project is archived and cannot be used.');
    expect(screen.getAllByText('This project is archived and cannot be used.')).toHaveLength(1);
    expect(screen.getByText('Kitchen')).toBeInTheDocument();
  });

  it('on the uniform 404, shows it', async () => {
    patch.mockResolvedValue({ status: 404, data: { detail: 'Not found.' } });
    render(ui(ROW_UNDER_AM427_WITH_PROJECT));
    await userEvent.click(changeButton()!);
    const select = screen.getByRole('combobox', { name: 'Project of this document' });
    await within(select).findByRole('option', { name: '2 · Deck' });
    await userEvent.selectOptions(select, '2 · Deck');
    await userEvent.click(screen.getByRole('button', { name: 'Save project' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Not found.');
  });

  it('on 409 projects_off, says Projects is turned off with the link and reads the switch again', async () => {
    patch.mockResolvedValue({
      status: 409,
      data: { detail: 'Projects is turned off for this organization.', error_code: 'projects_off' },
    });
    render(ui(ROW_UNDER_AM427_WITH_PROJECT));
    await userEvent.click(changeButton()!);
    const select = screen.getByRole('combobox', { name: 'Project of this document' });
    await within(select).findByRole('option', { name: '2 · Deck' });
    await userEvent.selectOptions(select, '2 · Deck');
    await userEvent.click(screen.getByRole('button', { name: 'Save project' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Projects is turned off. Turn it on in Settings → Projects.');
    expect(within(alert).getByRole('link', { name: 'Settings → Projects' })).toBeInTheDocument();
    expect(refetchSettings).toHaveBeenCalledTimes(1);
  });

  it('sends once on a double click', async () => {
    let answer: (value: unknown) => void = () => {};
    patch.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    render(ui(ROW_UNDER_AM427_WITH_PROJECT));
    await userEvent.click(changeButton()!);
    const select = screen.getByRole('combobox', { name: 'Project of this document' });
    await within(select).findByRole('option', { name: '2 · Deck' });
    await userEvent.selectOptions(select, '2 · Deck');
    const save = screen.getByRole('button', { name: 'Save project' });
    fireEvent.click(save);
    fireEvent.click(save);
    answer({ status: 200, data: { document_id: 41, project_id: DECK.id, project_name: 'Deck' } });

    expect(await screen.findByText('Deck')).toBeInTheDocument();
    expect(patch).toHaveBeenCalledTimes(1);
  });
});

// J1c-3a commit 1 (AM-431 ruling 2), F16: while the drawer stays open, a newer
// value from the list's refresh wins over the answer of an earlier change.
describe('a document\'s project: J1c-3a F16', () => {
  it('shows the refreshed row\'s project once it differs from what the row had when the change was saved', async () => {
    patch.mockResolvedValue({ status: 200, data: { document_id: 41, project_id: DECK.id, project_name: 'Deck' } });
    const view = render(ui(ROW_UNDER_AM427_WITH_PROJECT));

    await userEvent.click(changeButton()!);
    const select = screen.getByRole('combobox', { name: 'Project of this document' });
    await within(select).findByRole('option', { name: '2 · Deck' });
    await userEvent.selectOptions(select, '2 · Deck');
    await userEvent.click(screen.getByRole('button', { name: 'Save project' }));
    await waitFor(() => expect(screen.getByText('Deck')).toBeInTheDocument());

    // The same row read again unchanged: the answer still shows.
    view.rerender(ui({ ...ROW_UNDER_AM427_WITH_PROJECT }));
    expect(screen.getByText('Deck')).toBeInTheDocument();

    // Someone else gave the document another project since.
    view.rerender(ui({ ...ROW_UNDER_AM427_WITH_PROJECT, project: { id: 'p-9', name: 'Garage' } }));
    expect(screen.queryByText('Garage')).toBeInTheDocument();
    expect(screen.queryByText('Deck')).not.toBeInTheDocument();
  });
});

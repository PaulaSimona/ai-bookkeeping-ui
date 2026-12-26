// The documents page shows a document's project in the open row's drawer
// (J1c-2, D-J1C-4; AM-427): only while Projects is on, and only for a row the
// server sends the `project` key for. The owner may change it there.
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { type DocumentRow } from '@/hooks/useDocumentList';
import {
  ProjectSettingsContext,
  type ProjectSettings,
  type ProjectSettingsValue,
} from '@/hooks/useProjectSettings';
import { DocumentsPage } from './DocumentsPage';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
vi.mock('@/hooks/useToast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('@/hooks/useAccounts', () => ({ useOrgMe: () => ({ role: 'owner', isLoading: false }) }));
vi.mock('./documents/Tier2UploadZone', () => ({ Tier2UploadZone: () => <p>upload zone</p> }));

type Params = Record<string, string | number | boolean>;
const get = api.get as unknown as Mock<(url: string, config?: { params?: Params }) => Promise<unknown>>;

const STATUS_URL = '/api/accounting/documents/status/';
const ON: ProjectSettings = { projects_enabled: true, projects_tracking_from: '2026-01-01', projects_on: true };
const OFF: ProjectSettings = { projects_enabled: false, projects_tracking_from: null, projects_on: false };

// documents/status/ row as today's server sends it (no `project` key).
const ROW_FROM_TODAYS_SERVER_WITHOUT_PROJECT_KEY: DocumentRow = {
  document_id: 41,
  name: 'IMG_0042.jpg',
  created_at: '2026-05-05T10:00:00Z',
  extraction_status: 'done',
  accounting_status: 'posted',
  routing_reason: null,
  display_name: 'Home Depot',
  display_name_source: 'filename',
  document_date: '2026-05-04',
  uploaded_at: '2026-05-05T10:00:01Z',
  counterparty: null,
  read_as: null,
  total: '120.00',
  currency: 'CAD',
  document_type: 'receipt',
  duplicate_of: null,
};
// The AM-427 contract: the same row with its project.
const ROW_UNDER_AM427_WITH_PROJECT: DocumentRow = {
  ...ROW_FROM_TODAYS_SERVER_WITHOUT_PROJECT_KEY,
  project: { id: '5a1d2f1c-0000-4000-8000-000000000001', name: 'Kitchen' },
};

const COUNTS = { pending: 0, processing: 0, posted: 1, needs_review: 0, failed: 0, rejected: 0, not_source_document: 0, total: 1 };

const serve = (row: DocumentRow) => {
  get.mockImplementation((url) =>
    Promise.resolve(
      url === STATUS_URL
        ? { status: 200, data: { count: 1, next: null, previous: null, results: [row], counts: COUNTS } }
        : { status: 200, data: { count: 0, next: null, previous: null, results: [] } },
    ),
  );
};

const renderOpen = (settings: ProjectSettings) =>
  render(
    <MemoryRouter initialEntries={['/accounting/documents?open=41']}>
      <ProjectSettingsContext.Provider
        value={{ settings, projectsOn: settings.projects_on, isLoading: false, error: null, refetch: vi.fn(), save: vi.fn() } as ProjectSettingsValue}
      >
        <Routes>
          <Route path="/accounting/documents" element={<DocumentsPage />} />
        </Routes>
      </ProjectSettingsContext.Provider>
    </MemoryRouter>,
  );

beforeEach(() => {
  get.mockReset();
});

describe('the documents page: a document\'s project in the drawer', () => {
  it('shows the project and, for the owner, the control', async () => {
    serve(ROW_UNDER_AM427_WITH_PROJECT);
    renderOpen(ON);
    const drawer = await screen.findByRole('region', { name: 'Document detail' });

    expect(within(drawer).getByText('Project').parentElement).toHaveTextContent('Kitchen');
    expect(within(drawer).getByRole('button', { name: 'Change project' })).toBeInTheDocument();
  });

  it('shows no project line for a row without the key (today\'s server)', async () => {
    serve(ROW_FROM_TODAYS_SERVER_WITHOUT_PROJECT_KEY);
    renderOpen(ON);
    const drawer = await screen.findByRole('region', { name: 'Document detail' });

    expect(within(drawer).getByText('Status')).toBeInTheDocument();
    expect(within(drawer).queryByText('Project')).not.toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: 'Change project' })).not.toBeInTheDocument();
  });

  it('shows no project line while Projects is off', async () => {
    serve(ROW_UNDER_AM427_WITH_PROJECT);
    renderOpen(OFF);
    const drawer = await screen.findByRole('region', { name: 'Document detail' });
    expect(within(drawer).queryByText('Project')).not.toBeInTheDocument();
  });
});

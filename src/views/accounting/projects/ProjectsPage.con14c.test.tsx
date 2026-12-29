// CON-14c (AM-500): on a phone a long word in a project's name breaks inside
// its column instead of running over the next one. The table keeps its own
// sideways scroller at every width (J1c-3a minWidth 52rem), unchanged.
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { ProjectSettingsContext, type ProjectSettingsValue } from '@/hooks/useProjectSettings';
import { ProjectsPage } from './ProjectsPage';

vi.mock('@/utils/api', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));
vi.mock('@/context/OrgContext', () => ({
  useOrgContext: () => ({ activeOrgId: 'org-1', activeRole: 'owner' }),
}));

const get = api.get as unknown as Mock<(url: string) => Promise<unknown>>;
const LONG = 'Kitchenandbathroomrenovationatthreehundredtwelveelmstreet';
const PROJECT = {
  id: '5a1d2f1c-0000-4000-8000-000000000001',
  number: 1,
  reference: 'KIT-01',
  name: LONG,
  customer_id: null,
  customer_name: null,
  project_type_id: null,
  project_type_name: null,
  status: 'active',
  start_date: null,
  end_date: null,
  created_at: '2026-11-01T10:00:00Z',
  updated_at: '2026-11-01T10:00:00Z',
};
const page = (results: unknown[]) => ({
  status: 200,
  data: { count: results.length, next: null, previous: null, results },
});

beforeEach(() => {
  get.mockReset();
  get.mockImplementation((url) =>
    Promise.resolve(url === '/api/accounting/projects/' ? page([PROJECT]) : page([])),
  );
});

const renderPage = () => {
  const value: ProjectSettingsValue = {
    settings: { projects_enabled: true, projects_tracking_from: '2026-01-01', projects_on: true },
    projectsOn: true,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
    save: vi.fn(),
  };
  return render(
    <MemoryRouter>
      <ProjectSettingsContext.Provider value={value}>
        <ProjectsPage />
      </ProjectSettingsContext.Provider>
    </MemoryRouter>,
  );
};

describe('CON-14c: Projects on a phone', () => {
  it("a long word in the name breaks inside its column on a phone; the link is otherwise as before", async () => {
    renderPage();
    const link = await screen.findByRole('link', { name: LONG });
    expect(link).toHaveAttribute('href', `/accounting/projects/${PROJECT.id}`);
    expect(link.className).toBe(
      'font-medium text-[var(--color-primary)] hover:underline not-print:max-md:[overflow-wrap:anywhere]',
    );
  });

  it('the table keeps its own 52rem sideways scroller at every width, with no phone frame', async () => {
    renderPage();
    const link = await screen.findByRole('link', { name: LONG });
    const scroller = link.closest('.overflow-x-auto') as HTMLElement;
    expect(scroller.className).toBe('overflow-x-auto');
    expect((scroller.firstElementChild as HTMLElement).style.minWidth).toBe('52rem');
    expect(document.body.innerHTML).not.toContain('t2-phone-floor');
  });
});

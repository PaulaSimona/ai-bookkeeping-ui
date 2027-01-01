// Test harness of the page "Schedule" (CON-8c): the page behind its gate on
// the stand-ins (scheduleStub.ts over constructionStub.ts). A request is
// answered from the business active when it is SENT; an answer may be held
// back, replaced, dropped (undefined) or cancelled (null).
import { act, render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { ProjectSettingsContext } from '@/hooks/useProjectSettings';
import { ConstructionStatusProvider } from '@/hooks/useConstructionStatus';
import { SchedulePage } from '@/views/accounting/schedule/SchedulePage';
import { CANCELLED, DROPPED, makeTestStore, projectsValue, type ApiMock } from './constructionHarness';
import { ConstructionStub, type Answer } from './constructionStub';
import { constructionOrg } from './estimatesHarness';
import { ScheduleStub } from './scheduleStub';

export { CANCELLED, DROPPED };
export type { ApiMock };
type Forced = Answer | typeof DROPPED | typeof CANCELLED;

export interface ScheduleWired {
  cs: ConstructionStub;
  ss: ScheduleStub;
  // Every request: "GET /construction/schedule/?from=2027-01-04&days=35".
  sent: () => string[];
  answerNext: (method: string, part: string, answer: Forced) => void;
  holdNext: (method: string, part: string) => () => Promise<void>;
}

export const wireSchedule = (api: ApiMock, activeOrg: () => string | null): ScheduleWired => {
  const cs = new ConstructionStub(activeOrg);
  const ss = new ScheduleStub(cs, activeOrg);
  const forced: { method: string; part: string; answer: Forced }[] = [];
  const holds: { method: string; part: string; until: Promise<void> }[] = [];
  const sent: string[] = [];
  const serve = (method: string, url: string, body?: Record<string, unknown>, params?: Record<string, unknown>): Answer => {
    const mine = ss.handle(method, url, body, params);
    if (mine) return mine;
    const one = url.match(/\/construction\/jobs\/([^/]+)\/$/);
    if (one) {
      const job = ss.of().jobs.find((j) => j.id === one[1]);
      return job ? { status: 200, data: { id: job.id, job_number: job.job_number, project_id: job.project_id, start_date: job.start_date, finish_date: job.finish_date } } : { status: 404, data: { detail: 'Not found.' } };
    }
    if (url === '/api/accounting/projects/settings/') return { status: 200, data: { projects_enabled: true, projects_tracking_from: '2026-01-01', projects_on: true } };
    if (url.startsWith('/api/accounting/construction/')) return cs.handle(method, url, body, params);
    return { status: 404, data: { detail: 'Not found.' } };
  };
  const answer = async (method: string, url: string, body?: Record<string, unknown>, params?: Record<string, unknown>) => {
    const q = params ? `?${new URLSearchParams(params as Record<string, string>).toString()}` : '';
    sent.push(`${method} ${url.replace('/api/accounting', '')}${q}`);
    const f = forced.findIndex((x) => x.method === method && url.endsWith(x.part));
    const a: Forced = f >= 0 ? forced.splice(f, 1)[0].answer : serve(method, url, body, params);
    const i = holds.findIndex((x) => x.method === method && url.endsWith(x.part));
    if (i >= 0) await holds.splice(i, 1)[0].until;
    return a === DROPPED ? undefined : a === CANCELLED ? null : { status: a.status, data: a.data };
  };
  api.get.mockImplementation((url: string, config?: { params?: Record<string, unknown> }) => answer('GET', url, undefined, config?.params));
  api.post.mockImplementation((url: string, body?: Record<string, unknown>) => answer('POST', url, body));
  api.patch.mockImplementation((url: string, body?: Record<string, unknown>) => answer('PATCH', url, body));
  api.delete.mockImplementation((url: string) => answer('DELETE', url));
  return {
    cs,
    ss,
    sent: () => [...sent],
    answerNext: (method, part, a) => forced.push({ method, part, answer: a }),
    holdNext: (method, part) => {
      let release: () => void = () => {};
      holds.push({ method, part, until: new Promise<void>((r) => (release = r)) });
      return () => act(async () => release());
    },
  };
};

const Where = () => {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <span data-testid="where">{`${pathname}${search}`}</span>
      <button type="button" data-testid="back" hidden onClick={() => navigate(-1)} />
    </>
  );
};

export const renderSchedule = (path = '/accounting/schedule') => {
  const store = makeTestStore();
  const projects = projectsValue(true);
  const tree = () => (
    <Provider store={store}>
      <ProjectSettingsContext.Provider value={projects}>
        <ConstructionStatusProvider>
          <MemoryRouter initialEntries={[path]}>
            <Routes>
              <Route path="/accounting/schedule" element={<SchedulePage />} />
              <Route path="*" element={<p>another page</p>} />
            </Routes>
            <Where />
          </MemoryRouter>
        </ConstructionStatusProvider>
      </ProjectSettingsContext.Provider>
    </Provider>
  );
  const view = render(tree());
  return { ...view, rerenderSame: () => view.rerender(tree()) };
};

// The width of the screen, as the page asks for it (min-width: 48rem).
export const setWidth = (px: number) => {
  window.matchMedia = ((query: string) => ({
    matches: px >= 768,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as never;
};
export { constructionOrg };

// Test harness of the estimate screens (CON-3U): the screens' api calls go to
// the stand-ins (estimatesStub.ts for the estimate routes, constructionStub.ts
// for the settings and the people, a small list of customers). A request is
// answered from the business active when it is SENT; an answer may be held
// back, replaced (a refusal, a 429), dropped, or LOST (the server does the
// write and the answer never comes back).
import { act, render } from '@testing-library/react';
import { useState, type FC, type ReactNode } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { type Mock } from 'vitest';
import { ProjectSettingsContext, type ProjectSettingsValue } from '@/hooks/useProjectSettings';
import { ConstructionStatusProvider } from '@/hooks/useConstructionStatus';
import { EstimatesGate } from '@/views/accounting/estimates/EstimatesGate';
import { EstimatesListPage } from '@/views/accounting/estimates/EstimatesListPage';
import { EstimatePage } from '@/views/accounting/estimates/EstimatePage';
import { ClientPage } from '@/views/accounting/estimates/ClientPage';
import { UploadQuestionsPage } from '@/views/accounting/estimates/UploadQuestionsPage';
import { Location, makeTestStore, projectsValue, DROPPED, CANCELLED, LOST } from './constructionHarness';
import { ConstructionStub, emptyOrg, type Answer, type StubOrg } from './constructionStub';
import { EstimatesStub } from './estimatesStub';

export { DROPPED, CANCELLED, LOST };
type Forced = Answer | typeof DROPPED | typeof CANCELLED | typeof LOST;

export interface ApiMock {
  get: Mock;
  post: Mock;
  patch: Mock;
  delete: Mock;
}

export interface EstWired {
  cs: ConstructionStub;
  es: EstimatesStub;
  answerNext: (method: string, match: (url: string) => boolean, answer: Forced) => void;
  holdNext: (method: string, match: (url: string) => boolean) => () => void;
  // Every request the screens sent: "GET /estimates/?page=1&page_size=50".
  sent: () => string[];
  // The config of each request (headers, responseType), in order.
  configs: () => { method: string; url: string; config: unknown; body: unknown }[];
}

const CONSTRUCTION = '/api/accounting/construction';
const short = (url: string) => url.replace(CONSTRUCTION, '').replace('/api/accounting', '');

export const wireEstimates = (api: ApiMock, activeOrg: () => string | null): EstWired => {
  const cs = new ConstructionStub(activeOrg);
  const es = new EstimatesStub(cs, activeOrg);
  const forced: { method: string; match: (url: string) => boolean; answer: Forced }[] = [];
  const holds: { method: string; match: (url: string) => boolean; release: Promise<void> }[] = [];
  const sent: string[] = [];
  const configs: { method: string; url: string; config: unknown; body: unknown }[] = [];
  const serve = (method: string, url: string, body?: Record<string, unknown>, params?: Record<string, unknown>): Answer => {
    const one = url.match(/^\/api\/accounting\/counterparties\/([0-9a-f-]{36})\/$/);
    if (one) return es.counterparty(one[1]);
    if (url.startsWith('/api/accounting/counterparties/')) return es.counterparties(params, url);
    // The Projects settings (ProjectSettingsProvider), from the business's own flag.
    if (url === '/api/accounting/projects/settings/') {
      const o = cs.orgs[activeOrg() ?? Object.keys(cs.orgs)[0]];
      if (!o || !o.tier2) return { status: 403, data: { detail: 'Not available on your plan.' } };
      return { status: 200, data: { projects_enabled: o.projectsOn, projects_tracking_from: o.projectsOn ? '2026-01-01' : null, projects_on: o.projectsOn } };
    }
    if (/^\/api\/accounting\/construction\/(estimates|files)\//.test(url) || url.startsWith(`${CONSTRUCTION}/settings/client-terms/`)) {
      return es.handle(method, url, body, params);
    }
    if (url.startsWith(`${CONSTRUCTION}/`)) return cs.handle(method, url, body, params);
    return { status: 404, data: { detail: 'Not found.' } };
  };
  const answer = async (method: string, url: string, body?: unknown, config?: { params?: Record<string, unknown> }) => {
    const params = config?.params;
    const q = params ? new URLSearchParams(params as Record<string, string>).toString() : '';
    sent.push(`${method} ${short(url)}${q ? `${url.includes('?') ? '&' : '?'}${q}` : ''}`);
    configs.push({ method, url, config, body });
    const f = forced.findIndex((x) => x.method === method && x.match(url));
    const chosen = f >= 0 ? forced.splice(f, 1)[0].answer : null;
    const lost = chosen === LOST;
    const a: Forced = chosen === null || lost ? serve(method, url, body as Record<string, unknown>, params) : chosen;
    const i = holds.findIndex((h) => h.method === method && h.match(url));
    if (i >= 0) {
      const [hold] = holds.splice(i, 1);
      await hold.release;
    }
    if (lost || a === DROPPED) return undefined;
    if (a === CANCELLED) return null;
    // A blob was asked for: a JSON refusal comes as a Blob too (axios).
    const wantsBlob = (config as { responseType?: string } | undefined)?.responseType === 'blob';
    const data = wantsBlob && !(a.data instanceof Blob) ? new Blob([JSON.stringify(a.data)], { type: 'application/json' }) : a.data;
    return { status: a.status, data, headers: (a as { headers?: unknown }).headers ?? {} };
  };
  api.get.mockImplementation((url: string, config?: { params?: Record<string, unknown> }) => answer('GET', url, undefined, config));
  api.post.mockImplementation((url: string, body?: unknown, config?: unknown) => answer('POST', url, body, config as never));
  api.patch.mockImplementation((url: string, body?: unknown, config?: unknown) => answer('PATCH', url, body, config as never));
  api.delete.mockImplementation((url: string) => answer('DELETE', url));
  return {
    cs,
    es,
    answerNext: (method, match, a) => forced.push({ method, match, answer: a }),
    holdNext: (method, match) => {
      let release: () => void = () => {};
      const promise = new Promise<void>((resolve) => {
        release = resolve;
      });
      holds.push({ method, match, release: promise });
      return release;
    },
    sent: () => [...sent],
    configs: () => [...configs],
  };
};

// A business with construction on and Projects on, owned by the user.
export const constructionOrg = (over: Partial<StubOrg> = {}): StubOrg =>
  emptyOrg({
    role: 'owner',
    tier2: true,
    projectsOn: true,
    settings: { available: true, enabled: true, ot_multiplier: '1.50', dt_multiplier: '2.00', ot_after_day_hours: '8.00', dt_after_day_hours: '12.00', ot_after_week_hours: '40.00' },
    ...over,
  });

type ProjectsControl = { set?: (value: ProjectSettingsValue) => void };
const ProjectsHost: FC<{ initial: ProjectSettingsValue; control: ProjectsControl; children: ReactNode }> = ({ initial, control, children }) => {
  const [value, setValue] = useState(initial);
  control.set = setValue;
  return <ProjectSettingsContext.Provider value={value}>{children}</ProjectSettingsContext.Provider>;
};

export type ExtraRoute = { path: string; element: ReactNode };

export const renderEstimates = (
  opts: { store?: ReturnType<typeof makeTestStore>; projectsOn?: boolean; projectsLoading?: boolean; path?: string; routes?: ExtraRoute[] } = {},
) => {
  const store = opts.store ?? makeTestStore();
  const control: ProjectsControl = {};
  const initial = projectsValue(opts.projectsOn ?? true, opts.projectsLoading ?? false);
  const tree = () => (
    <Provider store={store}>
      <ProjectsHost initial={initial} control={control}>
        <ConstructionStatusProvider>
          <MemoryRouter initialEntries={[opts.path ?? '/accounting/estimates']}>
            <Routes>
              <Route path="/accounting/estimates" element={<EstimatesGate><EstimatesListPage /></EstimatesGate>} />
              <Route path="/accounting/estimates/:estimateId" element={<EstimatesGate><EstimatePage /></EstimatesGate>} />
              <Route path="/accounting/estimates/:estimateId/client/:versionNo" element={<EstimatesGate><ClientPage /></EstimatesGate>} />
              <Route path="/accounting/estimates/uploads/:uploadId" element={<EstimatesGate><UploadQuestionsPage /></EstimatesGate>} />
              {(opts.routes ?? []).map((r) => (
                <Route key={r.path} path={r.path} element={<EstimatesGate>{r.element}</EstimatesGate>} />
              ))}
              <Route path="/dashboard" element={<p>dashboard</p>} />
              <Route path="/settings" element={<p>settings page</p>} />
            </Routes>
            <Location />
          </MemoryRouter>
        </ConstructionStatusProvider>
      </ProjectsHost>
    </Provider>
  );
  const view = render(tree());
  return {
    ...view,
    store,
    rerenderSame: () => view.rerender(tree()),
    setProjects: (on: boolean) => act(() => control.set?.(projectsValue(on))),
  };
};

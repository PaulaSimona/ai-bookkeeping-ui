// Test harness of the job screens (CON-4U): the estimate pages and the
// project's page on the stand-ins (jobsStub.ts for CON-4's routes and the
// projects, estimatesStub.ts for CON-3's estimate routes, constructionStub.ts
// for the settings, the people, the crews and the areas). A request is
// answered from the business active when it is SENT; an answer may be held
// back, replaced (a refusal, a 429), dropped, or LOST (the server does the
// write and the answer never comes back).
import { act, render, screen, within } from '@testing-library/react';
import { useState, type FC, type ReactNode } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { ProjectSettingsContext, type ProjectSettingsValue } from '@/hooks/useProjectSettings';
import { ConstructionStatusProvider } from '@/hooks/useConstructionStatus';
import { EstimatesGate } from '@/views/accounting/estimates/EstimatesGate';
import { EstimatesListPage } from '@/views/accounting/estimates/EstimatesListPage';
import { EstimatePage } from '@/views/accounting/estimates/EstimatePage';
import { ProjectReportPage } from '@/views/accounting/projects/ProjectReportPage';
import { ProjectsPage } from '@/views/accounting/projects/ProjectsPage';
import { makeTestStore, projectsValue, DROPPED, CANCELLED, LOST } from './constructionHarness';
import { ConstructionStub, seedCrew, seedPerson, seedPersonRate, type Answer } from './constructionStub';
import { EstimatesStub, seedMaple } from './estimatesStub';
import { JobsStub } from './jobsStub';
import { ReportsStub } from './reportsStub';
import { ProgressStub } from './invoicesStub';
import { InvoiceDetail } from '@/views/accounting/invoices/InvoiceDetail';
import { constructionOrg, type ApiMock } from './estimatesHarness';

export { DROPPED, CANCELLED, LOST };
export type { ApiMock };
type Forced = Answer | typeof DROPPED | typeof CANCELLED | typeof LOST;

export interface JobWired {
  cs: ConstructionStub;
  es: EstimatesStub;
  js: JobsStub;
  // CON-6O: the daily reports and the foreman's link.
  rs: ReportsStub;
  // CON-7U: the progress invoice and the books' drafts (CON-7b).
  ps: ProgressStub;
  answerNext: (method: string, match: (url: string) => boolean, answer: Forced) => void;
  holdNext: (method: string, match: (url: string) => boolean) => () => void;
  // Every request the screens sent: "GET /construction/jobs/?page=1&page_size=200".
  sent: () => string[];
  configs: () => { method: string; url: string; config: unknown; body: unknown }[];
}

const short = (url: string) => url.replace('/api/accounting', '');

export const wireJobs = (api: ApiMock, activeOrg: () => string | null): JobWired => {
  const cs = new ConstructionStub(activeOrg);
  const es = new EstimatesStub(cs, activeOrg);
  const js = new JobsStub(cs, es, activeOrg);
  const rs = new ReportsStub(js, activeOrg);
  const ps = new ProgressStub(js, rs, activeOrg);
  const forced: { method: string; match: (url: string) => boolean; answer: Forced }[] = [];
  const holds: { method: string; match: (url: string) => boolean; release: Promise<void> }[] = [];
  const sent: string[] = [];
  const configs: { method: string; url: string; config: unknown; body: unknown }[] = [];
  const serve = (method: string, url: string, body?: unknown, params?: Record<string, unknown>): Answer => {
    const invoiced = ps.handle(method, url, body);
    if (invoiced) return invoiced;
    const reported = rs.handle(method, url, body, params);
    if (reported) return reported;
    const mine = js.handle(method, url, body, params);
    if (mine) return mine;
    const one = url.match(/^\/api\/accounting\/counterparties\/([0-9a-f-]{36})\/$/);
    if (one) return es.counterparty(one[1]);
    if (url.startsWith('/api/accounting/counterparties/')) return es.counterparties(params, url);
    if (url === '/api/accounting/projects/settings/') {
      const o = cs.orgs[activeOrg() ?? Object.keys(cs.orgs)[0]];
      if (!o || !o.tier2) return { status: 403, data: { detail: 'Not available on your plan.' } };
      return { status: 200, data: { projects_enabled: o.projectsOn, projects_tracking_from: o.projectsOn ? '2026-01-01' : null, projects_on: o.projectsOn } };
    }
    if (/^\/api\/accounting\/construction\/(estimates|files)\//.test(url) || url.startsWith('/api/accounting/construction/settings/client-terms/')) {
      const a = es.handle(method, url, body as Record<string, unknown>, params);
      const orgId = activeOrg() ?? Object.keys(cs.orgs)[0];
      // CON-4's additions to CON-3's answers: the row's won_then_cancelled, the summary's cancelled_jobs.
      if (method === 'GET' && a.status === 200 && /\/construction\/estimates\/$/.test(url.replace(/\?.*$/, ''))) {
        const data = a.data as { results: Record<string, unknown>[] };
        return { ...a, data: { ...data, results: data.results.map((r) => js.decorateRow(orgId, r)) } };
      }
      if (method === 'GET' && a.status === 200 && url.endsWith('/construction/estimates/summary/')) {
        return { ...a, data: { ...(a.data as object), cancelled_jobs: js.cancelledJobs(orgId) } };
      }
      return a;
    }
    if (url.startsWith('/api/accounting/construction/')) return cs.handle(method, url, body as Record<string, unknown>, params);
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
    const a: Forced = chosen === null || lost ? serve(method, url, body, params) : chosen;
    const i = holds.findIndex((h) => h.method === method && h.match(url));
    if (i >= 0) {
      const [hold] = holds.splice(i, 1);
      await hold.release;
    }
    if (lost || a === DROPPED) return undefined;
    if (a === CANCELLED) return null;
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
    js,
    rs,
    ps,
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

type ProjectsControl = { set?: (value: ProjectSettingsValue) => void };
const ProjectsHost: FC<{ initial: ProjectSettingsValue; control: ProjectsControl; children: ReactNode }> = ({ initial, control, children }) => {
  const [value, setValue] = useState(initial);
  control.set = setValue;
  return <ProjectSettingsContext.Provider value={value}>{children}</ProjectSettingsContext.Provider>;
};

// The address with its query, and how the router got there (PUSH, REPLACE, POP).
// The browser's Back is a hidden control (MemoryRouter keeps the history).
// The books' invoice page as a stand-in (CON-7U commit 2): its id and the state it was opened with.
const BooksInvoice: FC = () => {
  const l = useLocation();
  return <output data-testid="books-invoice">{`${l.pathname} ${JSON.stringify(l.state ?? null)}`}</output>;
};
const Where: FC = () => {
  const l = useLocation();
  const navigate = useNavigate();
  return (
    <>
      <output data-testid="location">{`${l.pathname}${l.search}`}</output>
      <output data-testid="navtype">{useNavigationType()}</output>
      <button type="button" data-testid="browser-back" hidden onClick={() => navigate(-1)} />
      <button type="button" data-testid="browser-forward" hidden onClick={() => navigate(1)} />
    </>
  );
};

// books: the books' real invoice page at /accounting/invoices/:id (CON-7U commit 3); else a stand-in.
export const renderJobs = (opts: { store?: ReturnType<typeof makeTestStore>; projectsOn?: boolean; path: string; history?: string[]; books?: boolean }) => {
  const store = opts.store ?? makeTestStore();
  const control: ProjectsControl = {};
  const initial = projectsValue(opts.projectsOn ?? true, false);
  const tree = () => (
    <Provider store={store}>
      <ProjectsHost initial={initial} control={control}>
        <ConstructionStatusProvider>
          <MemoryRouter initialEntries={[...(opts.history ?? []), opts.path]} initialIndex={(opts.history ?? []).length}>
            <Routes>
              <Route path="/accounting/estimates" element={<EstimatesGate><EstimatesListPage /></EstimatesGate>} />
              <Route path="/accounting/estimates/:estimateId" element={<EstimatesGate><EstimatePage /></EstimatesGate>} />
              <Route path="/accounting/projects" element={<ProjectsPage />} />
              <Route path="/accounting/projects/:projectId" element={<ProjectReportPage />} />
              <Route path="/accounting/invoices/:id" element={opts.books ? <InvoiceDetail /> : <BooksInvoice />} />
              <Route path="/dashboard" element={<p>dashboard</p>} />
              <Route path="/settings" element={<p>settings page</p>} />
            </Routes>
            <Where />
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

// Maple St as con4's report has it: Dave Miller (foreman of Crew 1, with an
// address and a phone), Sue Super (superintendent), Pat Manager (project
// manager, no address, no phone); the estimate with V1 in force (80,452.00).
// The company's day is 2026-12-27 (the settings answer carries it).
export const seedMapleJob = (
  w: JobWired,
  orgId: string,
  opts: { versions?: 1 | 2; people?: boolean; crew?: boolean; areas?: boolean } = {},
) => {
  w.cs.orgs[orgId] = constructionOrg();
  w.cs.today = '2026-12-27';
  w.cs.sendsToday = true;
  w.cs.listRates = true;
  const o = w.cs.orgs[orgId];
  const people = opts.people ?? true;
  // Real UUIDs (AcceptInput's UUIDField refuses the stand-in's own "crew0000-…").
  const dave = people ? seedPerson(o, { id: 'da7e0000-0000-4000-8000-000000000001', full_name: 'Dave Miller', email: 'foreman.canary@maple.example', phone: '+16045550177' }) : null;
  const sue = people ? seedPerson(o, { id: '5ae00000-0000-4000-8000-000000000002', full_name: 'Sue Super', email: 'sue@maple.example', phone: '+16045550188', office_roles: ['superintendent'] }) : null;
  const pat = people ? seedPerson(o, { id: 'ba700000-0000-4000-8000-000000000003', full_name: 'Pat Manager', office_roles: ['project_manager'] }) : null;
  if (dave) seedPersonRate(o, dave.id, '58.00');
  const crew = (opts.crew ?? true) && dave ? seedCrew(o, 'Crew 1', [[dave, 'foreman']]) : null;
  if (crew) {
    const id = 'c7e00000-0000-4000-8000-000000000004';
    o.members.filter((m) => m.crew === crew.id).forEach((m) => (m.crew = id));
    crew.id = id;
  }
  if (opts.areas) o.areas.push({ id: 'a7ea0000-0000-4000-8000-000000000001', code: 'GVA', name: 'Greater Vancouver', active: true } as never);
  const e = seedMaple(w.es, orgId, opts.versions ?? 1);
  return { o, dave, sue, pat, crew, e };
};

// CON-7U (AM-550 C 1): the job's head is its name (h1) and "Job <number> ·
// <client>". The job of a number is found by that line; its heading is the h1.
const jobLineRe = (number: string) => new RegExp(`^Job ${number.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( · |$)`);
export const jobLines = (number: string) => screen.queryAllByText(jobLineRe(number));
export const jobHeading = (number: string): HTMLElement => {
  const line = screen.getByText(jobLineRe(number));
  const section = line.closest('section') as HTMLElement;
  return within(section).getByRole('heading', { level: 1 });
};
export const findJobHeading = async (number: string): Promise<HTMLElement> => {
  await screen.findByText(jobLineRe(number));
  return jobHeading(number);
};
// CON-7U: a row of the job's page opened at its head (the test then asserts
// what it asserted before). Its name: "Daily reports", "Invoices", "Crew and
// foreman's link", "Work, prices and papers", "Costs in the books".
export const openRow = (name: string) => {
  const head = screen.getAllByRole('button').find((b) => b.getAttribute('aria-expanded') !== null && b.querySelector('span > span')?.textContent === name);
  if (!head) throw new Error(`no row ${name}`);
  if (head.getAttribute('aria-expanded') !== 'true') act(() => head.click());
  return head;
};
// AM-557 4: a row's fact, the short line under its name ("1 sent, 1 no work, 2 missing").
export const rowFact = (name: string) =>
  screen.getAllByRole('button').find((b) => b.getAttribute('aria-expanded') !== null && b.querySelector('span > span')?.textContent === name)?.querySelector('span > span + span')?.textContent ?? null;
// CON-7U: the body of a row, opened (its own region, never the whole section).
export const rowBody = (name: string) => document.getElementById(openRow(name).getAttribute('aria-controls')!) as HTMLElement;

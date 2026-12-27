// Test harness of the construction setup screens (CON-1 screens): the
// screens' api calls go to the stand-in API (constructionStub.ts). A request
// is answered from the business active when it is SENT (the X-Org-Id
// header); its answer may be held back to measure what arrives late.
import { render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { type Mock } from 'vitest';
import { makeStore } from '@/store/store';
import { setUser } from '@/store/features/authSlice';
import { ProjectSettingsContext, type ProjectSettingsValue } from '@/hooks/useProjectSettings';
import { ConstructionSetupPage } from '@/views/accounting/construction/ConstructionSetupPage';
import { ConstructionSettingsCard } from '@/views/settings/ConstructionSettingsCard';
import { ConstructionStub, type Answer } from './constructionStub';

export interface ApiMock {
  get: Mock;
  post: Mock;
  patch: Mock;
  delete: Mock;
}

interface Hold {
  method: string;
  match: (url: string) => boolean;
  release: Promise<void>;
}

// What the api interceptor resolves when there is no answer at all: a dropped
// connection resolves to undefined, a cancelled request to null (utils/api).
export const DROPPED = 'dropped' as const;
export const CANCELLED = 'cancelled' as const;
type Forced = Answer | typeof DROPPED | typeof CANCELLED;

export interface Wired {
  stub: ConstructionStub;
  // The next matching request gets this answer instead of the stub's (a
  // refusal the screens cannot provoke, a 409 of a race, a 429, a dropped
  // connection).
  answerNext: (method: string, match: (url: string) => boolean, answer: Forced) => void;
  holdNext: (method: string, match: (url: string) => boolean) => () => void;
  // Every construction request: "GET /persons/?page=1&page_size=200".
  sent: () => string[];
  // Every address the screens asked for, with its query, as sent.
  addresses: () => string[];
}

const asResponse = (a: Forced) =>
  a === DROPPED ? undefined : a === CANCELLED ? null : { status: a.status, data: a.data };

export const wireApi = (api: ApiMock, activeOrg: () => string | null): Wired => {
  const stub = new ConstructionStub(activeOrg);
  const holds: Hold[] = [];
  const forced: { method: string; match: (url: string) => boolean; answer: Forced }[] = [];
  const addresses: string[] = [];
  const answer = async (method: string, url: string, body?: Record<string, unknown>, params?: Record<string, unknown>) => {
    const query = params ? `?${new URLSearchParams(params as Record<string, string>).toString()}` : '';
    addresses.push(`${url}${query}`);
    // Answered as at send time, from the business active now.
    const f = forced.findIndex((x) => x.method === method && x.match(url));
    const a: Forced = f >= 0
      ? (stub.calls.push([method, url, method === 'GET' ? params ?? {} : body ?? {}, activeOrg()]), forced.splice(f, 1)[0].answer)
      : url.startsWith('/api/accounting/construction/')
      ? stub.handle(method, url, body, params)
      : { status: 404, data: { detail: 'Not found.' } };
    const i = holds.findIndex((h) => h.method === method && h.match(url));
    if (i >= 0) {
      const [hold] = holds.splice(i, 1);
      await hold.release;
    }
    return asResponse(a);
  };
  api.get.mockImplementation((url: string, config?: { params?: Record<string, unknown> }) => answer('GET', url, undefined, config?.params));
  api.post.mockImplementation((url: string, body?: Record<string, unknown>) => answer('POST', url, body));
  api.patch.mockImplementation((url: string, body?: Record<string, unknown>) => answer('PATCH', url, body));
  api.delete.mockImplementation((url: string) => answer('DELETE', url));
  return {
    stub,
    answerNext: (method, match, a) => forced.push({ method, match, answer: a }),
    holdNext: (method, match) => {
      let release: () => void = () => {};
      const promise = new Promise<void>((resolve) => {
        release = resolve;
      });
      holds.push({ method, match, release: promise });
      return release;
    },
    sent: () =>
      stub.calls.map(([method, url, payload]) => {
        const path = url.replace('/api/accounting/construction', '');
        if (method !== 'GET') return `${method} ${path}`;
        const q = new URLSearchParams(payload as Record<string, string>).toString();
        return `GET ${path}${q ? `?${q}` : ''}`;
      }),
    addresses: () => [...addresses],
  };
};

// The whole address the router holds: its query and its fragment too (X7).
export const Location = () => {
  const { pathname, search, hash } = useLocation();
  return <output data-testid="location">{`${pathname}${search}${hash}`}</output>;
};

export const projectsValue = (on: boolean, isLoading = false): ProjectSettingsValue =>
  ({
    settings: isLoading ? null : { projects_enabled: on, projects_tracking_from: on ? '2026-01-01' : null, projects_on: on },
    projectsOn: isLoading ? false : on,
    isLoading,
    error: null,
    refetch: () => {},
    save: (async () => null) as never,
  }) as ProjectSettingsValue;

export const userWith = (hasTier2: boolean, role: string) => ({
  user: { email: `${role}@example.com`, has_tier2: hasTier2, memberships: [{ org_id: 'org-1', org_name: 'Coast Civil Ltd.', role }] },
});

export const makeTestStore = (hasTier2 = true, role = 'owner') => {
  const store = makeStore();
  store.dispatch(setUser(userWith(hasTier2, role)));
  return store;
};

export const renderSetup = (
  opts: { store?: ReturnType<typeof makeStore>; projectsOn?: boolean; projectsLoading?: boolean; path?: string } = {},
) => {
  const store = opts.store ?? makeTestStore();
  // A fresh element each time: the same element again would be skipped, and
  // a business switch (the mocked context changed) would never re-render.
  const tree = () => (
    <Provider store={store}>
      <ProjectSettingsContext.Provider value={projectsValue(opts.projectsOn ?? true, opts.projectsLoading ?? false)}>
        <MemoryRouter initialEntries={[opts.path ?? '/accounting/construction/setup']}>
          <Routes>
            <Route path="/accounting/construction/setup" element={<ConstructionSetupPage />} />
            <Route path="/dashboard" element={<p>dashboard</p>} />
            <Route path="/settings" element={<ConstructionSettingsCard />} />
          </Routes>
          <Location />
        </MemoryRouter>
      </ProjectSettingsContext.Provider>
    </Provider>
  );
  const view = render(tree());
  return { ...view, store, rerenderSame: () => view.rerender(tree()) };
};

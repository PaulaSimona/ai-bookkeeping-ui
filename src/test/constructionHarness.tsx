// Test harness of the construction setup screens (CON-1 screens): the
// screens' api calls go to the stand-in API (constructionStub.ts). A request
// is answered from the business active when it is SENT (the X-Org-Id
// header); its answer may be held back to measure what arrives late.
// AM-488: the setup is the Construction tab of the real Settings page
// (/settings?tab=construction); the old address leads there.
import { act, render } from '@testing-library/react';
import { useState, type FC, type ReactNode } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation, useNavigationType } from 'react-router-dom';
import { type Mock } from 'vitest';
import { makeStore } from '@/store/store';
import { setUser } from '@/store/features/authSlice';
import { ProjectSettingsContext, type ProjectSettingsValue } from '@/hooks/useProjectSettings';
import { SubscriptionStatusProvider } from '@/context/SubscriptionStatusProvider';
import { ConstructionSetupPage } from '@/views/accounting/construction/ConstructionSetupPage';
import { Settings } from '@/views/settings';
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
// CON-1c: the server does the write, and its answer never comes back (the
// connection drops on the way back): the screen cannot know it was saved.
export const LOST = 'lost' as const;
type Forced = Answer | typeof DROPPED | typeof CANCELLED | typeof LOST;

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
  a === DROPPED || a === LOST ? undefined : a === CANCELLED ? null : { status: a.status, data: a.data };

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
    const lost = f >= 0 && forced[f].answer === LOST;
    if (lost) forced.splice(f, 1);
    const a: Forced = lost
      ? stub.handle(method, url, body, params)
      : f >= 0
      ? (stub.calls.push([method, url, method === 'GET' ? params ?? {} : body ?? {}, activeOrg()]), forced.splice(f, 1)[0].answer)
      : url.startsWith('/api/accounting/construction/')
      ? stub.handle(method, url, body, params)
      : { status: 404, data: { detail: 'Not found.' } };
    const i = holds.findIndex((h) => h.method === method && h.match(url));
    if (i >= 0) {
      const [hold] = holds.splice(i, 1);
      await hold.release;
    }
    return lost ? undefined : asResponse(a);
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

// The whole address the router holds: its query and its fragment too (X7);
// how the router got there (PUSH, REPLACE, POP) in data-nav.
export const Location = () => {
  const { pathname, search, hash } = useLocation();
  const how = useNavigationType();
  return <output data-testid="location" data-nav={how}>{`${pathname}${search}${hash}`}</output>;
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

// jsdom has no layout: the Settings tab bar's scrollIntoView does not exist
// there. A test that spies on it sets its own.
if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = () => {};

export const SETUP_PATH = '/settings?tab=construction';

// The Projects context, as ProjectSettingsProvider gives it; a test may turn
// Projects on as the Projects tab would (AM-488 A 7).
type ProjectsControl = { set?: (value: ProjectSettingsValue) => void };
const ProjectsHost: FC<{ initial: ProjectSettingsValue; control: ProjectsControl; children: ReactNode }> = ({ initial, control, children }) => {
  const [value, setValue] = useState(initial);
  control.set = setValue;
  return <ProjectSettingsContext.Provider value={value}>{children}</ProjectSettingsContext.Provider>;
};

// CON-14c (ruling A): Settings is rendered with the sale's state said here,
// never taken from CONSTRUCTION_FOR_SALE: not for sale unless a test says
// forSale. withStatus adds the shared subscription status (the locked tab's
// card reads it); without it the status is "unknown" and nothing is read.
export const renderSetup = (
  opts: {
    store?: ReturnType<typeof makeStore>;
    projectsOn?: boolean;
    projectsLoading?: boolean;
    path?: string;
    forSale?: boolean;
    withStatus?: boolean;
  } = {},
) => {
  const store = opts.store ?? makeTestStore();
  const control: ProjectsControl = {};
  const initial = projectsValue(opts.projectsOn ?? true, opts.projectsLoading ?? false);
  // A fresh element each time: the same element again would be skipped, and
  // a business switch (the mocked context changed) would never re-render.
  const routes = () => (
    <>
      <Routes>
        <Route path="/accounting/construction/setup" element={<ConstructionSetupPage />} />
        <Route path="/dashboard" element={<p>dashboard</p>} />
        <Route path="/settings" element={<Settings constructionForSale={opts.forSale ?? false} />} />
      </Routes>
      <Location />
    </>
  );
  const tree = () => (
    <Provider store={store}>
      <ProjectsHost initial={initial} control={control}>
        <MemoryRouter initialEntries={[opts.path ?? SETUP_PATH]}>
          {opts.withStatus ? <SubscriptionStatusProvider>{routes()}</SubscriptionStatusProvider> : routes()}
        </MemoryRouter>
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

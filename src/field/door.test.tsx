// CON-6P commit 1 — the door (AM-542 B 1, B 2; CON-T2 5a): the secret is read
// from the address after "#", kept in memory, sent only as
// "Authorization: FieldLink <secret>" and found nowhere else.
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FieldApp } from './FieldApp';
import { FakeServer } from './fake.testkit';
import { JOB_ID, JOB2_ID, JOBS_ONE, JOBS_TWO, LINK_NOT_FOUND, ME, job } from './fixtures.testkit';
import { W } from './words';

const CANARY = 'CANARYcanary0123456789';
const OTHER = 'BBBBBBBBBBbbbbbbbbbb_-';

let server: FakeServer;
let consoleCalls: unknown[][];

function setHash(hash: string) {
  window.history.replaceState(null, '', `/f${hash}`);
}

function serve(s: FakeServer) {
  s.on('GET', '/api/field/me/', { status: 200, body: ME })
    .on('GET', '/api/field/jobs/', { status: 200, body: JOBS_ONE })
    .on('GET', `/api/field/jobs/${JOB_ID}/`, { status: 200, body: job() });
  return s;
}

beforeEach(() => {
  server = new FakeServer();
  vi.stubGlobal('fetch', server.fetch);
  consoleCalls = [];
  for (const k of ['log', 'info', 'warn', 'error', 'debug'] as const) {
    vi.spyOn(console, k).mockImplementation((...args: unknown[]) => {
      consoleCalls.push(args);
    });
  }
  window.localStorage.clear();
  window.sessionStorage.clear();
  document.title = 'Daily report';
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setHash('');
});

/** Everywhere a secret could be left: the canary is in none of them. */
function expectCanaryNowhereButTheHeader(secret: string) {
  for (const c of server.calls) {
    expect(c.url).not.toContain(secret);
    expect(c.body ?? '').not.toContain(secret);
    expect(c.headers.authorization).toBe(`FieldLink ${secret}`);
    for (const [name, value] of Object.entries(c.headers)) {
      if (name !== 'authorization') expect(value).not.toContain(secret);
    }
    expect(c.init.credentials).toBe('omit');
    expect(c.init.referrerPolicy).toBe('no-referrer');
    expect(c.init.cache).toBe('no-store');
  }
  const stores: Storage[] = [window.localStorage, window.sessionStorage];
  for (const st of stores) {
    for (let i = 0; i < st.length; i++) {
      const k = st.key(i)!;
      expect(k).not.toContain(secret);
      expect(st.getItem(k) ?? '').not.toContain(secret);
    }
  }
  expect(document.cookie).not.toContain(secret);
  expect(document.title).toBe('Daily report');
  expect(document.documentElement.outerHTML).not.toContain(secret);
  expect(window.location.pathname + window.location.search).not.toContain(secret);
  expect(JSON.stringify(window.history.state ?? null)).not.toContain(secret);
  for (const args of consoleCalls) expect(args.map(String).join(' ')).not.toContain(secret);
}

describe('no well-formed "#": no request', () => {
  it.each([
    ['nothing', ''],
    ['an empty #', '#'],
    ['too short', '#CANARYcanary012345678'.slice(0, 22)],
    ['one too long', `#${CANARY}x`],
    ['a padding sign', '#CANARYcanary012345678='],
    ['a plus sign', '#CANARYcanary01234567+8'],
    ['a slash', '#CANARYcanary01234567/8'],
    ['a space', '#CANARY canary012345678'],
    ['an escaped space', '#CANARY%20anary01234567'],
    ['a query in the #', `#?k=${CANARY}`],
    ['a path in the #', `#/${CANARY}`],
  ])('%s', async (_name, hash) => {
    serve(server);
    setHash(hash);
    render(<FieldApp />);
    expect(await screen.findByText(W.noLink)).toBeInTheDocument();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(server.calls).toEqual([]);
  });

  it('a well-formed # opens the page (the shape: 22 characters of base64url)', async () => {
    serve(server);
    setHash('#Ab-_0123456789abcdefgh');
    render(<FieldApp />);
    expect(await screen.findByText('Hi Dave')).toBeInTheDocument();
    expect(screen.queryByText(W.noLink)).toBeNull();
  });
});

describe('the secret: only in the one header', () => {
  it('the page reads and the secret is in no storage, address, title, console line, page text or request but the header', async () => {
    serve(server);
    setHash(`#${CANARY}`);
    const push = vi.spyOn(window.history, 'pushState');
    const replace = vi.spyOn(window.history, 'replaceState');
    render(<FieldApp />);
    expect(await screen.findByText('12 Maple St, Vancouver')).toBeInTheDocument();
    expect(server.paths()).toEqual(['GET /api/field/me/', 'GET /api/field/jobs/', `GET /api/field/jobs/${JOB_ID}/`]);
    expect(push).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
    expect(window.location.hash).toBe(`#${CANARY}`);
    expectCanaryNowhereButTheHeader(CANARY);
  });

  it.each([
    ['the one answer (404)', LINK_NOT_FOUND],
    ['a server error (500)', { status: 500, body: { code: 'server_error' } }],
    ['no signal', 'network' as const],
    ['too many tries (429)', { status: 429, body: { code: 'too_many_requests' } }],
    ['a body that is not JSON', { status: 200, raw: `<html>${CANARY}</html>` }],
  ])('and when the server answers %s', async (_name, reply) => {
    server.on('GET', '/api/field/me/', reply).on('GET', '/api/field/jobs/', reply);
    setHash(`#${CANARY}`);
    render(<FieldApp />);
    await screen.findByRole('status');
    await waitFor(() => expect(screen.queryByText(W.loading)).toBeNull());
    expect(server.calls.length).toBeGreaterThan(0);
    expectCanaryNowhereButTheHeader(CANARY);
  });
});

describe('a "#" that changes: start again from nothing', () => {
  it('a new link in the same tab reads again with the new secret only', async () => {
    serve(server);
    setHash(`#${CANARY}`);
    render(<FieldApp />);
    expect(await screen.findByText('Hi Dave')).toBeInTheDocument();
    const before = server.calls.length;

    const meB = server.hold('GET', '/api/field/me/');
    server.on('GET', '/api/field/me/', { status: 200, body: { ...ME, first_name: 'Ivan', company: 'Other Co' } });
    await act(async () => {
      window.location.hash = `#${OTHER}`;
    });
    // At once: nothing of the first link stays on the screen.
    await waitFor(() => expect(screen.queryByText('Hi Dave')).toBeNull());
    expect(screen.queryByText('12 Maple St, Vancouver')).toBeNull();
    await waitFor(() => expect(meB.waiting).toBe(true));
    await act(async () => meB.release());
    expect(await screen.findByText('Hi Ivan')).toBeInTheDocument();
    const after = server.calls.slice(before);
    expect(after.length).toBeGreaterThan(0);
    for (const c of after) expect(c.headers.authorization).toBe(`FieldLink ${OTHER}`);
  });

  it("the old link's late answer is never shown", async () => {
    const lateMe = server.hold('GET', '/api/field/me/');
    serve(server);
    setHash(`#${CANARY}`);
    render(<FieldApp />);
    await waitFor(() => expect(lateMe.waiting).toBe(true));
    server.on('GET', '/api/field/me/', { status: 200, body: { ...ME, first_name: 'Ivan' } });
    await act(async () => {
      window.location.hash = `#${OTHER}`;
    });
    expect(await screen.findByText('Hi Ivan')).toBeInTheDocument();
    await act(async () => lateMe.release({ status: 200, body: { ...ME, first_name: 'Dave' } }));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByText('Hi Dave')).toBeNull();
    expect(screen.getByText('Hi Ivan')).toBeInTheDocument();
  });

  it('a "#" that becomes malformed: the office line, no more request', async () => {
    serve(server);
    setHash(`#${CANARY}`);
    render(<FieldApp />);
    expect(await screen.findByText('Hi Dave')).toBeInTheDocument();
    const before = server.calls.length;
    await act(async () => {
      window.location.hash = '#nope';
    });
    expect(await screen.findByText(W.noLink)).toBeInTheDocument();
    expect(screen.queryByText('Hi Dave')).toBeNull();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(server.calls.length).toBe(before);
  });
});

describe('my jobs (B 2)', () => {
  it('the company, "Hi <first name>", today in words; one job opens at once', async () => {
    serve(server);
    setHash(`#${CANARY}`);
    render(<FieldApp />);
    expect(await screen.findByText('Lakeside Concrete Ltd')).toBeInTheDocument();
    expect(screen.getByText('Hi Dave')).toBeInTheDocument();
    expect(screen.getByText('Tuesday 29 December')).toBeInTheDocument();
    expect(await screen.findByText('12 Maple St, Vancouver')).toBeInTheDocument();
    expect(screen.getByText(/26-001/)).toBeInTheDocument();
    expect(screen.getByText(/Maple St$/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /26-001/ })).toBeNull();
  });

  it('more than one job: a list with number, name and address, nothing opened', async () => {
    serve(server).on('GET', '/api/field/jobs/', { status: 200, body: JOBS_TWO });
    server.on('GET', `/api/field/jobs/${JOB2_ID}/`, {
      status: 200,
      body: job({ id: JOB2_ID, job_number: '26-002', job_name: 'Cedar Ave', site_address: '40 Cedar Ave, Burnaby' }),
    });
    setHash(`#${CANARY}`);
    render(<FieldApp />);
    expect(await screen.findByRole('heading', { name: W.myJobs })).toBeInTheDocument();
    const first = screen.getByRole('button', { name: /26-001.*Maple St.*12 Maple St, Vancouver/ });
    expect(screen.getByRole('button', { name: /26-002.*Cedar Ave.*40 Cedar Ave, Burnaby/ })).toBeInTheDocument();
    expect(server.paths()).toEqual(['GET /api/field/me/', 'GET /api/field/jobs/']);
    await act(async () => first.click());
    expect(await screen.findByText('12 Maple St, Vancouver')).toBeInTheDocument();
    expect(server.paths()).toContain(`GET /api/field/jobs/${JOB_ID}/`);
  });

  it('the one answer at the door: the link no longer works', async () => {
    server.on('GET', '/api/field/me/', LINK_NOT_FOUND).on('GET', '/api/field/jobs/', LINK_NOT_FOUND);
    setHash(`#${CANARY}`);
    render(<FieldApp />);
    expect(await screen.findByText(W.linkGone)).toBeInTheDocument();
  });

  it('no signal at the door: try again reads again', async () => {
    server.on('GET', '/api/field/me/', 'network').on('GET', '/api/field/jobs/', 'network');
    setHash(`#${CANARY}`);
    render(<FieldApp />);
    expect(await screen.findByText(W.notLoaded)).toBeInTheDocument();
    serve(server);
    await act(async () => screen.getByRole('button', { name: W.tryAgain }).click());
    expect(await screen.findByText('Hi Dave')).toBeInTheDocument();
  });

  it('too many tries at the door', async () => {
    serve(server).on('GET', '/api/field/jobs/', { status: 429, body: { code: 'too_many_requests' } });
    setHash(`#${CANARY}`);
    render(<FieldApp />);
    expect(await screen.findByText(W.tooManyRead)).toBeInTheDocument();
  });

  it('an answer that never comes is given up after 30 s', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      server.on('GET', '/api/field/me/', 'hang').on('GET', '/api/field/jobs/', 'hang');
      setHash(`#${CANARY}`);
      render(<FieldApp />);
      await act(async () => {
        vi.advanceTimersByTime(29_000);
      });
      expect(screen.queryByText(W.notLoaded)).toBeNull();
      await act(async () => {
        vi.advanceTimersByTime(1_500);
      });
      expect(await screen.findByText(W.notLoaded)).toBeInTheDocument();
      for (const c of server.calls) expect(c.init.signal?.aborted).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

// CON-6P commit 2 — the day is the server's (AM-542 B 10): back on the page
// after 5 minutes the job is read again; what is typed stays; a new day is
// said, never changed under his hands. The phone's clock only measures the 5
// minutes; it never names a day.
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FieldApp, REREAD_MS } from './FieldApp';
import { FakeServer } from './fake.testkit';
import { JOB, JOB_ID, S, SECRET, openPage, openToday, person, posts, quantity, reply, sendButton, setHash, world } from './world.testkit';
import { W } from './words';

let server: FakeServer;
let now = 0;
const JOB_PATH = `GET /api/field/jobs/${JOB_ID}/`;

function comeBack(after: number) {
  now += after;
  return act(async () => {
    document.dispatchEvent(new Event('visibilitychange'));
    await new Promise((r) => setTimeout(r, 0));
  });
}

beforeEach(() => {
  server = new FakeServer();
  vi.stubGlobal('fetch', server.fetch);
  window.localStorage.clear();
  now = Date.UTC(2026, 11, 30, 7, 50); // 23:50 in Vancouver; never used as a day
  vi.spyOn(Date, 'now').mockImplementation(() => now);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setHash('');
});

describe('back on the page', () => {
  it('before 5 minutes: nothing is read; after 5 minutes: the job is read again', async () => {
    world(server);
    await openPage();
    expect(server.paths().filter((p) => p === JOB_PATH)).toHaveLength(1);
    await comeBack(REREAD_MS - 1000);
    expect(server.paths().filter((p) => p === JOB_PATH)).toHaveLength(1);
    await comeBack(2000);
    expect(server.paths().filter((p) => p === JOB_PATH)).toHaveLength(2);
  });

  it('the list of jobs is read again when no job is open', async () => {
    const second = { ...S.jobs.body.jobs[0], id: '00000000-0000-4000-8000-000000000009', job_number: '26-009', site_address: '9 Elm St' };
    world(server).on('GET', '/api/field/jobs/', { status: 200, body: { ...S.jobs.body, jobs: [...S.jobs.body.jobs, second] } });
    setHash(`#${SECRET}`);
    render(<FieldApp />);
    expect(await screen.findByRole('heading', { name: W.myJobs })).toBeInTheDocument();
    const lists = () => server.paths().filter((p) => p === 'GET /api/field/jobs/').length;
    expect(lists()).toBe(1);
    await comeBack(REREAD_MS + 1);
    expect(lists()).toBe(2);
  });
});

describe('the day changes while he types', () => {
  async function typing() {
    world(server);
    const { user } = await openPage();
    await openToday(user);
    await user.type(person('Dave Miller'), '8');
    await user.type(quantity('Slab on grade'), '10');
    return user;
  }

  it('at midnight: today is said anew, the report keeps its day (00:00 to 03:59 offers yesterday)', async () => {
    const user = await typing();
    server.on('GET', `/api/field/jobs/${JOB_ID}/`, { status: 200, body: { ...JOB, today: '2026-12-30', offer_day: '2026-12-29' } });
    await comeBack(REREAD_MS + 1);
    expect(await screen.findByText('Wednesday 30 December')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Tuesday 29 December' })).toBeInTheDocument();
    expect(screen.queryByText(W.reportFor('Tuesday 29 December'))).toBeNull();
    expect(person('Dave Miller')).toHaveValue('8');
    expect(quantity('Slab on grade')).toHaveValue('10');
    server.on('POST', '/api/field/reports/', reply('stored_201'));
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    expect(posts(server)[0].day).toBe('2026-12-29');
  });

  it('at 4:00: a new day is offered; the line says which day this report is for, the numbers stay', async () => {
    const user = await typing();
    server.on('GET', `/api/field/jobs/${JOB_ID}/`, { status: 200, body: { ...JOB, today: '2026-12-30', offer_day: '2026-12-30' } });
    await comeBack(REREAD_MS + 1);
    expect(await screen.findByText(W.reportFor('Tuesday 29 December'))).toBeInTheDocument();
    expect(person('Dave Miller')).toHaveValue('8');
    expect(quantity('Slab on grade')).toHaveValue('10');
    server.on('POST', '/api/field/reports/', reply('stored_201'));
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    expect(posts(server)[0].day).toBe('2026-12-29');
  });

  it('at 4:00, back on the job: "Today\'s report" is the new day, and yesterday\'s draft says "Not sent yet"', async () => {
    const user = await typing();
    const days = [{ day: '2026-12-30', state: 'missing', reports: [] }, ...JOB.days];
    server.on('GET', `/api/field/jobs/${JOB_ID}/`, { status: 200, body: { ...JOB, today: '2026-12-30', offer_day: '2026-12-30', days } });
    await comeBack(REREAD_MS + 1);
    await user.click(screen.getByRole('button', { name: W.back }));
    expect(await screen.findByRole('button', { name: `${W.todaysReport} ${W.missing}` })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Tuesday 29 December ${W.notSentYet}` })).toBeInTheDocument();
  });

  it('a link cancelled while he types: "This link no longer works", the typed report stays readable', async () => {
    await typing();
    server.on('GET', `/api/field/jobs/${JOB_ID}/`, reply('one_answer'));
    await comeBack(REREAD_MS + 1);
    expect(await screen.findByText(W.linkGone)).toBeInTheDocument();
    expect(person('Dave Miller')).toHaveValue('8');
    expect(person('Dave Miller')).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: W.send })).toBeNull();
  });
});

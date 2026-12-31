// CON-6R commit 3 (AM-556 C 2): the foreman's link by e-mail. At his name
// "E-mail the link" (when he has an address), "Copy link", on a phone "Text the
// link", "More"; after it "E-mailed to Dave."; after Copy link "Link copied.
// Paste it into a message to Dave."; the line "Send Dave the link" of "Needs
// you today": "E-mail the link" when he has an address, else "Copy link". The
// server's refusals in its words; the link (a canary on the server) in no
// storage, address, attribute, console line, error report or text after the press.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, DROPPED, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));
const sentry = vi.hoisted(() => ({ captureException: vi.fn(), captureMessage: vi.fn(), addBreadcrumb: vi.fn() }));
vi.mock('@sentry/react', async (orig) => ({ ...(await orig<object>()), ...sentry }));

let w: JobWired;
let maple: ReturnType<typeof seedMapleJob>;
const CLIENT = 'c11e0000-0000-4000-8000-0000000000cc';
const CANARY = 'CANARYsecret0123456789';
let texts: string[];

beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireJobs(mock, () => h.org.activeOrgId);
  maple = seedMapleJob(w, 'org-1');
  w.cs.today = '2026-12-29';
  w.es.of('org-1').clients.push({ id: CLIENT, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
  texts = [];
  // A clipboard that takes writeText (no ClipboardItem): what it was given is kept.
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async (t: string) => void texts.push(t)) }, configurable: true });
  (window as unknown as { ClipboardItem?: unknown }).ClipboardItem = undefined;
  Object.values(sentry).forEach((f) => f.mockReset());
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

const settle = (ms = 40) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const accept = (over: Record<string, unknown> = {}): StubJob => {
  const est = maple.e;
  const res = w.js.accept(est.id, {
    version_no: est.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
    start_date: '2026-12-29', crew_id: maple.crew!.id, foreman_id: maple.dave!.id, superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id, ...over,
  });
  expect(res.status).toBe(201);
  return w.js.of('org-1').jobs.at(-1)!;
};
const openCrewRow = async (job: StubJob) => {
  const view = renderJobs({ path: `/accounting/projects/${job.project.id}` });
  await findJobHeading(job.job_number);
  openRow("Crew and foreman's link");
  await settle();
  return view;
};
const foremanBox = () => screen.getByText('Foreman', { selector: 'dt' }).parentElement as HTMLElement;
const linkGroup = () => within(foremanBox()).getByRole('group', { name: 'Link for daily reports' });
const press = (name: string) => fireEvent.click(within(foremanBox()).getByRole('button', { name }));
const linkCalls = () => w.sent().filter((s) => s.includes('/link/'));
const emailUrl = () => `/construction/persons/${maple.dave!.id}/link/email/`;
const emailPosts = () => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith('/link/email/'));
const dave = () => maple.o.persons.find((p) => p.id === maple.dave!.id)!;
const needs = () => screen.queryByRole('heading', { level: 2, name: 'Needs you today' })?.closest('section') as HTMLElement | null;

describe('at his name', () => {
  it('"E-mail the link" first when he has an address; nothing asked before a press; the server sends it: "E-mailed to Dave."', async () => {
    const job = accept();
    await openCrewRow(job);
    expect(within(linkGroup()).getAllByRole('button').map((b) => b.textContent)).toEqual(['E-mail the link', 'Copy link', 'Text the link', 'More']);
    expect(linkCalls()).toEqual([]);
    press('E-mail the link');
    expect(await within(foremanBox()).findByRole('status')).toHaveTextContent(/^E-mailed to Dave\.$/);
    expect(linkCalls()).toEqual([`POST ${emailUrl()}`]);
    expect(emailPosts()[0].body).toEqual({});
    expect(w.rs.mails.map((m) => m.to)).toEqual(['foreman.canary@maple.example']);
    expect(texts).toEqual([]);
  });

  it('no address: no "E-mail the link"; Copy link says "Link copied. Paste it into a message to Dave."', async () => {
    dave().email = '';
    const job = accept();
    await openCrewRow(job);
    expect(within(linkGroup()).getAllByRole('button').map((b) => b.textContent)).toEqual(['Copy link', 'Text the link', 'More']);
    press('Copy link');
    expect(await within(foremanBox()).findByRole('status')).toHaveTextContent(/^Link copied\. Paste it into a message to Dave\.$/);
    expect(texts).toHaveLength(1);
  });

  it("the server's refusals in its words: no address any more, not switched on, too many; a lost answer", async () => {
    const job = accept();
    await openCrewRow(job);
    dave().email = ''; // taken away in Settings after the page was read
    press('E-mail the link');
    expect(await within(foremanBox()).findByRole('alert')).toHaveTextContent('Dave Miller has no e-mail address. Add it in Settings, Construction.');
    dave().email = 'foreman.canary@maple.example';
    w.rs.linksOn = false;
    press('E-mail the link');
    await waitFor(() => expect(within(foremanBox()).getByRole('alert')).toHaveTextContent("The foreman's link is not switched on yet."));
    w.rs.linksOn = true;
    w.answerNext('POST', (u) => u.endsWith('/link/email/'), { status: 429, data: { detail: 'Request was throttled. Expected available in 3600 seconds.' } } as never);
    press('E-mail the link');
    // CON-6S (AM-560 2, F-R1): the app's words; a wait of an hour, not more, is the user's limit.
    await waitFor(() => expect(within(foremanBox()).getByRole('alert')).toHaveTextContent('Too many e-mails in one hour. Try again later.'));
    w.answerNext('POST', (u) => u.endsWith('/link/email/'), DROPPED);
    press('E-mail the link');
    await waitFor(() => expect(within(foremanBox()).getByRole('alert')).toHaveTextContent('Could not reach the server. Try again.'));
    expect(w.rs.mails).toEqual([]);
  });

  it('two presses at once: one e-mail asked', async () => {
    const job = accept();
    await openCrewRow(job);
    press('E-mail the link');
    press('E-mail the link');
    await within(foremanBox()).findByRole('status');
    expect(emailPosts()).toHaveLength(1);
  });

  it('the canary: after the press, in no storage, address, title, attribute, console line, error report, request address or text', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m));
    w.rs.secrets.push(CANARY);
    const job = accept();
    await openCrewRow(job);
    press('E-mail the link');
    await within(foremanBox()).findByRole('status');
    expect(w.rs.mails[0].link).toContain(CANARY); // the server made it and mailed it
    const found: string[] = [];
    const look = (where: string, text: string) => text.includes('CANARY') && found.push(where);
    for (let i = 0; i < localStorage.length; i += 1) look('localStorage', `${localStorage.key(i)}=${localStorage.getItem(localStorage.key(i)!)}`);
    for (let i = 0; i < sessionStorage.length; i += 1) look('sessionStorage', `${sessionStorage.key(i)}=${sessionStorage.getItem(sessionStorage.key(i)!)}`);
    look('address', screen.getByTestId('location').textContent ?? '');
    look('window address', window.location.href);
    look('title', document.title);
    for (const el of Array.from(document.querySelectorAll('*'))) for (const a of Array.from(el.attributes)) look(`attribute ${a.name}`, a.value);
    for (const el of Array.from(document.querySelectorAll('input, textarea'))) look('field', (el as HTMLInputElement).value);
    for (const s of spies) for (const call of s.mock.calls) look('console', call.map(String).join(' '));
    for (const f of Object.values(sentry)) for (const call of f.mock.calls) look('error report', JSON.stringify(call));
    for (const s of w.sent()) look('request address', s);
    look('clipboard', texts.join(' '));
    look('text', document.body.textContent ?? '');
    expect(found).toEqual([]);
  });
});

describe('"Send Dave the link" in "Needs you today"', () => {
  it('he has an address: "E-mail the link"; the press asks the e-mail only; "E-mailed to Dave."', async () => {
    const job = accept();
    w.js.foremanLink = 'none';
    renderJobs({ path: `/accounting/projects/${job.project.id}` });
    await findJobHeading(job.job_number);
    await settle();
    const lines = within(needs()!).getAllByRole('listitem').map((li) => li.textContent);
    expect(lines).toContain('Send Dave the linkE-mail the link');
    fireEvent.click(within(needs()!).getByRole('button', { name: 'E-mail the link' }));
    expect(await within(needs()!).findByRole('status')).toHaveTextContent(/^E-mailed to Dave\.$/);
    expect(linkCalls()).toEqual([`POST ${emailUrl()}`]);
  });

  it('no address: "Copy link"; "Link copied. Paste it into a message to Dave."', async () => {
    dave().email = '';
    const job = accept();
    w.js.foremanLink = 'new';
    renderJobs({ path: `/accounting/projects/${job.project.id}` });
    await findJobHeading(job.job_number);
    await settle();
    expect(within(needs()!).getAllByRole('listitem').map((li) => li.textContent)).toContain('Send Dave the linkCopy link');
    fireEvent.click(within(needs()!).getByRole('button', { name: 'Copy link' }));
    expect(await within(needs()!).findByRole('status')).toHaveTextContent(/^Link copied\. Paste it into a message to Dave\.$/);
    expect(emailPosts()).toEqual([]);
  });
});

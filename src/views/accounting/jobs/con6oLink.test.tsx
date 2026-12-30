// CON-6O commit 2 — the foreman's link (AM-542 D 5): DENY first (nothing
// asked before a press; a closed job has none); Copy link (no link yet: made);
// Safari's clipboard after a wait (the write starts in the press); a refused
// clipboard (the link in a field); no ClipboardItem; the canary never in
// storage, an address, a title, an attribute, a console line or an error
// report; 503; New link and Stop asked first; Text the link; refusals; a lost
// answer; another business chosen while it loads; two presses.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, DROPPED, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';
import { constructionOrg } from '@/test/estimatesHarness';
import { LINK_ADDRESS } from '@/test/reportsStub';
import { smsDoor } from '@/hooks/useForemanLink';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));
const sentry = vi.hoisted(() => ({ captureException: vi.fn(), captureMessage: vi.fn(), addBreadcrumb: vi.fn() }));
vi.mock('@sentry/react', async (orig) => ({ ...(await orig<object>()), ...sentry }));

let w: JobWired;
let maple: ReturnType<typeof seedMapleJob>;
const CLIENT = 'c11e0000-0000-4000-8000-0000000000cc';
const CANARY = 'CANARYsecret0123456789';

// A clipboard as Safari has it: write([ClipboardItem]) works when it starts in
// the press; writeText after a wait is refused. Each test may change it.
type Clip = { write: ReturnType<typeof vi.fn>; writeText: ReturnType<typeof vi.fn>; texts: string[]; order: string[] };
let clip: Clip;
class FakeItem {
  constructor(public items: Record<string, Promise<Blob>>) {}
}
const install = (opts: { item?: boolean; write?: 'ok' | 'refuse'; writeText?: 'ok' | 'refuse' } = {}) => {
  const texts: string[] = [];
  const order: string[] = [];
  const c: Clip = {
    texts,
    order,
    write: vi.fn(async (items: FakeItem[]) => {
      order.push(`write@${w.sent().filter((s) => s.includes('/link/')).length}`);
      if (opts.write === 'refuse') throw new Error('NotAllowedError');
      const blob = await items[0].items['text/plain'];
      texts.push(
        await new Promise<string>((ok) => {
          const reader = new FileReader();
          reader.onload = () => ok(String(reader.result));
          reader.readAsText(blob);
        }),
      );
    }),
    writeText: vi.fn(async (t: string) => {
      if ((opts.writeText ?? 'refuse') === 'refuse') throw new Error('NotAllowedError');
      texts.push(t);
    }),
  };
  Object.defineProperty(navigator, 'clipboard', { value: c, configurable: true });
  (window as unknown as { ClipboardItem?: unknown }).ClipboardItem = opts.item === false ? undefined : FakeItem;
  clip = c;
};

beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireJobs(mock, () => h.org.activeOrgId);
  maple = seedMapleJob(w, 'org-1');
  w.cs.today = '2026-12-29';
  w.es.of('org-1').clients.push({ id: CLIENT, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
  install();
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
    start_date: '2026-12-01', crew_id: maple.crew!.id, foreman_id: maple.dave!.id, superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id, ...over,
  });
  expect(res.status).toBe(201);
  return w.js.of('org-1').jobs.at(-1)!;
};
const openProject = async (job: StubJob) => {
  const view = renderJobs({ path: `/accounting/projects/${job.project.id}` });
  await findJobHeading(job.job_number);
  openRow("Crew and foreman's link"); // CON-7U: the part stands in this row
  await settle();
  return view;
};
const foremanBox = () => screen.getByText('Foreman', { selector: 'dt' }).parentElement as HTMLElement;
const press = (name: string) => fireEvent.click(within(foremanBox()).getByRole('button', { name }));
const linkCalls = () => w.sent().filter((s) => s.includes('/link/'));
const daveLink = () => `/construction/persons/${maple.dave!.id}/link/`;

describe('DENY: nothing asked before a press', () => {
  it('the page, the More menu: no request of the link', async () => {
    const job = accept();
    await openProject(job);
    expect(within(foremanBox()).getByText('Dave Miller')).toBeTruthy();
    press('More');
    expect(within(foremanBox()).getByRole('button', { name: 'New link' })).toBeTruthy();
    await settle();
    expect(linkCalls()).toEqual([]);
  });

  it('a closed job: no link controls', async () => {
    const job = accept();
    job.status = 'closed';
    job.closed_on = '2026-12-22';
    job.close_reason = 'finished';
    job.closed_at = w.js.now;
    await openProject(job);
    expect(within(foremanBox()).queryByRole('button', { name: 'Copy link' })).toBeNull();
  });
});

describe('Copy link', () => {
  it('no link yet: shown? 404 — then made; the clipboard gets it; "Link copied."', async () => {
    const job = accept();
    w.rs.secrets.push(CANARY);
    await openProject(job);
    press('Copy link');
    expect(await within(foremanBox()).findByRole('status')).toHaveTextContent(/^Link copied\. Paste it into a message to Dave\.$/); // CON-6R (AM-556 C 2)
    expect(linkCalls()).toEqual([`GET ${daveLink()}`, `POST ${daveLink()}`]);
    expect(clip.texts).toEqual([`${LINK_ADDRESS}#${CANARY}`]);
    // Again: the live link is shown again, nothing made.
    press('Copy link');
    await waitFor(() => expect(clip.texts).toHaveLength(2));
    expect(linkCalls()).toEqual([`GET ${daveLink()}`, `POST ${daveLink()}`, `GET ${daveLink()}`]);
    expect(clip.texts[1]).toBe(clip.texts[0]);
  });

  it("Safari's clipboard after a wait: the write starts in the press, before any answer; the text follows", async () => {
    const job = accept();
    w.rs.secrets.push(CANARY);
    await openProject(job);
    const release = w.holdNext('GET', (u) => u.endsWith('/link/'));
    press('Copy link');
    // The write started in the press, before the request was even sent.
    expect(clip.write).toHaveBeenCalledTimes(1);
    expect(clip.order).toEqual(['write@0']);
    expect(linkCalls()).toEqual([`GET ${daveLink()}`]);
    await settle();
    expect(clip.texts).toEqual([]);
    release();
    expect(await within(foremanBox()).findByRole('status')).toHaveTextContent(/^Link copied\. Paste it into a message to Dave\.$/); // CON-6R (AM-556 C 2)
    expect(clip.texts).toEqual([`${LINK_ADDRESS}#${CANARY}`]);
    expect(clip.writeText).not.toHaveBeenCalled();
  });

  it('a browser without ClipboardItem: the text written when it comes', async () => {
    install({ item: false, writeText: 'ok' });
    const job = accept();
    await openProject(job);
    press('Copy link');
    expect(await within(foremanBox()).findByRole('status')).toHaveTextContent(/^Link copied\. Paste it into a message to Dave\.$/); // CON-6R (AM-556 C 2)
    expect(clip.write).not.toHaveBeenCalled();
    expect(clip.texts[0]).toMatch(new RegExp(`^${LINK_ADDRESS}#`));
  });

  it('a clipboard refused: the link stands in a field to copy by hand', async () => {
    install({ write: 'refuse', writeText: 'refuse' });
    const job = accept();
    w.rs.secrets.push(CANARY);
    await openProject(job);
    press('Copy link');
    expect(await within(foremanBox()).findByRole('status')).toHaveTextContent('Copy the link from this field.');
    const field = within(foremanBox()).getByRole('textbox', { name: "The foreman's link" }) as HTMLInputElement;
    expect(field.value).toBe(`${LINK_ADDRESS}#${CANARY}`);
    expect(field.readOnly).toBe(true);
    await waitFor(() => expect(document.activeElement).toBe(field));
  });

  it('the canary: never in storage, an address, a title, an attribute, a console line or an error report', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m));
    install({ write: 'refuse', writeText: 'refuse' });
    const job = accept();
    w.rs.secrets.push(CANARY, CANARY.replace('0', '9'));
    await openProject(job);
    press('Copy link');
    await within(foremanBox()).findByRole('textbox', { name: "The foreman's link" });
    press('More');
    press('New link');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'New link' }));
    await waitFor(() => expect(within(foremanBox()).getByRole('textbox', { name: "The foreman's link" })).toHaveValue(`${LINK_ADDRESS}#${CANARY.replace('0', '9')}`));
    const found: string[] = [];
    const look = (where: string, text: string) => text.includes('CANARY') && found.push(where);
    for (let i = 0; i < localStorage.length; i += 1) look('localStorage', `${localStorage.key(i)}=${localStorage.getItem(localStorage.key(i)!)}`);
    for (let i = 0; i < sessionStorage.length; i += 1) look('sessionStorage', `${sessionStorage.key(i)}=${sessionStorage.getItem(sessionStorage.key(i)!)}`);
    look('address', screen.getByTestId('location').textContent ?? '');
    look('window address', window.location.href);
    look('title', document.title);
    // The one place it may stand: the value of the field to copy by hand.
    const field = within(foremanBox()).getByRole('textbox', { name: "The foreman's link" });
    for (const el of Array.from(document.querySelectorAll('*'))) for (const a of Array.from(el.attributes)) if (!(el === field && a.name === 'value')) look(`attribute ${a.name}`, a.value);
    for (const s of spies) for (const call of s.mock.calls) look('console', call.map(String).join(' '));
    for (const f of Object.values(sentry)) for (const call of f.mock.calls) look('error report', JSON.stringify(call));
    for (const s of w.sent()) look('request address', s);
    expect(found).toEqual([]);
    // The link only travels in the answers' bodies, and stands in the field's value.
    expect(document.body.textContent).not.toContain('CANARY');
  });

  it('503 links_not_configured: "The foreman\'s link is not switched on yet."', async () => {
    const job = accept();
    w.rs.linksOn = false;
    await openProject(job);
    press('Copy link');
    expect(await within(foremanBox()).findByRole('alert')).toHaveTextContent("The foreman's link is not switched on yet.");
    expect(clip.texts).toEqual([]);
  });

  it('a person no longer active: the server\'s words; a lost answer: "Could not reach the server. Try again."', async () => {
    const job = accept();
    maple.o.persons.find((p) => p.id === maple.dave!.id)!.active = false;
    await openProject(job);
    press('Copy link');
    expect(await within(foremanBox()).findByRole('alert')).toHaveTextContent('This person is not active. Only an active person gets a link.');
    w.answerNext('GET', (u) => u.endsWith('/link/'), DROPPED);
    press('Copy link');
    await waitFor(() => expect(within(foremanBox()).getByRole('alert')).toHaveTextContent('Could not reach the server. Try again.'));
    expect(clip.texts).toEqual([]);
  });

  it('two presses: one request', async () => {
    const job = accept();
    await openProject(job);
    const release = w.holdNext('GET', (u) => u.endsWith('/link/'));
    press('Copy link');
    press('Copy link');
    await settle();
    expect(linkCalls()).toHaveLength(1);
    release();
    await within(foremanBox()).findByRole('status');
    expect(linkCalls()).toEqual([`GET ${daveLink()}`, `POST ${daveLink()}`]);
  });

  it('another business chosen while the link loads: silence, nothing copied', async () => {
    w.cs.orgs['org-2'] = constructionOrg();
    const job = accept();
    const view = await openProject(job);
    const release = w.holdNext('GET', (u) => u.endsWith('/link/'));
    press('Copy link');
    await settle();
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle(60);
    expect(screen.getByText('This project is in the business you had open before.')).toBeTruthy();
    expect(clip.texts).toEqual([]);
    expect(linkCalls()).toHaveLength(1);
  });
});

describe('New link and Stop this link: asked first', () => {
  it('New link: "Dave\'s old link will stop working."; Cancel sends nothing; New link makes and copies a new one', async () => {
    const job = accept();
    w.rs.secrets.push('first00000000000000000', 'second0000000000000000');
    await openProject(job);
    press('Copy link');
    await within(foremanBox()).findByRole('status');
    press('More');
    press('New link');
    let dialog = screen.getByRole('dialog', { name: 'Make a new link?' });
    expect(within(dialog).getByText("Dave's old link will stop working.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(linkCalls()).toHaveLength(2);
    press('New link');
    dialog = screen.getByRole('dialog', { name: 'Make a new link?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'New link' }));
    expect(await within(foremanBox()).findByText('New link copied. The old one no longer works.')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(linkCalls().slice(2)).toEqual([`POST ${daveLink()}`]);
    expect(clip.texts).toEqual([`${LINK_ADDRESS}#first00000000000000000`, `${LINK_ADDRESS}#second0000000000000000`]);
    expect(w.rs.of('org-1').links.filter((l) => !l.cancelled)).toHaveLength(1);
  });

  it('Stop this link: "Dave\'s link will stop working."; Cancel sends nothing; Stop cancels it; again: the server\'s words', async () => {
    const job = accept();
    await openProject(job);
    press('Copy link');
    await within(foremanBox()).findByRole('status');
    press('More');
    press('Stop this link');
    let dialog = screen.getByRole('dialog', { name: 'Stop this link?' });
    expect(within(dialog).getByText("Dave's link will stop working.")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(linkCalls().filter((s) => s.startsWith('DELETE'))).toEqual([]);
    press('Stop this link');
    dialog = screen.getByRole('dialog', { name: 'Stop this link?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Stop this link' }));
    expect(await within(foremanBox()).findByText('The link is stopped.')).toBeTruthy();
    expect(linkCalls().filter((s) => s.startsWith('DELETE'))).toEqual([`DELETE ${daveLink()}`]);
    expect(w.rs.of('org-1').links.every((l) => l.cancelled)).toBe(true);
    press('Stop this link');
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Stop this link' }));
    expect(await within(foremanBox()).findByRole('alert')).toHaveTextContent('This person has no link.');
  });
});

describe('Text the link (a phone)', () => {
  it('the messages app with his number and the words; the link in no address of ours', async () => {
    const open = vi.spyOn(smsDoor, 'open').mockImplementation(() => {});
    const job = accept();
    w.rs.secrets.push(CANARY);
    await openProject(job);
    expect(within(foremanBox()).getByRole('button', { name: 'Text the link' }).className).toContain('md:hidden');
    press('Text the link');
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    const url = open.mock.calls[0][0];
    expect(url.startsWith('sms:+16045550177?&body=')).toBe(true);
    expect(decodeURIComponent(url.split('&body=')[1])).toBe(`Hi Dave, here is your link for daily reports: ${LINK_ADDRESS}#${CANARY}`);
    expect(screen.getByTestId('location').textContent).not.toContain('CANARY');
  });
});

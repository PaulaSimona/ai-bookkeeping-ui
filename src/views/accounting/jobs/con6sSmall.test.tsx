// CON-6S commit 2 (AM-560 2 to 6). 2: a 429 of "E-mail the link" in the app's
// own words, the person's day told apart from the user's hour by the wait.
// 3: "Make the draft" right after typing makes the draft the first time, with
// the mouse, a finger and Enter: the press does not take the focus from the
// field, so nothing above the button moves between the press and the release;
// the number sent is the number read and shown. 4: worked → no work, or back,
// is one line in "What changed". 5: F-R2 (the office compares the pair too),
// F-R4 (the office splits an old total only by the people with hours; the
// split-only line). 6: after the refusal of a second window, the rows are
// grouped by the new answer.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, LOST, openRow, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';
import { seedPerson } from '@/test/constructionStub';
import { PI_WORDS } from '@/test/invoicesStub';
import type { Report } from '@/hooks/useDailyReports';
import { changes } from './ReportView';
import * as T from './texts';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: JobWired;
let maple: ReturnType<typeof seedMapleJob>;
const CLIENT = 'c11e0000-0000-4000-8000-0000000000cc';
const TZ = process.env.TZ;

beforeEach(() => {
  process.env.TZ = 'UTC';
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireJobs(mock, () => h.org.activeOrgId);
  maple = seedMapleJob(w, 'org-1');
  w.cs.today = '2026-12-30';
  w.es.of('org-1').clients.push({ id: CLIENT, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
});
afterEach(() => {
  process.env.TZ = TZ;
  vi.restoreAllMocks();
});

const settle = (ms = 60) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const quiet = () => settle(470);
const accept = (start = '2026-12-28'): StubJob => {
  const est = maple.e;
  const res = w.js.accept(est.id, {
    version_no: est.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
    start_date: start, crew_id: maple.crew!.id, foreman_id: maple.dave!.id, superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id,
  });
  expect(res.status).toBe(201);
  w.js.foremanLink = 'used';
  return w.js.of('org-1').jobs.at(-1)!;
};

// ── 2. F-R1: a 429 of "E-mail the link" ─────────────────────────────────────
describe('AM-560 2 (F-R1): "E-mail the link" refused for too many', () => {
  const DAY = 'You e-mailed this link 5 times today. Try again tomorrow, or press Copy link.';
  const HOUR = 'Too many e-mails in one hour. Try again later.';
  const foremanBox = () => screen.getByText('Foreman', { selector: 'dt' }).parentElement as HTMLElement;
  const press = () => fireEvent.click(within(foremanBox()).getByRole('button', { name: 'E-mail the link' }));
  const openCrewRow = async () => {
    const job = accept('2026-12-29');
    renderJobs({ path: `/accounting/projects/${job.project.id}` });
    await findJobHeading(job.job_number);
    openRow("Crew and foreman's link");
    await settle(40);
  };

  it('the sixth for one person in a day: the day\'s words; "Copy link" still there; no raw words of the server', async () => {
    await openCrewRow();
    for (let k = 1; k <= 5; k++) {
      press();
      await waitFor(() => expect(w.rs.mails).toHaveLength(k));
      await within(foremanBox()).findByText('E-mailed to Dave.');
    }
    press();
    expect(await within(foremanBox()).findByRole('alert')).toHaveTextContent(DAY);
    expect(foremanBox().textContent).not.toMatch(/throttled|seconds/i);
    expect(within(foremanBox()).getByRole('button', { name: 'Copy link' })).toBeTruthy();
    expect(w.rs.mails).toHaveLength(5);
  });

  it.each([
    ['a wait of 86389 seconds (the day)', DAY, { detail: 'Request was throttled. Expected available in 86389 seconds.' }, {}],
    ['a wait of 3601 seconds', DAY, { detail: 'Request was throttled. Expected available in 3601 seconds.' }, {}],
    ['a wait of exactly an hour', HOUR, { detail: 'Request was throttled. Expected available in 3600 seconds.' }, {}],
    ['a wait of 1789 seconds (the hour)', HOUR, { detail: 'Request was throttled. Expected available in 1789 seconds.' }, {}],
    ['a wait of 1 second', HOUR, { detail: 'Request was throttled. Expected available in 1 second.' }, {}],
    ['the wait in the Retry-After header (the day)', DAY, { detail: 'Request was throttled.' }, { 'retry-after': '80000' }],
    ['the header before the words', DAY, { detail: 'Request was throttled. Expected available in 60 seconds.' }, { 'retry-after': '80000' }],
    ['no wait to read', HOUR, { detail: 'Request was throttled.' }, {}],
  ])('%s: "%s"', async (_what, words, data, headers) => {
    await openCrewRow();
    w.answerNext('POST', (u) => u.endsWith('/link/email/'), { status: 429, data, headers } as never);
    press();
    expect(await within(foremanBox()).findByRole('alert')).toHaveTextContent(words);
  });
});

// ── 3. The first press on "Make the draft" ──────────────────────────────────
describe('AM-560 3: "Make the draft" right after typing makes the draft the first time', () => {
  const field = (description: string) => screen.getByLabelText(`${description}: This invoice`) as HTMLInputElement;
  const makeButton = () => screen.getByRole('button', { name: 'Make the draft' });
  const posts = (job: StubJob) => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith(`/jobs/${job.id}/progress-invoice/`));
  const where = () => screen.getByTestId('location').textContent;
  // Nothing reported: every item stands open until one is typed into and left.
  const openNothingReported = async () => {
    const job = accept();
    renderJobs({ path: `/accounting/projects/${job.project.id}?invoice=new` });
    await screen.findByRole('heading', { level: 1, name: /^Progress invoice for / });
    await screen.findByRole('button', { name: 'Make the draft' });
    const user = userEvent.setup();
    const description = String(job.items[0].description);
    await user.type(field(description), '2,5');
    await quiet();
    return { job, user, description };
  };
  // What stands on the page at the moment the click lands on the button.
  const atClick = () => {
    const seen: { folded: boolean; rows: number; focus: string | null }[] = [];
    const watch = () =>
      seen.push({
        folded: !!screen.queryByText(/nothing new reported$/),
        rows: screen.getAllByLabelText(/: This invoice$/).filter((f) => !f.closest('[hidden]')).length,
        focus: (document.activeElement as HTMLElement | null)?.getAttribute('aria-label') ?? document.activeElement?.id ?? null,
      });
    makeButton().addEventListener('click', watch, true);
    return seen;
  };

  it('the field keeps its focus and the rows stand where they stood: with the mouse, one press, one draft', async () => {
    const { job, user, description } = await openNothingReported();
    const rowsBefore = screen.getAllByLabelText(/: This invoice$/).filter((f) => !f.closest('[hidden]')).length;
    expect(rowsBefore).toBeGreaterThan(1);
    expect(document.activeElement).toBe(field(description));
    const fid = field(description).id;
    const seen = atClick();
    await user.pointer({ keys: '[MouseLeft>]', target: makeButton() });
    // Between the press and the release nothing above the button moved.
    expect(screen.queryByText(/nothing new reported$/)).toBeNull();
    expect(document.activeElement).toBe(field(description));
    await user.pointer({ keys: '[/MouseLeft]', target: makeButton() });
    expect(seen).toEqual([{ folded: false, rows: rowsBefore, focus: fid }]);
    await waitFor(() => expect(posts(job)).toHaveLength(1));
    const sent = (posts(job)[0].body as { quantities: { job_item_id: string; quantity: string }[] }).quantities;
    expect(sent.find((q) => q.job_item_id === String(job.items[0].id))!.quantity).toBe('2.5');
    await waitFor(() => expect(where()).toMatch(/^\/accounting\/invoices\//));
  });

  it('with a finger: the same, one tap, one draft', async () => {
    const { job, user, description } = await openNothingReported();
    const rowsBefore = screen.getAllByLabelText(/: This invoice$/).filter((f) => !f.closest('[hidden]')).length;
    const fid = field(description).id;
    const seen = atClick();
    await user.pointer([{ keys: '[TouchA>]', target: makeButton() }, { keys: '[/TouchA]', target: makeButton() }]);
    expect(seen).toEqual([{ folded: false, rows: rowsBefore, focus: fid }]);
    await waitFor(() => expect(posts(job)).toHaveLength(1));
    await waitFor(() => expect(where()).toMatch(/^\/accounting\/invoices\//));
  });

  it('with Enter in the field: one draft; the number read is the number shown and sent ("2,5" → 2.5)', async () => {
    const { job, user, description } = await openNothingReported();
    const hold = w.holdNext('POST', (u) => u.endsWith(`/jobs/${job.id}/progress-invoice/`));
    await user.keyboard('{Enter}');
    await waitFor(() => expect(posts(job)).toHaveLength(1));
    expect(field(description).value).toBe('2.5');
    expect((posts(job)[0].body as { quantities: { job_item_id: string; quantity: string }[] }).quantities.find((q) => q.job_item_id === String(job.items[0].id))!.quantity).toBe('2.5');
    hold();
    await waitFor(() => expect(where()).toMatch(/^\/accounting\/invoices\//));
    expect(posts(job)).toHaveLength(1);
  });

  it('with the mouse, the number read is shown while it is sent: "2,5" reads 2.5 in the field', async () => {
    const { job, user, description } = await openNothingReported();
    const hold = w.holdNext('POST', (u) => u.endsWith(`/jobs/${job.id}/progress-invoice/`));
    await user.click(makeButton());
    await waitFor(() => expect(posts(job)).toHaveLength(1));
    expect(field(description).value).toBe('2.5');
    hold();
    await waitFor(() => expect(where()).toMatch(/^\/accounting\/invoices\//));
  });

  it('leaving the field by itself still regroups the rows (AM-555 B 2 stands)', async () => {
    const { user } = await openNothingReported();
    await user.tab();
    expect(await screen.findByText(/nothing new reported$/)).toBeTruthy();
  });
});

// ── 4. Worked → no work, or back: one line ───────────────────────────────────
describe('AM-560 4: a day turned to no work, or back, is one line in "What changed"', () => {
  const worked = {
    id: 'r1', no_work: false, no_work_reason: null, no_work_note: '', note: 'Slab poured.',
    people: [{ person_id: 'p1', name: 'Dave Miller', hours: '8.00' }, { person_id: 'p2', name: 'Tomas Reyes', hours: '6.00' }],
    items: [{ job_item_id: 'i1', description: 'Slab on grade', quantity: '10.000', crew_hours: '14.00', workers: 2, hours_each: '7.00' }],
    machines: [{ machine_id: 'm1', name: 'Excavator', job_item_id: null, hours: '4.00' }],
  } as unknown as Report;
  const rain = { ...worked, id: 'r2', no_work: true, no_work_reason: 'weather', no_work_note: 'rain', note: '', people: [], items: [], machines: [] } as unknown as Report;
  const unit = () => 'm2';

  it('worked → no work: "Worked → No work: rain" and nothing else', () => {
    expect(changes(worked, rain, unit)).toEqual(['Worked → No work: rain']);
  });
  it('no work → worked: "No work: rain → Worked" and nothing else', () => {
    expect(changes(rain, worked, unit)).toEqual(['No work: rain → Worked']);
  });
  it('without a note, the reason as the report says it: "Worked → No work: Weather"', () => {
    expect(changes(worked, { ...rain, no_work_note: '' } as Report, unit)).toEqual(['Worked → No work: Weather']);
    expect(changes({ ...rain, no_work_reason: 'waiting', no_work_note: '' } as Report, worked, unit)).toEqual(['No work: Waiting → Worked']);
  });
  it('a worked day changed: its lines as before', () => {
    const more = { ...worked, people: [{ person_id: 'p1', name: 'Dave Miller', hours: '9.00' }, worked.people[1]] } as unknown as Report;
    expect(changes(worked, more, unit)).toEqual(['Dave Miller: 8 h → 9 h']);
  });
  // F-R4 (X7): only the split changed, the same hours.
  it('only the split changed: "Slab on grade: 2 people × 7 h → 1 person × 14 h"', () => {
    const split = { ...worked, items: [{ ...worked.items[0], workers: 1, hours_each: '14.00' }] } as unknown as Report;
    expect(changes(worked, split, unit)).toEqual(['Slab on grade: 2 people × 7 h → 1 person × 14 h']);
  });
});

describe('AM-560 4: "What changed" is still against the version after it, not the one that counts', () => {
  it('three worked versions: the first opened says 7 h → 8 h (the second), not 7 h → 9 h (the one that counts)', async () => {
    const job = accept('2026-09-01');
    const a = job.items.find((i) => i.id)!;
    const version = (hours: string, sent: string, replaces?: string) =>
      w.rs.seed('org-1', job, {
        ...(replaces ? { replaces } : {}), day: '2026-12-29', sent_at: sent, note: 'Slab.',
        people: [{ person_id: maple.dave!.id, hours }],
        items: [{ job_item_id: String(a.id), quantity: '10.000', crew_hours: hours, workers: null, hours_each: null, description: String(a.description) }],
      } as never);
    const v1 = version('7', '2026-12-29T12:01:00+00:00');
    const v2 = version('8', '2026-12-29T15:20:00+00:00', v1.id);
    version('9', '2026-12-29T22:10:00+00:00', v2.id);
    renderJobs({ path: `/accounting/projects/${job.project.id}` });
    await findJobHeading(job.job_number);
    openRow('Daily reports');
    const days = () => screen.getByRole('heading', { level: 3, name: 'Daily reports' }).closest('section') as HTMLElement;
    await waitFor(() => expect(within(days()).queryByText('Loading the daily reports…')).toBeNull());
    const row = within(days()).getAllByRole('listitem').find((li) => li.parentElement?.getAttribute('aria-labelledby') && li.textContent?.startsWith('Tuesday, Dec 29'))!;
    fireEvent.click(within(row).getAllByRole('button', { name: /^Open / })[0]);
    const report = (await screen.findByRole('heading', { level: 4, name: /^Report of / })).closest('section') as HTMLElement;
    const older = within(within(report).getByRole('heading', { level: 4, name: 'Older versions' }).parentElement as HTMLElement).getAllByRole('listitem').filter((li) => li.parentElement?.parentElement?.querySelector('h4'));
    expect(older).toHaveLength(2);
    fireEvent.click(within(older[1]).getByRole('button', { name: 'Open' }));
    const open = (await within(older[1]).findByRole('heading', { level: 5, name: 'Older version, 12:01 pm. It no longer counts.' })).closest('section') as HTMLElement;
    await waitFor(() => expect(within(open).getByRole('list', { name: 'What changed' })).toBeTruthy());
    expect(within(within(open).getByRole('list', { name: 'What changed' })).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      `${a.description}: 7 h → 8 h`,
      'Dave Miller: 7 h → 8 h',
    ]);
  });
});

// ── 5. F-R2 and F-R4 at the office form ─────────────────────────────────────
describe('AM-560 5: the office form', () => {
  const days = () => screen.getByRole('heading', { level: 3, name: 'Daily reports' }).closest('section') as HTMLElement;
  const dayRow = (text: string) => within(days()).getAllByRole('listitem').find((li) => li.parentElement?.getAttribute('aria-labelledby') && li.textContent?.startsWith(text))!;
  const form = () => screen.getByRole('form') as HTMLElement;
  const type = (label: string | RegExp, value: string, scope: HTMLElement = form()) => fireEvent.change(within(scope).getByLabelText(label), { target: { value } });
  const save = () => fireEvent.click(within(form()).getByRole('button', { name: 'Save' }));
  const posts = () => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith('/construction/reports/'));
  const itemCard = (description: string) => within(form()).getAllByText(description).map((p) => p.parentElement as HTMLElement).find((d) => d.className.includes('rounded-lg'))!;
  const val = (card: HTMLElement, label: string) => (within(card).getByLabelText(label) as HTMLInputElement).value;
  const openProject = async (job: StubJob) => {
    renderJobs({ path: `/accounting/projects/${job.project.id}` });
    await findJobHeading(job.job_number);
    openRow('Daily reports');
    await waitFor(() => expect(within(days()).queryByText('Loading the daily reports…')).toBeNull());
  };
  const crewOfThree = () => {
    const tomas = seedPerson(maple.o, { full_name: 'Tomas Reyes' });
    const ben = seedPerson(maple.o, { full_name: 'Ben Clarke' });
    [tomas, ben].forEach((p, i) =>
      maple.o.members.push({ id: `mem0000${i}`, crew: maple.crew!.id, person_id: p.id, role: i ? 'labourer' : 'operator', role_label: '', position: i + 1, active_from: '2026-03-02', active_to: null } as never),
    );
    return { tomas, ben };
  };

  it('F-R2: an answer lost, the split changed with the same total (8 × 4 → 4 × 8), Save again: "Your first numbers arrived." is asked', async () => {
    const job = accept('2026-12-01');
    w.cs.today = '2026-12-29';
    await openProject(job);
    fireEvent.click(within(dayRow('Monday, Dec 28')).getByRole('button', { name: /^Fill in / }));
    await screen.findByRole('form', { name: /^Fill in Monday, Dec 28/ });
    await waitFor(() => expect(within(form()).getByLabelText('Dave Miller')).toBeTruthy());
    const a = job.items.filter((i) => i.id)[0];
    const card = itemCard(String(a.description));
    type('Dave Miller', '8');
    type(`Quantity (${a.unit})`, '12', card);
    type('People', '8', card);
    type('Hours each', '4', card);
    w.answerNext('POST', (u) => u.endsWith('/construction/reports/'), LOST);
    save();
    await within(form()).findByText(/No answer from the server/);
    type('People', '4', card);
    type('Hours each', '8', card);
    save();
    const q = await within(form()).findByRole('alert');
    expect(q).toHaveTextContent('Your first numbers arrived.');
    expect(posts()).toHaveLength(2);
    expect((posts()[1].body as { client_key: string }).client_key).toBe((posts()[0].body as { client_key: string }).client_key);
  });

  it('F-R2: the same pair arrives again: "Saved.", nothing asked', async () => {
    const job = accept('2026-12-01');
    w.cs.today = '2026-12-29';
    await openProject(job);
    fireEvent.click(within(dayRow('Monday, Dec 28')).getByRole('button', { name: /^Fill in / }));
    await screen.findByRole('form', { name: /^Fill in Monday, Dec 28/ });
    await waitFor(() => expect(within(form()).getByLabelText('Dave Miller')).toBeTruthy());
    const a = job.items.filter((i) => i.id)[0];
    const card = itemCard(String(a.description));
    type('Dave Miller', '8');
    type(`Quantity (${a.unit})`, '12', card);
    type('People', '8', card);
    type('Hours each', '4', card);
    w.answerNext('POST', (u) => u.endsWith('/construction/reports/'), LOST);
    save();
    await within(form()).findByText(/No answer from the server/);
    save();
    expect(await within(days()).findByRole('status')).toHaveTextContent('Saved.');
  });

  it('F-R4 (X5): an old total is split only by the people with hours: 16 h, Dave 8, Tomas 8, Ben 0 → 2 × 8', async () => {
    const job = accept('2026-12-01');
    w.cs.today = '2026-12-29';
    const { tomas, ben } = crewOfThree();
    const [a, b] = job.items.filter((i) => i.id);
    // Two items, so the total is split (one item alone would hold all the hours, its fields empty).
    w.rs.seed('org-1', job, {
      day: '2026-12-28',
      people: [{ person_id: maple.dave!.id, hours: '8' }, { person_id: tomas.id, hours: '8' }, { person_id: ben.id, hours: '0' }],
      items: [{ job_item_id: String(a.id), quantity: '10.000', crew_hours: '16.00' }, { job_item_id: String(b.id), quantity: '2.000', crew_hours: '0.00' }],
    } as never);
    await openProject(job);
    fireEvent.click(within(dayRow('Monday, Dec 28')).getByRole('button', { name: /^Correct / }));
    await screen.findByRole('form', { name: /^Correct the report of Monday, Dec 28/ });
    await waitFor(() => expect(within(form()).getByLabelText('Dave Miller')).toBeTruthy());
    const card = itemCard(String(a.description));
    expect([val(card, 'People'), val(card, 'Hours each')]).toEqual(['2', '8']);
    expect(within(card).getByText('Total 16 h')).toBeTruthy();
  });
});

// ── 6. After the refusal of a second window: grouped by the new answer ─────
describe('AM-560 6: after "Another invoice of this job was made meanwhile", the rows are grouped by the new answer', () => {
  it('an item the other window billed to its end moves from "nothing new reported" to "fully invoiced"', async () => {
    const job = accept();
    const item = (k: number) => String(job.items[k].id);
    w.rs.seed('org-1', job, { day: '2026-12-28', items: [{ job_item_id: item(0), quantity: '40', crew_hours: '8' }], people: [{ person_id: maple.dave!.id, hours: '8' }] });
    w.rs.seed('org-1', job, { day: '2026-12-29', items: [{ job_item_id: item(1), quantity: '90', crew_hours: '8' }], people: [{ person_id: maple.dave!.id, hours: '8' }] });
    renderJobs({ path: `/accounting/projects/${job.project.id}?invoice=new` });
    await screen.findByRole('heading', { level: 1, name: /^Progress invoice for / });
    await screen.findByRole('button', { name: 'Make the draft' });
    const quietItems = job.items.length - 2;
    expect(screen.getByText(T.nothingNew(quietItems))).toBeTruthy();
    expect(screen.queryByText(/fully invoiced$/)).toBeNull();
    // Another window bills item 2 to the end of its contract.
    const res = w.ps.make('org-1', job, { client_key: 'k6s-other', quantities: [{ job_item_id: item(2), quantity: String(job.items[2].quantity) }] });
    expect([200, 201]).toContain(res.status);
    fireEvent.click(screen.getByRole('button', { name: 'Make the draft' }));
    expect(await screen.findByText(PI_WORDS.job_moved_on)).toBeTruthy();
    await quiet();
    expect(await screen.findByText(T.fullyInvoiced(1))).toBeTruthy();
    expect(screen.queryByText(T.nothingNew(quietItems))).toBeNull();
    if (quietItems > 1) expect(screen.getByText(T.nothingNew(quietItems - 1))).toBeTruthy();
  });
});

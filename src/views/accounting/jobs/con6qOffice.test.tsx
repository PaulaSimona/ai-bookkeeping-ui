// CON-6Q — the office's follow-ups (AM-552 B): a quantity's commas, the same
// table as the phone (B 1); a refusal about work hours or equipment hours
// stands at that field (B 6); CON-6b's answers in the server's words: another
// crew's day, the empty report, the start after the first report and the
// closing day before the last one, each at its field (B 7).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import type { StubJob } from '@/test/jobsStub';
import { seedMachine } from '@/test/constructionStub';
import { readQuantity } from './ReportForm';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

// AM-552 B 1: the one table of texts of both screens, read as text: the app imports nothing of the phone page (bundle.test).
const COMMAS = (JSON.parse(readFileSync(resolve(__dirname, '../../../field/commas.testkit.json'), 'utf8')) as { rows: [string, string | null][] }).rows;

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
  w.cs.today = '2026-12-29';
  w.es.of('org-1').clients.push({ id: CLIENT, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
});
afterEach(() => {
  process.env.TZ = TZ;
  vi.restoreAllMocks();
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
const days = () => screen.getByRole('heading', { level: 3, name: 'Daily reports' }).closest('section') as HTMLElement;
const openProject = async (job: StubJob) => {
  const view = renderJobs({ path: `/accounting/projects/${job.project.id}` });
  await findJobHeading(job.job_number);
  openRow('Daily reports'); // CON-7U: the part stands in this row
  await waitFor(() => expect(within(days()).queryByText('Loading the daily reports…')).toBeNull());
  return view;
};
const dayRow = (text: string) => within(days()).getAllByRole('listitem').find((li) => li.parentElement?.getAttribute('aria-labelledby') && li.textContent?.startsWith(text))!;
const form = () => screen.getByRole('form') as HTMLElement;
const fillIn = async (day: string) => {
  fireEvent.click(within(dayRow(day)).getByRole('button', { name: /^Fill in / }));
  const f = await screen.findByRole('form', { name: new RegExp(`^Fill in ${day}`) });
  await waitFor(() => expect(within(f).queryByText('Loading the people…')).toBeNull());
  await waitFor(() => expect(within(f).getByLabelText('Dave Miller')).toBeTruthy());
  return f;
};
const type = (label: string | RegExp, value: string, scope: HTMLElement = form()) => fireEvent.change(within(scope).getByLabelText(label), { target: { value } });
const save = (scope: HTMLElement = form()) => fireEvent.click(within(scope).getByRole('button', { name: 'Save' }));
const REPORTS = (u: string) => u.endsWith('/construction/reports/');
const posts = () => w.configs().filter((c) => c.method === 'POST' && REPORTS(c.url));
const lastBody = () => posts().at(-1)!.body as Record<string, any>;
const reports = () => w.rs.of('org-1').reports;
const itemCard = (description: string, scope: HTMLElement = form()) => within(scope).getAllByText(description).map((p) => p.parentElement as HTMLElement).find((d) => d.className.includes('rounded-lg'))!;
const NOT_STORED = { status: 502, data: '<html><body>502 Bad Gateway</body></html>' };
const problems = (list: Record<string, string>[]) => ({ status: 400, data: { code: 'invalid_report', detail: 'The report has problems. Nothing was stored.', problems: list } });

describe('B 1: a quantity\'s commas, the same table as the phone', () => {
  it('the rule reads each text of the table as the table says; what cannot be read is sent as typed', () => {
    expect(COMMAS.length).toBeGreaterThanOrEqual(30);
    expect(COMMAS.map(([typed]) => [typed, readQuantity(typed)])).toEqual(COMMAS.map(([typed, read]) => [typed, read ?? typed]));
  });

  const modes = [
    { name: 'typed, then Tab', paste: false, tab: true },
    { name: 'typed, then Save at once', paste: false, tab: false },
    { name: 'pasted, then Tab', paste: true, tab: true },
    { name: 'pasted, then Save at once', paste: true, tab: false },
  ];
  for (const mode of modes) {
    it(`${mode.name}: what the field shows is what is sent, for every text of the table`, async () => {
      const job = accept();
      await openProject(job);
      const f = await fillIn('Monday, Dec 28');
      const user = userEvent.setup();
      const card = itemCard(String(job.items[0].description), f);
      const field = () => within(card).getByLabelText(/^Quantity/) as HTMLInputElement;
      const seen: [string, string, string | null][] = [];
      for (const [typed, read] of COMMAS) {
        await user.clear(field());
        if (mode.paste) {
          await user.click(field());
          await user.paste(typed);
        } else {
          await user.type(field(), typed);
        }
        if (mode.tab) {
          await user.tab();
          expect(document.activeElement).toBe(within(card).getByLabelText('People')); // CON-6R: People, then Hours each
        }
        const before = posts().length;
        if (read === null) {
          // CON-6R (con6q_review F-Q2): what the rule cannot read is refused at the field, as on the phone; nothing is sent.
          await user.click(within(f).getByRole('button', { name: 'Save' }));
          expect(await within(card).findByText('Type a number, like 7.5.')).toBeTruthy();
          expect(field()).toHaveAttribute('aria-invalid', 'true');
          expect(posts()).toHaveLength(before);
          seen.push([typed, field().value, null]);
          continue;
        }
        w.answerNext('POST', REPORTS, NOT_STORED);
        await user.click(within(f).getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(posts()).toHaveLength(before + 1));
        await waitFor(() => expect(within(f).getByRole('button', { name: 'Save' })).toBeTruthy()); // the answer came
        seen.push([typed, field().value, lastBody().items[0].quantity]);
      }
      // Shown = sent: the number as read; what cannot be read stays as typed and is not sent.
      expect(seen).toEqual(COMMAS.map(([typed, read]) => [typed, read ?? typed, read]));
      expect(reports()).toHaveLength(0);
    }, 90_000);
  }

  it('"1,234 m2" is stored as 1234; "1,23,456" is refused at the quantity by the form (F-Q2); hours as before', async () => {
    const job = accept();
    job.items[0].quantity = '5000.000'; // room for 1234 m2 (no quantity_over)
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    const user = userEvent.setup();
    const card = itemCard(String(job.items[0].description), f);
    await user.type(within(card).getByLabelText(/^Quantity/), '1,23,456');
    await user.type(within(f).getByLabelText('Dave Miller'), '1,234');
    await user.tab();
    expect(within(f).getByLabelText('Dave Miller')).toHaveValue('1,234'); // hours: as typed, the first comma the decimal mark
    await user.click(within(f).getByRole('button', { name: 'Save' }));
    expect(await within(card).findByText('Type a number, like 7.5.')).toBeTruthy();
    expect(within(card).getByLabelText(/^Quantity/)).toHaveAttribute('aria-invalid', 'true');
    expect(within(card).getByLabelText(/^Quantity/)).toHaveValue('1,23,456');
    expect(posts()).toHaveLength(0);
    expect(reports()).toHaveLength(0);
    await user.clear(within(card).getByLabelText(/^Quantity/));
    await user.type(within(card).getByLabelText(/^Quantity/), '1,234');
    w.answerNext('POST', REPORTS, NOT_STORED);
    await user.click(within(f).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(lastBody().people[0].hours).toBe('1.234');
    expect(lastBody().items[0].quantity).toBe('1234');
    await waitFor(() => expect(within(f).getByRole('button', { name: 'Save' })).toBeTruthy());
    await user.clear(within(f).getByLabelText('Dave Miller'));
    await user.type(within(f).getByLabelText('Dave Miller'), '8');
    await user.click(within(f).getByRole('button', { name: 'Save' }));
    expect(await within(days()).findByRole('status')).toHaveTextContent('Saved.');
    expect(reports()).toHaveLength(1);
    expect(reports()[0].items.map((i) => [i.job_item_id, i.quantity])).toEqual([[String(job.items[0].id), '1234']]);
  });
});

describe('B 6: a refusal about work hours or equipment hours stands at that field', () => {
  // CON-6R (AM-556 A 2): an item's work hours are People and Hours each; hours_each and crew_hours stand at
  // Hours each, workers at People; a number the form cannot take is refused at its field before anything is sent.
  it("an item's work hours: at Hours each (or People), not at Quantity; the focus there", async () => {
    const job = accept();
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    const card = itemCard(String(job.items[0].description), f);
    type('Dave Miller', '8');
    fireEvent.change(within(card).getByLabelText(/^Quantity/), { target: { value: '5' } });
    fireEvent.change(within(card).getByLabelText('Hours each'), { target: { value: '10000' } });
    save();
    expect(await within(card).findByText('At most 24 h.')).toBeTruthy();
    expect(posts()).toHaveLength(0);
    fireEvent.change(within(card).getByLabelText('Hours each'), { target: { value: '9' } });
    w.answerNext('POST', REPORTS, problems([{ place: 'item 1', field: 'hours_each', code: 'max_digits', detail: 'Too many digits.' }]));
    save();
    expect(await within(card).findByText('Too many digits.')).toBeTruthy();
    expect(within(card).getByLabelText('Hours each')).toHaveAttribute('aria-invalid', 'true');
    expect(within(card).getByLabelText('Hours each')).toHaveAccessibleDescription('Too many digits.');
    expect(within(card).getByLabelText(/^Quantity/)).not.toHaveAttribute('aria-invalid');
    expect(within(card).getByLabelText('People')).not.toHaveAttribute('aria-invalid');
    await waitFor(() => expect(document.activeElement).toBe(within(card).getByLabelText('Hours each')));
    w.answerNext('POST', REPORTS, problems([{ place: 'item 1', field: 'workers', code: 'max_value', detail: 'Too large.' }]));
    save();
    expect(await within(card).findByText('Too large.')).toBeTruthy();
    expect(within(card).getByLabelText('People')).toHaveAttribute('aria-invalid', 'true');
    expect(within(card).getByLabelText('Hours each')).not.toHaveAttribute('aria-invalid');
    await waitFor(() => expect(document.activeElement).toBe(within(card).getByLabelText('People')));
    fireEvent.change(within(card).getByLabelText('Hours each'), { target: { value: '' } }); // the one item: all the hours, crew_hours
    w.answerNext('POST', REPORTS, problems([{ place: 'item 1', field: 'crew_hours', code: 'max_digits', detail: 'Too many digits.' }]));
    save();
    expect(await within(card).findByText('Too many digits.')).toBeTruthy();
    expect(lastBody().items[0]).toEqual({ job_item_id: String(job.items[0].id), quantity: '5', crew_hours: '8' });
    expect(within(card).getByLabelText('Hours each')).toHaveAttribute('aria-invalid', 'true');
  });

  it("an item's quantity stays at Quantity", async () => {
    const job = accept();
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    const card = itemCard(String(job.items[0].description), f);
    fireEvent.change(within(card).getByLabelText(/^Quantity/), { target: { value: '5' } });
    w.answerNext('POST', REPORTS, problems([{ place: 'item 1', field: 'quantity', code: 'invalid', detail: 'Not valid.' }]));
    save();
    expect(await within(card).findByText('Not valid.')).toBeTruthy();
    expect(within(card).getByLabelText(/^Quantity/)).toHaveAttribute('aria-invalid', 'true');
    expect(within(card).getByLabelText('Hours each')).not.toHaveAttribute('aria-invalid');
    expect(within(card).getByLabelText('People')).not.toHaveAttribute('aria-invalid');
  });

  it("a machine's hours: at Hours, not at the Equipment select; the focus there; the machine itself stays at the select", async () => {
    const job = accept();
    const loader = seedMachine(maple.o, 'Loader 3', 'owned', '68.37');
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    type('Dave Miller', '8');
    fireEvent.click(within(f).getByRole('button', { name: 'Add equipment' }));
    fireEvent.change(within(f).getByRole('combobox', { name: 'Equipment' }), { target: { value: loader.id } });
    type('Hours', '25');
    w.answerNext('POST', REPORTS, problems([{ place: 'equipment 1', field: 'hours', code: 'max_value', detail: 'Too large.' }]));
    save();
    expect(await within(f).findByText('Too large.')).toBeTruthy();
    expect(within(f).getByLabelText('Hours')).toHaveAttribute('aria-invalid', 'true');
    expect(within(f).getByLabelText('Hours')).toHaveAccessibleDescription('Too large.');
    expect(within(f).getByRole('combobox', { name: 'Equipment' })).not.toHaveAttribute('aria-invalid');
    await waitFor(() => expect(document.activeElement).toBe(within(f).getByLabelText('Hours')));
    w.answerNext('POST', REPORTS, problems([{ place: 'equipment 1', field: 'machine_id', code: 'invalid', detail: 'This equipment is retired.' }]));
    save();
    expect(await within(f).findByText('This equipment is retired.')).toBeTruthy();
    expect(within(f).getByRole('combobox', { name: 'Equipment' })).toHaveAttribute('aria-invalid', 'true');
    expect(within(f).getByLabelText('Hours')).not.toHaveAttribute('aria-invalid');
  });

  it("other work's hours stay at its own Hours each", async () => {
    const job = accept();
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    type('Dave Miller', '8');
    const other = itemCard('Other work (travel, waiting)', f);
    fireEvent.change(within(other).getByLabelText('Hours each'), { target: { value: '9' } });
    w.answerNext('POST', REPORTS, problems([{ place: 'item 1', field: 'hours_each', code: 'max_digits', detail: 'Too many digits.' }]));
    save();
    expect(await within(other).findByText('Too many digits.')).toBeTruthy();
    expect(within(other).getByLabelText('Hours each')).toHaveAttribute('aria-invalid', 'true');
  });
});

const OTHER_CREW = { status: 409, data: { code: 'other_crew_sent', detail: 'Another crew already sent this day. Send yours too?' } };

describe("B 7: CON-6b's answers in the office form, in the server's words", () => {
  it('another crew sent this day: its words, "Yes, save it" (confirm_other_crew, the same key) or "Go back" (nothing sent)', async () => {
    const job = accept();
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    type('Dave Miller', '8');
    w.answerNext('POST', REPORTS, OTHER_CREW);
    save();
    expect(await within(f).findByText('Another crew already sent this day. Send yours too?')).toBeTruthy();
    expect(lastBody().confirm_other_crew).toBeUndefined();
    fireEvent.click(within(f).getByRole('button', { name: 'Go back' }));
    expect(within(f).queryByText('Another crew already sent this day. Send yours too?')).toBeNull();
    expect(posts()).toHaveLength(1);
    w.answerNext('POST', REPORTS, OTHER_CREW);
    save();
    fireEvent.click(await within(f).findByRole('button', { name: 'Yes, save it' }));
    expect(await within(days()).findByRole('status')).toHaveTextContent('Saved.');
    const [first, , third] = posts().map((c) => c.body as Record<string, any>);
    expect(third.confirm_other_crew).toBe(true);
    expect(third.confirm_more).toBeUndefined();
    expect(third.client_key).toBe(first.client_key);
    expect(reports()).toHaveLength(1);
  });

  it('more than the job has, then another crew: "Yes, save it" twice sends both answers', async () => {
    const job = accept();
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    type('Dave Miller', '8');
    const id = String(job.items[0].id);
    w.answerNext('POST', REPORTS, {
      status: 409,
      data: { code: 'quantity_over', detail: 'This is more than the job has. Is it extra work?', items: [{ job_item_id: id, description: String(job.items[0].description), today: '500', to_date: '0', quantity: '400', unit: 'm2' }] },
    });
    save();
    const yes = await within(f).findByRole('button', { name: 'Yes, save it' });
    w.answerNext('POST', REPORTS, OTHER_CREW);
    fireEvent.click(yes);
    await within(f).findByText('Another crew already sent this day. Send yours too?');
    expect(lastBody().confirm_more).toBe(true);
    fireEvent.click(within(f).getByRole('button', { name: 'Yes, save it' }));
    await waitFor(() => expect(posts()).toHaveLength(3));
    expect(lastBody().confirm_more).toBe(true);
    expect(lastBody().confirm_other_crew).toBe(true);
  });

  it("the empty report: the server's words, nothing stored", async () => {
    const job = accept();
    await openProject(job);
    const f = await fillIn('Monday, Dec 28');
    type('Dave Miller', '0');
    w.answerNext('POST', REPORTS, { status: 400, data: { code: 'invalid_report', detail: 'Fill in the people, the work or a note.', problems: [] } });
    save();
    expect(await within(f).findByText('Fill in the people, the work or a note.')).toBeTruthy();
    expect(within(f).getByLabelText('Dave Miller')).not.toHaveAttribute('aria-invalid');
    expect(reports()).toHaveLength(0);
  });

  it('the start after the first report: the server\'s words at Start, the focus there', async () => {
    const job = accept();
    await openProject(job);
    openRow("Crew and foreman's link"); // CON-7U: Change stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    const change = await screen.findByRole('form', { name: 'Change the people and the dates' });
    fireEvent.change(within(change).getByLabelText('Start'), { target: { value: '2026-12-29' } });
    w.answerNext('PATCH', (u) => /\/jobs\/[^/]+\/$/.test(u), {
      status: 400,
      data: { code: 'invalid_job', detail: 'The job has problems. Nothing was stored.', problems: [{ place: 'job', field: 'start_date', code: 'out_of_range', detail: 'The first daily report is from Dec 28, 2026.' }] },
    });
    fireEvent.click(within(change).getByRole('button', { name: 'Save the changes' }));
    expect(await within(change).findByText('The first daily report is from Dec 28, 2026.')).toBeTruthy();
    expect(within(change).getByLabelText('Start')).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(document.activeElement).toBe(within(change).getByLabelText('Start')));
  });

  it('the closing day before the last report: the server\'s words at Day, the focus there', async () => {
    const job = accept();
    await openProject(job);
    openRow('Work, prices and papers'); // CON-7U: Close the job stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Close the job' }));
    fireEvent.click(await screen.findByRole('radio', { name: 'Finished' }));
    fireEvent.change(screen.getByLabelText('Day'), { target: { value: '2026-12-20' } });
    w.answerNext('POST', (u) => u.endsWith('/close/'), {
      status: 400,
      data: { code: 'invalid_job', detail: 'The job has problems. Nothing was stored.', problems: [{ place: 'job', field: 'closed_on', code: 'out_of_range', detail: 'The last daily report is from Dec 28, 2026.' }] },
    });
    act(() => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Close the job' }).at(-1)!);
    });
    expect(await screen.findByText('The last daily report is from Dec 28, 2026.')).toBeTruthy();
    expect(screen.getByLabelText('Day')).toHaveAttribute('aria-invalid', 'true');
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Day')));
    expect(job.status).toBe('open');
  });
});

// CON-6Q — the phone page's follow-ups (AM-552 B): a quantity's commas, one
// table for both screens (B 1); a print carries no address (B 2); a job that
// no longer opens (B 3); a day the office stored while his draft waited (B 4);
// the line before Send counts the job's items (B 5).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import commas from './commas.testkit.json';
import { FakeServer } from './fake.testkit';
import { FieldApp } from './FieldApp';
import { CREW_HOURS, DAY_HOURS, QUANTITY, parse } from './numbers';
import { ID, JOB, JOB_ID, S, drafts, openPage, openToday, person, posts, quantity, reply, sendButton, setHash, status, typeFirstReport, hoursEach, peopleOf, world } from './world.testkit';
import { W } from './words';

// AM-552 B 1: the one table of texts of both screens (the office's test reads the same file).
const COMMAS = commas.rows as [typed: string, read: string | null][];

let server: FakeServer;

beforeEach(() => {
  server = new FakeServer();
  vi.stubGlobal('fetch', server.fetch);
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  setHash('');
});

const NOT_STORED = { status: 502, raw: '<html><body>502 Bad Gateway</body></html>' };

describe('B 1: a quantity\'s commas (the table of both screens)', () => {
  it('the table has at least 30 texts, and the rule reads each as the table says', () => {
    expect(COMMAS.length).toBeGreaterThanOrEqual(30);
    for (const [typed, read] of COMMAS) {
      const p = parse(typed, QUANTITY);
      expect([typed, p.kind === 'ok' ? p.text : p.kind === 'error' ? p.error : 'empty']).toEqual([typed, read ?? W.errNumber]);
    }
  });

  it('hours as before: the first comma is the decimal mark, "1,234" has too many decimals', () => {
    expect(parse('1,234', DAY_HOURS)).toEqual({ kind: 'error', error: W.errDecimals2 });
    expect(parse('1,234', CREW_HOURS)).toEqual({ kind: 'error', error: W.errDecimals2 });
    expect(parse('7,5', DAY_HOURS)).toEqual({ kind: 'ok', text: '7.5', units: 750 });
    expect(parse('1,234,567', DAY_HOURS)).toEqual({ kind: 'error', error: W.errNumber });
  });

  const modes = [
    { name: 'typed, then Tab', paste: false, tab: true },
    { name: 'typed, then Send at once', paste: false, tab: false },
    { name: 'pasted, then Tab', paste: true, tab: true },
    { name: 'pasted, then Send at once', paste: true, tab: false },
  ];
  for (const mode of modes) {
    it(`${mode.name}: what the field shows is what is sent, for every text of the table`, async () => {
      world(server);
      server.on('POST', '/api/field/reports/', NOT_STORED);
      const { user } = await openPage();
      await openToday(user);
      const seen: [string, string, string | null][] = [];
      for (const [typed, read] of COMMAS) {
        const field = quantity('Slab on grade');
        await user.clear(field);
        if (mode.paste) {
          await user.click(field);
          await user.paste(typed);
        } else {
          await user.type(field, typed);
        }
        const before = posts(server).length;
        if (mode.tab) {
          await user.tab();
          expect(document.activeElement).toBe(peopleOf('Slab on grade')); // CON-6R: the next field is People (AM-556 A 2)
        }
        await user.click(sendButton());
        if (read !== null) await waitFor(() => expect(posts(server)).toHaveLength(before + 1));
        await waitFor(() => expect(sendButton()).toBeEnabled()); // the answer came: the form takes typing again
        const sent = posts(server).length > before ? (posts(server).at(-1).items[0].quantity as string) : null;
        seen.push([typed, (quantity('Slab on grade') as HTMLInputElement).value, sent]);
        if (read === null) expect(quantity('Slab on grade')).toHaveAccessibleDescription(W.errNumber);
        else expect(quantity('Slab on grade')).not.toHaveAttribute('aria-invalid');
      }
      // Shown = sent; refused: shown as typed, nothing sent.
      expect(seen).toEqual(COMMAS.map(([typed, read]) => [typed, read ?? typed, read]));
    }, 60_000);
  }

  it('"1,234 m2" sends 1234 and the draft keeps "1234"; an item\'s hours each "1,234" is still refused', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', NOT_STORED);
    const { user } = await openPage();
    await openToday(user);
    await user.type(quantity('Slab on grade'), '1,234');
    // CON-6R (AM-556 A 2): the item's hours are People × Hours each; nobody in "Who worked", so People is typed
    await user.type(peopleOf('Slab on grade'), '2');
    await user.type(hoursEach('Slab on grade'), '1,234');
    expect(quantity('Slab on grade')).toHaveValue('1234');
    expect(hoursEach('Slab on grade')).toHaveAccessibleDescription(W.errDecimals2);
    await user.tab();
    expect(hoursEach('Slab on grade')).toHaveValue('1,234'); // hours: as typed
    await user.clear(hoursEach('Slab on grade'));
    await user.type(hoursEach('Slab on grade'), '8');
    await user.click(sendButton());
    await screen.findByText(W.notSent);
    expect(posts(server)[0].items).toEqual([{ job_item_id: ID.slab, quantity: '1234', workers: 2, hours_each: '8' }]);
    const [draft] = Object.values(drafts()).map((d) => JSON.parse(d));
    expect(draft.items[ID.slab]).toEqual({ q: '1234', h: '', w: '2', e: '8' });
  });

  it('"1,234" more than the job has: the question, and Yes sends 1234 with confirm_more', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', reply('quantity_over'));
    const { user } = await openPage();
    await openToday(user);
    await user.type(quantity('Slab on grade'), '1,234');
    await user.click(sendButton());
    await screen.findByText(W.quantityOver);
    expect(posts(server)[0].items[0].quantity).toBe('1234');
    server.on('POST', '/api/field/reports/', reply('quantity_over_confirmed_201'));
    await user.click(screen.getByRole('button', { name: W.yesSendIt }));
    await waitFor(() => expect(posts(server)).toHaveLength(2));
    expect(posts(server)[1].confirm_more).toBe(true);
    expect(posts(server)[1].items[0].quantity).toBe('1234');
  });
});

describe('B 2: a print carries no address', () => {
  it('the print rule leaves the page no margin (no room for the browser\'s header and footer) and keeps its own room inside', () => {
    const css = readFileSync(resolve(__dirname, 'field.css'), 'utf8');
    const print = /@media print\s*\{([\s\S]*)\}\s*$/.exec(css)?.[1] ?? '';
    expect(print).toMatch(/@page\s*\{\s*margin:\s*0;\s*\}/);
    expect(print).toMatch(/\.fp-page\s*\{[^}]*padding:\s*14mm 16mm;/);
    expect(print).toMatch(/\.fp-page\s*\{[^}]*box-decoration-break:\s*clone;/);
  });
});

const OAK_ID = 'a0a0a0a0-1111-4222-8333-444444444444';
const OAK_ROW = { id: OAK_ID, job_number: '26-002', job_name: 'Oak Lane', site_address: '4 Oak Lane, Burnaby', start_date: '2026-12-01' };
const MAPLE_ROW = S.jobs.body.jobs[0];
const listOf = (...rows: unknown[]) => ({ status: 200, body: { ...S.jobs.body, jobs: rows } });
const OAK = { ...JOB, id: OAK_ID, job_number: '26-002', job_name: 'Oak Lane', site_address: '4 Oak Lane, Burnaby' };

describe('B 3: a job that no longer opens, his link still does', () => {
  const twoJobs = () =>
    server
      .on('GET', '/api/field/me/', reply('me'))
      .on('GET', '/api/field/jobs/', listOf(MAPLE_ROW, OAK_ROW))
      .on('GET', `/api/field/jobs/${JOB_ID}/`, { status: 200, body: JOB })
      .on('GET', `/api/field/jobs/${OAK_ID}/`, { status: 200, body: OAK });
  const openList = async () => {
    setHash('#CANARYcanary0123456789');
    const user = userEvent.setup();
    render(<FieldApp />);
    await screen.findByRole('heading', { name: W.myJobs });
    return user;
  };
  const row = (name: RegExp) => screen.getByRole('button', { name });

  it('a closed job opened from My jobs: his jobs read once more, "This job is not on your list any more." and My jobs', async () => {
    twoJobs();
    const user = await openList();
    server.on('GET', `/api/field/jobs/${OAK_ID}/`, reply('one_answer'));
    server.on('GET', '/api/field/jobs/', listOf(MAPLE_ROW));
    await user.click(row(/Oak Lane/));
    expect(await screen.findByText(W.jobNotOnList)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: W.myJobs })).toBeInTheDocument();
    expect(row(/Maple St/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Oak Lane/ })).toBeNull();
    expect(screen.queryByText(W.linkGone)).toBeNull();
    expect(server.paths().filter((p) => p === 'GET /api/field/jobs/')).toHaveLength(2);
    // His other job still opens; the words go.
    await user.click(row(/Maple St/));
    await screen.findByText('12 Maple St, Vancouver');
    expect(screen.queryByText(W.jobNotOnList)).toBeNull();
  });

  it('the link stopped: the list does not open either: the words of before', async () => {
    twoJobs();
    const user = await openList();
    server.on('GET', `/api/field/jobs/${OAK_ID}/`, reply('one_answer'));
    server.on('GET', '/api/field/jobs/', reply('one_answer'));
    await user.click(row(/Oak Lane/));
    expect(await screen.findByText(W.linkGone)).toBeInTheDocument();
    expect(screen.queryByText(W.jobNotOnList)).toBeNull();
    expect(screen.queryByRole('heading', { name: W.myJobs })).toBeNull();
  });

  it('the job moved to another crew while he types: at Send the job and his jobs are read, My jobs with the words; the draft stays', async () => {
    twoJobs();
    const user = await openList();
    await user.click(row(/Maple St/));
    await screen.findByText('12 Maple St, Vancouver');
    await openToday(user);
    await typeFirstReport(user);
    server.on('POST', '/api/field/reports/', reply('send_foreign_item_404'));
    server.on('GET', `/api/field/jobs/${JOB_ID}/`, reply('one_answer'));
    server.on('GET', '/api/field/jobs/', listOf(OAK_ROW));
    await user.click(sendButton());
    expect(await screen.findByText(W.jobNotOnList)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: W.myJobs })).toBeInTheDocument();
    expect(row(/Oak Lane/)).toBeInTheDocument();
    expect(screen.queryByText(W.linkGone)).toBeNull();
    expect(Object.keys(drafts())).toHaveLength(1);
  });

  it('back on the page after 5 minutes, the job closed: My jobs with the words', async () => {
    twoJobs();
    const user = await openList();
    await user.click(row(/Maple St/));
    await screen.findByText('12 Maple St, Vancouver');
    server.on('GET', `/api/field/jobs/${JOB_ID}/`, reply('one_answer'));
    server.on('GET', '/api/field/jobs/', listOf(OAK_ROW));
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 6 * 60 * 1000);
    window.dispatchEvent(new Event('focus'));
    expect(await screen.findByText(W.jobNotOnList)).toBeInTheDocument();
    expect(row(/Oak Lane/)).toBeInTheDocument();
  });

  it('his only job closed while the page was open: Back reads his jobs, the empty list with the words', async () => {
    world(server);
    const { user } = await openPage();
    await openToday(user);
    server.on('GET', `/api/field/jobs/${JOB_ID}/`, reply('one_answer'));
    server.on('GET', '/api/field/jobs/', listOf());
    await user.click(screen.getByRole('button', { name: W.back }));
    expect(await screen.findByText(W.jobNotOnList)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: W.myJobs })).toBeInTheDocument();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
  });
});

const OFFICE = '0ff1ce00-0000-4000-8000-000000000028';
const jobWith28 = (state: 'sent' | 'no_work', reports = [OFFICE]) => ({
  ...JOB,
  days: JOB.days.map((d: any) => (d.day === '2026-12-28' ? { ...d, state, reports } : d)),
});
const officeReport = (may_correct: boolean) => ({
  status: 200,
  body: { ...S.read_report.body, id: OFFICE, day: '2026-12-28', may_correct, note: 'Filled in by the office.' },
});

describe('B 4: the office stored a day he also typed', () => {
  // He types Monday 28 December and goes back; the office's report is stored meanwhile.
  const typedThenStored = async (state: 'sent' | 'no_work' = 'sent') => {
    world(server);
    const { user } = await openPage();
    await user.click(screen.getByRole('button', { name: 'Monday 28 December Missing' }));
    await screen.findByText(W.didCrewWork);
    await user.click(screen.getByRole('button', { name: W.yes }));
    await user.type(person('Dave Miller'), '9');
    const typedKey = JSON.parse(Object.values(drafts())[0]).key as string;
    server.on('GET', `/api/field/jobs/${JOB_ID}/`, { status: 200, body: jobWith28(state) });
    await user.click(screen.getByRole('button', { name: W.back }));
    return { user, typedKey };
  };

  it('the day says "Sent", not "Not sent yet"', async () => {
    await typedThenStored();
    expect(await screen.findByRole('button', { name: `Monday 28 December ${W.sent}` })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: `Monday 28 December ${W.notSentYet}` })).toBeNull();
  });

  it('a day without work stored by the office: the day says "No work"', async () => {
    await typedThenStored('no_work');
    expect(await screen.findByRole('button', { name: `Monday 28 December ${W.noWork}` })).toBeInTheDocument();
  });

  it('he may correct it: the stored report and "Correct it with my numbers": his numbers as a correction, a new key', async () => {
    const { user, typedKey } = await typedThenStored();
    server.on('GET', `/api/field/reports/${OFFICE}/`, officeReport(true));
    await user.click(await screen.findByRole('button', { name: `Monday 28 December ${W.sent}` }));
    expect(await screen.findByText('Filled in by the office.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: W.correct })).toBeNull();
    await user.click(screen.getByRole('button', { name: W.correctWithMine }));
    expect(await screen.findByText(W.didCrewWork)).toBeInTheDocument();
    expect(person('Dave Miller')).toHaveValue('9');
    server.on('POST', '/api/field/reports/', reply('correction_201'));
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    const [body] = posts(server);
    expect(body.replaces).toBe(OFFICE);
    expect(body.client_key).not.toBe(typedKey);
    expect(body.people).toEqual([{ person_id: ID.dave, hours: '9' }]);
    expect(drafts()).toEqual({});
  });

  it('"Correct it with my numbers", then Back without Send: the day says "Not sent yet" (his correction waits)', async () => {
    const { user } = await typedThenStored();
    server.on('GET', `/api/field/reports/${OFFICE}/`, officeReport(true));
    await user.click(await screen.findByRole('button', { name: `Monday 28 December ${W.sent}` }));
    await user.click(await screen.findByRole('button', { name: W.correctWithMine }));
    await screen.findByText(W.didCrewWork);
    await user.click(screen.getByRole('button', { name: W.back }));
    expect(await screen.findByRole('button', { name: `Monday 28 December ${W.notSentYet}` })).toBeInTheDocument();
    expect(JSON.parse(Object.values(drafts())[0]).replaces).toBe(OFFICE);
  });

  it('he may not correct it: the stored report, no button, and his draft is taken away', async () => {
    const { user } = await typedThenStored();
    server.on('GET', `/api/field/reports/${OFFICE}/`, officeReport(false));
    await user.click(await screen.findByRole('button', { name: `Monday 28 December ${W.sent}` }));
    expect(await screen.findByText('Filled in by the office.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: W.correctWithMine })).toBeNull();
    expect(screen.queryByRole('button', { name: W.correct })).toBeNull();
    expect(drafts()).toEqual({});
    await user.click(screen.getByRole('button', { name: W.back }));
    expect(await screen.findByRole('button', { name: `Monday 28 December ${W.sent}` })).toBeInTheDocument();
  });

  it('at Send: report_exists with a report he may not correct takes the draft away; one he may correct keeps it', async () => {
    world(server);
    const { user } = await openPage();
    await openToday(user);
    await user.type(person('Dave Miller'), '8');
    const locked = { ...S.report_exists.body, report: { ...S.report_exists.body.report, may_correct: false } };
    server.on('POST', '/api/field/reports/', { status: 409, body: { ...S.report_exists.body } }, true);
    await user.click(sendButton());
    await screen.findByText(W.alreadySent);
    expect(Object.keys(drafts())).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: W.goBack }));
    server.on('POST', '/api/field/reports/', { status: 409, body: locked }, true);
    await user.click(sendButton());
    await waitFor(() => expect(posts(server)).toHaveLength(2));
    await waitFor(() => expect(drafts()).toEqual({}));
    expect(status()).toContain(W.alreadySent);
  });

  it('his own correction of the report that counts still waits: "Not sent yet"', async () => {
    world(server);
    const { user } = await openPage();
    const sent23 = JOB.days.find((d: any) => d.day === '2026-12-23').reports[0];
    server.on('GET', `/api/field/reports/${sent23}/`, { status: 200, body: { ...S.read_report.body, id: sent23, day: '2026-12-23', may_correct: true } });
    await user.click(screen.getByRole('button', { name: `Wednesday 23 December ${W.sent}` }));
    await user.click(await screen.findByRole('button', { name: W.correct }));
    await screen.findByText(W.didCrewWork);
    await user.clear(person('Dave Miller'));
    await user.type(person('Dave Miller'), '6');
    await user.click(screen.getByRole('button', { name: W.back }));
    expect(await screen.findByRole('button', { name: `Wednesday 23 December ${W.notSentYet}` })).toBeInTheDocument();
  });
});

describe('B 5: the line before Send counts the job\'s items; other work is "other work"', () => {
  it.each([
    ['other work only', async (user: any) => user.type(hoursEach(W.otherWork), '2'), '1 person, 8 h. Other work.'],
    [
      'two items and other work',
      async (user: any) => {
        await user.type(quantity('Slab on grade'), '10');
        await user.type(quantity('Paint'), '5');
        await user.type(hoursEach(W.otherWork), '2');
      },
      '1 person, 8 h. 2 items, other work.',
    ],
    ['one item', async (user: any) => user.type(quantity('Slab on grade'), '10'), '1 person, 8 h. 1 item, all 8 h.'],
  ])('%s', async (_n, act, line) => {
    world(server);
    const { user } = await openPage();
    await openToday(user);
    await user.type(person('Dave Miller'), '8');
    await act(user);
    expect(screen.getByText(line, { selector: '.fp-sum' })).toBeInTheDocument();
  });

  it('the line before Send says what is sent: two items and other work are three rows', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', NOT_STORED);
    const { user } = await openPage();
    await openToday(user);
    await user.type(quantity('Slab on grade'), '10');
    await user.type(quantity('Paint'), '5');
    // CON-6R (AM-556 A 2): nobody in "Who worked": People is typed
    await user.type(peopleOf(W.otherWork), '1');
    await user.type(hoursEach(W.otherWork), '2');
    expect(within(document.body).getByText('2 items, other work.', { selector: '.fp-sum' })).toBeInTheDocument();
    await user.click(sendButton());
    await screen.findByText(W.notSent);
    expect(posts(server)[0].items.map((i: any) => i.job_item_id)).toEqual([ID.slab, ID.paint, null]);
  });
});

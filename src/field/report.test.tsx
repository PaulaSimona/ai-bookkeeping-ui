// CON-6P commit 2 — the job, the report and the answers (AM-542 B 3 to B 7,
// B 9), against the server's real answers (server.testkit.json).
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeServer } from './fake.testkit';
import {
  ID,
  JOB,
  JOB_ID,
  S,
  crewHours,
  drafts,
  openPage,
  openToday,
  person,
  posts,
  quantity,
  reply,
  sendButton,
  setHash,
  status,
  typeFirstReport,
  world,
} from './world.testkit';
import { W } from './words';

let server: FakeServer;

beforeEach(() => {
  server = new FakeServer();
  vi.stubGlobal('fetch', server.fetch);
  window.localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  setHash('');
});

const JOB_AFTER = S.job_after.body;

describe('a job (B 3)', () => {
  it('number, name, address, the office note; one big button for today; the last days in words', async () => {
    world(server, { ...JOB_AFTER, note: 'Pour the slab first.' });
    await openPage();
    expect(screen.getByRole('heading', { name: '26-001 · Maple St' })).toBeInTheDocument();
    expect(screen.getByText('Pour the slab first.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `${W.todaysReport} ${W.missing}` })).toBeInTheDocument();
    const days = screen.getAllByRole('listitem').map((li) => li.textContent);
    expect(days).toEqual([
      'Monday 28 December Missing',
      'Sunday 27 December', // a weekend without a report says nothing
      'Saturday 26 December No work',
      'Friday 25 December Sent',
      'Thursday 24 December Sent',
      'Wednesday 23 December Sent',
      'Tuesday 22 December Missing',
    ]);
  });

  it('after midnight the big button is "Yesterday\'s report"', async () => {
    world(server, { ...JOB, today: '2026-12-30', offer_day: '2026-12-29' });
    await openPage();
    expect(screen.getByRole('button', { name: new RegExp(`^${W.yesterdaysReport}`) })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: new RegExp(W.todaysReport) })).toBeNull();
  });

  it('a day sent without a report of his: "Sent by another crew", nothing to open', async () => {
    const days = JOB.days.map((d: any) => (d.day === '2026-12-28' ? { ...d, state: 'sent', reports: [] } : d));
    world(server, { ...JOB, days });
    await openPage();
    const row = screen.getByText('Monday 28 December').closest('li')!;
    expect(row).toHaveTextContent(W.otherCrew);
    expect(within(row).queryByRole('button')).toBeNull();
  });

  it('a day with a draft on this phone: "Not sent yet"', async () => {
    world(server);
    const { user } = await openPage();
    await openToday(user);
    await user.type(person('Dave Miller'), '8');
    await user.click(screen.getByRole('button', { name: W.back }));
    expect(await screen.findByRole('button', { name: `${W.todaysReport} ${W.notSentYet}` })).toBeInTheDocument();
  });

  it('a sent day opens his report to read; Correct only when may_correct is true, with the stored numbers (B 9)', async () => {
    world(server, JOB_AFTER);
    const corrected = S.read_report.body;
    server.on('GET', `/api/field/reports/${corrected.id}/`, reply('read_report'));
    const { user } = await openPage();
    await user.click(screen.getByRole('button', { name: /Thursday 24 December/ }));
    expect(await screen.findByText('Dave Miller · 9 h')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: W.correct }));
    expect(person('Dave Miller')).toHaveValue('9');
    expect(quantity('Slab on grade')).toHaveValue('10');
    server.on('POST', '/api/field/reports/', reply('correction_201'));
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    const [body] = posts(server);
    expect(body.replaces).toBe(corrected.id);
    expect(body.day).toBe('2026-12-24');
    expect(body.people).toEqual([{ person_id: ID.dave, hours: '9' }]);
  });

  it("the office's report: read, no Correct", async () => {
    world(server, JOB_AFTER);
    const office = JOB_AFTER.days.find((d: any) => d.day === '2026-12-23').reports[0];
    server.on('GET', `/api/field/reports/${office}/`, {
      status: 200,
      body: { ...S.read_report.body, id: office, day: '2026-12-23', may_correct: false, note: 'Filled in by the office.' },
    });
    const { user } = await openPage();
    await user.click(screen.getByRole('button', { name: /Wednesday 23 December/ }));
    expect(await screen.findByText('Filled in by the office.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: W.correct })).toBeNull();
  });
});

describe('the report (B 4, B 5)', () => {
  it('first: "Did the crew work?"; nothing else before the answer', async () => {
    world(server);
    const { user } = await openPage();
    await user.click(screen.getByRole('button', { name: /Today's report/ }));
    expect(await screen.findByRole('group', { name: W.didCrewWork })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: W.yes })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByText(W.whoWorked)).toBeNull();
    expect(screen.queryByRole('button', { name: W.send })).toBeNull();
  });

  it('no work that day: a reason and a line for why, nothing else sent', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', reply('no_work_201'));
    const { user } = await openPage();
    await openToday(user, 'no');
    expect(screen.queryByText(W.sayWhy)).toBeNull(); // not before Send
    await user.click(sendButton());
    expect(screen.getAllByText(W.sayWhy)).toHaveLength(1);
    expect(screen.getByRole('radio', { name: 'Weather' })).toHaveFocus();
    expect(posts(server)).toEqual([]);
    await user.click(screen.getByRole('radio', { name: 'Weather' }));
    expect(screen.getByRole('radio', { name: 'Waiting' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Other' })).toBeInTheDocument();
    await user.type(screen.getByRole('textbox', { name: W.why }), 'Rain all day.');
    expect(screen.getByText('No work that day: Weather.')).toBeInTheDocument();
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    const [body] = posts(server);
    expect(body).toEqual({
      job_id: JOB_ID,
      day: '2026-12-29',
      client_key: expect.stringMatching(/^[0-9a-f-]{36}$/),
      no_work: true,
      no_work_reason: 'weather',
      no_work_note: 'Rain all day.',
    });
  });

  it('who worked: the crew with hours; "8 h for everybody" fills only empty fields', async () => {
    world(server);
    const { user } = await openPage();
    await openToday(user);
    await user.type(person('Ben Clarke'), '7,5');
    await user.click(screen.getByRole('button', { name: W.eightForAll }));
    expect(person('Ben Clarke')).toHaveValue('7,5');
    expect(person('Dave Miller')).toHaveValue('8');
    expect(person('Ivan Petrov')).toHaveValue('8');
    expect(person('Tomas Reyes')).toHaveValue('8');
    expect(screen.getByText('4 people, 31.5 h.')).toBeInTheDocument();
  });

  it('what was done: the items with unit, crew hours and "so far"; more than five are chosen from a list', async () => {
    const items = [...JOB.items];
    for (let n = 4; n <= 7; n++) {
      items.push({ ...JOB.items[1], id: `00000000-0000-4000-8000-00000000000${n}`, position: n, description: `Item ${n}`, unit: 'm', reported_to_date: '0.000' });
    }
    world(server, { ...JOB, items });
    const { user } = await openPage();
    await openToday(user);
    expect(screen.getByText('5 of 400 m2 so far')).toBeInTheDocument();
    expect(quantity('Slab on grade')).toBeInTheDocument();
    expect(quantity('Item 5', 'm')).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Item 6 Today m' })).toBeNull();
    const more = screen.getByLabelText(W.moreItems);
    expect(within(more).getAllByRole('option').map((o) => o.textContent)).toEqual([W.choose, 'Item 6', 'Item 7']);
    await user.selectOptions(more, 'Item 7');
    expect(quantity('Item 7', 'm')).toBeInTheDocument();
    expect(within(screen.getByLabelText(W.moreItems)).getAllByRole('option')).toHaveLength(2);
  });

  it('every field has its name, the number keys come up, and what is typed is sent as numbers', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', reply('stored_201'));
    const { user } = await openPage();
    await openToday(user);
    await typeFirstReport(user);
    await user.type(screen.getByRole('textbox', { name: `${W.otherWork} ${W.h}` }), '.5');
    await user.type(screen.getByRole('textbox', { name: W.note }), 'Rebar delivered.');
    for (const el of screen.getAllByRole('textbox')) expect(el).toHaveAccessibleName();
    for (const el of screen.getAllByRole('combobox')) expect(el).toHaveAccessibleName();
    for (const name of ['Dave Miller', 'Tomas Reyes']) expect(person(name)).toHaveAttribute('inputmode', 'decimal');
    expect(screen.getByText('2 people, 15.5 h. 2 items. Equipment 4 h.')).toBeInTheDocument();
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    expect(posts(server)).toEqual([
      {
        job_id: JOB_ID,
        day: '2026-12-29',
        client_key: expect.stringMatching(/^[0-9a-f-]{36}$/),
        note: 'Rebar delivered.',
        people: [
          { person_id: ID.dave, hours: '8' },
          { person_id: ID.tomas, hours: '7.5' },
        ],
        items: [
          { job_item_id: ID.slab, quantity: '10', crew_hours: '8' },
          { job_item_id: null, quantity: '0', crew_hours: '0.5' },
        ],
        machines: [{ machine_id: ID.loader, job_item_id: ID.slab, hours: '4' }],
      },
    ]);
  });

  it('equipment: from the list, for the whole job or an item, and taken away again', async () => {
    world(server);
    const { user } = await openPage();
    await openToday(user);
    await user.selectOptions(screen.getByLabelText(W.addEquipment), 'Excavator');
    expect(within(screen.getByLabelText(W.forWhat)).getAllByRole('option').map((o) => o.textContent)).toEqual([
      W.wholeJob,
      'Slab on grade',
      'Paint',
      'Cleaning',
    ]);
    expect(screen.getByLabelText(W.forWhat)).toHaveValue('');
    await user.click(screen.getByRole('button', { name: W.remove }));
    expect(screen.queryByRole('textbox', { name: `Excavator ${W.h}` })).toBeNull();
  });

  it('nothing filled in: the line says so and Send asks nothing', async () => {
    world(server);
    const { user } = await openPage();
    await openToday(user);
    expect(screen.getByText(W.fillSomething, { selector: '.fp-sum' })).toBeInTheDocument();
    await user.click(sendButton());
    expect(posts(server)).toEqual([]);
    expect(status()).toContain(W.fillSomething);
    expect(screen.getAllByText(W.fillSomething)).toHaveLength(1); // said once
  });

  it('three people, 24 h. two items (the line of B 5)', async () => {
    world(server);
    const { user } = await openPage();
    await openToday(user);
    for (const name of ['Ben Clarke', 'Dave Miller', 'Ivan Petrov']) await user.type(person(name), '8');
    await user.type(quantity('Slab on grade'), '10');
    await user.type(quantity('Paint'), '2');
    expect(screen.getByText('3 people, 24 h. 2 items.')).toBeInTheDocument();
  });

  it.each([
    ['7,5', '7.5'],
    ['7.5', '7.5'],
    ['.5', '0.5'],
    ['24', '24'],
  ])('hours "%s" are sent as %s', async (typed, sent) => {
    world(server);
    server.on('POST', '/api/field/reports/', reply('stored_201'));
    const { user } = await openPage();
    await openToday(user);
    await user.type(person('Dave Miller'), typed);
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    expect(posts(server)[0].people).toEqual([{ person_id: ID.dave, hours: sent }]);
  });

  it.each([
    ['24.25', W.errOver24],
    ['-1', W.errNumber],
    ['8h', W.errNumber],
    ['7.555', W.errDecimals2],
  ])('hours "%s": "%s" at the field, nothing sent', async (typed, words) => {
    world(server);
    const { user } = await openPage();
    await openToday(user);
    await user.type(person('Dave Miller'), typed);
    expect(person('Dave Miller')).toHaveAccessibleDescription(words);
    await user.click(sendButton());
    expect(posts(server)).toEqual([]);
    expect(person('Dave Miller')).toHaveFocus();
  });

  it('quantities with three decimals are sent as typed; a fourth is refused', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', reply('stored_201'));
    const { user } = await openPage();
    await openToday(user);
    await user.type(quantity('Slab on grade'), '12,3456');
    expect(quantity('Slab on grade')).toHaveAccessibleDescription(W.errDecimals3);
    await user.clear(quantity('Slab on grade'));
    await user.type(quantity('Slab on grade'), '12,345');
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    expect(posts(server)[0].items).toEqual([{ job_item_id: ID.slab, quantity: '12.345', crew_hours: '0' }]);
  });
});

describe('the answers (B 6), with the server\'s real bodies', () => {
  async function typedAndSent(answer: Parameters<FakeServer['on']>[2]) {
    world(server);
    server.on('POST', '/api/field/reports/', answer, true);
    const { user } = await openPage();
    await openToday(user);
    await typeFirstReport(user);
    await user.click(sendButton());
    return user;
  }

  it('stored: "Sent. Thank you, Dave." and the report to read; the draft is taken away', async () => {
    await typedAndSent(reply('stored_201'));
    expect(await screen.findByText(W.sentThanks('Dave'))).toBeInTheDocument();
    expect(screen.getByText('Slab on grade · 10 m2 · 8 h')).toBeInTheDocument();
    expect(screen.getByText('Tomas Reyes · 7.5 h')).toBeInTheDocument();
    expect(screen.getByText('Canary loader · 4 h · Slab on grade')).toBeInTheDocument();
    expect(drafts()).toEqual({});
    // the message is said once, in the one live line
    expect(screen.getAllByText(W.sentThanks('Dave'))).toHaveLength(1);
    expect(screen.getByRole('status')).toHaveTextContent(W.sentThanks('Dave'));
  });

  it('quantity_over: the items by name and the question; "Yes, send it" sends the same report with confirm_more', async () => {
    const user = await typedAndSent(reply('quantity_over'));
    expect(await screen.findByText(W.quantityOver)).toBeInTheDocument();
    expect(screen.getByText('Slab on grade', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText(/today 1000 m2, 15 of 400 m2 so far/)).toBeInTheDocument();
    server.on('POST', '/api/field/reports/', reply('quantity_over_confirmed_201'));
    await user.click(screen.getByRole('button', { name: W.yesSendIt }));
    await screen.findByText(W.sentThanks('Dave'));
    const [first, second] = posts(server);
    expect(first.confirm_more).toBeUndefined();
    expect(second).toEqual({ ...first, confirm_more: true });
  });

  it('quantity_over: "Go back" sends nothing and keeps the form', async () => {
    const user = await typedAndSent(reply('quantity_over'));
    await screen.findByText(W.quantityOver);
    await user.click(screen.getByRole('button', { name: W.goBack }));
    expect(screen.queryByRole('button', { name: W.yesSendIt })).toBeNull();
    expect(person('Dave Miller')).toHaveValue('8');
    expect(posts(server)).toHaveLength(1);
  });

  it.each(['report_exists', 'report_changed'])(
    '%s: "This day was already sent.", the stored report, and "Correct it with my numbers" (a correction, a new key)',
    async (name) => {
      const user = await typedAndSent(reply(name));
      expect(await screen.findByText(W.alreadySent)).toBeInTheDocument();
      const hours = String(Number(S[name].body.report.people[0].hours));
      expect(screen.getByText(`Dave Miller · ${hours} h`)).toBeInTheDocument();
      server.on('POST', '/api/field/reports/', reply('correction_201'));
      await user.click(screen.getByRole('button', { name: W.correctWithMine }));
      await screen.findByText(W.sentThanks('Dave'));
      const [first, second] = posts(server);
      expect(second.replaces).toBe(S[name].body.report.id);
      expect(second.client_key).not.toBe(first.client_key);
      expect({ ...second, replaces: undefined, client_key: undefined }).toEqual({ ...first, client_key: undefined });
    },
  );

  it('report_exists with a report he may not correct: no correct button', async () => {
    await typedAndSent({ status: 409, body: { ...S.report_exists.body, report: { ...S.report_exists.body.report, may_correct: false } } });
    expect(await screen.findByText(W.alreadySent)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: W.correctWithMine })).toBeNull();
  });

  it('other_crew_sent (AM-542 A 4, not sent by the server yet): its words; Yes sends confirm_other_crew, Go back nothing', async () => {
    const words = 'Another crew already sent this day. Send yours too?';
    const user = await typedAndSent({ status: 409, body: { code: 'other_crew_sent', detail: words } });
    expect(await screen.findByText(words)).toBeInTheDocument();
    expect(posts(server)[0].confirm_other_crew).toBeUndefined();
    await user.click(screen.getByRole('button', { name: W.goBack }));
    expect(posts(server)).toHaveLength(1);
    server.on('POST', '/api/field/reports/', { status: 409, body: { code: 'other_crew_sent', detail: words } }, true);
    await user.click(sendButton());
    await screen.findByText(words);
    server.on('POST', '/api/field/reports/', reply('stored_201'));
    const yes = within(document.querySelector('.fp-panel') as HTMLElement).getByRole('button', { name: W.yes });
    expect(yes).toHaveAccessibleDescription(words);
    await user.click(yes);
    await screen.findByText(W.sentThanks('Dave'));
    const all = posts(server);
    expect(all).toHaveLength(3);
    expect(all[2]).toEqual({ ...all[0], confirm_other_crew: true });
  });

  it('a refusal at a person stands at that person (invalid_report)', async () => {
    await typedAndSent(reply('invalid_hours'));
    await screen.findByText(S.invalid_hours.body.detail);
    expect(person('Dave Miller')).toHaveAccessibleDescription('Too large.');
    expect(person('Tomas Reyes')).toHaveAccessibleDescription('Too small.');
    expect(person('Ben Clarke')).not.toHaveAccessibleDescription();
  });

  it('a refusal at an item and at equipment stands there', async () => {
    await typedAndSent({
      status: 400,
      body: {
        code: 'invalid_report',
        detail: S.invalid_hours.body.detail,
        problems: [
          { place: 'item 1', field: 'crew_hours', code: 'max_digits', detail: 'Too many digits.' },
          { place: 'equipment 1', field: 'machine_id', code: 'retired', detail: 'This equipment is retired.' },
        ],
      },
    });
    await screen.findByText(S.invalid_hours.body.detail);
    expect(crewHours('Slab on grade')).toHaveAccessibleDescription('Too many digits.');
    expect(screen.getByRole('textbox', { name: `Canary loader ${W.h}` })).toHaveAccessibleDescription('This equipment is retired.');
  });

  it.each(['report_locked', 'day_too_old', 'day_out_of_range'])('%s: the server\'s words', async (name) => {
    await typedAndSent(reply(name));
    expect(await screen.findByText(S[name].body.detail)).toBeInTheDocument();
    expect(sendButton()).toBeInTheDocument();
  });

  it("job_has_no_crew: the server's words", async () => {
    await typedAndSent({ status: 409, body: { code: 'job_has_no_crew', detail: 'Choose a crew for this job first.' } });
    expect(await screen.findByText('Choose a crew for this job first.')).toBeInTheDocument();
  });

  it('429: too many tries', async () => {
    await typedAndSent({ status: 429, body: { code: 'too_many_requests' } });
    expect(await screen.findByText(W.tooMany)).toBeInTheDocument();
  });

  it('the one answer at Send, the job opens again: "Something changed at the office", the fields read again, the typed numbers kept', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', reply('send_foreign_item_404'), true);
    const { user } = await openPage();
    await openToday(user);
    await typeFirstReport(user);
    await user.type(person('Ivan Petrov'), '8');
    // The job read again: Ivan Petrov has left the crew.
    const people = JOB.people.filter((p: any) => p.id !== ID.ivan);
    server.on('GET', `/api/field/jobs/${JOB_ID}/`, { status: 200, body: { ...JOB, people } });
    await user.click(sendButton());
    expect(await screen.findByText(W.officeChanged)).toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: `Ivan Petrov ${W.h}` })).toBeNull();
    expect(person('Dave Miller')).toHaveValue('8');
    expect(quantity('Slab on grade')).toHaveValue('10');
    expect(server.paths().filter((p) => p === `GET /api/field/jobs/${JOB_ID}/`)).toHaveLength(2);
    server.on('POST', '/api/field/reports/', reply('stored_201'));
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    const [first, second] = posts(server);
    expect(first.people.map((p: any) => p.person_id)).toContain(ID.ivan);
    expect(second.people.map((p: any) => p.person_id)).not.toContain(ID.ivan);
    expect(second.client_key).toBe(first.client_key);
  });

  it('the one answer at Send, the job does not open: "This link no longer works", the typed report stays readable', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', reply('send_foreign_item_404'));
    const { user } = await openPage();
    await openToday(user);
    await typeFirstReport(user);
    server.on('GET', `/api/field/jobs/${JOB_ID}/`, reply('one_answer'));
    await user.click(sendButton());
    expect(await screen.findByText(W.linkGone)).toBeInTheDocument();
    expect(person('Dave Miller')).toHaveValue('8');
    expect(person('Dave Miller')).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: W.send })).toBeNull();
  });

  it.each([
    ['no signal', 'network' as const],
    ['a 502 page', { status: 502, raw: '<html><body>502 Bad Gateway</body></html>' }],
    ['a 500', { status: 500, body: { code: 'server_error' } }],
  ])('%s: "Not sent. Your report is saved on this phone." and Send again', async (_n, answer) => {
    await typedAndSent(answer);
    expect(await screen.findByText(W.notSent)).toBeInTheDocument();
    expect(sendButton()).toBeEnabled();
    expect(Object.keys(drafts())).toHaveLength(1);
  });

  it('no answer in 30 s: not sent, saved', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', 'hang');
    const { user } = await openPage();
    await openToday(user);
    await user.type(person('Dave Miller'), '8');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      act(() => sendButton().click());
      await act(async () => {
        vi.advanceTimersByTime(29_500);
      });
      expect(screen.queryByText(W.notSent)).toBeNull();
      expect(screen.getByRole('button', { name: W.sending })).toBeDisabled();
      await act(async () => {
        vi.advanceTimersByTime(1_000);
      });
      expect(await screen.findByText(W.notSent)).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
    expect(Object.keys(drafts())).toHaveLength(1);
  });
});

describe('never twice, never wrong (B 7)', () => {
  it('a lost answer, then the same: the same key, the server answers 200 with what it stored, "Sent"', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', 'network', true);
    const { user } = await openPage();
    await openToday(user);
    await typeFirstReport(user);
    await user.click(sendButton());
    await screen.findByText(W.notSent);
    server.on('POST', '/api/field/reports/', reply('replay_200_same'));
    await user.click(sendButton());
    expect(await screen.findByText(W.sentThanks('Dave'))).toBeInTheDocument();
    const [a, b] = posts(server);
    expect(b.client_key).toBe(a.client_key);
    expect(b).toEqual(a);
  });

  it('a lost answer, then another number: the key stays, "Your first numbers arrived." and a correction with a new key', async () => {
    world(server);
    server.on('POST', '/api/field/reports/', 'network', true);
    const { user } = await openPage();
    await openToday(user);
    await typeFirstReport(user);
    await user.click(sendButton());
    await screen.findByText(W.notSent);
    await user.clear(person('Dave Miller'));
    await user.type(person('Dave Miller'), '9');
    server.on('POST', '/api/field/reports/', reply('replay_200_changed'), true);
    await user.click(sendButton());
    expect(await screen.findByText(W.firstArrived)).toBeInTheDocument();
    expect(screen.getByText('Dave Miller · 8 h')).toBeInTheDocument();
    server.on('POST', '/api/field/reports/', reply('correction_201'));
    await user.click(screen.getByRole('button', { name: W.correctWithMine }));
    await screen.findByText(W.sentThanks('Dave'));
    const [a, b, c] = posts(server);
    expect(b.client_key).toBe(a.client_key);
    expect(b.people[0]).toEqual({ person_id: ID.dave, hours: '9' });
    expect(c.client_key).not.toBe(a.client_key);
    expect(c.replaces).toBe(S.replay_200_changed.body.id);
    expect(c.people[0]).toEqual({ person_id: ID.dave, hours: '9' });
  });

  it('two taps on Send: one request', async () => {
    world(server);
    const held = server.hold('POST', '/api/field/reports/');
    server.on('POST', '/api/field/reports/', reply('stored_201'));
    const { user } = await openPage();
    await openToday(user);
    await typeFirstReport(user);
    const button = sendButton();
    await act(async () => {
      button.click();
      button.click();
      button.click();
    });
    await waitFor(() => expect(held.waiting).toBe(true));
    expect(screen.getByRole('button', { name: W.sending })).toBeDisabled();
    await act(async () => held.release());
    await screen.findByText(W.sentThanks('Dave'));
    expect(posts(server)).toHaveLength(1);
  });

  it('the answer after the page was closed and opened again: the same key, 200, "Sent"', async () => {
    world(server);
    const held = server.hold('POST', '/api/field/reports/');
    const first = await openPage();
    await openToday(first.user);
    await typeFirstReport(first.user);
    await first.user.click(sendButton());
    await waitFor(() => expect(held.waiting).toBe(true));
    first.unmount(); // the page is closed while the answer is on its way
    await act(async () => held.release(reply('stored_201')));
    expect(Object.keys(drafts())).toHaveLength(1);

    server.on('POST', '/api/field/reports/', reply('replay_200_same'));
    const again = await openPage();
    await again.user.click(screen.getByRole('button', { name: `${W.todaysReport} ${W.notSentYet}` }));
    expect(person('Dave Miller')).toHaveValue('8');
    expect(person('Tomas Reyes')).toHaveValue('7,5');
    await again.user.click(sendButton());
    expect(await screen.findByText(W.sentThanks('Dave'))).toBeInTheDocument();
    const [a, b] = posts(server);
    expect(b.client_key).toBe(a.client_key);
    expect(drafts()).toEqual({});
  });
});

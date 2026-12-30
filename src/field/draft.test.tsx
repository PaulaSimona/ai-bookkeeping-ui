// CON-6P commit 2 — the draft (AM-542 B 8; CON-T2 6.8): one per job and day,
// saved at every change, taken away when stored and after 7 days; under a
// hash of the secret, never the secret; no name, no job name. Storage that
// throws, is full, holds a broken value or another link's draft: the page
// works without it.
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_AGE_MS, linkTag } from './draft';
import { FakeServer } from './fake.testkit';
import { sha256Hex } from './sha256';
import { ID, JOB, JOB_ID, SECRET, drafts, openPage, openToday, person, posts, reply, sendButton, setHash, typeFirstReport, world } from './world.testkit';
import { W } from './words';

let server: FakeServer;
const NAME = `con6p.draft.${linkTag(SECRET)}.${JOB_ID}.2026-12-29`;

beforeEach(() => {
  server = new FakeServer();
  vi.stubGlobal('fetch', server.fetch);
  window.localStorage.clear();
  world(server);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  setHash('');
});

describe('kept on this phone', () => {
  it('saved at every change, under a hash of the secret; ids, hours, quantities, the notes and the key; no name, no job name, no secret', async () => {
    const { user } = await openPage();
    await user.click(screen.getByRole('button', { name: /Today's report/ }));
    expect(drafts()).toEqual({}); // only opened: not a draft
    await user.click(screen.getByRole('button', { name: W.yes }));
    expect(Object.keys(drafts())).toEqual([NAME]); // the first change
    await user.type(person('Dave Miller'), '8');
    expect(JSON.parse(drafts()[NAME]).people).toEqual({ [ID.dave]: '8' });
    await typeFirstReport(user);
    await user.type(screen.getByRole('textbox', { name: W.note }), 'Rebar delivered.');
    const raw = drafts()[NAME];
    const saved = JSON.parse(raw);
    expect(saved.people).toEqual({ [ID.dave]: '88', [ID.tomas]: '7,5' });
    // CON-6R (AM-556 A 2): Hours each 4, People not typed (it follows "Who worked"), a draft of the new kind
    expect(saved.items[ID.slab]).toEqual({ q: '10', h: '', e: '4' });
    expect(saved.pairs).toBe(1);
    expect(saved.machines).toEqual([expect.objectContaining({ id: ID.loader, item: ID.slab, h: '4' })]);
    expect(saved.note).toBe('Rebar delivered.');
    expect(saved.key).toMatch(/^[0-9a-f-]{36}$/);
    for (const word of [SECRET, 'Dave', 'Tomas', 'Miller', 'Slab', 'Canary', JOB.job_name, JOB.job_number, JOB.site_address]) {
      expect(raw).not.toContain(word);
      expect(NAME).not.toContain(word);
    }
    // The tag is not the server's stored hash of the secret (link_service.hash_of) nor a piece of it.
    expect(sha256Hex(SECRET)).not.toContain(linkTag(SECRET));
  });

  it('typed, closed, opened: the draft is there with its numbers', async () => {
    const first = await openPage();
    await openToday(first.user);
    await typeFirstReport(first.user);
    first.unmount();
    const again = await openPage();
    await again.user.click(screen.getByRole('button', { name: `${W.todaysReport} ${W.notSentYet}` }));
    expect(person('Dave Miller')).toHaveValue('8');
    expect(person('Tomas Reyes')).toHaveValue('7,5');
  });

  it('taken away when the report is stored', async () => {
    server.on('POST', '/api/field/reports/', reply('stored_201'));
    const { user } = await openPage();
    await openToday(user);
    await typeFirstReport(user);
    expect(Object.keys(drafts())).toHaveLength(1);
    await user.click(sendButton());
    await screen.findByText(W.sentThanks('Dave'));
    expect(drafts()).toEqual({});
  });

  it('taken away after 7 days', async () => {
    // AM-542 B 8's 7 days as a number of its own, not the page's constant.
    const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
    expect(MAX_AGE_MS).toBe(SEVEN_DAYS);
    const first = await openPage();
    await openToday(first.user);
    await first.user.type(person('Dave Miller'), '8');
    first.unmount();
    const t0 = JSON.parse(drafts()[NAME]).saved;
    vi.spyOn(Date, 'now').mockReturnValue(t0 + SEVEN_DAYS - 60_000);
    const second = await openPage();
    expect(screen.getByRole('button', { name: `${W.todaysReport} ${W.notSentYet}` })).toBeInTheDocument();
    expect(Object.keys(drafts())).toEqual([NAME]);
    second.unmount();
    vi.spyOn(Date, 'now').mockReturnValue(t0 + SEVEN_DAYS + 1);
    await openPage();
    expect(screen.getByRole('button', { name: W.todaysReport })).toBeInTheDocument();
    expect(drafts()).toEqual({});
  });

  it('one draft per job and day: another day has its own', async () => {
    const { user } = await openPage();
    await openToday(user);
    await user.type(person('Dave Miller'), '8');
    await user.click(screen.getByRole('button', { name: W.back }));
    await user.click(await screen.findByRole('button', { name: /Monday 28 December/ }));
    await user.click(screen.getByRole('button', { name: W.yes }));
    expect(person('Dave Miller')).toHaveValue('');
    await user.type(person('Dave Miller'), '6');
    expect(Object.keys(drafts()).sort()).toEqual([NAME.replace('2026-12-29', '2026-12-28'), NAME].sort());
  });
});

describe('storage that fails: the page works without it', () => {
  async function sendsAll() {
    server.on('POST', '/api/field/reports/', reply('stored_201'));
    const { user } = await openPage();
    await openToday(user);
    await typeFirstReport(user);
    expect(person('Dave Miller')).toHaveValue('8');
    await user.click(sendButton());
    expect(await screen.findByText(W.sentThanks('Dave'))).toBeInTheDocument();
    expect(posts(server)).toHaveLength(1);
  }

  it('storage that cannot be opened', async () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    await sendsAll();
  });

  it('storage that throws at every call', async () => {
    for (const m of ['getItem', 'setItem', 'removeItem', 'key'] as const) {
      vi.spyOn(Storage.prototype, m).mockImplementation(() => {
        throw new DOMException('denied', 'SecurityError');
      });
    }
    await sendsAll();
  });

  it('storage that is full', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    await sendsAll();
  });

  it.each([
    ['not JSON', '{"v":1,'],
    ['JSON of another shape', '{"v":1,"people":"8"}'],
    ['a number', '42'],
    ['a key that is not a key', JSON.stringify({ v: 1, link: linkTag(SECRET), job: JOB_ID, day: '2026-12-29', saved: 1, key: 'x', replaces: null, worked: 'yes', reason: '', why: '', note: '', people: {}, items: {}, opened: [], other: '', machines: [] })],
  ])('a broken value (%s): a fresh form, and the value taken away', async (_n, raw) => {
    window.localStorage.setItem(NAME, raw);
    const { user } = await openPage();
    expect(screen.getByRole('button', { name: W.todaysReport })).toBeInTheDocument();
    expect(window.localStorage.getItem(NAME)).toBeNull();
    await openToday(user);
    expect(person('Dave Miller')).toHaveValue('');
  });

  it("another link's draft for the same job and day is never shown", async () => {
    const other = linkTag('BBBBBBBBBBbbbbbbbbbb_-');
    const draft = {
      v: 1,
      link: other,
      job: JOB_ID,
      day: '2026-12-29',
      saved: Date.now(),
      key: '11111111-1111-4111-8111-111111111111',
      replaces: null,
      worked: 'yes',
      reason: '',
      why: '',
      note: 'theirs',
      people: { [ID.dave]: '5' },
      items: {},
      opened: [],
      other: '',
      machines: [],
    };
    const theirName = `con6p.draft.${other}.${JOB_ID}.2026-12-29`;
    window.localStorage.setItem(theirName, JSON.stringify(draft));
    // and one put under this link's name that says it is another link's
    window.localStorage.setItem(NAME, JSON.stringify(draft));
    const { user } = await openPage();
    expect(screen.getByRole('button', { name: W.todaysReport })).toBeInTheDocument();
    await openToday(user);
    expect(person('Dave Miller')).toHaveValue('');
    expect(screen.queryByDisplayValue('theirs')).toBeNull();
    expect(window.localStorage.getItem(theirName)).not.toBeNull(); // theirs is left alone
  });
});

// CON-3U commit 1 — /accounting/estimates: the four tiles, the list (newest
// first, paged, filtered), the result changed in its row, "No file yet" with
// "Download the template", "New estimate" (made first, then its file; a lost
// answer reads and asks, never a second number by itself), the empty list,
// another business chosen in the middle, two presses in one tick, privacy.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { CANCELLED, DROPPED, LOST, constructionOrg, renderEstimates, wireEstimates, type ApiMock, type EstWired } from '@/test/estimatesHarness';
import { seedPerson } from '@/test/constructionStub';
import { MAPLE, estId, seedMaple, type StubEstimate } from '@/test/estimatesStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: EstWired;
let saved: { name: string; href: string }[];
let released: string[];
let timers: (() => void)[];

beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireEstimates(mock, () => h.org.activeOrgId);
  w.cs.orgs['org-1'] = constructionOrg();
  w.cs.today = '2026-12-27';
  saved = [];
  released = [];
  timers = [];
  let n = 0;
  URL.createObjectURL = vi.fn(() => `blob:test/${(n += 1)}`);
  URL.revokeObjectURL = vi.fn((href: string) => {
    released.push(href);
  });
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ name: this.download, href: this.href });
  });
  const realSetTimeout = window.setTimeout;
  vi.spyOn(window, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => {
    if (ms === 10_000) {
      timers.push(fn);
      return 0 as unknown as ReturnType<typeof setTimeout>;
    }
    return realSetTimeout(fn, ms);
  }) as typeof setTimeout);
});
afterEach(() => vi.restoreAllMocks());

const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 30));
  });
const writes = () => w.sent().filter((s) => !s.startsWith('GET'));
const location = () => screen.getByTestId('location').textContent ?? '';
const table = () => screen.getByRole('table');
const tableRows = () => within(table()).getAllByRole('row').slice(1);
const rowOf = (number: string) => tableRows().find((r) => r.textContent?.includes(number))!;
const tile = (label: string) => screen.getByText(label, { selector: 'p' }).parentElement!;
const seed = (n: number, result: StubEstimate['result'] = 'pending', noBid = false) => {
  const out: StubEstimate[] = [];
  for (let i = 0; i < n; i += 1) {
    const e = w.es.createEstimate('org-1', { job_name: `Job ${i + 1}`, client_name: `Client ${i + 1}` });
    e.result = result;
    e.no_bid = noBid;
    out.push(e);
  }
  return out;
};

describe('the four tiles (estimates/summary/)', () => {
  it('Pending, Won, Lost counts and "You win 2 of 3" (won and lost only; did not bid is not lost); no sum of money', async () => {
    seed(1, 'pending');
    seed(2, 'won');
    seed(1, 'lost');
    seed(2, 'lost', true);
    renderEstimates();
    await waitFor(() => expect(within(tile('Pending')).getByText('1')).toBeInTheDocument());
    expect(within(tile('Won')).getByText('2')).toBeInTheDocument();
    expect(within(tile('Lost')).getByText('1')).toBeInTheDocument();
    expect(within(tile('You win')).getByText('2 of 3')).toBeInTheDocument();
    const tiles = tile('Pending').parentElement!;
    expect(tiles.textContent).not.toContain('$');
  });

  it('nothing decided yet: a dash and "Mark your estimates Won or Lost to see this"', async () => {
    seed(2, 'pending');
    seed(1, 'lost', true);
    renderEstimates();
    await waitFor(() => expect(within(tile('You win')).getByText('—')).toBeInTheDocument());
    expect(within(tile('You win')).getByText('Mark your estimates Won or Lost to see this')).toBeInTheDocument();
  });
});

describe('the list: newest first, paged, filtered', () => {
  it('Maple St: job and number, client, version, before GST as the server says, result; newest first', async () => {
    seed(1);
    seedMaple(w.es, 'org-1');
    renderEstimates();
    await waitFor(() => expect(tableRows()).toHaveLength(2));
    const maple = tableRows()[0];
    expect(within(maple).getByRole('link', { name: 'Maple St warehouse floor' })).toHaveAttribute('href', expect.stringMatching(/^\/accounting\/estimates\/[0-9a-f-]+$/));
    expect(maple.textContent).toContain('EST-26-002');
    expect(maple.textContent).toContain('Harbourview Property Group');
    expect(maple.textContent).toContain('V2');
    expect(maple.textContent).toContain('$78,000.00');
    expect(within(maple).getByRole('combobox')).toHaveDisplayValue('Pending');
    expect(within(table()).getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Estimate', 'Client', 'Version', 'Before GST', 'Result']);
    expect(tableRows()[1].textContent).toContain('EST-26-001');
    expect(w.sent().filter((s) => s.startsWith('GET /estimates'))).toEqual(['GET /estimates/summary/', 'GET /estimates/?page=1&page_size=50']);
  });

  it('60 estimates: 50 on the first page, "Next" asks for page 2 and puts it in the address', async () => {
    const user = userEvent.setup();
    seed(60);
    renderEstimates();
    await waitFor(() => expect(tableRows()).toHaveLength(50));
    expect(screen.getByText('1–50 of 60')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(tableRows()).toHaveLength(10));
    expect(w.sent()).toContain('GET /estimates/?page=2&page_size=50');
    expect(location()).toBe('/accounting/estimates?page=2');
  });

  it('the filter sends ?result= and stands in the address; reload keeps it; the chip says it is on', async () => {
    const user = userEvent.setup();
    seed(2, 'won');
    seed(1, 'lost', true);
    const view = renderEstimates();
    await waitFor(() => expect(tableRows()).toHaveLength(3));
    await user.click(screen.getByRole('button', { name: 'We did not bid' }));
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    expect(w.sent()).toContain('GET /estimates/?page=1&page_size=50&result=did_not_bid');
    expect(location()).toBe('/accounting/estimates?result=did_not_bid');
    expect(screen.getByRole('button', { name: 'We did not bid' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
    view.unmount();
    renderEstimates({ path: '/accounting/estimates?result=won' });
    await waitFor(() => expect(tableRows()).toHaveLength(2));
    expect(screen.getByRole('button', { name: 'Won' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('a filter with nothing in it: "No estimates here."', async () => {
    const user = userEvent.setup();
    seed(1);
    renderEstimates();
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    await user.click(screen.getByRole('button', { name: 'Won' }));
    expect(await screen.findByText('No estimates here.')).toBeInTheDocument();
  });

  it('the list read fails: its words and Try again, which reads it again', async () => {
    const user = userEvent.setup();
    seed(1);
    w.answerNext('GET', (u) => u.endsWith('/estimates/'), { status: 503, data: {} });
    renderEstimates();
    expect(await screen.findByText('Could not load the estimates.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(tableRows()).toHaveLength(1));
  });
});

describe('the result, changed in its row', () => {
  it('Pending → Lost: one POST, the row says Lost, the counts are read again', async () => {
    const user = userEvent.setup();
    seedMaple(w.es, 'org-1');
    renderEstimates();
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    const summaries = () => w.sent().filter((s) => s === 'GET /estimates/summary/').length;
    const before = summaries();
    await user.selectOptions(within(rowOf('EST-26-001')).getByRole('combobox'), 'Lost');
    await waitFor(() => expect(within(rowOf('EST-26-001')).getByRole('combobox')).toHaveDisplayValue('Lost'));
    expect(writes()).toEqual([expect.stringMatching(/^POST \/estimates\/[^/]+\/result\/$/)]);
    expect(w.es.data['org-1'].estimates[0].result).toBe('lost');
    await waitFor(() => expect(summaries()).toBe(before + 1));
  });

  // CON-4U (restated, report §2 R1): CON-4 refuses every "won" from the list
  // (estimate_service.set_result, origin/con/con4-jobs 860ebf8); the CON-3
  // stand-in does not know it, so the test gives CON-4's answer.
  // AM-520 A R14 (F-10): the way to the acceptance only when a version is in force: V1 here.
  it('Won: the server\'s won_by_acceptance words in that row and the way to the acceptance; it stays Pending', async () => {
    const user = userEvent.setup();
    seedMaple(w.es, 'org-1');
    renderEstimates();
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    w.answerNext('POST', (u) => u.endsWith('/result/'), {
      status: 409,
      data: { code: 'won_by_acceptance', detail: 'An estimate is won when the client accepts it. Use Accept.' },
    });
    await user.selectOptions(within(tableRows()[0]).getByRole('combobox'), 'Won');
    expect(await within(tableRows()[0]).findByText('An estimate is won when the client accepts it. Use Accept.')).toBeInTheDocument();
    expect(within(tableRows()[0]).getByRole('combobox')).toHaveDisplayValue('Pending');
    const way = within(tableRows()[0]).getByRole('link', { name: 'Client accepted, open the job' });
    expect(way.getAttribute('href')).toMatch(/^\/accounting\/estimates\/[^/?]+\?accept=1$/);
  });

  // CON-4U (restated, report §2 R2): Lost, since CON-4 refuses Won from the list.
  it('a lost answer, the server did it: the estimate is read and the row says Lost, nothing is sent again', async () => {
    const user = userEvent.setup();
    seedMaple(w.es, 'org-1');
    renderEstimates();
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    w.answerNext('POST', (u) => u.endsWith('/result/'), LOST);
    await user.selectOptions(within(rowOf('EST-26-001')).getByRole('combobox'), 'Lost');
    await waitFor(() => expect(within(rowOf('EST-26-001')).getByRole('combobox')).toHaveDisplayValue('Lost'));
    expect(writes()).toHaveLength(1);
    expect(w.sent().some((s) => /^GET \/estimates\/[^/]+\/$/.test(s))).toBe(true);
    expect(rowOf('EST-26-001').textContent).not.toContain('not changed');
  });

  // CON-4U (restated, report §2 R3): Lost, since CON-4 refuses Won from the list.
  it('a lost answer, the server did not: "The result was not changed." and the row shows what the server holds', async () => {
    const user = userEvent.setup();
    seedMaple(w.es, 'org-1');
    renderEstimates();
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    w.answerNext('POST', (u) => u.endsWith('/result/'), DROPPED);
    await user.selectOptions(within(rowOf('EST-26-001')).getByRole('combobox'), 'Lost');
    expect(await within(rowOf('EST-26-001')).findByText('The result was not changed.')).toBeInTheDocument();
    expect(within(rowOf('EST-26-001')).getByRole('combobox')).toHaveDisplayValue('Pending');
  });

  // CON-4U (restated, report §2 R4): lost then did_not_bid, since CON-4 refuses Won from the list.
  it('two changes in one tick make one POST', async () => {
    seedMaple(w.es, 'org-1');
    renderEstimates();
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    const select = within(rowOf('EST-26-001')).getByRole('combobox');
    act(() => {
      fireEvent.change(select, { target: { value: 'lost' } });
      fireEvent.change(select, { target: { value: 'did_not_bid' } });
    });
    await settle();
    expect(writes()).toHaveLength(1);
  });
});

describe('"No file yet": the template of the estimate', () => {
  it('"Download the template": the bytes through the api (a blob), saved under the server\'s name, the address released after', async () => {
    const user = userEvent.setup();
    seed(1);
    renderEstimates();
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    const row = tableRows()[0];
    expect(row.textContent).toContain('No file yet');
    await user.click(within(row).getByRole('button', { name: 'Download the template' }));
    await waitFor(() => expect(saved).toEqual([{ name: 'Estimate EST-26-001 V1.xlsx', href: 'blob:test/1' }]));
    const call = w.configs().find((c) => c.url.endsWith('/template.xlsx'))!;
    expect(call.config).toEqual({ responseType: 'blob' });
    expect(released).toEqual([]);
    timers.forEach((t) => t());
    expect(released).toEqual(['blob:test/1']);
  });

  it('list_too_long: the server\'s sentence under the button, no file', async () => {
    const user = userEvent.setup();
    seed(1);
    w.es.of('org-1').listTooLong = 'The template has room for 40 crews; this company has 41. Archive the ones you no longer use, then download again.';
    renderEstimates();
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    await user.click(within(tableRows()[0]).getByRole('button', { name: 'Download the template' }));
    expect(await within(tableRows()[0]).findByText('The template has room for 40 crews; this company has 41. Archive the ones you no longer use, then download again.')).toBeInTheDocument();
    expect(saved).toEqual([]);
  });
});

describe('"New estimate": made first, then its file', () => {
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: 'New estimate' }));
    return screen.getByRole('form', { name: 'New estimate' });
  };
  const create = (form: HTMLElement) => within(form).getByRole('button', { name: 'Create and download the template' });

  it('no job name: the button is off and a press sends nothing; it looks off (pale, not-allowed)', async () => {
    const user = userEvent.setup();
    renderEstimates();
    const form = await open(user);
    expect(create(form)).toHaveAttribute('aria-disabled', 'true');
    expect(create(form).className).toContain('aria-disabled:opacity-40');
    await user.click(create(form));
    await settle();
    expect(writes()).toEqual([]);
  });

  it('Maple St typed: one POST with the box\'s words, then the template; "EST-26-001 is made. Its Excel file is downloading."; the list shows it', async () => {
    const user = userEvent.setup();
    const erin = seedPerson(w.cs.orgs['org-1'], { full_name: 'Erin Estimator', office_roles: ['estimator'] });
    seedPerson(w.cs.orgs['org-1'], { full_name: 'Paul Super', office_roles: ['superintendent'] });
    renderEstimates();
    const form = await open(user);
    await user.type(within(form).getByLabelText('Project name'), 'Maple St warehouse floor');
    await user.selectOptions(within(form).getByLabelText('Client'), 'New client: type the name in the next field');
    await user.type(within(form).getByLabelText("Client's name"), 'Harbourview Property Group');
    await user.type(within(form).getByLabelText('Contact'), 'M. Chen');
    await user.type(within(form).getByLabelText('Project address'), '1480 Maple St, Burnaby');
    const estimators = within(within(form).getByLabelText('Estimator')).getAllByRole('option').map((o) => o.textContent);
    expect(estimators).toEqual(['No estimator', 'Erin Estimator']);
    await user.selectOptions(within(form).getByLabelText('Estimator'), 'Erin Estimator');
    await user.click(create(form));
    expect(await screen.findByText('EST-26-001 is made. Its Excel file is downloading.')).toBeInTheDocument();
    const post = w.configs().find((c) => c.method === 'POST')!;
    expect(post.body).toEqual({
      job_name: 'Maple St warehouse floor', client_name: 'Harbourview Property Group', client_contact: 'M. Chen',
      site_address: '1480 Maple St, Burnaby', estimator_id: erin.id,
    });
    expect(saved.map((s) => s.name)).toEqual(['Estimate EST-26-001 V1.xlsx']);
    expect(writes()).toHaveLength(1);
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    expect(screen.queryByRole('form', { name: 'New estimate' })).toBeNull();
  });

  it('a customer of the books: client_id is sent, not a name', async () => {
    const user = userEvent.setup();
    w.es.of('org-1').clients.push({ id: estId('c11'), name: 'Lakeside Developments', is_client: true, archived: false });
    renderEstimates();
    const form = await open(user);
    await user.type(within(form).getByLabelText('Project name'), 'Pacific Ave demolition');
    await waitFor(() => expect(within(within(form).getByLabelText('Client')).getAllByRole('option').map((o) => o.textContent)).toContain('Lakeside Developments'));
    await user.selectOptions(within(form).getByLabelText('Client'), 'Lakeside Developments');
    await user.click(create(form));
    await screen.findByText(/is made/);
    expect(w.configs().find((c) => c.method === 'POST')!.body).toEqual({ job_name: 'Pacific Ave demolition', client_id: w.es.of('org-1').clients[0].id });
  });

  it('a refused body: the server\'s words at their field and in the banner; nothing is made', async () => {
    const user = userEvent.setup();
    renderEstimates();
    const form = await open(user);
    await user.type(within(form).getByLabelText('Project name'), 'Oak Crescent walkway');
    w.answerNext('POST', (u) => u.endsWith('/estimates/'), {
      status: 400,
      data: { code: 'invalid_estimate', detail: 'The estimate has problems.', problems: [{ place: 'client_id', field: 'client_id', code: 'not_found', detail: 'Not found.' }] },
    });
    await user.click(create(form));
    expect(await within(form).findByText('The estimate has problems.')).toBeInTheDocument();
    expect(within(form).getByLabelText('Client')).toHaveAttribute('aria-invalid', 'true');
    expect(within(form).getByText('Not found.')).toBeInTheDocument();
    expect(saved).toEqual([]);
  });

  it('the estimate is made but only the file fails: "EST-26-001 is made, but its Excel file could not be downloaded."; its row offers "Download the template"', async () => {
    const user = userEvent.setup();
    renderEstimates();
    const form = await open(user);
    await user.type(within(form).getByLabelText('Project name'), 'Birch Lane patio');
    w.answerNext('GET', (u) => u.endsWith('/template.xlsx'), { status: 503, data: {} });
    await user.click(create(form));
    expect(await screen.findByText('EST-26-001 is made, but its Excel file could not be downloaded.')).toBeInTheDocument();
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    expect(within(tableRows()[0]).getByRole('button', { name: 'Download the template' })).toBeInTheDocument();
    expect(w.es.data['org-1'].estimates).toHaveLength(1);
  });

  it('a lost answer, the server made it: the list is read, the box asks; "Yes, this one" downloads its file; one POST, one number', async () => {
    const user = userEvent.setup();
    renderEstimates();
    const form = await open(user);
    await user.type(within(form).getByLabelText('Project name'), 'Kingsway parkade repair');
    w.answerNext('POST', (u) => u.endsWith('/estimates/'), LOST);
    await user.click(create(form));
    const ask = await within(form).findByRole('group', { name: 'We could not hear back from the server. Is one of these the estimate you just made?' });
    expect(ask.textContent).toContain('EST-26-001');
    expect(create(form)).toHaveAttribute('aria-disabled', 'true');
    await user.click(create(form));
    await user.click(within(ask).getByRole('button', { name: 'Yes, this one' }));
    expect(await screen.findByText('EST-26-001 is made. Its Excel file is downloading.')).toBeInTheDocument();
    expect(writes()).toHaveLength(1);
    expect(w.es.data['org-1'].estimates).toHaveLength(1);
  });

  it('a lost answer, nothing was made: "The estimate is not saved. Press the button again to make it."; nothing is sent by itself', async () => {
    const user = userEvent.setup();
    renderEstimates();
    const form = await open(user);
    await user.type(within(form).getByLabelText('Project name'), 'Kingsway parkade repair');
    w.answerNext('POST', (u) => u.endsWith('/estimates/'), DROPPED);
    await user.click(create(form));
    expect(await within(form).findByText('The estimate is not saved. Press the button again to make it.')).toBeInTheDocument();
    expect(writes()).toHaveLength(1);
    expect(w.es.data['org-1'].estimates).toHaveLength(0);
  });

  it('a lost answer and the read fails: "Could not check what was saved." with "Check again"', async () => {
    const user = userEvent.setup();
    renderEstimates();
    const form = await open(user);
    await user.type(within(form).getByLabelText('Project name'), 'Kingsway parkade repair');
    w.answerNext('POST', (u) => u.endsWith('/estimates/'), LOST);
    w.answerNext('GET', (u) => u.endsWith('/estimates/'), { status: 503, data: {} });
    await user.click(create(form));
    expect(await within(form).findByText('Could not check what was saved.')).toBeInTheDocument();
    await user.click(within(form).getByRole('button', { name: 'Check again' }));
    expect(await within(form).findByRole('group', { name: /Is one of these the estimate you just made\?/ })).toBeInTheDocument();
    expect(writes()).toHaveLength(1);
  });

  it('two presses in one tick make one estimate', async () => {
    const user = userEvent.setup();
    renderEstimates();
    const form = await open(user);
    await user.type(within(form).getByLabelText('Project name'), 'Cedar Ave drywall');
    act(() => {
      create(form).click();
      create(form).click();
    });
    await screen.findByText(/is made/);
    expect(writes()).toHaveLength(1);
  });
});

describe('an empty list shows the way in', () => {
  it('three lines and one link, "Your people, crews and equipment", to Settings → Construction', async () => {
    renderEstimates();
    expect(await screen.findByText('Make an estimate: it gets its own number and its Excel file.')).toBeInTheDocument();
    expect(screen.getByText('Fill in the Excel file on your computer.')).toBeInTheDocument();
    expect(screen.getByText('Upload it here: we read it and keep every version.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Your people, crews and equipment' })).toHaveAttribute('href', '/settings?tab=construction');
  });
});

describe('another business chosen in the middle', () => {
  it('the first business\'s list answers late: it is dropped; the second\'s list and counts show', async () => {
    seedMaple(w.es, 'org-1');
    w.cs.orgs['org-2'] = constructionOrg();
    w.es.createEstimate('org-2', { job_name: 'Fraser bridge deck' });
    const release = w.holdNext('GET', (u) => u.endsWith('/estimates/'));
    const view = renderEstimates();
    await waitFor(() => expect(w.sent()).toContain('GET /estimates/?page=1&page_size=50'));
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await waitFor(() => expect(screen.getAllByText('Fraser bridge deck').length).toBeGreaterThan(0));
    await settle();
    expect(screen.queryByText('Maple St warehouse floor')).toBeNull();
    expect(document.body.textContent).not.toContain('78,000.00');
  });
});

describe('another business chosen while "New estimate" waits (commit 3, useOrgNow)', () => {
  const open = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: 'New estimate' }));
    return screen.findByRole('form', { name: 'New estimate' });
  };
  const create = (form: HTMLElement) => within(form).getByRole('button', { name: 'Create and download the template' });
  it('the estimate is made in the first business, the answer comes after the change: no template is asked for, no words', async () => {
    w.cs.orgs['org-2'] = constructionOrg();
    const user = userEvent.setup();
    const view = renderEstimates();
    const form = await open(user);
    await user.type(within(form).getByLabelText('Project name'), 'Kingsway parkade repair');
    const release = w.holdNext('POST', (u) => u.endsWith('/estimates/'));
    await user.click(create(form));
    await waitFor(() => expect(writes()).toHaveLength(1));
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle();
    expect(w.sent().filter((s) => s.endsWith('template.xlsx'))).toEqual([]);
    expect(screen.queryByText(/is made/)).toBeNull();
    expect(saved).toEqual([]);
  });
});

describe('privacy', () => {
  it('no amount, name or job in the address or the console; the list holds no money in a store', async () => {
    const log = vi.spyOn(console, 'log');
    const warn = vi.spyOn(console, 'warn');
    seedMaple(w.es, 'org-1');
    renderEstimates();
    await waitFor(() => expect(tableRows()).toHaveLength(1));
    expect(location()).toBe('/accounting/estimates');
    for (const spy of [log, warn]) expect(JSON.stringify(spy.mock.calls)).not.toMatch(/78,?000|Maple|Harbourview/);
    expect(JSON.stringify(window.localStorage)).not.toMatch(/78,?000|Maple/);
    expect(JSON.stringify(window.sessionStorage)).not.toMatch(/78,?000|Maple/);
    expect(MAPLE.v2_201.contract_amount).toBe('78000.00');
  });

  it('a cancelled read is silence (no words); the page reads again when asked', async () => {
    w.answerNext('GET', (u) => u.endsWith('/estimates/'), CANCELLED);
    renderEstimates();
    await settle();
    expect(screen.queryByText('Could not load the estimates.')).toBeNull();
  });
});

// CON-3U commit 2 — /accounting/estimates/<id>: the header, the versions (the
// one in force first), the items of the version shown (a block per item under
// 768 px), the indirect costs, the contract; every number the server's.
// "Download to revise" (version_too_long: the server's sentence, no file, no
// try again), "Change the details" (one PATCH, the server's notes; a lost
// answer reads the estimate), 404, another business chosen, privacy.
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { CANCELLED, LOST, constructionOrg, renderEstimates, wireEstimates, type ApiMock, type EstWired } from '@/test/estimatesHarness';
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
  // dfe127c setup_serializers.py:110: the owner's settings answer carries the company's day.
  w.cs.sendsToday = true;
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
const pathOf = (e: StubEstimate, v?: number) => `/accounting/estimates/${e.id}${v ? `?v=${v}` : ''}`;
const open = (e: StubEstimate, v?: number) => renderEstimates({ path: pathOf(e, v) });
const versionButton = (name: RegExp) => screen.getByRole('button', { name });
const itemsTable = () => screen.getByRole('table');
const contract = () => screen.getByRole('heading', { name: 'Contract' }).parentElement!;
const amountOf = (box: HTMLElement, label: string) => within(box).getByText(label, { selector: 'dt' }).nextElementSibling?.textContent;
const reviseButton = () => screen.getByRole('button', { name: 'Download to revise' });

// A version answer with n items, each with `lines` crew lines and `mats`
// material lines, numbers made up but each one carried as the server says.
const bigRecipe = (n: number, lines: number, mats: number) => {
  const base = JSON.parse(JSON.stringify(MAPLE.v2_201));
  const one = base.items[0];
  base.items = Array.from({ length: n }, (_, i) => ({
    ...one,
    position: i + 1,
    description: `Item ${i + 1}`,
    item_total: `${1000 + i}.00`,
    resource_lines: Array.from({ length: lines }, (_, j) => ({ ...one.resource_lines[0], position: j + 1, name: `Crew ${j + 1}`, label: `Crew ${j + 1}` })),
    material_lines: Array.from({ length: mats }, (_, j) => ({ ...one.material_lines[0], position: j + 1, name: `Stuff ${j + 1}` })),
  }));
  return base;
};

describe('Maple St: the estimate as the server holds it', () => {
  it('header: job, number, client, address, contact; "Change the details"; two reads (estimate, V2)', async () => {
    const e = seedMaple(w.es, 'org-1');
    open(e);
    expect(await screen.findByRole('heading', { name: 'Maple St warehouse floor', level: 1 })).toBeInTheDocument();
    expect(screen.getByText('EST-26-001')).toBeInTheDocument();
    for (const t of ['Harbourview Property Group', '1480 Maple St, Burnaby', 'M. Chen']) expect(screen.getByText(t)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change the details' })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('table')).toBeInTheDocument());
    expect(w.sent().filter((s) => s.includes('/estimates/'))).toEqual([`GET /estimates/${e.id}/`, `GET /estimates/${e.id}/versions/2/`]);
  });

  it('the versions as buttons, the one in force first: "V2, in force" (date, note, from Excel, 78,000.00), then "V1, replaced" (typed, 80,452.00)', async () => {
    const e = seedMaple(w.es, 'org-1');
    open(e);
    const group = (await screen.findByRole('heading', { name: 'Versions' })).parentElement!;
    const buttons = within(group).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([
      'V2, in forceDec 26, 2026 · Slab at 15 % · from Excel$78,000.00',
      'V1, replacedDec 26, 2026 · typed$80,452.00',
    ]);
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');
    expect(buttons[1]).toHaveAttribute('aria-pressed', 'false');
  });

  it('the items of V2 with the server\'s numbers: quantity and unit, crew with its lines ("Crew 1, 80 h"), markup, indirect costs, unit price, item total', async () => {
    const e = seedMaple(w.es, 'org-1');
    open(e);
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
    const rows = within(itemsTable()).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(MAPLE.v2_201.items.length);
    const slab = rows[0];
    expect(within(slab).getByRole('rowheader').textContent).toBe('Slab on grade400 m2');
    expect(slab.textContent).toContain('Crew 1, 80 h');
    expect(slab.textContent).toContain('15%');
    const item = MAPLE.v2_201.items[0];
    const fmt = (v: string) => `$${Number(v).toLocaleString('en-CA', { minimumFractionDigits: 2 })}`;
    for (const k of ['crew_cost', 'material_cost', 'indirect_share', 'unit_price', 'item_total']) {
      if (item[k] !== '0.00') expect(slab.textContent).toContain(fmt(item[k]));
    }
    expect(rows.map((r) => r.lastElementChild?.textContent)).toEqual(['$60,252.00', '$13,518.00', '$4,230.00']);
    expect(within(itemsTable()).getByRole('columnheader', { name: 'Materials, PST included' })).toBeInTheDocument();
  });

  it('under 768 px a block per item carries the same numbers (the table and the blocks are both in the page; CSS picks one)', async () => {
    const e = seedMaple(w.es, 'org-1');
    open(e);
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
    const blocks = itemsTable().closest('section')!.querySelector('ul.md\\:hidden')!;
    expect(blocks).not.toBeNull();
    const items = within(blocks as HTMLElement).getAllByRole('listitem').filter((li) => li.parentElement === blocks);
    expect(items).toHaveLength(3);
    expect(items[0].textContent).toContain('Slab on grade');
    expect(items[0].textContent).toContain('$60,252.00');
    expect([...itemsTable().closest('div')!.classList]).toEqual(expect.arrayContaining(['hidden', 'md:block']));
    expect((blocks as HTMLElement).classList).toContain('md:hidden');
  });

  it('indirect costs and their spread; the contract: cost of items, indirect costs, planned profit, before tax, GST 5%, with GST; the sentence for the client', async () => {
    const e = seedMaple(w.es, 'org-1');
    open(e);
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
    const indirect = screen.getByRole('heading', { name: 'Indirect costs' }).parentElement!;
    for (const c of MAPLE.v2_201.indirect_costs) expect(indirect.textContent).toContain(c.name);
    expect(amountOf(indirect, 'Spread over the items')).toBe('$4,990.00');
    const box = contract();
    expect(amountOf(box, 'Cost of the items')).toBe('$63,185.00');
    expect(amountOf(box, 'Indirect costs')).toBe('$4,990.00');
    expect(amountOf(box, 'Planned profit')).toBe('$9,825.00');
    expect(amountOf(box, 'Total contract amount, before tax')).toBe('$78,000.00');
    expect(amountOf(box, 'GST 5%')).toBe('$3,900.00');
    expect(amountOf(box, 'Total contract with GST')).toBe('$81,900.00');
    expect(screen.getByText('The client sees only quantities, unit prices and totals. Hours, costs, markup and indirect costs stay with you.')).toBeInTheDocument();
    expect(screen.getByText('To change a number, download the file, change it in Excel and upload it.')).toBeInTheDocument();
    // CON-4U (restated, report §2a R5, Paula's ruling): V2 in force, nothing accepted: the button stands there.
    expect(screen.getByRole('button', { name: 'Client accepted, open the job' })).toBeInTheDocument();
  });

  it('every number is the server\'s: a version whose total is not the sum of its items shows the server\'s total', async () => {
    const e = seedMaple(w.es, 'org-1', 0);
    const recipe = JSON.parse(JSON.stringify(MAPLE.v2_201));
    recipe.contract_amount = '12345.67';
    recipe.items[0].item_total = '1.11';
    w.es.storeVersion(e, recipe, 'upload');
    open(e);
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
    expect(amountOf(contract(), 'Total contract amount, before tax')).toBe('$12,345.67');
    expect(within(itemsTable()).getAllByRole('row')[1].lastElementChild?.textContent).toBe('$1.11');
  });

  // AM-520 A R6: the books have no GET of one counterparty (405); the name is found in the customers' list.
  it('a customer of the books: its name is found in the customers\' list (one read of one page)', async () => {
    const e = seedMaple(w.es, 'org-1');
    const id = estId('c11');
    w.es.of('org-1').clients.push({ id, name: 'Harbourview Holdings Ltd', is_client: true, archived: false });
    e.client_id = id;
    e.client_name = '';
    open(e);
    expect(await screen.findByText('Harbourview Holdings Ltd')).toBeInTheDocument();
    expect(w.sent().filter((s) => s.startsWith('GET /counterparties/'))).toEqual(['GET /counterparties/?role=client&page=1&page_size=200']);
  });

  it('a pending estimate whose price date is past: yellow "The price was valid until Jan 25"; won: no such line', async () => {
    const e = seedMaple(w.es, 'org-1');
    w.cs.today = '2027-02-01';
    const view = open(e);
    expect(await screen.findByText('The price was valid until Jan 25')).toBeInTheDocument();
    view.unmount();
    e.result = 'won';
    open(e);
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
    expect(screen.queryByText(/The price was valid until/)).toBeNull();
  });

  it('price date not yet past: no line', async () => {
    const e = seedMaple(w.es, 'org-1');
    open(e);
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
    expect(screen.queryByText(/The price was valid until/)).toBeNull();
  });
});

describe('an old version', () => {
  it('V1 pressed: one read of versions/1/, its numbers, the grey line "You are looking at V1. V2 is in force.", ?v=1 in the address', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    open(e);
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
    await user.click(versionButton(/^V1, replaced/));
    expect(await screen.findByText('You are looking at V1. V2 is in force.')).toBeInTheDocument();
    await waitFor(() => expect(amountOf(contract(), 'Total contract amount, before tax')).toBe('$80,452.00'));
    expect(location()).toBe(pathOf(e, 1));
    expect(versionButton(/^V1, replaced/)).toHaveAttribute('aria-pressed', 'true');
    await user.click(versionButton(/^V2, in force/));
    expect(screen.queryByText(/You are looking at/)).toBeNull();
    expect(location()).toBe(pathOf(e));
    await user.click(versionButton(/^V1, replaced/));
    expect(w.sent().filter((s) => s.endsWith('/versions/1/'))).toHaveLength(1);
  });

  it('a bookmark with ?v=1 opens V1; ?v=9 (no such version) opens the one in force', async () => {
    const e = seedMaple(w.es, 'org-1');
    const view = open(e, 1);
    expect(await screen.findByText('You are looking at V1. V2 is in force.')).toBeInTheDocument();
    view.unmount();
    open(e, 9);
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
    expect(screen.queryByText(/You are looking at/)).toBeNull();
    expect(w.sent()).not.toContain(`GET /estimates/${e.id}/versions/9/`);
  });
});

describe('"Download to revise"', () => {
  it('the version shown: one GET of versions/<n>/template.xlsx as a blob, saved under the server\'s name, the address released after', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    open(e);
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
    await user.click(reviseButton());
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].name).toBe('Estimate EST-26-001 V3.xlsx');
    const call = w.configs().find((c) => c.url.endsWith('/versions/2/template.xlsx'))!;
    expect((call.config as { responseType?: string }).responseType).toBe('blob');
    expect(released).toEqual([]);
    timers.forEach((t) => t());
    expect(released).toEqual([saved[0].href]);
  });

  it('version_too_long: the server\'s sentence under the button, no file, the button off for that version (no try again)', async () => {
    const e = seedMaple(w.es, 'org-1', 0);
    w.es.storeVersion(e, bigRecipe(2, 1, 31), 'upload');
    const user = userEvent.setup();
    open(e);
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
    await user.click(reviseButton());
    expect(await screen.findByText('This version has 62 material lines; the Excel file has room for 60. It cannot be revised in Excel.')).toBeInTheDocument();
    expect(saved).toEqual([]);
    expect(reviseButton()).toHaveAttribute('aria-disabled', 'true');
    expect(reviseButton()).toHaveAccessibleDescription('This version has 62 material lines; the Excel file has room for 60. It cannot be revised in Excel.');
    await user.click(reviseButton());
    expect(w.sent().filter((s) => s.endsWith('template.xlsx'))).toHaveLength(1);
    expect(screen.queryByRole('button', { name: /Try again/ })).toBeNull();
  });

  it('list_too_long: the server\'s sentence; the button stays on (archive, then download again)', async () => {
    const e = seedMaple(w.es, 'org-1');
    w.es.of('org-1').listTooLong = 'The template has room for 40 crews; this company has 41. Archive the ones you no longer use, then download again.';
    const user = userEvent.setup();
    open(e);
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
    await user.click(reviseButton());
    expect(await screen.findByText(/this company has 41\. Archive the ones you no longer use/)).toBeInTheDocument();
    expect(reviseButton()).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('two presses in one tick: one GET', async () => {
    const e = seedMaple(w.es, 'org-1');
    open(e);
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
    act(() => {
      reviseButton().click();
      reviseButton().click();
    });
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(w.sent().filter((s) => s.endsWith('template.xlsx'))).toHaveLength(1);
  });
});

describe('60 items, 200 lines', () => {
  it('a version of 60 items with 200 crew lines in all shows every item and line; revise says the server\'s room sentence', async () => {
    const e = seedMaple(w.es, 'org-1', 0);
    const recipe = bigRecipe(60, 0, 0);
    for (let i = 0; i < 200; i += 1) recipe.items[i % 60].resource_lines.push({ ...MAPLE.v2_201.items[0].resource_lines[0], position: i + 1, label: `Crew ${i + 1}`, name: `Crew ${i + 1}` });
    w.es.storeVersion(e, recipe, 'upload');
    const user = userEvent.setup();
    open(e);
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
    expect(within(itemsTable()).getAllByRole('row')).toHaveLength(61);
    expect(itemsTable().textContent).toContain('Crew 200, 80 h');
    expect(within(itemsTable()).getAllByText(/^Crew \d+, 80 h$/)).toHaveLength(200);
    await user.click(reviseButton());
    expect(await screen.findByText('This version has 60 items; the Excel file has room for 15. It cannot be revised in Excel.')).toBeInTheDocument();
  });
});

describe('"Change the details"', () => {
  const openBox = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(await screen.findByRole('button', { name: 'Change the details' }));
    return screen.findByRole('form', { name: 'The details of the estimate' });
  };

  it('with the note; nothing changed: Save is off and sends nothing', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    open(e);
    const form = await openBox(user);
    expect(form).toHaveAccessibleDescription('A client page that was already made keeps its words. The next version takes the new ones.');
    const save = within(form).getByRole('button', { name: 'Save the details' });
    expect(save).toHaveAttribute('aria-disabled', 'true');
    await user.click(save);
    expect(writes()).toEqual([]);
  });

  it('a changed contact: one PATCH with that field only; the header shows it; "The details are saved."', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    open(e);
    const form = await openBox(user);
    const contact = within(form).getByLabelText('Contact');
    await user.clear(contact);
    await user.type(contact, 'Mia Chen');
    await user.click(within(form).getByRole('button', { name: 'Save the details' }));
    expect(await screen.findByText('The details are saved.')).toBeInTheDocument();
    expect(writes()).toEqual([`PATCH /estimates/${e.id}/`]);
    expect(w.configs().find((c) => c.method === 'PATCH')!.body).toEqual({ client_contact: 'Mia Chen' });
    expect(screen.getByText('Mia Chen')).toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'The details of the estimate' })).toBeNull();
  });

  it('the server\'s notes are shown in its words', async () => {
    const e = seedMaple(w.es, 'org-1');
    w.answerNext('PATCH', (u) => u.endsWith(`/estimates/${e.id}/`), { status: 200, data: { ...w.es.answer(e), site_address: '1490 Maple St, Burnaby', notes: [{ code: 'client_page_kept', detail: 'V2 keeps the words it was made with.' }] } });
    const user = userEvent.setup();
    open(e);
    const form = await openBox(user);
    const site = within(form).getByLabelText('Project address');
    await user.clear(site);
    await user.type(site, '1490 Maple St, Burnaby');
    await user.click(within(form).getByRole('button', { name: 'Save the details' }));
    expect(await screen.findByText('The details are saved. V2 keeps the words it was made with.')).toBeInTheDocument();
  });

  it('a blank job name is refused by the server: its words at the field; nothing changed in the header', async () => {
    const e = seedMaple(w.es, 'org-1');
    w.answerNext('PATCH', () => true, { status: 400, data: { code: 'invalid', detail: 'The body has problems. Nothing was stored.', problems: [{ place: 'job_name', field: 'job_name', code: 'max_length', detail: 'Ensure this field has no more than 200 characters.' }] } });
    const user = userEvent.setup();
    open(e);
    const form = await openBox(user);
    await user.type(within(form).getByLabelText('Project name'), ' extended');
    await user.click(within(form).getByRole('button', { name: 'Save the details' }));
    expect(await within(form).findByText('Ensure this field has no more than 200 characters.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Maple St warehouse floor');
  });

  it('a lost answer, the server saved it: the estimate is read, "The details are saved."; one PATCH', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    open(e);
    const form = await openBox(user);
    const contact = within(form).getByLabelText('Contact');
    await user.clear(contact);
    await user.type(contact, 'Mia Chen');
    w.answerNext('PATCH', () => true, LOST);
    await user.click(within(form).getByRole('button', { name: 'Save the details' }));
    expect(await screen.findByText('The details are saved.')).toBeInTheDocument();
    expect(writes()).toHaveLength(1);
  });

  it('a lost answer, the server did not save it: "The details may not be saved."; nothing sent by itself', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    open(e);
    const form = await openBox(user);
    const contact = within(form).getByLabelText('Contact');
    await user.clear(contact);
    await user.type(contact, 'Mia Chen');
    w.answerNext('PATCH', () => true, { status: 502, data: '<html>Bad gateway</html>' });
    await user.click(within(form).getByRole('button', { name: 'Save the details' }));
    expect(await within(form).findByText('The details may not be saved.')).toBeInTheDocument();
    expect(writes()).toHaveLength(1);
    expect(w.es.find('org-1', e.id)!.client_contact).toBe('M. Chen');
  });

  it('an estimator who has the office role: chosen from the list; the header shows the name', async () => {
    const e = seedMaple(w.es, 'org-1');
    const p = seedPerson(w.cs.orgs['org-1'], { full_name: 'Ana Ruiz', office_roles: ['estimator'] });
    const user = userEvent.setup();
    open(e);
    const form = await openBox(user);
    await waitFor(() => expect(within(form).getByRole('option', { name: 'Ana Ruiz' })).toBeInTheDocument());
    await user.selectOptions(within(form).getByLabelText('Estimator'), p.id);
    await user.click(within(form).getByRole('button', { name: 'Save the details' }));
    expect(await screen.findByText('Ana Ruiz', { selector: 'dd' })).toBeInTheDocument();
  });

  it('two presses in one tick: one PATCH', async () => {
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    open(e);
    const form = await openBox(user);
    const contact = within(form).getByLabelText('Contact');
    await user.clear(contact);
    await user.type(contact, 'Mia Chen');
    const save = within(form).getByRole('button', { name: 'Save the details' });
    act(() => {
      save.click();
      save.click();
    });
    await screen.findByText('The details are saved.');
    expect(writes()).toHaveLength(1);
  });
});

describe('refusals and failures', () => {
  it('an estimate that is not there: the server\'s "Not found." and the way back; no try again', async () => {
    const e = seedMaple(w.es, 'org-1');
    renderEstimates({ path: `/accounting/estimates/${estId('dead')}` });
    expect(await screen.findByText('Not found.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to all estimates' })).toHaveAttribute('href', '/accounting/estimates');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(e).toBeTruthy();
  });

  it('the estimate read fails (500): "Could not load this estimate." with Try again, which reads it again', async () => {
    const e = seedMaple(w.es, 'org-1');
    w.answerNext('GET', (u) => u.endsWith(`/estimates/${e.id}/`), { status: 500, data: {} });
    const user = userEvent.setup();
    open(e);
    expect(await screen.findByText('Could not load this estimate.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('heading', { name: 'Maple St warehouse floor', level: 1 })).toBeInTheDocument();
  });

  it('the version read fails: "Could not load this version." with Try again; the header stays', async () => {
    const e = seedMaple(w.es, 'org-1');
    w.answerNext('GET', (u) => u.endsWith('/versions/2/'), { status: 500, data: {} });
    const user = userEvent.setup();
    open(e);
    expect(await screen.findByText('Could not load this version.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
  });

  it('an estimate with no version: "No version yet…" and "Download the template"', async () => {
    const e = seedMaple(w.es, 'org-1', 0);
    const user = userEvent.setup();
    open(e);
    expect(await screen.findByText('No version yet. Fill in the Excel file of this estimate and upload it.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Download the template' }));
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].name).toBe('Estimate EST-26-001 V1.xlsx');
  });

  it('a cancelled read is silence', async () => {
    const e = seedMaple(w.es, 'org-1');
    w.answerNext('GET', (u) => u.endsWith(`/estimates/${e.id}/`), CANCELLED);
    open(e);
    await settle();
    expect(screen.queryByText('Could not load this estimate.')).toBeNull();
  });
});

describe('another business chosen in the middle', () => {
  it('the version answers late after the change: dropped; the other business reads the estimate and gets "Not found."', async () => {
    const e = seedMaple(w.es, 'org-1');
    w.cs.orgs['org-2'] = constructionOrg();
    const release = w.holdNext('GET', (u) => u.endsWith('/versions/2/'));
    const view = open(e);
    await waitFor(() => expect(w.sent()).toContain(`GET /estimates/${e.id}/versions/2/`));
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    expect(await screen.findByText('Not found.')).toBeInTheDocument();
    await settle();
    expect(document.body.textContent).not.toMatch(/78,000|Maple|Harbourview/);
  });
});

describe('a file asked for before another business was chosen (commit 4, downloadFile keep)', () => {
  it('"Download to revise" answers after the change: no file is saved', async () => {
    const e = seedMaple(w.es, 'org-1');
    w.cs.orgs['org-2'] = constructionOrg();
    const view = open(e);
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
    const release = w.holdNext('GET', (u) => u.endsWith('template.xlsx'));
    reviseButton().click();
    await waitFor(() => expect(w.sent().some((s) => s.endsWith('template.xlsx'))).toBe(true));
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await settle();
    expect(saved).toEqual([]);
  });
});

describe('privacy', () => {
  it('no amount, name or job in the address, the console or a store; the version number only', async () => {
    const log = vi.spyOn(console, 'log');
    const warn = vi.spyOn(console, 'warn');
    const e = seedMaple(w.es, 'org-1');
    const user = userEvent.setup();
    open(e);
    await waitFor(() => expect(itemsTable()).toBeInTheDocument());
    await user.click(versionButton(/^V1, replaced/));
    await screen.findByText('You are looking at V1. V2 is in force.');
    expect(location()).toBe(pathOf(e, 1));
    for (const spy of [log, warn]) expect(JSON.stringify(spy.mock.calls)).not.toMatch(/78,?000|80,?452|Maple|Harbourview/);
    expect(JSON.stringify(window.localStorage)).not.toMatch(/78,?000|Maple/);
    expect(JSON.stringify(window.sessionStorage)).not.toMatch(/78,?000|Maple/);
    expect(document.title).not.toMatch(/Maple|78/);
  });
});

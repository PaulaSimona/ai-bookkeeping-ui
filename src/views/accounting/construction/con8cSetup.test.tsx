// CON-8c — the set-up's part "Schedule": how the company plans its crews and
// the days it does not work, with every code of the server. An older server
// (no plan_by): no part, no link, no call.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { renderSetup } from '@/test/constructionHarness';
import { constructionOrg, DROPPED, wireSchedule, type ApiMock, type ScheduleWired } from '@/test/scheduleHarness';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn(), put: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: ScheduleWired;
beforeEach(() => {
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireSchedule(mock, () => h.org.activeOrgId);
  w.cs.orgs['org-1'] = constructionOrg();
  w.ss.of().plan_by = '';
});
afterEach(() => vi.restoreAllMocks());

const part = () => screen.findByRole('region', { name: 'Schedule' });
const add = async (box: HTMLElement, day: string, name: string) => {
  const dayField = within(box).getByLabelText('Day');
  await userEvent.clear(dayField);
  await userEvent.type(dayField, day);
  await userEvent.clear(within(box).getByLabelText('Name'));
  await userEvent.type(within(box).getByLabelText('Name'), name);
  await userEvent.click(within(box).getByRole('button', { name: 'Add' }));
};

it('DENY: an older server has no part, no link and no call', async () => {
  w.ss.on = false;
  renderSetup();
  expect(await screen.findByRole('region', { name: 'Overtime' })).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Schedule' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Schedule' })).toBeNull();
  expect(w.ss.sent).toEqual([]);
});

describe('"How do you plan your crews?"', () => {
  it('not asked yet: neither is chosen; one press saves; the other press changes it', async () => {
    renderSetup();
    const box = await part();
    expect(within(box).getByRole('group', { name: 'How do you plan your crews?' })).toHaveAccessibleDescription('By the day: two jobs on one day show in red. By the hour: only hours that overlap do.');
    const [day, hour] = [within(box).getByRole('radio', { name: 'By the day' }), within(box).getByRole('radio', { name: 'By the hour' })];
    expect([day, hour].map((r) => (r as HTMLInputElement).checked)).toEqual([false, false]);
    await userEvent.click(day);
    expect(await within(box).findByRole('status')).toHaveTextContent('Saved.');
    expect(day).toBeChecked();
    await userEvent.click(hour);
    await waitFor(() => expect(w.ss.of().plan_by).toBe('hour'));
    await waitFor(() => expect(hour).toBeChecked());
    expect(w.sent().filter((s) => s.startsWith('PATCH'))).toHaveLength(2);
  });
  for (const [name, answer, words] of [
    ['400', { status: 400, data: { plan_by: ['Not a valid choice.'] } }, 'Not a valid choice.'],
    ['403', { status: 403, data: { code: 'construction_not_available', detail: "Construction is not part of this business's plan." } }, "Construction is not part of this business's plan."],
    ['no answer', DROPPED, 'No answer came. Look at the page, then try again.'],
  ] as const) {
    it(`${name}: the words, and the choice goes back`, async () => {
      renderSetup();
      const box = await part();
      w.answerNext('PATCH', 'settings/', answer as never);
      await userEvent.click(within(box).getByRole('radio', { name: 'By the day' }));
      expect(await within(box).findByRole('alert')).toHaveTextContent(words);
      expect(within(box).getByRole('radio', { name: 'By the day' })).not.toBeChecked();
    });
  }
});

describe('R-6: the answer to "By the day" is lost on its way back', () => {
  // The server has it; the page hears nothing.
  const lose = () => {
    const mock = api as unknown as ApiMock;
    const serve = mock.patch.getMockImplementation()!;
    mock.patch.mockImplementationOnce(async (...a: unknown[]) => void (await serve(...a)));
  };
  it('the settings are read again and the page shows what the server has', async () => {
    w.ss.of().plan_by = 'hour';
    renderSetup();
    const box = await part();
    expect(within(box).getByRole('radio', { name: 'By the hour' })).toBeChecked();
    lose();
    await userEvent.click(within(box).getByRole('radio', { name: 'By the day' }));
    expect(await within(box).findByRole('alert')).toHaveTextContent('No answer came. Look at the page, then try again.');
    await waitFor(() => expect(within(box).getByRole('radio', { name: 'By the day' })).toBeChecked());
    expect(w.ss.of().plan_by).toBe('day');
  });
  it('the line is still down: the set-up stays, and what is half typed too', async () => {
    renderSetup();
    const box = await part();
    await userEvent.type(within(box).getByLabelText('Name'), 'Family');
    lose();
    w.answerNext('GET', 'settings/', DROPPED);
    await userEvent.click(within(box).getByRole('radio', { name: 'By the day' }));
    expect(await within(box).findByRole('alert')).toHaveTextContent('No answer came. Look at the page, then try again.');
    await waitFor(() => expect(w.sent().filter((s) => s === 'GET /construction/settings/').length).toBeGreaterThan(1));
    expect(box).toBeInTheDocument();
    expect(within(box).getByLabelText('Name')).toHaveValue('Family');
  });
});

describe('"Days you do not work"', () => {
  it('added, in the order of the days, and taken out; the earlier ones at a press', async () => {
    w.ss.dayOff('2026-12-25', 'Christmas');
    w.ss.dayOff('2027-07-01', 'Canada Day');
    renderSetup();
    const box = await part();
    const list = await within(box).findByRole('list', { name: 'Days you do not work' });
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1));
    await add(box, '2027-02-15', '  Family Day ');
    await waitFor(() => expect(within(list).getAllByRole('listitem').map((x) => x.textContent)).toEqual(['Mon Feb 15 · Family DayTake out', 'Thu Jul 1 · Canada DayTake out']));
    expect(within(box).getByLabelText('Name')).toHaveValue('');
    await userEvent.click(within(box).getByRole('button', { name: 'Take out Mon Feb 15 · Family Day' }));
    await waitFor(() => expect(within(list).getAllByRole('listitem')).toHaveLength(1));
    await userEvent.click(within(box).getByRole('button', { name: 'Show 1 earlier' }));
    expect(within(list).getByText(/Christmas/)).toBeInTheDocument();
    expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent('Fri Dec 25, 2026 · Christmas');
  });
  it('twice the same day: the words under the day, and what was typed stays', async () => {
    w.ss.dayOff('2027-02-15', 'Family Day');
    renderSetup();
    const box = await part();
    await add(box, '2027-02-15', 'Again');
    await waitFor(() => expect(within(box).getByLabelText('Day')).toHaveAccessibleDescription('This day is on the list already.'));
    expect(within(box).getByLabelText('Day')).toHaveFocus();
    expect(within(box).getByLabelText('Name')).toHaveValue('Again');
  });
  it('400 under each field, the limit and no answer in a banner', async () => {
    renderSetup();
    const box = await part();
    w.answerNext('POST', 'days-off/', { status: 400, data: { day: ['Date has wrong format.'], name: ['This field may not be blank.'] } });
    await add(box, '2027-02-15', 'Family Day');
    await waitFor(() => expect(within(box).getByLabelText('Day')).toHaveAccessibleDescription('Date has wrong format.'));
    expect(within(box).getByLabelText('Name')).toHaveAccessibleDescription('This field may not be blank.');
    w.answerNext('POST', 'days-off/', { status: 409, data: { code: 'day_off_limit', detail: 'At most 500 days.' } });
    await add(box, '2027-02-15', 'Family Day');
    expect(await within(box).findByRole('alert')).toHaveTextContent('At most 500 days.');
    w.answerNext('POST', 'days-off/', DROPPED);
    await add(box, '2027-02-15', 'Family Day');
    await waitFor(() => expect(within(box).getByRole('alert')).toHaveTextContent('No answer came. Look at the page, then try again.'));
  });
  it('R-6: the answer is lost and the day was added, or taken out: "No answer came", and the list is right', async () => {
    const mock = api as unknown as ApiMock;
    renderSetup();
    const box = await part();
    const serve = mock.post.getMockImplementation()!;
    mock.post.mockImplementationOnce(async (...a: unknown[]) => void (await serve(...a)));
    await add(box, '2027-02-15', 'Family Day');
    expect(await within(box).findByRole('alert')).toHaveTextContent('No answer came. Look at the page, then try again.');
    const button = await within(box).findByRole('button', { name: 'Take out Mon Feb 15 · Family Day' });
    const remove = mock.delete.getMockImplementation()!;
    mock.delete.mockImplementationOnce(async (...a: unknown[]) => void (await remove(...a)));
    await userEvent.click(button);
    expect(await within(box).findByText('No day yet.')).toBeInTheDocument();
    expect(within(box).getByRole('alert')).toHaveTextContent('No answer came. Look at the page, then try again.');
  });
  it('taken out by somebody else (404): it goes, without a word; refused: the words', async () => {
    const row = w.ss.dayOff('2027-02-15', 'Family Day');
    renderSetup();
    const box = await part();
    const button = await within(box).findByRole('button', { name: /^Take out/ });
    w.answerNext('DELETE', `${row.id}/`, { status: 429, data: { detail: 'Too many. Wait a minute.' } });
    await userEvent.click(button);
    expect(await within(box).findByRole('alert')).toHaveTextContent('Too many. Wait a minute.');
    w.ss.of().days_off = [];
    await userEvent.click(within(box).getByRole('button', { name: /^Take out/ }));
    expect(await within(box).findByText('No day yet.')).toBeInTheDocument();
    expect(within(box).queryByRole('alert')).toBeNull();
  });
  it('the list cannot be read: the words, and "Try again"', async () => {
    w.answerNext('GET', 'days-off/', { status: 500, data: {} });
    renderSetup();
    const box = await part();
    expect(await within(box).findByRole('alert')).toHaveTextContent('Could not load this list.');
    await userEvent.click(within(box).getByRole('button', { name: 'Try again the days you do not work' }));
    expect(await within(box).findByText('No day yet.')).toBeInTheDocument();
  });
});

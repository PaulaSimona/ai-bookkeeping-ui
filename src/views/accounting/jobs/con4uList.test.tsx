// CON-4U commit 1 — DENY first (only the owner of a business with Projects
// and construction on sees the acceptance; everybody else: today's pages, no
// word, no call more), then the estimates list: Won from the list answers
// won_by_acceptance (the server's words and the way to the acceptance), "Won,
// then cancelled", and the cancelled jobs under the tiles only when not 0.
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import { WORDS } from '@/test/jobsStub';
import { seedMaple, type StubEstimate } from '@/test/estimatesStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

let w: JobWired;
let e: StubEstimate;

beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireJobs(mock, () => h.org.activeOrgId);
  e = seedMapleJob(w, 'org-1').e;
});
afterEach(() => vi.restoreAllMocks());

const location = () => screen.getByTestId('location').textContent ?? '';
const jobCalls = () => w.sent().filter((s) => /\/construction\/(jobs|acceptance-files)\/|\/accept\/$/.test(s));
const settle = (ms = 40) => new Promise((r) => setTimeout(r, ms));

// A job opened at the server for Maple St, then (optionally) closed.
const accepted = (orgId = 'org-1', est = e) => {
  const id = 'c11e0000-0000-4000-8000-0000000000bb';
  if (!w.es.of(orgId).clients.some((c) => c.id === id)) w.es.of(orgId).clients.push({ id, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
  const res = w.js.accept(est.id, { version_no: 1, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: id, start_date: '2027-01-04' });
  expect(res.status).toBe(201);
  return w.js.of(orgId).jobs.at(-1)!;
};

describe('DENY: the acceptance stays with the owner of a business with construction on', () => {
  for (const role of ['accountant', 'reviewer']) {
    it(`${role}: ?accept=1 leads to today's page; no call of the jobs`, async () => {
      h.org.activeRole = role;
      renderJobs({ path: `/accounting/estimates/${e.id}?accept=1` });
      await waitFor(() => expect(location()).toBe('/dashboard'));
      await settle();
      expect(screen.queryByText('Client accepted, open the job')).toBeNull();
      expect(jobCalls()).toEqual([]);
    });
  }

  it('construction switched off: ?accept=1 leads to today\'s page; no call of the jobs', async () => {
    w.cs.orgs['org-1'].settings = { available: true, enabled: false };
    renderJobs({ path: `/accounting/estimates/${e.id}?accept=1` });
    await waitFor(() => expect(location()).toBe('/dashboard'));
    await settle();
    expect(jobCalls()).toEqual([]);
  });

  it('Projects off: ?accept=1 leads to today\'s page; no call of the jobs', async () => {
    w.cs.orgs['org-1'].projectsOn = false;
    renderJobs({ path: `/accounting/estimates/${e.id}?accept=1`, projectsOn: false });
    await waitFor(() => expect(location()).toBe('/dashboard'));
    await settle();
    expect(jobCalls()).toEqual([]);
  });

  it('the owner: an estimate not accepted asks nothing of the jobs; the list never does', async () => {
    renderJobs({ path: `/accounting/estimates/${e.id}` });
    await screen.findByRole('button', { name: 'Client accepted, open the job' });
    await settle();
    expect(jobCalls()).toEqual([]);
    accepted();
    renderJobs({ path: '/accounting/estimates' });
    await screen.findAllByText('Maple St warehouse floor');
    await settle();
    expect(jobCalls()).toEqual([]);
  });
});

describe('the estimates list', () => {
  const rowOf = (text: string) => screen.getAllByRole('row').find((r) => r.textContent?.includes(text))!;

  it('Won from the list: the server\'s words in the row and "Client accepted, open the job" to ?accept=1', async () => {
    const user = userEvent.setup();
    renderJobs({ path: '/accounting/estimates' });
    await waitFor(() => expect(rowOf(e.number)).toBeTruthy());
    await user.selectOptions(within(rowOf(e.number)).getByRole('combobox'), 'Won');
    expect(await within(rowOf(e.number)).findByText(WORDS.won_by_acceptance)).toBeTruthy();
    expect(within(rowOf(e.number)).getByRole('combobox')).toHaveDisplayValue('Pending');
    await user.click(within(rowOf(e.number)).getByRole('link', { name: 'Client accepted, open the job' }));
    await waitFor(() => expect(location()).toBe(`/accounting/estimates/${e.id}?accept=1`));
    await screen.findByRole('heading', { name: 'The client accepted V1' });
  });

  // AM-520 A R15 (F-11): an accepted row says its result as text; no picker, no way to the acceptance.
  it('an accepted row: "Won" as text, no picker, no way to the acceptance', async () => {
    accepted();
    renderJobs({ path: '/accounting/estimates' });
    await waitFor(() => expect(rowOf(e.number)).toBeTruthy());
    expect(within(rowOf(e.number)).getByText('Won')).toBeTruthy();
    expect(within(rowOf(e.number)).queryByRole('combobox')).toBeNull();
    expect(within(rowOf(e.number)).queryByRole('link', { name: 'Client accepted, open the job' })).toBeNull();
  });

  it('a job cancelled after the acceptance: "Won, then cancelled" in its row and one line under the tiles', async () => {
    const two = seedMaple(w.es, 'org-1', 1);
    const job = accepted();
    const first = renderJobs({ path: '/accounting/estimates' });
    await waitFor(() => expect(rowOf(two.number)).toBeTruthy());
    expect(screen.queryByText(/cancelled after the client accepted/)).toBeNull();
    expect(screen.queryByText('Won, then cancelled')).toBeNull();
    first.unmount();
    job.status = 'closed';
    job.close_reason = 'cancelled';
    renderJobs({ path: '/accounting/estimates' });
    await screen.findByText('1 job was cancelled after the client accepted.');
    expect(within(rowOf(e.number)).getByText('Won, then cancelled')).toBeTruthy();
    expect(within(rowOf(two.number)).queryByText('Won, then cancelled')).toBeNull();
    expect(within(rowOf(e.number)).queryByRole('combobox')).toBeNull();
    expect(within(rowOf(two.number)).getByRole('combobox')).toBeTruthy();
  });

  it('a job finished (not cancelled) keeps the row as it was', async () => {
    const job = accepted();
    job.status = 'closed';
    job.close_reason = 'finished';
    renderJobs({ path: '/accounting/estimates' });
    await waitFor(() => expect(rowOf(e.number)).toBeTruthy());
    await settle();
    expect(screen.queryByText('Won, then cancelled')).toBeNull();
    expect(screen.queryByText(/cancelled after the client accepted/)).toBeNull();
  });
});

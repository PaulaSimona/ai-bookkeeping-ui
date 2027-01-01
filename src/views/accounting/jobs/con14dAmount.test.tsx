// CON-14d commit 4 (AM-533 A 2-3, AM-534 A, AM-535 A): "The client accepted"
// is a money field. It shows $80,452.00 always, also with the focus; typed
// text stands as typed; on leaving it a right amount is money again. Letters
// and signs do not go in; a wrong amount is said at the field, before the
// press, in the server's words; what is sent stays a plain decimal text.
// And "View" of the job's paper opens its tab AT the press (about:blank,
// opener null), gives it the link when the answer comes, closes it when there
// is none. No link is opened by these tests: window.open is a stand-in.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import api from '@/utils/api';
import { findJobHeading, openRow, renderJobs, seedMapleJob, wireJobs, type ApiMock, type JobWired } from '@/test/jobsHarness';
import { type StubJob } from '@/test/jobsStub';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() } }));
const h = vi.hoisted(() => ({ org: { activeOrgId: 'org-1' as string | null, activeRole: 'owner' as string | null } }));
vi.mock('@/context/OrgContext', () => ({ useOrgContext: () => h.org, useOptionalOrgContext: () => h.org }));

const CLIENT = 'c11e0000-0000-4000-8000-0000000000cc';
// The server's own words (DRF DecimalField, max 2 places, at least 0.01).
const REQUIRED = 'This field is required.';
const INVALID = 'A valid number is required.';
const PLACES = 'Ensure that there are no more than 2 decimal places.';
const MIN = 'Ensure this value is greater than or equal to 0.01.';

let w: JobWired;
let maple: ReturnType<typeof seedMapleJob>;

beforeEach(() => {
  h.org.activeOrgId = 'org-1';
  h.org.activeRole = 'owner';
  const mock = api as unknown as ApiMock;
  Object.values(mock).forEach((fn) => fn.mockReset());
  w = wireJobs(mock, () => h.org.activeOrgId);
  maple = seedMapleJob(w, 'org-1');
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const settle = (ms = 30) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });
const acceptCalls = () => w.configs().filter((c) => c.method === 'POST' && c.url.endsWith('/accept/'));
const openForm = async () => {
  renderJobs({ path: `/accounting/estimates/${maple.e.id}?accept=1` });
  await screen.findByRole('button', { name: 'Open the job' });
  await settle();
};
const amount = () => screen.getByRole('textbox', { name: 'The client accepted' }) as HTMLInputElement;
const openButton = () => screen.getByRole('button', { name: 'Open the job' });
const fillMaple = async () => {
  fireEvent.click(screen.getByRole('radio', { name: 'Signed estimate' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add Harbourview Property Group as a customer' }));
  await screen.findByText('Harbourview Property Group is added to your customers.');
  fireEvent.change(screen.getByLabelText('Start'), { target: { value: '2027-01-04' } });
};
// The words under the amount field (its description), or none.
const saidAtAmount = () => {
  const ids = (amount().getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
  return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
};

describe('the amount shows as money, always', () => {
  it('$80,452.00 when the form opens; a click or a tab into it changes nothing; the phone shows the number keys', async () => {
    await openForm();
    expect(amount().value).toBe('$80,452.00');
    expect(amount().inputMode).toBe('decimal');
    const user = userEvent.setup();
    await user.click(amount());
    expect(document.activeElement).toBe(amount());
    expect(amount().value).toBe('$80,452.00');
    await user.tab();
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(amount());
    expect(amount().value).toBe('$80,452.00');
  });

  it('while somebody types, the text stands as typed; on leaving, the dollar sign, the thousands and two decimals', async () => {
    await openForm();
    const user = userEvent.setup();
    await user.tripleClick(amount());
    await user.keyboard('54510');
    expect(amount().value).toBe('54510');
    await user.tab();
    expect(amount().value).toBe('$54,510.00');
  });

  it('a pasted amount with its dollar sign, comma and spaces goes in and is sent as a plain decimal', async () => {
    await openForm();
    await fillMaple();
    fireEvent.change(amount(), { target: { value: ' $54,510.5 ' } });
    fireEvent.blur(amount());
    expect(amount().value).toBe('$54,510.50');
    fireEvent.click(openButton());
    await waitFor(() => expect(acceptCalls()).toHaveLength(1));
    expect(acceptCalls()[0].body).toMatchObject({ contract_amount: '54510.50' });
  });

  it('the amount as the form opened it is sent as today: the plain decimal', async () => {
    await openForm();
    await fillMaple();
    fireEvent.click(openButton());
    await screen.findByText('Job 26-001 is open.');
    expect(acceptCalls()[0].body).toMatchObject({ contract_amount: '80452.00' });
  });
});

describe('letters and signs do not go in', () => {
  for (const typed of ['eighty', '54510a', '1e3', '+500', '€500', '54/10', '54.5.1', '5_000']) {
    it(`"${typed}" leaves the field as it was`, async () => {
      await openForm();
      fireEvent.change(amount(), { target: { value: typed } });
      expect(amount().value).toBe('$80,452.00');
    });
  }
});

describe('a wrong amount is said at the field before the press, in the server\'s words', () => {
  const cases: [string, string][] = [
    ['12.345', PLACES],
    ['-500', MIN],
    ['', REQUIRED],
    ['0', MIN],
    ['0.00', MIN],
    ['.', REQUIRED], // CON-14e (AM-539 B 3): a dot at the end is taken off: nothing is left
    ['$', REQUIRED], // a pasted dollar sign is taken off: nothing is left
  ];
  for (const [typed, words] of cases) {
    it(`"${typed}": "${words}" at the field, in focus, no call; on leaving it too`, async () => {
      await openForm();
      await fillMaple();
      fireEvent.change(amount(), { target: { value: typed } });
      fireEvent.blur(amount());
      expect(saidAtAmount()).toContain(words);
      expect(amount().value).toBe(typed);
      fireEvent.click(openButton());
      await waitFor(() => expect(document.activeElement).toBe(amount()));
      expect(saidAtAmount()).toContain(words);
      await settle();
      expect(acceptCalls()).toHaveLength(0);
    });
  }

  it('a right amount typed after a wrong one takes the words away when leaving the field', async () => {
    await openForm();
    fireEvent.change(amount(), { target: { value: '12.345' } });
    fireEvent.blur(amount());
    expect(saidAtAmount()).toContain(PLACES);
    fireEvent.change(amount(), { target: { value: '12.34' } });
    fireEvent.blur(amount());
    expect(saidAtAmount()).not.toContain(PLACES);
    expect(amount().value).toBe('$12.34');
  });
});

describe('View: the tab is opened at the press', () => {
  const pdf = (name: string) => new File(['%PDF'], name, { type: 'application/pdf' });
  const accept = (): StubJob => {
    w.es.of('org-1').clients.push({ id: CLIENT, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
    const res = w.js.accept(maple.e.id, {
      version_no: maple.e.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
      start_date: '2026-12-01', crew_id: maple.crew!.id, foreman_id: maple.dave!.id,
    });
    expect(res.status).toBe(201);
    return w.js.of('org-1').jobs.at(-1)!;
  };
  const withPaper = async () => {
    const job = accept();
    const view = renderJobs({ path: `/accounting/projects/${job.project.id}` });
    await findJobHeading(job.job_number);
    openRow('Work, prices and papers'); // CON-7U: the part stands in this row
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await userEvent.upload(document.querySelector('input[type="file"]') as HTMLInputElement, pdf('signed.pdf'));
    await screen.findByText('signed.pdf');
    return view;
  };
  const fakeTab = () => ({ opener: {} as unknown, location: { href: '' }, close: vi.fn() });
  const linkCalls = () => w.configs().filter((c) => c.method === 'GET' && /\/acceptance-file\/url\/$/.test(c.url));

  it('about:blank at the press, before the request; opener null; the link when the answer comes', async () => {
    await withPaper();
    const tab = fakeTab();
    const opened: unknown[][] = [];
    vi.spyOn(window, 'open').mockImplementation((...args: unknown[]) => {
      // At the moment the tab opens, the link has not been asked for yet.
      opened.push([...args, linkCalls().length]);
      return tab as unknown as Window;
    });
    fireEvent.click(screen.getByRole('button', { name: 'View' }));
    expect(opened).toEqual([['about:blank', '_blank', 0]]);
    expect(tab.opener).toBeNull();
    await waitFor(() => expect(tab.location.href).toMatch(/\/acceptance\//));
    expect(linkCalls()).toHaveLength(1);
    expect(opened).toHaveLength(1);
    expect(tab.close).not.toHaveBeenCalled();
  });

  it('no answer with a link: the tab is closed and the words are shown', async () => {
    await withPaper();
    const tab = fakeTab();
    vi.spyOn(window, 'open').mockImplementation(() => tab as unknown as Window);
    w.answerNext('GET', (u) => u.endsWith('/acceptance-file/url/'), { status: 404, data: { detail: 'The job has no paper.' } });
    fireEvent.click(screen.getByRole('button', { name: 'View' }));
    await screen.findByText('The job has no paper.');
    expect(tab.close).toHaveBeenCalledTimes(1);
    expect(tab.location.href).toBe('');
  });

  it('another business chosen before the answer: the tab is closed, nothing opens', async () => {
    const view = await withPaper();
    const tab = fakeTab();
    const open = vi.spyOn(window, 'open').mockImplementation(() => tab as unknown as Window);
    const release = w.holdNext('GET', (u) => u.endsWith('/acceptance-file/url/'));
    fireEvent.click(screen.getByRole('button', { name: 'View' }));
    h.org.activeOrgId = 'org-2';
    view.rerenderSame();
    release();
    await waitFor(() => expect(tab.close).toHaveBeenCalledTimes(1));
    expect(tab.location.href).toBe('');
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('a browser that gives no tab: the link opens when the answer comes, noopener', async () => {
    await withPaper();
    const opened: unknown[][] = [];
    vi.spyOn(window, 'open').mockImplementation((...args: unknown[]) => {
      opened.push(args);
      return null;
    });
    fireEvent.click(screen.getByRole('button', { name: 'View' }));
    await waitFor(() => expect(opened).toHaveLength(2));
    expect(opened[0]).toEqual(['about:blank', '_blank']);
    expect(opened[1][1]).toBe('_blank');
    expect(opened[1][2]).toBe('noopener');
    expect(String(opened[1][0])).toMatch(/\/acceptance\//);
    expect(within(document.body).queryByText(String(opened[1][0]))).toBeNull();
  });
});

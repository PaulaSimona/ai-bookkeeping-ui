// CON-14e (AM-539 B 1-6): the follow-ups of CON-14d's review.
// 1. Leaving the amount never moves the focus; the press focuses the first error.
// 2. At the press the amount takes the same step as on leaving the field; one
//    comma with one or two digits after it (no dot) is the decimal mark.
// 3. A dot at the end is taken off; amount_differs is never silent.
// 4. A refused character leaves the caret where it was.
// 5. View with a request that fails outright closes its tab.
// 6. "Add somebody" opens Settings → Construction in a new tab; back on the
//    acceptance's tab the people are read again and the choices stay.
// No link is opened by these tests: window.open is a stand-in, and a click on
// the new-tab link is stopped before the browser would follow it.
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
const REQUIRED = 'This field is required.';
const PLACES = 'Ensure that there are no more than 2 decimal places.';
const MIN = 'Ensure this value is greater than or equal to 0.01.';
const CHECK = 'Check this amount.';
const DIFFERS = "The accepted amount differs from the version's contract amount. Confirm it to accept.";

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
const personsReads = () => w.configs().filter((c) => c.method === 'GET' && c.url.endsWith('/construction/persons/')).length;
const openForm = async () => {
  renderJobs({ path: `/accounting/estimates/${maple.e.id}?accept=1` });
  await screen.findByRole('button', { name: 'Open the job' });
  await settle();
};
const amount = () => screen.getByRole('textbox', { name: 'The client accepted' }) as HTMLInputElement;
const openButton = () => screen.getByRole('button', { name: 'Open the job' });
const note = () => screen.getByRole('textbox', { name: 'Note' }) as HTMLTextAreaElement;
const fillMaple = async () => {
  fireEvent.click(screen.getByRole('radio', { name: 'Signed estimate' }));
  fireEvent.click(screen.getByRole('button', { name: 'Add Harbourview Property Group as a customer' }));
  await screen.findByText('Harbourview Property Group is added to your customers.');
  fireEvent.change(screen.getByLabelText('Start'), { target: { value: '2027-01-04' } });
};
const saidAtAmount = () => {
  const ids = (amount().getAttribute('aria-describedby') ?? '').split(/\s+/).filter(Boolean);
  return ids.map((id) => document.getElementById(id)?.textContent ?? '').join(' ');
};
const choose = (label: string, optionText: string | RegExp) => {
  const select = screen.getByRole('combobox', { name: label }) as HTMLSelectElement;
  const option = within(select).getByRole('option', { name: optionText }) as HTMLOptionElement;
  fireEvent.change(select, { target: { value: option.value } });
};
const valueOf = (label: string) => {
  const select = screen.getByRole('combobox', { name: label }) as HTMLSelectElement;
  return select.selectedOptions[0]?.textContent ?? '';
};

// ── 1-3. The table: typed or pasted → shown → sent ───────────────────────────
// A right amount: [shown after leaving or at the press, sent]. A wrong one:
// the words at the field, the text left as typed, nothing sent. Refused
// whole: the field keeps $80,452.00 and that is sent.
type Row = { shown: string; sent: string } | { words: string };
const KEPT: Row = { shown: '$80,452.00', sent: '80452.00' };
const PASTED: [string, Row][] = [
  ['$54,510.00', { shown: '$54,510.00', sent: '54510.00' }],
  ['54510', { shown: '$54,510.00', sent: '54510.00' }],
  ['54 510,00', { shown: '$54,510.00', sent: '54510.00' }],
  ['54510,50', { shown: '$54,510.50', sent: '54510.50' }],
  ['54510,5', { shown: '$54,510.50', sent: '54510.50' }],
  ['54,510', { shown: '$54,510.00', sent: '54510.00' }],
  ['1,2,3', { shown: '$123.00', sent: '123.00' }],
  ['1.234,56', KEPT], // a comma after a dot: refused
  ['54510.', { shown: '$54,510.00', sent: '54510.00' }],
  ['.5', { shown: '$0.50', sent: '0.50' }],
  ['1e3', KEPT],
  ['-5', { words: MIN }],
  ['0', { words: MIN }],
  ['12.345', { words: PLACES }],
  ['', { words: REQUIRED }],
  ['999999999999.99', { shown: '$999,999,999,999.99', sent: '999999999999.99' }],
  ['1000000000000', { shown: '$1,000,000,000,000.00', sent: '1000000000000.00' }],
  // Spaces of every kind: a no-break space and a narrow no-break space (a
  // French keyboard's thousands).
  ['54 510,50', { shown: '$54,510.50', sent: '54510.50' }],
  ['54 510,50', { shown: '$54,510.50', sent: '54510.50' }],
];
// Typed key by key, a refused character is left out and the rest goes in.
const TYPED: [string, Row][] = PASTED.map(([text, row]) => {
  if (text === '1.234,56') return [text, { words: PLACES }]; // "1.23456"
  if (text === '1e3') return [text, { shown: '$13.00', sent: '13.00' }];
  return [text, row];
});

const pasteIn = (text: string) => {
  fireEvent.focus(amount());
  amount().focus();
  fireEvent.change(amount(), { target: { value: text } });
};
const typeIn = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
  await user.tripleClick(amount());
  await user.keyboard('{Backspace}');
  if (text) await user.keyboard(text);
};
// Shown = sent: the money text without "$" and "," is the plain decimal sent.
const plain = (shown: string) => shown.replace(/[$,]/g, '');

// The accept's answer is held while the field and the body are read (an
// amount as the estimate's would open the job and leave the form).
let release: () => void = () => {};
const hold = () => {
  release = w.holdNext('POST', (u) => u.endsWith('/accept/'));
};
const ends = async (row: Row, text: string) => {
  if ('words' in row) {
    await waitFor(() => expect(document.activeElement).toBe(amount()));
    expect(saidAtAmount()).toContain(row.words);
    expect(amount().value).toBe(text);
    await settle();
    expect(acceptCalls()).toHaveLength(0);
    return;
  }
  await waitFor(() => expect(acceptCalls()).toHaveLength(1));
  expect(amount().value).toBe(row.shown);
  expect(acceptCalls()[0].body).toMatchObject({ contract_amount: row.sent });
  expect(plain(amount().value)).toBe((acceptCalls()[0].body as { contract_amount: string }).contract_amount);
  release();
  await settle();
};

describe('pasted, then the field is left, then the press', () => {
  for (const [text, row] of PASTED) {
    it(`"${text}"`, async () => {
      await openForm();
      await fillMaple();
      pasteIn(text);
      const user = userEvent.setup();
      await user.tab();
      if ('shown' in row) expect(amount().value).toBe(row.shown);
      else expect(saidAtAmount()).toContain(row.words);
      hold();
      fireEvent.click(openButton());
      await ends(row, text);
    });
  }
});

describe('pasted, then Enter at once, without leaving the field', () => {
  for (const [text, row] of PASTED) {
    it(`"${text}"`, async () => {
      await openForm();
      await fillMaple();
      pasteIn(text);
      const user = userEvent.setup();
      hold();
      await user.keyboard('{Enter}');
      await ends(row, text);
    });
  }
});

describe('typed key by key, then the field is left, then the press', () => {
  for (const [text, row] of TYPED) {
    it(`"${text}"`, async () => {
      await openForm();
      await fillMaple();
      const user = userEvent.setup();
      await typeIn(user, text);
      await user.tab();
      if ('shown' in row) expect(amount().value).toBe(row.shown);
      hold();
      fireEvent.click(openButton());
      await ends(row, text === '1.234,56' ? '1.23456' : text);
    });
  }
});

describe('typed key by key, then Enter at once, without leaving the field', () => {
  for (const [text, row] of TYPED) {
    it(`"${text}"`, async () => {
      await openForm();
      await fillMaple();
      const user = userEvent.setup();
      await typeIn(user, text);
      expect(document.activeElement).toBe(amount());
      hold();
      await user.keyboard('{Enter}');
      await ends(row, text === '1.234,56' ? '1.23456' : text);
    });
  }
});

// ── 1. The focus ─────────────────────────────────────────────────────────────
describe('leaving the amount never moves the focus; the press focuses the first error', () => {
  for (const wrong of ['-5', '0', '12.345', '']) {
    it(`"${wrong}": Tab, Shift+Tab and a click on another field leave it; its words stay`, async () => {
      await openForm();
      await fillMaple();
      const user = userEvent.setup();
      await typeIn(user, wrong);
      await user.tab();
      expect(document.activeElement).not.toBe(amount());
      expect(saidAtAmount()).toMatch(/This field is required\.|Ensure/);
      await user.click(amount());
      await user.tab({ shift: true });
      expect(document.activeElement).not.toBe(amount());
      await user.click(amount());
      await user.click(note());
      expect(document.activeElement).toBe(note());
      await settle();
      expect(document.activeElement).toBe(note());
      expect(saidAtAmount()).toMatch(/This field is required\.|Ensure/);
      // The press: the focus goes to the field with the error.
      fireEvent.click(openButton());
      await waitFor(() => expect(document.activeElement).toBe(amount()));
      expect(acceptCalls()).toHaveLength(0);
    });
  }

  it('a right amount left after a press with another error: the focus is not pulled to that field', async () => {
    await openForm();
    fireEvent.click(openButton());
    const kindRadio = screen.getByRole('radio', { name: 'Signed estimate' });
    await waitFor(() => expect(document.activeElement?.getAttribute('aria-invalid') === 'true' || document.activeElement === kindRadio).toBe(true));
    const user = userEvent.setup();
    await typeIn(user, '54510');
    await user.click(note());
    await settle();
    expect(document.activeElement).toBe(note());
    expect(amount().value).toBe('$54,510.00');
  });
});

// ── 3. amount_differs is never silent ────────────────────────────────────────
describe('amount_differs is never silent', () => {
  it('"54510." and Enter: $54,510.00 is shown and sent, and the server\'s question is shown', async () => {
    await openForm();
    await fillMaple();
    pasteIn('54510.');
    await userEvent.setup().keyboard('{Enter}');
    await screen.findByText(DIFFERS);
    expect(amount().value).toBe('$54,510.00');
    expect(screen.getByRole('button', { name: 'Yes, the client accepted $54,510.00' })).toBeInTheDocument();
  });

  it('an answer naming another amount than the field\'s: "Check this amount." at the field, focus there', async () => {
    await openForm();
    await fillMaple();
    pasteIn('54510');
    w.answerNext('POST', (u) => u.endsWith('/accept/'), {
      status: 409, data: { code: 'amount_differs', detail: DIFFERS, version_amount: '80452.00', accepted_amount: '54510.01' },
    });
    fireEvent.click(openButton());
    await waitFor(() => expect(saidAtAmount()).toContain(CHECK));
    expect(document.activeElement).toBe(amount());
    expect(screen.queryByRole('button', { name: /Yes, the client accepted/ })).toBeNull();
    // Leaving the field with a right amount takes the words away.
    fireEvent.blur(amount());
    expect(saidAtAmount()).not.toContain(CHECK);
  });

  it('an answer without an amount: "Check this amount." too', async () => {
    await openForm();
    await fillMaple();
    w.answerNext('POST', (u) => u.endsWith('/accept/'), { status: 409, data: { code: 'amount_differs', detail: DIFFERS } });
    fireEvent.click(openButton());
    await waitFor(() => expect(saidAtAmount()).toContain(CHECK));
  });
});

// ── 4. The caret ─────────────────────────────────────────────────────────────
describe('a refused character leaves the caret where it was', () => {
  for (const refused of ['x', 'q', 'e', '+']) {
    it(`"${refused}" in the middle; the next digit lands where the caret was`, async () => {
      await openForm();
      const user = userEvent.setup();
      await user.click(amount());
      amount().setSelectionRange(5, 5); // "$80,4|52.00"
      await user.keyboard(refused);
      expect(amount().value).toBe('$80,452.00');
      expect(amount().selectionStart).toBe(5);
      expect(amount().selectionEnd).toBe(5);
      await user.keyboard('7');
      expect(amount().value).toBe('$80,4752.00');
      expect(amount().selectionStart).toBe(6);
    });
  }

  it('a comma after the dot is refused the same way', async () => {
    await openForm();
    const user = userEvent.setup();
    await user.click(amount());
    amount().setSelectionRange(9, 9); // "$80,452.0|0"
    await user.keyboard(',');
    expect(amount().value).toBe('$80,452.00');
    expect(amount().selectionStart).toBe(9);
  });
});

// ── 5. View with a request that fails outright ───────────────────────────────
describe('View: a request that fails outright closes its tab', () => {
  const pdf = (name: string) => new File(['%PDF'], name, { type: 'application/pdf' });
  const accepted = (): StubJob => {
    w.es.of('org-1').clients.push({ id: CLIENT, name: 'Harbourview Property Group', is_client: true, archived: false } as never);
    const res = w.js.accept(maple.e.id, {
      version_no: maple.e.versions.find((v) => v.status === 'current')!.version_no, acceptance_kind: 'signed_estimate', acceptance_date: '2026-12-27', client_id: CLIENT,
      start_date: '2026-12-01', crew_id: maple.crew!.id, foreman_id: maple.dave!.id,
    });
    expect(res.status).toBe(201);
    return w.js.of('org-1').jobs.at(-1)!;
  };

  for (const [what, error] of [
    ['an expired session (the refresh refused)', Object.assign(new Error('401'), { response: { status: 401, data: { code: 'token_not_valid' } } })],
    ['no answer at all (the network)', new Error('Network Error')],
  ] as const) {
    it(`${what}: the empty tab is closed, the words are shown, the button is View again`, async () => {
      const job = accepted();
      renderJobs({ path: `/accounting/projects/${job.project.id}` });
      await findJobHeading(job.job_number);
      openRow('Work, prices and papers'); // CON-7U: the part stands in this row
      fireEvent.click(screen.getByRole('button', { name: 'Add' }));
      await userEvent.upload(document.querySelector('input[type="file"]') as HTMLInputElement, pdf('signed.pdf'));
      await screen.findByText('signed.pdf');
      const tab = { opener: {} as unknown, location: { href: '' }, close: vi.fn() };
      vi.spyOn(window, 'open').mockImplementation(() => tab as unknown as Window);
      const mock = api as unknown as ApiMock;
      const real = mock.get.getMockImplementation()!;
      mock.get.mockImplementation((url: string, config?: unknown) => (url.endsWith('/acceptance-file/url/') ? Promise.reject(error) : real(url, config as never)));
      fireEvent.click(screen.getByRole('button', { name: 'View' }));
      await waitFor(() => expect(tab.close).toHaveBeenCalledTimes(1));
      expect(tab.location.href).toBe('');
      await screen.findByText('Could not open the paper.');
      expect(screen.getByRole('button', { name: 'View' })).toBeInTheDocument();
    });
  }
});

// ── 6. "Add somebody" and back ───────────────────────────────────────────────
describe('"Add somebody" keeps the form; back on its tab the people are read again', () => {
  // A click on the new-tab link: the screen's own handler runs, the browser's
  // following of the link is stopped (jsdom would try to navigate).
  const pressLink = (link: HTMLElement) => {
    const stop = (e: Event) => e.preventDefault();
    window.addEventListener('click', stop, { capture: true, once: true });
    fireEvent.click(link);
  };
  const leaveAndComeBack = async () => {
    await act(async () => {
      window.dispatchEvent(new Event('blur'));
    });
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
    });
    await settle();
  };
  const addLink = () => screen.getByRole('link', { name: 'Add somebody' });

  it('a new tab with noopener to Settings → Construction; the form stays as it was', async () => {
    maple.sue!.office_roles = [];
    await openForm();
    await fillMaple();
    fireEvent.change(note(), { target: { value: 'gate code 4410' } });
    pasteIn('54 510,50');
    fireEvent.blur(amount());
    const link = addLink();
    expect(link.getAttribute('href')).toBe('/settings?tab=construction');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener');
    pressLink(link);
    await settle();
    expect(screen.getByTestId('location').textContent).toBe(`/accounting/estimates/${maple.e.id}?accept=1`);
    expect(amount().value).toBe('$54,510.50');
    expect(note().value).toBe('gate code 4410');
  });

  it('back on the tab: the people are read again, a new superintendent is offered, the choices made stay', async () => {
    maple.sue!.office_roles = [];
    await openForm();
    await fillMaple();
    choose('Project manager', 'Pat Manager');
    pasteIn('54510,5');
    fireEvent.blur(amount());
    expect(screen.getByText('You are the superintendent.')).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Superintendent' })).toBeNull();
    const before = personsReads();
    pressLink(addLink());
    // In the other tab, Sue is made a superintendent.
    maple.sue!.office_roles = ['superintendent'];
    await leaveAndComeBack();
    expect(personsReads()).toBe(before + 1);
    await screen.findByRole('combobox', { name: 'Superintendent' });
    expect(screen.queryByText('You are the superintendent.')).toBeNull();
    expect(valueOf('Superintendent')).toBe('You');
    expect(valueOf('Project manager')).toBe('Pat Manager');
    expect(amount().value).toBe('$54,510.50');
    choose('Superintendent', 'Sue Super');
    fireEvent.click(openButton());
    await waitFor(() => expect(acceptCalls()).toHaveLength(1));
    expect(acceptCalls()[0].body).toMatchObject({ contract_amount: '54510.50', superintendent_id: maple.sue!.id, project_manager_id: maple.pat!.id });
  });

  it('a chosen person the new list no longer offers stays chosen and shown', async () => {
    maple.pat!.office_roles = [];
    await openForm();
    await fillMaple();
    choose('Superintendent', 'Sue Super');
    pressLink(addLink());
    maple.sue!.office_roles = [];
    maple.pat!.office_roles = ['project_manager'];
    await leaveAndComeBack();
    await screen.findByRole('combobox', { name: 'Project manager' });
    expect(valueOf('Superintendent')).toBe('Sue Super');
    fireEvent.click(openButton());
    await waitFor(() => expect(acceptCalls()).toHaveLength(1));
    expect(acceptCalls()[0].body).toMatchObject({ superintendent_id: maple.sue!.id });
  });

  it('without the link pressed, coming back to the tab reads nothing again', async () => {
    maple.sue!.office_roles = [];
    await openForm();
    const before = personsReads();
    await leaveAndComeBack();
    expect(personsReads()).toBe(before);
  });

  it('every return after the link reads once, not twice (blur + hidden, then visible + focus)', async () => {
    maple.sue!.office_roles = [];
    await openForm();
    const before = personsReads();
    pressLink(addLink());
    const vis = vi.spyOn(document, 'visibilityState', 'get');
    vis.mockReturnValue('hidden');
    await act(async () => {
      window.dispatchEvent(new Event('blur'));
      document.dispatchEvent(new Event('visibilitychange'));
    });
    vis.mockReturnValue('visible');
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      window.dispatchEvent(new Event('focus'));
    });
    await settle();
    expect(personsReads()).toBe(before + 1);
    await leaveAndComeBack();
    expect(personsReads()).toBe(before + 2);
  });
});

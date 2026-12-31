// CON-14a (AM-450, AM-454): the Construction card on the plans page.
// DENY first: no "Request setup" for an accountant, with a deletion open, or
// while the status is unknown or loading; never "Thank you" without a 201
// carrying a ticket number; one press, one call; a business switched while
// the request is out never shows that answer as the other business's. Then
// the words character by character, the request's body, the form's
// behaviour and the card's place on the page. Invented fixtures only.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { SUB_TEXT } from '@/hooks/useSubscriptionStatus';
import { useOrgContext } from '@/context/OrgContext';
import {
  ALL_STATUSES,
  CHECKOUT_URL,
  ok,
  renderWithStatus,
  serveGet,
  STATE,
  STATUS_URL,
  statusCalls,
} from '@/test/subscriptionFixtures';
import { AdvancedPlans } from './AdvancedPlans';
import {
  CONSTRUCTION_TEXT,
  DAILY_REPORT_LIVE,
  MESSAGE_MAX,
  PHONE_MAX,
  SUBJECT,
  SUPPORT_URL,
  contractorsLine,
  requestBody,
} from './ConstructionCard';

vi.hoisted(() => {
  vi.stubEnv('VITE_STRIPE_T2_STARTER_PRICE_ID', 'price_test_starter');
  vi.stubEnv('VITE_STRIPE_T2_GROWTH_PRICE_ID', 'price_test_growth');
  vi.stubEnv('VITE_STRIPE_T2_PRO_PRICE_ID', 'price_test_pro');
});

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const get = api.get as unknown as Mock;
const post = api.post as unknown as Mock;

// The approved words (AM-454), typed here again on purpose: a change in the
// component's constants must fail this file. CON-14d (AM-527 D, approved by
// Paula AM-530 1): the price and what it includes.
const W = {
  title: 'Construction',
  price: '$1,500 CAD/USD set-up, then $399 CAD/USD per month, plus applicable taxes',
  contractors:
    "For contractors: from our Excel estimate template to the job, the foreman's daily report, and progress invoices with holdback.",
  contractorsWithout: 'For contractors: from our Excel estimate template to the job, and progress invoices with holdback.',
  includes:
    'Includes the Bookkeeping Service with 500 documents a month. Your books also need a reviewer: your own person, or our staff for an extra fee. We go over it in the demo.',
  button: 'Request setup',
  after: 'We contact you, show you a demo, and set up your crews, equipment and rates with you.',
  phone: 'Phone (optional)',
  message: 'Message (optional)',
  hint: 'For example: how many crews you have, and when you want to start.',
  send: 'Send request',
  sending: 'Sending…',
  cancel: 'Cancel',
  thanks: (t: string) =>
    `Thank you. We received your request and will contact you within 24 hours. Your ticket number is ${t}.`,
  tooMany: 'You sent several requests. Please try again in an hour.',
  failed: 'Could not send your request. Please try again, or use Support in the menu.',
};
const TICKET = 'AIB-20270103-4821';
const THANKS_START = 'Thank you.';

const card = () => screen.getByTestId('plan-construction');
const requestButton = () => within(card()).queryByRole('button', { name: W.button });
const supportCalls = () => post.mock.calls.filter(([u]) => u === SUPPORT_URL);
const text = () => document.body.textContent ?? '';

type PostAnswer = unknown | (() => unknown);
let supportAnswer: PostAnswer = { status: 201, data: { ticket_number: TICKET } };
let checkoutAnswer: unknown = { status: 500, data: {} };

const routePost = () =>
  post.mockImplementation((url: string) => {
    if (url === SUPPORT_URL) {
      const a = typeof supportAnswer === 'function' ? (supportAnswer as () => unknown)() : supportAnswer;
      return a instanceof Error ? Promise.reject(a) : a instanceof Promise ? a : Promise.resolve(a);
    }
    if (url === CHECKOUT_URL) return Promise.resolve(checkoutAnswer);
    return Promise.resolve({ status: 404, data: {} });
  });

// The business switcher, as a test helper inside the real OrgProvider.
const Switch = () => {
  const { setActiveOrgId } = useOrgContext();
  return (
    <>
      <button type="button" data-testid="to-org-1" onClick={() => setActiveOrgId('org-1')} />
      <button type="button" data-testid="to-org-2" onClick={() => setActiveOrgId('org-2')} />
    </>
  );
};

const renderPlans = async (
  status: unknown,
  { role = 'owner', orgs = ['org-1'] }: { role?: string; orgs?: string[] } = {},
) => {
  serveGet(get, { [STATUS_URL]: status });
  const out = renderWithStatus(
    <>
      <AdvancedPlans constructionForSale />
      <Switch />
    </>,
    { path: '/accounting/subscription', role, orgs },
  );
  await waitFor(() => expect(statusCalls(get)).toBeGreaterThanOrEqual(1));
  await act(async () => {});
  await act(async () => {});
  return out;
};

const openAndType = async (phone: string, message: string) => {
  const user = userEvent.setup();
  await user.click(requestButton()!);
  if (phone) await user.type(screen.getByLabelText(W.phone), phone);
  if (message) await user.type(screen.getByLabelText(W.message), message);
  return user;
};

const pressSend = async () => {
  await act(async () => {
    fireEvent.click(within(card()).getByRole('button', { name: W.send }));
  });
};

beforeEach(() => {
  get.mockReset();
  post.mockReset();
  supportAnswer = { status: 201, data: { ticket_number: TICKET } };
  checkoutAnswer = { status: 500, data: {} };
  routePost();
  localStorage.clear();
  sessionStorage.clear();
});

// ── DENY ────────────────────────────────────────────────────────────────────
describe('DENY: who never gets "Request setup"', () => {
  it.each(ALL_STATUSES)('an accountant (%s): the card and its words, no button, no last line', async (status) => {
    await renderPlans(ok({ ...STATE[status], can_manage: false }), { role: 'accountant' });
    expect(within(card()).getByText(W.title)).toBeInTheDocument();
    expect(within(card()).getByText(W.price)).toBeInTheDocument();
    expect(within(card()).queryAllByRole('button')).toHaveLength(0);
    expect(within(card()).queryByText(W.after)).not.toBeInTheDocument();
  });

  it.each(ALL_STATUSES)('a deletion open (%s): no button, no last line', async (status) => {
    await renderPlans(ok({ ...STATE[status], deletion_scheduled_for: '2027-01-10T00:00:00Z' }));
    expect(within(card()).getByText(W.price)).toBeInTheDocument();
    expect(within(card()).queryAllByRole('button')).toHaveLength(0);
    expect(within(card()).queryByText(W.after)).not.toBeInTheDocument();
  });

  it('the status read failed (unknown): the card, no button', async () => {
    await renderPlans({ status: 500, data: {} });
    expect(screen.getByTestId('plan-unknown')).toBeInTheDocument();
    expect(within(card()).getByText(W.title)).toBeInTheDocument();
    expect(within(card()).queryAllByRole('button')).toHaveLength(0);
    expect(within(card()).queryByText(W.after)).not.toBeInTheDocument();
  });

  it('while the status is loading: the card, no button', async () => {
    serveGet(get, { [STATUS_URL]: () => new Promise(() => {}) });
    renderWithStatus(<AdvancedPlans constructionForSale />, { path: '/accounting/subscription' });
    await act(async () => {});
    expect(within(card()).getByText(W.title)).toBeInTheDocument();
    expect(within(card()).queryAllByRole('button')).toHaveLength(0);
  });

  it('a body that is not a status (unknown): no button', async () => {
    await renderPlans(ok({ status: 'something_new' }));
    expect(within(card()).queryAllByRole('button')).toHaveLength(0);
  });

  it('a checkout 409 account_deletion_pending whose re-read fails: no button', async () => {
    let n = 0;
    serveGet(get, { [STATUS_URL]: () => (++n === 1 ? ok(STATE.none) : null) });
    checkoutAnswer = { status: 409, data: { error: 'Cancel the account deletion first.', code: 'account_deletion_pending' } };
    renderWithStatus(<AdvancedPlans constructionForSale />, { path: '/accounting/subscription' });
    const user = userEvent.setup();
    expect(await screen.findByRole('button', { name: W.button })).toBeInTheDocument();
    await user.click((await screen.findAllByRole('button', { name: 'Start Free Trial' }))[0]);
    await waitFor(() => expect(screen.getByText(SUB_TEXT.w24Where)).toBeInTheDocument());
    expect(within(card()).queryAllByRole('button')).toHaveLength(0);
  });
});

describe('DENY: never "Thank you" without a 201 carrying a ticket number', () => {
  const cases: Array<[string, PostAnswer, string]> = [
    ['a 200 with a ticket', { status: 200, data: { ticket_number: TICKET } }, W.failed],
    ['a 201 without a ticket', { status: 201, data: {} }, W.failed],
    ['a 201 with an empty ticket', { status: 201, data: { ticket_number: '  ' } }, W.failed],
    ['a 201 with a number for a ticket', { status: 201, data: { ticket_number: 4821 } }, W.failed],
    ['a 400 (the client resolves it)', { status: 400, data: { error: 'All fields are required.' } }, W.failed],
    ['a 429 (resolved)', { status: 429, data: { detail: 'Request was throttled.' } }, W.tooMany],
    ['a 500 (resolved)', { status: 500, data: {} }, W.failed],
    ['undefined (a dropped connection)', undefined, W.failed],
    ['null', null, W.failed],
    ['a rejection (a 401 whose refresh is refused)', () => Promise.reject(new Error('401')), W.failed],
    [
      'a rejection carrying a 429 response',
      () => Promise.reject(Object.assign(new Error('429'), { response: { status: 429, data: {} } })),
      W.tooMany,
    ],
  ];
  it.each(cases)('%s: the refusal\'s words, the typed text stays, the form stays', async (_name, answer, words) => {
    supportAnswer = answer;
    await renderPlans(ok(STATE.active));
    await openAndType('604 555 0100', 'Three crews, start in March.');
    await pressSend();
    await waitFor(() => expect(within(card()).getByRole('alert')).toHaveTextContent(words));
    expect(within(card()).getByRole('alert').textContent).toBe(words);
    expect(text()).not.toContain(THANKS_START);
    expect(screen.queryByTestId('construction-sent')).not.toBeInTheDocument();
    expect(screen.getByLabelText(W.phone)).toHaveValue('604 555 0100');
    expect(screen.getByLabelText(W.message)).toHaveValue('Three crews, start in March.');
    expect(within(card()).getByRole('button', { name: W.send })).toBeInTheDocument();
    expect(supportCalls()).toHaveLength(1);
  });

  it('after a refusal, a second press sends again and can succeed', async () => {
    supportAnswer = { status: 500, data: {} };
    await renderPlans(ok(STATE.active));
    await openAndType('', '');
    await pressSend();
    await waitFor(() => expect(within(card()).getByRole('alert')).toHaveTextContent(W.failed));
    supportAnswer = { status: 201, data: { ticket_number: TICKET } };
    await pressSend();
    await waitFor(() => expect(screen.getByTestId('construction-sent')).toBeInTheDocument());
    expect(supportCalls()).toHaveLength(2);
    expect(within(card()).queryByRole('alert')).not.toBeInTheDocument();
  });
});

describe('DENY: one press, one call', () => {
  it('two presses in one tick: one call', async () => {
    supportAnswer = () => new Promise(() => {});
    await renderPlans(ok(STATE.active));
    await openAndType('', '');
    const send = within(card()).getByRole('button', { name: W.send });
    await act(async () => {
      fireEvent.click(send);
      fireEvent.click(send);
    });
    expect(supportCalls()).toHaveLength(1);
    expect(within(card()).getByRole('button', { name: W.sending })).toHaveAttribute('aria-disabled', 'true');
    // F-10 (review): the fields are read-only while the request is out.
    expect(screen.getByLabelText(W.phone)).toHaveAttribute('readonly');
    expect(screen.getByLabelText(W.message)).toHaveAttribute('readonly');
  });

  it('a press while "Sending…" sends nothing more; Enter in a field neither', async () => {
    supportAnswer = () => new Promise(() => {});
    await renderPlans(ok(STATE.active));
    const user = await openAndType('', '');
    await pressSend();
    await act(async () => {
      fireEvent.click(within(card()).getByRole('button', { name: W.sending }));
    });
    await user.type(screen.getByLabelText(W.phone), '{Enter}');
    expect(supportCalls()).toHaveLength(1);
  });

  it('after "Thank you": no button, no form, so no second request', async () => {
    await renderPlans(ok(STATE.active));
    await openAndType('', '');
    await pressSend();
    await waitFor(() => expect(screen.getByTestId('construction-sent')).toBeInTheDocument());
    expect(within(card()).queryAllByRole('button')).toHaveLength(0);
    expect(screen.queryByTestId('construction-form')).not.toBeInTheDocument();
    expect(within(card()).queryByText(W.after)).not.toBeInTheDocument();
    expect(supportCalls()).toHaveLength(1);
  });
});

describe('DENY: a business switched while the request is out', () => {
  it('the answer stays with the business it was sent for', async () => {
    localStorage.setItem('t2.activeOrg.owner@example.test', 'org-1');
    let release: (v: unknown) => void = () => {};
    supportAnswer = () =>
      new Promise((r) => {
        release = r;
      });
    await renderPlans(ok(STATE.active), { orgs: ['org-1', 'org-2'] });
    await openAndType('604 555 0100', 'For the first business.');
    await pressSend();
    expect(supportCalls()).toHaveLength(1);
    expect(supportCalls()[0][1].message).toContain('Business: Business org-1');

    await act(async () => {
      fireEvent.click(screen.getByTestId('to-org-2'));
    });
    await waitFor(() => expect(requestButton()).toBeInTheDocument());
    expect(screen.queryByTestId('construction-form')).not.toBeInTheDocument();

    await act(async () => {
      release({ status: 201, data: { ticket_number: TICKET } });
    });
    await act(async () => {});
    // The second business: no "Thank you", its own button, nothing typed.
    expect(text()).not.toContain(THANKS_START);
    expect(requestButton()).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(requestButton()!);
    expect(screen.getByLabelText(W.phone)).toHaveValue('');
    expect(screen.getByLabelText(W.message)).toHaveValue('');

    // Back to the first business: its answer, and no button.
    await act(async () => {
      fireEvent.click(screen.getByTestId('to-org-1'));
    });
    await waitFor(() => expect(screen.getByTestId('construction-sent')).toHaveTextContent(W.thanks(TICKET)));
    expect(requestButton()).not.toBeInTheDocument();
    expect(supportCalls()).toHaveLength(1);
  });

  it('the second business can send its own request (with its own name)', async () => {
    localStorage.setItem('t2.activeOrg.owner@example.test', 'org-1');
    await renderPlans(ok(STATE.active), { orgs: ['org-1', 'org-2'] });
    await openAndType('', '');
    await pressSend();
    await waitFor(() => expect(screen.getByTestId('construction-sent')).toBeInTheDocument());
    await act(async () => {
      fireEvent.click(screen.getByTestId('to-org-2'));
    });
    await waitFor(() => expect(requestButton()).toBeInTheDocument());
    await openAndType('', '');
    await pressSend();
    await waitFor(() => expect(screen.getByTestId('construction-sent')).toBeInTheDocument());
    expect(supportCalls().map(([, b]) => b.message.split('\n')[0])).toEqual([
      'Business: Business org-1',
      'Business: Business org-2',
    ]);
  });
});

// ── Who sees what (AM-450 2, the fence) ──────────────────────────────────────
describe('the owner: "Request setup" in every plan state, complimentary included', () => {
  it.each(ALL_STATUSES)('%s', async (status) => {
    await renderPlans(ok(STATE[status]));
    expect(requestButton()).toBeInTheDocument();
    expect(within(card()).getByText(W.after)).toBeInTheDocument();
  });

  it.each(ALL_STATUSES)('%s, complimentary', async (status) => {
    await renderPlans(ok({ ...STATE[status], complimentary: true }));
    expect(requestButton()).toBeInTheDocument();
  });

  it('a live plan without access (W21)', async () => {
    await renderPlans(ok({ ...STATE.active, has_access: false }));
    expect(screen.getByTestId('plan-state')).toHaveTextContent(SUB_TEXT.w21);
    expect(requestButton()).toBeInTheDocument();
  });

  it('a checkout 409 without a code whose re-read fails (W28)', async () => {
    let n = 0;
    serveGet(get, { [STATUS_URL]: () => (++n === 1 ? ok(STATE.none) : { status: 500, data: {} }) });
    checkoutAnswer = { status: 409, data: { error: 'Organization already has an active subscription.' } };
    renderWithStatus(<AdvancedPlans constructionForSale />, { path: '/accounting/subscription' });
    const user = userEvent.setup();
    await user.click((await screen.findAllByRole('button', { name: 'Start Free Trial' }))[0]);
    await waitFor(() => expect(screen.getByText(SUB_TEXT.w28)).toBeInTheDocument());
    expect(requestButton()).toBeInTheDocument();
  });
});

// ── The words (AM-454), character by character ──────────────────────────────
describe('the words', () => {
  it('the card, in order, exactly', async () => {
    await renderPlans(ok(STATE.active));
    const parts = Array.from(card().querySelectorAll('h3, div, p, button'))
      .filter((el) => el.children.length === 0)
      .map((el) => el.textContent)
      // The live region is there, empty, before anything is announced.
      .filter((t) => t !== '');
    expect(within(card()).getByRole('status')).toBeEmptyDOMElement();
    expect(parts).toEqual([W.title, W.price, DAILY_REPORT_LIVE ? W.contractors : W.contractorsWithout, W.includes, W.button, W.after]);
  });

  it('the constants equal the approved words', () => {
    expect(CONSTRUCTION_TEXT.title).toBe(W.title);
    expect(CONSTRUCTION_TEXT.price).toBe(W.price);
    expect(CONSTRUCTION_TEXT.contractors).toBe(DAILY_REPORT_LIVE ? W.contractors : W.contractorsWithout);
    expect(CONSTRUCTION_TEXT.includes).toBe(W.includes);
    expect(CONSTRUCTION_TEXT.button).toBe(W.button);
    expect(CONSTRUCTION_TEXT.after).toBe(W.after);
    expect(CONSTRUCTION_TEXT.phoneLabel).toBe(W.phone);
    expect(CONSTRUCTION_TEXT.messageLabel).toBe(W.message);
    expect(CONSTRUCTION_TEXT.messageHint).toBe(W.hint);
    expect(CONSTRUCTION_TEXT.send).toBe(W.send);
    expect(CONSTRUCTION_TEXT.sending).toBe(W.sending);
    expect(CONSTRUCTION_TEXT.cancel).toBe(W.cancel);
    expect(CONSTRUCTION_TEXT.sent(TICKET)).toBe(W.thanks(TICKET));
    expect(CONSTRUCTION_TEXT.tooMany).toBe(W.tooMany);
    expect(CONSTRUCTION_TEXT.failed).toBe(W.failed);
  });

  it('AM-454 (3): the daily report is one switch; without it the sentence reads as approved', () => {
    expect(DAILY_REPORT_LIVE).toBe(true);
    expect(contractorsLine(true)).toBe(W.contractors);
    expect(contractorsLine(false)).toBe(W.contractorsWithout);
  });

  it('the form\'s words, the 16 px fields, the limits, the labels', async () => {
    await renderPlans(ok(STATE.active));
    await userEvent.setup().click(requestButton()!);
    const form = screen.getByTestId('construction-form');
    const phone = within(form).getByLabelText(W.phone);
    const message = within(form).getByLabelText(W.message);
    expect(phone).toHaveAttribute('type', 'tel');
    expect(phone).toHaveAttribute('maxlength', String(PHONE_MAX));
    expect(message).toHaveAttribute('maxlength', String(MESSAGE_MAX));
    expect(PHONE_MAX).toBe(40);
    expect(MESSAGE_MAX).toBe(1000);
    expect(message).toHaveAccessibleDescription(W.hint);
    for (const f of [phone, message]) {
      expect(f.className.split(/\s+/)).toEqual(expect.arrayContaining(['text-base', 'md:text-sm', 'min-h-11']));
      expect(f).toHaveAttribute('autocomplete', 'off');
    }
    expect(within(form).getByText(W.hint).textContent).toBe(W.hint);
    expect(within(form).getAllByRole('button').map((b) => b.textContent)).toEqual([W.send, W.cancel]);
    for (const b of within(form).getAllByRole('button')) expect(b.className.split(/\s+/)).toContain('h-11');
    expect(requestButton()).not.toBeInTheDocument();
    expect(within(card()).getByText(W.after)).toBeInTheDocument();
  });

  it('"Sending…" while out, then the thank-you with the ticket, announced', async () => {
    let release: (v: unknown) => void = () => {};
    supportAnswer = () =>
      new Promise((r) => {
        release = r;
      });
    await renderPlans(ok(STATE.active));
    await openAndType('', '');
    await pressSend();
    expect(within(card()).getByRole('button', { name: W.sending }).textContent).toBe(W.sending);
    await act(async () => {
      release({ status: 201, data: { ticket_number: TICKET } });
    });
    const sent = await screen.findByTestId('construction-sent');
    expect(sent.textContent).toBe(W.thanks(TICKET));
    expect(sent.closest('[role="status"]')).not.toBeNull();
    expect(sent).toHaveFocus();
  });
});

// ── The request ─────────────────────────────────────────────────────────────
describe('the request: POST /api/support/ as it is', () => {
  it('the body, exactly, with a phone and a message', async () => {
    await renderPlans(ok(STATE.active));
    await openAndType('  604 555 0100 ', '  Three crews.\nStart in March.  ');
    await pressSend();
    expect(supportCalls()).toEqual([
      [
        SUPPORT_URL,
        {
          name: 'Olive',
          email: 'owner@example.test',
          subject: 'Construction setup request',
          message: 'Business: Business org-1\nPhone: 604 555 0100\n\nThree crews.\nStart in March.',
        },
        { timeout: 30000 }, // review F-2 (AM-484 3)
      ],
    ]);
    expect(SUBJECT).toBe('Construction setup request');
  });

  it('nothing typed: "Phone: none" and "No message."', async () => {
    await renderPlans(ok(STATE.active));
    await openAndType('', '');
    await pressSend();
    expect(supportCalls()[0][1].message).toBe('Business: Business org-1\nPhone: none\n\nNo message.');
  });

  it('the name: first and last, else the e-mail; the business from the account\'s list, else "not given"', () => {
    const both = { user: { email: 'a@example.test', first_name: 'Ana', last_name: 'Silva' } };
    const none = { user: { email: 'b@example.test', first_name: '', last_name: ' ' } };
    expect(requestBody(both, 'Silva Paving Ltd.', '', '')).toEqual({
      name: 'Ana Silva',
      email: 'a@example.test',
      subject: SUBJECT,
      message: 'Business: Silva Paving Ltd.\nPhone: none\n\nNo message.',
    });
    expect(requestBody(none, null, '1', 'x').name).toBe('b@example.test');
    expect(requestBody(none, null, '1', 'x').message).toBe('Business: not given\nPhone: 1\n\nx');
    expect(requestBody(both, '  ', '', '').message.split('\n')[0]).toBe('Business: not given');
  });

  it('the limits hold in the body too', () => {
    const acc = { user: { email: 'a@example.test', first_name: 'A'.repeat(200), last_name: 'B'.repeat(200) } };
    const b = requestBody(acc, 'X', '9'.repeat(60), 'm'.repeat(1200));
    expect(b.name).toHaveLength(255);
    expect(b.message).toBe(`Business: X\nPhone: ${'9'.repeat(40)}\n\n${'m'.repeat(1000)}`);
  });
});

// ── The form ────────────────────────────────────────────────────────────────
describe('the form', () => {
  it('the phone field takes the focus; Cancel closes it and gives the focus back to the button', async () => {
    await renderPlans(ok(STATE.active));
    const user = userEvent.setup();
    await user.click(requestButton()!);
    expect(screen.getByLabelText(W.phone)).toHaveFocus();
    await user.click(within(card()).getByRole('button', { name: W.cancel }));
    expect(screen.queryByTestId('construction-form')).not.toBeInTheDocument();
    expect(requestButton()).toHaveFocus();
    expect(supportCalls()).toHaveLength(0);
  });

  it('Escape closes it and gives the focus back; what was typed is there on reopening', async () => {
    await renderPlans(ok(STATE.active));
    const user = await openAndType('604 555 0100', 'Two crews.');
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('construction-form')).not.toBeInTheDocument();
    expect(requestButton()).toHaveFocus();
    await user.click(requestButton()!);
    expect(screen.getByLabelText(W.phone)).toHaveValue('604 555 0100');
    expect(screen.getByLabelText(W.message)).toHaveValue('Two crews.');
    expect(supportCalls()).toHaveLength(0);
  });

  it('while sending, Escape and Cancel do not close it, and the answer lands in it', async () => {
    let release: (v: unknown) => void = () => {};
    supportAnswer = () =>
      new Promise((r) => {
        release = r;
      });
    await renderPlans(ok(STATE.active));
    const user = await openAndType('', 'Hello');
    await pressSend();
    await user.keyboard('{Escape}');
    await act(async () => {
      fireEvent.click(within(card()).getByRole('button', { name: W.cancel }));
    });
    expect(screen.getByTestId('construction-form')).toBeInTheDocument();
    await act(async () => {
      release({ status: 429, data: {} });
    });
    expect(within(card()).getByRole('alert').textContent).toBe(W.tooMany);
    expect(screen.getByLabelText(W.message)).toHaveValue('Hello');
  });

  it('a form, not a dialog', async () => {
    await renderPlans(ok(STATE.active));
    await userEvent.setup().click(requestButton()!);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(card().contains(screen.getByTestId('construction-form'))).toBe(true);
  });

  it('no advertising event for this button', async () => {
    window.dataLayer = [];
    await renderPlans(ok(STATE.active));
    await openAndType('604 555 0100', 'Hi');
    await pressSend();
    await waitFor(() => expect(screen.getByTestId('construction-sent')).toBeInTheDocument());
    expect(window.dataLayer).toEqual([]);
    delete window.dataLayer;
  });
});

// ── Its place ───────────────────────────────────────────────────────────────
describe('its place on the page', () => {
  it('right after the three plan cards, before "Manage subscription", the full width of the row', async () => {
    await renderPlans(ok(STATE.active));
    const cards = screen.getByTestId('plan-cards');
    expect(cards.nextElementSibling).toBe(card());
    expect(card().parentElement).toBe(cards.parentElement);
    const manage = screen.getByText('Manage subscription').closest('div')!;
    expect(card().nextElementSibling).toBe(manage);
    expect(cards.contains(card())).toBe(false);
    expect(card().className.split(/\s+/)).toEqual(
      expect.arrayContaining(['rounded-2xl', 'border', 'border-gray-200', 'bg-white', 'p-6', 'mt-6']),
    );
  });

  it('no Construction card inside the three cards or the chosen plan\'s box', async () => {
    // F-9 (review): with a chosen plan, so the box is really there.
    serveGet(get, { [STATUS_URL]: ok(STATE.none) });
    renderWithStatus(<AdvancedPlans constructionForSale />, { path: '/accounting/subscription?size=growth' });
    const box = await screen.findByTestId('plan-chosen');
    for (const words of [W.title, W.price, W.button, W.after]) expect(within(box).queryByText(words)).not.toBeInTheDocument();
    expect(box.contains(card())).toBe(false);
    expect(within(screen.getByTestId('plan-cards')).queryByText(W.title)).not.toBeInTheDocument();
    expect(screen.getAllByTestId(/^plan-card-/).map((el) => el.dataset.testid)).toEqual([
      'plan-card-starter',
      'plan-card-growth',
      'plan-card-pro',
    ]);
  });
});

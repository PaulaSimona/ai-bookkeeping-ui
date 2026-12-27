// S98 G61c (AM-483): what reaches Sentry. The real @sentry/react 10.53 client,
// its default integrations and our two functions; a transport of our own keeps
// every envelope the client would send. Nothing leaves the test.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import userEvent from '@testing-library/user-event';
import * as Sentry from '@sentry/react';
import type { Breadcrumb, ErrorEvent } from '@sentry/react';
import { cutAddress, placeOfElement, privateBreadcrumb, privateEvent } from './sentryPrivacy';

// A name as a person or a business may write it: quotes, brackets, " > ", an emoji and a line break.
const NAME = 'Dana "D" Ruiz [Crew > 2] 😀\nLtd';

const bodies: string[] = [];
const decode = (b: string | Uint8Array) => (typeof b === 'string' ? b : new TextDecoder().decode(b));

interface Item { header: { type?: string }; payload: Record<string, any> }
const items = (): Item[] =>
  bodies.flatMap((body) => {
    const lines = body.split('\n').filter(Boolean);
    const out: Item[] = [];
    for (let i = 1; i + 1 < lines.length; i += 2) out.push({ header: JSON.parse(lines[i]), payload: JSON.parse(lines[i + 1]) });
    return out;
  });
const errorEvents = () => items().filter((i) => i.header.type === 'event').map((i) => i.payload);

const add = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string>, parent: Element = document.body) => {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  parent.appendChild(el);
  return el;
};

const xhr = (url: string) =>
  new Promise<void>((resolve) => {
    const r = new XMLHttpRequest();
    r.open('GET', url);
    r.addEventListener('loadend', () => setTimeout(resolve, 0));
    r.send();
  });

describe('error reports carry no name, no label and no address after "?" (the real Sentry client)', () => {
  beforeAll(async () => {
    window.history.replaceState(null, '', '/reset-password?token=CANARY-TOKEN#CANARY-HASH');
    Object.defineProperty(document, 'referrer', { value: 'https://mail.example/inbox?CANARY-REF#CANARY-REF2', configurable: true });
    Sentry.init({
      dsn: 'http://publickey@127.0.0.1:9/1',
      environment: 'test',
      tracesSampleRate: 0.1,
      beforeBreadcrumb: privateBreadcrumb,
      beforeSend: privateEvent,
      transport: (options) =>
        Sentry.createTransport(options, (request) => {
          bodies.push(decode(request.body));
          return Promise.resolve({ statusCode: 200 });
        }),
    });

    const user = userEvent.setup();
    const list = add('div', { class: 'list rounded-lg' });
    const open = add('button', { class: 'row-button text-[var(--color-primary)]', 'aria-label': `Open ${NAME} CANARY-ARIA`, title: `CANARY-TITLE ${NAME}`, id: 'CANARY-ID', name: 'CANARY-NAME' }, list);
    open.textContent = 'Open';
    add('img', { alt: `CANARY-ALT ${NAME}`, class: 'avatar' }, add('button', { class: 'photo' }, list));
    const search = add('input', { type: 'search', class: 'search-box', name: 'CANARY-FIELD', placeholder: 'CANARY-PLACEHOLDER', 'aria-label': 'CANARY-SEARCH-LABEL' }, list);

    await user.click(open);
    await user.click(list.querySelector('img')!);
    await user.type(search, 'CANARY-TYPED');
    window.history.pushState(null, '', '/accounting/documents?q=CANARY-SEARCH#CANARY-FRAG');
    window.history.pushState(null, '', '/verify-email?token=CANARY-VERIFY');
    await xhr('http://127.0.0.1:9/api/documents/?q=CANARY-XHR#CANARY-XHR2');
    await fetch('http://127.0.0.1:9/api/accounting/clients/7/?name=CANARY-FETCH').catch(() => undefined);
    window.history.pushState(null, '', '/reset-password?token=CANARY-TOKEN#CANARY-HASH');
    console.log('[upload] Authorization header will be:', 'Bearer CANARY-CONSOLE-TOKEN');
    console.warn('[upload] file:', { name: `CANARY-CONSOLE-FILE ${NAME}.pdf` });

    Sentry.captureException(new Error('probe-boom'));
    await Sentry.flush(2000);
  });

  afterAll(async () => {
    await Sentry.close(2000);
  });

  it('sends the report: the error, its stack and the records are there (positive control)', () => {
    const events = errorEvents();
    expect(events).toHaveLength(1);
    const ev = events[0];
    expect(ev.exception.values[0].value).toBe('probe-boom');
    expect(ev.exception.values[0].stacktrace.frames.length).toBeGreaterThan(0);
    expect(ev.environment).toBe('test');
    const cats = ev.breadcrumbs.map((b: Breadcrumb) => b.category);
    expect(cats).toEqual(expect.arrayContaining(['ui.click', 'ui.input', 'navigation', 'xhr', 'fetch']));
    expect(cats).not.toContain('console'); // two console lines were printed (AM-485)
  });

  it('no canary text in any envelope: names, labels, titles, alts, ids, typed words, search words, tokens, the referrer', () => {
    expect(bodies.length).toBeGreaterThan(0);
    for (const body of bodies) expect(body).not.toMatch(/CANARY/);
    for (const body of bodies) expect(body).not.toContain('Ruiz');
  });

  it('a click record keeps the tags and class names of the element and its parents, nothing else', () => {
    const clicks = errorEvents()[0].breadcrumbs.filter((b: Breadcrumb) => b.category === 'ui.click').map((b: Breadcrumb) => b.message);
    expect(clicks).toEqual([
      'body > div.list.rounded-lg > button.row-button.text-[var(--color-primary)]',
      'body > div.list.rounded-lg > button.photo > img.avatar',
      'body > div.list.rounded-lg > input.search-box', // type() clicks the field first
    ]);
    const keys = errorEvents()[0].breadcrumbs.filter((b: Breadcrumb) => b.category === 'ui.input').map((b: Breadcrumb) => b.message);
    expect(keys).toEqual(['body > div.list.rounded-lg > input.search-box']);
  });

  it('every address ends before "?" and "#": the moves between pages, the requests, the page and the referrer; a path keeps its ids', () => {
    const ev = errorEvents()[0];
    const nav = ev.breadcrumbs.filter((b: Breadcrumb) => b.category === 'navigation').map((b: Breadcrumb) => b.data);
    expect(nav).toEqual([
      { from: '/reset-password', to: '/accounting/documents' },
      { from: '/accounting/documents', to: '/verify-email' },
      { from: '/verify-email', to: '/reset-password' },
    ]);
    const req = ev.breadcrumbs.filter((b: Breadcrumb) => b.category === 'xhr' || b.category === 'fetch').map((b: Breadcrumb) => b.data!.url);
    expect(req).toEqual(['http://127.0.0.1:9/api/documents/', 'http://127.0.0.1:9/api/accounting/clients/7/']);
    expect(ev.request.url).toBe('http://localhost:3000/reset-password');
    expect(ev.request.headers.Referer).toBe('https://mail.example/inbox');
  });
});

describe('the place of an element is built from the element, not cut from a text', () => {
  it('a name with quotes, brackets, " > ", an emoji and a line break never enters it', () => {
    document.body.innerHTML = '';
    const row = add('div', { class: 'row  grid\ngrid-cols-12', 'aria-label': NAME, title: NAME });
    const b = add('button', { class: 'col-span-1', 'aria-label': NAME, title: NAME, name: NAME, id: 'x', alt: NAME, placeholder: NAME, value: NAME }, row);
    expect(placeOfElement(b)).toBe('body > div.row.grid.grid-cols-12 > button.col-span-1');
  });

  it('stops at five elements and near 80 characters, as Sentry does', () => {
    document.body.innerHTML = '';
    let parent: Element = document.body;
    for (let i = 0; i < 7; i++) parent = add('div', { class: `d${i}` }, parent);
    expect(placeOfElement(parent)).toBe('div.d2 > div.d3 > div.d4 > div.d5 > div.d6');
    const long = add('span', { class: 'x'.repeat(90) }, parent);
    expect(placeOfElement(long)).toBe(`span.${'x'.repeat(90)}`);
  });

  it('an SVG element keeps its tag (its class is not text)', () => {
    document.body.innerHTML = '';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-label', NAME);
    add('button', { class: 'icon' }).appendChild(svg);
    expect(placeOfElement(svg)).toBe('body > button.icon > svg');
  });
});

describe('addresses', () => {
  it('end before the first "?" or "#"; a path keeps its ids; anything not text stays as it is', () => {
    expect(cutAddress('/verify-email?token=abc')).toBe('/verify-email');
    expect(cutAddress('/reset-password#token=abc?x')).toBe('/reset-password');
    expect(cutAddress('https://h/api/accounting/sales-invoices/9f1c/?page=2')).toBe('https://h/api/accounting/sales-invoices/9f1c/');
    expect(cutAddress('/accounting/invoices/42')).toBe('/accounting/invoices/42');
    expect(cutAddress(undefined)).toBeUndefined();
    expect(cutAddress(7)).toBe(7);
  });

  it('a console line is never a record (AM-485); the record of a sent report is passed on unchanged', () => {
    const c: Breadcrumb = { category: 'console', level: 'log', message: 'Bearer CANARY', data: { arguments: ['Bearer CANARY'], logger: 'console' } };
    expect(privateBreadcrumb(c) === null).toBe(true);
    const s: Breadcrumb = { category: 'sentry.event', event_id: 'e1', level: 'error', message: 'Error: probe-boom' };
    expect(privateBreadcrumb(s)).toBe(s);
  });
});

describe('a function of ours that fails drops the record, never the report, and never sends it as it was', () => {
  it('a click whose element cannot be read: the record is dropped (Sentry alone would keep "<unknown>")', () => {
    const event = { get target(): unknown { throw new Error('boom'); } };
    expect(privateBreadcrumb({ category: 'ui.click', message: 'button[aria-label="CANARY"]' }, { event })).toBeNull();
  });

  it('a click with no element in its hint: the record is dropped', () => {
    expect(privateBreadcrumb({ category: 'ui.click', message: 'button[aria-label="CANARY"]' }, {})).toBeNull();
    expect(privateBreadcrumb({ category: 'ui.click', message: 'button[aria-label="CANARY"]' })).toBeNull();
  });

  it('a request record whose data cannot be read: the record is dropped', () => {
    const data = new Proxy({ url: '/x?q=CANARY' }, { ownKeys() { throw new Error('boom'); } });
    expect(privateBreadcrumb({ category: 'xhr', data }) === null).toBe(true);
  });

  it('a report whose request cannot be read: the request is removed, the error is kept and the report is sent', () => {
    const event = {
      exception: { values: [{ type: 'Error', value: 'probe-boom', stacktrace: { frames: [{ filename: 'https://h/assets/index.js', lineno: 1 }] } }] },
      request: { get url(): string { throw new Error('boom'); }, headers: {} },
    } as unknown as ErrorEvent;
    const out = privateEvent(event);
    expect(out === event).toBe(true);
    expect('request' in out).toBe(false);
    expect(out.exception!.values![0].value).toBe('probe-boom');
    expect(out.exception!.values![0].stacktrace!.frames).toEqual([{ filename: 'https://h/assets/index.js', lineno: 1 }]);
  });

  it('a stack whose frames cannot be read: that stack is removed, the error and the request are kept', () => {
    const frames = new Proxy([], { get() { throw new Error('boom'); } });
    const event = {
      exception: { values: [{ type: 'Error', value: 'probe-boom', stacktrace: { frames } }] },
      request: { url: 'https://h/reset-password?token=CANARY', headers: { Referer: 'https://m/?CANARY' } },
    } as unknown as ErrorEvent;
    const out = privateEvent(event);
    expect('stacktrace' in out.exception!.values![0]).toBe(false);
    expect(out.exception!.values![0]).toEqual({ type: 'Error', value: 'probe-boom' });
    expect(out.request).toEqual({ url: 'https://h/reset-password', headers: { Referer: 'https://m/' } });
  });

  it('an error without a stack whose one frame is the page itself: that address is cut, nothing else of it changes', () => {
    const event = {
      exception: { values: [{ type: 'Error', value: 'Script error.', stacktrace: { frames: [{ filename: 'https://h/verify-email?token=CANARY', function: '?', in_app: true, lineno: 0, colno: 0 }] } }] },
    } as unknown as ErrorEvent;
    expect(privateEvent(event).exception!.values![0].stacktrace!.frames).toEqual([
      { filename: 'https://h/verify-email', function: '?', in_app: true, lineno: 0, colno: 0 },
    ]);
  });
});

describe('a thrown or rejected object arrives without its copy (extra.__serialized__, R-3; the real Sentry client)', () => {
  const sent: string[] = [];
  const reports = () => sent.flatMap((body) => {
    const lines = body.split('\n').filter(Boolean);
    return lines.slice(1).filter((_, i) => i % 2 === 1).map((l) => JSON.parse(l)).filter((p) => p.exception);
  });

  beforeAll(() => {
    Sentry.init({
      dsn: 'http://publickey@127.0.0.1:9/1',
      beforeBreadcrumb: privateBreadcrumb,
      beforeSend: privateEvent,
      transport: (options) =>
        Sentry.createTransport(options, (request) => {
          sent.push(decode(request.body));
          return Promise.resolve({ statusCode: 200 });
        }),
    });
    Sentry.setExtra('kept', 'yes');
  });

  afterAll(async () => {
    await Sentry.close(2000);
  });

  it('a plain object: its fields are not sent; the message with its keys, the other extras and the report stay', async () => {
    sent.length = 0;
    Sentry.captureException({ client: `CNRYobj ${NAME}`, amount: 'CNRYamount' });
    await Sentry.flush(2000);
    expect(reports()).toHaveLength(1);
    const ev = reports()[0];
    expect(ev.exception.values[0].value).toBe('Object captured as exception with keys: amount, client');
    expect(ev.extra).toEqual({ kept: 'yes' });
    expect(sent.join('')).not.toMatch(/CNRY|Ruiz/);
  });

  it('an Event whose target has an aria-label: the label, title and name of the element are not sent; the message stays', async () => {
    sent.length = 0;
    const button = add('button', { class: 'pay', 'aria-label': `CNRYevtaria ${NAME}`, title: 'CNRYevttitle', name: 'CNRYevtname' });
    let clicked: Event | undefined;
    button.addEventListener('click', (e) => { clicked = e; });
    button.click();
    Sentry.captureException(clicked);
    await Sentry.flush(2000);
    expect(reports()).toHaveLength(1);
    const ev = reports()[0];
    expect(ev.exception.values[0].value).toMatch(/^Event `MouseEvent` \(type=click\) captured as exception/);
    expect(ev.extra).toEqual({ kept: 'yes' });
    expect(sent.join('')).not.toMatch(/CNRY|Ruiz/);
  });
});

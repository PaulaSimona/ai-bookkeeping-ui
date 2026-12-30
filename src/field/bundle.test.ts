// CON-6P commit 1 — the page as it is shipped (AM-542 B 11; CON-T2 5d): one
// HTML, one script, one style sheet, nothing from another address, no Sentry,
// no tag, no sign-in code, no store, no api client of the app; at most 90 KB
// together, compressed. Reads dist/ as `npm run build` left it (CI and the
// gates build before they test).
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const DIST = resolve(__dirname, '..', '..', 'dist');
const LIMIT = 90_000;

function shipped() {
  const htmlPath = resolve(DIST, 'field.html');
  if (!existsSync(htmlPath)) throw new Error('dist/field.html is missing: run `npm run build` before `npm test`');
  const html = readFileSync(htmlPath, 'utf8');
  const scripts = [...html.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
  const links = [...html.matchAll(/<link\b[^>]*>/g)].map((m) => m[0]);
  const js = /src="\/assets\/(field-[\w-]+\.js)"/.exec(html)?.[1];
  const css = /href="\/assets\/(field-[\w-]+\.css)"/.exec(html)?.[1];
  return { html, scripts, links, js, css };
}

const read = (name: string) => readFileSync(resolve(DIST, 'assets', name), 'utf8');

describe('the shipped page', () => {
  it('one HTML, one script and one style sheet, both under /assets/, nothing inline, nothing from another address', () => {
    const { html, scripts, links, js, css } = shipped();
    expect(scripts).toHaveLength(1);
    expect(js).toBeDefined();
    expect(css).toBeDefined();
    expect(links.filter((l) => /rel="stylesheet"/.test(l))).toHaveLength(1);
    // The only other <link> is the icon made of nothing (no request for /favicon.ico).
    expect(links.filter((l) => !/rel="stylesheet"/.test(l))).toEqual(['<link rel="icon" href="data:," />']);
    expect(html).not.toMatch(/<style\b/);
    expect(html).not.toMatch(/<script\b[^>]*>[^<\s]/);
    expect(html).not.toMatch(/\son\w+=/);
    expect(html).not.toMatch(/https?:|\/\//);
    expect(html).toContain('<title>Daily report</title>');
    // The page's files are its own: the app's script and style sheet are not named.
    const fieldFiles = readdirSync(resolve(DIST, 'assets')).filter((f) => f.startsWith('field-'));
    expect(fieldFiles.sort()).toEqual([css, js].sort());
  });

  it('at most 90 KB together, compressed', () => {
    const { html, js, css } = shipped();
    const size = [html, read(js!), read(css!)].reduce((n, text) => n + gzipSync(text).length, 0);
    expect(size).toBeLessThanOrEqual(LIMIT);
  });

  it.each(['sentry', 'gtag', 'googletagmanager', '/api/accounting', 'access_token', 'redux', 'axios', 'localforage', 'stripe', 'plaid'])(
    'the page holds no "%s"',
    (word) => {
      const { html, js, css } = shipped();
      for (const text of [html, read(js!), read(css!)]) expect(text.toLowerCase()).not.toContain(word);
    },
  );

  // CON-6R: the foreman's page holds no word of money (React's own "frame rates" is not the page's word).
  it('the page holds no word of money: no "$" before a number, no cost, price, rate, amount, invoice or labour', () => {
    const { html, js, css } = shipped();
    for (const text of [html, read(js!).replace(/forcing frame rates/g, ''), read(css!)]) {
      expect(text).not.toMatch(/\$\s?\d/);
      expect(text).not.toMatch(/\b(cost|costs|price|prices|rate|rates|amount|amounts|invoice|invoices|labour|money|dollars?|contract|wages?)\b/i);
    }
    expect(read(js!)).toContain('Hours each');
  });

  it('the daily report says "Total … h", never "crew hours" (AM-545 C 1; AM-557 6)', () => {
    const { html, js, css } = shipped();
    for (const text of [html, read(js!), read(css!)]) expect(text).not.toMatch(/crew\s+hours/i);
    expect(read(js!)).toContain('Total ');
  });

  it('the page holds no "refresh" but the three names of React\'s own developer-tools hook', () => {
    const { html, js, css } = shipped();
    const REACT_OWN = new Set(['findHostInstancesForRefresh', 'scheduleRefresh', 'setRefreshHandler']);
    for (const text of [html, read(js!), read(css!)]) {
      const words = [...text.matchAll(/[\w$]*refresh[\w$]*/gi)].map((m) => m[0]);
      for (const w of words) expect(REACT_OWN.has(w), w).toBe(true);
    }
  });

  it('the script asks only the field lane, and loads nothing from another address', () => {
    const { js } = shipped();
    const text = read(js!);
    const apis = [...text.matchAll(/\/api\/[\w/-]*/g)].map((m) => m[0]);
    expect(apis.length).toBeGreaterThan(0);
    for (const a of apis) expect(a.startsWith('/api/field/')).toBe(true);
    // React's own words carry addresses that are never loaded: its error
    // decoder, and the XML namespace names react-dom compares elements with.
    const NEVER_LOADED = new Set([
      'https://reactjs.org/docs/error-decoder.html?invariant=',
      'http://www.w3.org/1998/Math/MathML',
      'http://www.w3.org/1999/xhtml',
      'http://www.w3.org/1999/xlink',
      'http://www.w3.org/2000/svg',
      'http://www.w3.org/XML/1998/namespace',
    ]);
    const addresses = [...text.matchAll(/https?:\/\/[^\s"'`)]*/g)].map((m) => m[0]);
    for (const a of addresses) expect(NEVER_LOADED.has(a), a).toBe(true);
    expect(text).not.toMatch(/\bimport\(/);
  });

  it("the app's own page names none of the page's files", () => {
    const { js, css } = shipped();
    const index = readFileSync(resolve(DIST, 'index.html'), 'utf8');
    expect(index).not.toContain(js!);
    expect(index).not.toContain(css!);
    expect(index).not.toContain('field');
  });
});

// Both ways (CON-6P BUILD): the page imports nothing from the rest of src/,
// and nothing of src/ imports the page.
const SOURCES = import.meta.glob('/src/**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<
  string,
  string
>;
const importsOf = (source: string) =>
  [...source.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)].map((m) => m[1]);
const isPage = (path: string) => path.startsWith('/src/field/');
const isKit = (path: string) => /\.test\.tsx?$/.test(path) || /\.testkit\.tsx?$/.test(path);

describe('the page and the app stay apart', () => {
  it('reads the source tree', () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(100);
    expect(Object.keys(SOURCES)).toContain('/src/field/main.tsx');
    expect(Object.keys(SOURCES)).toContain('/src/main.tsx');
  });

  it('the page imports only its own files, React and react-dom', () => {
    const offenders: string[] = [];
    for (const [path, source] of Object.entries(SOURCES)) {
      if (!isPage(path) || isKit(path)) continue;
      for (const target of importsOf(source)) {
        const ok = /^\.\/[\w.-]+$/.test(target) || target === 'react' || target === 'react-dom/client';
        if (!ok) offenders.push(`${path} -> ${target}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("the page's tests import only the page, its kit and the test tools", () => {
    const offenders: string[] = [];
    for (const [path, source] of Object.entries(SOURCES)) {
      if (!isPage(path) || !isKit(path)) continue;
      for (const target of importsOf(source)) {
        const ok = /^\.\/[\w.-]+$/.test(target) || /^(react|react-dom\/client|vitest|@testing-library\/[\w-]+|node:\w+)$/.test(target);
        if (!ok) offenders.push(`${path} -> ${target}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('nothing of the rest of src/ imports the page', () => {
    const offenders: string[] = [];
    for (const [path, source] of Object.entries(SOURCES)) {
      if (isPage(path)) continue;
      for (const target of importsOf(source)) if (/(^|\/)field(\/|$)/.test(target)) offenders.push(`${path} -> ${target}`);
    }
    expect(offenders).toEqual([]);
  });
});

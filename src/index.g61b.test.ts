// S98 G61b, commit 1 (AM-465 (3)): Safari on an iPhone enlarges the page when a
// field with text under 16 px is touched, and it stays enlarged because the app
// changes pages without a reload. Under 768 px, on the screen only, every text
// field, select and textarea has 16 px text: ONE rule in src/index.css, outside
// every @layer (an unlayered rule wins over Tailwind's layered utilities such
// as text-sm). jsdom applies no media queries, so the rule is read here as text;
// its effect (63 fields at 14 and 13 px → 16 px at 375 px, nothing from 768 px
// up) was measured in a real browser for the report. Read from disk: vitest
// hands a CSS import to its CSS pipeline, which gives '' even with ?raw.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WIDE_QUERY } from '@/components/Layout/PhoneMenu';

const css = readFileSync(resolve(__dirname, 'index.css'), 'utf8');
const html = readFileSync(resolve(__dirname, '..', 'index.html'), 'utf8');

interface Rule {
  selector: string;
  body: string;
  // The at-rules around it, outermost first, e.g. ['@media not print', '@media (width < 48rem)'].
  around: string[];
}

// A small reader for this one file: comments out, then every block with its
// enclosing at-rules. Enough for plain CSS (no strings holding braces).
const rulesOf = (source: string): Rule[] => {
  const text = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules: Rule[] = [];
  const stack: string[] = [];
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (c === '{') {
      const prelude = text.slice(start, i).trim().replace(/\s+/g, ' ');
      const end = text.indexOf('}', i);
      const inner = text.slice(i + 1, end);
      if (!prelude.startsWith('@') && !inner.includes('{')) {
        rules.push({ selector: prelude, body: inner.trim(), around: [...stack] });
        i = end;
      } else {
        stack.push(prelude);
      }
      start = i + 1;
    } else if (c === '}') {
      stack.pop();
      start = i + 1;
    } else if (c === ';' && stack.length === 0) {
      start = i + 1; // a top-level statement such as @import "tailwindcss";
    }
  }
  return rules;
};

const selectors = (r: Rule) => r.selector.split(/,(?![^(]*\))/).map((s) => s.trim());
const fieldRules = () =>
  rulesOf(css).filter((r) => /font-size/.test(r.body) && selectors(r).some((s) => /^(input|select|textarea)\b/.test(s)));
const theRule = () => {
  const found = fieldRules();
  expect(found).toHaveLength(1);
  return found[0];
};

// Boxes that are pressed, chosen or never typed in: left alone.
const NOT_TYPED = ['checkbox', 'radio', 'range', 'file', 'hidden', 'submit', 'button', 'image', 'color'];

describe('G61b commit 1: fields of 16 px on a phone (src/index.css)', () => {
  it('has one rule that gives input, select and textarea 16 px text', () => {
    const rule = theRule();
    const sel = selectors(rule);
    expect(sel).toHaveLength(3);
    expect(sel[0].startsWith('input:not(')).toBe(true);
    expect(sel.slice(1)).toEqual(['select', 'textarea']);
    expect(rule.body.replace(/\s+/g, '')).toBe('font-size:16px;');
  });

  it('is outside every @layer, so it wins over Tailwind utilities such as text-sm', () => {
    const rule = theRule();
    expect(rule.around.length).toBeGreaterThan(0);
    expect(rule.around.filter((a) => a.startsWith('@layer'))).toEqual([]);
    expect(rule.around.every((a) => a.startsWith('@media'))).toBe(true);
  });

  it('applies on the screen only and only under 768 px: the boundary of max-md and of the phone menu', () => {
    const rule = theRule();
    expect(rule.around).toEqual(['@media not print', '@media (width < 48rem)']);
    // The same width as the phone menu's own boundary (PhoneMenu.tsx).
    expect(WIDE_QUERY).toBe('(min-width: 48rem)');
  });

  it('leaves checkboxes, radios, ranges, file pickers, hidden fields and button-like inputs alone', () => {
    const rule = theRule();
    const input = selectors(rule)[0];
    const types = Array.from(input.matchAll(/\[type='([a-z]+)'\]/g)).map((m) => m[1]);
    expect(types).toEqual(NOT_TYPED);
    // Every exclusion sits inside the one :not(), nothing else narrows the input.
    expect(input.replace(/\s+/g, '')).toBe(`input:not(${NOT_TYPED.map((t) => `[type='${t}']`).join(',')})`);
  });

  it('never takes zoom away: the viewport tag has no maximum-scale and no user-scalable', () => {
    const viewport = html.match(/<meta\s+name="viewport"\s+content="([^"]*)"/);
    expect(viewport).not.toBeNull();
    expect(viewport?.[1]).toBe('width=device-width, initial-scale=1.0');
    expect(html).not.toMatch(/maximum-scale|user-scalable/i);
  });
});

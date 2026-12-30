// CON-6P — readable in sun, dark and bright (prompt: contrast 7:1 for text);
// fields 16 px or larger, buttons 44 px or taller (AM-542 B 4). Read from the
// style sheet itself (vitest's ?raw gives an empty string for CSS).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, 'field.css'), 'utf8');

function vars(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]] = m[2];
  return out;
}

const bright = vars(/:root\s*\{([^}]*)\}/.exec(css)![1]);
const darkBlock = /@media\s*\(prefers-color-scheme:\s*dark\)\s*\{\s*:root\s*\{([^}]*)\}/.exec(css);
const dark = { ...bright, ...vars(darkBlock ? darkBlock[1] : '') };

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrast(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// Every pair of text and ground the page uses.
const PAIRS: Array<[string, string]> = [
  ['fg', 'bg'],
  ['muted', 'bg'],
  ['accent', 'bg'],
  ['on-accent', 'accent'],
  ['err', 'bg'],
  ['ok', 'bg'],
  ['fg', 'field'],
];

describe('readable in sun', () => {
  it('both schemes name every colour', () => {
    expect(darkBlock).not.toBeNull();
    for (const [t, g] of PAIRS) {
      for (const scheme of [bright, dark]) {
        expect(scheme[t]).toMatch(/^#/);
        expect(scheme[g]).toMatch(/^#/);
      }
    }
    expect(dark.bg).not.toBe(bright.bg);
  });

  it.each(PAIRS)('%s on %s: 7:1 or more, bright and dark', (t, g) => {
    expect(contrast(bright[t], bright[g])).toBeGreaterThanOrEqual(7);
    expect(contrast(dark[t], dark[g])).toBeGreaterThanOrEqual(7);
  });

  it('every colour in the sheet comes from these names', () => {
    const outside = css.replace(/--[\w-]+:\s*#[0-9a-fA-F]{6}\s*;/g, '');
    expect(outside).not.toMatch(/#[0-9a-fA-F]{3,8}\b|rgb|hsl/);
  });
});

describe('sizes for gloves', () => {
  it('every font size is 16 px or larger', () => {
    const sizes = [...css.matchAll(/font-size:\s*([\d.]+)(px|rem|em|%)?/g)];
    expect(sizes.length).toBeGreaterThan(0);
    for (const s of sizes) {
      expect(s[2]).toBe('px');
      expect(Number(s[1])).toBeGreaterThanOrEqual(16);
    }
  });

  it('fields are 16 px or larger and buttons 44 px or taller', () => {
    const rule = (sel: RegExp) => {
      const m = new RegExp(`${sel.source}\\s*\\{([^}]*)\\}`).exec(css);
      expect(m, String(sel)).not.toBeNull();
      return m![1];
    };
    const fields = rule(/input,\s*select,\s*textarea/);
    expect(Number(/font-size:\s*(\d+)px/.exec(fields)![1])).toBeGreaterThanOrEqual(16);
    expect(Number(/min-height:\s*(\d+)px/.exec(fields)![1])).toBeGreaterThanOrEqual(44);
    const buttons = rule(/\nbutton/);
    expect(Number(/min-height:\s*(\d+)px/.exec(buttons)![1])).toBeGreaterThanOrEqual(44);
    expect(Number(/font-size:\s*(\d+)px/.exec(buttons)![1])).toBeGreaterThanOrEqual(16);
  });
});

// AM-521: the logo carries the brand's own colours (#5CE1E6, #0CC0DF, #00A8E8,
// Paula's original file of 2023), and the browser icon is square, as Google
// asks. The two blues that are not the brand's (#4DA6FF, #0066FF) are in
// neither file.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const logo = readFileSync(resolve(__dirname, 'logo.svg'), 'utf8');
const icon = readFileSync(resolve(__dirname, '..', '..', 'public', 'icon.svg'), 'utf8');

describe('AM-521: the logo and the browser icon', () => {
  it('the icon\'s viewBox is square; logo.svg and icon.svg hold neither #4DA6FF nor #0066FF', () => {
    const box = /viewBox="([^"]+)"/.exec(icon)?.[1].trim().split(/[\s,]+/).map(Number);
    expect(box).toHaveLength(4);
    expect(box![2]).toBeGreaterThan(0);
    expect(box![2]).toBe(box![3]);
    for (const file of [logo, icon]) {
      expect(file.toUpperCase()).not.toContain('#4DA6FF');
      expect(file.toUpperCase()).not.toContain('#0066FF');
    }
  });
});

// AM-590 A 2: no second dot after a name that ends in one.
import { describe, expect, it } from 'vitest';
import { W } from './words';

describe('the foreman is thanked by name', () => {
  it.each([
    ['Dave', 'Sent. Thank you, Dave.'],
    ['J.', 'Sent. Thank you, J.'],
    ['...', 'Sent. Thank you, ...'],
  ])('%s', (name, words) => {
    expect(W.sentThanks(name)).toBe(words);
  });
});

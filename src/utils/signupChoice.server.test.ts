// S98 G63 (AM-466 (4)): the server's choice in /me, read through the same
// constants as the browser's flag; nothing from the answer is copied.
import { describe, expect, it } from 'vitest';
import * as signupChoice from '@/utils/signupChoice';
import { staffAwareHomePath } from '@/utils/activeOrg';

const me = (choice: unknown, extra: Record<string, unknown> = {}) => ({
  user: { email: 'unit@example.test', has_tier2: false, memberships: [], signup_choice: choice, ...extra },
});

describe('serverChoiceOf', () => {
  it('the three sizes and no size; nested and flat payloads', () => {
    for (const size of ['starter', 'growth', 'pro'] as const) {
      expect(signupChoice.serverChoiceOf(me({ plan: 'bookkeeping', size }))).toEqual({ plan: 'bookkeeping', size });
      expect(signupChoice.serverChoiceOf({ signup_choice: { plan: 'bookkeeping', size } })).toEqual({ plan: 'bookkeeping', size });
    }
    expect(signupChoice.serverChoiceOf(me({ plan: 'bookkeeping', size: null }))).toEqual({ plan: 'bookkeeping', size: null });
  });

  it('anything else is no choice', () => {
    const values: unknown[] = [
      undefined, null, 'bookkeeping', ['bookkeeping'], 1, true, {},
      { plan: 'Bookkeeping', size: 'growth' }, { plan: ['bookkeeping'], size: null },
      { plan: 'bookkeeping' }, { plan: 'bookkeeping', size: 'Growth' }, { plan: 'bookkeeping', size: '' },
      { plan: 'bookkeeping', size: ['growth'] }, { plan: 'bookkeeping', size: 'growth&next=//evil.example' },
    ];
    for (const value of values) expect(signupChoice.serverChoiceOf(me(value))).toBeNull();
    expect(signupChoice.serverChoiceOf(null)).toBeNull();
    expect(signupChoice.serverChoiceOf({ user: { email: 'x@example.test' } })).toBeNull();
  });

  it('the destination is one of the constants, never built from the answer', () => {
    const allowed = new Set([signupChoice.DESTINATION, ...Object.values(signupChoice.DESTINATIONS)]);
    for (const size of ['starter', 'growth', 'pro', null] as const) {
      const target = staffAwareHomePath(me({ plan: 'bookkeeping', size }), '/dashboard');
      expect(allowed.has(target)).toBe(true);
      expect(target).toBe(signupChoice.destinationFor(size));
    }
    expect(staffAwareHomePath(me({ plan: 'bookkeeping', size: 'growth' }, { has_tier2: true }), '/dashboard'))
      .toBe('/accounting/dashboard');
    expect(staffAwareHomePath({ ...me({ plan: 'bookkeeping', size: 'growth' }), is_internal_staff: true }, '/dashboard'))
      .toBe('/internal/queue');
  });
});

describe('withoutServerChoice', () => {
  it('nulls the key and keeps every other key, both shapes', () => {
    const nested = { user: { email: 'a@example.test', has_tier2: false, signup_choice: { plan: 'bookkeeping', size: 'pro' } }, is_internal_staff: false };
    expect(signupChoice.withoutServerChoice(nested)).toEqual({
      user: { email: 'a@example.test', has_tier2: false, signup_choice: null }, is_internal_staff: false,
    });
    expect(nested.user.signup_choice).toEqual({ plan: 'bookkeeping', size: 'pro' }); // not mutated
    expect(signupChoice.withoutServerChoice({ email: 'b@example.test', signup_choice: {} })).toEqual({
      email: 'b@example.test', signup_choice: null,
    });
    expect(signupChoice.withoutServerChoice(null)).toBeNull();
  });
});

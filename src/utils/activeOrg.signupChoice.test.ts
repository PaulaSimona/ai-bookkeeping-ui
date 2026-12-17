// S98 G46 (trace option (a); AM-263; U3): staffAwareHomePath sends a user
// WITHOUT Bookkeeping Service access whose own e-mail has a fresh sign-up flag
// to the constant '/accounting/subscription'. Everyone else: exactly today's
// answer. authedHomePath is not changed. DENY first. Invented fixtures only.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authedHomePath, staffAwareHomePath } from './activeOrg';
import * as signupChoice from './signupChoice';

const NOW = Date.UTC(2027, 0, 15, 12, 0, 0);
const DAY = 24 * 60 * 60 * 1000;
const PLANS = '/accounting/subscription';
const FALLBACKS = ['/dashboard', '/documents'] as const;

type Who = 'staff' | 'entitled owner' | 'entitled accountant' | 'no access';

const payloadOf = (who: Who, email = 'person@example.test') => {
  const role = who === 'entitled accountant' ? 'accountant' : 'owner';
  return {
    user: {
      email,
      first_name: 'Test',
      has_tier2: who === 'entitled owner' || who === 'entitled accountant',
      memberships: [{ org_id: 'org-1', org_name: 'Business 1', role }],
    },
    is_internal_staff: who === 'staff',
  };
};

// Today's answer at e2ec047 (activeOrg.ts:96-119), per user and fallback.
const todayOf = (who: Who, fallback: string): string =>
  ({
    staff: '/internal/queue',
    'entitled owner': '/accounting/dashboard',
    'entitled accountant': '/accountant/ledger',
    'no access': fallback,
  })[who];

const WHO: Who[] = ['staff', 'entitled owner', 'entitled accountant', 'no access'];
const MATRIX = WHO.flatMap((who) => FALLBACKS.map((fb) => [who, fb] as const));

const ALLOWED = ['/internal/queue', '/accountant/ledger', '/accounting/dashboard', PLANS];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('DENY 1: no open redirect', () => {
  it.each([
    ['https://evil.example'],
    ['//evil.example'],
    ['/internal/queue'],
    ['javascript:alert(1)'],
    ['x'.repeat(10_000)],
  ])('storage holding %j: only an allowed answer, never the stored value', (raw) => {
    localStorage.setItem(signupChoice.keyFor('person@example.test'), raw);
    for (const [who, fb] of MATRIX) {
      const answer = staffAwareHomePath(payloadOf(who), fb);
      expect([...ALLOWED, fb]).toContain(answer);
      expect(answer).toBe(todayOf(who, fb)); // not a time: not fresh
    }
  });

  it.each([
    ['//evil.example'],
    ['/settings'],
    ['bookkeeping&next=https://evil.example'],
  ])('the URL\'s plan %j with a fresh flag: only the constant or today\'s answer', (plan) => {
    window.history.replaceState(null, '', `/login?plan=${encodeURIComponent(plan)}&next=${encodeURIComponent('https://evil.example')}`);
    signupChoice.store('person@example.test', NOW);
    for (const [who, fb] of MATRIX) {
      const answer = staffAwareHomePath(payloadOf(who), fb);
      expect([...ALLOWED, fb]).toContain(answer);
      expect(answer).toBe(who === 'no access' ? PLANS : todayOf(who, fb));
    }
  });
});

describe('DENY 2: without a flag, exactly today\'s answer', () => {
  it.each(MATRIX)('%s, fallback %s', (who, fb) => {
    expect(staffAwareHomePath(payloadOf(who), fb)).toBe(todayOf(who, fb));
  });

  it('a flat /me payload without a flag: today\'s answer', () => {
    expect(staffAwareHomePath({ email: 'person@example.test', has_tier2: false }, '/dashboard')).toBe('/dashboard');
  });

  it('no payload: the fallback', () => {
    expect(staffAwareHomePath(null, '/documents')).toBe('/documents');
  });
});

describe('DENY 5–6: staff, an entitled owner and an entitled accountant ignore their own fresh flag', () => {
  it.each(MATRIX.filter(([who]) => who !== 'no access'))('%s, fallback %s: unchanged', (who, fb) => {
    signupChoice.store('person@example.test', NOW);
    expect(staffAwareHomePath(payloadOf(who), fb)).toBe(todayOf(who, fb));
  });

  it('staff WITHOUT Bookkeeping Service access and a fresh flag: still the queue', () => {
    signupChoice.store('person@example.test', NOW);
    const staffNoAccess = { ...payloadOf('staff'), user: { ...payloadOf('staff').user, has_tier2: false } };
    expect(staffAwareHomePath(staffNoAccess, '/dashboard')).toBe('/internal/queue');
  });
});

describe('DENY 7: another account\'s flag is ignored', () => {
  it.each(FALLBACKS)('flag for a@…, signed in as b@… (fallback %s): today\'s landing', (fb) => {
    signupChoice.store('a@example.test', NOW);
    expect(staffAwareHomePath(payloadOf('no access', 'b@example.test'), fb)).toBe(fb);
  });
});

describe('DENY 9: too old, in the future, not a number', () => {
  it.each([
    ['30 days + 1 ms old', String(NOW - 30 * DAY - 1)],
    ['1 ms in the future', String(NOW + 1)],
    ['not a number', 'soon'],
  ])('%s: today\'s landing', (_l, raw) => {
    localStorage.setItem(signupChoice.keyFor('person@example.test'), raw);
    expect(staffAwareHomePath(payloadOf('no access'), '/dashboard')).toBe('/dashboard');
  });
});

describe('DENY 10: storage that throws', () => {
  it('on read: no error, today\'s landing', () => {
    signupChoice.store('person@example.test', NOW);
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage denied');
    });
    expect(() => staffAwareHomePath(payloadOf('no access'), '/dashboard')).not.toThrow();
    expect(staffAwareHomePath(payloadOf('no access'), '/dashboard')).toBe('/dashboard');
  });
});

describe('authedHomePath is not changed (the staff console\'s guards and back link)', () => {
  it.each(MATRIX.filter(([who]) => who !== 'staff'))('%s, fallback %s, with a fresh flag: today\'s answer', (who, fb) => {
    signupChoice.store('person@example.test', NOW);
    expect(authedHomePath(payloadOf(who), fb)).toBe(todayOf(who, fb));
  });
});

describe('12: the positive path', () => {
  it.each(FALLBACKS)('no access + a fresh flag for the own e-mail (fallback %s) → the plans page', (fb) => {
    signupChoice.store('person@example.test', NOW);
    expect(staffAwareHomePath(payloadOf('no access'), fb)).toBe(PLANS);
  });

  it('the e-mail in /me in another case still matches', () => {
    signupChoice.store('person@example.test', NOW);
    expect(staffAwareHomePath(payloadOf('no access', 'Person@Example.test'), '/dashboard')).toBe(PLANS);
  });

  it('the flat /me shape with a fresh flag → the plans page', () => {
    signupChoice.store('person@example.test', NOW);
    expect(staffAwareHomePath({ email: 'person@example.test', has_tier2: false }, '/dashboard')).toBe(PLANS);
  });

  it('a flag exactly 30 days old still counts', () => {
    signupChoice.store('person@example.test', NOW - 30 * DAY);
    expect(staffAwareHomePath(payloadOf('no access'), '/dashboard')).toBe(PLANS);
  });
});

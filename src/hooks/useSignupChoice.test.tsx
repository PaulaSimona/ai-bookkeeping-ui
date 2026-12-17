// S98 G46 (trace option (a); AM-263; U2): the two ends of the sign-up flag.
// (i) /register stores the flag only after a successful registration, only
// for the exact marker. (ii) the plans page removes the signed-in user's own
// flag. DENY first. Invented fixtures only.
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeStore } from '@/store/store';
import { setUser } from '@/store/features/authSlice';
import * as signupChoice from '@/utils/signupChoice';
import { useClearSignupChoice, useSignupChoiceOnRegister } from './useSignupChoice';

const EMAIL = 'new.owner@example.test';

const routerAt = (path: string) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>;
  };

const onRegister = (path: string, succeeded: boolean, email: string) =>
  renderHook(({ s, e }) => useSignupChoiceOnRegister(s, e), {
    wrapper: routerAt(path),
    initialProps: { s: succeeded, e: email },
  });

const flagKeys = () =>
  Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '')
    .filter((k) => k.startsWith('t2.signupChoice.'))
    .sort();

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('(i) /register — DENY: nothing stored without a completed sign-up', () => {
  it('opened with the marker and left: nothing stored', () => {
    const { result, unmount } = onRegister('/register?plan=bookkeeping', false, '');
    expect(result.current).toBe(true);
    unmount();
    expect(flagKeys()).toEqual([]);
  });

  it('a failed registration (no success, no e-mail): nothing stored', () => {
    const { rerender } = onRegister('/register?plan=bookkeeping', false, '');
    rerender({ s: false, e: '' });
    expect(flagKeys()).toEqual([]);
  });

  it('no marker + a successful registration: nothing stored', () => {
    const { result } = onRegister('/register', true, EMAIL);
    expect(result.current).toBe(false);
    expect(flagKeys()).toEqual([]);
  });

  it.each([
    ['receipts', '/register?plan=receipts'],
    ['empty', '/register?plan='],
    ['BOOKKEEPING', '/register?plan=BOOKKEEPING'],
    ['bookkeeping2', '/register?plan=bookkeeping2'],
    ['//evil.example', `/register?plan=${encodeURIComponent('//evil.example')}`],
    ['/settings', `/register?plan=${encodeURIComponent('/settings')}`],
    ['bookkeeping&next=…', `/register?plan=${encodeURIComponent('bookkeeping&next=https://evil.example')}`],
    ['another parameter only', '/register?product=bookkeeping'],
  ])('plan %s + success: nothing stored, not marked', (_l, path) => {
    const { result } = onRegister(path, true, EMAIL);
    expect(result.current).toBe(false);
    expect(flagKeys()).toEqual([]);
  });

  it('an e-mail but no success: nothing stored', () => {
    onRegister('/register?plan=bookkeeping', false, EMAIL);
    expect(flagKeys()).toEqual([]);
  });

  it('success with no e-mail: nothing stored', () => {
    onRegister('/register?plan=bookkeeping', true, '');
    expect(flagKeys()).toEqual([]);
  });

  it('storage that throws on write: no error, no flag', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage denied');
    });
    expect(() => onRegister('/register?plan=bookkeeping', true, EMAIL)).not.toThrow();
    vi.restoreAllMocks();
    expect(flagKeys()).toEqual([]);
  });
});

describe('(i) /register — the positive path', () => {
  it('the marker, then success: the flag for the server\'s lower-cased e-mail, a time in ms', () => {
    const before = Date.now();
    const { result, rerender } = onRegister('/register?plan=bookkeeping', false, '');
    expect(flagKeys()).toEqual([]);
    rerender({ s: true, e: 'New.Owner@Example.TEST' });
    expect(result.current).toBe(true);
    expect(flagKeys()).toEqual(['t2.signupChoice.new.owner@example.test']);
    const stored = Number(localStorage.getItem('t2.signupChoice.new.owner@example.test'));
    expect(stored).toBeGreaterThanOrEqual(before);
    expect(stored).toBeLessThanOrEqual(Date.now());
    expect(signupChoice.readFresh(EMAIL, Date.now())).toBe(true);
  });

  it('the marker beside other parameters still counts', () => {
    onRegister('/register?utm_source=ad&plan=bookkeeping', true, EMAIL);
    expect(flagKeys()).toEqual(['t2.signupChoice.new.owner@example.test']);
  });
});

describe('(ii) the plans page removes the signed-in user\'s own flag', () => {
  const withUser = (email: string | null) => {
    const store = makeStore();
    if (email) store.dispatch(setUser({ user: { email, has_tier2: false, memberships: [] } }));
    return function Wrapper({ children }: { children: ReactNode }) {
      return <Provider store={store}>{children}</Provider>;
    };
  };

  it('own flag gone; another account\'s flag kept', () => {
    signupChoice.store('owner@example.test', Date.now());
    signupChoice.store('someone.else@example.test', Date.now());
    renderHook(() => useClearSignupChoice(), { wrapper: withUser('Owner@Example.test') });
    expect(flagKeys()).toEqual(['t2.signupChoice.someone.else@example.test']);
  });

  it('signed out: nothing removed', () => {
    signupChoice.store('owner@example.test', Date.now());
    renderHook(() => useClearSignupChoice(), { wrapper: withUser(null) });
    expect(flagKeys()).toEqual(['t2.signupChoice.owner@example.test']);
  });

  it('storage that throws on remove: no error', () => {
    signupChoice.store('owner@example.test', Date.now());
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('storage denied');
    });
    expect(() => renderHook(() => useClearSignupChoice(), { wrapper: withUser('owner@example.test') })).not.toThrow();
  });
});

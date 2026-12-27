// S98 G61c (AM-483, Tier 1 exception): main.tsx gives Sentry our two functions
// and nothing else of its options moves.
import { afterAll, describe, expect, it, vi } from 'vitest';
import { privateBreadcrumb, privateEvent } from '@/utils/sentryPrivacy';

// Our own address and environment, set before main.tsx is imported, so the
// checks below compare literal values (CI sets no VITE_* variable; R-2).
const DSN = vi.hoisted(() => {
  const dsn = 'https://g61ckey@example.invalid/1';
  vi.stubEnv('VITE_SENTRY_DSN', dsn);
  vi.stubEnv('VITE_ENVIRONMENT', 'g61c-test');
  return dsn;
});
const init = vi.hoisted(() => vi.fn());
vi.mock('@sentry/react', () => ({ init }));
vi.mock('react-dom/client', () => ({ default: { createRoot: () => ({ render: () => undefined }), hydrateRoot: () => undefined } }));
vi.mock('@/App', () => ({ default: () => null }));

describe('main.tsx: the Sentry options', () => {
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it('passes privateBreadcrumb and privateEvent; dsn, environment, sampling and enabled are as before', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    await import('./main');
    expect(init).toHaveBeenCalledTimes(1);
    const options = init.mock.calls[0][0];
    expect(Object.keys(options).sort()).toEqual(['beforeBreadcrumb', 'beforeSend', 'dsn', 'enabled', 'environment', 'tracesSampleRate']);
    expect(options.beforeBreadcrumb).toBe(privateBreadcrumb);
    expect(options.beforeSend).toBe(privateEvent);
    expect(options.tracesSampleRate).toBe(0.1);
    expect(DSN).toBe('https://g61ckey@example.invalid/1');
    expect(options.dsn).toBe('https://g61ckey@example.invalid/1');
    expect(options.environment).toBe('g61c-test');
    expect(options.enabled).toBe(true);
  });
});

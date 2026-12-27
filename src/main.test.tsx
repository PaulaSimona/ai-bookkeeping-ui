// S98 G61c (AM-483, Tier 1 exception): main.tsx gives Sentry our two functions
// and nothing else of its options moves.
import { describe, expect, it, vi } from 'vitest';
import { privateBreadcrumb, privateEvent } from '@/utils/sentryPrivacy';

const init = vi.hoisted(() => vi.fn());
vi.mock('@sentry/react', () => ({ init }));
vi.mock('react-dom/client', () => ({ default: { createRoot: () => ({ render: () => undefined }), hydrateRoot: () => undefined } }));
vi.mock('@/App', () => ({ default: () => null }));

describe('main.tsx: the Sentry options', () => {
  it('passes privateBreadcrumb and privateEvent; dsn, environment, sampling and enabled are as before', async () => {
    document.body.innerHTML = '<div id="root"></div>';
    await import('./main');
    expect(init).toHaveBeenCalledTimes(1);
    const options = init.mock.calls[0][0];
    expect(Object.keys(options).sort()).toEqual(['beforeBreadcrumb', 'beforeSend', 'dsn', 'enabled', 'environment', 'tracesSampleRate']);
    expect(options.beforeBreadcrumb).toBe(privateBreadcrumb);
    expect(options.beforeSend).toBe(privateEvent);
    expect(options.tracesSampleRate).toBe(0.1);
    expect(options.dsn).toBe(import.meta.env.VITE_SENTRY_DSN || '');
    expect(options.environment).toBe(import.meta.env.VITE_ENVIRONMENT || 'development');
    expect(options.enabled).toBe(!!import.meta.env.VITE_SENTRY_DSN);
  });
});

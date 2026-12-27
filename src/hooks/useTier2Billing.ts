// Bookkeeping Service billing actions (S45 §21 Chain C). Thin wrappers over the
// two owner-gated backend endpoints shipped in Chain B. The wrapped api client
// RESOLVES non-401 errors (utils/api.tsx returns error.response), so every call
// status-checks the resolved response — null-check cancel, then branch on status.
// No retries. Distinct outcomes are surfaced to the caller for the page's UX.
//
// S98 G15 B6b: a checkout 409 is no longer one outcome — it carries the
// server's code (subscription_paused / _unpaid / _incomplete /
// account_deletion_pending; none for a live row), and the page re-reads the
// status (trace 3.2). A 403's body is {detail} (an accountant): it is read.
// openPortal writes a sessionStorage marker before leaving, so the plans page
// can re-read a bounded number of times on the return (trace 7.3).
import { useCallback } from 'react';
import api from '@/utils/api';
import type { SubscriptionStatus } from '@/hooks/useSubscriptionStatus';

export type CheckoutOutcome =
  | { kind: 'redirect' } // window.location assigned — page is navigating away
  | { kind: 'refused'; code: string | null } // 409 — the business may not start a checkout
  | { kind: 'not_configured' } // 503 — no price IDs configured server-side
  | { kind: 'error'; message: string }
  | { kind: 'left' }; // S98 G65 F-1: the page that started it was left (or now shows another business or account): no redirect

export type PortalOutcome =
  | { kind: 'redirect' }
  | { kind: 'never_subscribed' } // 400 — no subscription to manage
  | { kind: 'error'; message: string };

// The server's sentence: {error} for most refusals, {detail} for a 403.
const serverSentence = (data: unknown): string | null => {
  const d = data as { error?: unknown; detail?: unknown } | null | undefined;
  if (typeof d?.error === 'string' && d.error !== '') return d.error;
  if (typeof d?.detail === 'string' && d.detail !== '') return d.detail;
  return null;
};

// ── The portal-return marker (trace 7.3) ─────────────────────────────────────
export const PORTAL_MARKER_KEY = 'g15_portal_return';
// A marker older than this is ignored (and still removed).
export const PORTAL_MARKER_MAX_AGE_MS = 30 * 60 * 1000;

export interface PortalMarker {
  at: number;
  status: string;
  plan: string | null;
  cancel_at_period_end: boolean;
}

const writePortalMarker = (last: SubscriptionStatus | null | undefined) => {
  if (!last) return;
  try {
    const marker: PortalMarker = {
      at: Date.now(),
      status: last.status,
      plan: last.plan,
      cancel_at_period_end: last.cancel_at_period_end,
    };
    sessionStorage.setItem(PORTAL_MARKER_KEY, JSON.stringify(marker));
  } catch {
    // No storage: the return simply reads once, as any page load does.
  }
};

// Reads and REMOVES the marker (removed first, whatever it holds, so nothing
// can loop). Returns it only when it is well-formed and young enough.
export const takePortalMarker = (): PortalMarker | null => {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(PORTAL_MARKER_KEY);
    sessionStorage.removeItem(PORTAL_MARKER_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const m = JSON.parse(raw) as Partial<PortalMarker>;
    if (typeof m?.at !== 'number' || typeof m.status !== 'string') return null;
    const age = Date.now() - m.at;
    if (age < 0 || age > PORTAL_MARKER_MAX_AGE_MS) return null;
    return {
      at: m.at,
      status: m.status,
      plan: typeof m.plan === 'string' ? m.plan : null,
      cancel_at_period_end: m.cancel_at_period_end === true,
    };
  } catch {
    return null;
  }
};

// True when the answer differs from what was read before leaving.
export const differsFromMarker = (s: SubscriptionStatus, m: PortalMarker): boolean =>
  s.status !== m.status || s.plan !== m.plan || s.cancel_at_period_end !== m.cancel_at_period_end;

export function useTier2Billing() {
  // S98 G65 F-1 (AM-490 D1): `stillHere`, when given, is asked just before the
  // browser is sent to Stripe; false means the person left the page, signed
  // out or switched the business while the start was out: nobody is taken to
  // Stripe then.
  const createCheckout = useCallback(async (priceId: string, stillHere?: () => boolean): Promise<CheckoutOutcome> => {
    const res = await api.post('/api/accounting/stripe/create-checkout-session/', { price_id: priceId });
    if (res == null) return { kind: 'error', message: 'Request was cancelled — please try again.' };
    if (res.status === 200 && res.data?.url) {
      if (stillHere && !stillHere()) return { kind: 'left' };
      window.location.href = res.data.url;
      return { kind: 'redirect' };
    }
    if (res.status === 409) {
      const code = res.data?.code;
      return { kind: 'refused', code: typeof code === 'string' && code !== '' ? code : null };
    }
    if (res.status === 503) return { kind: 'not_configured' };
    return { kind: 'error', message: serverSentence(res.data) ?? 'Could not start checkout. Please try again.' };
  }, []);

  // `last` is the status answer the page holds; it is written to the marker
  // just before the browser leaves for the portal.
  const openPortal = useCallback(async (last?: SubscriptionStatus | null): Promise<PortalOutcome> => {
    const res = await api.post('/api/accounting/stripe/create-portal-session/');
    if (res == null) return { kind: 'error', message: 'Request was cancelled — please try again.' };
    if (res.status === 200 && res.data?.url) {
      writePortalMarker(last);
      window.location.href = res.data.url;
      return { kind: 'redirect' };
    }
    if (res.status === 400) return { kind: 'never_subscribed' };
    return { kind: 'error', message: serverSentence(res.data) ?? 'Could not open the billing portal. Please try again.' };
  }, []);

  return { createCheckout, openPortal };
}

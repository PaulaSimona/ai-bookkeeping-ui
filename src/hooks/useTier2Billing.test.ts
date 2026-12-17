// useTier2Billing (S98 G15 B6b, trace 3.2, 7.3): a checkout 409 carries the
// server's code; a 403's {detail} is read; the portal marker is written only
// when the browser leaves for the portal, and taken (removed) first.
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import api from '@/utils/api';
import { parseSubscriptionStatus } from '@/hooks/useSubscriptionStatus';
import { ok, STATE } from '@/test/subscriptionFixtures';
import {
  PORTAL_MARKER_KEY,
  takePortalMarker,
  useTier2Billing,
} from './useTier2Billing';

vi.mock('@/utils/api', () => ({ default: { get: vi.fn(), post: vi.fn() } }));

const post = api.post as unknown as Mock;
const billing = () => renderHook(() => useTier2Billing()).result.current;

beforeEach(() => {
  post.mockReset();
  sessionStorage.clear();
});

describe('createCheckout', () => {
  it.each([
    ['subscription_paused'],
    ['subscription_unpaid'],
    ['subscription_incomplete'],
    ['account_deletion_pending'],
  ])('409 %s → refused with that code', async (code) => {
    post.mockResolvedValue({ status: 409, data: { error: 'x', code } });
    expect(await billing().createCheckout('price_x')).toEqual({ kind: 'refused', code });
  });

  it('409 without a code (a live row) → refused, code null', async () => {
    post.mockResolvedValue({ status: 409, data: { error: 'Organization already has an active subscription.' } });
    expect(await billing().createCheckout('price_x')).toEqual({ kind: 'refused', code: null });
  });

  it('403 → the server\'s detail', async () => {
    post.mockResolvedValue({ status: 403, data: { detail: 'Only the organization owner can manage billing.' } });
    expect(await billing().createCheckout('price_x')).toEqual({
      kind: 'error',
      message: 'Only the organization owner can manage billing.',
    });
  });
});

describe('openPortal', () => {
  it('403 → the server\'s detail', async () => {
    post.mockResolvedValue({ status: 403, data: { detail: 'Only the organization owner can manage billing.' } });
    expect(await billing().openPortal()).toEqual({
      kind: 'error',
      message: 'Only the organization owner can manage billing.',
    });
  });

  it('409 during a deletion → the server\'s sentence', async () => {
    post.mockResolvedValue({ status: 409, data: { error: 'Cancel the account deletion first.', code: 'account_deletion_pending' } });
    expect(await billing().openPortal()).toEqual({ kind: 'error', message: 'Cancel the account deletion first.' });
  });

  it('a refusal writes no marker', async () => {
    post.mockResolvedValue({ status: 500, data: {} });
    await billing().openPortal(parseSubscriptionStatus(STATE.paused));
    expect(sessionStorage.getItem(PORTAL_MARKER_KEY)).toBeNull();
  });

  it('leaving for the portal writes the marker first', async () => {
    post.mockResolvedValue(ok({ url: `${window.location.origin}/#portal` }));
    expect(await billing().openPortal(parseSubscriptionStatus(STATE.paused))).toEqual({ kind: 'redirect' });
    expect(JSON.parse(sessionStorage.getItem(PORTAL_MARKER_KEY) as string)).toEqual({
      at: expect.any(Number),
      status: 'paused',
      plan: null,
      cancel_at_period_end: false,
    });
  });
});

describe('takePortalMarker', () => {
  it('returns a young marker and removes it', () => {
    sessionStorage.setItem(PORTAL_MARKER_KEY, JSON.stringify({ at: Date.now(), status: 'active', plan: 'pro', cancel_at_period_end: true }));
    expect(takePortalMarker()).toMatchObject({ status: 'active', plan: 'pro', cancel_at_period_end: true });
    expect(sessionStorage.getItem(PORTAL_MARKER_KEY)).toBeNull();
    expect(takePortalMarker()).toBeNull();
  });
  it.each([
    ['not JSON', '{'],
    ['no time', JSON.stringify({ status: 'paused' })],
    ['too old', JSON.stringify({ at: Date.now() - 31 * 60 * 1000, status: 'paused' })],
    ['from the future', JSON.stringify({ at: Date.now() + 60_000, status: 'paused' })],
  ])('%s: ignored, and still removed', (_l, raw) => {
    sessionStorage.setItem(PORTAL_MARKER_KEY, raw);
    expect(takePortalMarker()).toBeNull();
    expect(sessionStorage.getItem(PORTAL_MARKER_KEY)).toBeNull();
  });
});

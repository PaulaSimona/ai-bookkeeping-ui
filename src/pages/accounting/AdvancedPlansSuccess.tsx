// Bookkeeping Service checkout success page (S45 §21 Chain C, route
// /accounting/subscription/success). Ratified flow (a) with O-S45-1(c) bounds:
// a self-contained poll of GET /api/user/me waiting for has_tier2 to flip true
// after the Stripe webhook grants entitlement, then route into onboarding.
//
// The poll is deliberately NOT the getUser callback (that self-limits to 3
// retries). Interval 2s, max 30 attempts (60s), cleared on unmount. On the flip
// it dispatches the same setUser update the app uses (merged over the current
// user so staff/other flags are preserved), then navigates to /onboarding.
//
// S98 G15 B6b (trace 8.3; texts W34, W35): while it waits the page says W34
// (no "Payment received.": a trial pays nothing). At the timeout it reads the
// subscription status: incomplete (the first payment failed) → W35 and "Go to
// plans"; any other answer, or none → today's timeout words.
//
// S98 G48 (AM-293 (2)): on mount the query string (Stripe's session_id) is
// dropped from the address bar; nothing reads it. When the poll sees the flip,
// the Google Ads tag is loaded and the "trial started" conversion is sent once
// per business in this browser, then /onboarding as before. The timeout and
// payment-failed paths send nothing.
//
// S98 G48-FU (G48 review F-1, AM-302): the flip is has_tier2 turning true,
// which a returning business's paid re-subscription also causes (the same
// success_url). So at the flip the page goes to /onboarding at once, without
// waiting, and a fresh subscription read decides: the tag and the conversion
// only when it answers 'trialing'. Any other status, an unknown answer, an
// error or no answer sends nothing. The send sets no React state, so it is
// safe after this page has unmounted.
import { type FC, useCallback, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { type RootState } from '@/store/store';
import { setUser } from '@/store/features/authSlice';
import { hasTier2Of, membershipsOf, pickActiveOrgId, userKeyOf } from '@/utils/activeOrg';
import { ensureAdsTag, reportTrialStarted } from '@/utils/adsTag';
import api from '@/utils/api';
import { SUB_TEXT, useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';

const INTERVAL_MS = 2000;
const MAX_ATTEMPTS = 30;
// The timeout's status read gets at most this long (AM-266 (7)); then today's
// timeout words and buttons.
export const TIMEOUT_READ_MS = 10_000;

// S98 G48: the conversion's local once-only key: the /me answer's active
// business, else the user's id. It stays in this browser; it is never sent.
const trialKeyOf = (me: any): string =>
  String(pickActiveOrgId(membershipsOf(me), userKeyOf(me)) ?? me?.user?.id ?? me?.id ?? 'this-browser');

export const AdvancedPlansSuccess: FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const current = useSelector((s: RootState) => s.auth.user);

  // Keep the latest store user available inside the interval closure without
  // re-arming the interval on every render.
  const currentRef = useRef(current);
  currentRef.current = current;

  const [phase, setPhase] = useState<'polling' | 'timeout' | 'payment_failed'>('polling');
  const { refetch } = useSubscriptionStatus();
  const refetchRef = useRef(refetch);
  refetchRef.current = refetch;
  const attempts = useRef(0);
  const finished = useRef(false);
  const trialKey = useRef('this-browser');

  // S98 G48: the Stripe session_id is never kept in the address bar.
  useEffect(() => {
    if (location.search) navigate(location.pathname, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- on mount only
  }, []);

  // One /me check. Returns true (and applies the entitlement flip to the store)
  // when has_tier2 is now true.
  const checkOnce = useCallback(async (): Promise<boolean> => {
    const res = await api.get('/api/user/me');
    if (res == null || res.status !== 200) return false;
    const me = res.data;
    if (hasTier2Of(me)) {
      const prev = currentRef.current ?? {};
      const merged = {
        ...prev,
        ...me,
        user: { ...(prev.user ?? {}), ...(me.user ?? {}) },
      };
      dispatch(setUser(merged));
      trialKey.current = trialKeyOf(me);
      return true;
    }
    return false;
  }, [dispatch]);

  useEffect(() => {
    let cancelled = false;
    let raceTimer: ReturnType<typeof setTimeout> | undefined;
    const id = setInterval(async () => {
      if (finished.current) return;
      attempts.current += 1;
      const ok = await checkOnce();
      if (ok) {
        finished.current = true;
        clearInterval(id);
        const key = trialKey.current;
        void refetchRef
          .current()
          .then((answer) => {
            if (answer?.status !== 'trialing') return;
            ensureAdsTag();
            reportTrialStarted(key);
          })
          .catch(() => undefined);
        navigate('/onboarding');
        return;
      }
      if (attempts.current >= MAX_ATTEMPTS) {
        finished.current = true;
        clearInterval(id);
        // Read the status at the timeout: only a ready "incomplete" changes
        // the words. A read that hangs is given up after TIMEOUT_READ_MS.
        const answer = await Promise.race([
          refetchRef.current(),
          new Promise<null>((resolve) => {
            raceTimer = setTimeout(() => resolve(null), TIMEOUT_READ_MS);
          }),
        ]);
        clearTimeout(raceTimer);
        if (cancelled) return;
        setPhase(answer?.status === 'incomplete' ? 'payment_failed' : 'timeout');
      }
    }, INTERVAL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
      clearTimeout(raceTimer);
    };
  }, [checkOnce, navigate]);

  const handleCheckAgain = async () => {
    const ok = await checkOnce();
    if (ok) navigate('/onboarding');
  };

  return (
    // S98 G61b (R-5): min-h-full, not min-h-screen: the page fills <main>, which
    // under 768 px is the screen less the menu bar (no 56 px of empty scroll).
    <div className="min-h-full bg-gray-50 text-gray-900">
      <div className="mx-auto max-w-2xl px-6 py-8">
        {phase === 'polling' ? (
          <>
            <div className="mb-8">
              <h1 className="text-2xl font-bold text-gray-900">Activating your subscription…</h1>
              <p className="mt-1 text-sm text-gray-500">{SUB_TEXT.w34}</p>
            </div>
            {/* Loading skeleton (TaxProfile precedent) */}
            <div className="space-y-5 rounded-2xl border border-gray-100 bg-white p-6 shadow-sm">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="space-y-2">
                  <div className="h-3 w-28 animate-pulse rounded bg-gray-100" />
                  <div className="h-10 w-full animate-pulse rounded bg-gray-100" />
                </div>
              ))}
            </div>
          </>
        ) : phase === 'payment_failed' ? (
          <>
            <div className="mb-6">
              <p className="text-sm text-gray-700">{SUB_TEXT.w35}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/accounting/subscription')}
              className="inline-flex h-11 items-center justify-center rounded-lg bg-[var(--color-primary)] px-5 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-primary-hover)]"
            >
              {SUB_TEXT.goToPlans}
            </button>
          </>
        ) : (
          <>
            <div className="mb-6">
              <h1 className="text-2xl font-bold text-gray-900">Your subscription is being activated</h1>
              <p className="mt-1 text-sm text-gray-500">
                This can take a moment. You can check again, or come back shortly — your access will be
                ready soon.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleCheckAgain}
                className="inline-flex h-11 items-center justify-center rounded-lg bg-[var(--color-primary)] px-5 text-sm font-semibold text-white transition-colors hover:bg-[var(--color-primary-hover)]"
              >
                Check again
              </button>
              <button
                type="button"
                onClick={() => navigate('/accounting/subscription')}
                className="inline-flex h-11 items-center justify-center rounded-lg border border-gray-300 bg-white px-5 text-sm font-semibold text-gray-900 transition-colors hover:bg-gray-50"
              >
                Back to plans
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

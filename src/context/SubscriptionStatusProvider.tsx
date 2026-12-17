// SubscriptionStatusProvider (S98 G15 B6b, trace 5.2) — the active business's
// Bookkeeping Service status for the banner, the plans page, the upload zone
// and the success page (read through hooks/useSubscriptionStatus).
//
// The ProjectSettingsProvider pattern, with one difference: it reads ONLY
// when a component asks, so a Receipt Automation user who never opens one of
// those screens makes no request. One read per page load and per business;
// read again when the active business changes and on refetch(). The answer is
// held with the user AND the business it was read for, so one business's
// answer is never shown as another's, nor one user's to the next user who
// signs in in the same tab (AM-266 (6)); it is dropped on sign-out. The
// X-Org-Id header is attached by the api interceptor.
//
// refetch() is called by the readers: after a checkout 409, after an upload's
// 400 not_enough_documents or an extract 403, on the portal return. The
// provider itself reads again once when a trial's end has passed on the
// browser's clock.
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FC,
  type ReactNode,
} from 'react';
import { useSelector } from 'react-redux';
import { type RootState } from '@/store/store';
import { useOrgContext } from '@/context/OrgContext';
import { userKeyOf } from '@/utils/activeOrg';
import api from '@/utils/api';
import {
  parseSubscriptionStatus,
  SUBSCRIPTION_STATUS_URL,
  SubscriptionStatusContext,
  type RefetchOptions,
  type SubscriptionStatus,
  type SubscriptionStatusValue,
} from '@/hooks/useSubscriptionStatus';

// What was read, and for which business.
interface Held {
  key: string;
  data: SubscriptionStatus | null;
}

// setTimeout's largest delay; a later trial end is not waited for.
const MAX_TIMER_MS = 2_147_483_647;

export const SubscriptionStatusProvider: FC<{ children: ReactNode }> = ({ children }) => {
  const { user, inProgress } = useSelector((s: RootState) => s.auth);
  const { activeOrgId } = useOrgContext();

  // Who reads, for which business: the signed-in user and the active
  // business (the server resolves the caller's own membership when there is
  // none). Null while signed out.
  const userId = user?.user?.id ?? user?.id ?? '';
  const baseKey = user ? `user:${userKeyOf(user) ?? ''}#${userId}|org:${activeOrgId ?? ''}` : null;
  const keyRef = useRef(baseKey);
  keyRef.current = baseKey;

  const [asked, setAsked] = useState(false);
  const ask = useCallback(() => setAsked(true), []);

  const [held, setHeld] = useState<Held | null>(null);
  // Signed out: nothing is kept for the next user.
  useEffect(() => {
    if (!user) setHeld(null);
  }, [user]);
  const seq = useRef(0);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const read = useCallback(
    async (key: string, keepOnFailure = false): Promise<SubscriptionStatus | null> => {
      const mine = ++seq.current;
      let data: SubscriptionStatus | null = null;
      try {
        // The interceptor RESOLVES non-401 errors and resolves a cancelled
        // request to null: only a 200 with a known status is an answer.
        const res = await api.get(SUBSCRIPTION_STATUS_URL);
        data = res?.status === 200 ? parseSubscriptionStatus(res.data) : null;
      } catch {
        data = null;
      }
      if (!mounted.current) return null;
      // The business changed while this read was out: its answer is not
      // this business's.
      if (key !== keyRef.current) return null;
      if (mine === seq.current && !(keepOnFailure && data === null)) {
        setHeld({ key, data });
      }
      return data;
    },
    [],
  );

  useEffect(() => {
    if (!asked || !baseKey) return;
    void read(baseKey);
  }, [asked, baseKey, read]);

  const refetch = useCallback(
    (options?: RefetchOptions): Promise<SubscriptionStatus | null> => {
      const key = keyRef.current;
      if (!key) return Promise.resolve(null);
      return read(key, options?.keepOnFailure === true);
    },
    [read],
  );

  // Derived while rendering: what is held counts only for the business it
  // was read for.
  const current = baseKey && held?.key === baseKey ? held : null;

  // Once per business and trial end: read again when the trial's end has
  // passed on the browser's clock.
  const trialEndsAt =
    current?.data?.status === 'trialing' ? current.data.trial?.ends_at ?? null : null;
  const trialDone = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!current || !trialEndsAt) return;
    const end = new Date(trialEndsAt).getTime();
    if (Number.isNaN(end)) return;
    const once = `${current.key}|${trialEndsAt}`;
    if (trialDone.current.has(once)) return;
    const fire = () => {
      trialDone.current.add(once);
      void refetch();
    };
    const wait = end - Date.now();
    if (wait <= 0) {
      fire();
      return;
    }
    if (wait > MAX_TIMER_MS) return;
    const timer = setTimeout(fire, wait);
    return () => clearTimeout(timer);
  }, [current, trialEndsAt, refetch]);

  const value = useMemo<SubscriptionStatusValue>(() => {
    let phase: SubscriptionStatusValue['phase'];
    if (current) phase = current.data ? 'ready' : 'unknown';
    else if (baseKey) phase = 'loading';
    else phase = inProgress ? 'loading' : 'unknown';
    return {
      phase,
      data: phase === 'ready' ? current?.data ?? null : null,
      refetch,
      ask,
    };
  }, [current, baseKey, inProgress, refetch, ask]);

  return (
    <SubscriptionStatusContext.Provider value={value}>{children}</SubscriptionStatusContext.Provider>
  );
};

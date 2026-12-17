// SubscriptionRouteRedirect (S98 G15 B6d; Paula's named Tier 1 exception for
// App.tsx's /subscription route, AM-256 (1), decision 4 (c)). Wraps Receipt
// Automation's /subscription page, which itself is not touched:
//   - has_tier2 false (a Receipt Automation user): the page as today; no hook
//     mounts, no request;
//   - has_tier2 true: the business's status is read. While it loads, the app's
//     page loader. A ready answer with has_access true and can_manage true
//     (the owner of a business with Bookkeeping Service access) is sent to the
//     Bookkeeping Service plans page, replacing the history entry. Everyone
//     else — an accountant, a failed read, has_access false or absent — sees
//     Receipt Automation's page exactly as today.
import { type FC, type PropsWithChildren } from 'react';
import { Navigate } from 'react-router-dom';
import { useSelector } from 'react-redux';
import type { RootState } from '@/store/store';
import { PageLoader } from '@/components/Loader';
import { useSubscriptionStatus } from '@/hooks/useSubscriptionStatus';

export const BOOKKEEPING_PLANS_PATH = '/accounting/subscription';

const StatusLayer: FC<PropsWithChildren> = ({ children }) => {
  const { phase, data } = useSubscriptionStatus();
  if (phase === 'loading') return <PageLoader />;
  if (phase === 'ready' && data?.has_access === true && data.can_manage === true) {
    return <Navigate to={BOOKKEEPING_PLANS_PATH} replace />;
  }
  return <>{children}</>;
};

export const SubscriptionRouteRedirect: FC<PropsWithChildren> = ({ children }) => {
  const auth = useSelector((s: RootState) => s.auth);
  const hasTier2 = auth.user?.user?.has_tier2 ?? auth.user?.has_tier2 ?? false;
  if (hasTier2 !== true) return <>{children}</>;
  return <StatusLayer>{children}</StatusLayer>;
};

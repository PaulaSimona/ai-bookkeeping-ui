// /accounting/construction/setup — the old address of the construction setup
// (CON-1 screens). AM-488 (3): the setup is now the Construction tab of
// Settings, and this address leads there (replace, so Back works). Mounted
// inside RequireTier2; src/App.tsx is not touched.
//
// Who may not see the tab ends where they ended before: anybody but the
// owner, and the owner of a business whose settings say available: false (or
// say nothing), goes where RequireTier2 sends a user without access
// (/dashboard). Only the owner makes a construction call, and only the
// settings read; until it answers only the loader shows. A read that failed
// is not a "no" (R-7): the tab shows the failure with Try again.
import { type FC } from 'react';
import { useSelector } from 'react-redux';
import { Navigate } from 'react-router-dom';
import { PageLoader } from '@/components/Loader';
import { type RootState } from '@/store/store';
import { useOrgContext } from '@/context/OrgContext';
import { useConstructionSettings } from '@/hooks/useConstructionSetup';

// Where RequireTier2 sends a user without access.
export const DENIED_PATH = '/dashboard';
// AM-488 (F): later screens link here.
export const CONSTRUCTION_TAB_PATH = '/settings?tab=construction';

export const ConstructionSetupPage: FC = () => {
  const user = useSelector((s: RootState) => s.auth.user);
  const hasTier2 = user?.user?.has_tier2 ?? user?.has_tier2 ?? false;
  const { activeOrgId, activeRole } = useOrgContext();
  const isOwner = hasTier2 === true && activeRole === 'owner' && activeOrgId !== null;
  const { settings, isLoading, failed } = useConstructionSettings(isOwner);

  if (!isOwner) return <Navigate to={DENIED_PATH} replace />;
  if (isLoading) return <PageLoader />;
  if (failed || settings?.available) return <Navigate to={CONSTRUCTION_TAB_PATH} replace />;
  return <Navigate to={DENIED_PATH} replace />;
};

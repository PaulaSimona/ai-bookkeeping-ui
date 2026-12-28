// CON-3U — who may open an estimate screen. Mounted inside RequireTier2.
//
// Only the OWNER of a business whose construction is on (available and
// enabled). Everybody else goes where RequireTier2 sends a user without
// access (/dashboard), without a word and without a construction call; the
// owner of a business whose Projects is off too (construction cannot be on
// there), and without a call. The one call that tells is the shared
// construction settings read (ConstructionStatusProvider). A read that
// failed is not a "no" (R-7): the page says so and offers Try again.
//
// The screens under it are drawn again from nothing at a change of business
// (key): what one business read never shows under another.
import { Fragment, useEffect, type FC, type ReactNode } from 'react';
import { useSelector } from 'react-redux';
import { Navigate } from 'react-router-dom';
import { PageLoader } from '@/components/Loader';
import { type RootState } from '@/store/store';
import { useOrgContext } from '@/context/OrgContext';
import { useProjectSettings } from '@/hooks/useProjectSettings';
import { useConstructionSettings } from '@/hooks/useConstructionSetup';
import { dropHandedOf } from '@/hooks/useEstimates';
import { ConstructionSettingsFailed } from '@/views/settings/ConstructionSettingsCard';
import { DENIED_PATH } from '@/views/accounting/construction/ConstructionSetupPage';

export const EstimatesGate: FC<{ children: ReactNode }> = ({ children }) => {
  const user = useSelector((s: RootState) => s.auth.user);
  const hasTier2 = user?.user?.has_tier2 ?? user?.has_tier2 ?? false;
  const { activeOrgId, activeRole } = useOrgContext();
  const projects = useProjectSettings();
  const isOwner = hasTier2 === true && activeRole === 'owner' && activeOrgId !== null;
  const construction = useConstructionSettings(isOwner && projects.projectsOn);
  // An upload answer handed over in memory belongs to one business only.
  useEffect(() => dropHandedOf(activeOrgId), [activeOrgId]);

  if (!isOwner) return <Navigate to={DENIED_PATH} replace />;
  if (projects.isLoading) return <PageLoader />;
  if (!projects.projectsOn) return <Navigate to={DENIED_PATH} replace />;
  if (construction.isLoading) return <PageLoader />;
  if (construction.failed) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <ConstructionSettingsFailed retry={construction.retry} />
      </div>
    );
  }
  if (!(construction.settings?.available && construction.settings.enabled)) return <Navigate to={DENIED_PATH} replace />;
  return <Fragment key={activeOrgId}>{children}</Fragment>;
};

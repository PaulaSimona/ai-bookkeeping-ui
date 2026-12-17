// SubscriptionBanner (S98 G15 B6b, trace 5.1, 5.3; texts W1–W8). Mounted in
// PrivateLayout beside OnboardingGate. Two layers, the OnboardingGate
// precedent:
//   - outer: reads only has_tier2 from the store. A Receipt Automation user
//     gets the children untouched: no hook, no request. Not on the plans
//     page, the success page or /onboarding (they show the state in full, or
//     are the setup wizard): there the inner layer is not mounted at all.
//   - inner: the shared status. A banner only from a ready answer; nothing
//     while loading or when the read failed (unknown is not a state).
// The banner takes can_manage from the route's answer, never from the
// sidebar's persona: an accountant (can_manage false) sees the third-person
// words and no button. An account deletion in its 7 days: no button.
import { type FC, type PropsWithChildren, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useSelector } from 'react-redux';
import type { RootState } from '@/store/store';
import { useTier2Billing } from '@/hooks/useTier2Billing';
import {
  SUB_TEXT,
  isLiveWithoutAccess,
  useSubscriptionStatus,
  utcDateOf,
  type SubscriptionStatus,
} from '@/hooks/useSubscriptionStatus';

// Paths where the banner is not shown.
const NO_BANNER_PATHS = ['/accounting/subscription', '/accounting/subscription/success', '/onboarding'];

interface BannerContent {
  text: string;
  button: string | null;
}

// The words for an answer, or null (nothing shown).
export const bannerContentOf = (s: SubscriptionStatus): BannerContent | null => {
  const owner = s.can_manage === true;
  // R2: no portal button during an account deletion's 7 days.
  const mayPress = owner && s.deletion_scheduled_for == null;
  if (s.complimentary) return null;
  if (isLiveWithoutAccess(s)) return null; // AM-267 (3): no claim of a running service
  switch (s.status) {
    case 'trialing': {
      const date = utcDateOf(s.trial?.ends_at);
      if (!date) return null; // no date known: no banner (trace 10.1)
      return owner
        ? { text: SUB_TEXT.w1(date), button: mayPress ? SUB_TEXT.manageBilling : null }
        : { text: SUB_TEXT.w2(date), button: null };
    }
    case 'paused':
      if (s.has_access !== true) return null; // absent or false: no banner
      return owner
        ? { text: SUB_TEXT.od1, button: mayPress ? SUB_TEXT.addCardResume : null }
        : { text: SUB_TEXT.w4, button: null };
    case 'unpaid':
    case 'incomplete':
      if (s.has_access !== true) return null; // as paused (AM-266 (3))
      return owner
        ? { text: SUB_TEXT.w5, button: mayPress ? SUB_TEXT.updateCard : null }
        : { text: SUB_TEXT.w6, button: null };
    case 'past_due':
      return owner ? { text: SUB_TEXT.w7, button: mayPress ? SUB_TEXT.updateCard : null } : null;
    default:
      // active, none, ended: nothing.
      return null;
  }
};

const BannerLayer: FC = () => {
  const { phase, data } = useSubscriptionStatus();
  const { openPortal } = useTier2Billing();
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (phase !== 'ready' || !data) return null;
  const content = bannerContentOf(data);
  if (!content) return null;

  const press = async () => {
    setError(null);
    setOpening(true);
    try {
      const out = await openPortal(data);
      if (out.kind === 'error') setError(out.message);
    } finally {
      setOpening(false);
    }
  };

  return (
    <div
      role="status"
      data-testid="subscription-banner"
      className="flex flex-wrap items-center gap-3 border-b border-amber-200 bg-amber-50 px-6 py-2.5 text-sm text-amber-800"
    >
      <span className="flex-1">{content.text}</span>
      {error && <span className="text-red-700">{error}</span>}
      {content.button && (
        <button
          type="button"
          disabled={opening}
          onClick={press}
          className="shrink-0 font-semibold text-amber-900 underline hover:text-amber-700 disabled:opacity-50"
        >
          {content.button}
        </button>
      )}
    </div>
  );
};

export const SubscriptionBanner: FC<PropsWithChildren> = ({ children }) => {
  const auth = useSelector((s: RootState) => s.auth);
  const { pathname } = useLocation();
  const hasTier2 = auth.user?.user?.has_tier2 ?? auth.user?.has_tier2 ?? false;
  const show = hasTier2 === true && !NO_BANNER_PATHS.includes(pathname);
  return (
    <>
      {show && <BannerLayer />}
      {children}
    </>
  );
};

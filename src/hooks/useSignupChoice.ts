// S98 G46 (trace option (a); AM-263): the two ends of the Bookkeeping Service
// sign-up flag (src/utils/signupChoice.ts).
import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { useSearchParams } from 'react-router-dom';
import { type RootState } from '@/store/store';
import { userKeyOf } from '@/utils/activeOrg';
import * as signupChoice from '@/utils/signupChoice';

// S98 G60 (AM-444): the size of the URL's ?size=, as one of the three
// constants, and only beside the exact marker; otherwise null.
export const useSignupSize = (): signupChoice.Size | null => {
  const [searchParams] = useSearchParams();
  if (!signupChoice.isMarker(searchParams.get(signupChoice.MARKER_NAME))) return null;
  return signupChoice.sizeOf(searchParams.get(signupChoice.SIZE_NAME));
};

// (i) /register. Returns whether the URL carries exactly ?plan=bookkeeping.
// Stores the flag ONLY once the registration has succeeded: `succeeded` is
// the condition Register.tsx itself treats as success (useRegister's
// requiresVerification), and `registeredEmail` is the server's answer.
// Opening the page, a failed registration, or no marker: nothing is stored.
// S98 G60: the size, when there is one, is stored beside the flag.
export const useSignupChoiceOnRegister = (succeeded: boolean, registeredEmail: string): boolean => {
  const [searchParams] = useSearchParams();
  const marked = signupChoice.isMarker(searchParams.get(signupChoice.MARKER_NAME));
  const size = useSignupSize();
  useEffect(() => {
    if (marked && succeeded && registeredEmail) signupChoice.store(registeredEmail, Date.now(), size);
  }, [marked, succeeded, registeredEmail, size]);
  return marked;
};

// (ii) The plans page. Removes the signed-in user's own flag when the page
// renders, so the redirect happens once.
export const useClearSignupChoice = (): void => {
  const user = useSelector((s: RootState) => s.auth.user);
  const userKey = userKeyOf(user);
  useEffect(() => {
    signupChoice.remove(userKey);
  }, [userKey]);
};

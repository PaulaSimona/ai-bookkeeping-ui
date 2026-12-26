import { type FC, useEffect, useRef, useState } from 'react';
import { useSearchParams, Link, useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import axios from 'axios';
import { API_DOMAIN } from '@/utils';
import logoSvg from '@/assets/logo.svg';
import type { RootState } from '@/store/store';
import { getToken, removeAuth } from '@/utils/auth';
import { revokeRefreshToken } from '@/utils/api';
import { setUser, setInProgress } from '@/store/features/authSlice';
import * as signupChoice from '@/utils/signupChoice';

// S98 G56 (AM-425): a stored token counts as a session even before the user is
// loaded. Storage that throws counts as none.
const hasStoredToken = (): boolean => {
  try {
    return !!getToken();
  } catch {
    return false;
  }
};

export const VerifyEmail: FC = () => {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const user = useSelector((s: RootState) => s.auth.user);
  const authLoading = useSelector((s: RootState) => s.auth.inProgress);

  // S98 G56 (AM-425): the e-mail link of a Bookkeeping Service sign-up ends
  // with &plan=bookkeeping. The destination is the constant of signupChoice.ts,
  // never anything read from the URL; the verify call still sends only the token.
  // S98 G60 (AM-444): with &size= one of the three words, the destination is
  // that size's constant (signupChoice.DESTINATIONS); else the plain one.
  const marked = signupChoice.isMarker(params.get(signupChoice.MARKER_NAME));
  const size = marked ? signupChoice.sizeOf(params.get(signupChoice.SIZE_NAME)) : null;
  const choicePath = marked
    ? `/login?next=${encodeURIComponent(signupChoice.destinationFor(size))}`
    : '/login';

  const [state, setState] = useState<'loading' | 'success' | 'already' | 'error'>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  // S98 G56-FU (AM-435, F-2/F-7): the sign-out click runs once (the ref holds
  // even for two clicks before a render; the state disables the button).
  const [signingOut, setSigningOut] = useState(false);
  const signOutStarted = useRef(false);

  // S98 G56-FU (AM-435, F-1): "already verified" with an account signed in in
  // this browser: "Sign in" is the normal sign-in page, never a plans page.
  const signInPath = state === 'already' && (!!user || hasStoredToken()) ? '/login' : choicePath;

  useEffect(() => {
    if (!token) { setState('error'); setErrorMsg('No verification token found.'); return; }

    axios.get(`${API_DOMAIN}/api/auth/verify-email/?token=${encodeURIComponent(token)}`)
      .then((res) => {
        if (res.data?.already_verified) setState('already');
        else setState('success');
      })
      .catch((err) => {
        setState('error');
        setErrorMsg(err.response?.data?.error ?? 'This link is invalid or has expired.');
      });
  }, [token]);

  // S98 G56 (AM-425): an account verified just now cannot have signed in yet,
  // so a session in this browser belongs to someone else. Only then does
  // "Sign in" sign it out first (as Sidebar.tsx does), and only on the click.
  // The "already" state stays as before.
  const otherSession = state === 'success' && (!!user || hasStoredToken());

  const signOutThenSignIn = async () => {
    if (signOutStarted.current || authLoading) return;
    signOutStarted.current = true;
    setSigningOut(true);
    try {
      await revokeRefreshToken();
    } catch {
      // Best effort, as revokeRefreshToken itself: local cleanup still runs.
    } finally {
      removeAuth();
      dispatch(setUser(null));
      dispatch(setInProgress(false));
      navigate(signInPath);
    }
  };

  const signInClass =
    'inline-flex rounded-lg bg-[#0066FF] hover:bg-[#0052cc] px-6 py-2.5 text-sm font-semibold text-white transition-colors';

  return (
    <div className="flex min-h-screen items-center justify-center bg-gray-50 px-6">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-10 max-w-sm w-full text-center">
        <img src={logoSvg} alt="AI Bookkeeping" className="h-7 mx-auto mb-8" />

        {state === 'loading' && (
          <>
            <div className="w-8 h-8 border-3 border-[#0066FF] border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-sm text-gray-500">Verifying your email…</p>
          </>
        )}

        {(state === 'success' || state === 'already') && (
          <>
            <div className="w-14 h-14 rounded-full bg-emerald-50 flex items-center justify-center mx-auto mb-4">
              <svg className="w-7 h-7 text-emerald-600" fill="none" viewBox="0 0 24 24" strokeWidth={2.5} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
              </svg>
            </div>
            <h2 className="text-xl font-bold text-gray-900 mb-2">
              {state === 'already' ? 'Already verified' : 'Email verified!'}
            </h2>
            <p className="text-sm text-gray-500 mb-6">
              {state === 'already'
                ? 'Your email was already verified. You can sign in.'
                : 'Your account is now active. You can sign in.'}
            </p>
            {otherSession ? (
              <>
                <p className="text-sm text-gray-700 mb-6">
                  You are signed in to another account in this browser. Signing in to your new account signs that one out.
                </p>
                {/* S98 G56-FU (AM-435, F-2): off while the other account is
                    still loading, and after the first click. */}
                <button
                  type="button"
                  onClick={signOutThenSignIn}
                  disabled={authLoading || signingOut}
                  className={`${signInClass} disabled:opacity-60 disabled:cursor-not-allowed`}
                >
                  Sign in →
                </button>
              </>
            ) : (
              <Link to={signInPath} className={signInClass}>
                Sign in →
              </Link>
            )}
          </>
        )}

        {state === 'error' && (
          <>
            <div className="w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-4">
              <svg className="w-7 h-7 text-red-500" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <h2 className="text-xl font-bold text-gray-900 mb-2">Verification failed</h2>
            <p className="text-sm text-gray-500 mb-6">{errorMsg}</p>
            <Link to="/register" className="text-sm text-[#0066FF] hover:underline font-medium">
              Back to registration
            </Link>
          </>
        )}
      </div>
    </div>
  );
};

// S98 G48 (AM-293 (2)): the Google Ads tag's route rule. On each location
// change the tag is loaded only when the path is exactly one of the public
// pages below. Every other route (the app, sign-in, onboarding, staff,
// internal, accountant, e-mail and password pages, invites) never loads it.
// It renders nothing, and effects never run in the SSR prerender.
import { type FC, useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { ensureAdsTag } from '@/utils/adsTag';

const PUBLIC_PATHS: readonly string[] = [
  '/',
  '/pricing',
  '/faq',
  '/register',
  '/privacy-policy',
  '/terms-of-service',
];

export const AdsTagRoute: FC = () => {
  const { pathname } = useLocation();
  useEffect(() => {
    if (PUBLIC_PATHS.includes(pathname)) ensureAdsTag();
  }, [pathname]);
  return null;
};

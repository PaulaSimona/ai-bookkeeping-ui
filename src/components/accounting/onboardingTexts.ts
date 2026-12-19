// S98 G50 (AM-352): the onboarding banner and the human help line. One source
// for each text, used by OnboardingGate (banner) and the Onboarding page.
// support@ is the in-app address for signed-in users; the public Terms and
// Contact page keeps customerservice@ (AM-352).

// N1: the banner while there is no tax profile.
export const ONBOARDING_NO_TAX_PROFILE =
  'One step left before we can record your documents: your tax profile (about 2 minutes). ' +
  'We keep everything you upload and record it as soon as this is done.';

// N2: the banner with the tax profile done and the opening balance not chosen.
export const ONBOARDING_NO_OPENING_BALANCE = 'Last step: tell us where your books start.';

// N3: rendered as HELP_LEAD + <a href={SUPPORT_MAILTO}>{SUPPORT_EMAIL}</a> + '.'
export const SUPPORT_EMAIL = 'support@ai-bookkeeping.ai';
export const SUPPORT_MAILTO = `mailto:${SUPPORT_EMAIL}`;
export const HELP_LEAD = 'Not sure what to choose? Email Paula, our human bookkeeper, at ';

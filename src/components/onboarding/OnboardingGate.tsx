// OnboardingGate (T-407 — signup → first value).
//
// Mounted once at the app root (App.tsx, inside the router so navigation
// hooks work). Decides whether to show the onboarding wizard:
//
//   - Anonymous visitors          → render nothing (query is disabled).
//   - Signed-in, GET in flight    → render nothing (no flash; the wizard
//                                    is a nudge, not a blocking gate).
//   - completed:false             → mount <OnboardingWizard>.
//   - completed:true              → never render (no re-prompts).
//   - GET errored                 → render nothing (fail open — never trap a
//                                    user behind a broken onboarding read).
//
// The wizard itself is lazy-loaded so its bundle + the `onboarding` i18n
// namespace cost nothing for users who never see it (already-onboarded
// users, anonymous visitors). Its own Suspense boundary (null fallback)
// keeps the lazy import from ever blocking app paint.

import { Suspense, lazy } from 'react';
import { useOnboarding } from '@/hooks/useOnboarding';

const OnboardingWizard = lazy(() =>
  import('./OnboardingWizard').then((m) => ({ default: m.OnboardingWizard })),
);

export function OnboardingGate() {
  const { data, isSuccess } = useOnboarding();

  // Only mount once we have a definitive `completed:false` from the server.
  // Loading / error / completed all render nothing.
  if (!isSuccess || !data || data.completed) return null;

  return (
    <Suspense fallback={null}>
      <OnboardingWizard initial={data} />
    </Suspense>
  );
}

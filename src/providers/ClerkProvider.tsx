// ClerkProvider (T-32, updated T-PROF-AUG-02).
//
// Adapted from sketch-portal/src/providers/ClerkProvider.tsx.
// Nexvert changes:
//   - Swapped FontAwesome icons (fa-spinner / fa-triangle-exclamation) for
//     lucide-react Loader2 / AlertTriangle.
//   - Removed org-related signInFallbackRedirectUrl='/onboarding' →
//     defaults to '/dashboard' for our single-user model.
//   - Appearance moved to `@/lib/clerk-appearance` (T-PROF-AUG-02) so the
//     same token-bridged config is reused by `<UserProfile />` at
//     /settings/account. Variables use `var(--…)` references so the
//     widget tracks the active tweakcn theme + light/dark mode without
//     a React subscription.

import { AlertTriangle, Loader2 } from 'lucide-react';
import { ClerkProvider as ClerkReactProvider, ClerkLoaded, ClerkLoading } from '@clerk/clerk-react';
import { useNavigate } from 'react-router-dom';
import type { ReactNode } from 'react';
import { clerkAppearance } from '@/lib/clerk-appearance';

const CLERK_PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;

if (!CLERK_PUBLISHABLE_KEY) {
  // eslint-disable-next-line no-console
  console.warn('Missing VITE_CLERK_PUBLISHABLE_KEY — auth will not work properly');
}

function ClerkLoadingFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="text-center">
        <Loader2 className="mx-auto h-10 w-10 animate-spin text-primary mb-4" aria-hidden="true" />
        <p className="text-muted-foreground">Initializing...</p>
      </div>
    </div>
  );
}

interface ClerkProviderProps {
  children: ReactNode;
}

export function ClerkProvider({ children }: ClerkProviderProps) {
  const navigate = useNavigate();

  if (!CLERK_PUBLISHABLE_KEY) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center p-8 max-w-md">
          <AlertTriangle className="mx-auto h-10 w-10 text-destructive mb-4" aria-hidden="true" />
          <h1 className="text-xl font-semibold text-foreground mb-2">Configuration Error</h1>
          <p className="text-muted-foreground">
            Missing <code className="font-mono text-sm bg-muted px-1 rounded">VITE_CLERK_PUBLISHABLE_KEY</code>.
            Add it to your <code className="font-mono text-sm bg-muted px-1 rounded">.env.local</code> file.
          </p>
        </div>
      </div>
    );
  }

  return (
    <ClerkReactProvider
      publishableKey={CLERK_PUBLISHABLE_KEY}
      telemetry={false}
      routerPush={(to) => navigate(to)}
      routerReplace={(to) => navigate(to, { replace: true })}
      afterSignOutUrl="/login"
      signInUrl="/login"
      signUpUrl="/signup"
      signInFallbackRedirectUrl="/dashboard"
      signUpFallbackRedirectUrl="/dashboard"
      appearance={clerkAppearance}
    >
      <ClerkLoading>
        <ClerkLoadingFallback />
      </ClerkLoading>
      <ClerkLoaded>{children}</ClerkLoaded>
    </ClerkReactProvider>
  );
}

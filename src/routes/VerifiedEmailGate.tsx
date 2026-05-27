// VerifiedEmailGate (T-AUTH-05).
//
// Auth-class gate from PRD-13 §6.1 "VerifiedEmailGated": requires
// `email_verified=true` in addition to whatever the outer guard
// (typically ProtectedRoute) already enforced.
//
// On failure: redirect to `/verify-email-required?next=<current path>`
// per PRD-13 §6.1 + §7.2 (deep-link preservation through email-verify
// flow). The `/verify-email-required` route itself is the responsibility
// of T-AUTH-08 — until that ships, the redirect target renders the 404.
//
// Usage shape (matches ProtectedRoute / PublicRoute):
//
//   <Route element={<ProtectedRoute />}>
//     <Route element={<VerifiedEmailGate />}>
//       <Route path="/settings/billing" element={<Layout>...</Layout>} />
//     </Route>
//   </Route>
//
// Design notes:
//   - Reads Clerk's `useUser()` directly rather than authStore; the store
//     only mirrors the minimum (id/email/name) and does NOT carry
//     verification status, by design (see useAuth.ts top comment).
//   - We rely on the outer ProtectedRoute to handle the not-signed-in
//     case. If this gate is ever mounted without ProtectedRoute and the
//     user is anonymous, Clerk's `user` will be `null` after `isLoaded`
//     — we treat that as "not verified" and redirect to the same target.
//     The verify-email-required route is itself Protected (per §6.2), so
//     it will bounce anonymous users to /login from there.

import { Loader2 } from 'lucide-react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useUser } from '@clerk/clerk-react';

function FullPageSpinner() {
  return (
    <div className="min-h-screen flex items-center justify-center">
      <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
    </div>
  );
}

export function VerifiedEmailGate() {
  const { isLoaded, user } = useUser();
  const location = useLocation();

  if (!isLoaded) {
    return <FullPageSpinner />;
  }

  const isVerified = user?.primaryEmailAddress?.verification?.status === 'verified';

  if (!isVerified) {
    const next = encodeURIComponent(location.pathname + location.search);
    return <Navigate to={`/verify-email-required?next=${next}`} replace />;
  }

  return <Outlet />;
}

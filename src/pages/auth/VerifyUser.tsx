// VerifyUser page (AUTH-INIT-08).
//
// Post-OAuth landing page. Clerk's OAuth flow (Google, etc.) authenticates
// the user but Clerk knows nothing about our local DB. After Clerk returns
// from the IdP, the user lands here. We:
//
//   1. Use `useUser()` to read the Clerk-side user (email, names, avatar).
//   2. Hit GET /api/users/check-user-status/:userId (AUTH-INIT-11 — public)
//      to see if a local row already exists.
//   3. If `needs_initialization` is true, POST /api/users/initialize
//      (AUTH-INIT-03) with the Clerk-provided data so the local row is
//      created with the user's REAL Google name + email + picture — not
//      the placeholder the middleware JIT would produce.
//   4. Either way, navigate to the deep-link or /dashboard.
//
// On any error: navigate anyway. The auth-middleware JIT fallback will
// provision a row on the first authenticated request, so the user is
// never permanently stuck.
//
// This page is used for BOTH OAuth signup and OAuth sign-in. For sign-in
// the local row likely already exists ⇒ check-user-status returns
// `needs_initialization: false` and we skip the initialize POST.

import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth, useUser } from '@clerk/clerk-react';
import { Loader2 } from 'lucide-react';
import { useFromOrDashboard } from '@/hooks/useFromOrDashboard';

type ProvisionStatus = 'pending' | 'checking' | 'initializing' | 'done';

export default function VerifyUser() {
  const navigate = useNavigate();
  const fromOrDashboard = useFromOrDashboard();
  const { isLoaded: userLoaded, isSignedIn, user } = useUser();
  const { getToken } = useAuth();
  const [status, setStatus] = useState<ProvisionStatus>('pending');

  // Strict-mode in dev double-mounts effects — guard against double POST so
  // the audit log doesn't see two `user.initialize` events per signup.
  const ranRef = useRef(false);

  useEffect(() => {
    if (!userLoaded) return;
    if (!isSignedIn || !user) {
      // OAuth callback didn't actually sign the user in — send back to login.
      navigate('/login', { replace: true });
      return;
    }
    if (ranRef.current) return;
    ranRef.current = true;

    void (async () => {
      try {
        setStatus('checking');

        // Step 1: existence probe (public endpoint — no auth header needed).
        let needsInit = true;
        try {
          const checkRes = await fetch(`/api/users/check-user-status/${encodeURIComponent(user.id)}`);
          if (checkRes.ok) {
            const checkJson = (await checkRes.json()) as {
              user_status?: { needs_initialization?: boolean };
            };
            needsInit = checkJson.user_status?.needs_initialization !== false;
          }
        } catch (probeErr) {
          // Public endpoint failed — assume init needed (idempotent so safe).
          console.warn('[verify-user] check-user-status failed; proceeding to init:', probeErr);
        }

        if (needsInit) {
          setStatus('initializing');
          const token = await getToken();
          const primaryEmail =
            user.primaryEmailAddress?.emailAddress ??
            user.emailAddresses[0]?.emailAddress ??
            '';
          if (token && primaryEmail) {
            const res = await fetch('/api/users/initialize', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({
                userId: user.id,
                email: primaryEmail,
                firstName: user.firstName || null,
                lastName: user.lastName || null,
                avatarUrl: user.imageUrl || null,
              }),
            });
            if (!res.ok) {
              console.warn(
                '[verify-user] /api/users/initialize failed (status %s); middleware JIT will cover.',
                res.status,
              );
            }
          }
        }
      } catch (err) {
        console.warn('[verify-user] provisioning threw — middleware JIT will cover:', err);
      } finally {
        setStatus('done');
        navigate(fromOrDashboard, { replace: true });
      }
    })();
  }, [userLoaded, isSignedIn, user, getToken, navigate, fromOrDashboard]);

  // Minimal spinner — the page is usually visible for <500ms.
  return (
    <div className="flex min-h-screen items-center justify-center">
      <div className="flex flex-col items-center gap-3 text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin" />
        <p className="text-sm">
          {status === 'pending' || status === 'checking'
            ? 'Verifying your account…'
            : status === 'initializing'
              ? 'Setting things up…'
              : 'All set — taking you in…'}
        </p>
      </div>
    </div>
  );
}

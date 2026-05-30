// useInitializeUser — POST /api/users/initialize (AUTH-INIT-06).
//
// Called from the /verify-email page AFTER `signUp.attemptEmailAddressVerification`
// returns `status === 'complete'` and `setActive({ session })` has minted a
// usable Clerk JWT. The worker (initialize.ts §76+) verifies the JWT,
// acquires a 60s KV provisioning lock keyed on the Clerk user ID, and
// upserts the local users row with the data we send here.
//
// Why this hook (and not an inline fetch in the page):
//   1. TanStack Query's mutation surface gives us retry control (axios
//      retries on 500s + network blips; auth failures short-circuit).
//   2. `onSuccess` can invalidate the existing `['user']` and `['me']`
//      query keys so the rest of the app refetches the just-provisioned
//      profile without each consumer needing to know about the initialize
//      call.
//   3. Toast + error surface stays consistent with the other
//      auth-adjacent mutations (useFeedback, useEmailPreferences, etc).
//
// Why we don't go through `lib/api.ts`:
//   The api wrapper's session-expiry pathway (`session.expired` event +
//   redirect to /login) is wrong here. During /verify-email the user has
//   JUST minted a session — a transient 401 (e.g. the Clerk JWT hasn't
//   fully propagated to the edge) would forcibly sign them OUT and bounce
//   them to /login with NO row in the users table. We use a raw fetch
//   with the same `success: boolean` envelope check so we can decide
//   recovery locally (the page falls through to `/dashboard` and lets
//   the auth middleware's JIT fallback finish provisioning on the next
//   authenticated request).

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import type { InitializeUser, UserInitializationResponse } from '../types';

const INITIALIZE_PATH = '/api/users/initialize';

class InitializeUserError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'InitializeUserError';
    this.status = status;
    this.code = code;
  }
}

export const userInitializeKeys = {
  all: ['user-initialize'] as const,
  mutation: () => [...userInitializeKeys.all, 'mutation'] as const,
};

/**
 * Mutation: POST /api/users/initialize with the user's signup details +
 * first-touch attribution. The hook owns:
 *   - Clerk JWT acquisition (via useAuth().getAuthToken).
 *   - Envelope-aware error decoding (`success: false` ⇒ throw).
 *   - Bounded retry: network blips get one retry; 4xx auth/validation
 *     never retries; 5xx retries once.
 *   - Cache invalidation of `['user']`, `['current-user']`, `['me']`
 *     so the post-success render path refetches the real profile.
 */
export function useInitializeUser() {
  const queryClient = useQueryClient();
  const { getAuthToken } = useAuth();

  return useMutation({
    mutationKey: userInitializeKeys.mutation(),
    mutationFn: async (data: InitializeUser): Promise<UserInitializationResponse> => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        throw new InitializeUserError(
          0,
          'OFFLINE',
          'You appear to be offline. Reconnect and try again.',
        );
      }

      const token = await getAuthToken();
      if (!token) {
        // setActive() resolved but getToken() returned null — Clerk hasn't
        // propagated the session to this tab yet. Surface a transient
        // error; the page's catch branch will still bounce to /dashboard
        // so the middleware can JIT-provision.
        throw new InitializeUserError(
          401,
          'NO_SESSION_TOKEN',
          'Session not ready. Try again.',
        );
      }

      const res = await fetch(INITIALIZE_PATH, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(data),
      });

      let payload: UserInitializationResponse | undefined;
      try {
        payload = (await res.json()) as UserInitializationResponse;
      } catch {
        // Non-JSON body — surface the HTTP status for the page to decide.
        throw new InitializeUserError(
          res.status,
          'INVALID_RESPONSE',
          `Initialization failed (${res.status}).`,
        );
      }

      if (!res.ok || payload?.success === false) {
        const code = res.status === 409 ? 'ALREADY_INITIALIZED' : 'INITIALIZE_FAILED';
        throw new InitializeUserError(
          res.status,
          code,
          payload?.error || `Initialization failed (${res.status}).`,
        );
      }

      return payload;
    },
    retry: (failureCount, error) => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return false;
      if (error instanceof InitializeUserError) {
        // Don't retry auth/validation/conflict errors.
        if (error.status >= 400 && error.status < 500) return false;
        // Server errors / 0-status network: one retry.
        return failureCount < 1;
      }
      return failureCount < 1;
    },
    onSuccess: (response) => {
      // Invalidate every query the rest of the app reads to determine
      // the current user / permissions / plan. After this, the dashboard
      // render path refetches /api/me (PRD-13 §4) and lands on the
      // freshly-provisioned row.
      queryClient.invalidateQueries({ queryKey: ['user'] });
      queryClient.invalidateQueries({ queryKey: ['current-user'] });
      queryClient.invalidateQueries({ queryKey: ['me'] });

      if (response.success) {
        toast.success('Account ready', {
          description: 'Welcome to Nexvert. Setting up your workspace…',
        });
      }
    },
    onError: (error: unknown) => {
      const description =
        error instanceof InitializeUserError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'An unexpected error occurred.';

      // 409 = already initialized. The user's row exists; we treat this as
      // success-with-warning so the page proceeds to /dashboard.
      if (error instanceof InitializeUserError && error.code === 'ALREADY_INITIALIZED') {
        toast.message('Account already set up', { description });
        return;
      }

      toast.error('Could not finish account setup', { description });
    },
  });
}

export { InitializeUserError };

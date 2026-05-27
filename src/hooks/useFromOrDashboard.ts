// useFromOrDashboard (T-AUTH-03).
//
// Reads `location.state.from` (set by ProtectedRoute or per-action gates via
// `<Navigate state={{ from }}>` / `navigate('/login', { state: { from } })`)
// and returns it as the post-auth redirect target. Falls back to '/dashboard'
// when nothing was preserved.
//
// Consumed by Login and Signup so the deep-link preservation path described
// in PRD-13 §7.1 stays in one place instead of being re-implemented inline.
//
// Note: this hook only reads from `location.state`. Query-string fallbacks
// (e.g. `?from=...`) and Clerk-owned redirect URLs (OAuth round-trip) are
// handled separately at their own call sites.

import { useLocation } from 'react-router-dom';

const DEFAULT_DESTINATION = '/dashboard';

/**
 * Returns the path the user should land on after a successful auth, preferring
 * the `from` value preserved on `location.state` (set when ProtectedRoute or a
 * per-action gate redirected them through `/login` or `/signup`).
 *
 * Always returns a string; never returns `null` / `undefined`.
 */
export function useFromOrDashboard(): string {
  const location = useLocation();
  const state = location.state as { from?: string } | null;
  return state?.from ?? DEFAULT_DESTINATION;
}

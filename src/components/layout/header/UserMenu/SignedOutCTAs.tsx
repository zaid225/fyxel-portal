// SignedOutCTAs — the CTA cluster rendered in place of the avatar when the
// user is signed out. PRD-14 §6.4 + §13.
//
// T-HDR-06 ships the full feature set:
//   • Renders both Sign in + Sign up CTAs.
//   • Preserves the current path via `?from=<currentPath>` query string AND
//     via react-router `location.state.from`. The query string is the
//     PRD-14-spec contract (§6.4: "Both deep-link with ?from=<currentPath>")
//     and is the format honoured by Clerk's hosted UI fallback. The
//     `state.from` mirror keeps the existing `useFromOrDashboard()` hook
//     working without a refactor — see PRD-13 §7.1.
//   • Variant-by-route styling:
//       - On the landing page (`/` only): Sign up = primary, Sign in = ghost.
//         (Push the new-user flow when intent is unclear.)
//       - On any internal page: Sign in = primary, Sign up = ghost.
//         (User already chose intent by visiting the deep page.)
//   • Mobile (≤ md): stacked + reduced visual weight per §6.4.
//
// `?from=` is intentionally NOT applied when the user is already on `/login`
// or `/signup` — those routes never render the header CTAs, but a defensive
// guard keeps the value out of the auth pages' own location state if a
// rendering quirk ever pulls this component in there.
//
// NOTE: this component is rendered by <UserMenu> only when the user is
// signed-out (post-Clerk-loaded). The boot-state skeleton is owned by
// T-HDR-09 / <HeaderSkeleton>, so we never need a loading branch here.

import { Link, useLocation } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { telemetry } from '@/lib/telemetry';
import { cn } from '@/lib/utils';

const LANDING_PATH = '/';
const AUTH_PATHS = ['/login', '/signup', '/forgot-password', '/reset-password'];

function buildAuthHref(target: '/login' | '/signup', from: string | null): string {
  if (!from) return target;
  return `${target}?from=${encodeURIComponent(from)}`;
}

function shouldPreserveFrom(pathname: string): boolean {
  if (pathname === LANDING_PATH) return false;
  return !AUTH_PATHS.some((auth) => pathname === auth || pathname.startsWith(`${auth}/`));
}

export function SignedOutCTAs() {
  const location = useLocation();
  const isLanding = location.pathname === LANDING_PATH;

  // Preserve the current path + query so the user lands back where they were
  // after auth. We deliberately skip preservation on the landing page (no
  // meaningful deep-link to return to) and on the auth routes themselves.
  const fromPath = shouldPreserveFrom(location.pathname)
    ? `${location.pathname}${location.search}${location.hash}`
    : null;

  const signInHref = buildAuthHref('/login', fromPath);
  const signUpHref = buildAuthHref('/signup', fromPath);

  // `state.from` mirror — keeps useFromOrDashboard() working unchanged.
  const linkState = fromPath ? { from: fromPath } : undefined;

  // Variant-by-route: landing pushes Sign up; internal pushes Sign in.
  const signInVariant = isLanding ? 'ghost' : 'default';
  const signUpVariant = isLanding ? 'default' : 'ghost';

  // T-HDR-13 — PRD-14 §12 rows 5 + 6. `route` is the CURRENT pathname (the
  // surface the user clicked the CTA from), not the auth target. We snapshot
  // it here rather than reading inside the handler so a late re-render after
  // navigation does not flip the value before PostHog flushes.
  const currentRoute = location.pathname;
  const handleSigninClick = () => {
    telemetry.signinCtaClicked({ route: currentRoute });
  };
  const handleSignupClick = () => {
    telemetry.signupCtaClicked({ route: currentRoute });
  };

  return (
    <div
      className={cn(
        // Mobile: stacked + reduced visual weight (smaller buttons).
        // Desktop (md+): side-by-side, normal weight.
        'flex flex-col-reverse items-stretch gap-1.5 md:flex-row md:items-center md:gap-2',
      )}
      data-testid="signed-out-ctas"
    >
      <Button asChild variant={signInVariant} size="sm" className="md:size-auto">
        <Link
          to={signInHref}
          state={linkState}
          onClick={handleSigninClick}
          aria-label="Sign in to your account"
        >
          Sign in
        </Link>
      </Button>
      <Button asChild variant={signUpVariant} size="sm" className="md:size-auto">
        <Link
          to={signUpHref}
          state={linkState}
          onClick={handleSignupClick}
          aria-label="Create a new account"
        >
          Sign up
        </Link>
      </Button>
    </div>
  );
}

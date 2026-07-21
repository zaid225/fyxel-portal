// useAuthLinks — hrefs (+ the state.from mirror) for the app's OWN /login and
// /signup pages, preserving the current deep-link so the user lands back where
// they were after auth. This is the SAME contract the header's SignedOutCTAs
// uses; blog surfaces (follow button, teaser/members gate, following feed)
// consume it instead of Clerk's built-in modal (<SignInButton mode="modal">),
// which bypasses our custom auth pages — product decision 2026-07-20: every
// sign-in/sign-up entry point goes through the Fyxel-designed pages.

import { useLocation } from 'react-router-dom';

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

export interface AuthLinks {
  signInHref: string;
  signUpHref: string;
  /** Pass as <Link state> — mirrors `from` for useFromOrDashboard(). */
  linkState: { from: string } | undefined;
}

export function useAuthLinks(): AuthLinks {
  const location = useLocation();
  const fromPath = shouldPreserveFrom(location.pathname)
    ? `${location.pathname}${location.search}${location.hash}`
    : null;
  return {
    signInHref: buildAuthHref('/login', fromPath),
    signUpHref: buildAuthHref('/signup', fromPath),
    linkState: fromPath ? { from: fromPath } : undefined,
  };
}

import { AuthenticateWithRedirectCallback } from '@clerk/clerk-react';

// OAuth (Google) callback landing zone.
//
// BUGFIX (AUTH): a bare <AuthenticateWithRedirectCallback /> sends users to
// Clerk's hosted Account Portal (`<instance>.clerk.accounts.dev`) whenever it
// can't resolve a redirect itself. The common trigger: a NEW Google user
// clicks "Sign in with Google" on /login — Clerk has no account to sign into,
// so it *transfers* the attempt to a sign-up (signIn.isTransferable →
// signUp.create({ transfer: true })). With no sign-up redirect configured,
// Clerk defaults to the Account Portal instead of returning to our app.
//
// We pass FALLBACK (not force) redirect URLs so the explicit
// `redirectUrlComplete` set by each flow's `authenticateWithRedirect` call
// still wins for the normal cases:
//   - login  → redirectUrlComplete '/login'       (DB-existence gate)
//   - signup → redirectUrlComplete '/verify-user' (JIT DB provisioning)
// …and these fallbacks only kick in for the transfer / otherwise-unresolved
// cases that currently leak to the Account Portal:
//   - signInFallbackRedirectUrl '/login'       — existing user, no stored URL
//   - signUpFallbackRedirectUrl '/verify-user' — transferred new user →
//                                                provision the DB row → dashboard
//   - continueSignUpUrl '/signup'              — sign-up needs more fields
export function SSOCallback() {
  return (
    <AuthenticateWithRedirectCallback
      signInFallbackRedirectUrl="/login"
      signUpFallbackRedirectUrl="/verify-user"
      continueSignUpUrl="/signup"
    />
  );
}

export default SSOCallback;

// Tiny helper to turn Clerk SDK errors into a human-readable message.
// Clerk throws `{ errors: [{ code, message, longMessage? }] }` for known
// validation failures. We map the most common codes to friendly copy and
// fall through to the SDK's `message` for anything we haven't classified.

interface ClerkErrorEntry {
  code?: string;
  message?: string;
  longMessage?: string;
}

interface MaybeClerkError {
  errors?: ClerkErrorEntry[];
}

const FRIENDLY: Record<string, string> = {
  form_identifier_not_found: 'No account found with that email. Sign up first.',
  form_password_incorrect: 'Incorrect password. Try again.',
  form_identifier_exists: 'An account with that email already exists. Sign in instead.',
  form_password_pwned: 'This password has appeared in a data breach. Choose a different one.',
  form_password_length_too_short: 'Password must be at least 8 characters.',
  form_code_incorrect: 'Incorrect code. Check and try again.',
  verification_expired: 'Verification code expired. Request a new one.',
  identifier_not_verified: 'Verify your email before signing in.',
  verification_failed: 'Verification failed. Try again.',
  strategy_for_user_invalid: 'This account uses a different sign-in method (e.g. Google).',
  external_account_not_found: 'No account found with that Google account. Sign up first.',
  external_account_exists: 'That Google account is already registered. Sign in instead.',
};

export interface ParsedClerkError {
  code?: string;
  message: string;
  /** True if the error suggests the user needs to verify their email first. */
  isUnverifiedEmail: boolean;
}

export function parseClerkError(err: unknown, fallback = 'Something went wrong. Please try again.'): ParsedClerkError {
  const maybe = err as MaybeClerkError;
  const entry = maybe?.errors?.[0];
  if (!entry) {
    return { message: fallback, isUnverifiedEmail: false };
  }

  const isUnverifiedEmail =
    entry.code === 'verification_failed' ||
    entry.code === 'identifier_not_verified' ||
    (entry.message?.toLowerCase().includes('verify') ?? false);

  const friendly = entry.code ? FRIENDLY[entry.code] : undefined;
  return {
    code: entry.code,
    message: friendly ?? entry.message ?? fallback,
    isUnverifiedEmail,
  };
}

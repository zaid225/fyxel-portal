// useOtpCooldown — shared 60s resend cooldown for email-code OTP flows
// (signup verification + password-reset code). PRD-15 §AUTH-INIT-09.
//
// Why a shared hook
// -----------------
// Both Signup verify step and ResetPassword 'code' step trigger Clerk to
// re-send an email_code / reset_password_email_code. Spamming that button
// hammers Clerk's rate limiter (server returns 429 + a verbose error). The
// hook gives both surfaces an identical UX nudge: after a resend the button
// is disabled with a "Resend in 45s" countdown. Pure in-memory — refresh
// resets the counter but Clerk's own server-side rate limit still applies.
//
// Shape
// -----
// `start()` kicks the countdown to `seconds` (default 60). `remaining` is
// the seconds left (0 when idle). `canResend` is the boolean form callers
// use to gate `disabled` on the resend button. Cleanup happens via the
// effect's `clearInterval` — safe to unmount mid-countdown.

import { useCallback, useEffect, useState } from 'react';

export interface OtpCooldown {
  /** Seconds remaining until the next resend is allowed (0 = ready). */
  remaining: number;
  /** Convenience boolean — true when remaining === 0. */
  canResend: boolean;
  /** Start the countdown from `seconds` (default constructor value). */
  start: () => void;
}

export function useOtpCooldown(seconds = 60): OtpCooldown {
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    if (remaining <= 0) return;
    const id = window.setInterval(() => {
      setRemaining((r) => (r <= 1 ? 0 : r - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [remaining]);

  const start = useCallback(() => {
    setRemaining(seconds);
  }, [seconds]);

  return { remaining, canResend: remaining === 0, start };
}

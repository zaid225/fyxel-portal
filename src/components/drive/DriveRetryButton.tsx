// DriveRetryButton (T-GDRIVE-75 + T-GDRIVE-70) — a small, reusable retry button
// with backoff / cooldown / max-retries semantics, used by every Drive surface
// that can fail and recover (status read, picker fetch, export).
//
// State machine (all client-side; the caller owns the actual retry work):
//   idle      → "Try again" enabled.
//   cooldown  → after a click, disabled for `cooldownMs * 2^(attempt-1)`
//               (exponential backoff, capped at `maxCooldownMs`). Shows a live
//               countdown ("Trying again in {s}s…") so the wait is legible.
//   retrying  → while the caller's async `onRetry` promise is in flight.
//   exhausted → after `maxRetries` attempts: disabled + "Try again later".
//
// Why the button owns backoff (not the caller): every Drive failure surface
// wants the SAME anti-hammer behaviour. Centralising it here means a surface
// just passes `onRetry` and gets correct cooldown/exhaustion for free, and the
// behaviour is unit-testable in one place.
//
// a11y: the countdown is announced politely via the screen-reader announcer so
// non-sighted users know a retry is pending; the spinner is decorative
// (`aria-hidden`) and degrades to a static state under prefers-reduced-motion.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useAnnounce } from '@/lib/accessibility';
import { usePrefersReducedMotion } from '@/hooks/usePrefersReducedMotion';

export interface DriveRetryButtonProps {
  /**
   * The retry work. May be async; the button shows a spinner until it settles.
   * A REJECTED promise counts as a failed attempt (advances the attempt
   * counter + starts the next cooldown); a resolved one resets to idle so the
   * button is ready again if the parent keeps it mounted.
   */
  onRetry: () => void | Promise<void>;
  /** Base cooldown after the first attempt, in ms. Default 2000. */
  cooldownMs?: number;
  /** Ceiling for the exponential backoff, in ms. Default 30000. */
  maxCooldownMs?: number;
  /** Stop after this many attempts → disabled "try later". Default 3. */
  maxRetries?: number;
  /** Visual variant; defaults to `outline` to sit inside an alert. */
  variant?: 'default' | 'outline' | 'secondary';
  size?: 'default' | 'sm';
  className?: string;
}

type Phase = 'idle' | 'cooldown' | 'retrying' | 'exhausted';

export function DriveRetryButton({
  onRetry,
  cooldownMs = 2000,
  maxCooldownMs = 30_000,
  maxRetries = 3,
  variant = 'outline',
  size = 'sm',
  className,
}: DriveRetryButtonProps) {
  const { t } = useTranslation('integrations.drive');
  const { announce } = useAnnounce();
  const reducedMotion = usePrefersReducedMotion();

  const [phase, setPhase] = useState<Phase>('idle');
  const [attempt, setAttempt] = useState(0);
  const [remainingMs, setRemainingMs] = useState(0);

  // Interval handle for the cooldown ticker; cleared on unmount / phase change.
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const clearTick = () => {
    if (tickRef.current !== null) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
  };
  useEffect(() => clearTick, []);

  const beginCooldown = useCallback(
    (nextAttempt: number) => {
      // Exponential backoff: base * 2^(attempt-1), capped.
      const delay = Math.min(cooldownMs * 2 ** (nextAttempt - 1), maxCooldownMs);
      setPhase('cooldown');
      setRemainingMs(delay);
      clearTick();
      const startedAt = Date.now();
      // Tick every 250ms for a smooth-enough countdown without spamming
      // re-renders. The displayed value is ceil(remaining/1000).
      tickRef.current = setInterval(() => {
        const left = delay - (Date.now() - startedAt);
        if (left <= 0) {
          clearTick();
          setRemainingMs(0);
          setPhase('idle');
        } else {
          setRemainingMs(left);
        }
      }, 250);
    },
    [cooldownMs, maxCooldownMs],
  );

  const handleClick = useCallback(async () => {
    if (phase !== 'idle') return;
    const nextAttempt = attempt + 1;
    setAttempt(nextAttempt);
    setPhase('retrying');
    try {
      await onRetry();
      // Success → ready again (parent usually unmounts us, but if it keeps us
      // around the user can retry a fresh failure without penalty).
      clearTick();
      setPhase('idle');
    } catch {
      // Failed attempt. Exhaust or back off.
      if (nextAttempt >= maxRetries) {
        clearTick();
        setPhase('exhausted');
        announce(t('errors.retryExhausted'), 'polite');
      } else {
        beginCooldown(nextAttempt);
      }
    }
  }, [phase, attempt, onRetry, maxRetries, beginCooldown, announce, t]);

  // Announce each cooldown countdown start once (not every tick) so screen
  // readers aren't flooded.
  const announcedForAttempt = useRef(0);
  useEffect(() => {
    if (phase === 'cooldown' && announcedForAttempt.current !== attempt) {
      announcedForAttempt.current = attempt;
      announce(
        t('states.retryCountdown', { seconds: Math.ceil(remainingMs / 1000) }),
        'polite',
      );
    }
  }, [phase, attempt, remainingMs, announce, t]);

  const disabled = phase === 'cooldown' || phase === 'retrying' || phase === 'exhausted';

  let label: string;
  if (phase === 'retrying') {
    label = t('states.retrying', { attempt, max: maxRetries });
  } else if (phase === 'cooldown') {
    label = t('states.retryCountdown', { seconds: Math.ceil(remainingMs / 1000) });
  } else if (phase === 'exhausted') {
    label = t('errors.tryLater');
  } else {
    label = t('errors.action.retry');
  }

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      disabled={disabled}
      onClick={() => void handleClick()}
      className={cn('gap-2', className)}
      data-testid="drive-retry-button"
      data-phase={phase}
      // Live updates (countdown/retrying) flow through the announcer; keep the
      // button itself out of an assertive region to avoid double-speaking.
      aria-live="off"
    >
      {phase === 'retrying' ? (
        <Loader2
          className={cn('h-4 w-4', reducedMotion ? '' : 'animate-spin')}
          aria-hidden="true"
        />
      ) : (
        <RotateCw className="h-4 w-4" aria-hidden="true" />
      )}
      {label}
    </Button>
  );
}

export default DriveRetryButton;

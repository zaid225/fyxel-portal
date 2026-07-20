// src/lib/runners/moderation.ts
//
// Shared content-moderation handling for the humanizer's proxy runners (guide / clarity / anchor).
// The main /api/ai/run path handles this inside ai-runner; these thin runners each screen input via
// the same backend gate (src/routes/ai/profanity-gate.ts) and get the SAME failure envelopes:
//   422 { error: 'INPUT_FLAGGED_PROFANITY', warnings_remaining }  → soft warning + countdown
//   403 { error: 'ACCOUNT_SUSPENDED' }                            → hard block
// Without this they'd surface a raw code / generic "failed" message instead of the policy notice.

import type { TFunction } from 'i18next';

/** A content-moderation rejection. Carries the backend code and, for a warning, the remaining count. */
export class ModerationError extends Error {
  readonly code: string;
  readonly warningsRemaining?: number;
  constructor(code: string, message: string, warningsRemaining?: number) {
    super(message);
    this.name = 'ModerationError';
    this.code = code;
    this.warningsRemaining = warningsRemaining;
  }
}

const MODERATION_CODES = new Set(['INPUT_FLAGGED_PROFANITY', 'ACCOUNT_SUSPENDED']);

/** Throw a ModerationError when a backend failure envelope carries a moderation code; no-op otherwise. */
export function throwIfModerated(body: {
  error?: unknown;
  message?: string;
  warnings_remaining?: unknown;
}): void {
  const raw = body.error;
  const code = typeof raw === 'string' ? raw : (raw as { code?: string } | null)?.code;
  if (typeof code === 'string' && MODERATION_CODES.has(code)) {
    const remaining = typeof body.warnings_remaining === 'number' ? body.warnings_remaining : undefined;
    throw new ModerationError(code, body.message ?? code, remaining);
  }
}

/**
 * Localized, user-facing message for a caught error IF it is a ModerationError, else null. The
 * component's catch block calls this first and, when non-null, shows it in place of a generic error —
 * never a detector-style number, just the policy notice + how many warnings remain.
 */
export function moderationMessage(e: unknown, t: TFunction): string | null {
  if (!(e instanceof ModerationError)) return null;
  if (e.code === 'ACCOUNT_SUSPENDED') {
    return t('text_humanizer.moderation_suspended', {
      defaultValue:
        'Your account is suspended for repeated policy violations. Contact support if you think this is a mistake.',
    });
  }
  return t('text_humanizer.moderation_warning', {
    remaining: e.warningsRemaining ?? 0,
    defaultValue:
      'That text was flagged as inappropriate and was not processed. You have {remaining} warning(s) left before your account is suspended.',
  });
}

// Shared input-validation footer: live char/word counters + inline zod error
// line. Generalizes `HumanizerInputFooter` (text-humanizer/TextHumanizerPage.tsx)
// for reuse across every text-input tool shell — the counter format and the
// error line render the same i18n key shapes the humanizer already proved out
// (`shell.char_counter` / `shell.input_chars` / `shell.validation_<key>`).

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { wordCount } from '@/lib/schemas/humanizer';
import { cn } from '@/lib/utils';

// English fallbacks so a missing translation still shows a real message (the
// keys live in tools.json's `shell` object for all three locales; `{max}` is
// interpolated by i18next where relevant).
const VALIDATION_DEFAULTS: Record<string, string> = {
  required: 'Enter something to run this tool.',
  too_short: 'Enter at least {min} characters.',
  text_too_long: 'Too long — keep it under {max} characters.',
  no_letters: 'Add some words — there is no text to process.',
  invalid_url: "That doesn't look like a valid URL.",
  url_too_long: 'URL is too long — keep it under {max} characters.',
  invalid_host: 'Enter a valid hostname or IP address.',
  invalid_port: 'Port must be a whole number between 1 and 65535.',
  invalid_handle: 'Handles can use letters, numbers, dots, dashes and underscores (max 30).',
  invalid_amount: 'Enter an amount greater than zero.',
};

export interface ToolInputFooterProps {
  value: string;
  /** Char cap. Set → renders `{count} / {max} characters`. Unset → renders `{count} characters`. */
  max?: number;
  /** Char floor, for interpolating `shell.validation_too_short`'s `{min}` when a
   *  schema built with `makeTextSchema({ min })` rejects a too-short value. */
  min?: number;
  /** Also render a live word counter (`{count} words`) alongside the char counter. */
  showWords?: boolean;
  /** zod message KEY SUFFIX from RHF (e.g. 'required' | 'text_too_long' | 'no_letters'), or undefined when valid. */
  errorKey?: string;
  /** Advisory (non-blocking) threshold — past this length the counter turns amber. */
  softLimit?: number;
  /** Prefix for the counter/error `data-testid`s (`${testidPrefix}-input-count` / `${testidPrefix}-input-error`). */
  testidPrefix: string;
}

export function ToolInputFooter({ value, max, min, showWords, errorKey, softLimit, testidPrefix }: ToolInputFooterProps) {
  const { t } = useTranslation('tools');
  const chars = value.length;
  const words = useMemo(() => wordCount(value), [value]);
  const overMax = max !== undefined && chars > max;
  const overSoft = !overMax && softLimit !== undefined && chars > softLimit;

  return (
    <div className="flex flex-col gap-1.5" data-testid={`${testidPrefix}-input-footer`}>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs">
        {showWords ? (
          <span className="tabular-nums text-muted-foreground" data-testid={`${testidPrefix}-word-count`}>
            {t('shell.word_counter', { defaultValue: '{count} words', count: words })}
          </span>
        ) : null}
        <span
          className={cn(
            'tabular-nums',
            overMax
              ? 'font-medium text-destructive'
              : overSoft
                ? 'font-medium text-amber-600 dark:text-amber-400'
                : 'text-muted-foreground',
            !showWords && 'ml-auto',
          )}
          data-testid={`${testidPrefix}-input-count`}
        >
          {max !== undefined
            ? t('shell.char_counter', { defaultValue: '{count} / {max} characters', count: chars, max })
            : t('shell.input_chars', { defaultValue: '{count} characters', count: chars })}
        </span>
      </div>
      {errorKey ? (
        <p className="text-xs font-medium text-destructive" role="alert" data-testid={`${testidPrefix}-input-error`}>
          {t(`shell.validation_${errorKey}`, {
            defaultValue: VALIDATION_DEFAULTS[errorKey] ?? 'Invalid input.',
            max,
            min,
          })}
        </p>
      ) : null}
    </div>
  );
}

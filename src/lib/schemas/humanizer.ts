// Zod schema for the AI Text Humanizer input form (RHF + Zod, mirrors the
// backend caps in node-processor `routes/humanize.ts` bodySchema so the FE never
// blocks a value the endpoint accepts nor submits one it rejects).
//
//   text         required, trimmed 1..20000 chars, must contain a letter
//   styleSample  optional, trimmed 0..5000 chars
//
// UNLIKE the settings forms (which hardcode English messages), validation
// messages here are stable i18n KEY suffixes — the public tool renders them via
// t(`text_humanizer.validation_<key>`) so all three locales stay covered.

import { z } from 'zod';

/** Hard char cap — matches the backend `text: z.string().min(1).max(20_000)`. */
export const HUMANIZER_TEXT_MAX = 20_000;
/** Style-sample cap — matches the backend `style_sample: z.string().max(5000)`. */
export const HUMANIZER_STYLE_MAX = 5_000;
/** Soft guidance threshold (non-blocking): below this the backend often returns 'inconclusive'. */
export const HUMANIZER_MIN_WORDS = 40;

export const humanizerFormSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, 'required')
    .max(HUMANIZER_TEXT_MAX, 'text_too_long')
    // Reject a paste that is only numbers / symbols / whitespace — there is no prose to humanize.
    .refine((s) => /\p{L}/u.test(s), 'no_letters'),
  // Controlled textarea is always a string ('' when the "match my voice" panel is untouched).
  styleSample: z.string().trim().max(HUMANIZER_STYLE_MAX, 'style_too_long'),
});

export type HumanizerFormData = z.infer<typeof humanizerFormSchema>;

/** Whitespace-delimited word count (matches the backend `wc` helper). */
export function wordCount(s: string): number {
  const t = s.trim();
  return t ? t.split(/\s+/).length : 0;
}

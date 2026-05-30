// Zod schema for the /settings/profile editable form (PRD-10 §6.2).
//
// Mirrors the backend's `patchBodySchema`
// (nexvert-backend/src/routes/me/profile.ts) field-for-field so the FE never
// blocks a value the PATCH endpoint accepts, nor accepts one it rejects:
//
//   firstName  required, trimmed, 1..100
//   lastName   optional, trimmed, 0..100   (empty → "clear last name" → null)
//   bio        ≤ 500 grapheme clusters     (empty → "clear bio" → null on submit)
//   timezone   a runtime-valid IANA zone
//
// Deliberately NOT mirroring the stricter auth `nameField` (letters-only
// regex, max 50): Clerk itself does not constrain names to letters, and the
// backend accepts any 1..100 string — a letters-only FE rule would reject
// legitimate names (numerals, scripts, punctuation) the backend would store.
//
// `displayName` and `email` are NOT in this schema: they are read-only on
// this surface. `displayName` is server-derived and the PATCH endpoint does
// not accept it; `email` is Clerk-managed (changed at /settings/account).

import { z } from 'zod';
import { graphemeLength, BIO_MAX_GRAPHEMES } from '@/lib/grapheme';
import { isSupportedTimezone } from '@/utils/timezone';

export const FIRST_NAME_MAX = 100;
export const LAST_NAME_MAX = 100;

export const profileFormSchema = z.object({
  firstName: z
    .string()
    .trim()
    .min(1, 'First name is required')
    .max(FIRST_NAME_MAX, `First name must be ${FIRST_NAME_MAX} characters or fewer`),
  lastName: z
    .string()
    .trim()
    .max(LAST_NAME_MAX, `Last name must be ${LAST_NAME_MAX} characters or fewer`),
  // Controlled textarea is always a string ('' when empty); the grapheme cap
  // matches the backend's `bioGraphemeLength` check. Empty is valid (clears).
  bio: z
    .string()
    .refine(
      (v) => graphemeLength(v) <= BIO_MAX_GRAPHEMES,
      `Bio must be ${BIO_MAX_GRAPHEMES} characters or fewer`,
    ),
  timezone: z
    .string()
    .min(1, 'Select a timezone')
    .refine(isSupportedTimezone, 'Choose a valid timezone'),
});

export type ProfileFormData = z.infer<typeof profileFormSchema>;

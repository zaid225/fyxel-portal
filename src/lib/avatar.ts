// Avatar upload constraints + client-side validation (PRD-10 §6.2).
//
// The avatar is uploaded browser-direct via Clerk's `user.setProfileImage()`
// (AvatarEditor), so there is no backend route enforcing limits — these
// client-side checks are the only gate before the file reaches Clerk. Kept
// small and well below Clerk's own ceiling (~10 MB) for a snappier UX and to
// fail fast on obviously-wrong files.

export const AVATAR_MAX_BYTES = 5 * 1024 * 1024; // 5 MB
export const AVATAR_MAX_LABEL = '5 MB';

/** MIME types we accept. Mirrors a sensible profile-image subset of Clerk's allowlist. */
export const AVATAR_ACCEPTED_TYPES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
] as const;

/** `accept` attribute value for the file <input>. */
export const AVATAR_ACCEPT_ATTR = AVATAR_ACCEPTED_TYPES.join(',');

export type AvatarValidationError = 'invalid_type' | 'too_large';

/**
 * Validate a chosen file before upload. Returns an error discriminant the
 * caller maps to a localized toast, or `null` when the file is acceptable.
 */
export function validateAvatarFile(file: File): AvatarValidationError | null {
  if (!(AVATAR_ACCEPTED_TYPES as readonly string[]).includes(file.type)) {
    return 'invalid_type';
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return 'too_large';
  }
  return null;
}

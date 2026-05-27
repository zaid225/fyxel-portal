// src/components/avatar/getInitials.ts
//
// CANONICAL. MUST be byte-identical between nexvert-portal/ and nexvert-admin/.
// Drift is caught at CI time by backend's lint:useravatar-sync script.
//
// See: planning/002-batch-02-core-platform/prds/prd-10-user-profile-and-avatar.md §6.1, §8.2, §8.3, §8.4

/** Stable initials from a display name; falls back to first 2 chars of email; else "?". */
export function getInitials(name?: string | null, email?: string | null): string {
  if (name) {
    const parts = name
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) return '?';
    const first = parts[0] ?? '';
    if (parts.length === 1) return first.slice(0, 2).toUpperCase();
    const last = parts[parts.length - 1] ?? '';
    return ((first[0] ?? '') + (last[0] ?? '')).toUpperCase();
  }
  if (email) {
    const local = email.split('@')[0] ?? '';
    return local.slice(0, 2).toUpperCase();
  }
  return '?';
}

// Shared types & helpers for the Header UserMenu sub-tree (PRD-14 §13).
//
// Lives here so each `UserMenu/*` component imports the same User shape
// without circular imports back into Header.tsx, and so future T-HDR-02
// (status-dot + plan-badge) can extend the type without touching every
// consumer.

import type { User } from '@/stores/authStore';

/**
 * The user shape consumed by the UserMenu sub-tree. Re-exported from the
 * canonical `authStore` User so the dropdown stays decoupled from the store
 * module structure (T-HDR-04 may inject org context here, which would
 * otherwise pollute authStore).
 */
export type UserMenuUser = User;

/**
 * Two-letter initials derived from `first + last`, falling back to the first
 * letter of the email, falling back to `U`. PRD-14 §6.1 trigger contract.
 * Kept here rather than in `lib/utils` because it is only used by the
 * UserMenu trigger and (eventually) the UserMenuHeader avatar.
 */
export function getInitials(first?: string, last?: string, email?: string): string {
  if (first || last) {
    return `${(first?.[0] ?? '').toUpperCase()}${(last?.[0] ?? '').toUpperCase()}` || 'U';
  }
  if (email) return email[0]?.toUpperCase() ?? 'U';
  return 'U';
}

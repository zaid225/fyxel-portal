// src/components/avatar/deriveColor.ts
//
// CANONICAL. MUST be byte-identical between nexvert-portal/ and nexvert-admin/.
// Drift is caught at CI time by backend's lint:useravatar-sync script.
//
// See: planning/002-batch-02-core-platform/prds/prd-10-user-profile-and-avatar.md §6.1, §8.2, §8.3, §8.4

/** Deterministic fallback color from email hash (when no image). */
export function getFallbackBg(email?: string | null): string {
  const palette = [
    'bg-rose-500/15 text-rose-700 dark:text-rose-300',
    'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
    'bg-sky-500/15 text-sky-700 dark:text-sky-300',
    'bg-violet-500/15 text-violet-700 dark:text-violet-300',
    'bg-fuchsia-500/15 text-fuchsia-700 dark:text-fuchsia-300',
  ];
  if (!email) return 'bg-muted text-muted-foreground';
  let hash = 0;
  for (let i = 0; i < email.length; i++) {
    hash = (hash * 31 + email.charCodeAt(i)) | 0;
  }
  return palette[Math.abs(hash) % palette.length] ?? 'bg-muted text-muted-foreground';
}

/** PRD-10 §6.1 canonical alias — same logic, future-direction name. Pure re-export. */
export { getFallbackBg as deriveColor };

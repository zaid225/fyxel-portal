// comment-draft-storage — keyed localStorage persistence for in-progress
// comment text (T-237 (b)).
//
// Why a tiny dedicated helper rather than a generic storage util: the repo
// has no shared localStorage wrapper yet (storage access is inlined per
// hook), and the draft surface needs exactly three operations (read / write
// / clear) plus a stable key derivation that is SAFE under SSR-style code
// paths and quota-exceeded errors. Keeping it here means the composer never
// touches `window.localStorage` directly and tests can exercise the key
// derivation + the swallow-on-failure contract in isolation.
//
// Key shape: `nexvert.comment-draft.<toolSlug>::<mode>::<threadKey>`
//   - `toolSlug`  scopes the draft to one tool page.
//   - `mode`      keeps a half-written reply from clobbering a half-written
//                 top-level comment on the same page.
//   - `threadKey` is the parent/edit comment id (or `root` for top-level)
//                 so two open reply boxes don't share a draft.
//
// Persistence policy: edit-mode drafts are intentionally NOT persisted — an
// edit prefills from the live server value and a 15-minute edit window makes
// a stale restored draft more confusing than helpful. `draftKey` returns
// null for edit mode and every operation no-ops on a null key.

const PREFIX = 'nexvert.comment-draft';

export type CommentDraftMode = 'create' | 'reply' | 'edit';

/**
 * Build the storage key for a composer instance, or `null` when the draft
 * should not be persisted (edit mode, or a reply with no parent id yet).
 */
export function draftKey(
  toolSlug: string,
  mode: CommentDraftMode,
  threadKey: string | null,
): string | null {
  if (!toolSlug) return null;
  // Edit drafts are not persisted — see file header.
  if (mode === 'edit') return null;
  const thread = mode === 'reply' ? threadKey : 'root';
  if (mode === 'reply' && !thread) return null;
  return `${PREFIX}.${toolSlug}::${mode}::${thread}`;
}

function safeLocalStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    // Accessing localStorage can throw in sandboxed iframes / disabled-cookies.
    return null;
  }
}

/** Read a saved draft. Returns '' when absent, unreadable, or key is null. */
export function readDraft(key: string | null): string {
  if (!key) return '';
  const ls = safeLocalStorage();
  if (!ls) return '';
  try {
    return ls.getItem(key) ?? '';
  } catch {
    return '';
  }
}

/**
 * Persist a draft. Empty / whitespace-only values clear the key instead of
 * writing an empty string, so an abandoned-then-cleared composer leaves no
 * residue. Swallows quota / security errors — a failed draft save must never
 * surface to the user.
 */
export function writeDraft(key: string | null, value: string): void {
  if (!key) return;
  const ls = safeLocalStorage();
  if (!ls) return;
  try {
    if (value.trim().length === 0) {
      ls.removeItem(key);
      return;
    }
    ls.setItem(key, value);
  } catch {
    // Quota exceeded or storage disabled — best-effort only.
  }
}

/** Remove a saved draft (called on successful submit / cancel). */
export function clearDraft(key: string | null): void {
  if (!key) return;
  const ls = safeLocalStorage();
  if (!ls) return;
  try {
    ls.removeItem(key);
  } catch {
    // ignore
  }
}

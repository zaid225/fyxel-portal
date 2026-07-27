// Shared self-healing avatar sync (Clerk Backend API → users.avatar_url).
//
// Two blog surfaces trigger this — the author page (owner view) and My Posts —
// so navigating between them used to double-POST /api/me/profile/avatar-sync on
// every visit. This helper gates the call behind a module-level + sessionStorage
// flag ('fyxel.avatarSynced') carrying a timestamp with a 10-minute TTL, so the
// sync runs at most once per ~10 minutes per session regardless of which surface
// mounts first. Always fail-soft: a missing endpoint or storage never surfaces.

import { backendFetch } from '@/lib/runners/backend-fetch';

const AVATAR_SYNC_KEY = 'fyxel.avatarSynced';
const AVATAR_SYNC_TTL_MS = 10 * 60 * 1000;

// In-memory guard mirrors the sessionStorage flag so private mode (storage
// throwing) still de-dupes within a single page load.
let lastSyncedAt = 0;

function recentlySynced(now: number): boolean {
  if (lastSyncedAt > 0 && now - lastSyncedAt < AVATAR_SYNC_TTL_MS) return true;
  try {
    const raw = sessionStorage.getItem(AVATAR_SYNC_KEY);
    if (raw) {
      const at = Number(raw);
      if (Number.isFinite(at) && now - at < AVATAR_SYNC_TTL_MS) return true;
    }
  } catch {
    // sessionStorage unavailable — the in-memory guard above still applies.
  }
  return false;
}

function markSynced(now: number): void {
  lastSyncedAt = now;
  try {
    sessionStorage.setItem(AVATAR_SYNC_KEY, String(now));
  } catch {
    // sessionStorage unavailable — the in-memory guard above still de-dupes.
  }
}

/**
 * Fire the avatar-sync POST at most once per ~10 minutes per session. The guard
 * is stamped BEFORE the request (mirroring the view-beacon pattern) so two
 * near-simultaneous mounts can't both fire. Resolves `true` only when a sync
 * actually ran AND the backend accepted it — so an owner-view caller can
 * invalidate its author queries to repaint the freshly-synced photo; `false`
 * when skipped (recently synced) or the request failed.
 */
export async function syncAvatarOnce(): Promise<boolean> {
  const now = Date.now();
  if (recentlySynced(now)) return false;
  markSynced(now);
  try {
    const res = await backendFetch('/api/me/profile/avatar-sync', { method: 'POST' });
    return res.ok;
  } catch {
    // fail-soft — the initials fallback stays.
    return false;
  }
}

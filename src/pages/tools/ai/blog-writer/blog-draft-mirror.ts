// blog-draft-mirror — a synchronous localStorage copy of the CURRENT draft
// snapshot, written on every state change (including mid-generation, when the
// server autosave is deferred). It exists for the moments the network path
// cannot cover: the tab closing mid-write, the Clerk session expiring so the
// PATCH 401s, or the Worker being briefly unreachable. On resume, if the
// mirror holds MORE written sections than the server copy of the SAME draft,
// the mirror wins and the next autosave pushes it back up.
//
// One slot only (the newest draft) — this is a crash pad, not a draft store;
// the server remains the source of truth the moment it catches up.

import { isBlogEditorStateSnapshot, type BlogEditorStateSnapshot } from '@/lib/schemas/blog';

const MIRROR_KEY = 'fyxel:blog-draft-mirror:v1';

export interface BlogDraftMirror {
  draftId: string;
  savedAt: number;
  snapshot: BlogEditorStateSnapshot;
}

/**
 * Persist the serialized snapshot for `draftId`. `serializedSnapshot` is the
 * already-JSON.stringify'd snapshot (the autosave hook computes it once per
 * state change) — spliced in raw so we never pay a parse+re-stringify.
 * Quota/private-mode failures are swallowed: the mirror is best-effort.
 */
export function saveDraftMirror(draftId: string, serializedSnapshot: string): void {
  try {
    window.localStorage.setItem(
      MIRROR_KEY,
      `{"draftId":${JSON.stringify(draftId)},"savedAt":${Date.now()},"snapshot":${serializedSnapshot}}`,
    );
  } catch {
    // Best-effort only (quota full / private mode / storage disabled).
  }
}

/** Load + validate the mirror. Malformed or foreign-version content → null. */
export function loadDraftMirror(): BlogDraftMirror | null {
  try {
    const raw = window.localStorage.getItem(MIRROR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { draftId?: unknown; savedAt?: unknown; snapshot?: unknown };
    if (typeof parsed.draftId !== 'string' || typeof parsed.savedAt !== 'number') return null;
    if (!isBlogEditorStateSnapshot(parsed.snapshot)) return null;
    return { draftId: parsed.draftId, savedAt: parsed.savedAt, snapshot: parsed.snapshot };
  } catch {
    return null;
  }
}

export function clearDraftMirror(): void {
  try {
    window.localStorage.removeItem(MIRROR_KEY);
  } catch {
    // Best-effort only.
  }
}

/** How much written work a snapshot holds (non-empty sections). */
export function writtenSectionCount(snapshot: BlogEditorStateSnapshot): number {
  return Object.values(snapshot.sectionsMarkdown).filter((md) => md.trim().length > 0).length;
}

/**
 * Pick the richer snapshot for resume: the mirror wins ONLY when it belongs to
 * the same draft and holds STRICTLY more written sections than the server copy
 * — the exact tab-closed-mid-write shape. Any other difference (edits from
 * another device, fewer sections, different draft) defers to the server.
 */
export function pickRicherSnapshot(
  draftId: string,
  server: BlogEditorStateSnapshot,
  mirror: BlogDraftMirror | null,
): { snapshot: BlogEditorStateSnapshot; fromMirror: boolean } {
  if (mirror && mirror.draftId === draftId && writtenSectionCount(mirror.snapshot) > writtenSectionCount(server)) {
    return { snapshot: mirror.snapshot, fromMirror: true };
  }
  return { snapshot: server, fromMirror: false };
}

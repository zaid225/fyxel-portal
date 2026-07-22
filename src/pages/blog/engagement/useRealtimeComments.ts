// useRealtimeComments — live comment delivery for the public reader
// (owner-approved extension of the notifications-only realtime posture,
// 2026-07-22; RLS + publication shipped in backend migration 0067).
//
// Design (mirrors lib/realtime-notifications.ts, minus the token bridge):
//   • Comments are PUBLIC rows (RLS exposes status='visible' to `anon`), so the
//     channel subscribes with the anon key alone — no Clerk→Supabase JWT.
//   • LAZY: `@supabase/supabase-js` loads via dynamic import() only when both
//     VITE_SUPABASE_* env vars are present AND a post is actually open — the
//     reader chunk never carries it otherwise.
//   • SIGNAL, NOT SOURCE: the realtime payload is used ONLY as an invalidation
//     signal — we refetch the comment list from the sanitized REST endpoint
//     rather than trusting/rendering the raw row (keeps the DOMPurify + shape
//     guarantees of the normal path, and the payload lacks the author join
//     anyway). A small debounce coalesces bursts.
//   • FAIL SOFT: missing env, channel error, or unsupported browser → silently
//     no realtime (the existing fetch-on-mount behaviour stays as the floor).
//   • Cleans up the channel + socket on unmount / post change.

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';

interface RealtimeEnv {
  url: string;
  anonKey: string;
}

function readEnv(): RealtimeEnv | null {
  const url = ((import.meta.env.VITE_SUPABASE_URL as string | undefined) ?? '').trim();
  const anonKey = ((import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ?? '').trim();
  if (!url || !anonKey) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return null;
  } catch {
    return null;
  }
  return { url, anonKey };
}

/** Coalesce a burst of events into one refetch. */
const INVALIDATE_DEBOUNCE_MS = 400;

/**
 * Subscribe to INSERT/UPDATE on this post's comments and invalidate the
 * comment list (all sort variants) when anything changes. `postId` null/absent
 * (older cached post payloads without `id`) → no-op.
 */
export function useRealtimeComments(slug: string | undefined, postId: string | null | undefined): void {
  const queryClient = useQueryClient();
  // The invalidation target is keyed by slug; keep the latest without
  // resubscribing when only the query client identity changes.
  const slugRef = useRef(slug);
  slugRef.current = slug;

  useEffect(() => {
    if (!slug || !postId) return;
    const env = readEnv();
    if (!env) return;

    let disposed = false;
    let debounce: number | null = null;
    let dispose: (() => void) | null = null;

    void (async () => {
      let mod: typeof import('@supabase/supabase-js');
      try {
        mod = await import('@supabase/supabase-js');
      } catch {
        return; // chunk failed to load — stay on plain fetch
      }
      if (disposed) return;

      const client = mod.createClient(env.url, env.anonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });

      const invalidate = () => {
        if (debounce !== null) window.clearTimeout(debounce);
        debounce = window.setTimeout(() => {
          debounce = null;
          const s = slugRef.current;
          if (!s) return;
          // Partial key → hits every sort variant's infinite query.
          void queryClient.invalidateQueries({ queryKey: ['blog', 'comments', s] });
        }, INVALIDATE_DEBOUNCE_MS);
      };

      const channel = client
        .channel(`blog-comments:${postId}`)
        .on(
          'postgres_changes',
          { event: 'INSERT', schema: 'public', table: 'blog_comments', filter: `post_id=eq.${postId}` },
          invalidate,
        )
        .on(
          'postgres_changes',
          // UPDATEs cover vote-tally changes + moderation transitions
          // (visible→removed rows simply vanish on the refetch).
          { event: 'UPDATE', schema: 'public', table: 'blog_comments', filter: `post_id=eq.${postId}` },
          invalidate,
        )
        .subscribe();

      dispose = () => {
        try {
          void client.removeChannel(channel);
        } catch {
          // best-effort teardown
        }
        try {
          client.realtime.disconnect();
        } catch {
          // best-effort teardown
        }
      };

      if (disposed) dispose();
    })();

    return () => {
      disposed = true;
      if (debounce !== null) window.clearTimeout(debounce);
      dispose?.();
    };
  }, [slug, postId, queryClient]);
}

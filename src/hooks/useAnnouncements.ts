// useAnnouncements (T-109 + RATE-LIMIT-FOLLOWUP-02, OQ-40 portal-side).
//
// Fetches the active announcement set from GET /api/announcements/active.
//   - Auth optional; backend filters by audience predicate + server-side
//     dismissal state for authed users.
//   - We merge a localStorage dismissal set on top so that anonymous /
//     cross-tab dismissals survive a page refresh.
//
// Tracking — RATE-LIMIT-FOLLOWUP-02 (OQ-40 portal-side prep):
//   - The /track endpoint takes body `{ event: 'view'|'click', track_token? }`.
//     Previously this hook sent `?kind=…` query string + empty body, which
//     400s against the current backend contract — this revision fixes the
//     wire shape. The PR adds backend HMAC view/click tokens that the
//     /active payload will eventually return as `track_token`; when
//     present, anonymous tracking is safe to fire (token is the per-event
//     single-use gate). When absent we keep the OQ-40 conservative default
//     (auth-only click; no view).
//   - Backend HMAC signing + verification ships separately on the backend
//     repo. Until that lands, `track_token` will be null on every
//     announcement and the legacy auth-only behavior is preserved.
//
// Replaces the Batch 03 placeholder hook. See planning/004-batch-04/prd-
// announcements-and-banner-delivery.md §8 and planning/003-batch-03-
// launch-readiness/prds/prd-21-rate-limiting-and-abuse.md §4 / OQ-40.

import { useCallback } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

export type AnnouncementType = 'info' | 'warning' | 'incident' | 'maintenance' | 'product_update';
export type AnnouncementVisibility = 'dismissible' | 'ephemeral' | 'sticky';
export type AnnouncementPriority = 'p0' | 'p1' | 'p2' | 'p3';
export type AnnouncementTrackKind = 'view' | 'click';

export interface Announcement {
  id: string;
  slug: string;
  title: string;
  body: string;
  type: AnnouncementType;
  priority: AnnouncementPriority;
  visibility_mode: AnnouncementVisibility;
  cta_label: string | null;
  cta_url: string | null;
  starts_at: string | null;
  ends_at: string | null;
  // RATE-LIMIT-FOLLOWUP-02 (OQ-40): when the backend ships HMAC view/click
  // tokens (single-use, short TTL, IP-bound), each announcement carries
  // its own token here. Anonymous tracking is safe to fire when this is
  // present. Backend may omit the field while the feature is rolling
  // out — treat null/undefined identically.
  track_token?: string | null;
}

// Storage key spec'd by T-109. Note: per OQ-36, dismissals do not roam
// across browsers/devices for anonymous users — that is a known limitation
// pending a server-side anonymous-dismissal mechanism.
const DISMISSED_STORAGE_KEY = 'nexvert-dismissed-announcements';

function readLocalDismissedIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DISMISSED_STORAGE_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function pushLocalDismissedId(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = readLocalDismissedIds();
    if (existing.includes(id)) return;
    window.localStorage.setItem(DISMISSED_STORAGE_KEY, JSON.stringify([...existing, id]));
  } catch {
    // Storage quota / disabled / private-mode — non-fatal.
  }
}

interface ActiveAnnouncementsEnvelope {
  success: true;
  data: Announcement[];
}

/**
 * Fetches the active announcement set for the current viewer.
 * Returns an empty array on error (banner is non-critical UI; we render nothing).
 *
 * Cache: 60s staleTime mirrors the backend Cache-Control header from T-104.
 */
export function useActiveAnnouncements() {
  const { getToken, isSignedIn } = useClerkAuth();
  return useQuery<Announcement[], ApiError>({
    // Split the cache by auth state so an anonymous-then-signed-in flip
    // refetches with the correct audience predicate.
    queryKey: ['announcements', 'active', isSignedIn ? 'authed' : 'anon'],
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
    queryFn: async () => {
      const token = isSignedIn ? await getToken() : null;
      const res = await api.get<ActiveAnnouncementsEnvelope>('/api/announcements/active', { token });
      const localDismissed = new Set(readLocalDismissedIds());
      // Sticky banners are never filtered by local dismissal — they must
      // remain visible by contract. Server already filters server-side
      // dismissals for authed users.
      return res.data.filter((a) => a.visibility_mode === 'sticky' || !localDismissed.has(a.id));
    },
  });
}

export function useDismissAnnouncement() {
  const { getToken, isSignedIn } = useClerkAuth();
  const queryClient = useQueryClient();
  return useMutation<void, ApiError, string>({
    mutationFn: async (id) => {
      // Always persist locally first so the banner disappears immediately
      // even if the dismiss POST fails or the user is anonymous.
      pushLocalDismissedId(id);
      if (isSignedIn) {
        const token = await getToken();
        try {
          await api.post<void>(`/api/announcements/${id}/dismiss`, undefined, { token });
        } catch {
          // Non-fatal: local dismissal already applied.
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['announcements', 'active'] });
    },
  });
}

/**
 * Fire-and-forget tracking call.
 *
 * Wire shape (RATE-LIMIT-FOLLOWUP-02 / OQ-40):
 *   POST /api/announcements/:id/track
 *   body: { event: 'view' | 'click', track_token?: string }
 *
 * Anon-vs-authed policy:
 *   - If `trackToken` is present (set by backend on the /active payload
 *     when HMAC tokens ship), tracking is safe to fire for everyone —
 *     the token is the single-use, short-TTL, IP-bound gate.
 *   - If `trackToken` is absent, fall back to the conservative OQ-40
 *     default: fire only for signed-in users, and ONLY for the `click`
 *     event (view is the high-volume vector for botnet inflation; the
 *     IP-bucketed 60/min/IP rate-limit from INFRA-01 is the only barrier
 *     until tokens land).
 */
export function useTrackAnnouncement() {
  const { getToken, isSignedIn } = useClerkAuth();
  return useCallback(
    (id: string, kind: AnnouncementTrackKind, trackToken?: string | null) => {
      const hasToken = typeof trackToken === 'string' && trackToken.length > 0;
      // Without an HMAC token we keep the conservative anon gate: skip
      // anonymous calls entirely, and skip views even for authed users
      // (the abuse vector is volume, not authn).
      if (!hasToken) {
        if (!isSignedIn) return;
        if (kind === 'view') return;
      }
      void (async () => {
        try {
          const token = isSignedIn ? await getToken() : null;
          const body: { event: AnnouncementTrackKind; track_token?: string } = { event: kind };
          if (hasToken) body.track_token = trackToken as string;
          await api.post<void>(`/api/announcements/${id}/track`, body, { token });
        } catch {
          // Tracking is best-effort. Never surface failures to the user.
        }
      })();
    },
    [getToken, isSignedIn],
  );
}

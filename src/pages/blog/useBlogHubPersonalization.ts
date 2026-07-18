// Blog hub personalization (Track C §5 — signed-in enrichment for /blog).
//
// Three concerns, all feature-detected + fail-soft so the public, anonymous-
// friendly hub never errors:
//
//   • useBlogWindowScrollbar() — toggles the reusable `.blog-scroll` class on
//     <html> while a blog feed page is mounted, giving the document scrollbar
//     the warm palette on the hub/tag/author routes (removed on unmount).
//   • useMyBlogCounts()        — the signed-in author's post counts, off the
//     already-shipped GET /api/blog/posts owner projection (limit=1: we only
//     read counts). Powers the personal rail's "N published" line.
//   • useUserBlogAccent()      — resolves a per-user blog theme tint for the hub
//     accent. IMPORTANT: neither /api/me nor /api/me/profile exposes a blog
//     theme preference today (MeProfile.preferences is an untyped bag). We
//     feature-detect a theme id from that bag against the shared blog-theme
//     registry; when absent (always, today) the hub falls back to the warm
//     palette default. No new endpoint is invented — this reuses the shipped
//     /api/me/profile read and lights up automatically if the backend ever
//     stores a blog theme id there.

import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { ME_PROFILE_QUERY_KEY, type MeProfile } from '@/hooks/useMeProfile';
import { getBlogTheme, type BlogTheme } from '@/lib/themes/blog-theme-registry';
import { listOwnBlogPosts } from '@/pages/tools/ai/blog-writer/blog-api';

// ── Pure resolver (unit-tested) ─────────────────────────────────────────────

/** Candidate keys a future backend might use to store a per-user blog theme. */
const BLOG_THEME_PREF_KEYS = ['blogThemeId', 'blog_theme_id', 'blogTheme', 'defaultBlogThemeId'] as const;

/** Feature-detect a blog theme id from the untyped profile `preferences` bag. */
export function readUserBlogThemeId(preferences: unknown): string | null {
  if (!preferences || typeof preferences !== 'object') return null;
  const bag = preferences as Record<string, unknown>;
  for (const key of BLOG_THEME_PREF_KEYS) {
    const value = bag[key];
    if (typeof value === 'string' && value.trim() !== '') return value.trim();
  }
  return null;
}

export interface ResolvedBlogAccent {
  theme: BlogTheme;
  /** CSS-var overrides to tint the hub accent to the user's theme. */
  style: Record<string, string>;
}

/**
 * Resolve a signed-in user's saved blog theme into the `--blog-accent*` var
 * overrides the hub reads. Returns null when there is no saved theme, the id is
 * unknown, or the input is malformed — the caller then uses the warm default.
 */
export function resolveUserBlogAccent(preferences: unknown, isDark: boolean): ResolvedBlogAccent | null {
  const id = readUserBlogThemeId(preferences);
  if (!id) return null;
  const theme = getBlogTheme(id);
  if (!theme) return null;
  const tokens = isDark ? theme.dark : theme.light;
  const primary = tokens.primary?.trim();
  const contrast = tokens.primaryForeground?.trim();
  if (!primary || !contrast) return null;
  return {
    theme,
    style: {
      '--blog-accent': primary,
      // Darken for the "strong" role (active chip bg / hovers). color-mix keeps
      // us from having to parse the token's color space (oklch/hsl/hex).
      '--blog-accent-strong': `color-mix(in srgb, ${primary} 82%, black)`,
      '--blog-accent-contrast': contrast,
      '--blog-chip-fg': primary,
    },
  };
}

// ── Hooks ───────────────────────────────────────────────────────────────────

/** True when the app is currently rendering dark (class on <html>). Reactive. */
function useResolvedDark(): boolean {
  const [dark, setDark] = useState(
    () => typeof document !== 'undefined' && document.documentElement.classList.contains('dark'),
  );
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const el = document.documentElement;
    const update = () => setDark(el.classList.contains('dark'));
    update();
    const observer = new MutationObserver(update);
    observer.observe(el, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);
  return dark;
}

/** Warm document scrollbar for the mounted blog feed page (hub/tag/author). */
export function useBlogWindowScrollbar(): void {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const el = document.documentElement;
    el.classList.add('blog-scroll');
    return () => el.classList.remove('blog-scroll');
  }, []);
}

export interface MyBlogCounts {
  published: number | null;
  drafts: number | null;
  total: number | null;
}

/** Signed-in author's post counts (fail-soft: nulls when unavailable). */
export function useMyBlogCounts(): MyBlogCounts {
  const { isAuthenticated, clerkLoaded } = useAuth();
  const query = useQuery({
    queryKey: ['blog', 'my', 'counts'],
    // limit=1 — we only consume the `counts` sibling, not the row array.
    queryFn: () => listOwnBlogPosts(null, 1),
    enabled: clerkLoaded && isAuthenticated,
    staleTime: 60_000,
    retry: false,
  });
  const counts = query.data?.counts ?? null;
  return {
    published: counts ? counts.published : null,
    drafts: counts ? counts.drafts : null,
    total: counts ? counts.total : null,
  };
}

interface ProfileResponse {
  success: true;
  profile: MeProfile;
}

export interface UserBlogAccent {
  /** CSS-var overrides to spread onto the hub root, or null for warm default. */
  style: Record<string, string> | null;
  /** The resolved theme name (for an optional label), or null. */
  themeName: string | null;
}

/**
 * Per-user blog theme accent for the hub. Reads the shared /api/me/profile
 * cache (signed-in only) and feature-detects a blog theme id from its
 * `preferences` bag. Returns warm default (null style) when none is set.
 */
export function useUserBlogAccent(): UserBlogAccent {
  const { getAuthToken, isAuthenticated, clerkLoaded } = useAuth();
  const isDark = useResolvedDark();
  const query = useQuery<MeProfile, Error>({
    // Same key as useMeProfile → shares the settings cache, no duplicate fetch
    // when the profile is already warm.
    queryKey: ME_PROFILE_QUERY_KEY,
    queryFn: async () => {
      const token = await getAuthToken();
      const res = await api.get<ProfileResponse>('/api/me/profile', { token });
      return res.profile;
    },
    enabled: clerkLoaded && isAuthenticated,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
  const resolved = resolveUserBlogAccent(query.data?.preferences, isDark);
  return { style: resolved?.style ?? null, themeName: resolved?.theme.name ?? null };
}

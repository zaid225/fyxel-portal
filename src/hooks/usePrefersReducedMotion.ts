// usePrefersReducedMotion (T-GDRIVE-76).
//
// A tiny reactive wrapper around the OS-level `(prefers-reduced-motion: reduce)`
// media query, built on top of the repo's existing `useMediaQuery` so it picks
// up the same SSR-safe guard + listener cleanup. Returns `true` when the user
// has asked the system to minimise non-essential motion.
//
// Why a named hook instead of inlining `useMediaQuery('(prefers-reduced-motion: reduce)')`:
//   - It's the canonical reduced-motion signal across Drive surfaces (spinners,
//     progress, retry countdowns) — a single import keeps the query string from
//     drifting (a typo in the query silently returns `false` = motion ON).
//   - It reads as intent at the call site (`if (reducedMotion) …`).
//
// Tailwind's `motion-reduce:` variants cover the *declarative* CSS cases
// (transitions, keyframe animations) without JS — prefer those in className.
// Use THIS hook only when motion is driven imperatively in JS (e.g. choosing
// `behavior: 'auto'` vs `'smooth'`, or gating a JS-driven interval/animation).

import { useMediaQuery } from '@/hooks/useMediaQuery';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** True when the user prefers reduced motion (SSR-safe; reactive to changes). */
export function usePrefersReducedMotion(): boolean {
  return useMediaQuery(REDUCED_MOTION_QUERY);
}

// Shared identity-color util — the ONE source of the deterministic tint used by
// every INITIALS/monogram avatar fallback across the app (the header user chip,
// the blog author page, blog comments, and the blog-writer preview). Given any
// stable seed — a display name, username, or email — it returns a solid HSL
// fill so every generated identity disc reads as one family instead of the
// grab-bag of one-off colors these surfaces used before.
//
// Real photos always win; this is only for the fallback disc. Pair the fill with
// `text-white font-semibold` on the element.
//
// Lightness is fixed at 30% on purpose. White initials on `hsl(h 60% 30%)` clear
// WCAG AA (~4.5:1) across the entire hue wheel; a lighter 40% fill drops the
// bright yellow-green band (h ≈ 60–130) to ~2.9:1 and fails even the 3:1
// large-text bar. Do not raise the lightness without re-checking white-on-fill
// contrast for that band.

/** FNV-1a hash → stable non-negative int (deterministic per seed). */
export function hashSeed(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * A deterministic solid fill for an identity disc (avatar / monogram) keyed off
 * a stable seed. Hue is the only variable; saturation (60%) and lightness (30%)
 * are held constant so the discs read as one system and keep WHITE initials
 * legible in both light and dark themes. Returns an inline-style object so it
 * can be spread onto any element (`style={identityColor(name)}`).
 */
export function identityColor(seed: string): { backgroundColor: string } {
  const h = hashSeed(seed || 'fyxel') % 360;
  return { backgroundColor: `hsl(${h} 60% 30%)` };
}

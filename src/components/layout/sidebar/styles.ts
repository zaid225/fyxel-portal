// Shared sidebar row / chrome class fragments (sidebar PRD §6 — design bar).
//
// Centralizing these keeps every interactive row in the sidebar visually
// identical (height, radius, hover, focus ring, motion) so the nav reads as
// one cohesive surface. Density ~4: tight padding, hairline borders, no
// glows. Touch targets reach ≥44px on mobile via `min-h-11 md:min-h-0`.

/** Custom premium easing for hover/color/transform (GPU-safe properties). */
export const EASE = '[transition-timing-function:cubic-bezier(0.16,1,0.3,1)]';

/** Base row: layout + sizing + focus + motion. Shared by every row type. */
export const ROW_BASE =
  'group/row flex items-center gap-2 rounded-md px-2 py-1.5 text-sm min-h-11 md:min-h-0 ' +
  'transition-[background-color,color,transform] duration-150 ' +
  EASE +
  ' motion-reduce:transition-none ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-offset-0';

/** Idle (non-active) interactive row appearance. */
export const ROW_IDLE =
  'text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground';

/** Active row appearance (current route). */
export const ROW_ACTIVE = 'bg-sidebar-accent text-sidebar-accent-foreground font-medium';

/** Inert / coming-soon row appearance. */
export const ROW_INERT =
  'text-sidebar-foreground opacity-60 cursor-not-allowed select-none pointer-events-none';

/** Section header (uppercase eyebrow). */
export const SECTION_HEADER =
  'px-2 mb-1 text-xs font-medium uppercase tracking-wider text-sidebar-foreground/60';

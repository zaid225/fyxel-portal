// Clerk appearance bridge (T-PROF-AUG-02).
//
// Single source of truth for Clerk widget styling. Used by:
//   - `src/providers/ClerkProvider.tsx`     (global wrapper for SignIn / SignUp / etc.)
//
// Note: the former `<UserProfile>` embeds in Account.tsx (Identity tab) and
// MfaSection.tsx (MFA enrolment) were replaced by fully-custom, token-themed
// surfaces (<IdentitySection> / <TotpEnrollDialog>), so they no longer consume
// this config — only the remaining Clerk auth widgets do.
//
// Design notes
// ────────────
// Clerk's `appearance.variables` accepts any valid CSS value — including
// `var(--token)` references. The browser resolves the var at paint time
// against whatever value is currently set on `<html>`, so:
//
//   1. Mode toggle (light ↔ dark) re-paints Clerk automatically — both
//      mode-scoped blocks in `index.css` rewrite the same `--primary` /
//      `--background` / etc. names.
//   2. tweakcn theme switching (`useThemeStore.setTheme(...)` →
//      `clearAppliedThemeVars()` + `applyTheme(...)`) also re-paints Clerk
//      because the inline `<html style="--primary: …">` values change.
//
// In short: we don't need a React subscription to `useThemeStore` from
// Clerk's side. The CSS-var passthrough is reactive by construction.
//
// PRD-10 §15.3 calls for `<UserProfile appearance={{ baseTheme: tweakcnAppearance, … }} />`
// where `tweakcnAppearance` is "the active theme". Since our theming layer
// emits CSS custom properties (not a Clerk-themes-package object), the
// concrete shape is `{ variables, elements }` — no `baseTheme` field. The
// `@clerk/themes` package isn't installed (and shouldn't be — it duplicates
// our tweakcn token system).
//
// Element-level classNames use Tailwind utilities backed by tweakcn tokens
// (e.g. `text-foreground`, `border-border`). These are arbitrary class names
// Clerk concatenates onto its internal DOM, so any Tailwind utility works.

import type { ComponentProps } from 'react';
import type { ClerkProvider, UserProfile } from '@clerk/clerk-react';

// `Appearance` isn't re-exported as a named type from `@clerk/clerk-react`'s
// public surface in v5 — but every component that consumes it accepts the
// same structural shape via its `appearance` prop. Deriving the type from
// `<ClerkProvider>` (which we use globally) AND intersecting with
// `<UserProfile>` (the more-restrictive consumer) catches the lowest-common
// denominator without reaching into the `dist/` tree.
export type ClerkAppearance = NonNullable<
  ComponentProps<typeof ClerkProvider>['appearance']
> &
  NonNullable<ComponentProps<typeof UserProfile>['appearance']>;

/**
 * Variables consumed by Clerk's internal SCSS. Each value is a `var(--token)`
 * reference into the tweakcn CSS custom-property pool (see `src/index.css`).
 *
 * `colorPrimary`         — buttons, focus rings, links
 * `colorBackground`      — card surface (matches Tailwind `bg-background`)
 * `colorText`            — body text
 * `colorTextSecondary`   — muted labels / hints
 * `colorInputBackground` — input field surface
 * `colorInputText`       — value typed inside inputs
 * `colorDanger`          — destructive actions ("Remove email", "Disconnect")
 * `colorSuccess`         — confirmation banners
 * `colorNeutral`         — borders / dividers
 * `borderRadius`         — matches `--radius` so Clerk inputs/buttons align
 *                          visually with shadcn components on the same page
 *
 * `fontFamily` is intentionally NOT set — Clerk defaults to `inherit`,
 * which picks up the document's `--font-sans` already declared via the
 * `@theme inline` block. Setting it here would lock in a literal value
 * and ignore tweakcn theme-level font overrides.
 */
const variables = {
  colorPrimary: 'var(--primary)',
  colorBackground: 'var(--background)',
  colorText: 'var(--foreground)',
  colorTextSecondary: 'var(--muted-foreground)',
  colorInputBackground: 'var(--input, var(--background))',
  colorInputText: 'var(--foreground)',
  colorDanger: 'var(--destructive)',
  colorSuccess: 'var(--primary)',
  colorNeutral: 'var(--border)',
  borderRadius: 'var(--radius, 0.5rem)',
} as const;

/**
 * Element-level class overrides. Keys are Clerk's stable element IDs
 * (see https://clerk.com/docs/customization/overview#element-styles).
 *
 * We deliberately do NOT override structural sizing (widths, paddings,
 * grid columns) — only colour-bearing surfaces. Letting Clerk own layout
 * means a future Clerk redesign won't break Nexvert chrome.
 */
const elements = {
  // Outer surface
  rootBox: 'w-full',
  card: 'shadow-none border border-border bg-background',
  cardBox: 'shadow-none',
  // Header
  headerTitle: 'text-foreground',
  headerSubtitle: 'text-muted-foreground',
  // Profile section headings
  profileSectionTitle: 'text-foreground border-border',
  profileSectionTitleText: 'text-foreground',
  profileSectionContent: 'text-foreground',
  profileSectionPrimaryButton: 'text-primary hover:text-primary/80',
  // Form fields
  formFieldLabel: 'text-foreground',
  formFieldInput: 'bg-input border-border text-foreground',
  formFieldHintText: 'text-muted-foreground',
  formFieldErrorText: 'text-destructive',
  formFieldSuccessText: 'text-primary',
  formButtonPrimary:
    'bg-primary text-primary-foreground hover:bg-primary/90 focus-visible:ring-ring',
  formButtonReset: 'text-muted-foreground hover:text-foreground',
  // Identity preview ("you're signed in as …")
  identityPreviewText: 'text-foreground',
  identityPreviewEditButton: 'text-primary hover:text-primary/80',
  // Navbar / nav links (inside <UserProfile /> sidebar)
  navbar: 'bg-background border-border',
  navbarButton:
    'text-foreground hover:text-foreground hover:bg-accent data-[active=true]:bg-accent',
  navbarButtonIcon: 'text-muted-foreground',
  // OAuth provider buttons
  socialButtonsBlockButton:
    'border-border hover:bg-accent text-foreground',
  socialButtonsBlockButtonText: 'text-foreground',
  // Modal (e.g. confirm-disconnect, change-password)
  modalContent: 'bg-background border border-border',
  modalCloseButton: 'text-muted-foreground hover:text-foreground',
  // Action menus
  menuButton: 'text-foreground hover:bg-accent',
  menuList: 'bg-background border border-border',
  menuItem: 'text-foreground hover:bg-accent',
  // Footer (the "Secured by Clerk" strip)
  footer: 'bg-background text-muted-foreground',
  footerActionLink: 'text-primary hover:text-primary/80',
  // Avatar
  avatarBox: 'border border-border',
  // Badges (e.g. "Primary" on the primary email row)
  badge: 'bg-secondary text-secondary-foreground border-border',
} as const;

/**
 * Canonical Clerk appearance object. Both ClerkProvider (global wrapper)
 * and inline embeds (`<UserProfile />` in /settings/account) consume this
 * — keeping the look uniform across signed-out flows AND signed-in surface.
 */
export const clerkAppearance: ClerkAppearance = {
  variables,
  elements,
};

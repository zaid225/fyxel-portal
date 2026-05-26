// Centralised selectors for the Header UserMenu E2E specs.
// Keeping these here means a header refactor (e.g., new icon, new aria-label)
// touches one file instead of three spec files. Every selector is tied to a
// PRD-14 contract surface (aria-label / role / data-testid) — NOT to incidental
// markup like wrapper class names.

import type { Locator, Page } from '@playwright/test';

/**
 * The trigger avatar button. Both the desktop dropdown trigger and the mobile
 * sheet trigger use the same `aria-label="Account menu"` (PRD-14 §6.1 / §6.3).
 * The unverified-email variant flips to "Account menu, email not verified"
 * (T-HDR-11) — match both with a startsWith.
 */
export function userMenuTrigger(page: Page): Locator {
  return page.getByRole('button', { name: /^Account menu/ });
}

/**
 * The opened dropdown content. shadcn's `<DropdownMenuContent>` forwards to
 * Radix's `<DropdownMenu.Content>`, which renders `role="menu"`. Scoped to
 * the document root because the content portals to <body>, OUTSIDE the
 * header's DOM subtree.
 */
export function dropdownContent(page: Page): Locator {
  return page.getByRole('menu');
}

/**
 * The opened mobile sheet content. shadcn's `<SheetContent>` renders
 * `role="dialog"` and labels itself via the visually-hidden `<SheetTitle>`
 * ("Account menu"). Scoped to the document root for the same portal reason.
 */
export function sheetContent(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Account menu' });
}

/**
 * A menu item by visible label inside the opened dropdown OR sheet. We match
 * inside the trigger's portal so anonymous-route navigation elements (footer
 * links etc.) that happen to share a label can't pollute the lookup.
 */
export function menuItem(container: Locator, label: string | RegExp): Locator {
  // Dropdown items use role=menuitem; SheetClose-wrapped links inside the
  // sheet are plain `<a>` (role=link). Match either so the same helper works
  // across both variants — getByRole returns the first hit either way.
  return container.getByRole('menuitem', { name: label }).or(
    container.getByRole('link', { name: label }),
  );
}

/**
 * SignedOut CTA cluster — keyed on data-testid because the inner buttons swap
 * variants by route (PRD-14 §6.4), so role + name alone wouldn't disambiguate
 * the cluster from any standalone "Sign in" link elsewhere on the page.
 */
export function signedOutCtas(page: Page): Locator {
  return page.getByTestId('signed-out-ctas');
}

/**
 * Sign in / Sign up buttons inside the cluster. Match by aria-label (set on
 * the inner Link element) rather than visible text so styling variants don't
 * affect the lookup.
 */
export function signInCta(page: Page): Locator {
  return signedOutCtas(page).getByRole('link', { name: 'Sign in to your account' });
}

export function signUpCta(page: Page): Locator {
  return signedOutCtas(page).getByRole('link', { name: 'Create a new account' });
}

/**
 * Canonical destinations for each user-menu item — exported as a single object
 * so a spec can assert `expect.poll(() => page.url()).toContain(DESTINATIONS.profile)`
 * without duplicating string literals. Mirrors the `to=` props in
 * `UserMenuItems.tsx` / `MobileUserMenu.tsx`.
 */
export const DESTINATIONS = {
  profile: '/settings/profile',
  billing: '/settings/billing',
  sessionsSecurity: '/settings/security',
  admin: '/admin',
  signOut: '/login',
} as const;

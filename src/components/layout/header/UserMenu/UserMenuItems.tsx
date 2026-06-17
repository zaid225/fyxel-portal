// UserMenuItems — the navigational item list inside the profile dropdown.
// PRD-14 §6.2 + §13.
//
// T-HDR-03: Renders the canonical 8-item list with PRD §6.2's
// hide-when-unavailable rules. The list is grouped by separators that
// match the ASCII layout in the PRD:
//
//   ┌─ header (UserMenuHeader, owned by T-HDR-02) ──┐
//   ├── Profile                  (always)
//   ├── Billing                  (hasPermission(BILLING_VIEW))
//   ├── Sessions & security      (always)
//   ├── Notifications            (HIDDEN — PRD-19 not shipped)
//   ├─ separator ─
//   │   📂 Personal (✓)          ← T-HDR-04 (WorkspaceSwitcher MVP)
//   │   Multi-workspace coming soon
//   ├─ separator ─
//   │   🎨 Theme  [ThemeSwitcher button]   ← T-HDR-05 (ThemeInlineGroup)
//   │   🌓 Mode   [ModeToggle button]
//   ├─ separator ─
//   ├── Admin panel              (hasSystemRole)
//   ├─ separator ─
//   ├── Help & docs              (HIDDEN — PRD-21 not shipped)
//   ├── What's new               (HIDDEN — PRD-19 not shipped)
//   ├─ separator ─
//   └── Sign out                 (always)
//
// "Items always present" per PRD-14 §6.2: Profile, Sessions & security,
// Sign out. The separators between empty groups collapse: we only render
// a <DropdownMenuSeparator /> after a group that actually rendered an item,
// so a free user with no system role sees Profile / Sessions & security
// / Workspace / Sign out with three separators, not five.
//
// Hide-when-unavailable rules (PRD-14 §6.2 "Items hide if not applicable"):
//   - Billing: hasPermission(BILLING_VIEW). PRD-07 not yet shipped, but the
//     guard is keyed off the permission key (already in permissions.ts) so
//     once a role grants BILLING_VIEW the item appears with zero code change.
//   - Switch workspace: in MVP renders the always-present `<WorkspaceSwitcher>`
//     placeholder (single "Personal · ✓" line + faded "Multi-workspace coming
//     soon" label) per PRD-14 §6.2 carve-out. PRD-16 (Phase 4 / orgs) will
//     swap the placeholder for a real submenu without touching this file.
//   - Admin panel: hasSystemRole. Non-admins never see it.
//   - Notifications: hidden until PRD-19 ships (linked to ROADMAP in PRD).
//   - What's new: hidden until PRD-19 ships.
//   - Help & docs: hidden until PRD-21 ships (PRD lists "→ /help (when
//     PRD-21 ships)" — same treatment as Notifications / What's new).
//
// Telemetry: T-HDR-13 wires `header.profile_menu.item_clicked` per PRD-14 §12.
// Each `<DropdownMenuItem>` receives an `onSelect` (Radix's activation hook —
// fires for both pointer and keyboard activation) that calls
// `telemetry.profileMenuItemClicked({ item_id, viewport: 'desktop' })`. The
// `item_id` enum lives in `src/lib/telemetry.ts` as `HeaderMenuItemId` so
// the dashboards can rely on a stable string-literal set. Sign-out uses
// `onClick` instead of `onSelect` because the existing handler is `onClick`
// — wrapping it in `onSelect` would double-fire (Radix calls both for items
// without `asChild`). Item rows that use `asChild` + `<Link>` rely on
// `onSelect` because the inner Link's click bubbles up through Radix.
//
// Admin repo deferral: this task's master-prd.json scope is "app+admin", but
// nexvert-admin/src/components/layout/ currently has no Header.tsx / UserMenu
// tree (same situation as T-HDR-01 / T-HDR-02). The admin Header will be
// built in a follow-up; when it lands the §13 sub-tree should be created
// from day one rather than re-refactored.

import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  CreditCard,
  ExternalLink,
  Flag,
  LogOut,
  Megaphone,
  Palette,
  Settings as SettingsIcon,
  Shield,
  ShieldCheck,
  User as UserIcon,
} from 'lucide-react';
import { useClerk } from '@clerk/clerk-react';
import { toast } from 'sonner';
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import { useAuth } from '@/hooks/useAuth';
import { usePermissions } from '@/hooks/usePermissions';
import { useEmailVerification } from '@/hooks/useEmailVerification';
import { PERMISSIONS } from '@/lib/permissions';
import { telemetry, type HeaderMenuItemId } from '@/lib/telemetry';
import { WorkspaceSwitcher } from './WorkspaceSwitcher';
import { ThemeInlineGroup } from './ThemeInlineGroup';

// Feature flags for items whose owning PRD has not yet shipped. Flipping
// any of these to `true` re-exposes the corresponding item without any
// other code change. T-HDR-13 (telemetry) will keep these as the gating
// surface; PRD-30 (feature-flags) will hoist them into a real flag system
// once that lands (Batch 03 launch readiness).
const SHOW_NOTIFICATIONS = false; // gated on PRD-19
const SHOW_WHATS_NEW = false; // gated on PRD-19
const SHOW_HELP = false; // gated on PRD-21

export function UserMenuItems() {
  const navigate = useNavigate();
  const location = useLocation();
  const { signOut } = useClerk();
  const { logout } = useAuth();
  const { hasPermission, hasSystemRole } = usePermissions();
  const { isUnverified } = useEmailVerification();

  const handleLogout = async () => {
    // PRD-14 §12 row 2 — fire the click BEFORE the network call so the event
    // is captured even if signOut throws (e.g., Clerk network blip).
    telemetry.profileMenuItemClicked({ item_id: 'signout', viewport: 'desktop' });
    try {
      await logout();
      await signOut();
      toast.success('Signed out');
      navigate('/login');
    } catch (err) {
      console.error('Logout error:', err);
      toast.error('Failed to sign out');
    }
  };

  // Per-item telemetry helper. Radix's `onSelect` fires for both pointer and
  // keyboard activation (Enter / Space), so we use it as the single hook
  // point for items that wrap a `<Link>` via `asChild` — the Link still
  // navigates because `onSelect` does not call preventDefault.
  const trackItem = (item_id: HeaderMenuItemId) =>
    telemetry.profileMenuItemClicked({ item_id, viewport: 'desktop' });

  // Visibility flags computed once so we can decide whether each separator
  // collapses. A separator is rendered only AFTER a group that produced at
  // least one item; otherwise the dropdown shows two adjacent dividers,
  // which Radix doesn't auto-collapse.
  const showBilling = hasPermission(PERMISSIONS.BILLING_VIEW);
  // The admin console is a SEPARATE deployed app (nexvert-admin), not a route
  // in this SPA — there is no in-portal `/admin`. So the shortcut is an
  // EXTERNAL link to the admin origin, shown only to system-role users AND only
  // when the admin URL is configured (`VITE_ADMIN_URL`). On a normal deployment
  // with no admin URL set, the item is hidden entirely — no admin UI leaks into
  // the portal, and there's no dead in-SPA `/admin` link.
  const adminUrl = (import.meta.env.VITE_ADMIN_URL as string | undefined)?.trim() || '';
  const showAdminPanel = hasSystemRole && adminUrl.length > 0;
  const showProfileGroup = true; // Profile + Sessions & security always present
  const showSecondaryGroup = SHOW_HELP || SHOW_WHATS_NEW;

  // T-HDR-11 — unverified-email alert row. PRD-14 §6.1 + §6.2.
  // Renders at the TOP of the items list (above Profile) so the user lands
  // on the corrective action immediately after the status dot draws their
  // attention. Routes to `/verify-email-required?next=<current path>` —
  // identical contract to <VerifiedEmailGate> so the user returns to
  // whichever page they were on after verifying (PRD-13 §7.2 deep-link
  // preservation). The trailing <DropdownMenuSeparator /> visually splits
  // the alert from the primary-account group when present; both collapse
  // together when the email is already verified.
  const verifyEmailHref = `/verify-email-required?next=${encodeURIComponent(
    location.pathname + location.search,
  )}`;

  return (
    <>
      {isUnverified && (
        <>
          <DropdownMenuItem asChild onSelect={() => trackItem('verify_email')}>
            <Link
              to={verifyEmailHref}
              className="text-amber-700 focus:text-amber-700 dark:text-amber-400 dark:focus:text-amber-400"
            >
              <AlertTriangle className="mr-2 h-4 w-4" aria-hidden="true" />
              Verify your email
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      )}

      {/* Group 1 — primary account: Profile / Preferences / Settings / My reports / Billing /
          Sessions & security / Notifications. Order set by user request 2026-06-02 — Profile
          first (identity), Preferences (theme/density/language), Settings (Clerk account),
          My reports (PRD-16 own-reports), then Billing + security. */}
      <DropdownMenuItem asChild onSelect={() => trackItem('profile')}>
        <Link to="/settings/profile">
          <UserIcon className="mr-2 h-4 w-4" aria-hidden="true" />
          Profile
        </Link>
      </DropdownMenuItem>

      <DropdownMenuItem asChild onSelect={() => trackItem('preferences')}>
        <Link to="/settings/preferences">
          <Palette className="mr-2 h-4 w-4" aria-hidden="true" />
          Preferences
        </Link>
      </DropdownMenuItem>

      <DropdownMenuItem asChild onSelect={() => trackItem('settings')}>
        <Link to="/settings/account">
          <SettingsIcon className="mr-2 h-4 w-4" aria-hidden="true" />
          Settings
        </Link>
      </DropdownMenuItem>

      <DropdownMenuItem asChild onSelect={() => trackItem('my_reports')}>
        <Link to="/reports">
          <Flag className="mr-2 h-4 w-4" aria-hidden="true" />
          My reports
        </Link>
      </DropdownMenuItem>

      {showBilling && (
        <DropdownMenuItem asChild onSelect={() => trackItem('billing')}>
          <Link to="/settings/billing">
            <CreditCard className="mr-2 h-4 w-4" aria-hidden="true" />
            Billing
          </Link>
        </DropdownMenuItem>
      )}

      <DropdownMenuItem asChild onSelect={() => trackItem('sessions_security')}>
        <Link to="/settings/security">
          <Shield className="mr-2 h-4 w-4" aria-hidden="true" />
          Sessions &amp; security
        </Link>
      </DropdownMenuItem>

      {SHOW_NOTIFICATIONS && (
        <DropdownMenuItem asChild onSelect={() => trackItem('notifications')}>
          <Link to="/settings/notifications">
            <Bell className="mr-2 h-4 w-4" aria-hidden="true" />
            Notifications
          </Link>
        </DropdownMenuItem>
      )}

      {/* Workspace section — T-HDR-04 wired the MVP placeholder.
          `<WorkspaceSwitcher>` always renders for signed-in users in MVP
          (single "Personal · ✓" line + faded "Multi-workspace coming soon"
          label per PRD-14 §6.2). The separator above splits it from the
          primary-account cluster per the §6.2 ASCII sketch. PRD-16 will
          swap the component's body for a real submenu without changing
          this slot. */}
      <DropdownMenuSeparator />
      <WorkspaceSwitcher />

      {/* Theme + Mode rows (T-HDR-05). Composed from the existing
          <ThemeSwitcher> and <ModeToggle> components per PRD-14 §6.2
          "(reuse existing components)". Separator above splits the
          workspace section from the appearance controls. See
          `./ThemeInlineGroup.tsx` for the row-layout rationale and the
          nested-dropdown close-behaviour note (PRD §16 OQ-6). */}
      <DropdownMenuSeparator />
      <ThemeInlineGroup />

      {showAdminPanel && (
        <>
          {showProfileGroup && <DropdownMenuSeparator />}
          <DropdownMenuItem asChild onSelect={() => trackItem('admin')}>
            <a href={adminUrl} target="_blank" rel="noopener noreferrer">
              <ShieldCheck className="mr-2 h-4 w-4" aria-hidden="true" />
              Admin panel
              <ExternalLink className="ml-auto h-3.5 w-3.5 opacity-60" aria-hidden="true" />
            </a>
          </DropdownMenuItem>
        </>
      )}

      {showSecondaryGroup && (
        <>
          <DropdownMenuSeparator />
          {SHOW_HELP && (
            <DropdownMenuItem asChild onSelect={() => trackItem('help')}>
              <Link to="/help">
                <ExternalLink className="mr-2 h-4 w-4" aria-hidden="true" />
                Help &amp; docs
              </Link>
            </DropdownMenuItem>
          )}
          {SHOW_WHATS_NEW && (
            <DropdownMenuItem asChild onSelect={() => trackItem('whats_new')}>
              <Link to="/changelog">
                <Megaphone className="mr-2 h-4 w-4" aria-hidden="true" />
                What&apos;s new
              </Link>
            </DropdownMenuItem>
          )}
        </>
      )}

      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={handleLogout}>
        <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
        Sign out
      </DropdownMenuItem>
    </>
  );
}

// MobileUserMenu — the mobile sheet variant of the profile menu.
// PRD-14 §6.3 + §13 + §14 T-HDR-08.
//
// On viewports ≤ 768 px we replace the desktop popover (`./index.tsx`) with a
// right-side <Sheet> per the PRD §6.3 ASCII sketch:
//
//   ┌──────────────────────────────────────────┐
//   │ [Avatar XL]                              │
//   │ Ada Lovelace                             │
//   │ ada@example.com                          │
//   │ Personal · Free plan                     │
//   ├──────────────────────────────────────────┤
//   │ 🔔 Notifications     (collapsed-from-header)
//   │ 🔍 Search            (collapsed-from-header — PRD-pending)
//   ├──────────────────────────────────────────┤
//   │ 👤 Profile                               │
//   │ 💳 Billing           (BILLING_VIEW)
//   │ 🔐 Sessions & security                   │
//   ├──────────────────────────────────────────┤
//   │ 📂 Personal · Multi-workspace coming soon │
//   ├──────────────────────────────────────────┤
//   │ 🎨 Theme   [ThemeSwitcher]               │
//   │ 🌓 Mode    [ModeToggle]                  │
//   ├──────────────────────────────────────────┤
//   │ ⚙️  Admin panel       (hasSystemRole)
//   ├──────────────────────────────────────────┤
//   │ [          Sign out          ]            │  ← full-width button
//   └──────────────────────────────────────────┘
//
// Why a parallel component instead of reusing `UserMenuItems`
// -----------------------------------------------------------
// `UserMenuItems`, `UserMenuHeader`, `WorkspaceSwitcher`, and `ThemeInlineGroup`
// all rely on `<DropdownMenuItem>` / `<DropdownMenuLabel>` — Radix primitives
// that require a parent `<DropdownMenu>` provider for focus management,
// keyboard nav, and roving tabindex. Rendering them inside `<Sheet>` would
// either silently no-op (no focus trap) or produce console warnings about
// missing context. Per PRD §11 the mobile sheet has its OWN a11y contract
// (shadcn `<Sheet>` ships focus trap + swipe-close + close-on-overlay-tap),
// so the cleanest decoupling is a sibling component that renders the same
// content shape with sheet-native primitives. Visual rhythm stays consistent
// because both variants source from the same Tailwind/theme tokens.
//
// Why a SheetClose wrapper around each Link
// -----------------------------------------
// Radix's `<SheetClose>` forwards its onClick to its child and calls the
// sheet's close handler — so clicking a menu link both navigates and
// dismisses the sheet in a single user gesture (matches the desktop dropdown
// which auto-closes on item activation via Radix's default).
//
// Sign-out styling note
// ---------------------
// PRD §7: "Sign-out destructive styling | Plain on desktop (no red),
// full-width button on mobile | Sign-out is normal-frequency; not 'dangerous'
// — don't over-warn". We use `variant="outline"` + `w-full` on mobile to
// stay full-width and visually distinct from menu items, without applying
// destructive red. The `SheetClose asChild` wrapper is the
// `e.stopPropagation`-free way to dismiss the sheet AFTER `handleLogout`
// settles (the logout flow itself triggers a `navigate('/login')`).
//
// Avatar-data source
// ------------------
// Same dual-source contract as `UserMenuHeader`: Zustand `User` for
// first/last/email, Clerk `useUser().imageUrl` for the avatar pixels.
// Kept inline (rather than reusing `<UserMenuHeader>`) because §6.3 wants
// a LARGER avatar block (h-16 w-16 vs. h-10 w-10 desktop) and we don't want
// to add a `size` prop to `UserMenuHeader` just for this one consumer.

import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  Bell,
  Check,
  CreditCard,
  ExternalLink,
  Flag,
  FolderOpen,
  LogOut,
  Megaphone,
  Moon,
  Palette,
  Settings as SettingsIcon,
  Shield,
  ShieldCheck,
  Sun,
  User as UserIcon,
} from 'lucide-react';
import { useClerk, useUser } from '@clerk/clerk-react';
import { toast } from 'sonner';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Separator } from '@/components/ui/separator';
import { ThemeSwitcher } from '@/components/theme/ThemeSwitcher';
import { ModeToggle } from '@/components/theme/ModeToggle';
import { useAuth } from '@/hooks/useAuth';
import { usePermissions } from '@/hooks/usePermissions';
import { usePlan } from '@/hooks/usePlan';
import { useEmailVerification } from '@/hooks/useEmailVerification';
import { useAuthStore } from '@/stores/authStore';
import { useThemeStore } from '@/stores/themeStore';
import { PERMISSIONS } from '@/lib/permissions';
import { telemetry, type HeaderMenuItemId } from '@/lib/telemetry';
import { cn } from '@/lib/utils';
import { getInitials, type UserMenuUser } from './userMenu.types';

// Feature flags mirror `UserMenuItems` so the desktop dropdown and the mobile
// sheet expose the same set of in-flight items. Flipping any of these to true
// re-exposes the corresponding row in BOTH variants — keep them in sync.
const SHOW_NOTIFICATIONS = false; // gated on PRD-19
const SHOW_SEARCH = false; // gated on the PRD-pending HeaderSearch
const SHOW_WHATS_NEW = false; // gated on PRD-19
const SHOW_HELP = false; // gated on PRD-21

const WORKSPACE_NAME_MVP = 'Personal';
// Plan name flows from `usePlan()` (T-HDR-10) — see the same hook used by
// UserMenuHeader / PlanBadge so the chip (desktop only) and this workspace
// line stay in lockstep.

interface MobileUserMenuProps {
  user: UserMenuUser;
}

function getDisplayName(first?: string, last?: string): string {
  const composed = `${first ?? ''} ${last ?? ''}`.trim();
  return composed || 'Account';
}

export function MobileUserMenu({ user }: MobileUserMenuProps) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const { signOut } = useClerk();
  const { user: clerkUser } = useUser();
  const { logout } = useAuth();
  const { hasPermission, hasSystemRole } = usePermissions();
  const { isUnverified } = useEmailVerification();
  const mode = useThemeStore((s) => s.mode);
  // T-HDR-09 / PRD-14 §8 row 3 — shimmer ring during the post-sign-in
  // pre-`/api/me` window. The TRIGGER avatar pulses; the larger XL avatar
  // inside the sheet body intentionally does NOT (per §10 "Mobile: avatar
  // tapped during pending /api/me" — the in-sheet treatment is the existing
  // skeleton state for the items list, which is handled by hide-when-unavailable
  // gating + a follow-up task. See the inline note in the avatar XL block).
  const hasSyncAttempted = useAuthStore((s) => s.hasSyncAttempted);
  const pendingSync = !hasSyncAttempted;
  const { name: planName, isLoaded: planLoaded } = usePlan();

  const imageUrl = clerkUser?.imageUrl;
  const name = getDisplayName(user.firstName, user.lastName);
  const initials = getInitials(user.firstName, user.lastName, user.email);
  // Until the plan resolves, show only the workspace — never the 'Free' default
  // (which would flash before the real plan lands).
  const workspaceAndPlan = planLoaded
    ? `${WORKSPACE_NAME_MVP} · ${planName} plan`
    : WORKSPACE_NAME_MVP;

  const showBilling = hasPermission(PERMISSIONS.BILLING_VIEW);
  // Admin console is a SEPARATE app (nexvert-admin), not an in-portal route.
  // External link, shown only to system-role users when VITE_ADMIN_URL is set;
  // otherwise hidden entirely (no admin UI leaks into the portal). Mirrors
  // UserMenuItems (desktop).
  const adminUrl = (import.meta.env.VITE_ADMIN_URL as string | undefined)?.trim() || '';
  const showAdminPanel = hasSystemRole && adminUrl.length > 0;
  const showCollapsedHeaderGroup = SHOW_NOTIFICATIONS || SHOW_SEARCH;
  const showSecondaryGroup = SHOW_HELP || SHOW_WHATS_NEW;

  // T-HDR-11 — deep-link preservation through the verify-email flow (same
  // contract used by VerifiedEmailGate.tsx). The mobile alert row routes
  // through `/verify-email-required?next=<current path>` so the user lands
  // back on the page they came from after attemptVerification succeeds.
  const verifyEmailHref = `/verify-email-required?next=${encodeURIComponent(
    location.pathname + location.search,
  )}`;

  const handleLogout = async () => {
    // T-HDR-13 — PRD-14 §12 row 2. Fire BEFORE the network call so the event
    // is captured even if signOut throws.
    telemetry.profileMenuItemClicked({ item_id: 'signout', viewport: 'mobile' });
    setOpen(false);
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

  // T-HDR-13 — PRD-14 §12 row 1. Fire `header.profile_menu.opened` on the
  // closed→open transition only. The mobile sheet shares the same event name
  // as the desktop dropdown; the `viewport` prop is what dashboards split on.
  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen) {
      telemetry.profileMenuOpened({ viewport: 'mobile' });
    }
  };

  // Per-item telemetry helper for the mobile sheet (mirrors the desktop
  // `trackItem` in UserMenuItems). Each `<SheetMenuLink>` receives this as
  // its onActivate prop; the link still navigates because the helper doesn't
  // call preventDefault.
  const trackItem = (item_id: HeaderMenuItemId) =>
    telemetry.profileMenuItemClicked({ item_id, viewport: 'mobile' });

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={
            isUnverified ? 'Account menu, email not verified' : 'Account menu'
          }
          aria-busy={pendingSync || undefined}
          className="rounded-full"
        >
          <span className="relative inline-block">
            <Avatar
              className={cn(
                'h-8 w-8',
                pendingSync && 'animate-pulse ring-2 ring-primary/40 ring-offset-2 ring-offset-background',
              )}
            >
              {imageUrl ? <AvatarImage src={imageUrl} alt={name} /> : null}
              <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
            {isUnverified && (
              <span
                className="absolute -bottom-0.5 -right-0.5 block h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-background"
                aria-hidden="true"
              />
            )}
          </span>
        </Button>
      </SheetTrigger>

      {/* PRD §6.3: 90% width, max 360 px. Override the default p-6 with p-0 so
          each section owns its own padding and the sticky footer can hug the
          bottom edge. flex-col + min-w-0 lets the middle scroll while keeping
          the header + footer fixed. */}
      <SheetContent
        side="right"
        className="flex w-[90vw] max-w-[360px] flex-col gap-0 p-0"
      >
        {/* PRD §11: screen reader announces "Account menu, expanded" on open.
            shadcn's <SheetTitle> sets aria-labelledby on the dialog root via
            Radix; we keep it visually hidden because the avatar XL block
            below already presents the same context visually. */}
        <SheetTitle className="sr-only">Account menu</SheetTitle>

        {/* Avatar XL header block (§6.3) — h-16 vs the dropdown's h-10.
            T-HDR-11 attaches an unverified-email status dot to the bottom-
            right corner. The dot is slightly larger (h-3.5) than the desktop
            trigger's (h-2.5) to match the avatar's XL size; ring-2 ring-popover
            punches the halo against the sheet's content background. */}
        <div className="border-b border-border px-6 pb-5 pt-6">
          <div className="relative mb-3 inline-block">
            <Avatar className="h-16 w-16">
              {imageUrl ? <AvatarImage src={imageUrl} alt={name} /> : null}
              <AvatarFallback className="text-lg">{initials}</AvatarFallback>
            </Avatar>
            {isUnverified && (
              <span
                className="absolute bottom-0.5 right-0.5 block h-3.5 w-3.5 rounded-full bg-amber-500 ring-2 ring-popover"
                role="status"
                aria-label="Email not verified"
              />
            )}
          </div>
          <p className="truncate text-base font-medium leading-tight" title={name}>
            {name}
          </p>
          <p
            className="mt-0.5 truncate text-sm text-muted-foreground leading-tight"
            title={user.email}
          >
            {user.email}
          </p>
          <p className="mt-1.5 truncate text-xs text-muted-foreground leading-tight">
            {workspaceAndPlan}
          </p>
        </div>

        {/* Scrollable middle — let long content (many workspaces in Phase 4,
            verbose theme list, etc.) overflow vertically without breaking the
            sticky sign-out footer. */}
        <div className="flex-1 overflow-y-auto py-2">
          {/* T-HDR-11 — unverified-email alert row. Lives ABOVE every other
              group so it's the first row a user sees after tapping the dotted
              trigger. Mirrors the desktop UserMenuItems row (same `next=`
              deep-link contract); a follow-up Separator keeps the visual
              rhythm matched to the rest of the sheet groups. */}
          {isUnverified && (
            <>
              <div className="py-1">
                <SheetClose asChild>
                  <Link
                    to={verifyEmailHref}
                    onClick={() => trackItem('verify_email')}
                    className="flex items-center gap-2 rounded-sm px-4 py-2.5 text-sm text-amber-700 hover:bg-accent hover:text-amber-700 focus-visible:bg-accent focus-visible:text-amber-700 focus-visible:outline-none dark:text-amber-400 dark:hover:text-amber-400 dark:focus-visible:text-amber-400"
                  >
                    <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                    Verify your email
                  </Link>
                </SheetClose>
              </div>
              <Separator />
            </>
          )}

          {/* Collapsed-from-header items: bell + search live in the sheet on
              mobile because the header has no room for them at 320 px (PRD
              §6.3 rationale). Both gated until their respective PRDs ship. */}
          {showCollapsedHeaderGroup && (
            <>
              <div className="py-1">
                {SHOW_NOTIFICATIONS && (
                  <SheetMenuLink
                    icon={<Bell className="h-4 w-4" aria-hidden="true" />}
                    label="Notifications"
                    to="/notifications"
                    onActivate={() => trackItem('notifications')}
                  />
                )}
                {SHOW_SEARCH && (
                  <SheetMenuLink
                    icon={<ExternalLink className="h-4 w-4" aria-hidden="true" />}
                    label="Search"
                    to="/search"
                  />
                )}
              </div>
              <Separator />
            </>
          )}

          {/* Primary account group — 2026-06-02 user request: surface
              Profile, Preferences, Settings, My reports, Billing here so
              all account destinations are reachable from the avatar
              dropdown (the sidebar Account group was removed in the same
              batch). Mirrors UserMenuItems.tsx desktop ordering. */}
          <div className="py-1">
            <SheetMenuLink
              icon={<UserIcon className="h-4 w-4" aria-hidden="true" />}
              label="Profile"
              to="/settings/profile"
              onActivate={() => trackItem('profile')}
            />
            <SheetMenuLink
              icon={<Palette className="h-4 w-4" aria-hidden="true" />}
              label="Preferences"
              to="/settings/preferences"
              onActivate={() => trackItem('preferences')}
            />
            <SheetMenuLink
              icon={<SettingsIcon className="h-4 w-4" aria-hidden="true" />}
              label="Settings"
              to="/settings/account"
              onActivate={() => trackItem('settings')}
            />
            <SheetMenuLink
              icon={<Flag className="h-4 w-4" aria-hidden="true" />}
              label="My reports"
              to="/reports"
              onActivate={() => trackItem('my_reports')}
            />
            {showBilling && (
              <SheetMenuLink
                icon={<CreditCard className="h-4 w-4" aria-hidden="true" />}
                label="Billing"
                to="/settings/billing"
                onActivate={() => trackItem('billing')}
              />
            )}
            <SheetMenuLink
              icon={<Shield className="h-4 w-4" aria-hidden="true" />}
              label="Sessions & security"
              to="/settings/security"
              onActivate={() => trackItem('sessions_security')}
            />
          </div>

          <Separator />

          {/* Workspace placeholder — non-interactive single line per §6.2 carve-out */}
          <div className="px-4 py-2">
            <div className="flex items-center gap-2 text-sm">
              <FolderOpen
                className="h-4 w-4 text-muted-foreground"
                aria-hidden="true"
              />
              <span className="flex-1 truncate">{WORKSPACE_NAME_MVP}</span>
              <Check
                className="h-4 w-4 text-muted-foreground"
                aria-label="Current workspace"
              />
            </div>
            <p className="ml-6 mt-0.5 text-xs text-muted-foreground/70">
              Multi-workspace coming soon
            </p>
          </div>

          <Separator />

          {/* Theme + Mode rows — reuse the same controls Header chrome uses */}
          <div className="px-4 py-2">
            <div className="flex items-center justify-between gap-2 py-1.5">
              <span className="flex items-center gap-2 text-sm">
                <Palette
                  className="h-4 w-4 text-muted-foreground"
                  aria-hidden="true"
                />
                Theme
              </span>
              <ThemeSwitcher />
            </div>
            <div className="flex items-center justify-between gap-2 py-1.5">
              <span className="flex items-center gap-2 text-sm">
                {mode === 'light' ? (
                  <Sun
                    className="h-4 w-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                ) : (
                  <Moon
                    className="h-4 w-4 text-muted-foreground"
                    aria-hidden="true"
                  />
                )}
                Mode
              </span>
              <ModeToggle />
            </div>
          </div>

          {showAdminPanel && (
            <>
              <Separator />
              <div className="py-1">
                <SheetMenuLink
                  icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
                  label="Admin panel"
                  href={adminUrl}
                  onActivate={() => trackItem('admin')}
                />
              </div>
            </>
          )}

          {showSecondaryGroup && (
            <>
              <Separator />
              <div className="py-1">
                {SHOW_HELP && (
                  <SheetMenuLink
                    icon={<ExternalLink className="h-4 w-4" aria-hidden="true" />}
                    label="Help & docs"
                    to="/help"
                    onActivate={() => trackItem('help')}
                  />
                )}
                {SHOW_WHATS_NEW && (
                  <SheetMenuLink
                    icon={<Megaphone className="h-4 w-4" aria-hidden="true" />}
                    label="What's new"
                    to="/changelog"
                    onActivate={() => trackItem('whats_new')}
                  />
                )}
              </div>
            </>
          )}
        </div>

        {/* Sticky footer — full-width sign-out button per §6.3 / §7. We avoid
            `variant="destructive"` because §7 explicitly says "don't over-warn"
            (sign-out is normal-frequency, not dangerous). `outline` keeps the
            button visually distinct from menu items without applying red. */}
        <div className="border-t border-border p-4">
          <Button
            variant="outline"
            className="w-full"
            onClick={handleLogout}
            aria-label="Sign out of your account"
          >
            <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
            Sign out
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

/**
 * SheetMenuLink — a sheet-context replacement for `<DropdownMenuItem asChild>
 * <Link/></DropdownMenuItem>`. Wraps the row in `<SheetClose asChild>` so a
 * tap both navigates and dismisses the sheet (matches the desktop dropdown's
 * close-on-select behaviour).
 *
 * The row visually mirrors `DropdownMenuItem` (focus ring, hover bg, padding)
 * via shadcn's accent tokens so light/dark/themed builds keep visual rhythm
 * between the two variants.
 *
 * `onActivate` is the T-HDR-13 telemetry hook — it fires on the underlying
 * `<Link>`'s click (which captures both pointer and keyboard Enter / Space
 * activation in modern browsers' default link semantics). The link still
 * navigates because the handler does not call preventDefault.
 */
function SheetMenuLink({
  icon,
  label,
  to,
  href,
  onActivate,
}: {
  icon: React.ReactNode;
  label: string;
  /** Internal route (React Router). Mutually exclusive with `href`. */
  to?: string;
  /** External URL — renders an <a> in a new tab (e.g. the separate admin app). */
  href?: string;
  onActivate?: () => void;
}) {
  const className =
    'flex items-center gap-2 rounded-sm px-4 py-2.5 text-sm hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground focus-visible:outline-none';
  return (
    <SheetClose asChild>
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" onClick={onActivate} className={className}>
          {icon}
          {label}
        </a>
      ) : (
        <Link to={to ?? '#'} onClick={onActivate} className={className}>
          {icon}
          {label}
        </Link>
      )}
    </SheetClose>
  );
}

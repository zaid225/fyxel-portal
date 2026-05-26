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
import { Link, useNavigate } from 'react-router-dom';
import {
  Bell,
  Check,
  CreditCard,
  ExternalLink,
  FolderOpen,
  LogOut,
  Megaphone,
  Moon,
  Palette,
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
import { useAuthStore } from '@/stores/authStore';
import { useThemeStore } from '@/stores/themeStore';
import { PERMISSIONS } from '@/lib/permissions';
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
  const { signOut } = useClerk();
  const { user: clerkUser } = useUser();
  const { logout } = useAuth();
  const { hasPermission, hasSystemRole } = usePermissions();
  const mode = useThemeStore((s) => s.mode);
  // T-HDR-09 / PRD-14 §8 row 3 — shimmer ring during the post-sign-in
  // pre-`/api/me` window. The TRIGGER avatar pulses; the larger XL avatar
  // inside the sheet body intentionally does NOT (per §10 "Mobile: avatar
  // tapped during pending /api/me" — the in-sheet treatment is the existing
  // skeleton state for the items list, which is handled by hide-when-unavailable
  // gating + a follow-up task. See the inline note in the avatar XL block).
  const hasSyncAttempted = useAuthStore((s) => s.hasSyncAttempted);
  const pendingSync = !hasSyncAttempted;
  const { name: planName } = usePlan();

  const imageUrl = clerkUser?.imageUrl;
  const name = getDisplayName(user.firstName, user.lastName);
  const initials = getInitials(user.firstName, user.lastName, user.email);
  const workspaceAndPlan = `${WORKSPACE_NAME_MVP} · ${planName} plan`;

  const showBilling = hasPermission(PERMISSIONS.BILLING_VIEW);
  const showAdminPanel = hasSystemRole;
  const showCollapsedHeaderGroup = SHOW_NOTIFICATIONS || SHOW_SEARCH;
  const showSecondaryGroup = SHOW_HELP || SHOW_WHATS_NEW;

  const handleLogout = async () => {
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

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Account menu"
          aria-busy={pendingSync || undefined}
          className="rounded-full"
        >
          <Avatar
            className={cn(
              'h-8 w-8',
              pendingSync && 'animate-pulse ring-2 ring-primary/40 ring-offset-2 ring-offset-background',
            )}
          >
            {imageUrl ? <AvatarImage src={imageUrl} alt={name} /> : null}
            <AvatarFallback>{initials}</AvatarFallback>
          </Avatar>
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

        {/* Avatar XL header block (§6.3) — h-16 vs the dropdown's h-10. */}
        <div className="border-b border-border px-6 pb-5 pt-6">
          <Avatar className="mb-3 h-16 w-16">
            {imageUrl ? <AvatarImage src={imageUrl} alt={name} /> : null}
            <AvatarFallback className="text-lg">{initials}</AvatarFallback>
          </Avatar>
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

          {/* Primary account group */}
          <div className="py-1">
            <SheetMenuLink
              icon={<UserIcon className="h-4 w-4" aria-hidden="true" />}
              label="Profile"
              to="/settings/profile"
            />
            {showBilling && (
              <SheetMenuLink
                icon={<CreditCard className="h-4 w-4" aria-hidden="true" />}
                label="Billing"
                to="/settings/billing"
              />
            )}
            <SheetMenuLink
              icon={<Shield className="h-4 w-4" aria-hidden="true" />}
              label="Sessions & security"
              to="/settings/security"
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
                  to="/admin"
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
                  />
                )}
                {SHOW_WHATS_NEW && (
                  <SheetMenuLink
                    icon={<Megaphone className="h-4 w-4" aria-hidden="true" />}
                    label="What's new"
                    to="/changelog"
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
 */
function SheetMenuLink({
  icon,
  label,
  to,
}: {
  icon: React.ReactNode;
  label: string;
  to: string;
}) {
  return (
    <SheetClose asChild>
      <Link
        to={to}
        className="flex items-center gap-2 rounded-sm px-4 py-2.5 text-sm hover:bg-accent hover:text-accent-foreground focus-visible:bg-accent focus-visible:text-accent-foreground focus-visible:outline-none"
      >
        {icon}
        {label}
      </Link>
    </SheetClose>
  );
}

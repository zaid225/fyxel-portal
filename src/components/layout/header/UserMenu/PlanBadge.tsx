// PlanBadge — the small Free / Pro / Pro · Past due chip that sits to the
// LEFT of the avatar in the desktop Header. PRD-14 §6.1 + §10 + §14 T-HDR-10.
//
// Variant mapping per PRD §6.1 + §10
// ----------------------------------
//   - Free            → variant="secondary" (PRD §10 row: "Plan badge: Free with variant=\"secondary\"")
//   - Pro             → variant="outline"   (PRD §6.1: "<Badge variant=\"outline\">Pro</Badge>")
//   - Pro · Past due  → variant="destructive" (PRD §10 row: "destructive accent"), and the
//                       whole badge wraps in a <Link to="/billing"> per the same row
//                       ("click on plan badge → /billing").
//
// Visibility
// ----------
// PRD §6.1 mandates "Hidden on mobile". `UserMenuTrigger` is already only
// rendered on desktop — `index.tsx` branches to `<MobileUserMenu>` at ≤ 768 px
// — so this badge never paints on mobile in practice. We still apply
// `hidden md:inline-flex` as defense-in-depth in case the component is composed
// elsewhere (e.g., a future top-of-page billing nag for org-admins).
//
// Data source
// -----------
// Reads from `usePlan()`, which today returns hard-coded `'Free' / 'active'`
// because `useUser().publicMetadata.plan` is unpopulated until PRD-07 ships.
// Acceptance #11 ("renders Free for the MVP user; once PRD-07 ships, this
// becomes data-driven without re-styling") is satisfied because the styling
// branches live in this component and the source is centralised in the hook —
// the chip will swap from secondary→outline→destructive automatically when
// the webhook starts writing `publicMetadata.plan`.

import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { usePlan } from '@/hooks/usePlan';

interface PlanBadgeProps {
  className?: string;
}

export function PlanBadge({ className }: PlanBadgeProps) {
  const { name, label, isPastDue, isLoaded } = usePlan();

  // Don't render the chip until the plan is known. Rendering before load would
  // paint the `usePlan` 'Free' default for a frame, then swap to the real plan
  // (e.g. 'Pro') — the "Free flashes then Pro" flicker. Absent-then-correct
  // reads far better than wrong-then-correct.
  if (!isLoaded) return null;

  const variant = isPastDue ? 'destructive' : name === 'Free' ? 'secondary' : 'outline';
  const ariaLabel = isPastDue
    ? `${name} plan, billing past due. Open billing settings.`
    : `${name} plan`;

  const badge = (
    <Badge
      variant={variant}
      // `hidden md:inline-flex`: PRD §6.1 "Hidden on mobile". The shadcn Badge
      // default is `inline-flex`; swapping to `hidden` until the md breakpoint
      // matches the chrome's mobile-vs-desktop split (768 px) used by
      // `useIsMobile()` in UserMenu/index.tsx.
      className={cn('hidden md:inline-flex', className)}
      aria-label={ariaLabel}
    >
      {label}
    </Badge>
  );

  if (isPastDue) {
    return (
      <Link
        to="/billing"
        // Match the badge's own hidden-on-mobile so the link target also
        // disappears at narrow viewports (avoids a clickable wrapper around
        // a hidden chip).
        className="hidden rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 md:inline-flex"
      >
        {badge}
      </Link>
    );
  }
  return badge;
}

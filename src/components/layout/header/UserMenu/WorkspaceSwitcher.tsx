// WorkspaceSwitcher — MVP placeholder for the workspace-selection section of
// the profile dropdown. PRD-14 §6.2 + §13 + §10.
//
// PRD-16 (Phase 4 / orgs) owns the eventual submenu UI. For MVP this slot
// renders a single "Personal" line with a check icon marking it the active
// workspace, followed by a faded "Multi-workspace coming soon" label per
// PRD-14 §6.2 ("Items hide if not applicable") explicit carve-out:
//
//   > For MVP only the single "Personal" line shows, with a faded
//   > "Multi-workspace coming soon" label below it — this preserves
//   > vertical rhythm and signals roadmap without confusing users.
//
// Both rows are non-interactive (rendered inside a `DropdownMenuLabel` —
// Radix's non-focusable label primitive) because:
//   1. There is nothing to switch to — clicking "Personal" while it is the
//      ONLY workspace would no-op, and a focusable no-op item violates the
//      "items hide if not applicable" rule (PRD §6.2).
//   2. The roadmap label is informational, not a CTA — making it activatable
//      would imply navigation that does not exist.
//
// Icon choice: lucide's `FolderOpen` matches the PRD §6.2 ASCII sketch's
// 📂 emoji for the "Switch workspace" row. Keeping it here means PRD-16
// inherits the icon when it lands its submenu — no design re-think needed.
//
// Workspace name is hard-coded to "Personal" per §10 ("Workspace label when
// only personal exists" decision) and matches the same constant in
// `UserMenuHeader.tsx` (`WORKSPACE_NAME_MVP = 'Personal'`). When PRD-16
// activates orgs, replace the body with a `DropdownMenuSub` containing the
// workspace list per the §6.2 ASCII (organisations + Personal + "Create
// workspace" CTA), and remove the "coming soon" label. The reserved slot in
// `UserMenuItems` stays put — only this component's body gets replaced.
//
// Telemetry hook points (T-HDR-13 wired the transport in `src/lib/telemetry.ts`):
//   - On submenu open:    telemetry.workspaceSwitcherOpened({ org_count })
//   - On workspace pick:  telemetry.workspaceSwitched({ from_workspace_id, to_workspace_id })
// Both methods already exist as no-ops at MVP — PRD-16 just needs to call
// them from the new `<DropdownMenuSub onOpenChange>` and the
// `<DropdownMenuItem onSelect>` of each workspace row. No further work in
// this file's import surface is required.
//
// Admin-variant note: PRD-14 §14 T-HDR-12 ("admin variant of <UserMenu>...
// no 'Switch workspace'") is explicit that the admin Header omits this slot
// entirely. When that task lands, the admin `UserMenuItems` will not render
// this component — the admin app does not import it.

import { FolderOpen, Check } from 'lucide-react';
import { DropdownMenuLabel } from '@/components/ui/dropdown-menu';

const WORKSPACE_NAME_MVP = 'Personal';

export function WorkspaceSwitcher() {
  return (
    <DropdownMenuLabel className="font-normal">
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
      <p className="ml-6 mt-0.5 text-xs font-normal text-muted-foreground/70">
        Multi-workspace coming soon
      </p>
    </DropdownMenuLabel>
  );
}

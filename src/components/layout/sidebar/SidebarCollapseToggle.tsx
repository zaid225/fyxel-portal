// SidebarCollapseToggle (T-NAV-04 desktop collapse affordance).
//
// Pinned to the bottom-right corner of the desktop sidebar. Renders a
// PanelLeftClose icon when expanded (click → collapse) and PanelLeftOpen
// when collapsed (click → expand). Tooltip surfaces the action label and
// the Cmd/Ctrl+\ shortcut on hover.
//
// The button is desktop-only — mobile uses the Header hamburger to open
// the Sheet, which has its own dismiss affordances.

import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

interface SidebarCollapseToggleProps {
  collapsed: boolean;
  onToggle: () => void;
  /** Detected at mount in Layout to render Cmd vs Ctrl in the tooltip. */
  shortcutModifier: 'Cmd' | 'Ctrl';
}

export function SidebarCollapseToggle({
  collapsed,
  onToggle,
  shortcutModifier,
}: SidebarCollapseToggleProps) {
  const { t } = useTranslation(['nav']);
  const ariaLabel = collapsed
    ? t('nav:sidebar.expand', { defaultValue: 'Expand sidebar' })
    : t('nav:sidebar.collapse', { defaultValue: 'Collapse sidebar' });

  return (
    <Tooltip delayDuration={350}>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onToggle}
          aria-label={ariaLabel}
          aria-pressed={collapsed}
          className={cn(
            'flex items-center justify-center rounded-md',
            'h-8 w-8 shrink-0',
            'text-sidebar-foreground/70 hover:text-sidebar-foreground hover:bg-sidebar-accent/50',
            'transition-colors duration-150',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
          )}
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" aria-hidden="true" />
          ) : (
            <PanelLeftClose className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={8}>
        <span>{ariaLabel}</span>{' '}
        <kbd className="ml-1 rounded border border-border/60 bg-muted px-1 text-[10px] font-mono">
          {shortcutModifier}+\
        </kbd>
      </TooltipContent>
    </Tooltip>
  );
}

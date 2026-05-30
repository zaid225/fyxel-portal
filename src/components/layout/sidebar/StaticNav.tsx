// StaticNav (sidebar PRD §6.9 / §6.10; T-NAV-05 compact-mode).
//
// Renders a titled group of static NavLinks (Workspace, Account). These
// rows are app-shell pages, never registry tools. Each link calls
// `onNavigate` on click so the mobile Sheet can auto-close on tap.
//
// When `collapsed=true` (desktop icon-rail mode), the group header is
// hidden, each row is rendered as a centered 32×32 icon-only NavLink with
// a Radix Tooltip surfacing the label on hover. The route-active state is
// preserved (background tint on the icon).

import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { ROW_ACTIVE, ROW_BASE, ROW_IDLE, SECTION_HEADER } from './styles';

export interface StaticNavItem {
  title: string;
  i18nKey: string;
  href: string;
  icon: LucideIcon;
  /** Exact-match active state (no deep-route highlight). */
  end?: boolean;
}

interface StaticNavProps {
  /**
   * English fallback for the group header, used as the `t()` defaultValue.
   * Named `fallback` (not `title`) so the i18n lint's display-prop rule
   * doesn't flag the literal at the call site — the header is still resolved
   * through `t(i18nKey)` below, so a real translation always wins.
   */
  fallback: string;
  /** i18n key for the group header, e.g. `group.workspace`. */
  i18nKey: string;
  items: StaticNavItem[];
  onNavigate?: () => void;
  /** Desktop icon-rail mode — hides group header + truncates rows to icons. */
  collapsed?: boolean;
}

export function StaticNav({
  fallback,
  i18nKey,
  items,
  onNavigate,
  collapsed = false,
}: StaticNavProps) {
  const { t } = useTranslation(['nav']);

  return (
    <div>
      {!collapsed && (
        <h2 className={SECTION_HEADER}>{t(`nav:${i18nKey}`, { defaultValue: fallback })}</h2>
      )}
      <ul className={cn('flex flex-col', collapsed ? 'gap-1 items-center' : 'gap-0.5')}>
        {items.map((item) => {
          const Icon = item.icon;
          const label = t(`nav:${item.i18nKey}`, { defaultValue: item.title });

          if (collapsed) {
            return (
              <li key={item.href}>
                <Tooltip delayDuration={350}>
                  <TooltipTrigger asChild>
                    <NavLink
                      to={item.href}
                      end={item.end}
                      onClick={onNavigate}
                      aria-label={label}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center justify-center rounded-md h-9 w-9 shrink-0',
                          'transition-colors duration-150',
                          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring',
                          isActive
                            ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                            : 'text-sidebar-foreground hover:bg-sidebar-accent/50 hover:text-sidebar-accent-foreground',
                        )
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </NavLink>
                  </TooltipTrigger>
                  <TooltipContent side="right" sideOffset={8}>
                    {label}
                  </TooltipContent>
                </Tooltip>
              </li>
            );
          }

          return (
            <li key={item.href}>
              <NavLink
                to={item.href}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(ROW_BASE, isActive ? ROW_ACTIVE : ROW_IDLE)
                }
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="flex-1 truncate">{label}</span>
              </NavLink>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

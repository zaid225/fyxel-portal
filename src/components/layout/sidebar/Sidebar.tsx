// Sidebar (sidebar PRD §5; T-NAV-04 desktop collapse plumbing).
//
// Composition: <nav> with three groups —
//   1. Workspace (static: Dashboard, Drafts, History)
//   2. Tools     (registry-driven accordion + search — the brain)
//   3. Account   (static: Settings, Billing)
//
// `onNavigate` is threaded to every NavLink so the mobile Sheet can
// auto-close when a destination is tapped. The list scrolls within the
// available height; the search box stays inline at the top of the Tools
// group (not sticky — the PRD keeps the section compact).
//
// `collapsed` is the desktop icon-rail signal. When true, group headers
// and the Tools search/accordion collapse to icon-only rows; categories
// become buttons that ask the Layout to expand via `onRequestExpand`. The
// mobile Sheet never passes `collapsed=true` — Sheet IS the expanded view.

import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { TooltipProvider } from '@/components/ui/tooltip';
import { StaticNav } from './StaticNav';
import { ToolsNav } from './ToolsNav';
import { WORKSPACE_NAV } from './workspace-nav';
import { ACCOUNT_NAV } from './account-nav';

interface SidebarProps {
  className?: string;
  /** Called after any in-sidebar navigation (mobile Sheet uses it to close). */
  onNavigate?: () => void;
  /** Desktop icon-rail mode. Mobile Sheet always passes `false`. */
  collapsed?: boolean;
  /**
   * Called when a collapsed-mode Tools category button is clicked. The
   * Layout handler should (a) flip `desktopCollapsed` to `false` and
   * (b) call `expandCategory(slug)` on the store so the accordion opens.
   */
  onRequestExpand?: (categorySlug: string) => void;
}

export function Sidebar({
  className,
  onNavigate,
  collapsed = false,
  onRequestExpand,
}: SidebarProps) {
  const { t } = useTranslation(['nav']);

  return (
    <TooltipProvider delayDuration={350} disableHoverableContent={false}>
      <nav
        aria-label={t('nav:primary_landmark', { defaultValue: 'Primary' })}
        data-collapsed={collapsed ? 'true' : 'false'}
        className={cn(
          'flex flex-col overflow-y-auto scrollbar-thin',
          collapsed ? 'gap-3 px-1 py-3 items-stretch' : 'gap-5 p-3',
          className,
        )}
      >
        <StaticNav
          fallback="Workspace"
          i18nKey="group.workspace"
          items={WORKSPACE_NAV}
          onNavigate={onNavigate}
          collapsed={collapsed}
        />

        <ToolsNav
          onNavigate={onNavigate}
          collapsed={collapsed}
          onRequestExpand={onRequestExpand}
        />

        <StaticNav
          fallback="Account"
          i18nKey="group.account"
          items={ACCOUNT_NAV}
          onNavigate={onNavigate}
          collapsed={collapsed}
        />
      </nav>
    </TooltipProvider>
  );
}

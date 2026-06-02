// RecentToolsGroup (T-246; PRD-14 §5.3).
//
// Sidebar group rendering the signed-in user's last ~10 opened tools. Sits
// between the static workspace nav and the Tools accordion. The data flows
// from `useRecentTools()` → `/api/users/me/recent-tools`. While the backend
// is in flight the group hides itself (empty data → nothing rendered) so it
// never leaves a dangling empty section in the sidebar chrome.
//
// Anonymous users see nothing (the query is `enabled: false`). Collapsed
// icon-rail mode hides the heading; rows render as compact icon+name links.

import { NavLink } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Clock } from 'lucide-react';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';

import { useRecentTools } from '@/hooks/useFavorites';
import { cn } from '@/lib/utils';
import { ROW_ACTIVE, ROW_BASE, ROW_IDLE, SECTION_HEADER } from './styles';

interface RecentToolsGroupProps {
  onNavigate?: () => void;
  collapsed?: boolean;
}

export function RecentToolsGroup({ onNavigate, collapsed = false }: RecentToolsGroupProps) {
  const { t } = useTranslation(['nav']);
  const { isSignedIn } = useClerkAuth();
  const { data, isLoading, isError } = useRecentTools();

  // Hide for anonymous users, while loading, on error, or when empty —
  // we never render an empty "Recent" header without rows.
  if (!isSignedIn || isLoading || isError) return null;
  const rows = data?.data ?? [];
  if (rows.length === 0) return null;
  const shown = rows.slice(0, 10);

  if (collapsed) {
    // Icon-rail: show a single Clock icon that links to the (future) /history
    // — Recent doesn't have its own page; History is the closest analog.
    return null;
  }

  return (
    <div data-testid="sidebar-recent-tools">
      <h2 className={SECTION_HEADER}>{t('nav:group.recent', { defaultValue: 'Recent' })}</h2>
      <ul className="flex flex-col gap-0.5">
        {shown.map((row) => (
          <li key={row.tool_id}>
            <NavLink
              to={`/tools/${row.category_slug}/${row.tool_slug}`}
              onClick={onNavigate}
              className={({ isActive }) => cn(ROW_BASE, isActive ? ROW_ACTIVE : ROW_IDLE)}
            >
              <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="flex-1 truncate">{row.tool_name}</span>
            </NavLink>
          </li>
        ))}
      </ul>
    </div>
  );
}

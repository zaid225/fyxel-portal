// ToolLink (sidebar PRD §6.6).
//
// One tool row inside a category accordion:
//   - Active tool  → <NavLink> to /tools/:category/:slug with per-tool icon
//                    + badges (New / Beta / Pro). Calls onNavigate on click.
//   - Coming-soon  → inert <div aria-disabled> with a Soon badge; not
//                    focusable, not clickable (pointer-events-none).
//
// During an active search the matched substring of the tool name is wrapped
// in <mark> via the parent-supplied `highlight` segmenter (no innerHTML —
// XSS-safe by construction).
//
// Rows are keyed by tool.id upstream, so if the backend ever duplicates a
// tool into multiple categories (metadata.alsoIn), each rendered instance
// stays distinct and NavLink active-state resolves per-location.

import { NavLink } from 'react-router-dom';
import { cn } from '@/lib/utils';
import { resolveIcon } from '@/lib/lucide-icons';
import type { PublicTool } from '@/hooks/useToolsCatalog';
import type { HighlightSegment } from '@/hooks/useSidebarSearch';
import { ROW_ACTIVE, ROW_BASE, ROW_IDLE, ROW_INERT } from './styles';
import { ToolBadges } from './Badges';

interface ToolLinkProps {
  tool: PublicTool;
  categorySlug: string;
  /** Inactive parent category forces every child into coming-soon mode. */
  parentComingSoon: boolean;
  onNavigate?: () => void;
  /** Segmenter from useSidebarSearch; identity match → no marks. */
  highlight: (text: string) => HighlightSegment[];
}

function readMetaIcon(metadata: PublicTool['metadata']): string | null {
  const icon = (metadata as Record<string, unknown> | null)?.icon;
  return typeof icon === 'string' ? icon : null;
}

function readComingSoon(metadata: PublicTool['metadata']): boolean {
  return (metadata as Record<string, unknown> | null)?.comingSoon === true;
}

function HighlightedName({
  name,
  highlight,
}: {
  name: string;
  highlight: ToolLinkProps['highlight'];
}) {
  const segments = highlight(name);
  // Fast path: nothing matched → plain text, no extra spans.
  if (segments.length === 1 && !segments[0]?.match) return <>{name}</>;
  return (
    <>
      {segments.map((seg, i) =>
        seg.match ? (
          <mark
            key={i}
            className="rounded-[2px] bg-sidebar-primary/20 text-inherit"
          >
            {seg.text}
          </mark>
        ) : (
          <span key={i}>{seg.text}</span>
        ),
      )}
    </>
  );
}

export function ToolLink({
  tool,
  categorySlug,
  parentComingSoon,
  onNavigate,
  highlight,
}: ToolLinkProps) {
  const isComingSoon = parentComingSoon || readComingSoon(tool.metadata);
  const Icon = resolveIcon(readMetaIcon(tool.metadata));

  if (isComingSoon) {
    return (
      <li>
        <div className={cn(ROW_BASE, ROW_INERT)} aria-disabled="true">
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate" title={tool.name}>
            <HighlightedName name={tool.name} highlight={highlight} />
          </span>
          <ToolBadges tool={tool} comingSoon />
        </div>
      </li>
    );
  }

  return (
    <li>
      <NavLink
        to={`/tools/${categorySlug}/${tool.slug}`}
        onClick={onNavigate}
        className={({ isActive }) => cn(ROW_BASE, isActive ? ROW_ACTIVE : ROW_IDLE)}
      >
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="flex-1 truncate" title={tool.name}>
          <HighlightedName name={tool.name} highlight={highlight} />
        </span>
        <ToolBadges tool={tool} comingSoon={false} />
      </NavLink>
    </li>
  );
}

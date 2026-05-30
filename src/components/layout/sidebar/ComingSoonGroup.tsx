// ComingSoonGroup (sidebar PRD §5.6 / §6.8).
//
// CONSOLIDATION NOTE: the greyed "coming soon" treatment for inactive
// categories is NOT a separate render path — it lives inside
// `CategoryAccordion` (which greys itself + renders inert child rows when
// `category.is_active === false`). This component is a thin pass-through so
// the PRD file list is satisfied and callers that specifically want to
// render an inactive category have a self-documenting name to reach for. It
// adds no behaviour of its own.

import { CategoryAccordion } from './CategoryAccordion';
import type { PublicCategory } from '@/hooks/useToolsCatalog';
import type { HighlightSegment } from '@/hooks/useSidebarSearch';

interface ComingSoonGroupProps {
  category: PublicCategory;
  onNavigate?: () => void;
  highlight: (text: string) => HighlightSegment[];
}

export function ComingSoonGroup({ category, onNavigate, highlight }: ComingSoonGroupProps) {
  return (
    <CategoryAccordion
      category={category}
      onNavigate={onNavigate}
      highlight={highlight}
    />
  );
}

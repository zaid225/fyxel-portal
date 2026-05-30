// CategoryAccordion (sidebar PRD §6.4–§6.8).
//
// One category as a Radix Accordion.Item composed directly (NOT the shadcn
// ui/accordion wrapper, whose border-b + py-4 defaults are wrong for a
// dense nav). The parent <ToolsNav> owns the <Accordion type="multiple">
// root and the open-values; this component renders a single item.
//
// Behaviour:
//   - Trigger row: category icon + name + Soon badge (when inactive) +
//     ChevronRight that rotates 90° on open (data-state driven, GPU-safe
//     transform).
//   - Auto-expands the category matching the current /tools/:category route
//     (additive — via store.expandCategory in an effect; never collapses a
//     user-pinned category).
//   - Left accent bar (border-l-2 border-sidebar-primary) on the trigger
//     when the current route's tool belongs to THIS category — persists
//     whether or not the accordion is open.
//   - Greyed when !is_active (coming-soon category); children render inert.
//   - Empty-category hint when the category has 0 tools.
//
// ComingSoonGroup (file #10) is a thin wrapper over this component — see its
// header comment. The greyed treatment lives here so there is one code path.

import { useEffect } from 'react';
import * as Accordion from '@radix-ui/react-accordion';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { resolveCategoryIcon } from '@/lib/category-icons';
import type { PublicCategory } from '@/hooks/useToolsCatalog';
import type { HighlightSegment } from '@/hooks/useSidebarSearch';
import { useSidebarStore } from '@/stores/sidebarStore';
import { EASE, ROW_BASE, ROW_IDLE } from './styles';
import { SoonBadge } from './Badges';
import { ToolLink } from './ToolLink';

interface CategoryAccordionProps {
  category: PublicCategory;
  /** Slug of the category owning the currently-routed tool (accent bar). */
  activeCategorySlug?: string;
  /** Disable the route→store auto-expand effect (used during search). */
  suppressAutoExpand?: boolean;
  onNavigate?: () => void;
  highlight: (text: string) => HighlightSegment[];
}

export function CategoryAccordion({
  category,
  activeCategorySlug,
  suppressAutoExpand,
  onNavigate,
  highlight,
}: CategoryAccordionProps) {
  const { t } = useTranslation(['nav']);
  const isComingSoon = !category.is_active;
  const Icon = resolveCategoryIcon(category.icon);
  const isActiveCategory = activeCategorySlug === category.slug;

  const expandCategory = useSidebarStore((s) => s.expandCategory);

  // Additive auto-expand: when the route enters this category, make sure it
  // is open. Suppressed during search (the accordion is driven transiently
  // by the match set, not the store, while searching).
  useEffect(() => {
    if (!suppressAutoExpand && isActiveCategory) {
      expandCategory(category.slug);
    }
  }, [suppressAutoExpand, isActiveCategory, category.slug, expandCategory]);

  return (
    <Accordion.Item value={category.slug} className="border-0">
      <Accordion.Header className="flex">
        <Accordion.Trigger
          className={cn(
            ROW_BASE,
            ROW_IDLE,
            'w-full text-left active:scale-[0.98]',
            // Persistent left accent bar when the active tool is in this cat.
            isActiveCategory && 'border-l-2 border-sidebar-primary rounded-l-none',
            isComingSoon && 'opacity-60',
          )}
        >
          <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 truncate">{category.name}</span>
          {isComingSoon ? <SoonBadge /> : null}
          <ChevronRight
            className={cn(
              'h-3.5 w-3.5 shrink-0 text-sidebar-foreground/60',
              'transition-transform duration-200',
              EASE,
              'group-data-[state=open]/row:rotate-90',
              'motion-reduce:transition-none',
            )}
            aria-hidden="true"
          />
        </Accordion.Trigger>
      </Accordion.Header>

      <Accordion.Content className="overflow-hidden data-[state=closed]:animate-accordion-up data-[state=open]:animate-accordion-down motion-reduce:animate-none">
        {category.tools.length === 0 ? (
          <p className="pl-8 pr-2 py-1.5 text-xs text-sidebar-foreground/60">
            {t('nav:tools.empty_category', {
              defaultValue: 'No tools active in this category yet.',
            })}
          </p>
        ) : (
          <ul className="flex flex-col gap-0.5 pl-4 border-l border-sidebar-border/60 ml-3 mt-0.5">
            {category.tools.map((tool) => (
              <ToolLink
                key={tool.id}
                tool={tool}
                categorySlug={category.slug}
                parentComingSoon={isComingSoon}
                onNavigate={onNavigate}
                highlight={highlight}
              />
            ))}
          </ul>
        )}
      </Accordion.Content>
    </Accordion.Item>
  );
}

// Empty state (focused, no query): Recently used · Featured · AI tools, each
// a cmdk group of ResultRows, plus a "View all tools" navigation item.

import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { CommandGroup, CommandItem } from '@/components/ui/command';
import { ResultRow } from './ResultRow';
import type { EmptyStateSections } from './types';
import type { SearchableTool } from '@/lib/global-search-fuse';

interface EmptyStateProps {
  sections: EmptyStateSections;
  query: string;
  onSelect: (tool: SearchableTool) => void;
}

export function EmptyState({ sections, query, onSelect }: EmptyStateProps) {
  const { t } = useTranslation(['nav']);
  const navigate = useNavigate();

  const blocks: Array<{ key: string; heading: string; tools: SearchableTool[] }> = [
    { key: 'recent', heading: t('nav:search.section_recent', { defaultValue: 'Recently used' }), tools: sections.recent },
    { key: 'featured', heading: t('nav:search.section_featured', { defaultValue: 'Featured' }), tools: sections.featured },
    { key: 'ai', heading: t('nav:search.section_ai', { defaultValue: 'AI tools' }), tools: sections.ai },
  ];

  return (
    <>
      {blocks
        .filter((b) => b.tools.length > 0)
        .map((b) => (
          <CommandGroup key={b.key} heading={b.heading}>
            {b.tools.map((tool) => (
              <ResultRow key={`${b.key}-${tool.id}`} tool={tool} query={query} onSelect={onSelect} />
            ))}
          </CommandGroup>
        ))}
      <CommandGroup>
        <CommandItem value="__view_all_tools__" onSelect={() => navigate('/tools')}>
          <ArrowRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          <span>{t('nav:search.view_all_tools', { defaultValue: 'View all tools' })}</span>
        </CommandItem>
      </CommandGroup>
    </>
  );
}

// One search-result row. Reuses the sidebar's resolveIcon + badge styling so
// results read identically to the nav. Coming-soon rows are inert (cmdk
// `disabled`, aria-disabled, click no-op). The matched run of the name is
// wrapped in <mark> via a plain substring segmenter (XSS-safe, no innerHTML).

import { CommandItem } from '@/components/ui/command';
import { resolveIcon } from '@/lib/lucide-icons';
import { ProBadge, SoonBadge } from '@/components/layout/sidebar/Badges';
import { Sparkles } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SearchableTool } from '@/lib/global-search-fuse';

function segments(text: string, query: string): Array<{ text: string; match: boolean }> {
  const q = query.trim().toLowerCase();
  if (!q) return [{ text, match: false }];
  const idx = text.toLowerCase().indexOf(q);
  if (idx === -1) return [{ text, match: false }];
  const out: Array<{ text: string; match: boolean }> = [];
  if (idx > 0) out.push({ text: text.slice(0, idx), match: false });
  out.push({ text: text.slice(idx, idx + q.length), match: true });
  if (idx + q.length < text.length) out.push({ text: text.slice(idx + q.length), match: false });
  return out;
}

interface ResultRowProps {
  tool: SearchableTool;
  query: string;
  onSelect: (tool: SearchableTool) => void;
}

export function ResultRow({ tool, query, onSelect }: ResultRowProps) {
  const Icon = resolveIcon(tool.icon);
  const parts = segments(tool.name, query);
  return (
    <CommandItem
      // cmdk uses `value` for its own bookkeeping; keep it unique per tool.
      value={`${tool.id}::${tool.name}`}
      disabled={tool.comingSoon}
      onSelect={() => {
        if (tool.comingSoon) return;
        onSelect(tool);
      }}
      className={cn(tool.comingSoon && 'opacity-60')}
    >
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      {tool.isAi ? <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" /> : null}
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">
          {parts.map((p, i) =>
            p.match ? (
              <mark key={i} className="rounded-[2px] bg-primary/20 text-inherit">{p.text}</mark>
            ) : (
              <span key={i}>{p.text}</span>
            ),
          )}
        </span>
        {tool.descriptionFirstLine ? (
          <span className="truncate text-xs text-muted-foreground">{tool.descriptionFirstLine}</span>
        ) : null}
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-1">
        {!tool.comingSoon && tool.planGate !== 'free' ? <ProBadge /> : null}
        {tool.comingSoon ? <SoonBadge /> : null}
      </span>
    </CommandItem>
  );
}

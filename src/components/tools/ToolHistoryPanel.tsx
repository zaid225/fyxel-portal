// ToolHistoryPanel — per-tool "Recent runs" history (Issue 1).
//
// Mounted by the tool dispatcher as a SIBLING of the shipped tool page (next to
// <ToolShareMount> / <ToolEngagementMount>). It reads the device-local history
// store (`lib/tool-history.ts`, populated automatically whenever a runner shell
// calls `recordToolRun`) and renders the user's recent runs for THIS tool:
//
//   - A collapsible "Recent runs (N)" card — only rendered when there's at
//     least one run, so tools the user hasn't run (or that don't record runs)
//     show nothing rather than an empty box.
//   - Each row: relative timestamp + a one-line input preview. Expanding a row
//     reveals the full input + output inline (collapsed by default).
//   - "Restore inputs" → broadcasts to the runner shell (which re-populates its
//     form). Shown only when a shell is listening for this tool.
//   - Per-row remove + a "Clear all" for the whole tool's history.
//
// All state is device-local (localStorage); nothing is sent to the server.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { History, ChevronDown, RotateCcw, Trash2, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import { useToolHistory, type ToolHistoryEntry } from '@/hooks/useToolHistory';
import { requestToolRestore, useToolHasRestoreListener } from '@/hooks/useToolRestore';
import { SnapshotView, hasSnapshotContent, hasRestorableContent } from '@/components/tools/SnapshotView';

interface ToolHistoryPanelProps {
  /** Tool's full slug path (`/tools/<category>/<slug>`) — the history key. */
  toolFullSlug: string;
}

function formatRelative(ts: number): string {
  const diffMs = Date.now() - ts;
  const minutes = Math.round(diffMs / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/** First readable field of an input record, for the collapsed row preview. */
function previewOf(input: Record<string, unknown>): string {
  for (const v of Object.values(input)) {
    if (typeof v === 'string' && v.length > 0) return v;
    if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  }
  return '';
}

export function ToolHistoryPanel({ toolFullSlug }: ToolHistoryPanelProps) {
  const { t } = useTranslation('tools');
  const { entries, clear, remove } = useToolHistory(toolFullSlug);
  const canRestore = useToolHasRestoreListener(toolFullSlug);
  const [open, setOpen] = useState(false);

  // Nothing to show → render nothing (no empty box on never-run tools).
  if (entries.length === 0) return null;

  return (
    <div className="mx-auto max-w-7xl px-4 pb-4" data-testid="tool-history-panel">
      <Card>
        <Collapsible open={open} onOpenChange={setOpen}>
          <CardHeader className="py-3">
            <div className="flex items-center justify-between gap-2">
              <CollapsibleTrigger className="flex items-center gap-2 text-sm font-medium">
                <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                {t('history.title', {
                  count: entries.length,
                  defaultValue: 'Recent runs ({count})',
                })}
                <ChevronDown
                  className={cn(
                    'h-4 w-4 text-muted-foreground transition-transform',
                    open && 'rotate-180',
                  )}
                  aria-hidden="true"
                />
              </CollapsibleTrigger>
              {open ? (
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1.5 text-muted-foreground"
                  onClick={clear}
                  data-testid="tool-history-clear"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('history.clear', { defaultValue: 'Clear' })}
                </Button>
              ) : null}
            </div>
          </CardHeader>
          <CollapsibleContent>
            <CardContent className="pt-0">
              <ul className="divide-y divide-border">
                {entries.map((entry) => (
                  <HistoryRow
                    key={entry.id}
                    entry={entry}
                    toolFullSlug={toolFullSlug}
                    canRestore={canRestore}
                    onRemove={() => remove(entry.id)}
                  />
                ))}
              </ul>
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>
    </div>
  );
}

function HistoryRow({
  entry,
  toolFullSlug,
  canRestore,
  onRemove,
}: {
  entry: ToolHistoryEntry;
  toolFullSlug: string;
  canRestore: boolean;
  onRemove: () => void;
}) {
  const { t } = useTranslation('tools');
  const [expanded, setExpanded] = useState(false);
  const preview = previewOf(entry.input);
  // Restorable (not merely showable): descriptor-only inputs — e.g. an image
  // tool's `{ image: <omitted binary> }` — would make Restore a dead click.
  const showRestore = canRestore && hasRestorableContent(entry.input);

  return (
    <li className="py-2" data-testid="tool-history-row">
      <Collapsible open={expanded} onOpenChange={setExpanded}>
        <div className="flex items-center gap-2">
          <CollapsibleTrigger className="flex min-w-0 flex-1 items-center gap-2 text-left">
            <ChevronDown
              className={cn(
                'h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform',
                expanded && 'rotate-180',
              )}
              aria-hidden="true"
            />
            <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
              {formatRelative(entry.ts)}
            </span>
            {preview ? (
              <span className="truncate text-sm text-foreground/80">{preview}</span>
            ) : null}
          </CollapsibleTrigger>
          {showRestore ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 gap-1.5"
              onClick={() => requestToolRestore(toolFullSlug, entry.input)}
              data-testid="tool-history-restore"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {t('history.restore', { defaultValue: 'Restore' })}
            </Button>
          ) : null}
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground"
            onClick={onRemove}
            aria-label={t('history.remove', { defaultValue: 'Remove this run' })}
            data-testid="tool-history-remove"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
        <CollapsibleContent className="space-y-3 pt-3 pl-6">
          {hasSnapshotContent(entry.input) ? (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-muted-foreground">
                {t('history.inputs', { defaultValue: 'Inputs' })}
              </p>
              <SnapshotView value={entry.input} />
            </div>
          ) : null}
          {hasSnapshotContent(entry.output) ? (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-muted-foreground">
                {t('history.output', { defaultValue: 'Result' })}
              </p>
              <SnapshotView value={entry.output} />
            </div>
          ) : null}
        </CollapsibleContent>
      </Collapsible>
    </li>
  );
}

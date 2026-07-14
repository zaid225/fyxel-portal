// GenerationTimeline — collapsible per-stage timeline for the blog pipeline
// (blog-pillars §4 "Generation timeline panel", portal slice). Renders one
// row per BlogStageLogEntry (status icon + duration); a FAILED row exposes a
// Re-run button that re-invokes exactly that phase via the page's callbacks.
//
// Honest copy contract: generation is charge-on-success (checkpoint/retry is
// free until a stage completes), and the note under a failed row says so.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, ChevronDown, Clock3, ListOrdered, Loader2, RefreshCw, X } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import type { BlogStageLogEntry } from './BlogWriterContext';

export interface GenerationTimelineProps {
  entries: BlogStageLogEntry[];
  /** Outline section headings by id (labels the write_section rows). */
  sectionHeadings: Record<string, string>;
  /** True while any pipeline call is in flight — Re-run buttons disable. */
  busy: boolean;
  /** Re-invoke exactly the failed entry's phase. */
  onRerun: (entry: BlogStageLogEntry) => void;
}

function StatusIcon({ status }: { status: BlogStageLogEntry['status'] }) {
  if (status === 'running') return <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" aria-hidden="true" />;
  if (status === 'done') return <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />;
  return <X className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />;
}

/** "3.2s" style duration; sub-100ms floors to 0.1s so a row never shows 0.0s. */
export function formatStageDuration(durationMs: number): string {
  const seconds = Math.max(0.1, durationMs / 1000);
  return `${seconds.toFixed(1)}s`;
}

export function GenerationTimeline({ entries, sectionHeadings, busy, onRerun }: GenerationTimelineProps) {
  const { t } = useTranslation('tools');
  const [open, setOpen] = useState(true);

  if (entries.length === 0) return null;

  const phaseLabel = (entry: BlogStageLogEntry): string => {
    switch (entry.phase) {
      case 'research':
        return t('blog_writer.timeline_phase_research', { defaultValue: 'Research' });
      case 'outline':
        return t('blog_writer.timeline_phase_outline', { defaultValue: 'Outline' });
      case 'write_section': {
        const section = (entry.sectionId && sectionHeadings[entry.sectionId]) || entry.sectionId || '';
        return t('blog_writer.timeline_phase_write_section', {
          section,
          defaultValue: 'Write — {section}',
        });
      }
      case 'audit':
        return t('blog_writer.timeline_phase_audit', { defaultValue: 'Audit' });
      case 'images':
        return t('blog_writer.timeline_phase_images', { defaultValue: 'Images' });
    }
  };

  const statusLabel = (status: BlogStageLogEntry['status']): string =>
    status === 'running'
      ? t('blog_writer.timeline_status_running', { defaultValue: 'Running…' })
      : status === 'done'
        ? t('blog_writer.timeline_status_done', { defaultValue: 'Done' })
        : t('blog_writer.timeline_status_failed', { defaultValue: 'Failed' });

  const hasFailure = entries.some((e) => e.status === 'failed');

  return (
    <Card data-testid="blog-timeline">
      <Collapsible open={open} onOpenChange={setOpen}>
        <CardHeader className="py-3">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex w-full items-center justify-between gap-2 text-left"
              aria-expanded={open}
              data-testid="blog-timeline-toggle"
            >
              <CardTitle className="flex items-center gap-2 text-base">
                <ListOrdered className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                {t('blog_writer.timeline_heading', { defaultValue: 'Generation timeline' })}
              </CardTitle>
              <ChevronDown
                className={cn('h-4 w-4 text-muted-foreground transition-transform', open ? 'rotate-180' : '')}
                aria-hidden="true"
              />
            </button>
          </CollapsibleTrigger>
        </CardHeader>
        <CollapsibleContent>
          <CardContent className="space-y-3 pt-0">
            <ul className="space-y-1.5" data-testid="blog-timeline-rows">
              {entries.map((entry, i) => (
                <li
                  key={`${entry.phase}-${entry.sectionId ?? ''}-${entry.startedAt}-${i}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
                  data-testid={`blog-timeline-row-${i}`}
                  data-status={entry.status}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <StatusIcon status={entry.status} />
                    <span className="truncate text-sm">{phaseLabel(entry)}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    {entry.durationMs !== undefined ? (
                      <span className="inline-flex items-center gap-1 text-xs tabular-nums text-muted-foreground">
                        <Clock3 className="h-3 w-3" aria-hidden="true" />
                        {formatStageDuration(entry.durationMs)}
                      </span>
                    ) : null}
                    <Badge
                      variant={entry.status === 'done' ? 'secondary' : entry.status === 'failed' ? 'destructive' : 'outline'}
                    >
                      {statusLabel(entry.status)}
                    </Badge>
                    {entry.status === 'failed' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 gap-1.5 px-2"
                        disabled={busy}
                        onClick={() => onRerun(entry)}
                        data-testid={`blog-timeline-rerun-${i}`}
                      >
                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                        {t('blog_writer.timeline_rerun', { defaultValue: 'Re-run' })}
                      </Button>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
            {hasFailure ? (
              <p className="text-xs text-muted-foreground" data-testid="blog-timeline-retry-note">
                {t('blog_writer.timeline_rerun_note', {
                  defaultValue:
                    "Re-running a failed stage doesn't cost extra — you're only charged when a stage succeeds.",
                })}
              </p>
            ) : null}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

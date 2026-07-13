// ResumeDraftCard — offered on the idle step when the signed-in user has a
// server draft (Track C §1 resume UX). Continue hydrates the reducer from the
// server `editor_state` snapshot; Dismiss hides the card for this session
// (Track B exposes no delete endpoint yet, so "discard" is local-only).

import { useTranslation } from 'react-i18next';
import { History, Loader2, X } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import type { BlogOwnPostProjection } from '@/lib/schemas/blog';

export interface ResumeDraftCardProps {
  draft: BlogOwnPostProjection;
  resuming: boolean;
  onContinue: (id: string) => void;
  onDismiss: () => void;
}

export function ResumeDraftCard({ draft, resuming, onContinue, onDismiss }: ResumeDraftCardProps) {
  const { t, i18n } = useTranslation('tools');
  const title = draft.title?.trim()
    ? draft.title
    : t('blog_writer.resume_untitled', { defaultValue: 'Untitled draft' });
  const updated = draft.updatedAt ? new Date(draft.updatedAt) : null;
  const updatedLabel =
    updated && !Number.isNaN(updated.getTime())
      ? t('blog_writer.resume_updated', {
          date: updated.toLocaleString(i18n.language),
          defaultValue: 'Last edited {date}',
        })
      : null;

  return (
    <Card className="border-primary/30 bg-primary/5" data-testid="blog-resume-card">
      <CardContent className="flex flex-wrap items-center gap-3 py-4">
        <History className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">
            {t('blog_writer.resume_title', { defaultValue: 'Resume where you left off' })}
          </p>
          <p className="truncate text-xs text-muted-foreground" data-testid="blog-resume-title">
            {title}
            {updatedLabel ? ` · ${updatedLabel}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            className="gap-1.5"
            disabled={resuming}
            onClick={() => onContinue(draft.id)}
            data-testid="blog-resume-continue"
          >
            {resuming ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {t('blog_writer.resume_continue', { defaultValue: 'Continue' })}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={onDismiss}
            aria-label={t('blog_writer.resume_discard', { defaultValue: 'Dismiss' })}
            data-testid="blog-resume-dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

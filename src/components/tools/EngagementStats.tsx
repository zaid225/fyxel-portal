// EngagementStats (T-245 / PRD-14 §5.2).
//
// Inline trio of muted stat chips — views, favorites, comments — for
// rendering on tool cards and tool detail pages. Counts come from the
// extended tool catalog endpoint (`/api/tools` with engagement counts)
// via the catalog query hook. Falls back to an em-dash when unknown.

import { useTranslation } from 'react-i18next';
import { Eye, MessageSquare, Star } from 'lucide-react';

import { cn } from '@/lib/utils';

export interface EngagementStatsProps {
  viewCount?: number | null;
  favoriteCount?: number | null;
  commentCount?: number | null;
  /** Compact mode hides labels and renders only the icon + number. */
  compact?: boolean;
  className?: string;
}

function format(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  if (n < 1000) return String(n);
  if (n < 10_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  if (n < 1_000_000) return `${Math.round(n / 1000)}k`;
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
}

export function EngagementStats({ viewCount, favoriteCount, commentCount, compact = false, className }: EngagementStatsProps) {
  const { t } = useTranslation('common');
  const ariaSummary = t('engagement.stats_aria', {
    defaultValue: '{{views}} views, {{favorites}} favorites, {{comments}} comments',
    views: format(viewCount),
    favorites: format(favoriteCount),
    comments: format(commentCount),
  });
  return (
    <span
      role="group"
      aria-label={ariaSummary}
      className={cn('inline-flex flex-wrap items-center gap-3 text-xs text-muted-foreground', className)}
      data-testid="engagement-stats"
    >
      <Stat icon={Eye} value={format(viewCount)} label={t('engagement.views', { defaultValue: 'views' })} compact={compact} testid="engagement-views" />
      <Stat icon={Star} value={format(favoriteCount)} label={t('engagement.favorites', { defaultValue: 'favorites' })} compact={compact} testid="engagement-favorites" />
      <Stat icon={MessageSquare} value={format(commentCount)} label={t('engagement.comments', { defaultValue: 'comments' })} compact={compact} testid="engagement-comments" />
    </span>
  );
}

interface StatProps {
  icon: typeof Eye;
  value: string;
  label: string;
  compact: boolean;
  testid: string;
}
function Stat({ icon: Icon, value, label, compact, testid }: StatProps) {
  return (
    <span data-testid={testid} className="inline-flex items-center gap-1 tabular-nums">
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      <span>{value}</span>
      {compact ? null : <span className="sr-only md:not-sr-only md:inline">{label}</span>}
    </span>
  );
}

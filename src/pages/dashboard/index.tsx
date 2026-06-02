// /dashboard page (T-248 / PRD-14 §5.5).
//
// Signed-in landing page. Four widgets in a responsive 2-column grid:
//
//   1. Favorites Preview — top 6 starred tools (uses useFavoritesList).
//   2. Recent Tools      — last 6 used (uses useRecentTools).
//   3. Trending Tools    — platform-wide top 6 (uses useTrendingTools).
//   4. Quick Actions     — static links to /tools, /favorites, /history,
//      /settings/account.
//
// Routing
//   Mounted under <ProtectedRoute /> in App.tsx — signed-in only.
//   Not VerifiedEmailGated (matches /drafts + /favorites posture).
//
// Each data widget handles its own loading / empty / error states locally
// so a slow Recent call never blocks the Favorites widget from rendering.

import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Star, Clock, Flame, Sparkles, ArrowRight,
  Search, History as HistoryIcon, Settings as SettingsIcon, Layers,
} from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import {
  useFavoritesList,
  useRecentTools,
  useTrendingTools,
  type FavoriteRow,
  type RecentToolRow,
  type TrendingToolRow,
} from '@/hooks/useFavorites';

const WIDGET_LIMIT = 6;

export default function DashboardPage() {
  const { t } = useTranslation('dashboard');
  return (
    <div className="container mx-auto max-w-6xl space-y-6 px-4 py-6" data-testid="dashboard-page">
      <div className="space-y-1.5">
        <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
          <Sparkles className="h-7 w-7 text-primary" aria-hidden="true" />
          {t('page.title')}
        </h1>
        <p className="text-sm text-muted-foreground">{t('page.subtitle')}</p>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <FavoritesWidget />
        <RecentToolsWidget />
        <TrendingToolsWidget />
        <QuickActionsWidget />
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Favorites widget
// ─────────────────────────────────────────────────────────────────────

function FavoritesWidget() {
  const { t } = useTranslation('dashboard');
  const { data, isLoading, isError } = useFavoritesList();
  const items: FavoriteRow[] = (data?.data ?? []).slice(0, WIDGET_LIMIT);
  const totalCount = data?.data.length ?? 0;

  return (
    <Card data-testid="dashboard-widget-favorites">
      <WidgetHeader
        icon={<Star className="h-4 w-4 text-amber-500" aria-hidden="true" />}
        title={t('favorites.title')}
        description={t('favorites.description')}
        seeAllHref="/favorites"
        seeAllLabel={t('favorites.see_all')}
        showSeeAll={totalCount > WIDGET_LIMIT}
      />
      <CardContent className="pt-0">
        {isLoading ? (
          <SkeletonList rows={3} />
        ) : isError ? (
          <ErrorBlock text={t('favorites.error')} />
        ) : items.length === 0 ? (
          <EmptyBlock
            text={t('favorites.empty')}
            ctaHref="/tools"
            ctaLabel={t('favorites.empty_cta')}
            testId="dashboard-favorites-empty"
          />
        ) : (
          <ul className="space-y-1.5" data-testid="dashboard-favorites-list">
            {items.map((row, idx) => (
              <ToolRow
                key={row.tool_id}
                idx={idx}
                testIdPrefix="dashboard-favorites"
                toolName={row.tool_name}
                href={`/tools/${row.category_slug}/${row.tool_slug}`}
                meta={row.created_at}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Recent tools widget
// ─────────────────────────────────────────────────────────────────────

function RecentToolsWidget() {
  const { t } = useTranslation('dashboard');
  const { data, isLoading, isError } = useRecentTools();
  const items: RecentToolRow[] = (data?.data ?? []).slice(0, WIDGET_LIMIT);

  return (
    <Card data-testid="dashboard-widget-recent">
      <WidgetHeader
        icon={<Clock className="h-4 w-4 text-blue-500" aria-hidden="true" />}
        title={t('recent.title')}
        description={t('recent.description')}
        seeAllHref="/history"
        seeAllLabel={t('recent.see_all')}
        showSeeAll
      />
      <CardContent className="pt-0">
        {isLoading ? (
          <SkeletonList rows={3} />
        ) : isError ? (
          <ErrorBlock text={t('recent.error')} />
        ) : items.length === 0 ? (
          <EmptyBlock
            text={t('recent.empty')}
            ctaHref="/tools"
            ctaLabel={t('recent.empty_cta')}
            testId="dashboard-recent-empty"
          />
        ) : (
          <ul className="space-y-1.5" data-testid="dashboard-recent-list">
            {items.map((row, idx) => (
              <ToolRow
                key={row.tool_id}
                idx={idx}
                testIdPrefix="dashboard-recent"
                toolName={row.tool_name}
                href={`/tools/${row.category_slug}/${row.tool_slug}`}
                meta={row.last_used_at}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Trending widget
// ─────────────────────────────────────────────────────────────────────

function TrendingToolsWidget() {
  const { t } = useTranslation('dashboard');
  const { data, isLoading, isError } = useTrendingTools();
  const items: TrendingToolRow[] = (data?.data ?? []).slice(0, WIDGET_LIMIT);

  return (
    <Card data-testid="dashboard-widget-trending">
      <WidgetHeader
        icon={<Flame className="h-4 w-4 text-orange-500" aria-hidden="true" />}
        title={t('trending.title')}
        description={t('trending.description')}
        seeAllHref="/tools"
        seeAllLabel={t('trending.see_all')}
        showSeeAll
      />
      <CardContent className="pt-0">
        {isLoading ? (
          <SkeletonList rows={3} />
        ) : isError ? (
          <ErrorBlock text={t('trending.error')} />
        ) : items.length === 0 ? (
          <EmptyBlock
            text={t('trending.empty')}
            ctaHref="/tools"
            ctaLabel={t('trending.empty_cta')}
            testId="dashboard-trending-empty"
          />
        ) : (
          <ul className="space-y-1.5" data-testid="dashboard-trending-list">
            {items.map((row, idx) => (
              <ToolRow
                key={row.tool_id}
                idx={idx}
                testIdPrefix="dashboard-trending"
                toolName={row.tool_name}
                href={`/tools/${row.category_slug}/${row.tool_slug}`}
                badge={t('trending.view_count', { count: row.view_count_7d })}
              />
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Quick actions widget
// ─────────────────────────────────────────────────────────────────────

interface QuickAction {
  testId: string;
  icon: React.ReactNode;
  labelKey: string;
  descKey: string;
  href: string;
}

const QUICK_ACTIONS: QuickAction[] = [
  { testId: 'qa-tools', icon: <Search className="h-4 w-4" />, labelKey: 'actions.tools_label', descKey: 'actions.tools_desc', href: '/tools' },
  { testId: 'qa-favorites', icon: <Star className="h-4 w-4" />, labelKey: 'actions.favorites_label', descKey: 'actions.favorites_desc', href: '/favorites' },
  { testId: 'qa-history', icon: <HistoryIcon className="h-4 w-4" />, labelKey: 'actions.history_label', descKey: 'actions.history_desc', href: '/history' },
  { testId: 'qa-settings', icon: <SettingsIcon className="h-4 w-4" />, labelKey: 'actions.settings_label', descKey: 'actions.settings_desc', href: '/settings/account' },
];

function QuickActionsWidget() {
  const { t } = useTranslation('dashboard');
  return (
    <Card data-testid="dashboard-widget-quick-actions">
      <WidgetHeader
        icon={<Layers className="h-4 w-4 text-purple-500" aria-hidden="true" />}
        title={t('actions.title')}
        description={t('actions.description')}
      />
      <CardContent className="grid grid-cols-2 gap-2 pt-0">
        {QUICK_ACTIONS.map((a) => (
          <Link
            key={a.testId}
            to={a.href}
            data-testid={`dashboard-${a.testId}`}
            className="flex items-start gap-2 rounded-md border border-border/60 px-3 py-2 hover:bg-muted/50 transition-colors"
          >
            <span className="mt-0.5 text-muted-foreground">{a.icon}</span>
            <span className="flex-1">
              <span className="block text-sm font-medium">{t(a.labelKey)}</span>
              <span className="block text-xs text-muted-foreground">{t(a.descKey)}</span>
            </span>
          </Link>
        ))}
      </CardContent>
    </Card>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Shared widget primitives
// ─────────────────────────────────────────────────────────────────────

interface WidgetHeaderProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  seeAllHref?: string;
  seeAllLabel?: string;
  showSeeAll?: boolean;
}

function WidgetHeader({ icon, title, description, seeAllHref, seeAllLabel, showSeeAll = false }: WidgetHeaderProps) {
  return (
    <CardHeader className="flex flex-row items-start justify-between space-y-0">
      <div className="space-y-0.5">
        <CardTitle className="text-base flex items-center gap-2">
          {icon}
          {title}
        </CardTitle>
        <CardDescription className="text-xs">{description}</CardDescription>
      </div>
      {showSeeAll && seeAllHref && seeAllLabel ? (
        <Button variant="ghost" size="sm" asChild className="gap-1 -mt-1">
          <Link to={seeAllHref} className="text-xs">
            {seeAllLabel}
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </Button>
      ) : null}
    </CardHeader>
  );
}

interface ToolRowProps {
  idx: number;
  testIdPrefix: string;
  toolName: string;
  href: string;
  meta?: string;
  badge?: string;
}

function ToolRow({ idx, testIdPrefix, toolName, href, meta, badge }: ToolRowProps) {
  return (
    <li>
      <Link
        to={href}
        data-testid={`${testIdPrefix}-row-${idx}`}
        className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 hover:bg-muted/60 transition-colors"
      >
        <span className="truncate text-sm font-medium">{toolName}</span>
        <span className="flex items-center gap-2 shrink-0">
          {badge ? <Badge variant="outline" className="text-[10px] font-normal">{badge}</Badge> : null}
          {meta ? <span className="text-[10px] text-muted-foreground tabular-nums">{formatRelative(meta)}</span> : null}
        </span>
      </Link>
    </li>
  );
}

function SkeletonList({ rows }: { rows: number }) {
  return (
    <div className="space-y-2" data-testid="dashboard-skeleton">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} className="h-9 w-full" />
      ))}
    </div>
  );
}

function EmptyBlock({ text, ctaHref, ctaLabel, testId }: { text: string; ctaHref: string; ctaLabel: string; testId: string }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-md border border-dashed border-border/60 px-3 py-4" data-testid={testId}>
      <p className="text-sm text-muted-foreground">{text}</p>
      <Button variant="outline" size="sm" asChild className="gap-1">
        <Link to={ctaHref}>
          {ctaLabel}
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </Link>
      </Button>
    </div>
  );
}

function ErrorBlock({ text }: { text: string }) {
  return (
    <div className="rounded-md border border-rose-500/30 bg-rose-500/5 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-300" role="alert" data-testid="dashboard-error">
      {text}
    </div>
  );
}

function formatRelative(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const diffMs = Date.now() - d.getTime();
  const sec = Math.floor(diffMs / 1000);
  const min = Math.floor(sec / 60);
  const hr = Math.floor(min / 60);
  const day = Math.floor(hr / 24);
  if (sec < 60) return 'now';
  if (min < 60) return `${min}m`;
  if (hr < 24) return `${hr}h`;
  if (day < 7) return `${day}d`;
  if (day < 30) return `${Math.floor(day / 7)}w`;
  return `${Math.floor(day / 30)}mo`;
}

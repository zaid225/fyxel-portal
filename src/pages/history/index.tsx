// /history page (T-131; PRD-08 §6.6 + §11).
//
// Authenticated full run-history list:
//   - Renders the user's tool_runs (most recent first) via GET /api/runs/mine.
//   - Filter bar: tool (slug-driven from the public catalog), status, since/until.
//   - Status pills render the lifecycle (pending / running / succeeded /
//     failed / expired) per PRD-08 §6.2 schema enum.
//   - Output-expired surface: when the run's `output_expires_at` has passed
//     OR the status is 'expired', the row shows an explicit "Output expired"
//     badge per T-131 acceptance.
//   - Failed runs surface the truncated `error_message` + `error_code` chip
//     so the user can debug a regression at-a-glance.
//   - Re-run CTA → deep-links to `/tools/:category/:slug?fromRun=<id>` (Batch
//     04 runner consumes the query param to hydrate the input). Disabled
//     with a tooltip when the tool catalog hasn't hydrated yet (mirrors the
//     drafts page Restore guard) OR the tool has been deleted (the backend
//     join respects `tools.deleted_at` per `runs.ts:56`, but a tool can be
//     soft-deleted between the run and the page load — we degrade safely).
//   - "Download" / "Delete" / row-click side-sheet are intentionally NOT
//     wired (no presigned-URL surface yet; PRD-08 §6.5 DELETE not exposed
//     by the backend today). The hook + columns are shaped so a follow-up
//     can light them up without rewriting this page.
//
// Routing classification:
//   - **Protected** — runs are user-private. Mounted inside <ProtectedRoute />.
//   - **NOT VerifiedEmailGated** — viewing your own history should not be
//     gated on email verification (matches the drafts page contract).

import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ExternalLink, RefreshCw, RotateCcw } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

import {
  useRunsList,
  formatBytes,
  formatDuration,
  formatRelativeTime,
  isOutputExpired,
  RUN_STATUSES,
  type RunRow,
  type RunStatus,
} from '@/hooks/useRuns';
import { useToolsCatalog, type PublicCategory, type PublicTool } from '@/hooks/useToolsCatalog';
import { ApiError } from '@/lib/api';

const PAGE_SIZE = 20;
const ALL_TOOLS_VALUE = '__all__';
const ALL_STATUSES_VALUE = '__all__';

// English fallbacks for the run-lifecycle status pills. Used as i18n
// `defaultValue`s so the labels resolve even before the `history` namespace
// loads (e.g. in tests that mount the page without the namespace).
const STATUS_LABEL_FALLBACK: Record<RunStatus, string> = {
  pending: 'Pending',
  running: 'Running',
  succeeded: 'Succeeded',
  failed: 'Failed',
  expired: 'Expired',
};

interface ToolRef {
  category: PublicCategory;
  tool: PublicTool;
}

interface FilterState {
  toolSlug: string | undefined;
  status: RunStatus | undefined;
  since: string | undefined;
  until: string | undefined;
}

const EMPTY_FILTERS: FilterState = {
  toolSlug: undefined,
  status: undefined,
  since: undefined,
  until: undefined,
};

export default function HistoryPage() {
  const { t } = useTranslation('history');
  const [offset, setOffset] = useState(0);
  const [filters, setFilters] = useState<FilterState>(EMPTY_FILTERS);

  const catalogQuery = useToolsCatalog();
  const runsQuery = useRunsList({ limit: PAGE_SIZE, offset, ...filters });

  useEffect(() => {
    const prev = document.title;
    document.title = t('document_title', { defaultValue: 'Run history · Fyxel' });
    return () => {
      document.title = prev;
    };
  }, [t]);

  // tool_id → { category, tool } so each row can deep-link without a
  // second API roundtrip. tool_slug → tool is also needed for the filter
  // Select to surface the canonical tool name next to the slug.
  const { byId: toolsById, bySlug: toolsBySlug, flat: flatTools } = useMemo(() => {
    const byId = new Map<string, ToolRef>();
    const bySlug = new Map<string, ToolRef>();
    const flat: ToolRef[] = [];
    if (!catalogQuery.data) return { byId, bySlug, flat };
    for (const category of catalogQuery.data) {
      for (const tool of category.tools) {
        const ref: ToolRef = { category, tool };
        byId.set(tool.id, ref);
        bySlug.set(tool.slug, ref);
        flat.push(ref);
      }
    }
    flat.sort((a, b) => a.tool.name.localeCompare(b.tool.name));
    return { byId, bySlug, flat };
  }, [catalogQuery.data]);

  function updateFilter<K extends keyof FilterState>(key: K, value: FilterState[K]) {
    setFilters((prev) => ({ ...prev, [key]: value }));
    setOffset(0);
  }

  function resetFilters() {
    setFilters(EMPTY_FILTERS);
    setOffset(0);
  }

  const hasActiveFilter =
    Boolean(filters.toolSlug) || Boolean(filters.status) || Boolean(filters.since) || Boolean(filters.until);

  const total = runsQuery.data?.pagination.total ?? 0;
  const runs = runsQuery.data?.data ?? [];
  const showingFrom = total === 0 ? 0 : offset + 1;
  const showingTo = Math.min(offset + runs.length, total);
  const hasPrev = offset > 0;
  const hasNext = offset + runs.length < total;

  return (
    <TooltipProvider delayDuration={150}>
      <div className="mx-auto max-w-6xl px-4 py-8 md:py-12">
        <header className="mb-6 md:mb-8">
          <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">
            {t('header.title', { defaultValue: 'Run history' })}
          </h1>
          <p className="mt-2 text-muted-foreground max-w-2xl">
            {t('header.subtitle', {
              defaultValue:
                "Every conversion you've run on Fyxel. Filter by tool, status, or date range to zero in on a past run.",
            })}
          </p>
        </header>

        <FilterBar
          filters={filters}
          tools={flatTools}
          catalogLoading={catalogQuery.isPending}
          hasActiveFilter={hasActiveFilter}
          onChange={updateFilter}
          onReset={resetFilters}
        />

        {runsQuery.isPending ? (
          <RunsTableSkeleton />
        ) : runsQuery.isError ? (
          <RunsError onRetry={() => void runsQuery.refetch()} error={runsQuery.error} />
        ) : runs.length === 0 ? (
          <EmptyState hasActiveFilter={hasActiveFilter} onResetFilters={resetFilters} />
        ) : (
          <>
            <div className="mt-6 overflow-hidden rounded-lg border bg-card">
              <table className="w-full text-sm" data-testid="history-table">
                <caption className="sr-only">
                  {t('table.caption', { defaultValue: 'Your tool run history' })}
                </caption>
                <thead className="bg-muted/50 text-muted-foreground">
                  <tr className="text-left">
                    <th scope="col" className="px-4 py-3 font-medium">
                      {t('table.when', { defaultValue: 'When' })}
                    </th>
                    <th scope="col" className="hidden px-4 py-3 font-medium md:table-cell">
                      {t('table.tool', { defaultValue: 'Tool' })}
                    </th>
                    <th scope="col" className="px-4 py-3 font-medium">
                      {t('table.status', { defaultValue: 'Status' })}
                    </th>
                    <th scope="col" className="hidden px-4 py-3 font-medium lg:table-cell">
                      {t('table.duration', { defaultValue: 'Duration' })}
                    </th>
                    <th scope="col" className="hidden px-4 py-3 font-medium lg:table-cell">
                      {t('table.size', { defaultValue: 'Size' })}
                    </th>
                    <th scope="col" className="px-4 py-3 text-right font-medium">
                      {t('table.actions', { defaultValue: 'Actions' })}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {runs.map((run) => (
                    <RunRowItem
                      key={run.id}
                      run={run}
                      toolRef={toolsById.get(run.tool_id)}
                      catalogReady={Boolean(catalogQuery.data)}
                    />
                  ))}
                </tbody>
              </table>
            </div>

            <Pagination
              showingFrom={showingFrom}
              showingTo={showingTo}
              total={total}
              hasPrev={hasPrev}
              hasNext={hasNext}
              onPrev={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
              onNext={() => setOffset((o) => o + PAGE_SIZE)}
            />
          </>
        )}

        <RetentionNotice />
      </div>
    </TooltipProvider>
  );

  // toolsBySlug currently used only to validate the selected slug still
  // resolves; explicit reference silences unused-var warnings without
  // sacrificing the lookup map for downstream consumers.
  void toolsBySlug;
}

// ---------------------------------------------------------------------------
// Filter bar
// ---------------------------------------------------------------------------

interface FilterBarProps {
  filters: FilterState;
  tools: ToolRef[];
  catalogLoading: boolean;
  hasActiveFilter: boolean;
  onChange: <K extends keyof FilterState>(key: K, value: FilterState[K]) => void;
  onReset: () => void;
}

function FilterBar({ filters, tools, catalogLoading, hasActiveFilter, onChange, onReset }: FilterBarProps) {
  const { t } = useTranslation('history');
  return (
    <section
      aria-label={t('filters.aria_label', { defaultValue: 'Filter runs' })}
      className="mt-4 grid gap-3 rounded-lg border bg-card p-4 md:grid-cols-2 lg:grid-cols-5"
    >
      <div className="flex flex-col gap-1.5 lg:col-span-2">
        <Label htmlFor="history-tool-filter">{t('filters.tool_label', { defaultValue: 'Tool' })}</Label>
        <Select
          value={filters.toolSlug ?? ALL_TOOLS_VALUE}
          onValueChange={(value) => onChange('toolSlug', value === ALL_TOOLS_VALUE ? undefined : value)}
          disabled={catalogLoading && tools.length === 0}
        >
          <SelectTrigger id="history-tool-filter" data-testid="history-filter-tool">
            <SelectValue
              placeholder={
                catalogLoading
                  ? t('filters.tool_loading', { defaultValue: 'Loading tools…' })
                  : t('filters.all_tools', { defaultValue: 'All tools' })
              }
            />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_TOOLS_VALUE}>
              {t('filters.all_tools', { defaultValue: 'All tools' })}
            </SelectItem>
            {tools.map((ref) => (
              <SelectItem key={ref.tool.id} value={ref.tool.slug}>
                {ref.tool.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="history-status-filter">{t('filters.status_label', { defaultValue: 'Status' })}</Label>
        <Select
          value={filters.status ?? ALL_STATUSES_VALUE}
          onValueChange={(value) =>
            onChange('status', value === ALL_STATUSES_VALUE ? undefined : (value as RunStatus))
          }
        >
          <SelectTrigger id="history-status-filter" data-testid="history-filter-status">
            <SelectValue placeholder={t('filters.all_statuses', { defaultValue: 'All statuses' })} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_STATUSES_VALUE}>
              {t('filters.all_statuses', { defaultValue: 'All statuses' })}
            </SelectItem>
            {RUN_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {t(`status.${s}`, { defaultValue: STATUS_LABEL_FALLBACK[s] })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="history-since-filter">{t('filters.from_label', { defaultValue: 'From' })}</Label>
        <Input
          id="history-since-filter"
          type="date"
          value={filters.since ?? ''}
          onChange={(e) => onChange('since', e.target.value ? e.target.value : undefined)}
          data-testid="history-filter-since"
          max={filters.until}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="history-until-filter">{t('filters.to_label', { defaultValue: 'To' })}</Label>
        <Input
          id="history-until-filter"
          type="date"
          value={filters.until ?? ''}
          onChange={(e) => onChange('until', e.target.value ? e.target.value : undefined)}
          data-testid="history-filter-until"
          min={filters.since}
        />
      </div>

      <div className="flex items-end md:col-span-2 lg:col-span-5">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onReset}
          disabled={!hasActiveFilter}
          data-testid="history-reset-filters"
          className="ml-auto"
        >
          {t('filters.reset', { defaultValue: 'Reset filters' })}
        </Button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Row
// ---------------------------------------------------------------------------

interface RunRowItemProps {
  run: RunRow;
  toolRef: ToolRef | undefined;
  catalogReady: boolean;
}

function RunRowItem({ run, toolRef, catalogReady }: RunRowItemProps) {
  const { t } = useTranslation('history');
  const expired = isOutputExpired(run);
  const rerunHref = toolRef ? `/tools/${toolRef.category.slug}/${toolRef.tool.slug}?fromRun=${run.id}` : null;
  const toolUnavailable = t('table.tool_unavailable', { defaultValue: 'Tool unavailable' });
  const rerunLabel = t('row.rerun', { defaultValue: 'Re-run' });

  return (
    <tr className="hover:bg-muted/40">
      <td className="px-4 py-3 align-top">
        <div className="font-medium text-foreground">{formatRelativeTime(run.created_at)}</div>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground md:hidden">
          {toolRef ? <span>{toolRef.tool.name}</span> : <span>{toolUnavailable}</span>}
          <span aria-hidden="true">·</span>
          <span>{formatDuration(run.duration_ms)}</span>
          <span aria-hidden="true">·</span>
          <span>{formatBytes((run.byte_size_input ?? 0) + (run.byte_size_output ?? 0))}</span>
        </div>
        {run.status === 'failed' && run.error_message ? (
          <div className="mt-1 max-w-md truncate text-xs text-destructive" title={run.error_message}>
            {run.error_code ? `[${run.error_code}] ` : ''}
            {run.error_message}
          </div>
        ) : null}
      </td>
      <td className="hidden px-4 py-3 align-top md:table-cell">
        {toolRef ? (
          <Link
            to={`/tools/${toolRef.category.slug}/${toolRef.tool.slug}`}
            className="inline-flex items-center gap-1 text-foreground hover:underline focus-visible:underline focus-visible:outline-none"
          >
            {toolRef.tool.name}
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        ) : (
          <span className="text-muted-foreground" title={`tool_id ${run.tool_id}`}>
            {toolUnavailable}
          </span>
        )}
      </td>
      <td className="px-4 py-3 align-top">
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge status={run.status} />
          {expired ? (
            <Badge
              variant="secondary"
              className="text-[10px]"
              title={t('row.output_expired_title', {
                defaultValue: 'The output for this run is past its retention window.',
              })}
            >
              {t('row.output_expired', { defaultValue: 'Output expired' })}
            </Badge>
          ) : null}
        </div>
      </td>
      <td className="hidden px-4 py-3 align-top text-muted-foreground lg:table-cell">
        {formatDuration(run.duration_ms)}
      </td>
      <td className="hidden px-4 py-3 align-top text-muted-foreground lg:table-cell">
        {formatBytes((run.byte_size_input ?? 0) + (run.byte_size_output ?? 0))}
      </td>
      <td className="px-4 py-3 align-top text-right">
        <div className="flex justify-end gap-2">
          {rerunHref ? (
            <Button asChild size="sm" variant="outline" data-testid="history-rerun-cta">
              <Link
                to={rerunHref}
                aria-label={t('row.rerun_aria', {
                  tool: toolRef?.tool.name ?? t('row.rerun_tool_fallback', { defaultValue: 'tool' }),
                  defaultValue: 'Re-run {tool}',
                })}
              >
                <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                {rerunLabel}
              </Link>
            </Button>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button size="sm" variant="outline" disabled>
                    <RotateCcw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
                    {rerunLabel}
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {catalogReady
                  ? t('row.rerun_unavailable', {
                      defaultValue: 'This tool is no longer available in the catalog.',
                    })
                  : t('row.rerun_loading', {
                      defaultValue:
                        "Tool catalog is loading — re-run unlocks once we resolve this run's tool.",
                    })}
              </TooltipContent>
            </Tooltip>
          )}
        </div>
      </td>
    </tr>
  );
}

// ---------------------------------------------------------------------------
// Status pill
// ---------------------------------------------------------------------------

function StatusBadge({ status }: { status: RunStatus }) {
  const { t } = useTranslation('history');
  // Tailwind tokens only — never raw hex (CLAUDE.md theme rule).
  // Dark-mode-safe via `dark:` variants on the muted/destructive palette.
  const styles: Record<RunStatus, string> = {
    pending: 'bg-muted text-muted-foreground',
    running: 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
    succeeded: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300',
    failed: 'bg-destructive/10 text-destructive',
    expired: 'bg-amber-500/10 text-amber-700 dark:text-amber-300',
  };
  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${styles[status]}`}
      data-testid={`history-status-${status}`}
    >
      {t(`status.${status}`, { defaultValue: STATUS_LABEL_FALLBACK[status] })}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Retention disclosure (PRD-08 §7 / §11). Mirrors the drafts page tone so
// users get the same plan-driven copy on both surfaces.
// ---------------------------------------------------------------------------

function RetentionNotice() {
  const { t } = useTranslation('history');
  return (
    <aside
      className="mt-8 rounded-lg border border-dashed bg-muted/30 p-4 text-sm text-muted-foreground"
      aria-label={t('retention.aria_label', { defaultValue: 'Run-history retention notice' })}
    >
      <p className="font-medium text-foreground">
        {t('retention.title', { defaultValue: 'Retention' })}
      </p>
      <p className="mt-1">
        {t('retention.body', {
          defaultValue:
            'Run records are kept for your entire account history, but stored output payloads expire on a plan-driven window — Free 1 day, Pro 7 days, Pro+ and Team 30 days. Once the output is past its window the row stays visible here with an “Output expired” badge. Exact entitlements load from your account once the plan integration ships.',
        })}
      </p>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// States: loading / error / empty / pagination
// ---------------------------------------------------------------------------

function RunsTableSkeleton() {
  return (
    <div className="mt-6 overflow-hidden rounded-lg border bg-card">
      <div className="border-b bg-muted/40 px-4 py-3">
        <Skeleton className="h-4 w-24" />
      </div>
      <ul className="divide-y">
        {Array.from({ length: 6 }).map((_, i) => (
          <li key={i} className="flex items-center justify-between gap-4 px-4 py-4">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3 w-1/4" />
            </div>
            <Skeleton className="h-6 w-20" />
            <Skeleton className="h-8 w-24" />
          </li>
        ))}
      </ul>
    </div>
  );
}

function RunsError({ onRetry, error }: { onRetry: () => void; error: ApiError | null }) {
  const { t } = useTranslation('history');
  const isUnauthorized = error instanceof ApiError && (error.status === 401 || error.status === 403);
  return (
    <div
      role="alert"
      className="mt-6 flex flex-col items-center gap-3 rounded-lg border border-destructive/40 bg-destructive/5 p-8 text-center"
    >
      <AlertTriangle className="h-8 w-8 text-destructive" aria-hidden="true" />
      <h2 className="text-lg font-semibold">
        {t('error.title', { defaultValue: "Couldn't load run history" })}
      </h2>
      <p className="max-w-md text-sm text-muted-foreground">
        {isUnauthorized
          ? t('error.unauthorized', {
              defaultValue: 'Your session may have expired. Please sign in again.',
            })
          : (error?.message ??
            t('error.generic', {
              defaultValue: 'Something went wrong loading your runs. Try again in a moment.',
            }))}
      </p>
      <Button variant="outline" onClick={onRetry}>
        <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
        {t('error.retry', { defaultValue: 'Retry' })}
      </Button>
    </div>
  );
}

function EmptyState({
  hasActiveFilter,
  onResetFilters,
}: {
  hasActiveFilter: boolean;
  onResetFilters: () => void;
}) {
  const { t } = useTranslation('history');
  if (hasActiveFilter) {
    return (
      <div className="mt-6 flex flex-col items-center gap-3 rounded-lg border border-dashed bg-card p-10 text-center">
        <h2 className="text-lg font-semibold">
          {t('empty.filtered_title', { defaultValue: 'No runs match those filters' })}
        </h2>
        <p className="max-w-md text-sm text-muted-foreground">
          {t('empty.filtered_body', {
            defaultValue:
              'Try widening the date range, clearing the status filter, or picking a different tool.',
          })}
        </p>
        <Button variant="outline" onClick={onResetFilters}>
          {t('empty.filtered_reset', { defaultValue: 'Reset filters' })}
        </Button>
      </div>
    );
  }
  return (
    <div className="mt-6 flex flex-col items-center gap-3 rounded-lg border border-dashed bg-card p-10 text-center">
      <h2 className="text-lg font-semibold">{t('empty.title', { defaultValue: 'No runs yet' })}</h2>
      <p className="max-w-md text-sm text-muted-foreground">
        {t('empty.body', {
          defaultValue:
            'Once you run a tool, the result lands here automatically. Outputs stay downloadable for a plan-driven retention window — see below.',
        })}
      </p>
      <Button asChild>
        <Link to="/tools">{t('empty.cta', { defaultValue: 'Browse tools' })}</Link>
      </Button>
    </div>
  );
}

interface PaginationProps {
  showingFrom: number;
  showingTo: number;
  total: number;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
}

function Pagination({ showingFrom, showingTo, total, hasPrev, hasNext, onPrev, onNext }: PaginationProps) {
  const { t } = useTranslation('history');
  if (total === 0) return null;
  return (
    <nav
      aria-label={t('pagination.aria_label', { defaultValue: 'Pagination' })}
      className="mt-4 flex items-center justify-between gap-3 text-sm text-muted-foreground"
    >
      <span>
        {t('pagination.showing', {
          from: showingFrom,
          to: showingTo,
          total,
          defaultValue: 'Showing {from}–{to} of {total}',
        })}
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" onClick={onPrev} disabled={!hasPrev}>
          {t('pagination.previous', { defaultValue: 'Previous' })}
        </Button>
        <Button variant="outline" size="sm" onClick={onNext} disabled={!hasNext}>
          {t('pagination.next', { defaultValue: 'Next' })}
        </Button>
      </div>
    </nav>
  );
}

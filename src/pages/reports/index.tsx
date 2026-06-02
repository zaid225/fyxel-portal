// /reports page (T-259, PRD-16 §10.3).
//
// Authenticated own-reports list — every report the signed-in user has
// submitted, paginated, with status + kind filters. Companion to the
// header `<FeedbackButton>` (which submits to POST /api/feedback) and the
// per-tool report panel (T-258, separate epic).
//
// Backend: GET /api/me/reports (see nexvert-backend/src/routes/me/reports.ts)
//   ?page (1+) & limit (1-100) & status (open|in_review|resolved|dismissed|duplicate)
//   & kind (tool_bug|abuse|copyright|security|feedback|inappropriate_content|spam|other)
//
// Routing classification:
//   - **Protected** — reports are user-private (PRD-16 §11.3).
//   - **NOT VerifiedEmailGated** — matches /favorites + /history + /drafts.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Flag, AlertCircle, ChevronLeft, ChevronRight,
  CheckCircle2, XCircle, Clock, Files, ExternalLink,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  useMyReports,
  type MyReportRow,
  type ReportStatus,
  type ReportKind,
} from '@/hooks/useMyReports';

const STATUS_FILTERS: Array<{ value: 'all' | ReportStatus; labelKey: string }> = [
  { value: 'all', labelKey: 'filter.status_all' },
  { value: 'open', labelKey: 'status.open' },
  { value: 'in_review', labelKey: 'status.in_review' },
  { value: 'resolved', labelKey: 'status.resolved' },
  { value: 'dismissed', labelKey: 'status.dismissed' },
  { value: 'duplicate', labelKey: 'status.duplicate' },
];

const KIND_FILTERS: Array<{ value: 'all' | ReportKind; labelKey: string }> = [
  { value: 'all', labelKey: 'filter.kind_all' },
  { value: 'tool_bug', labelKey: 'kind.tool_bug' },
  { value: 'abuse', labelKey: 'kind.abuse' },
  { value: 'copyright', labelKey: 'kind.copyright' },
  { value: 'security', labelKey: 'kind.security' },
  { value: 'feedback', labelKey: 'kind.feedback' },
  { value: 'inappropriate_content', labelKey: 'kind.inappropriate_content' },
  { value: 'spam', labelKey: 'kind.spam' },
  { value: 'other', labelKey: 'kind.other' },
];

const PAGE_SIZE = 20;

export default function ReportsPage() {
  const { t } = useTranslation('reports');
  const [page, setPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<'all' | ReportStatus>('all');
  const [kindFilter, setKindFilter] = useState<'all' | ReportKind>('all');

  const query = useMyReports({
    page,
    limit: PAGE_SIZE,
    status: statusFilter === 'all' ? undefined : statusFilter,
    kind: kindFilter === 'all' ? undefined : kindFilter,
  });

  const reports = query.data?.data.reports ?? [];
  const pagination = query.data?.data.pagination;

  function resetFilters() {
    setStatusFilter('all');
    setKindFilter('all');
    setPage(1);
  }

  return (
    <div className="container mx-auto max-w-5xl space-y-6 px-4 py-6" data-testid="reports-page">
      {/* Page header */}
      <div className="space-y-1.5">
        <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
          <Flag className="h-7 w-7 text-primary" aria-hidden="true" />
          {t('page.title')}
        </h1>
        <p className="text-sm text-muted-foreground">{t('page.subtitle')}</p>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-3" data-testid="reports-filters">
          <div className="space-y-1.5">
            <Label htmlFor="reports-status-filter" className="text-xs">{t('filter.status_label')}</Label>
            <Select
              value={statusFilter}
              onValueChange={(v) => { setStatusFilter(v as 'all' | ReportStatus); setPage(1); }}
            >
              <SelectTrigger id="reports-status-filter" data-testid="reports-status-filter">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {STATUS_FILTERS.map((s) => (
                  <SelectItem key={s.value} value={s.value}>{t(s.labelKey)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="reports-kind-filter" className="text-xs">{t('filter.kind_label')}</Label>
            <Select
              value={kindFilter}
              onValueChange={(v) => { setKindFilter(v as 'all' | ReportKind); setPage(1); }}
            >
              <SelectTrigger id="reports-kind-filter" data-testid="reports-kind-filter">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {KIND_FILTERS.map((k) => (
                  <SelectItem key={k.value} value={k.value}>{t(k.labelKey)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 flex flex-col justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={resetFilters}
              disabled={statusFilter === 'all' && kindFilter === 'all'}
              data-testid="reports-reset-filters"
            >
              {t('filter.reset')}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Error state */}
      {query.isError ? (
        <Alert variant="destructive" data-testid="reports-error">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>{t('error.title')}</AlertTitle>
          <AlertDescription>{t('error.body')}</AlertDescription>
        </Alert>
      ) : null}

      {/* Loading state */}
      {query.isLoading ? (
        <div className="space-y-2" data-testid="reports-loading">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
      ) : null}

      {/* Empty state */}
      {!query.isLoading && !query.isError && reports.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center" data-testid="reports-empty">
            <Files className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-medium">{t('empty.title')}</p>
              <p className="text-sm text-muted-foreground max-w-md">{t('empty.body')}</p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/tools">{t('empty.cta')}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {/* List */}
      {!query.isLoading && reports.length > 0 ? (
        <>
          <ul className="space-y-2" data-testid="reports-list">
            {reports.map((report) => (
              <ReportRow key={report.id} report={report} />
            ))}
          </ul>

          {/* Pagination footer */}
          {pagination ? (
            <div className="flex items-center justify-between gap-3 pt-2" data-testid="reports-pagination">
              <span className="text-xs text-muted-foreground" data-testid="reports-count">
                {t('pagination.count', {
                  start: (pagination.page - 1) * pagination.limit + 1,
                  end: Math.min(pagination.total, pagination.page * pagination.limit),
                  total: pagination.total,
                })}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={pagination.page <= 1}
                  data-testid="reports-prev"
                  className="gap-1"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  {t('pagination.prev')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPage((p) => p + 1)}
                  disabled={!pagination.hasMore}
                  data-testid="reports-next"
                  className="gap-1"
                >
                  {t('pagination.next')}
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Per-row rendering
// ─────────────────────────────────────────────────────────────────────

function ReportRow({ report }: { report: MyReportRow }) {
  const { t } = useTranslation('reports');
  return (
    <li>
      <Card
        data-testid={`reports-row-${report.id}`}
        data-status={report.status}
        data-kind={report.kind}
        className="overflow-hidden"
      >
        <CardContent className="p-4 space-y-2">
          {/* Header: reference + status + kind */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <code className="text-xs font-mono text-muted-foreground shrink-0">
                NX-RP-{report.reference}
              </code>
              <StatusBadge status={report.status} />
            </div>
            <Badge variant="outline" className="text-[10px] shrink-0">
              {t(`kind.${report.kind}`, { defaultValue: report.kind })}
            </Badge>
          </div>

          {/* Tool link */}
          {report.tool ? (
            <Link
              to={`/tools/${report.tool.category_slug}/${report.tool.slug}`}
              className="flex items-center gap-1 text-sm font-medium hover:underline"
              data-testid={`reports-row-${report.id}-tool`}
            >
              {report.tool.name}
              <ExternalLink className="h-3 w-3" aria-hidden="true" />
            </Link>
          ) : null}

          {/* Description */}
          <p className="text-sm text-muted-foreground line-clamp-2">{report.description}</p>

          {/* Resolution note (when present) */}
          {report.resolution_note ? (
            <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs space-y-0.5">
              <div className="text-[10px] uppercase tracking-wide text-muted-foreground">
                {t('row.resolution_note_label')}
              </div>
              <p className="whitespace-pre-wrap">{report.resolution_note}</p>
            </div>
          ) : null}

          {/* Footer: timestamps */}
          <div className="flex flex-wrap items-center gap-3 text-[10px] text-muted-foreground tabular-nums pt-1">
            <span>{t('row.submitted_at', { ts: formatDate(report.created_at) })}</span>
            {report.resolved_at ? (
              <span>{t('row.resolved_at', { ts: formatDate(report.resolved_at) })}</span>
            ) : null}
          </div>
        </CardContent>
      </Card>
    </li>
  );
}

function StatusBadge({ status }: { status: ReportStatus }) {
  const { t } = useTranslation('reports');
  const cfg = STATUS_CONFIG[status];
  const Icon = cfg.icon;
  return (
    <Badge variant="outline" className={`gap-1 ${cfg.cls}`} data-testid={`reports-status-badge-${status}`}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {t(`status.${status}`)}
    </Badge>
  );
}

const STATUS_CONFIG: Record<ReportStatus, { icon: typeof CheckCircle2; cls: string }> = {
  open: { icon: Clock, cls: 'border-blue-500/40 text-blue-700 dark:text-blue-300' },
  in_review: { icon: Clock, cls: 'border-amber-500/40 text-amber-700 dark:text-amber-300' },
  resolved: { icon: CheckCircle2, cls: 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300' },
  dismissed: { icon: XCircle, cls: 'border-rose-500/40 text-rose-700 dark:text-rose-300' },
  duplicate: { icon: Files, cls: 'border-purple-500/40 text-purple-700 dark:text-purple-300' },
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

// Portfolios tab — group domains, track combined value, revalue on demand,
// and mint a shareable public snapshot.
//
// Member list: `GET /api/domains/portfolios/:id/domains` (added post-1B,
// see routes/domains/portfolios.ts) returns every member with its
// `domain_id`, `added_at`, and latest known valuation — fetched once per
// expand so a portfolio's members from ANY prior session are visible
// immediately, no billed Revalue required first. Local patches from
// add-member and Revalue are merged on top of that fetched list so the UI
// never has to re-fetch after a mutation it already knows the result of.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, Download, FileText, Plus, RefreshCw, Share2, Trash2, X } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import { useAuth } from '@/hooks/useAuth';
import { ApiError } from '@/lib/api';
import { createJob, isServerMediaAvailable } from '@/lib/mediaApi';
import { formatInrApprox, formatUsd } from '@/lib/tools/domains-format';
import {
  addPortfolioDomain,
  createPortfolio,
  createSharedReport,
  deletePortfolio,
  getPortfolioMembers,
  isValuationRow,
  listPortfolios,
  removePortfolioDomain,
  requestPortfolioReport,
  revaluePortfolio,
  type BulkJobStatus,
  type PortfolioMember,
  type PortfolioSummary,
  type ReportFormat,
} from '@/lib/domainsApi';
import { captureProgramEvent } from '@/lib/analytics/program-events';
import { QuotaUpsellActions } from '@/components/tools/QuotaUpsellActions';
import { useExportJobPoll } from './useExportJobPoll';
import { formatRelativeTime } from './domains-time';

const UPSELL_CODES = new Set(['QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED', 'PLAN_GATE_REQUIRED']);

export function DomainsPortfoliosTab() {
  const { t } = useTranslation('domains');
  const { getAuthToken } = useAuth();

  const [portfolios, setPortfolios] = useState<PortfolioSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [createName, setCreateName] = useState('');
  const [creating, setCreating] = useState(false);
  const [createErrorCode, setCreateErrorCode] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PortfolioSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function refresh() {
    try {
      const token = await getAuthToken();
      if (!token) return;
      const list = await listPortfolios(token);
      setPortfolios(list);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t('errors.unknown_title'));
      setPortfolios([]);
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreate() {
    const name = createName.trim();
    if (!name || creating) return;
    setCreating(true);
    setCreateErrorCode(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setCreateErrorCode('FORBIDDEN');
        return;
      }
      const created = await createPortfolio(token, { name });
      setPortfolios((prev) => [
        { id: created.id, name: created.name, domain_count: 0, total_marketplace_usd: 0, created_at: created.created_at },
        ...(prev ?? []),
      ]);
      setCreateName('');
      captureProgramEvent('portfolio_created', {});
    } catch (err) {
      setCreateErrorCode(err instanceof ApiError ? err.code : 'UNKNOWN');
    } finally {
      setCreating(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const token = await getAuthToken();
      if (!token) return;
      await deletePortfolio(token, deleteTarget.id);
      setPortfolios((prev) => (prev ?? []).filter((p) => p.id !== deleteTarget.id));
      if (expandedId === deleteTarget.id) setExpandedId(null);
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('errors.unknown_title'));
    } finally {
      setDeleting(false);
    }
  }

  const isLimitError = !!createErrorCode && UPSELL_CODES.has(createErrorCode);
  const isForbidden = createErrorCode === 'FORBIDDEN';

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">{t('portfolios.intro')}</p>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('portfolios.create_cta')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Input
              value={createName}
              onChange={(e) => setCreateName(e.target.value)}
              placeholder={t('portfolios.create_placeholder')}
              aria-label={t('portfolios.create_label')}
              className="max-w-xs"
              data-testid="portfolio-create-input"
              onKeyDown={(e) => e.key === 'Enter' && void handleCreate()}
            />
            <Button
              onClick={() => void handleCreate()}
              disabled={!createName.trim() || creating}
              className="gap-1.5"
              data-testid="portfolio-create-submit"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('portfolios.create_cta')}
            </Button>
          </div>
          {createErrorCode ? (
            isLimitError ? (
              <QuotaUpsellActions errorCode={createErrorCode} />
            ) : isForbidden ? (
              <Alert data-testid="portfolio-create-forbidden">
                <AlertTitle>{t('errors.forbidden_title')}</AlertTitle>
                <AlertDescription>{t('errors.forbidden_body')}</AlertDescription>
              </Alert>
            ) : (
              <Alert variant="destructive" data-testid="portfolio-create-error">
                <AlertTitle>{t('errors.unknown_title')}</AlertTitle>
              </Alert>
            )
          ) : null}
        </CardContent>
      </Card>

      {portfolios === null ? (
        <div className="space-y-2">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
      ) : loadError ? (
        <Alert variant="destructive">
          <AlertTitle>{t('errors.unknown_title')}</AlertTitle>
          <AlertDescription className="font-mono text-xs">{loadError}</AlertDescription>
        </Alert>
      ) : portfolios.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-sm font-medium">{t('portfolios.empty_title')}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t('portfolios.empty_body')}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3" data-testid="portfolios-list">
          {portfolios.map((p) => (
            <PortfolioRow
              key={p.id}
              portfolio={p}
              expanded={expandedId === p.id}
              onToggle={() => setExpandedId((cur) => (cur === p.id ? null : p.id))}
              onRequestDelete={() => setDeleteTarget(p)}
              onRevalued={(updated) =>
                setPortfolios((prev) => (prev ?? []).map((row) => (row.id === updated.id ? updated : row)))
              }
              onMemberAdded={() =>
                setPortfolios((prev) =>
                  (prev ?? []).map((row) => (row.id === p.id ? { ...row, domain_count: row.domain_count + 1 } : row)),
                )
              }
              onMemberRemoved={() =>
                setPortfolios((prev) =>
                  (prev ?? []).map((row) =>
                    row.id === p.id ? { ...row, domain_count: Math.max(0, row.domain_count - 1) } : row,
                  ),
                )
              }
            />
          ))}
        </div>
      )}

      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('portfolios.delete_confirm_title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('portfolios.delete_confirm_body', { name: deleteTarget?.name ?? '' })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t('portfolios.delete_cancel')}</AlertDialogCancel>
            <AlertDialogAction disabled={deleting} onClick={() => void handleConfirmDelete()}>
              {t('portfolios.delete_confirm_action')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PortfolioRow({
  portfolio,
  expanded,
  onToggle,
  onRequestDelete,
  onRevalued,
  onMemberAdded,
  onMemberRemoved,
}: {
  portfolio: PortfolioSummary;
  expanded: boolean;
  onToggle: () => void;
  onRequestDelete: () => void;
  onRevalued: (updated: PortfolioSummary) => void;
  onMemberAdded: () => void;
  onMemberRemoved: () => void;
}) {
  const { t, i18n } = useTranslation('domains');
  const { getAuthToken } = useAuth();
  const { poll, download } = useExportJobPoll();

  const [members, setMembers] = useState<PortfolioMember[] | null>(null);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [addDomain, setAddDomain] = useState('');
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState<string | null>(null);
  const [revaluing, setRevaluing] = useState(false);
  const [revalueErrorCode, setRevalueErrorCode] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [reportPhase, setReportPhase] = useState<'idle' | 'submitting' | 'lane_unavailable' | 'polling' | 'done'>(
    'idle',
  );
  const [reportExportId, setReportExportId] = useState<string | null>(null);
  const [reportStatus, setReportStatus] = useState<BulkJobStatus | null>(null);
  const [reportErrorCode, setReportErrorCode] = useState<string | null>(null);

  // Fetch the full member list the first time this row expands. Not
  // refetched on subsequent collapses/re-expands within the same mount —
  // local mutations (add/remove/revalue) keep `members` in sync afterward.
  useEffect(() => {
    if (!expanded || members !== null) return;
    (async () => {
      try {
        const token = await getAuthToken();
        if (!token) return;
        const list = await getPortfolioMembers(token, portfolio.id);
        setMembers(list);
      } catch (err) {
        setMembersError(err instanceof Error ? err.message : t('errors.unknown_title'));
        setMembers([]);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded]);

  async function handleAddDomain() {
    const domain = addDomain.trim();
    if (!domain || adding) return;
    setAdding(true);
    setAddError(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setAddError('FORBIDDEN');
        return;
      }
      const member = await addPortfolioDomain(token, portfolio.id, { domain });
      setMembers((prev) => {
        const list = prev ?? [];
        const withoutDuplicate = list.filter((m) => m.domain_id !== member.domain_id);
        return [member, ...withoutDuplicate];
      });
      setAddDomain('');
      onMemberAdded();
      captureProgramEvent('portfolio_domain_added', {});
    } catch (err) {
      setAddError(err instanceof ApiError ? err.code : 'UNKNOWN');
    } finally {
      setAdding(false);
    }
  }

  async function handleRemove(member: PortfolioMember) {
    if (removingId) return;
    setRemovingId(member.domain_id);
    try {
      const token = await getAuthToken();
      if (!token) return;
      await removePortfolioDomain(token, portfolio.id, member.domain_id);
      setMembers((prev) => (prev ?? []).filter((m) => m.domain_id !== member.domain_id));
      onMemberRemoved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('errors.unknown_title'));
    } finally {
      setRemovingId(null);
    }
  }

  async function handleRevalue() {
    if (revaluing) return;
    setRevaluing(true);
    setRevalueErrorCode(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setRevalueErrorCode('FORBIDDEN');
        return;
      }
      const result = await revaluePortfolio(token, portfolio.id);
      // Revalue's rows are ASCII-keyed (no domain_id — POST /:id/revalue
      // calls lookupDomains directly, bypassing the domain_id-attaching
      // wrapper /value uses) — match against the already-loaded member list
      // by domain to update each one's valuation in place.
      setMembers((prev) => {
        if (!prev) return prev;
        const byDomain = new Map(result.results.filter(isValuationRow).map((row) => [row.domain, row]));
        return prev.map((m) => {
          const fresh = byDomain.get(m.domain);
          if (!fresh) return m;
          return {
            ...m,
            valuation: {
              auction_usd: fresh.auction_usd,
              marketplace_usd: fresh.marketplace_usd,
              brokerage_usd: fresh.brokerage_usd,
              valued_at: fresh.valued_at,
              model_version: fresh.model_version,
              source: fresh.source,
            },
          };
        });
      });
      toast.success(t('portfolios.revalue_result', { count: result.results.length, billed: result.billedCount }));
      captureProgramEvent('revaluation_completed', { portfolio_id: portfolio.id });
      const total = result.results.reduce((sum, row) => (isValuationRow(row) ? sum + row.marketplace_usd : sum), 0);
      onRevalued({ ...portfolio, total_marketplace_usd: total });
    } catch (err) {
      setRevalueErrorCode(err instanceof ApiError ? err.code : 'UNKNOWN');
    } finally {
      setRevaluing(false);
    }
  }

  async function handleShare() {
    try {
      const token = await getAuthToken();
      if (!token) return;
      const report = await createSharedReport(token, { kind: 'portfolio', target_id: portfolio.id });
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      await navigator.clipboard.writeText(`${origin}/r/${report.slug}`);
      toast.success(t('share.copied'));
      captureProgramEvent('report_shared', { kind: 'portfolio' });
    } catch {
      toast.error(t('share.copy_failed'));
    }
  }

  /**
   * PDF report — mirrors the Bulk tab's intake -> createJob -> poll ->
   * download pipeline exactly (`POST .../report` instead of `POST /bulk`,
   * tool `report_pdf` instead of `valuation_bulk`), sharing the same
   * `useExportJobPoll` mechanics. No telemetry event: nothing in
   * `program-events.ts`'s `ProgramEvent` union fits a PDF-export lifecycle
   * (`report_shared` is for the public share-link mint, a different action).
   */
  async function handleGenerateReport(format: ReportFormat) {
    if (reportPhase === 'submitting' || reportPhase === 'polling') return;
    setReportPhase('submitting');
    setReportExportId(null);
    setReportStatus(null);
    setReportErrorCode(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setReportPhase('idle');
        setReportErrorCode('FORBIDDEN');
        return;
      }
      const idempotencyKey = crypto.randomUUID();
      const submitted = await requestPortfolioReport(token, portfolio.id, { idempotency_key: idempotencyKey, format });

      if (!isServerMediaAvailable()) {
        setReportPhase('lane_unavailable');
        setReportExportId(submitted.export_record_id);
        return;
      }

      try {
        await createJob(token, {
          tool: 'report_pdf',
          assetIds: [],
          params: { export_record_id: submitted.export_record_id, idempotency_key: idempotencyKey },
        });
      } catch (jobErr) {
        setReportPhase('idle');
        setReportErrorCode(jobErr instanceof ApiError ? jobErr.code : 'UNKNOWN');
        return;
      }

      setReportPhase('polling');
      setReportExportId(submitted.export_record_id);
      setReportStatus('queued');
      void poll(submitted.export_record_id, (res) => {
        setReportStatus(res.status);
        if (res.status === 'done') {
          setReportPhase('done');
        } else if (res.status === 'failed') {
          toast.error(res.error ?? t('portfolios.pdf_report_job_failed'));
          setReportPhase('idle');
          setReportExportId(null);
          setReportStatus(null);
        }
      });
    } catch (err) {
      setReportPhase('idle');
      setReportErrorCode(err instanceof ApiError ? err.code : 'UNKNOWN');
    }
  }

  async function handleDownloadReport() {
    if (!reportExportId) return;
    try {
      await download(reportExportId);
    } catch {
      toast.error(t('portfolios.pdf_report_download_failed'));
    }
  }

  const isAddLimitError = !!addError && UPSELL_CODES.has(addError);
  const isRevalueLimitError = !!revalueErrorCode && UPSELL_CODES.has(revalueErrorCode);
  const isReportLimitError = !!reportErrorCode && UPSELL_CODES.has(reportErrorCode);
  const isReportBusy = reportPhase === 'submitting' || reportPhase === 'polling';

  return (
    <Card data-testid={`portfolio-row-${portfolio.id}`}>
      <Collapsible open={expanded} onOpenChange={onToggle}>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
              data-testid={`portfolio-toggle-${portfolio.id}`}
            >
              {expanded ? (
                <ChevronDown className="h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronRight className="h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span className="min-w-0">
                <CardTitle className="truncate text-base">{portfolio.name}</CardTitle>
                <span className="text-xs text-muted-foreground">
                  {t('portfolios.domain_count', { count: portfolio.domain_count })}
                </span>
              </span>
            </button>
          </CollapsibleTrigger>
          <div className="flex items-center gap-3">
            <div className="text-right text-sm">
              <div className="font-medium">{formatUsd(portfolio.total_marketplace_usd, i18n.language)}</div>
              <div className="text-xs text-muted-foreground">
                ≈{formatInrApprox(portfolio.total_marketplace_usd, i18n.language)}
              </div>
            </div>
            {reportPhase === 'done' ? (
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => void handleDownloadReport()}
                data-testid={`portfolio-pdf-download-${portfolio.id}`}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {t('portfolios.pdf_report_download_cta')}
              </Button>
            ) : (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="gap-1.5"
                    disabled={isReportBusy}
                    aria-label={t('portfolios.pdf_report_aria', { name: portfolio.name })}
                    data-testid={`portfolio-pdf-report-${portfolio.id}`}
                  >
                    <FileText className={isReportBusy ? 'h-3.5 w-3.5 animate-pulse' : 'h-3.5 w-3.5'} aria-hidden="true" />
                    {t('portfolios.pdf_report_cta')}
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    onClick={() => void handleGenerateReport('report_pdf')}
                    data-testid={`portfolio-pdf-report-format-pdf-${portfolio.id}`}
                  >
                    {t('format.pdf')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => void handleGenerateReport('report_docx')}
                    data-testid={`portfolio-pdf-report-format-docx-${portfolio.id}`}
                  >
                    {t('format.docx')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {isReportBusy && reportStatus ? (
              <Badge variant="secondary" data-testid={`portfolio-pdf-status-${portfolio.id}`}>
                {t(`bulk.status.${reportStatus}`)}
              </Badge>
            ) : null}
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => void handleShare()}
              aria-label={t('portfolios.share_cta')}
              title={t('portfolios.share_cta')}
              data-testid={`portfolio-share-${portfolio.id}`}
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-destructive"
              onClick={onRequestDelete}
              aria-label={t('portfolios.delete_cta')}
              title={t('portfolios.delete_cta')}
              data-testid={`portfolio-delete-${portfolio.id}`}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </CardHeader>

        {reportPhase === 'lane_unavailable' ? (
          <CardContent className="pb-4 pt-0">
            <Alert data-testid={`portfolio-pdf-lane-unavailable-${portfolio.id}`}>
              <AlertTitle>{t('portfolios.pdf_report_lane_unavailable_title')}</AlertTitle>
              <AlertDescription>{t('portfolios.pdf_report_lane_unavailable_body')}</AlertDescription>
            </Alert>
          </CardContent>
        ) : null}
        {reportErrorCode ? (
          <CardContent className="pb-4 pt-0">
            {isReportLimitError ? (
              <Alert className="border-primary/40 bg-primary/5" data-testid={`portfolio-pdf-limit-${portfolio.id}`}>
                <AlertTitle>{t('errors.limit_title')}</AlertTitle>
                <AlertDescription className="space-y-3">
                  <QuotaUpsellActions errorCode={reportErrorCode} />
                </AlertDescription>
              </Alert>
            ) : reportErrorCode === 'FORBIDDEN' ? (
              <Alert data-testid={`portfolio-pdf-forbidden-${portfolio.id}`}>
                <AlertTitle>{t('errors.forbidden_title')}</AlertTitle>
                <AlertDescription>{t('errors.forbidden_body')}</AlertDescription>
              </Alert>
            ) : reportErrorCode === 'NOT_FOUND' ? (
              <Alert variant="destructive" data-testid={`portfolio-pdf-notfound-${portfolio.id}`}>
                <AlertTitle>{t('portfolios.pdf_report_not_found')}</AlertTitle>
              </Alert>
            ) : (
              <Alert variant="destructive" data-testid={`portfolio-pdf-error-${portfolio.id}`}>
                <AlertTitle>{t('errors.unknown_title')}</AlertTitle>
              </Alert>
            )}
          </CardContent>
        ) : null}

        <CollapsibleContent>
          <CardContent className="space-y-4 border-t pt-4">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={addDomain}
                onChange={(e) => setAddDomain(e.target.value)}
                placeholder={t('portfolios.add_domain_placeholder')}
                aria-label={t('portfolios.add_domain_label')}
                className="max-w-xs"
                data-testid={`portfolio-add-input-${portfolio.id}`}
                onKeyDown={(e) => e.key === 'Enter' && void handleAddDomain()}
              />
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => void handleAddDomain()}
                disabled={!addDomain.trim() || adding}
                data-testid={`portfolio-add-submit-${portfolio.id}`}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                {t('portfolios.add_domain_cta')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() => void handleRevalue()}
                disabled={revaluing}
                data-testid={`portfolio-revalue-${portfolio.id}`}
              >
                <RefreshCw className={revaluing ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} aria-hidden="true" />
                {revaluing ? t('portfolios.revalue_running_cta') : t('portfolios.revalue_cta')}
              </Button>
            </div>

            {addError ? (
              isAddLimitError ? (
                <QuotaUpsellActions errorCode={addError} />
              ) : (
                <Alert variant="destructive"><AlertTitle>{t('errors.unknown_title')}</AlertTitle></Alert>
              )
            ) : null}
            {revalueErrorCode ? (
              isRevalueLimitError ? (
                <QuotaUpsellActions errorCode={revalueErrorCode} />
              ) : (
                <Alert variant="destructive"><AlertTitle>{t('errors.unknown_title')}</AlertTitle></Alert>
              )
            ) : null}

            <div>
              <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t('portfolios.members_heading')}
              </h4>
              {members === null ? (
                <Skeleton className="h-16 w-full" />
              ) : membersError ? (
                <Alert variant="destructive">
                  <AlertTitle>{t('errors.unknown_title')}</AlertTitle>
                  <AlertDescription className="font-mono text-xs">{membersError}</AlertDescription>
                </Alert>
              ) : members.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('portfolios.members_empty')}</p>
              ) : (
                <ul className="space-y-1.5">
                  {members.map((m) => (
                    <li
                      key={m.domain_id}
                      className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"
                      data-testid={`portfolio-member-${portfolio.id}-${m.domain}`}
                      title={t('portfolios.member_added', { time: formatRelativeTime(m.added_at, i18n.language) })}
                    >
                      <span className="min-w-0 truncate">{m.domain}</span>
                      <span className="shrink-0 text-muted-foreground">
                        {m.valuation ? formatUsd(m.valuation.marketplace_usd, i18n.language) : t('portfolios.no_valuation')}
                      </span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 shrink-0"
                        disabled={removingId === m.domain_id}
                        onClick={() => void handleRemove(m)}
                        aria-label={t('portfolios.remove_action_aria', { domain: m.domain })}
                        title={t('portfolios.remove_action')}
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

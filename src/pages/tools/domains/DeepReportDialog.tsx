// Deep report ("DNA analysis") dialog — the premium per-domain feature on
// the Domain Valuation hub. Opened from a table row's "Deep report" button
// (`DomainsHubPage`), which passes the ASCII `domain` to fetch. A synthesis
// can take 10-20s (two-stage OpenRouter pipeline — see
// fyxel-backend/src/services/valuation/deep-analysis.ts), so the dialog owns
// its own loading/error/regenerate lifecycle independently of the table.
//
// Redesign pass (user feedback: "doesn't look good") — visual hierarchy:
//   - Header: domain + a radial score ring (SVG, no chart lib) + recommendation
//     badge side by side, the single most important read on open.
//   - Est. value / liquidity horizon as small labeled "stat chip" boxes.
//   - Subject/Author DNA as distinct icon-headed cards, not bare paragraphs.
//   - Audience DNA: the neglected ICP is the visual hero (accent border/bg,
//     "Overlooked" badge, listed FIRST); the obvious ICP is deliberately
//     muted/smaller — this is the whole point of the DNA framework (the
//     neglected segment is the insight that matters).
//   - Reasoning/opportunity render as quiet footer prose, not equal-weight
//     cards — they're supporting narrative, not the headline numbers.
//   - Actions row: Share (domain-kind, hidden when domain_id is null) ·
//     Regenerate (premium) · Export (NEW — reuses the multi-select report
//     pipeline for just this one domain via `useSelectionReport`).
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, FileText, RefreshCw, Share2, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { QuotaUpsellActions } from '@/components/tools/QuotaUpsellActions';
import { ApiError } from '@/lib/api';
import { formatUsd } from '@/lib/tools/domains-format';
import {
  createSharedReport,
  getDeepAnalysis,
  type AudienceIcp,
  type DeepAnalysisResult,
  type ReportFormat,
} from '@/lib/domainsApi';
import { captureProgramEvent } from '@/lib/analytics/program-events';
import { formatRelativeTime } from './domains-time';
import { useSelectionReport } from './useSelectionReport';

const UPSELL_CODES = new Set(['QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED', 'PLAN_GATE_REQUIRED']);
const PROVIDER_ERROR_CODES = ['provider_auth', 'provider_billing'] as const;

const RECOMMENDATION_STYLE: Record<DeepAnalysisResult['analysis']['recommendation'], string> = {
  warm_grow: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  warm_sell: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  drop: 'border-muted-foreground/30 bg-muted text-muted-foreground',
};

export interface DeepReportDialogProps {
  /** ASCII domain to analyze, or null when the dialog is closed. */
  domain: string | null;
  onOpenChange: (open: boolean) => void;
}

interface State {
  status: 'idle' | 'loading' | 'success' | 'error';
  result: DeepAnalysisResult | null;
  errorCode: string | null;
  errorMessage: string | null;
}
const INITIAL: State = { status: 'idle', result: null, errorCode: null, errorMessage: null };

/** `runDeepAnalysis` throws `VALIDATION_ERROR` with `message: "invalid domain: <reason>"` when the underlying `/value` lookup row failed — including the two non-retryable provider outages (`provider_auth`, `provider_billing`, see replicate.ts). Detected by substring since the backend doesn't carry a separate structured code for this. */
function providerErrorFrom(errorCode: string | null, errorMessage: string | null): (typeof PROVIDER_ERROR_CODES)[number] | null {
  if (errorCode !== 'VALIDATION_ERROR' || !errorMessage) return null;
  return PROVIDER_ERROR_CODES.find((code) => errorMessage.includes(code)) ?? null;
}

export function DeepReportDialog({ domain, onOpenChange }: DeepReportDialogProps) {
  const { t } = useTranslation('domains');
  const { getAuthToken } = useAuth();
  const [state, setState] = useState<State>(INITIAL);

  async function run(targetDomain: string, fresh: boolean) {
    setState({ ...INITIAL, status: 'loading' });
    try {
      const token = await getAuthToken();
      if (!token) {
        setState({ status: 'error', result: null, errorCode: 'FORBIDDEN', errorMessage: null });
        return;
      }
      const result = await getDeepAnalysis(token, { domain: targetDomain, fresh });
      setState({ status: 'success', result, errorCode: null, errorMessage: null });
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      const message = err instanceof Error ? err.message : null;
      setState({ status: 'error', result: null, errorCode: code, errorMessage: message });
    }
  }

  useEffect(() => {
    if (domain) void run(domain, false);
    else setState(INITIAL);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [domain]);

  const isOpen = domain !== null;
  const isUpsell = !!state.errorCode && UPSELL_CODES.has(state.errorCode);
  const providerError = providerErrorFrom(state.errorCode, state.errorMessage);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onOpenChange(false)}>
      <DialogContent className="max-h-[85dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle data-testid="domains-deep-title">
            {t('deep.dialog_title', { domain: domain ?? '' })}
          </DialogTitle>
          <DialogDescription className="sr-only">{t('deep.dialog_title', { domain: domain ?? '' })}</DialogDescription>
        </DialogHeader>

        {state.status === 'loading' ? <DeepLoadingState /> : null}

        {state.status === 'error' ? (
          isUpsell ? (
            <Alert data-testid="domains-deep-limit" className="border-primary/40 bg-primary/5">
              <Sparkles className="h-4 w-4" />
              <AlertTitle>{t('errors.limit_title')}</AlertTitle>
              <AlertDescription className="space-y-3">
                <QuotaUpsellActions errorCode={state.errorCode} />
              </AlertDescription>
            </Alert>
          ) : state.errorCode === 'FORBIDDEN' ? (
            <Alert data-testid="domains-deep-forbidden">
              <AlertTitle>{t('errors.forbidden_title')}</AlertTitle>
              <AlertDescription>{t('errors.forbidden_body')}</AlertDescription>
            </Alert>
          ) : state.errorCode === 'NOT_IMPLEMENTED' ? (
            <Alert data-testid="domains-deep-not-implemented">
              <AlertTitle>{t('errors.not_implemented_title')}</AlertTitle>
              <AlertDescription>{t('errors.not_implemented_body')}</AlertDescription>
            </Alert>
          ) : providerError ? (
            <Alert data-testid="domains-deep-provider-unavailable">
              <AlertTitle>{t('deep.provider_unavailable_title')}</AlertTitle>
              <AlertDescription>{t('deep.provider_unavailable_body')}</AlertDescription>
            </Alert>
          ) : (
            <Alert variant="destructive" data-testid="domains-deep-error">
              <AlertTitle>
                {state.errorCode === 'VALIDATION_ERROR' ? t('errors.validation_title') : t('errors.unknown_title')}
              </AlertTitle>
              {state.errorMessage ? (
                <AlertDescription className="break-words font-mono text-xs">{state.errorMessage}</AlertDescription>
              ) : null}
            </Alert>
          )
        ) : null}

        {state.status === 'success' && state.result ? (
          <DeepReportBody result={state.result} onRegenerate={() => domain && run(domain, true)} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Staged skeleton — the synthesis is a real 10-20s two-stage pipeline (extraction, then DNA synthesis), so a single spinner reads as stuck. Swaps the hint copy partway through to signal progress without a real percentage (the backend doesn't stream one). */
function DeepLoadingState() {
  const { t } = useTranslation('domains');
  const [stage, setStage] = useState<1 | 2>(1);

  useEffect(() => {
    setStage(1);
    const timer = setTimeout(() => setStage(2), 6000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="space-y-4" data-testid="domains-deep-loading">
      <p className="text-sm text-muted-foreground" data-testid="domains-deep-loading-hint">
        {stage === 1 ? t('deep.loading_stage_1') : t('deep.loading_stage_2')}
      </p>
      <div className="flex items-center gap-4">
        <Skeleton className="h-28 w-28 shrink-0 rounded-full" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-2/3" />
          <Skeleton className="h-4 w-1/2" />
        </div>
      </div>
      <Skeleton className="h-16 w-full" />
      <div className="grid gap-3 sm:grid-cols-2">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
  );
}

/** Radial score ring — plain SVG, no chart dependency. Stroke color communicates the same low/mid/high band as the number itself. */
function ScoreRing({ score }: { score: number }) {
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.max(0, Math.min(100, score)) / 100);
  const band = score >= 70 ? 'high' : score >= 40 ? 'mid' : 'low';
  const strokeClass =
    band === 'high' ? 'stroke-emerald-500' : band === 'mid' ? 'stroke-amber-500' : 'stroke-destructive';
  const textClass =
    band === 'high'
      ? 'text-emerald-600 dark:text-emerald-400'
      : band === 'mid'
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-destructive';

  return (
    <div className="relative h-24 w-24 shrink-0" data-testid="domains-deep-score-ring">
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={radius} strokeWidth="9" className="fill-none stroke-muted" />
        <circle
          cx="50"
          cy="50"
          r={radius}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={cn('fill-none transition-[stroke-dashoffset] duration-700 ease-out', strokeClass)}
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <span className={cn('text-2xl font-bold tabular-nums', textClass)} data-testid="domains-deep-score">
          {score}
        </span>
      </div>
    </div>
  );
}

function StatChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-muted/20 px-3 py-2">
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold">{value}</p>
    </div>
  );
}

function DnaCard({ icon: Icon, heading, children }: { icon: typeof Sparkles; heading: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border p-3">
      <div className="mb-1.5 flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
        <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{heading}</h3>
      </div>
      <p className="text-sm">{children}</p>
    </div>
  );
}

function IcpCard({ icp, highlight, label }: { icp: AudienceIcp; highlight: boolean; label: string }) {
  const { t } = useTranslation('domains');
  return (
    <div
      className={cn(
        'rounded-lg border p-3',
        highlight
          ? 'border-primary/50 bg-primary/5 ring-1 ring-primary/30 sm:order-first'
          : 'border-border bg-muted/10 opacity-90',
      )}
      data-testid={highlight ? 'domains-deep-neglected-icp' : 'domains-deep-obvious-icp'}
    >
      <div className="mb-1 flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        {highlight ? (
          <Badge className="text-[10px]" data-testid="domains-deep-neglected-badge">
            {t('deep.neglected_badge')}
          </Badge>
        ) : null}
      </div>
      <p className={cn('text-sm font-semibold', highlight && 'text-base')}>{icp.name}</p>
      <p className="mt-0.5 text-sm text-muted-foreground">{icp.description}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Badge variant="outline" className="text-[10px]">
          {t(`deep.value_level.${icp.value}`)}
        </Badge>
        <Badge variant="outline" className="text-[10px]">
          {t(`deep.competition_level.${icp.competition}`)}
        </Badge>
      </div>
    </div>
  );
}

function DeepReportBody({
  result,
  onRegenerate,
}: {
  result: DeepAnalysisResult;
  onRegenerate: () => void;
}) {
  const { t, i18n } = useTranslation('domains');
  const { getAuthToken } = useAuth();
  const { state: exportState, generate: generateExport, downloadReport } = useSelectionReport();
  const a = result.analysis;

  async function handleShare() {
    if (!result.domain_id) return;
    try {
      const token = await getAuthToken();
      if (!token) return;
      const report = await createSharedReport(token, { kind: 'domain', target_id: result.domain_id });
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      await navigator.clipboard.writeText(`${origin}/r/${report.slug}`);
      toast.success(t('share.copied'));
      captureProgramEvent('report_shared', { kind: 'domain' });
    } catch {
      toast.error(t('share.copy_failed'));
    }
  }

  async function handleExport(format: ReportFormat) {
    await generateExport([result.domain], format);
  }

  async function handleDownloadExport() {
    try {
      await downloadReport();
    } catch {
      toast.error(t('selection_report.download_failed'));
    }
  }

  const exportBusy = exportState.phase === 'submitting' || exportState.phase === 'polling';

  return (
    <div className="space-y-5" data-testid="domains-deep-body">
      {/* Header: score ring + recommendation, the single most important read. */}
      <div className="flex flex-wrap items-center gap-4">
        <ScoreRing score={a.score} />
        <div
          className={cn(
            'flex flex-1 min-w-[12rem] flex-col gap-1 rounded-lg border px-3 py-2',
            RECOMMENDATION_STYLE[a.recommendation],
          )}
          data-testid="domains-deep-recommendation"
        >
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
            {a.score >= 70 ? (
              <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : a.recommendation === 'drop' ? (
              <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : null}
            {t(`deep.recommendation.${a.recommendation}.label`)}
          </span>
          <span className="text-xs opacity-90">{t(`deep.recommendation.${a.recommendation}.description`)}</span>
        </div>
      </div>

      {/* Stat chips */}
      <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
        <StatChip
          label={t('deep.stat_value_label')}
          value={`${formatUsd(a.est_value_low_usd, i18n.language)} – ${formatUsd(a.est_value_high_usd, i18n.language)}`}
        />
        <StatChip
          label={t('deep.stat_horizon_label')}
          value={t('deep.liquidity_horizon', { min: a.liquidity_horizon_months[0], max: a.liquidity_horizon_months[1] })}
        />
      </div>

      {/* Subject / Author DNA */}
      <div className="grid gap-3 sm:grid-cols-2">
        <DnaCard icon={Sparkles} heading={t('deep.subject_dna_heading')}>
          {a.subject_dna}
        </DnaCard>
        <DnaCard icon={FileText} heading={t('deep.author_dna_heading')}>
          {a.author_dna}
        </DnaCard>
      </div>

      {/* Audience DNA — neglected ICP is the visual hero */}
      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t('deep.audience_dna_heading')}
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <IcpCard icp={a.audience_dna.neglected_icp} highlight label={t('deep.neglected_icp_label')} />
          <IcpCard icp={a.audience_dna.obvious_icp} highlight={false} label={t('deep.obvious_icp_label')} />
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{t('deep.insight_heading')}: </span>
          {a.audience_dna.insight}
        </p>
      </div>

      {a.category_positioning.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {a.category_positioning.map((c, i) => (
            <Badge key={i} variant="secondary" className="text-xs">
              {c}
            </Badge>
          ))}
        </div>
      ) : null}

      {/* Reasoning/opportunity — quiet footer prose, not headline cards */}
      <div className="space-y-1.5 border-t pt-4 text-sm text-muted-foreground">
        <p>{a.reasoning}</p>
        <p className="italic">{a.opportunity}</p>
      </div>

      {exportState.errorCode ? (
        <Alert
          variant={UPSELL_CODES.has(exportState.errorCode) ? 'default' : 'destructive'}
          data-testid="domains-deep-export-error"
        >
          {UPSELL_CODES.has(exportState.errorCode) ? (
            <>
              <AlertTitle>{t('errors.limit_title')}</AlertTitle>
              <AlertDescription>
                <QuotaUpsellActions errorCode={exportState.errorCode} />
              </AlertDescription>
            </>
          ) : (
            <AlertTitle>{t('errors.unknown_title')}</AlertTitle>
          )}
        </Alert>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground" data-testid="domains-deep-footer">
          {result.deep_cached
            ? t('deep.footer_cached', { time: formatRelativeTime(result.analyzed_at, i18n.language) })
            : t('deep.footer_fresh', { time: formatRelativeTime(result.analyzed_at, i18n.language) })}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {result.domain_id ? (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => void handleShare()}
              aria-label={t('deep.share_aria')}
              data-testid="domains-deep-share"
            >
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t('deep.share_cta')}
            </Button>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            onClick={onRegenerate}
            data-testid="domains-deep-regenerate"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            {t('deep.regenerate_cta')}
          </Button>
          {exportState.phase === 'done' ? (
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => void handleDownloadExport()}
              data-testid="domains-deep-export-download"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              {t('selection_report.download_cta')}
            </Button>
          ) : (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  disabled={exportBusy}
                  aria-label={t('deep.export_aria')}
                  data-testid="domains-deep-export"
                >
                  <FileText className={cn('h-3.5 w-3.5', exportBusy && 'animate-pulse')} aria-hidden="true" />
                  {t('deep.export_cta')}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => void handleExport('report_pdf')} data-testid="domains-deep-export-pdf">
                  {t('format.pdf')}
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => void handleExport('report_docx')} data-testid="domains-deep-export-docx">
                  {t('format.docx')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>
    </div>
  );
}

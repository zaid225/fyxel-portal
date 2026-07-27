// Deep report ("DNA analysis") dialog — the premium per-domain feature on
// the Domain Valuation hub. Opened from a table row's "Deep report" button
// (`DomainsHubPage`), which passes the ASCII `domain` to fetch. A synthesis
// can take 10-20s (two-stage OpenRouter pipeline — see
// fyxel-backend/src/services/valuation/deep-analysis.ts), so the dialog owns
// its own loading/error/regenerate lifecycle independently of the table.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw, Share2, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';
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
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { cn } from '@/lib/utils';
import { useAuth } from '@/hooks/useAuth';
import { QuotaUpsellActions } from '@/components/tools/QuotaUpsellActions';
import { ApiError } from '@/lib/api';
import { formatUsd } from '@/lib/tools/domains-format';
import { createSharedReport, getDeepAnalysis, type AudienceIcp, type DeepAnalysisResult } from '@/lib/domainsApi';
import { captureProgramEvent } from '@/lib/analytics/program-events';
import { formatRelativeTime } from './domains-time';

const UPSELL_CODES = new Set(['QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED', 'PLAN_GATE_REQUIRED']);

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

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onOpenChange(false)}>
      <DialogContent className="max-h-[85dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle data-testid="domains-deep-title">
            {t('deep.dialog_title', { domain: domain ?? '' })}
          </DialogTitle>
          <DialogDescription className="sr-only">{t('deep.dialog_title', { domain: domain ?? '' })}</DialogDescription>
        </DialogHeader>

        {state.status === 'loading' ? (
          <div className="space-y-4" data-testid="domains-deep-loading">
            <p className="text-sm text-muted-foreground">{t('deep.loading_hint')}</p>
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : null}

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
          ) : (
            <Alert variant="destructive" data-testid="domains-deep-error">
              <AlertTitle>{t('errors.unknown_title')}</AlertTitle>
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

function IcpCard({ icp, highlight, label }: { icp: AudienceIcp; highlight: boolean; label: string }) {
  const { t } = useTranslation('domains');
  return (
    <div
      className={cn(
        'rounded-lg border p-3',
        highlight ? 'border-primary/50 bg-primary/5 ring-1 ring-primary/30' : 'border-border bg-muted/20',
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
      <p className="text-sm font-semibold">{icp.name}</p>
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
  const a = result.analysis;
  const scoreColor = a.score >= 70 ? 'text-emerald-600 dark:text-emerald-400' : a.score >= 40 ? 'text-amber-600 dark:text-amber-400' : 'text-destructive';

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

  return (
    <div className="space-y-5" data-testid="domains-deep-body">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs text-muted-foreground">{t('deep.score_label')}</p>
          <p className={cn('text-4xl font-bold tabular-nums', scoreColor)} data-testid="domains-deep-score">
            {a.score}
          </p>
          <Progress value={a.score} className="mt-2 h-1.5 w-32" />
        </div>
        <div
          className={cn(
            'flex max-w-xs flex-col gap-1 rounded-lg border px-3 py-2',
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

      <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted-foreground">
        <span>
          {t('deep.value_range', {
            low: formatUsd(a.est_value_low_usd, i18n.language),
            high: formatUsd(a.est_value_high_usd, i18n.language),
          })}
        </span>
        <span>
          {t('deep.liquidity_horizon', {
            min: a.liquidity_horizon_months[0],
            max: a.liquidity_horizon_months[1],
          })}
        </span>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('deep.subject_dna_heading')}
          </h3>
          <p className="text-sm">{a.subject_dna}</p>
        </div>
        <div>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('deep.author_dna_heading')}
          </h3>
          <p className="text-sm">{a.author_dna}</p>
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t('deep.audience_dna_heading')}
        </h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <IcpCard icp={a.audience_dna.obvious_icp} highlight={false} label={t('deep.obvious_icp_label')} />
          <IcpCard icp={a.audience_dna.neglected_icp} highlight label={t('deep.neglected_icp_label')} />
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          <span className="font-medium text-foreground">{t('deep.insight_heading')}: </span>
          {a.audience_dna.insight}
        </p>
      </div>

      {a.category_positioning.length > 0 ? (
        <div>
          <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('deep.category_positioning_heading')}
          </h3>
          <div className="flex flex-wrap gap-1.5">
            {a.category_positioning.map((c, i) => (
              <Badge key={i} variant="secondary" className="text-xs">
                {c}
              </Badge>
            ))}
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('deep.reasoning_heading')}
          </h3>
          <p className="text-sm text-muted-foreground">{a.reasoning}</p>
        </div>
        <div>
          <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t('deep.opportunity_heading')}
          </h3>
          <p className="text-sm text-muted-foreground">{a.opportunity}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-4">
        <p className="text-xs text-muted-foreground" data-testid="domains-deep-footer">
          {result.deep_cached
            ? t('deep.footer_cached', { time: formatRelativeTime(result.analyzed_at, i18n.language) })
            : t('deep.footer_fresh', { time: formatRelativeTime(result.analyzed_at, i18n.language) })}
        </p>
        <div className="flex gap-2">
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
        </div>
      </div>
    </div>
  );
}

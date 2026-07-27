// Domain Valuation hub — the user-facing surface for `domains.valuation`
// (PPT/Cards/Domains 4-tools program). Search one or many domains at once,
// see auction/marketplace/brokerage estimates in a table with plan quota,
// per-row refresh, week-over-week change, and the premium "Deep report"
// (DNA analysis) dialog.
//
// Mounted two ways (both render this same component):
//   - `/tools/domains` — a dedicated top-level route (App.tsx), reachable
//     even before the tool is seeded in the public catalog.
//   - `/tools/<category>/domain-valuation` — the generic per-tool dispatcher,
//     via `SHIPPED_TOOL_PAGES['domains.valuation']`
//     (`DomainsHubShippedPage.tsx`), once the catalog carries the seeded row.
//
// Auth posture: EVERY `/api/domains/*` route requires a Clerk session —
// `requireUserId` throws FORBIDDEN unconditionally when signed out
// (routes/domains/shared.ts), unlike the AI shells' anonymous-with-IP-quota
// path. So this page pre-emptively gates the search form behind
// `isAuthenticated` (a calm sign-in prompt, not a wasted round trip) and
// still handles a reactive FORBIDDEN as a safety net.
import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router-dom';
import { Copy, LogIn, Search } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

import { useAuth } from '@/hooks/useAuth';
import { ApiError } from '@/lib/api';
import {
  getDomainQuota,
  isValuationRow,
  valueDomains,
  type DomainQuota,
  type DomainRow,
} from '@/lib/domainsApi';
import { parseDomainsInput, MAX_DOMAINS_PER_LOOKUP } from '@/lib/tools/domains-input';
import { captureProgramEvent } from '@/lib/analytics/program-events';
import { QuotaUpsellActions } from '@/components/tools/QuotaUpsellActions';
import { DomainsResultsTable } from './DomainsResultsTable';
import { DeepReportDialog } from './DeepReportDialog';
import { tldOf } from './domains-time';

/** `tools.slug` for this program (mirrors fyxel-backend's DOMAIN_TOOL_SLUG). Rendered as a slug chip per PRD-19 §25. */
export const DOMAIN_TOOL_SLUG = 'domain-valuation';
const CANONICAL_PATH = '/tools/domains';

const UPSELL_CODES = new Set(['QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED', 'PLAN_GATE_REQUIRED']);

interface SubmitState {
  status: 'idle' | 'running' | 'success' | 'error';
  errorCode: string | null;
  errorMessage: string | null;
}
const SUBMIT_INITIAL: SubmitState = { status: 'idle', errorCode: null, errorMessage: null };

function isMac(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /Mac|iPhone|iPod|iPad/.test(navigator.platform ?? navigator.userAgent ?? '');
}

export default function DomainsHubPage() {
  const { t } = useTranslation('domains');
  const location = useLocation();
  const { isAuthenticated, isLoading: authLoading, getAuthToken } = useAuth();

  const [inputText, setInputText] = useState('');
  const [rows, setRows] = useState<DomainRow[]>([]);
  const [quota, setQuota] = useState<DomainQuota | null>(null);
  const [submit, setSubmit] = useState<SubmitState>(SUBMIT_INITIAL);
  const [refreshingDomain, setRefreshingDomain] = useState<string | null>(null);
  const [deepDomain, setDeepDomain] = useState<string | null>(null);

  const parsed = useMemo(() => parseDomainsInput(inputText), [inputText]);

  // Prime the quota meter as soon as we have a session, independent of
  // whether the user has run a search yet.
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    (async () => {
      const token = await getAuthToken();
      if (!token || cancelled) return;
      try {
        const q = await getDomainQuota(token);
        if (!cancelled) setQuota(q);
      } catch {
        // Best-effort — the meter just stays hidden until the first /value call.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, getAuthToken]);

  const runValue = useCallback(
    async (domains: string[], fresh: boolean) => {
      const token = await getAuthToken();
      if (!token) {
        setSubmit({ status: 'error', errorCode: 'FORBIDDEN', errorMessage: null });
        return null;
      }
      return valueDomains(token, { domains, fresh });
    },
    [getAuthToken],
  );

  async function handleSubmit() {
    if (parsed.items.length === 0 || submit.status === 'running') return;
    setSubmit({ ...SUBMIT_INITIAL, status: 'running' });
    captureProgramEvent('bulk_valuation_started', { row_count: parsed.items.length });
    const startedAt = performance.now();
    try {
      const data = await runValue(parsed.items, false);
      if (!data) return; // FORBIDDEN already recorded by runValue
      setRows(data.results);
      setQuota(data.quota);
      setSubmit({ status: 'success', errorCode: null, errorMessage: null });
      for (const row of data.results) {
        if (isValuationRow(row)) {
          captureProgramEvent('domain_valued', { tld: tldOf(row.domain), cached: row.cached, source: row.source });
        }
      }
      captureProgramEvent('bulk_valuation_completed', {
        row_count: parsed.items.length,
        duration_ms: Math.round(performance.now() - startedAt),
      });
    } catch (err) {
      const code = err instanceof ApiError ? err.code : 'UNKNOWN';
      const message = err instanceof Error ? err.message : null;
      setSubmit({ status: 'error', errorCode: code, errorMessage: message });
      captureProgramEvent('bulk_valuation_failed', { row_count: parsed.items.length });
    }
  }

  async function handleRefresh(domain: string) {
    if (refreshingDomain) return;
    setRefreshingDomain(domain);
    try {
      const data = await runValue([domain], true);
      if (!data) return;
      setQuota(data.quota);
      setRows((prev) => {
        const next = [...prev];
        for (const fresh of data.results) {
          const idx = next.findIndex((r) => isValuationRow(r) && isValuationRow(fresh) && r.domain === fresh.domain);
          if (idx !== -1) next[idx] = fresh;
        }
        return next;
      });
      for (const row of data.results) {
        if (isValuationRow(row)) {
          captureProgramEvent('domain_valued', { tld: tldOf(row.domain), cached: row.cached, source: row.source });
        }
      }
    } catch (err) {
      const message = err instanceof ApiError ? err.message : t('errors.unknown_title');
      toast.error(message);
    } finally {
      setRefreshingDomain(null);
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      void handleSubmit();
    }
  }

  async function copyLink() {
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      await navigator.clipboard.writeText(`${origin}${CANONICAL_PATH}`);
      toast.success(t('link_copied'));
    } catch {
      toast.error(t('link_copy_failed'));
    }
  }

  const isRunning = submit.status === 'running';
  const isLimitError = !!submit.errorCode && UPSELL_CODES.has(submit.errorCode);
  const isForbidden = submit.errorCode === 'FORBIDDEN';
  const isNotImplemented = submit.errorCode === 'NOT_IMPLEMENTED';
  const isOtherError = submit.status === 'error' && !isLimitError && !isForbidden && !isNotImplemented;

  const quotaLabel =
    quota === null
      ? null
      : quota.limit === -1
        ? t('quota.unlimited')
        : t('quota.label', { used: quota.used, limit: quota.limit });

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 md:py-14">
      <header className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{t('title')}</h1>
          {/* Slug chip + copy-link — PRD-19 §25: every tool page must render its slug somewhere accessible. */}
          <Badge variant="outline" className="gap-1 font-mono text-[11px]" data-testid="domains-slug-chip">
            {t('tool_slug_label')}: {DOMAIN_TOOL_SLUG}
          </Badge>
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={copyLink}
            aria-label={t('copy_link')}
            title={t('copy_link')}
            data-testid="domains-copy-link"
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
        <p className="text-muted-foreground">{t('subtitle')}</p>
      </header>

      {!authLoading && !isAuthenticated ? (
        <Card data-testid="domains-signin-prompt">
          <CardHeader>
            <CardTitle className="text-lg">{t('signin.title')}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">{t('signin.body')}</p>
            <Button asChild className="gap-2">
              <Link to="/login" state={{ from: location.pathname }}>
                <LogIn className="h-4 w-4" aria-hidden="true" />
                {t('signin.cta')}
              </Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 space-y-0">
            <CardTitle className="text-lg">{t('input.label')}</CardTitle>
            {quotaLabel ? (
              <span className="text-xs text-muted-foreground" data-testid="domains-quota-label">
                {quotaLabel}
              </span>
            ) : null}
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="domains-input" className="sr-only">
                {t('input.label')}
              </Label>
              <Textarea
                id="domains-input"
                data-testid="domains-input"
                rows={4}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={t('input.placeholder')}
                className="resize-y font-mono text-sm"
                spellCheck={false}
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span data-testid="domains-count-chip">
                  {t('input.count_chip', { count: parsed.items.length, max: MAX_DOMAINS_PER_LOOKUP })}
                </span>
                <span>{t('input.keyboard_hint', { shortcut: isMac() ? '⌘+Enter' : 'Ctrl+Enter' })}</span>
              </div>
              {parsed.wasCapped ? (
                <p className="text-xs text-amber-600 dark:text-amber-500" data-testid="domains-overflow-notice">
                  {t('input.overflow_notice', { max: MAX_DOMAINS_PER_LOOKUP, count: parsed.totalCount })}
                </p>
              ) : null}
            </div>
            <Button
              onClick={handleSubmit}
              disabled={parsed.items.length === 0 || isRunning}
              size="lg"
              className="gap-2"
              data-testid="domains-submit"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              {isRunning ? t('input.submit_running_cta') : t('input.submit_cta')}
            </Button>
          </CardContent>
        </Card>
      )}

      {submit.status === 'error' ? (
        isLimitError ? (
          <Alert data-testid="domains-limit" className="border-primary/40 bg-primary/5">
            <AlertTitle>{t('errors.limit_title')}</AlertTitle>
            <AlertDescription className="space-y-3">
              <QuotaUpsellActions errorCode={submit.errorCode} />
            </AlertDescription>
          </Alert>
        ) : isForbidden ? (
          <Alert data-testid="domains-forbidden">
            <AlertTitle>{t('errors.forbidden_title')}</AlertTitle>
            <AlertDescription>{t('errors.forbidden_body')}</AlertDescription>
          </Alert>
        ) : isNotImplemented ? (
          <Alert data-testid="domains-not-implemented">
            <AlertTitle>{t('errors.not_implemented_title')}</AlertTitle>
            <AlertDescription>{t('errors.not_implemented_body')}</AlertDescription>
          </Alert>
        ) : isOtherError ? (
          <Alert variant="destructive" data-testid="domains-error">
            <AlertTitle>
              {submit.errorCode === 'VALIDATION_ERROR' ? t('errors.validation_title') : t('errors.unknown_title')}
            </AlertTitle>
            {submit.errorMessage ? (
              <AlertDescription className="break-words font-mono text-xs">{submit.errorMessage}</AlertDescription>
            ) : null}
          </Alert>
        ) : null
      ) : null}

      {rows.length > 0 ? (
        <DomainsResultsTable
          rows={rows}
          refreshingDomain={refreshingDomain}
          onRefresh={(d) => void handleRefresh(d)}
          onOpenDeepReport={(d) => setDeepDomain(d)}
        />
      ) : null}

      <DeepReportDialog domain={deepDomain} onOpenChange={(open) => !open && setDeepDomain(null)} />
    </div>
  );
}

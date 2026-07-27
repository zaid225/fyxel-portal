// /r/:slug — PUBLIC shared-report viewer (no auth). Renders a snapshot
// minted via `POST /api/domains/reports` (Portfolios tab's Share action
// today — see DomainsPortfoliosTab.tsx's doc comment for why domain-kind
// reports aren't mintable from this FE pass yet). Fetches
// `GET /api/domains/reports/:slug`, which is itself public and
// existence-hiding: missing AND expired both read as a plain 404
// (alerts-reports.ts), so this page shows one calm "not found" state for
// both rather than trying to distinguish them.
//
// Mirrors `src/pages/share/SharePage.tsx`'s posture (anonymous-friendly,
// mounted inside the normal `<Layout>` — no special chrome-free masthead
// needed, App.tsx wraps this the same way it wraps `/s/:shortCode`).
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ExternalLink } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

import { getSharedReport, type SharedReport } from '@/lib/domainsApi';
import { formatInrApprox, formatUsd } from '@/lib/tools/domains-format';
import { formatRelativeTime } from './domains-time';

type Status = 'loading' | 'success' | 'notfound' | 'error';

export default function DomainReportPublicPage() {
  const { slug } = useParams<{ slug: string }>();
  const { t, i18n } = useTranslation('domains');
  const [status, setStatus] = useState<Status>('loading');
  const [report, setReport] = useState<SharedReport | null>(null);

  useEffect(() => {
    if (!slug) {
      setStatus('notfound');
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const data = await getSharedReport(slug);
        if (!cancelled) {
          setReport(data);
          setStatus('success');
        }
      } catch (err) {
        if (cancelled) return;
        const status404 = (err as { status?: number } | null)?.status === 404;
        setStatus(status404 ? 'notfound' : 'error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [slug]);

  if (status === 'loading') {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 md:py-14">
        <Skeleton className="mb-4 h-8 w-2/3" />
        <Skeleton className="mb-2 h-4 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (status === 'notfound' || status === 'error') {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 md:py-14">
        <Alert variant="destructive" data-testid="public-report-error">
          <AlertTitle>{t('public_report.not_found_title')}</AlertTitle>
          <AlertDescription>{t('public_report.not_found_body')}</AlertDescription>
        </Alert>
        <Button asChild variant="outline" size="sm" className="mt-4 gap-2">
          <Link to="/tools/domains">
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            {t('public_report.browse_cta')}
          </Link>
        </Button>
      </div>
    );
  }

  if (!report) return null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 md:py-14">
      <header>
        <Badge variant="outline" className="mb-2 text-xs">
          {t('public_report.shared_chip')}
        </Badge>
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl" data-testid="public-report-title">
          {report.kind === 'domain'
            ? t('public_report.domain_heading', { domain: report.domain.domain })
            : t('public_report.portfolio_heading', { name: report.name })}
        </h1>
        {report.kind === 'domain' && report.domain.display_unicode !== report.domain.domain ? (
          <p className="mt-1 text-sm text-muted-foreground">{report.domain.display_unicode}</p>
        ) : null}
      </header>

      {report.kind === 'domain' ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">{t('public_report.history_heading')}</CardTitle>
          </CardHeader>
          <CardContent>
            {report.history.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('public_report.no_valuation')}</p>
            ) : (
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('table.valued')}</TableHead>
                      <TableHead className="text-right">{t('table.auction')}</TableHead>
                      <TableHead className="text-right">{t('table.marketplace')}</TableHead>
                      <TableHead className="text-right">{t('table.brokerage')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.history.map((h, i) => (
                      <TableRow key={i}>
                        <TableCell className="text-sm text-muted-foreground">
                          {formatRelativeTime(h.valued_at, i18n.language)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">{formatUsd(h.auction_usd, i18n.language)}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatUsd(h.marketplace_usd, i18n.language)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatUsd(h.brokerage_usd, i18n.language)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">{t('public_report.totals_heading')}</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-3 gap-4 text-sm">
              <div>
                <p className="text-muted-foreground">{t('table.auction')}</p>
                <p className="font-medium">{formatUsd(report.totals.total_auction_usd, i18n.language)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">{t('table.marketplace')}</p>
                <p className="font-medium">{formatUsd(report.totals.total_marketplace_usd, i18n.language)}</p>
                <p className="text-xs text-muted-foreground">
                  ≈{formatInrApprox(report.totals.total_marketplace_usd, i18n.language)}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">{t('table.brokerage')}</p>
                <p className="font-medium">{formatUsd(report.totals.total_brokerage_usd, i18n.language)}</p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">{t('public_report.members_heading')}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('table.domain')}</TableHead>
                      <TableHead className="text-right">{t('table.marketplace')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.members.map((m, i) => (
                      <TableRow key={i}>
                        <TableCell className="text-sm">{m.domain}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {m.valuation ? formatUsd(m.valuation.marketplace_usd, i18n.language) : t('public_report.no_valuation')}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </>
      )}

      <Button asChild variant="default" className="gap-2">
        <Link to="/tools/domains" data-testid="public-report-open-tool">
          <ExternalLink className="h-4 w-4" aria-hidden="true" />
          {t('public_report.browse_cta')}
        </Link>
      </Button>
    </div>
  );
}

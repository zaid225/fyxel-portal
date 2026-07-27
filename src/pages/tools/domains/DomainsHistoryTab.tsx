// History tab — recent domain valuation runs (`GET /api/domains/history`),
// newest first. Read-only, no mutations.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

import { useAuth } from '@/hooks/useAuth';
import { getDomainHistory, type DomainHistoryRun } from '@/lib/domainsApi';
import { formatRelativeTime } from './domains-time';

const MAX_DOMAINS_SHOWN = 4;

export function DomainsHistoryTab() {
  const { t, i18n } = useTranslation('domains');
  const { getAuthToken } = useAuth();
  const [runs, setRuns] = useState<DomainHistoryRun[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const token = await getAuthToken();
        if (!token) return;
        const list = await getDomainHistory(token, 50);
        setRuns(list);
      } catch (err) {
        setError(err instanceof Error ? err.message : t('errors.unknown_title'));
        setRuns([]);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{t('history.intro')}</p>

      {runs === null ? (
        <Skeleton className="h-40 w-full" />
      ) : error ? (
        <Alert variant="destructive">
          <AlertTitle>{t('errors.unknown_title')}</AlertTitle>
          <AlertDescription className="font-mono text-xs">{error}</AlertDescription>
        </Alert>
      ) : runs.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-sm font-medium">{t('history.empty_title')}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t('history.empty_body')}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="rounded-md border" data-testid="history-table">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('history.col_valued')}</TableHead>
                <TableHead>{t('history.col_domains')}</TableHead>
                <TableHead className="text-right">{t('history.col_cached')}</TableHead>
                <TableHead className="text-right">{t('history.col_billed')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {runs.map((run, i) => {
                const shown = run.domains.slice(0, MAX_DOMAINS_SHOWN);
                const extra = run.domains.length - shown.length;
                return (
                  <TableRow key={`${run.at ?? 'unknown'}-${i}`}>
                    <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                      {run.at ? formatRelativeTime(run.at, i18n.language) : '—'}
                    </TableCell>
                    <TableCell className="text-sm">
                      {shown.join(', ')}
                      {extra > 0 ? ` ${t('history.more_domains', { count: extra })}` : ''}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{run.cached_hits}</TableCell>
                    <TableCell className="text-right tabular-nums">{run.billed}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

// Reports tab — every export the user has generated across the whole
// program (bulk CSV valuations, portfolio reports, selection reports), one
// list backed by `GET /api/domains/exports`. A dedicated tab rather than a
// Bulk-tab section: exports from Portfolios and the Lookup tab's multi-select
// toolbar have nothing to do with a CSV *batch* — this is a generic "my
// generated files" surface, not part of any one intake flow.
//
// "Refresh after any new report/bulk kicks off" (per the build brief) is
// satisfied by refetching on every mount: Radix Tabs unmounts inactive tab
// content by default (no `forceMount`), so switching to this tab after
// starting a report anywhere else in the hub always shows fresh data — no
// cross-tab event bus needed. A manual Refresh button covers the case where
// the user is already on this tab watching a job land.
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

import { useAuth } from '@/hooks/useAuth';
import { getExportDownload } from '@/lib/mediaApi';
import { listExports, type ExportRecordSummary } from '@/lib/domainsApi';
import { formatRelativeTime } from './domains-time';

export function DomainsReportsTab() {
  const { t, i18n } = useTranslation('domains');
  const { getAuthToken } = useAuth();
  const [exports, setExports] = useState<ExportRecordSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  async function refresh() {
    setRefreshing(true);
    try {
      const token = await getAuthToken();
      if (!token) return;
      const list = await listExports(token, 50);
      setExports(list);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('errors.unknown_title'));
      setExports([]);
    } finally {
      setRefreshing(false);
    }
  }

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleDownload(id: string) {
    setDownloadingId(id);
    try {
      const token = await getAuthToken();
      if (!token) return;
      const dl = await getExportDownload(token, id);
      window.open(dl.url, '_blank', 'noopener');
    } catch {
      toast.error(t('reports_panel.download_failed'));
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{t('reports_panel.intro')}</p>
        <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void refresh()} disabled={refreshing}>
          <RefreshCw className={refreshing ? 'h-3.5 w-3.5 animate-spin' : 'h-3.5 w-3.5'} aria-hidden="true" />
          {t('reports_panel.refresh_cta')}
        </Button>
      </div>

      {exports === null ? (
        <Skeleton className="h-40 w-full" />
      ) : error ? (
        <Alert variant="destructive">
          <AlertTitle>{t('errors.unknown_title')}</AlertTitle>
          <AlertDescription className="font-mono text-xs">{error}</AlertDescription>
        </Alert>
      ) : exports.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-sm font-medium">{t('reports_panel.empty_title')}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t('reports_panel.empty_body')}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="rounded-md border" data-testid="reports-panel-table">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('reports_panel.col_report')}</TableHead>
                <TableHead>{t('reports_panel.col_status')}</TableHead>
                <TableHead>{t('reports_panel.col_created')}</TableHead>
                <TableHead className="text-right">{t('reports_panel.col_actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {exports.map((row) => (
                <TableRow key={row.id} data-testid={`reports-panel-row-${row.id}`}>
                  <TableCell>
                    <div className="text-sm">{row.label}</div>
                    <Badge variant="outline" className="mt-1 text-[10px]">
                      {t(`reports_panel.format.${row.format}`)}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={row.status === 'done' ? 'default' : row.status === 'failed' ? 'destructive' : 'secondary'}>
                      {t(`bulk.status.${row.status}`)}
                    </Badge>
                    {row.status === 'failed' && row.error ? (
                      <p className="mt-1 max-w-xs truncate text-xs text-muted-foreground" title={row.error}>
                        {row.error}
                      </p>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatRelativeTime(row.created_at, i18n.language)}
                  </TableCell>
                  <TableCell className="text-right">
                    {row.status === 'done' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1.5"
                        disabled={downloadingId === row.id}
                        onClick={() => void handleDownload(row.id)}
                        data-testid={`reports-panel-download-${row.id}`}
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        {t('reports_panel.download_cta')}
                      </Button>
                    ) : null}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}

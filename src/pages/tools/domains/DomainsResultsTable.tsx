// Results table + invalid-rows list for the Domain Valuation hub. Pure
// presentational component — all state (rows, in-flight refresh) lives in
// the parent `DomainsHubPage`.
import { useTranslation } from 'react-i18next';
import { RefreshCw, Sparkles, TrendingDown, TrendingUp } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { cn } from '@/lib/utils';
import { formatInrApprox, formatUsd } from '@/lib/tools/domains-format';
import { isValuationRow, type DomainInvalidRow, type DomainRow } from '@/lib/domainsApi';
import { formatRelativeTime } from './domains-time';

export interface DomainsResultsTableProps {
  rows: DomainRow[];
  /** ASCII domain currently being refreshed (disables that row's Refresh button), or null. */
  refreshingDomain: string | null;
  onRefresh: (domain: string) => void;
  onOpenDeepReport: (domain: string) => void;
  /** Ascii domains checked for the multi-select combined-report toolbar (Lookup tab). */
  selected: Set<string>;
  onToggleRow: (domain: string, checked: boolean) => void;
  onToggleAll: (checked: boolean) => void;
}

function MoneyCell({ amount }: { amount: number }) {
  const { i18n } = useTranslation('domains');
  return (
    <div className="text-right tabular-nums">
      <div className="font-medium">{formatUsd(amount, i18n.language)}</div>
      <div className="text-xs text-muted-foreground">≈{formatInrApprox(amount, i18n.language)}</div>
    </div>
  );
}

function ChangeCell({ change }: { change: { pct: number } | null | undefined }) {
  const { t } = useTranslation('domains');
  if (!change) {
    return <span className="text-muted-foreground">{t('table.change_none')}</span>;
  }
  const up = change.pct > 0;
  const flat = change.pct === 0;
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 tabular-nums',
        flat ? 'text-muted-foreground' : up ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive',
      )}
    >
      {flat ? null : up ? (
        <TrendingUp className="h-3.5 w-3.5" aria-hidden="true" />
      ) : (
        <TrendingDown className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {up && !flat ? '+' : ''}
      {change.pct}%
    </span>
  );
}

export function DomainsResultsTable({
  rows,
  refreshingDomain,
  onRefresh,
  onOpenDeepReport,
  selected,
  onToggleRow,
  onToggleAll,
}: DomainsResultsTableProps) {
  const { t, i18n } = useTranslation('domains');

  const validRows = rows.filter(isValuationRow);
  const invalidRows = rows.filter((r): r is DomainInvalidRow => !isValuationRow(r));
  const allSelected = validRows.length > 0 && validRows.every((r) => selected.has(r.domain));
  const someSelected = validRows.some((r) => selected.has(r.domain));

  return (
    <div className="space-y-4">
      {validRows.length > 0 ? (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-10">
                  <Checkbox
                    checked={allSelected ? true : someSelected ? 'indeterminate' : false}
                    onCheckedChange={(checked) => onToggleAll(checked === true)}
                    aria-label={t('selection_report.select_all_aria')}
                    data-testid="domains-select-all"
                  />
                </TableHead>
                <TableHead>{t('table.domain')}</TableHead>
                <TableHead className="text-right">{t('table.auction')}</TableHead>
                <TableHead className="text-right">{t('table.marketplace')}</TableHead>
                <TableHead className="text-right">{t('table.brokerage')}</TableHead>
                <TableHead className="text-right">{t('table.change')}</TableHead>
                <TableHead>{t('table.valued')}</TableHead>
                <TableHead className="text-right">{t('table.actions')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {validRows.map((row) => {
                const isRefreshing = refreshingDomain === row.domain;
                return (
                  <TableRow key={row.domain} data-testid={`domains-row-${row.domain}`}>
                    <TableCell>
                      <Checkbox
                        checked={selected.has(row.domain)}
                        onCheckedChange={(checked) => onToggleRow(row.domain, checked === true)}
                        aria-label={t('selection_report.select_row_aria', { domain: row.domain })}
                        data-testid={`domains-select-${row.domain}`}
                      />
                    </TableCell>
                    <TableCell className="max-w-[16rem]">
                      <div className="font-medium truncate">{row.domain}</div>
                      {row.unicode !== row.domain ? (
                        <div className="text-xs text-muted-foreground truncate">{row.unicode}</div>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <MoneyCell amount={row.auction_usd} />
                    </TableCell>
                    <TableCell>
                      <MoneyCell amount={row.marketplace_usd} />
                    </TableCell>
                    <TableCell>
                      <MoneyCell amount={row.brokerage_usd} />
                    </TableCell>
                    <TableCell className="text-right">
                      <ChangeCell change={row.change} />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col gap-1">
                        <span className="text-sm text-muted-foreground">
                          {formatRelativeTime(row.valued_at, i18n.language)}
                        </span>
                        {row.cached ? (
                          <Badge variant="secondary" className="w-fit text-[10px]">
                            {t('table.cached_badge')}
                          </Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-2">
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          disabled={isRefreshing}
                          onClick={() => onRefresh(row.domain)}
                          aria-label={t('table.refresh_action_aria', { domain: row.domain })}
                          title={t('table.refresh_action')}
                          data-testid={`domains-refresh-${row.domain}`}
                        >
                          <RefreshCw className={cn('h-4 w-4', isRefreshing && 'animate-spin')} aria-hidden="true" />
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="gap-1.5"
                          onClick={() => onOpenDeepReport(row.domain)}
                          aria-label={t('table.deep_report_action_aria', { domain: row.domain })}
                          data-testid={`domains-deep-${row.domain}`}
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          {t('table.deep_report_action')}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : null}

      {invalidRows.length > 0 ? (
        <div data-testid="domains-invalid-list" className="rounded-md border border-destructive/30 bg-destructive/5 p-3">
          <p className="mb-1.5 text-sm font-medium text-destructive">
            {t('invalid.heading', { count: invalidRows.length })}
          </p>
          <ul className="space-y-0.5">
            {invalidRows.map((row, i) => (
              <li key={`${row.input}-${i}`} className="text-xs text-muted-foreground">
                {t('invalid.row', { input: row.input, reason: row.error })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

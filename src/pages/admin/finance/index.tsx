// /admin/finance — operator financial dashboard (FINANCE-01/02).
// Revenue + all-vendor cost + margin, gated to admins in App.tsx. Reads /api/admin/analytics/finance/*.
// Charts are plain Tailwind bars (no chart dependency). All copy via the `finance` i18n namespace.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, CheckCircle2, Download, Loader2, Printer, RefreshCw, Trash2, TrendingDown, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  Area, AreaChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Switch } from '@/components/ui/switch';
import {
  useRevenue, useMargin, useRecurringCosts, useVendorCosts, useTimeseries,
  useAddRecurringCost, useUpdateRecurringCost, useDeleteRecurringCost, useAddVendorCost,
  useConnections, useToggleConnection, useSyncConnection,
  VENDOR_PROVIDERS, type RangeDays, type Granularity, type VendorConnection,
} from '@/hooks/useAdminFinance';

const usd = (n: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n || 0);

function csvEscape(v: unknown): string {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function row(...cells: unknown[]): string {
  return cells.map(csvEscape).join(',');
}
/** Download a CSV string as a file (client-side, no dependency). */
function downloadCsv(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function AdminFinancePage() {
  const { t } = useTranslation('finance');
  const [days, setDays] = useState<RangeDays>(30);

  const revenue = useRevenue(days);
  const margin = useMargin(days);
  const recurring = useRecurringCosts();
  const vendor = useVendorCosts();

  // CSV export — assembles the current dashboard data into a multi-section CSV (client-side, no dep).
  const onCsv = () => {
    const r = revenue.data;
    const m = margin.data;
    const lines: string[] = [];
    lines.push(row('Section', 'Metric', 'Value'));
    lines.push(row('Summary', 'Window (days)', days));
    lines.push(row('Summary', 'MRR (USD)', r?.mrr_usd ?? ''));
    lines.push(row('Summary', 'MRR unpriced subs', r?.mrr_unpriced_subs ?? ''));
    lines.push(row('Summary', 'Revenue window (USD)', m?.revenue_usd ?? r?.revenue_usd_in_window ?? ''));
    lines.push(row('Summary', 'Per-run cost (USD)', m?.cost_per_run_usd ?? ''));
    lines.push(row('Summary', 'Recurring in window (USD)', m?.cost_recurring_window_usd ?? ''));
    lines.push(row('Summary', 'Recurring monthly total (USD)', m?.recurring_monthly_total_usd ?? ''));
    lines.push(row('Summary', 'All-in cost (USD)', m?.cost_all_in_usd ?? ''));
    lines.push(row('Summary', 'Margin all-in (USD)', m?.margin_all_in_usd ?? ''));
    lines.push(row('Summary', 'Reconciled total (USD)', m?.cost_reconciled_total_usd ?? ''));
    lines.push('');
    lines.push(row('Revenue by currency', 'Currency', 'Amount (minor)', 'USD', 'Payments'));
    (r?.by_currency ?? []).forEach((x) => lines.push(row('', x.currency, x.amount_minor, x.usd, x.payments)));
    lines.push('');
    lines.push(row('Active subscriptions by plan', 'Plan', 'Count'));
    Object.entries(r?.active_subscriptions_by_plan ?? {}).forEach(([plan, n]) => lines.push(row('', plan, n)));
    lines.push('');
    lines.push(row('Cost by provider', 'Provider', 'Type', 'USD'));
    (m?.cost_by_provider ?? []).forEach((c) => lines.push(row('', c.provider, c.type ?? '', c.usd)));
    lines.push('');
    // Estimate vs. actuals — tracked per-run vs reconciled invoice + drift (mirrors the dashboard card).
    const perRun = (m?.cost_by_provider ?? []).filter((c) => c.type === 'per_run');
    const trackedOf = (p: string) => perRun.find((c) => c.provider === p)?.usd ?? 0;
    const recon = m?.cost_reconciled_by_provider ?? [];
    if (recon.length > 0) {
      const orActual = recon.find((x) => x.provider === 'openrouter')?.actual_usd ?? 0;
      const gpuActual = recon.filter((x) => x.provider === 'modal' || x.provider === 'runpod').reduce((s, x) => s + x.actual_usd, 0);
      lines.push(row('Estimate vs actuals', 'Provider', 'Tracked USD', 'Actual USD', 'Drift USD'));
      lines.push(row('', 'openrouter', trackedOf('openrouter'), orActual, orActual - trackedOf('openrouter')));
      lines.push(row('', 'gpu', trackedOf('gpu'), gpuActual, gpuActual - trackedOf('gpu')));
      lines.push('');
    }
    lines.push(row('Per-plan margin', 'Plan', 'Revenue USD', 'Cost USD', 'Margin USD', 'Underwater'));
    (m?.per_plan ?? []).forEach((p) => lines.push(row('', p.plan, p.revenue_usd, p.cost_usd, p.margin_usd, p.underwater)));
    lines.push('');
    lines.push(row('Recurring costs', 'Provider', 'Label', 'Monthly USD', 'Active'));
    (recurring.data?.rows ?? []).forEach((x) => lines.push(row('', x.provider, x.label ?? '', x.monthly_usd, x.active)));
    lines.push('');
    lines.push(row('Reconciled invoices', 'Provider', 'Amount USD', 'Period start', 'Note'));
    (vendor.data?.rows ?? []).forEach((x) => lines.push(row('', x.provider, x.amount_usd, x.period_start ?? '', x.note ?? '')));
    downloadCsv(`fyxel-finance-${days}d.csv`, lines.join('\n'));
  };

  return (
    <div className="container mx-auto max-w-6xl space-y-6 px-4 py-6" data-testid="admin-finance">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t('page.title')}</h1>
          <p className="text-muted-foreground text-sm">{t('page.subtitle')}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <span className="text-muted-foreground text-sm">{t('range.label')}</span>
          <Select value={String(days)} onValueChange={(v) => setDays(Number(v) as RangeDays)}>
            <SelectTrigger className="w-32" aria-label={t('range.label')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="7">{t('range.d7')}</SelectItem>
              <SelectItem value="30">{t('range.d30')}</SelectItem>
              <SelectItem value="90">{t('range.d90')}</SelectItem>
              <SelectItem value="365">{t('range.d365')}</SelectItem>
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={onCsv}>
            <Download className="mr-2 h-4 w-4" aria-hidden="true" />
            {t('export.csv')}
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="mr-2 h-4 w-4" aria-hidden="true" />
            {t('export.pdf')}
          </Button>
        </div>
      </header>

      {/* KPI tiles */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Kpi title={t('kpi.mrr')}
          desc={(revenue.data?.mrr_unpriced_subs ?? 0) > 0
            ? t('kpi.mrrUnpriced', { count: revenue.data!.mrr_unpriced_subs })
            : t('kpi.mrrDesc')}
          loading={revenue.isLoading} error={!!revenue.error}
          value={usd(revenue.data?.mrr_usd ?? 0)} />
        <Kpi title={t('kpi.revenue')} desc={t('kpi.revenueDesc')} loading={revenue.isLoading} error={!!revenue.error}
          value={usd(revenue.data?.revenue_usd_in_window ?? 0)} />
        <Kpi title={t('kpi.cost')} desc={t('kpi.costDesc')} loading={margin.isLoading} error={!!margin.error}
          value={usd(margin.data?.cost_all_in_usd ?? 0)} />
        <Kpi title={t('kpi.margin')} desc={t('kpi.marginDesc')} loading={margin.isLoading} error={!!margin.error}
          value={usd(margin.data?.margin_all_in_usd ?? 0)}
          tone={(margin.data?.margin_all_in_usd ?? 0) < 0 ? 'bad' : 'good'} />
      </div>

      {/* Trend chart */}
      <TrendChart t={t} />

      {/* Cost by vendor */}
      <Card>
        <CardHeader>
          <CardTitle>{t('cost.title')}</CardTitle>
          <CardDescription>{t('cost.subtitle')}</CardDescription>
        </CardHeader>
        <CardContent>
          {margin.isLoading ? (
            <SkeletonRows n={4} />
          ) : margin.error ? (
            <ErrorLine>{t('common.error')}</ErrorLine>
          ) : (margin.data?.cost_by_provider.filter((p) => p.usd > 0).length ?? 0) === 0 ? (
            <Empty>{t('cost.empty')}</Empty>
          ) : (
            <CostBars items={margin.data!.cost_by_provider.filter((p) => p.usd > 0)} t={t} />
          )}
        </CardContent>
      </Card>

      {/* Estimate vs. actuals — only renders when at least one invoice is reconciled. */}
      <ReconciliationSection t={t} loading={margin.isLoading} error={!!margin.error} m={margin.data} />

      {/* Margin by plan */}
      <Card>
        <CardHeader>
          <CardTitle>{t('plan.title')}</CardTitle>
          <CardDescription>{t('plan.subtitle')}</CardDescription>
        </CardHeader>
        <CardContent>
          {margin.isLoading ? (
            <SkeletonRows n={4} />
          ) : margin.error ? (
            <ErrorLine>{t('common.error')}</ErrorLine>
          ) : (margin.data?.per_plan.length ?? 0) === 0 ? (
            <Empty>{t('plan.empty')}</Empty>
          ) : (
            <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('plan.colPlan')}</TableHead>
                  <TableHead className="text-right">{t('plan.colRevenue')}</TableHead>
                  <TableHead className="text-right">{t('plan.colCost')}</TableHead>
                  <TableHead className="text-right">{t('plan.colMargin')}</TableHead>
                  <TableHead className="text-right">{t('plan.colStatus')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {margin.data!.per_plan.map((p) => (
                  <TableRow key={p.plan}>
                    <TableCell className="font-medium">{p.plan}</TableCell>
                    <TableCell className="text-right">{usd(p.revenue_usd)}</TableCell>
                    <TableCell className="text-right">{usd(p.cost_usd)}</TableCell>
                    <TableCell className={`text-right ${p.margin_usd < 0 ? 'text-destructive' : ''}`}>
                      {usd(p.margin_usd)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Badge variant={p.underwater ? 'destructive' : 'secondary'}>
                        {p.underwater ? (
                          <><TrendingDown className="mr-1 h-3 w-3" aria-hidden="true" />{t('plan.underwater')}</>
                        ) : (
                          <><TrendingUp className="mr-1 h-3 w-3" aria-hidden="true" />{t('plan.healthy')}</>
                        )}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <RecurringSection
        t={t}
        loading={recurring.isLoading}
        error={!!recurring.error}
        rows={recurring.data?.rows ?? []}
        monthlyTotal={recurring.data?.active_monthly_total_usd ?? 0}
      />

      <VendorSection
        t={t}
        loading={vendor.isLoading}
        error={!!vendor.error}
        rows={vendor.data?.rows ?? []}
      />

      <ConnectionsSection t={t} />
    </div>
  );
}

/**
 * Estimate vs. actuals — for the reconcile-type vendors (OpenRouter LLM, GPU compute) shows the
 * per-run TRACKED cost beside the real synced/entered INVOICE and the drift between them. GPU per-run
 * is a single combined bucket, so Modal + RunPod invoices are summed and compared against it together.
 * Renders nothing until at least one invoice exists, so the dashboard stays quiet on a fresh install.
 */
function ReconciliationSection({
  t, loading, error, m,
}: {
  t: T;
  loading: boolean;
  error: boolean;
  m?: import('@/hooks/useAdminFinance').MarginResponse;
}) {
  const reconciled = m?.cost_reconciled_by_provider ?? [];
  if (!loading && !error && reconciled.length === 0) return null;

  const perRun = (m?.cost_by_provider ?? []).filter((c) => c.type === 'per_run');
  const trackedOf = (p: string) => perRun.find((c) => c.provider === p)?.usd ?? 0;
  const gpuActual = reconciled
    .filter((r) => r.provider === 'modal' || r.provider === 'runpod')
    .reduce((s, r) => s + r.actual_usd, 0);
  const orActual = reconciled.find((r) => r.provider === 'openrouter')?.actual_usd ?? 0;

  const rows = [
    {
      key: 'openrouter', label: t('provider.openrouter'),
      tracked: trackedOf('openrouter'), actual: orActual,
      hasInvoice: reconciled.some((r) => r.provider === 'openrouter'),
    },
    {
      key: 'gpu', label: t('provider.gpu'),
      tracked: trackedOf('gpu'), actual: gpuActual,
      hasInvoice: reconciled.some((r) => r.provider === 'modal' || r.provider === 'runpod'),
    },
  ].filter((r) => r.tracked > 0 || r.actual > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('reconciliation.title')}</CardTitle>
        <CardDescription>{t('reconciliation.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <SkeletonRows n={2} />
        ) : error ? (
          <ErrorLine>{t('common.error')}</ErrorLine>
        ) : rows.length === 0 ? (
          <Empty>{t('cost.empty')}</Empty>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('reconciliation.colProvider')}</TableHead>
                  <TableHead className="text-right">{t('reconciliation.colTracked')}</TableHead>
                  <TableHead className="text-right">{t('reconciliation.colActual')}</TableHead>
                  <TableHead className="text-right">{t('reconciliation.colDrift')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => {
                  const drift = r.actual - r.tracked;
                  const driftTone = !r.hasInvoice
                    ? ''
                    : Math.abs(drift) > 0.01
                      ? 'text-amber-600'
                      : 'text-emerald-600';
                  return (
                    <TableRow key={r.key}>
                      <TableCell className="font-medium">{r.label}</TableCell>
                      <TableCell className="text-right">{usd(r.tracked)}</TableCell>
                      <TableCell className="text-right">
                        {r.hasInvoice
                          ? usd(r.actual)
                          : <span className="text-muted-foreground italic">{t('reconciliation.noInvoice')}</span>}
                      </TableCell>
                      <TableCell className={`text-right ${driftTone}`}>
                        {r.hasInvoice ? `${drift >= 0 ? '+' : ''}${usd(drift)}` : '—'}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ConnectionsSection({ t }: { t: T }) {
  const q = useConnections();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('connections.title')}</CardTitle>
        <CardDescription>{t('connections.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent>
        {q.isLoading ? (
          <SkeletonRows n={3} />
        ) : q.error ? (
          <ErrorLine>{t('common.error')}</ErrorLine>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(q.data?.connections ?? []).map((conn) => (
              <ConnectionCard key={conn.provider} conn={conn} t={t} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ConnectionCard({ conn, t }: { conn: VendorConnection; t: T }) {
  const toggle = useToggleConnection();
  const sync = useSyncConnection();
  const isAuto = conn.capability === 'auto';
  const canEnable = isAuto && conn.secret_present;
  const providerLabel = t(`provider.${conn.provider}`, { defaultValue: conn.provider });

  const onSync = () => {
    sync.mutate(conn.provider, {
      onSuccess: (r) => (r.success ? toast.success(providerLabel) : toast.error(r.error ?? t('connections.syncError'))),
      onError: () => toast.error(t('connections.syncError')),
    });
  };

  return (
    <div className="flex flex-col gap-2 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 truncate font-medium">{providerLabel}</span>
        <Badge variant={isAuto ? 'secondary' : 'outline'}>{isAuto ? t('connections.auto') : t('connections.manual')}</Badge>
      </div>

      {isAuto ? (
        <>
          <div className="flex items-center gap-1.5 text-xs">
            {conn.secret_present ? (
              <><CheckCircle2 className="text-emerald-600 h-3.5 w-3.5 dark:text-emerald-400" aria-hidden="true" />{t('connections.connected')}</>
            ) : (
              <><AlertCircle className="text-muted-foreground h-3.5 w-3.5" aria-hidden="true" />{t('connections.notConfigured')}</>
            )}
          </div>
          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={conn.enabled}
                disabled={!canEnable || toggle.isPending}
                onCheckedChange={(v) => toggle.mutate({ provider: conn.provider, enabled: v })}
                aria-label={t('connections.enable')}
              />
              {t('connections.enable')}
            </label>
            <Button size="sm" variant="outline" className="h-8" disabled={!canEnable || sync.isPending} onClick={onSync}>
              {sync.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <RefreshCw className="mr-1 h-3.5 w-3.5" aria-hidden="true" />}
              {sync.isPending ? t('connections.syncing') : t('connections.sync')}
            </Button>
          </div>
          <div className="text-muted-foreground text-xs">
            {t('connections.lastSync')}: {conn.last_synced_at ? (
              <>{new Date(conn.last_synced_at).toLocaleDateString()} {conn.last_amount_usd != null && (
                <span className="text-foreground font-medium">
                  · {usd(Number(conn.last_amount_usd))}
                  {conn.provider === 'openrouter' && (
                    <span className="text-muted-foreground font-normal"> {t('connections.accountTotal')}</span>
                  )}
                </span>
              )}</>
            ) : (
              t('connections.never')
            )}
          </div>
          {conn.status === 'error' && conn.last_error && (
            <p className="text-destructive text-xs" role="alert">{conn.last_error}</p>
          )}
        </>
      ) : (
        <p className="text-muted-foreground text-xs">{t('connections.manualNote')}</p>
      )}
    </div>
  );
}

type T = ReturnType<typeof useTranslation>['t'];

function TrendChart({ t }: { t: T }) {
  const [gran, setGran] = useState<Granularity>('day');
  const daysFor: Record<Granularity, number> = { day: 30, week: 90, month: 365 };
  const q = useTimeseries(gran, daysFor[gran]);
  const data = q.data?.series ?? [];
  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle>{t('chart.title')}</CardTitle>
          <CardDescription>{t('chart.subtitle')}</CardDescription>
        </div>
        <Select value={gran} onValueChange={(v) => setGran(v as Granularity)}>
          <SelectTrigger className="w-32" aria-label={t('chart.title')}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="day">{t('chart.granDay')}</SelectItem>
            <SelectItem value="week">{t('chart.granWeek')}</SelectItem>
            <SelectItem value="month">{t('chart.granMonth')}</SelectItem>
          </SelectContent>
        </Select>
      </CardHeader>
      <CardContent>
        {q.isLoading ? (
          <Skeleton className="h-72 w-full" />
        ) : q.error ? (
          <ErrorLine>{t('common.error')}</ErrorLine>
        ) : data.length === 0 ? (
          <Empty>{t('chart.empty')}</Empty>
        ) : (
          <ResponsiveContainer width="100%" height={288}>
            <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="fin-rev" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="fin-cost" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#ef4444" stopOpacity={0.25} />
                  <stop offset="95%" stopColor="#ef4444" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="currentColor" strokeOpacity={0.1} />
              <XAxis dataKey="bucket" tick={{ fontSize: 11 }} minTickGap={24} />
              <YAxis tick={{ fontSize: 11 }} width={60} tickFormatter={(v) => usd(Number(v))} />
              <Tooltip formatter={(value) => usd(Number(value))} labelClassName="text-foreground" />
              <Legend />
              <Area type="monotone" dataKey="revenue_usd" name={t('chart.revenue')} stroke="#10b981" fill="url(#fin-rev)" strokeWidth={2} />
              <Area type="monotone" dataKey="cost_usd" name={t('chart.cost')} stroke="#ef4444" fill="url(#fin-cost)" strokeWidth={2} />
              <Area type="monotone" dataKey="margin_usd" name={t('chart.margin')} stroke="#6366f1" fill="none" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </CardContent>
    </Card>
  );
}

function Kpi(props: { title: string; desc: string; value: string; loading: boolean; error: boolean; tone?: 'good' | 'bad' }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-muted-foreground text-sm font-medium">{props.title}</CardTitle>
      </CardHeader>
      <CardContent>
        {props.loading ? (
          <Skeleton className="h-8 w-24" />
        ) : props.error ? (
          <span className="text-destructive text-sm">—</span>
        ) : (
          <div className={`text-2xl font-semibold ${props.tone === 'bad' ? 'text-destructive' : props.tone === 'good' ? 'text-emerald-600 dark:text-emerald-400' : ''}`}>
            {props.value}
          </div>
        )}
        <p className="text-muted-foreground mt-1 text-xs">{props.desc}</p>
      </CardContent>
    </Card>
  );
}

function CostBars({ items, t }: { items: { provider: string; type?: string; usd: number }[]; t: T }) {
  const max = Math.max(...items.map((i) => i.usd), 0.000001);
  const providerLabel = (p: string) => t(`provider.${p}`, { defaultValue: p });
  return (
    <div className="space-y-3">
      {items.map((i) => (
        <div key={`${i.provider}-${i.type}`} className="space-y-1">
          <div className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2">
              {providerLabel(i.provider)}
              {i.type === 'recurring' && <Badge variant="outline" className="text-xs">{t('cost.recurring')}</Badge>}
              {i.type === 'per_run' && <Badge variant="outline" className="text-xs">{t('cost.perRun')}</Badge>}
            </span>
            <span className="font-medium tabular-nums">{usd(i.usd)}</span>
          </div>
          <div className="bg-muted h-2 w-full overflow-hidden rounded">
            <div className="bg-primary h-full rounded" style={{ width: `${Math.max(2, (i.usd / max) * 100)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

function RecurringSection(props: { t: T; loading: boolean; error: boolean; rows: import('@/hooks/useAdminFinance').RecurringCost[]; monthlyTotal: number }) {
  const { t } = props;
  const add = useAddRecurringCost();
  const update = useUpdateRecurringCost();
  const del = useDeleteRecurringCost();
  const [provider, setProvider] = useState<string>('clerk');
  const [monthly, setMonthly] = useState('');
  const [label, setLabel] = useState('');

  const submit = () => {
    const m = Number(monthly);
    if (!Number.isFinite(m) || m < 0) return;
    add.mutate(
      { provider, monthly_usd: m, label: label || undefined },
      { onSuccess: () => { setMonthly(''); setLabel(''); }, onError: () => toast.error(t('common.error')) },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('recurring.title')}</CardTitle>
        <CardDescription>{t('recurring.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-2 print:hidden">
          <Select value={provider} onValueChange={setProvider}>
            <SelectTrigger className="w-44" aria-label={t('recurring.provider')}><SelectValue /></SelectTrigger>
            <SelectContent>
              {VENDOR_PROVIDERS.map((p) => (
                <SelectItem key={p} value={p}>{t(`provider.${p}`, { defaultValue: p })}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input className="w-32" type="number" min="0" step="0.01" inputMode="decimal"
            placeholder={t('recurring.monthly')} value={monthly} onChange={(e) => setMonthly(e.target.value)}
            aria-label={t('recurring.monthly')} />
          <Input className="w-44" placeholder={t('recurring.labelPlaceholder')} value={label}
            onChange={(e) => setLabel(e.target.value)} aria-label={t('recurring.label')} />
          <Button onClick={submit} disabled={add.isPending || !monthly}>
            {add.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            {t('recurring.add')}
          </Button>
          <span className="text-muted-foreground ml-auto text-sm">
            {t('recurring.monthlyTotal')}: <span className="text-foreground font-medium">{usd(props.monthlyTotal)}</span>{t('common.perMonth')}
          </span>
        </div>

        {props.loading ? (
          <SkeletonRows n={3} />
        ) : props.error ? (
          <ErrorLine>{t('common.error')}</ErrorLine>
        ) : props.rows.length === 0 ? (
          <Empty>{t('recurring.empty')}</Empty>
        ) : (
          <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('recurring.provider')}</TableHead>
                <TableHead>{t('recurring.label')}</TableHead>
                <TableHead className="text-right">{t('recurring.monthly')}</TableHead>
                <TableHead className="text-right">{t('recurring.active')}</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {props.rows.map((r) => (
                <TableRow key={r.id} className={r.active ? '' : 'opacity-50'}>
                  <TableCell className="font-medium">{t(`provider.${r.provider}`, { defaultValue: r.provider })}</TableCell>
                  <TableCell>{r.label ?? '—'}</TableCell>
                  <TableCell className="text-right">{usd(Number(r.monthly_usd))}{t('common.perMonth')}</TableCell>
                  <TableCell className="text-right">
                    <Switch
                      checked={r.active}
                      disabled={update.isPending}
                      aria-label={t('recurring.active')}
                      onCheckedChange={(active) =>
                        update.mutate({ id: r.id, active }, { onError: () => toast.error(t('common.error')) })
                      }
                    />
                  </TableCell>
                  <TableCell className="text-right">
                    <Button size="icon" variant="ghost" aria-label={t('recurring.delete')}
                      disabled={del.isPending} onClick={() => del.mutate(r.id, { onError: () => toast.error(t('common.error')) })}>
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function VendorSection(props: { t: T; loading: boolean; error: boolean; rows: import('@/hooks/useAdminFinance').VendorCost[] }) {
  const { t } = props;
  const add = useAddVendorCost();
  const [provider, setProvider] = useState<string>('modal');
  const [amount, setAmount] = useState('');
  const [periodStart, setPeriodStart] = useState('');

  const submit = () => {
    const a = Number(amount);
    if (!Number.isFinite(a) || a <= 0) return;
    add.mutate(
      { provider, amount_usd: a, period_start: periodStart || undefined },
      { onSuccess: () => { setAmount(''); setPeriodStart(''); }, onError: () => toast.error(t('common.error')) },
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('vendor.title')}</CardTitle>
        <CardDescription>{t('vendor.subtitle')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-2 print:hidden">
          <Select value={provider} onValueChange={setProvider}>
            <SelectTrigger className="w-44" aria-label={t('vendor.provider')}><SelectValue /></SelectTrigger>
            <SelectContent>
              {VENDOR_PROVIDERS.map((p) => (
                <SelectItem key={p} value={p}>{t(`provider.${p}`, { defaultValue: p })}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input className="w-32" type="number" min="0" step="0.01" inputMode="decimal"
            placeholder={t('vendor.amount')} value={amount} onChange={(e) => setAmount(e.target.value)}
            aria-label={t('vendor.amount')} />
          <Input className="w-40" type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)}
            aria-label={t('vendor.periodStart')} />
          <Button onClick={submit} disabled={add.isPending || !amount}>
            {add.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
            {t('vendor.add')}
          </Button>
        </div>

        {props.loading ? (
          <SkeletonRows n={3} />
        ) : props.error ? (
          <ErrorLine>{t('common.error')}</ErrorLine>
        ) : props.rows.length === 0 ? (
          <Empty>{t('vendor.empty')}</Empty>
        ) : (
          <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('vendor.provider')}</TableHead>
                <TableHead className="text-right">{t('vendor.amount')}</TableHead>
                <TableHead>{t('vendor.periodStart')}</TableHead>
                <TableHead>{t('vendor.note')}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {props.rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell className="font-medium">{t(`provider.${r.provider}`, { defaultValue: r.provider })}</TableCell>
                  <TableCell className="text-right">{usd(Number(r.amount_usd))}</TableCell>
                  <TableCell>{r.period_start ?? '—'}</TableCell>
                  <TableCell className="text-muted-foreground">{r.note ?? '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SkeletonRows({ n }: { n: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: n }).map((_, i) => <Skeleton key={i} className="h-8 w-full" />)}
    </div>
  );
}
function ErrorLine({ children }: { children: React.ReactNode }) {
  return <p role="alert" className="text-destructive text-sm">{children}</p>;
}
function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-muted-foreground rounded border border-dashed p-6 text-center text-sm">{children}</p>;
}

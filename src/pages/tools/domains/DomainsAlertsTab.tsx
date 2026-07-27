// Alerts tab — price alerts on a portfolio's combined value, evaluated by
// the weekly Monday revaluation cron.
//
// Scope decision (verified against the backend contract before deciding,
// same rigor as the deep-report share-button skip): `POST /api/domains/alerts`
// requires exactly one of `portfolio_id` / `domain_id`, both real uuids. This
// tab only offers PORTFOLIO-target alert creation. A "type any domain"
// target would need a `domains.id` uuid, and — same constraint as the
// Portfolios tab's member list — no FE flow yields one for an arbitrary
// domain string outside of `POST /api/domains/portfolios/:id/domains`
// (portfolio membership). Building a working domain-target picker here
// would mean either a new backend list-domains endpoint or silently
// creating throwaway portfolio memberships as a side effect of "create an
// alert" — neither is in scope for this pass. Domain-target alerts, if any
// exist (created some other way), still display correctly in the list below
// (`target_name` is resolved server-side for both kinds).
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Bell, Trash2 } from 'lucide-react';
import { toast } from 'sonner';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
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

import { useAuth } from '@/hooks/useAuth';
import { ApiError } from '@/lib/api';
import {
  createAlert,
  deleteAlert,
  listAlerts,
  listPortfolios,
  setAlertActive,
  type DomainAlert,
  type PortfolioSummary,
} from '@/lib/domainsApi';
import { QuotaUpsellActions } from '@/components/tools/QuotaUpsellActions';
import { formatRelativeTime } from './domains-time';

const UPSELL_CODES = new Set(['QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED', 'PLAN_GATE_REQUIRED']);
type Direction = 'up' | 'down' | 'both';

export function DomainsAlertsTab() {
  const { t, i18n } = useTranslation('domains');
  const { getAuthToken } = useAuth();

  const [alerts, setAlerts] = useState<DomainAlert[] | null>(null);
  const [portfolios, setPortfolios] = useState<PortfolioSummary[] | null>(null);
  const [targetPortfolioId, setTargetPortfolioId] = useState('');
  const [thresholdPct, setThresholdPct] = useState('20');
  const [direction, setDirection] = useState<Direction>('both');
  const [creating, setCreating] = useState(false);
  const [createErrorCode, setCreateErrorCode] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DomainAlert | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const token = await getAuthToken();
      if (!token) return;
      const [alertList, portfolioList] = await Promise.all([
        listAlerts(token).catch(() => []),
        listPortfolios(token).catch(() => []),
      ]);
      setAlerts(alertList);
      setPortfolios(portfolioList);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleCreate() {
    const pct = Number(thresholdPct);
    if (!targetPortfolioId || !Number.isFinite(pct) || pct <= 0 || pct > 1000 || creating) return;
    setCreating(true);
    setCreateErrorCode(null);
    try {
      const token = await getAuthToken();
      if (!token) {
        setCreateErrorCode('FORBIDDEN');
        return;
      }
      const created = await createAlert(token, { portfolio_id: targetPortfolioId, threshold_pct: pct, direction });
      const portfolioName = portfolios?.find((p) => p.id === targetPortfolioId)?.name ?? null;
      setAlerts((prev) => [
        {
          id: created.id,
          portfolio_id: created.portfolio_id,
          domain_id: created.domain_id,
          target_name: portfolioName,
          threshold_pct: created.threshold_pct,
          direction: created.direction,
          active: created.active,
          last_triggered_at: null,
          created_at: created.created_at,
        },
        ...(prev ?? []),
      ]);
    } catch (err) {
      setCreateErrorCode(err instanceof ApiError ? err.code : 'UNKNOWN');
    } finally {
      setCreating(false);
    }
  }

  async function handleToggle(alert: DomainAlert, active: boolean) {
    if (togglingId) return;
    setTogglingId(alert.id);
    try {
      const token = await getAuthToken();
      if (!token) return;
      await setAlertActive(token, alert.id, active);
      setAlerts((prev) => (prev ?? []).map((a) => (a.id === alert.id ? { ...a, active } : a)));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('errors.unknown_title'));
    } finally {
      setTogglingId(null);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const token = await getAuthToken();
      if (!token) return;
      await deleteAlert(token, deleteTarget.id);
      setAlerts((prev) => (prev ?? []).filter((a) => a.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t('errors.unknown_title'));
    } finally {
      setDeleting(false);
    }
  }

  const isLimitError = !!createErrorCode && UPSELL_CODES.has(createErrorCode);
  const isForbidden = createErrorCode === 'FORBIDDEN';
  const hasPortfolios = (portfolios?.length ?? 0) > 0;

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">{t('alerts.intro')}</p>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{t('alerts.create_heading')}</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {portfolios !== null && !hasPortfolios ? (
            <p className="text-sm text-muted-foreground" data-testid="alerts-no-portfolios">
              {t('alerts.no_portfolios')}
            </p>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="alert-target">{t('alerts.target_label')}</Label>
                <Select value={targetPortfolioId} onValueChange={setTargetPortfolioId}>
                  <SelectTrigger id="alert-target" className="w-48" data-testid="alert-target-select">
                    <SelectValue placeholder={t('alerts.target_placeholder')} />
                  </SelectTrigger>
                  <SelectContent>
                    {(portfolios ?? []).map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="alert-threshold">{t('alerts.threshold_label')}</Label>
                <Input
                  id="alert-threshold"
                  type="number"
                  min={1}
                  max={1000}
                  value={thresholdPct}
                  onChange={(e) => setThresholdPct(e.target.value)}
                  className="w-24"
                  data-testid="alert-threshold-input"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="alert-direction">{t('alerts.direction_label')}</Label>
                <Select value={direction} onValueChange={(v) => setDirection(v as Direction)}>
                  <SelectTrigger id="alert-direction" className="w-36" data-testid="alert-direction-select">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="up">{t('alerts.direction.up')}</SelectItem>
                    <SelectItem value="down">{t('alerts.direction.down')}</SelectItem>
                    <SelectItem value="both">{t('alerts.direction.both')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <Button
                onClick={() => void handleCreate()}
                disabled={!targetPortfolioId || creating}
                className="gap-1.5"
                data-testid="alert-create-submit"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {t('alerts.create_cta')}
              </Button>
            </div>
          )}

          {createErrorCode ? (
            isLimitError ? (
              <QuotaUpsellActions errorCode={createErrorCode} />
            ) : isForbidden ? (
              <Alert data-testid="alert-create-forbidden">
                <AlertTitle>{t('errors.forbidden_title')}</AlertTitle>
                <AlertDescription>{t('errors.forbidden_body')}</AlertDescription>
              </Alert>
            ) : (
              <Alert variant="destructive">
                <AlertTitle>{t('errors.unknown_title')}</AlertTitle>
              </Alert>
            )
          ) : null}
        </CardContent>
      </Card>

      {alerts === null ? (
        <Skeleton className="h-24 w-full" />
      ) : alerts.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center">
            <p className="text-sm font-medium">{t('alerts.empty_title')}</p>
            <p className="mt-1 text-sm text-muted-foreground">{t('alerts.empty_body')}</p>
          </CardContent>
        </Card>
      ) : (
        <ul className="space-y-2" data-testid="alerts-list">
          {alerts.map((a) => (
            <li key={a.id}>
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{a.target_name ?? '—'}</p>
                    <p className="text-xs text-muted-foreground">
                      {t('alerts.threshold_display', { pct: a.threshold_pct, direction: t(`alerts.direction.${a.direction}`) })}
                      {' · '}
                      {a.last_triggered_at
                        ? t('alerts.last_triggered', { time: formatRelativeTime(a.last_triggered_at, i18n.language) })
                        : t('alerts.never_triggered')}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {!a.active ? <Badge variant="secondary">{t('alerts.inactive_badge')}</Badge> : null}
                    <Switch
                      checked={a.active}
                      disabled={togglingId === a.id}
                      onCheckedChange={(checked) => void handleToggle(a, checked)}
                      aria-label={t('alerts.active_label')}
                      data-testid={`alert-toggle-${a.id}`}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-destructive"
                      onClick={() => setDeleteTarget(a)}
                      aria-label={t('alerts.delete_cta')}
                      title={t('alerts.delete_cta')}
                      data-testid={`alert-delete-${a.id}`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <AlertDialog open={deleteTarget !== null} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('alerts.delete_confirm_title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('alerts.delete_confirm_body', { target: deleteTarget?.target_name ?? '' })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{t('alerts.delete_cancel')}</AlertDialogCancel>
            <AlertDialogAction disabled={deleting} onClick={() => void handleConfirmDelete()}>
              {t('alerts.delete_confirm_action')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

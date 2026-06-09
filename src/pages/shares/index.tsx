// /shares — "My shares" owner-management page (SHARE-LINK hardening slice).
//
// Lists every share the signed-in user has created (GET /api/me/shares), with
// per-row status (active / revoked / expired derived from revoked_at +
// expires_at), a copy-link action, and a revoke action gated behind a confirm
// dialog. Mirrors the /reports page conventions (protected, NOT
// VerifiedEmailGated, offset pagination, Card-per-row, full state coverage).
//
// Backend:
//   GET  /api/me/shares?limit&offset  → { data: MyShareRow[], pagination }
//   POST /api/shares/:code/revoke     → flips the row to revoked
//
// Pagination: the backend is offset-based and returns `{ limit, offset, count }`
// with NO total — `hasMoreShares()` derives the next-page affordance from
// `count === limit`. We never show an absolute "X of Y" count because the
// backend deliberately avoids a COUNT(*) on the hot path.

import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  Link2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  Trash2,
  Eye,
  Globe,
  EyeOff,
  Lock,
  CheckCircle2,
  XCircle,
  Clock,
} from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  useMyShares,
  useRevokeShare,
  deriveShareStatus,
  hasMoreShares,
  type MyShareRow,
  type ShareStatus,
} from '@/hooks/useShare';
import { buildCanonicalShareUrl, copyToClipboard } from '@/lib/sharing';
import { telemetry } from '@/lib/telemetry';
import { ApiError } from '@/lib/api';

const PAGE_SIZE = 20;

export default function MySharesPage() {
  const { t } = useTranslation('sharing');
  const [offset, setOffset] = useState(0);
  // Which short_code is pending revoke confirmation (null = dialog closed).
  const [pendingRevoke, setPendingRevoke] = useState<MyShareRow | null>(null);

  const query = useMyShares({ limit: PAGE_SIZE, offset });
  const revoke = useRevokeShare();

  const shares = query.data?.data ?? [];
  const pagination = query.data?.pagination;
  const canGoNext = hasMoreShares(pagination);
  const canGoPrev = offset > 0;

  async function handleCopy(row: MyShareRow): Promise<void> {
    const url = buildCanonicalShareUrl(row.short_code);
    const result = await copyToClipboard(url);
    if (result.ok) {
      telemetry.shareCopied({ shortCode: row.short_code, toolId: row.tool_slug });
      toast.success(t('toast.copied'));
      return;
    }
    const reasonKey =
      result.reason === 'no-clipboard'
        ? 'toast.copy_failed_no_clipboard'
        : result.reason === 'denied'
          ? 'toast.copy_failed_denied'
          : 'toast.copy_failed_unknown';
    toast.error(t(reasonKey));
  }

  function confirmRevoke(): void {
    const row = pendingRevoke;
    if (!row) return;
    revoke.mutate(
      { shortCode: row.short_code },
      {
        onSuccess: () => {
          toast.success(t('my_shares.toast.revoked'));
          setPendingRevoke(null);
        },
        onError: (err) => {
          // 409 → the share was already revoked (e.g. another tab/admin). Treat
          // as a friendly terminal state rather than a hard error, and close
          // the dialog (the list invalidation isn't triggered on error, but the
          // row will reflect reality on the next refetch / manual reload).
          if (err instanceof ApiError && err.status === 409) {
            toast.message(t('my_shares.toast.already_revoked'));
            setPendingRevoke(null);
            void query.refetch();
            return;
          }
          // Everything else → canonical backend error code via the errors ns.
          const code = err instanceof ApiError ? err.code : 'UNKNOWN';
          toast.error(t(`errors.${code}`, { defaultValue: t('errors.UNKNOWN'), ns: 'errors' }));
        },
      },
    );
  }

  return (
    <div className="container mx-auto max-w-5xl space-y-6 px-4 py-6" data-testid="my-shares-page">
      {/* Page header */}
      <div className="space-y-1.5">
        <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
          <Link2 className="h-7 w-7 text-primary" aria-hidden="true" />
          {t('my_shares.page_title')}
        </h1>
        <p className="text-sm text-muted-foreground">{t('my_shares.page_subtitle')}</p>
      </div>

      {/* Error state */}
      {query.isError ? (
        <Alert variant="destructive" data-testid="my-shares-error">
          <AlertCircle className="h-4 w-4" aria-hidden="true" />
          <AlertTitle>{t('my_shares.error.title')}</AlertTitle>
          <AlertDescription>{t('my_shares.error.body')}</AlertDescription>
        </Alert>
      ) : null}

      {/* Loading state */}
      {query.isLoading ? (
        <div className="space-y-2" data-testid="my-shares-loading" aria-busy="true" aria-label={t('my_shares.loading')}>
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
      ) : null}

      {/* Empty state */}
      {!query.isLoading && !query.isError && shares.length === 0 ? (
        <Card>
          <CardContent
            className="flex flex-col items-center justify-center gap-3 py-12 text-center"
            data-testid="my-shares-empty"
          >
            <Link2 className="h-10 w-10 text-muted-foreground" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-medium">{t('my_shares.empty.title')}</p>
              <p className="text-sm text-muted-foreground max-w-md">{t('my_shares.empty.body')}</p>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link to="/tools">{t('my_shares.empty.cta')}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {/* List */}
      {!query.isLoading && shares.length > 0 ? (
        <>
          <ul className="space-y-2" data-testid="my-shares-list">
            {shares.map((row) => (
              <ShareRow
                key={row.short_code}
                row={row}
                onCopy={() => handleCopy(row)}
                onRevoke={() => setPendingRevoke(row)}
              />
            ))}
          </ul>

          {/* Pagination footer — offset-based; only render when paging is possible. */}
          {canGoPrev || canGoNext ? (
            <div
              className="flex items-center justify-between gap-3 pt-2"
              data-testid="my-shares-pagination"
            >
              <span className="text-xs text-muted-foreground tabular-nums" data-testid="my-shares-page">
                {t('my_shares.pagination.page', { page: Math.floor(offset / PAGE_SIZE) + 1 })}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setOffset((o) => Math.max(0, o - PAGE_SIZE))}
                  disabled={!canGoPrev}
                  data-testid="my-shares-prev"
                  className="gap-1"
                >
                  <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                  {t('my_shares.pagination.prev')}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setOffset((o) => o + PAGE_SIZE)}
                  disabled={!canGoNext}
                  data-testid="my-shares-next"
                  className="gap-1"
                >
                  {t('my_shares.pagination.next')}
                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}

      {/* Revoke confirm dialog — single instance, driven by `pendingRevoke`. */}
      <AlertDialog
        open={pendingRevoke !== null}
        onOpenChange={(open) => {
          if (!open && !revoke.isPending) setPendingRevoke(null);
        }}
      >
        <AlertDialogContent data-testid="my-shares-revoke-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('my_shares.revoke_dialog.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('my_shares.revoke_dialog.description')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={revoke.isPending}>
              {t('my_shares.revoke_dialog.cancel')}
            </AlertDialogCancel>
            {/* Use a plain Button (not AlertDialogAction) so we control closing:
                the dialog stays open while the mutation is in flight and only
                closes via the onSuccess/onError handlers. */}
            <Button
              variant="destructive"
              onClick={confirmRevoke}
              disabled={revoke.isPending}
              data-testid="my-shares-revoke-confirm"
            >
              {revoke.isPending
                ? t('my_shares.revoke_dialog.confirming')
                : t('my_shares.revoke_dialog.confirm')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────
// Per-row rendering
// ─────────────────────────────────────────────────────────────────────

function ShareRow({
  row,
  onCopy,
  onRevoke,
}: {
  row: MyShareRow;
  onCopy: () => void;
  onRevoke: () => void;
}) {
  const { t } = useTranslation('sharing');
  const status = deriveShareStatus(row);
  const title = row.title.trim().length > 0 ? row.title : t('my_shares.untitled');
  const isActive = status === 'active';

  return (
    <li>
      <Card
        data-testid={`my-shares-row-${row.short_code}`}
        data-status={status}
        data-privacy={row.privacy_mode}
        className="overflow-hidden"
      >
        <CardContent className="p-4 space-y-2">
          {/* Header: title + badges */}
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              <p className="font-medium truncate" title={title}>
                {title}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <PrivacyBadge privacy={row.privacy_mode} />
                <StatusBadge status={status} />
                <Badge variant="outline" className="gap-1 text-[10px]">
                  <Eye className="h-3 w-3" aria-hidden="true" />
                  {t('my_shares.views_count', { count: row.view_count })}
                </Badge>
              </div>
            </div>
            {/* Actions */}
            <div className="flex shrink-0 items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={onCopy}
                data-testid={`my-shares-row-${row.short_code}-copy`}
                aria-label={t('my_shares.actions.copy_link')}
                className="gap-1.5"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span className="hidden sm:inline">{t('my_shares.actions.copy_link')}</span>
              </Button>
              <Button
                asChild
                variant="ghost"
                size="icon"
                aria-label={t('my_shares.actions.open')}
                data-testid={`my-shares-row-${row.short_code}-open`}
              >
                <Link to={`/s/${row.short_code}`}>
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
              {isActive ? (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={onRevoke}
                  aria-label={t('my_shares.actions.revoke')}
                  data-testid={`my-shares-row-${row.short_code}-revoke`}
                  className="text-destructive hover:text-destructive"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              ) : null}
            </div>
          </div>

          {/* Footer: tool + timestamps */}
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground tabular-nums pt-1">
            <span data-testid={`my-shares-row-${row.short_code}-tool`}>{row.tool_slug}</span>
            <span>{t('my_shares.created_on', { date: formatDate(row.created_at) })}</span>
            <ExpiryMeta row={row} status={status} />
          </div>
        </CardContent>
      </Card>
    </li>
  );
}

/** Renders the most relevant lifecycle date for the row: revoked-on for a
 *  revoked share, expired-on for an expired one, else expires-on / no-expiry. */
function ExpiryMeta({ row, status }: { row: MyShareRow; status: ShareStatus }) {
  const { t } = useTranslation('sharing');
  if (status === 'revoked' && row.revoked_at) {
    return <span>{t('my_shares.revoked_on', { date: formatDate(row.revoked_at) })}</span>;
  }
  if (status === 'expired' && row.expires_at) {
    return <span>{t('my_shares.expired_on', { date: formatDate(row.expires_at) })}</span>;
  }
  if (row.expires_at) {
    return <span>{t('my_shares.expires_on', { date: formatDate(row.expires_at) })}</span>;
  }
  return <span>{t('my_shares.no_expiry')}</span>;
}

function PrivacyBadge({ privacy }: { privacy: MyShareRow['privacy_mode'] }) {
  const { t } = useTranslation('sharing');
  const cfg = PRIVACY_CONFIG[privacy];
  const Icon = cfg.icon;
  return (
    <Badge variant="outline" className="gap-1 text-[10px]" data-testid={`my-shares-privacy-${privacy}`}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {t(`my_shares.privacy.${privacy}`)}
    </Badge>
  );
}

function StatusBadge({ status }: { status: ShareStatus }) {
  const { t } = useTranslation('sharing');
  const cfg = STATUS_CONFIG[status];
  const Icon = cfg.icon;
  return (
    <Badge variant="outline" className={`gap-1 text-[10px] ${cfg.cls}`} data-testid={`my-shares-status-${status}`}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      {t(`my_shares.status.${status}`)}
    </Badge>
  );
}

const PRIVACY_CONFIG: Record<MyShareRow['privacy_mode'], { icon: typeof Globe }> = {
  'link-public': { icon: Globe },
  'link-unlisted': { icon: EyeOff },
  'link-private': { icon: Lock },
};

const STATUS_CONFIG: Record<ShareStatus, { icon: typeof CheckCircle2; cls: string }> = {
  active: { icon: CheckCircle2, cls: 'border-emerald-500/40 text-emerald-700 dark:text-emerald-300' },
  revoked: { icon: XCircle, cls: 'border-rose-500/40 text-rose-700 dark:text-rose-300' },
  expired: { icon: Clock, cls: 'border-amber-500/40 text-amber-700 dark:text-amber-300' },
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

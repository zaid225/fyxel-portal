// Billing & usage page (PRD-07). Protected route /billing.
//
// Shows the signed-in user's current plan + subscription status, this period's
// usage against their quotas (from GET /api/me/entitlements), a past-due banner
// when a payment has failed, and a CTA into /pricing to change plan. Razorpay
// owns the payment surface; this page is the in-app account view.
//
// i18n: all copy via the `billing` namespace (PRD-19).
//
// Checkout return + activating poll: after a Razorpay hosted-checkout redirect
// (or the embedded-modal fallback) the user lands back here at
// `/billing?checkout=success` (or `?checkout=pending`). Activation is
// webhook-driven and asynchronous, so the plan may not have flipped to a paid
// tier yet. When the param is present we surface a "payment received —
// activating…" banner and poll GET /api/me/entitlements every ~3s for up to
// ~30s, until `planSlug` reflects a paid plan. If it doesn't flip in time we
// show a calm "still processing, check back shortly" message — NOT an error,
// because the webhook may simply be a few seconds behind.
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ME_QUERY_KEY } from '@/hooks/usePermissions';
import { CheckCircle2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Download } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import {
  getEntitlements,
  getPayments,
  type Entitlements,
  type UsageWindow,
} from '@/lib/billingApi';
import { CreditsCard } from './CreditsCard';
import { SeatManager } from './SeatManager';

/** How often we re-check entitlements while waiting for the webhook to land. */
const POLL_INTERVAL_MS = 3_000;
/** Give the webhook this long before we fall back to the "still processing" copy. */
const POLL_TIMEOUT_MS = 30_000;

/** Activation poll phases. `idle` = no checkout return in the URL. */
type ActivationPhase = 'idle' | 'activating' | 'active' | 'timed_out';

/** A paid plan is anything that isn't the free tier. Mirrors backend `isPaid`. */
function entIsPaid(ent: Entitlements | undefined): boolean {
  return !!ent && ent.planSlug !== 'free' && ent.isPaid;
}

export default function BillingPage() {
  const { t } = useTranslation('billing');
  const { getAuthToken, isAuthenticated, clerkLoaded } = useAuth();

  // Did the user just come back from checkout? `success` (paid) or `pending`
  // (modal dismissed / payment.failed) both land here; we poll either way since
  // a "pending" payment can still settle via the webhook a moment later.
  const [searchParams, setSearchParams] = useSearchParams();
  const returnedFromCheckout = searchParams.has('checkout');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['me', 'entitlements'],
    queryFn: async () => {
      const token = await getAuthToken();
      if (!token) throw new Error('no token');
      return getEntitlements(token);
    },
    enabled: clerkLoaded && isAuthenticated,
    staleTime: 60 * 1000,
  });

  const { data: payData } = useQuery({
    queryKey: ['me', 'payments'],
    queryFn: async () => {
      const token = await getAuthToken();
      if (!token) throw new Error('no token');
      return getPayments(token);
    },
    enabled: clerkLoaded && isAuthenticated,
    staleTime: 60 * 1000,
  });

  const ent = data?.entitlements;
  const usage = data?.usage ?? null;
  const payments = payData?.payments ?? [];
  const isPastDue = ent?.status === 'halted';
  const paid = entIsPaid(ent);
  const queryClient = useQueryClient();

  // ── Activation poll ──────────────────────────────────────────────────────
  // Drives the post-checkout banner. We only enter `activating` when we
  // returned from checkout AND the plan hasn't flipped to paid yet. Once it
  // flips (or we hit the timeout) we settle and stop polling.
  const phase: ActivationPhase = useMemo(() => {
    if (!returnedFromCheckout) return 'idle';
    if (paid) return 'active';
    return 'activating';
  }, [returnedFromCheckout, paid]);

  // Refetch entitlements on an interval until the plan goes paid or we time out.
  const [timedOut, setTimedOut] = useState(false);
  useEffect(() => {
    if (!returnedFromCheckout || paid) return;
    setTimedOut(false);
    const startedAt = Date.now();
    const interval = window.setInterval(() => {
      if (Date.now() - startedAt >= POLL_TIMEOUT_MS) {
        window.clearInterval(interval);
        setTimedOut(true);
        return;
      }
      void refetch();
    }, POLL_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [returnedFromCheckout, paid, refetch]);

  // Once the plan is active, drop the `?checkout=` param so a refresh doesn't
  // re-trigger the banner. Keep any other params the user may have on the URL.
  useEffect(() => {
    if (phase !== 'active' || !returnedFromCheckout) return;
    // Plan just confirmed paid. The entitlements query is already fresh (the
    // poll refetched it), but the `['me']` cache that usePlan / the header /
    // the AI shells read is still the pre-upgrade snapshot (5-min staleTime).
    // Invalidate it so every plan-driven surface flips to the new plan now,
    // instead of lagging until staleTime expires. (R1.1)
    void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
    const next = new URLSearchParams(searchParams);
    next.delete('checkout');
    setSearchParams(next, { replace: true });
  }, [phase, returnedFromCheckout, searchParams, setSearchParams, queryClient]);

  // Effective banner state: timed-out beats activating once the clock runs out.
  const bannerPhase: ActivationPhase =
    phase === 'activating' && timedOut ? 'timed_out' : phase;

  return (
    <div className="mx-auto max-w-3xl space-y-6 py-10">
      <header className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
        <Button asChild variant="outline">
          <Link to="/pricing">{ent?.isPaid ? t('change_plan') : t('upgrade')}</Link>
        </Button>
      </header>

      {bannerPhase !== 'idle' ? <ActivationBanner phase={bannerPhase} t={t} /> : null}

      {isLoading ? (
        <p className="text-muted-foreground">{t('loading')}</p>
      ) : isError || !ent ? (
        <p className="text-destructive">{t('error')}</p>
      ) : (
        <>
          {isPastDue ? (
            <Alert variant="destructive">
              <AlertTitle>{t('past_due.title')}</AlertTitle>
              <AlertDescription>{t('past_due.body')}</AlertDescription>
            </Alert>
          ) : null}

          {/* Current plan */}
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>{t(`plan.${ent.planSlug}`, { defaultValue: ent.planName })}</CardTitle>
                  <CardDescription>
                    {ent.isPaid ? t('status.paid') : t('status.free')}
                  </CardDescription>
                </div>
                <Badge variant={statusVariant(ent.status)}>
                  {t(`sub_status.${ent.status}`, { defaultValue: ent.status })}
                </Badge>
              </div>
            </CardHeader>
            {ent.currentPeriodEnd ? (
              <CardContent>
                <p className="text-muted-foreground text-sm">
                  {t('renews_on', { date: formatDate(ent.currentPeriodEnd) })}
                </p>
              </CardContent>
            ) : null}
          </Card>

          {/* Team seat manager — self-gates to per-seat/Team plans with an owned
              active subscription; renders null otherwise. */}
          <SeatManager entitlements={ent} />

          {/* Credits add-on — overflow pool. Always shown (balance 0 included). */}
          <CreditsCard />

          {/* Usage */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">{t('usage.title')}</CardTitle>
              <CardDescription>{t('usage.subtitle')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {usage ? (
                <>
                  <UsageRow label={t('usage.ai_month')} w={usage.aiRunsMonth} t={t} />
                  <UsageRow label={t('usage.ai_day')} w={usage.aiRunsDay} t={t} />
                  <UsageRow label={t('usage.premium_month')} w={usage.premiumAiMonth} t={t} hideWhenZero />
                  <UsageRow label={t('usage.video_month')} w={usage.videoMinutesMonth} t={t} hideWhenZero unit={t('usage.minutes')} />
                  <UsageRow label={t('usage.tools_day')} w={usage.toolRunsDay} t={t} />
                </>
              ) : (
                <p className="text-muted-foreground text-sm">{t('usage.none')}</p>
              )}
            </CardContent>
          </Card>

          {/* Transactions */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">{t('tx.title')}</CardTitle>
              <CardDescription>{t('tx.subtitle')}</CardDescription>
            </CardHeader>
            <CardContent>
              {payments.length === 0 ? (
                <p className="text-muted-foreground text-sm">{t('tx.none')}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t('tx.date')}</TableHead>
                      <TableHead>{t('tx.description')}</TableHead>
                      <TableHead>{t('tx.amount')}</TableHead>
                      <TableHead>{t('tx.status')}</TableHead>
                      <TableHead className="text-right">{t('tx.invoice')}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payments.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell>{formatDate(p.paidAt ?? p.createdAt)}</TableCell>
                        <TableCell>{p.description ?? '—'}</TableCell>
                        <TableCell>{formatMoney(p.amount, p.currency)}</TableCell>
                        <TableCell>
                          <Badge variant={paymentVariant(p.status)}>
                            {t(`tx.pay_status.${p.status}`, { defaultValue: p.status })}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {p.invoiceUrl ? (
                            <a
                              href={p.invoiceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-primary inline-flex items-center gap-1 text-sm hover:underline"
                            >
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                              {t('tx.download')}
                            </a>
                          ) : (
                            <span className="text-muted-foreground text-sm">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

/**
 * Post-checkout banner. Three live states:
 *   activating → spinner + "payment received, activating…"
 *   active     → success tick + "your plan is active"
 *   timed_out  → calm "still processing, check back shortly" (NOT an error)
 */
function ActivationBanner({
  phase,
  t,
}: {
  phase: Exclude<ActivationPhase, 'idle'>;
  t: ReturnType<typeof useTranslation>['0'];
}) {
  if (phase === 'active') {
    return (
      <Alert>
        <CheckCircle2 className="h-4 w-4 text-green-600 dark:text-green-500" aria-hidden="true" />
        <AlertTitle>{t('activation.active.title')}</AlertTitle>
        <AlertDescription>{t('activation.active.body')}</AlertDescription>
      </Alert>
    );
  }
  if (phase === 'timed_out') {
    return (
      <Alert>
        <AlertTitle>{t('activation.pending.title')}</AlertTitle>
        <AlertDescription>{t('activation.pending.body')}</AlertDescription>
      </Alert>
    );
  }
  // activating
  return (
    <Alert role="status" aria-live="polite">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      <AlertTitle>{t('activation.activating.title')}</AlertTitle>
      <AlertDescription>{t('activation.activating.body')}</AlertDescription>
    </Alert>
  );
}

function UsageRow({
  label,
  w,
  t,
  hideWhenZero,
  unit,
}: {
  label: string;
  w: UsageWindow;
  t: ReturnType<typeof useTranslation>['0'];
  hideWhenZero?: boolean;
  unit?: string;
}) {
  // limit 0 = not included on this plan; hide for premium/video on Free/Starter.
  if (hideWhenZero && w.limit === 0 && w.used === 0) return null;
  const unlimited = w.limit < 0;
  const pct = unlimited || w.limit === 0 ? 0 : Math.min(100, Math.round((w.used / w.limit) * 100));

  return (
    <div className="space-y-1.5">
      <div className="flex justify-between text-sm">
        <span>{label}</span>
        <span className="text-muted-foreground">
          {unlimited
            ? t('usage.unlimited')
            : `${w.used} / ${w.limit}${unit ? ` ${unit}` : ''}`}
        </span>
      </div>
      {!unlimited ? <Progress value={pct} /> : null}
    </div>
  );
}

function statusVariant(status: string): 'default' | 'secondary' | 'destructive' {
  if (status === 'active' || status === 'trialing') return 'default';
  if (status === 'halted' || status === 'cancelled' || status === 'expired') return 'destructive';
  return 'secondary';
}

function paymentVariant(status: string): 'default' | 'secondary' | 'destructive' {
  if (status === 'captured') return 'default';
  if (status === 'failed') return 'destructive';
  return 'secondary';
}

/** Format a minor-unit amount (paise/cents) with its currency symbol. */
function formatMoney(amountMinor: number, currency: string): string {
  const sym = currency === 'INR' ? '₹' : currency === 'USD' ? '$' : `${currency} `;
  return `${sym}${(amountMinor / 100).toFixed(2)}`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

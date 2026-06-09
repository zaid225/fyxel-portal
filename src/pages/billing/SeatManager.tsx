// Seat manager for the /billing page (Team / per-seat plans).
//
// Renders ONLY when the signed-in user is on a per-seat (Team) plan AND owns an
// active subscription we can target. Lets the owner add/remove seats with a
// stepper (clamped to the plan's `minSeats`), shows a live recurring-price
// preview (seats × per-seat price in the user's currency), and gates the change
// behind a confirmation modal that notes proration + effective date.
//
// Data sources:
//   - seat count + plan slug + active subscription id → entitlements
//     (`activeSubscriptionId` / `seats`, exposed by the billing agent), falling
//     back to `/api/me.current_subscription.id` for the id and to `minSeats`
//     for the count when entitlements don't carry them yet.
//   - per-seat PRICE + `minSeats` → the plans catalog (`getPlans`), matched by
//     the current plan slug. Entitlements don't carry money; the catalog does.
//
// Money: the price here is a DISPLAY preview only. Razorpay computes the
// authoritative charge/credit (proration) server-side on confirm.
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useQuery } from '@tanstack/react-query';
import { Minus, Plus, Users } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useCurrency } from '@/hooks/useCurrency';
import { useCurrentSubscription } from '@/hooks/useCurrentSubscription';
import {
  getPlans,
  type CatalogPlan,
  type Currency,
  type Entitlements,
} from '@/lib/billingApi';
import { UpdateSeatsModal } from './UpdateSeatsModal';

/** Hard cap on the stepper so a fat-finger can't request 10,000 seats. */
const MAX_SEATS = 999;

function money(minor: number, currency: Currency): string {
  const sym = currency === 'INR' ? '₹' : '$';
  return `${sym}${(minor / 100).toFixed(currency === 'INR' ? 0 : 2)}`;
}

/** Per-seat price for a plan + currency + cycle, in the currency's MINOR unit. */
function perSeatMinor(plan: CatalogPlan, currency: Currency, cycle: 'monthly' | 'annual'): number {
  const set = currency === 'INR' ? plan.price.inr : plan.price.usd;
  const str = cycle === 'monthly' ? set.monthly : set.annual;
  return Math.round(parseFloat(str) * 100);
}

export function SeatManager({ entitlements }: { entitlements: Entitlements }) {
  const { t } = useTranslation('billing');
  const { currency } = useCurrency();
  const sub = useCurrentSubscription();

  // Per-seat price + minSeats come from the catalog. Cached under the same key
  // the pricing page uses, so this is usually a cache hit (no extra request).
  const { data: plansData } = useQuery({
    queryKey: ['billing', 'plans'],
    queryFn: getPlans,
    staleTime: 10 * 60 * 1000,
  });

  const plan = useMemo(
    () => plansData?.plans.find((p) => p.slug === entitlements.planSlug) ?? null,
    [plansData, entitlements.planSlug],
  );

  // Resolve the active subscription id: prefer the entitlements field (billing
  // agent), fall back to the /api/me cache.
  const subscriptionId = entitlements.activeSubscriptionId ?? sub.id ?? null;

  const minSeats = Math.max(1, plan?.minSeats ?? 1);
  // Current seat count: entitlements field first, else floor at minSeats.
  const currentSeats = Math.max(minSeats, entitlements.seats ?? minSeats);

  // The active subscription's billing cycle isn't on entitlements; default to
  // the per-seat catalog price for annual when USD disables monthly, else
  // monthly. We pick the cycle the plan is actually billable on for the price
  // preview so the number matches what the gateway charges.
  const cycle: 'monthly' | 'annual' =
    currency === 'USD' && plan?.price.usd.monthlyEnabled === false ? 'annual' : 'monthly';

  // Gate: only Team / per-seat plans with an owned active subscription.
  const isActive = entitlements.status === 'active' || entitlements.status === 'trialing';
  const eligible = entitlements.isPerSeat && !!subscriptionId && !!plan && isActive;

  if (!eligible) return null;
  // Keyed inner component: remounting on `currentSeats` resets the draft to the
  // new authoritative count after an update invalidates entitlements — the
  // React-idiomatic "reset state when a prop changes" pattern (no effect needed).
  return (
    <SeatManagerCard
      key={currentSeats}
      t={t}
      currency={currency}
      // Non-null asserted: `eligible` already proved subscriptionId + plan.
      subscriptionId={subscriptionId as string}
      plan={plan as CatalogPlan}
      minSeats={minSeats}
      currentSeats={currentSeats}
      cycle={cycle}
    />
  );
}

function SeatManagerCard({
  t,
  currency,
  subscriptionId,
  plan,
  minSeats,
  currentSeats,
  cycle,
}: {
  t: ReturnType<typeof useTranslation>['0'];
  currency: Currency;
  subscriptionId: string;
  plan: CatalogPlan;
  minSeats: number;
  currentSeats: number;
  cycle: 'monthly' | 'annual';
}) {
  const [draft, setDraft] = useState(currentSeats);
  const [confirming, setConfirming] = useState(false);

  const unitMinor = perSeatMinor(plan, currency, cycle);
  const previewMinor = unitMinor * draft;
  const dirty = draft !== currentSeats;
  const atMin = draft <= minSeats;
  const atMax = draft >= MAX_SEATS;
  const perPeriod =
    cycle === 'monthly'
      ? t('seats.per_month', { defaultValue: '/mo' })
      : t('seats.per_year', { defaultValue: '/yr' });

  function clamp(n: number): number {
    return Math.min(MAX_SEATS, Math.max(minSeats, Math.round(n)));
  }

  return (
    <Card data-testid="seat-manager">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Users className="text-primary h-5 w-5" aria-hidden="true" />
          <CardTitle className="text-lg">{t('seats.title', { defaultValue: 'Team seats' })}</CardTitle>
        </div>
        <CardDescription>
          {t('seats.subtitle', {
            defaultValue:
              'Add or remove seats on your team. Changes are prorated and take effect right away.',
          })}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Current count */}
        <div className="flex items-baseline gap-2">
          <span className="text-4xl font-semibold tabular-nums tracking-tight" data-testid="seat-count">
            {currentSeats}
          </span>
          <span className="text-muted-foreground text-sm">
            {t('seats.current_unit', { defaultValue: 'seats on your plan' })}
          </span>
        </div>

        {/* Stepper + price preview */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5">
            <span id="seat-stepper-label" className="text-muted-foreground text-xs">
              {t('seats.stepper_label', { defaultValue: 'New seat count' })}
            </span>
            <div
              className="flex items-center gap-2"
              role="group"
              aria-labelledby="seat-stepper-label"
            >
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setDraft((s) => clamp(s - 1))}
                disabled={atMin}
                aria-label={t('seats.decrement', { defaultValue: 'Remove a seat' })}
                data-testid="seat-decrement"
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </Button>
              <span
                className="w-12 text-center text-lg font-semibold tabular-nums"
                aria-live="polite"
                data-testid="seat-draft"
              >
                {draft}
              </span>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setDraft((s) => clamp(s + 1))}
                disabled={atMax}
                aria-label={t('seats.increment', { defaultValue: 'Add a seat' })}
                data-testid="seat-increment"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
            {atMin ? (
              <p className="text-muted-foreground text-xs">
                {t('seats.min_note', { defaultValue: 'Minimum {{count}} seats on this plan.', count: minSeats })}
              </p>
            ) : null}
          </div>

          {/* Live recurring price preview */}
          <div className="space-y-0.5 text-right">
            <p className="text-muted-foreground text-xs">
              {t('seats.price_preview_label', {
                defaultValue: '{{seats}} × {{unit}}',
                seats: draft,
                unit: money(unitMinor, currency),
              })}
            </p>
            <p className="text-xl font-semibold tabular-nums" data-testid="seat-price-preview">
              {money(previewMinor, currency)}
              <span className="text-muted-foreground ml-1 text-xs font-normal">{perPeriod}</span>
            </p>
          </div>
        </div>

        {/* Update action */}
        <div className="flex justify-end">
          <Button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={!dirty}
            data-testid="seat-update"
          >
            {t('seats.update_cta', { defaultValue: 'Update seats' })}
          </Button>
        </div>
      </CardContent>

      {confirming ? (
        <UpdateSeatsModal
          subscriptionId={subscriptionId}
          currentSeats={currentSeats}
          nextSeats={draft}
          perSeatMinor={unitMinor}
          currency={currency}
          cycle={cycle}
          onClose={() => setConfirming(false)}
          onUpdated={(seats) => setDraft(seats)}
        />
      ) : null}
    </Card>
  );
}

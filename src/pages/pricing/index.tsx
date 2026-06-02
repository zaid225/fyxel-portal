// Pricing page (PRD-07 billing — phase 2a).
//
// Public page rendering the live plan catalog from GET /api/billing/plans in
// INR or USD (geo-suggested via Cloudflare cf-ipcountry, user-toggleable) with a
// monthly/annual switch. Feature bullets are computed from the real plan limits
// so the page never drifts from the seed. All copy flows through the `pricing`
// i18n namespace (PRD-19); only format identifiers + numbers are inline.
//
// CTAs link into the existing flows; the Razorpay checkout itself lands in the
// next phase.
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { createSubscription, getPlans, type CatalogPlan, type Currency } from '@/lib/billingApi';
import { ApiError } from '@/lib/api';
import { useCurrency } from '@/hooks/useCurrency';
import { useAuth } from '@/hooks/useAuth';

type Cycle = 'monthly' | 'annual';

export default function PricingPage() {
  const { t } = useTranslation('pricing');
  const { data, isLoading, isError } = useQuery({
    queryKey: ['billing', 'plans'],
    queryFn: getPlans,
    staleTime: 10 * 60 * 1000,
  });
  const { currency, setCurrency } = useCurrency(data?.geo.suggestedCurrency);
  const [cycle, setCycle] = useState<Cycle>('annual');

  const plans = useMemo(
    () => (data?.plans ?? []).slice().sort((a, b) => a.orderIndex - b.orderIndex),
    [data],
  );

  const { getAuthToken, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const [pendingSlug, setPendingSlug] = useState<string | null>(null);

  async function handleUpgrade(plan: CatalogPlan) {
    if (!isAuthenticated) {
      navigate('/login?from=/pricing');
      return;
    }
    setPendingSlug(plan.slug);
    try {
      const token = await getAuthToken();
      if (!token) {
        navigate('/login?from=/pricing');
        return;
      }
      const { checkout } = await createSubscription(token, {
        planSlug: plan.slug as 'starter' | 'pro' | 'team',
        cycle,
        currency,
        seats: plan.isPerSeat ? plan.minSeats : undefined,
      });
      if (checkout.shortUrl) {
        window.location.href = checkout.shortUrl; // Razorpay hosted checkout
      } else {
        toast.error(t('cta.error'));
      }
    } catch (err) {
      // Surface the backend reason when present (e.g. "currency not supported")
      // so the issue is actionable instead of a generic failure. For the common
      // "USD not supported on this Razorpay account" case, nudge toward INR.
      const reason =
        err instanceof ApiError && err.message ? err.message : t('cta.error');
      const usdUnsupported =
        currency === 'USD' && /not supported|currency/i.test(reason);
      toast.error(usdUnsupported ? t('cta.usd_unsupported') : reason);
    } finally {
      setPendingSlug(null);
    }
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-12">
      <header className="mx-auto max-w-2xl text-center space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-muted-foreground">{t('subtitle')}</p>
      </header>

      {/* Currency + cycle toggles */}
      <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
        <Segmented
          value={currency}
          onChange={(v) => setCurrency(v as Currency)}
          options={[
            { value: 'INR', label: t('currency.inr') },
            { value: 'USD', label: t('currency.usd') },
          ]}
        />
        <Segmented
          value={cycle}
          onChange={(v) => setCycle(v as Cycle)}
          options={[
            { value: 'monthly', label: t('cycle.monthly') },
            { value: 'annual', label: `${t('cycle.annual')} · ${t('cycle.save')}` },
          ]}
        />
      </div>

      {isLoading ? (
        <p className="mt-12 text-center text-muted-foreground">{t('loading')}</p>
      ) : isError ? (
        <p className="mt-12 text-center text-destructive">{t('error')}</p>
      ) : (
        <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          {plans.map((plan) => (
            <PlanCard
              key={plan.slug}
              plan={plan}
              currency={currency}
              cycle={cycle}
              t={t}
              onUpgrade={handleUpgrade}
              pending={pendingSlug === plan.slug}
            />
          ))}
        </div>
      )}

      <p className="mt-8 text-center text-xs text-muted-foreground">{t('footnote')}</p>
    </div>
  );
}

function PlanCard({
  plan,
  currency,
  cycle,
  t,
  onUpgrade,
  pending,
}: {
  plan: CatalogPlan;
  currency: Currency;
  cycle: Cycle;
  t: ReturnType<typeof useTranslation>['0'];
  onUpgrade: (plan: CatalogPlan) => void;
  pending: boolean;
}) {
  const price = formatPrice(plan, currency, cycle, t);
  const features = buildFeatures(plan, t);
  const isFree = plan.slug === 'free';

  return (
    <Card className={plan.highlight ? 'border-primary ring-1 ring-primary relative' : 'relative'}>
      {plan.highlight ? (
        <Badge className="absolute -top-3 left-1/2 -translate-x-1/2">{t('popular')}</Badge>
      ) : null}
      <CardContent className="space-y-5 p-6">
        <div className="space-y-1">
          <h3 className="text-lg font-semibold">{t(`plans.${plan.slug}.name`)}</h3>
          <p className="text-muted-foreground text-sm">{t(`plans.${plan.slug}.tagline`)}</p>
        </div>

        <div>
          <div className="flex items-baseline gap-1">
            <span className="text-3xl font-bold">{price.big}</span>
            {price.suffix ? (
              <span className="text-muted-foreground text-sm">{price.suffix}</span>
            ) : null}
          </div>
          {price.note ? (
            <p className="text-muted-foreground mt-1 text-xs">{price.note}</p>
          ) : null}
        </div>

        {isFree ? (
          <Button asChild variant="outline" className="w-full">
            <Link to="/signup">{t('cta.start_free')}</Link>
          </Button>
        ) : (
          <Button
            variant={plan.highlight ? 'default' : 'outline'}
            className="w-full"
            disabled={pending}
            onClick={() => onUpgrade(plan)}
          >
            {pending ? t('cta.processing') : t('cta.upgrade')}
          </Button>
        )}

        <ul className="space-y-2">
          {features.map((f, i) => (
            <li key={i} className="flex items-start gap-2 text-sm">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              <span>{f}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

// ── helpers ───────────────────────────────────────────────────────────────────

function Segmented({
  value,
  onChange,
  options,
}: {
  value: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <div className="bg-muted inline-flex rounded-lg p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
            value === o.value ? 'bg-background shadow-sm' : 'text-muted-foreground'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

type TFn = ReturnType<typeof useTranslation>['0'];

function n(numericStr: string): number {
  return Number(numericStr);
}

function formatPrice(
  plan: CatalogPlan,
  currency: Currency,
  cycle: Cycle,
  t: TFn,
): { big: string; suffix: string; note: string } {
  if (plan.slug === 'free') return { big: t('free_label'), suffix: '', note: '' };

  const sym = currency === 'INR' ? '₹' : '$';
  const set = currency === 'INR' ? plan.price.inr : plan.price.usd;
  const usdMonthlyDisabled =
    currency === 'USD' && !plan.price.usd.monthlyEnabled;

  // Starter on USD: only the annual card option exists.
  const effCycle: Cycle = usdMonthlyDisabled ? 'annual' : cycle;

  const seatM = plan.isPerSeat ? t('per_seat_month') : t('per_month');
  const seatY = plan.isPerSeat ? t('per_seat_year') : t('per_year');

  if (effCycle === 'monthly') {
    return {
      big: `${sym}${n(set.monthly)}`,
      suffix: seatM,
      note: '',
    };
  }
  // annual
  const annual = n(set.annual);
  const effPerMonth = Math.round(annual / 12);
  return {
    big: `${sym}${annual}`,
    suffix: seatY,
    note: usdMonthlyDisabled
      ? t('annual_only')
      : t('mo_eff', { sym, price: effPerMonth }),
  };
}

function buildFeatures(plan: CatalogPlan, t: TFn): string[] {
  const L = plan.limits;
  const out: string[] = [];

  out.push(t('feat.ad_free'));
  out.push(plan.slug === 'free' ? t('feat.tools_standard') : t('feat.tools_all'));

  if (L.aiRunsPerDay < 0) out.push(t('feat.ai_unlimited'));
  else out.push(t('feat.ai', { day: L.aiRunsPerDay, mo: L.aiRunsPerMonth }));

  if (L.premiumAiRunsPerMonth < 0) out.push(t('feat.premium_unlimited'));
  else if (L.premiumAiRunsPerMonth > 0)
    out.push(t('feat.premium', { n: L.premiumAiRunsPerMonth }));

  if (L.videoMinutesPerMonth < 0) out.push(t('feat.video_unlimited'));
  else if (L.videoMinutesPerMonth > 0)
    out.push(t('feat.video', { n: L.videoMinutesPerMonth }));

  out.push(
    L.maxFileSizeBytes == null
      ? t('feat.file_unlimited')
      : t('feat.file', { size: formatBytes(L.maxFileSizeBytes) }),
  );

  if (L.maxBatch > 1) out.push(t('feat.batch', { n: L.maxBatch }));

  if (L.draftsMax < 0) out.push(t('feat.drafts_unlimited'));
  else if (L.draftsMax > 0) out.push(t('feat.drafts', { n: L.draftsMax }));

  if (!L.watermarkExports && plan.slug !== 'free') out.push(t('feat.no_watermark'));
  if (L.sharingEnabled) out.push(t('feat.sharing'));
  if (L.priorityQueue) out.push(t('feat.priority'));

  return out;
}

function formatBytes(bytes: number): string {
  const gb = bytes / (1024 * 1024 * 1024);
  if (gb >= 1) return `${Math.round(gb)} GB`;
  const mb = bytes / (1024 * 1024);
  return `${Math.round(mb)} MB`;
}

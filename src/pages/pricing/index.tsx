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
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Check } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  getPlans,
  getEntitlements,
  effectiveCycle,
  type CatalogPlan,
  type Currency,
} from '@/lib/billingApi';
import { useCurrency } from '@/hooks/useCurrency';
import { useAuth } from '@/hooks/useAuth';
import { CheckoutModal } from './CheckoutModal';
import { DowngradeModal } from './DowngradeModal';

type Cycle = 'monthly' | 'annual';
type PlanAction = 'current' | 'upgrade' | 'downgrade' | 'start_free';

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

  const { getAuthToken, isAuthenticated, clerkLoaded } = useAuth();
  const navigate = useNavigate();

  // The signed-in user's current plan drives upgrade vs downgrade vs current.
  const { data: entData } = useQuery({
    queryKey: ['me', 'entitlements'],
    queryFn: async () => {
      const token = await getAuthToken();
      if (!token) throw new Error('no token');
      return getEntitlements(token);
    },
    enabled: clerkLoaded && isAuthenticated,
    staleTime: 60 * 1000,
  });

  const orderBySlug = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of data?.plans ?? []) m[p.slug] = p.orderIndex;
    return m;
  }, [data]);

  const currentSlug = entData?.entitlements.planSlug ?? null;
  const currentOrder = currentSlug != null ? (orderBySlug[currentSlug] ?? 0) : null;
  const periodEnd = entData?.entitlements.currentPeriodEnd ?? null;

  const [checkoutPlan, setCheckoutPlan] = useState<CatalogPlan | null>(null);
  const [downgradePlan, setDowngradePlan] = useState<CatalogPlan | null>(null);

  function actionFor(plan: CatalogPlan): PlanAction {
    if (!isAuthenticated || currentOrder == null) {
      return plan.slug === 'free' ? 'start_free' : 'upgrade';
    }
    if (plan.orderIndex === currentOrder) return 'current';
    return plan.orderIndex > currentOrder ? 'upgrade' : 'downgrade';
  }

  function handleAction(plan: CatalogPlan, action: PlanAction) {
    if (action === 'current') return;
    if (action === 'start_free') {
      navigate('/signup');
      return;
    }
    if (!isAuthenticated) {
      navigate('/login?from=/pricing');
      return;
    }
    if (action === 'upgrade') setCheckoutPlan(plan);
    else if (action === 'downgrade') setDowngradePlan(plan);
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
          ariaLabel={t('currency.group_aria', { defaultValue: 'Currency' })}
          options={[
            { value: 'INR', label: t('currency.inr') },
            { value: 'USD', label: t('currency.usd') },
          ]}
        />
        <Segmented
          value={cycle}
          onChange={(v) => setCycle(v as Cycle)}
          ariaLabel={t('cycle.group_aria', { defaultValue: 'Billing cycle' })}
          options={[
            { value: 'monthly', label: t('cycle.monthly') },
            { value: 'annual', label: `${t('cycle.annual')} · ${t('cycle.save')}` },
          ]}
        />
      </div>

      {isLoading ? (
        <div className="mt-10" role="status" aria-live="polite">
          <span className="sr-only">{t('loading')}</span>
          <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-96 rounded-xl" aria-hidden="true" />
            ))}
          </div>
        </div>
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
              action={actionFor(plan)}
              onAction={handleAction}
            />
          ))}
        </div>
      )}

      <p className="mt-8 text-center text-xs text-muted-foreground">{t('footnote')}</p>

      {checkoutPlan ? (
        <CheckoutModal
          plan={checkoutPlan}
          // Honor the per-plan monthly-disabled rule so USD+monthly Starter
          // opens at the advertised annual price instead of mischarging $1/mo.
          cycle={effectiveCycle(checkoutPlan, cycle, currency)}
          currency={currency}
          onClose={() => setCheckoutPlan(null)}
        />
      ) : null}
      {downgradePlan ? (
        <DowngradeModal
          plan={downgradePlan}
          currentPeriodEnd={periodEnd}
          onClose={() => setDowngradePlan(null)}
        />
      ) : null}
    </div>
  );
}

function PlanCard({
  plan,
  currency,
  cycle,
  t,
  action,
  onAction,
}: {
  plan: CatalogPlan;
  currency: Currency;
  cycle: Cycle;
  t: ReturnType<typeof useTranslation>['0'];
  action: PlanAction;
  onAction: (plan: CatalogPlan, action: PlanAction) => void;
}) {
  const price = formatPrice(plan, currency, cycle, t);
  const features = buildFeatures(plan, t);
  const ctaLabel =
    action === 'current'
      ? t('cta.current', { defaultValue: 'Current plan' })
      : action === 'downgrade'
        ? t('cta.downgrade', { defaultValue: 'Downgrade' })
        : action === 'start_free'
          ? t('cta.start_free')
          : t('cta.upgrade');

  return (
    <Card className={plan.highlight ? 'border-primary ring-1 ring-primary relative' : 'relative'}>
      {plan.highlight ? (
        <Badge className="absolute -top-3 left-1/2 -translate-x-1/2">{t('popular')}</Badge>
      ) : null}
      <CardContent className="space-y-5 p-6">
        <div className="space-y-1">
          <h3 className="text-lg font-semibold">{t(`plans.${plan.slug}.name`, { defaultValue: plan.name })}</h3>
          <p className="text-muted-foreground text-sm">{t(`plans.${plan.slug}.tagline`, { defaultValue: plan.description ?? plan.name })}</p>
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

        <Button
          variant={action === 'upgrade' && plan.highlight ? 'default' : 'outline'}
          className="w-full"
          disabled={action === 'current'}
          onClick={() => onAction(plan, action)}
        >
          {ctaLabel}
        </Button>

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
  ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  options: Array<{ value: string; label: string }>;
  ariaLabel: string;
}) {
  return (
    <div className="bg-muted inline-flex rounded-lg p-1" role="radiogroup" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-md px-3 py-1.5 text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ${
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
    currency === 'USD' && plan.price.usd.monthlyEnabled === false;

  // Starter on USD: only the annual card option exists. Shared rule so the
  // card and the CheckoutModal can never disagree (a mismatch mischarges).
  const effCycle: Cycle = effectiveCycle(plan, cycle, currency);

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

  // Blog entitlements — feature-detected: the backend adds these to the plan
  // projection in a parallel deploy, so an absent field simply omits its bullet
  // (never renders "undefined") until the Worker ships.
  if (L.blogPostsPerMonth != null) {
    if (L.blogPostsPerMonth < 0) out.push(t('feat.blog_unlimited'));
    else if (L.blogPostsPerMonth > 0) out.push(t('feat.blog_posts', { n: L.blogPostsPerMonth }));
  }
  if (L.blogProPresentation) out.push(t('feat.blog_pro_themes'));
  if ((L.blogAiImagesPerDay ?? 0) > 0)
    out.push(t('feat.blog_ai_images', { n: L.blogAiImagesPerDay }));
  if (L.blogScheduling) out.push(t('feat.blog_scheduling'));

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

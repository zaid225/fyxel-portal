// Checkout confirmation modal (PRD-07). Opened from an "Upgrade" CTA. Shows the
// plan + price, lets the user apply a coupon (live discount preview via
// /coupons/validate), and on Confirm creates the Razorpay subscription with the
// coupon applied and redirects to the hosted checkout at the discounted amount.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Tag, Loader2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/format-money';
import { useAuth } from '@/hooks/useAuth';
import { useCreateSubscription } from '@/features/billing/useCheckout';
import {
  validateCoupon,
  effectiveCycle,
  type CatalogPlan,
  type Currency,
  type CouponPreview,
} from '@/lib/billingApi';

type Cycle = 'monthly' | 'annual';
type CheckoutSlug = 'starter' | 'pro' | 'team';

export function CheckoutModal({
  plan,
  cycle,
  currency,
  onClose,
}: {
  plan: CatalogPlan;
  cycle: Cycle;
  currency: Currency;
  onClose: () => void;
}) {
  const { t } = useTranslation('pricing');
  const navigate = useNavigate();
  const { getAuthToken } = useAuth();
  const createSub = useCreateSubscription({ navigate });

  // Money-critical: a plan may disable monthly billing on a currency (USD
  // Starter is annual-only). Resolve the cycle this plan can ACTUALLY be billed
  // on and use it EVERYWHERE — the displayed price/label, the coupon preview,
  // and the createSubscription body — so the user is never charged on a cycle
  // we don't advertise. Same shared rule the pricing card uses, so they can't
  // diverge (the caller already passes an effective cycle; this re-derives it
  // defensively in case the modal is opened from elsewhere).
  const effCycle: Cycle = effectiveCycle(plan, cycle, currency);

  const seats = plan.isPerSeat ? plan.minSeats : undefined;
  const baseStr = currency === 'INR' ? plan.price.inr[effCycle] : plan.price.usd[effCycle];
  const baseMinor = Math.round(parseFloat(baseStr) * 100) * (seats ?? 1);

  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<CouponPreview | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);

  const confirming = createSub.isPending;

  // The preview's amounts are per-unit; multiply by seats for the displayed
  // totals. When a coupon is applied, derive subtotal/discount/total from the
  // backend's authoritative minor-unit fields so they all share one source and
  // can't drift from a client-recomputed base.
  const unit = seats ?? 1;
  const subtotalMinor = preview ? preview.baseAmountMinor * unit : baseMinor;
  const totalMinor = preview ? preview.finalAmountMinor * unit : baseMinor;
  const discountMinor = preview ? preview.discountMinor * unit : 0;

  async function applyCoupon() {
    if (!code.trim()) return;
    setCouponError(null);
    setValidating(true);
    try {
      const token = await getAuthToken();
      if (!token) return;
      const { coupon } = await validateCoupon(token, {
        code: code.trim(),
        planSlug: plan.slug as CheckoutSlug,
        cycle: effCycle,
        currency,
      });
      setPreview(coupon);
    } catch (e) {
      setPreview(null);
      setCouponError(e instanceof ApiError && e.message ? e.message : t('checkout.coupon_invalid', { defaultValue: 'Invalid coupon' }));
    } finally {
      setValidating(false);
    }
  }

  async function confirm() {
    // Belt-and-suspenders re-entrancy guard on a money action: never fire a
    // second create while one is already in flight (the hook also guards, but
    // this keeps the modal from ever double-dispatching).
    if (confirming) return;
    const token = await getAuthToken();
    if (!token) {
      navigate('/login?from=/pricing');
      return;
    }
    try {
      // Delegate "create subscription + open checkout" to the shared hook so the
      // hosted-redirect → Checkout.js fallback (shortUrl:null) and re-entrancy
      // are actually exercised. The modal keeps owning the coupon + plan/cycle UI.
      await createSub.mutateAsync({
        planSlug: plan.slug as CheckoutSlug,
        cycle: effCycle,
        currency,
        seats,
        couponCode: preview ? code.trim() : undefined,
      });
    } catch (e) {
      const reason = e instanceof ApiError && e.message ? e.message : t('cta.error');
      const usdUnsupported = currency === 'USD' && /not supported|currency/i.test(reason);
      toast.error(usdUnsupported ? t('cta.usd_unsupported') : reason);
    }
  }

  const cycleLabel = effCycle === 'monthly' ? t('cycle.monthly') : t('cycle.annual');

  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t('checkout.title', { defaultValue: 'Confirm your plan' })}</DialogTitle>
          <DialogDescription>
            {t('checkout.subtitle', { defaultValue: 'Review your plan and total before you pay.' })}
          </DialogDescription>
        </DialogHeader>

        {/* Plan summary */}
        <div className="bg-muted/40 space-y-1 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <span className="font-medium">{t(`plans.${plan.slug}.name`, { defaultValue: plan.name })}</span>
            <span className="text-muted-foreground text-sm">{cycleLabel}</span>
          </div>
          {seats ? (
            <p className="text-muted-foreground text-xs">{t('checkout.seats', { defaultValue: '{n} seats', n: seats })}</p>
          ) : null}
        </div>

        {/* Coupon */}
        <div className="space-y-1.5">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Tag className="text-muted-foreground absolute left-2.5 top-2.5 h-4 w-4" aria-hidden="true" />
              <Input
                className="pl-8"
                placeholder={t('checkout.coupon_placeholder', { defaultValue: 'Coupon code' })}
                value={code}
                onChange={(e) => {
                  setCode(e.target.value);
                  setPreview(null);
                  setCouponError(null);
                }}
                disabled={confirming}
              />
            </div>
            <Button variant="outline" onClick={applyCoupon} disabled={validating || !code.trim() || confirming}>
              {validating ? <Loader2 className="h-4 w-4 animate-spin" /> : t('checkout.apply', { defaultValue: 'Apply' })}
            </Button>
          </div>
          {couponError ? <p className="text-destructive text-xs">{couponError}</p> : null}
          {preview ? (
            <p className="text-xs text-green-600 dark:text-green-500">
              {t('checkout.coupon_applied', { defaultValue: 'Coupon {code} applied', code: preview.code })}
            </p>
          ) : null}
        </div>

        <Separator />

        {/* Price breakdown */}
        <div className="space-y-1.5 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">{t('checkout.subtotal', { defaultValue: 'Subtotal' })}</span>
            <span>{formatMoney(subtotalMinor, currency)}</span>
          </div>
          {discountMinor > 0 ? (
            <div className="flex justify-between text-green-600 dark:text-green-500">
              <span>{t('checkout.discount', { defaultValue: 'Discount' })}</span>
              <span>−{formatMoney(discountMinor, currency)}</span>
            </div>
          ) : null}
          <div className="flex justify-between text-base font-semibold">
            <span>{t('checkout.total', { defaultValue: 'Total' })}</span>
            <span>
              {formatMoney(totalMinor, currency)}
              <span className="text-muted-foreground ml-1 text-xs font-normal">
                {effCycle === 'monthly' ? t('per_month') : t('per_year')}
              </span>
            </span>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onClose} disabled={confirming}>
            {t('checkout.cancel', { defaultValue: 'Cancel' })}
          </Button>
          <Button onClick={confirm} disabled={confirming}>
            {confirming ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
            {t('checkout.confirm', { defaultValue: 'Confirm & pay' })}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

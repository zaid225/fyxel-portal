// Checkout confirmation modal (PRD-07). Opened from an "Upgrade" CTA. Shows the
// plan + price, lets the user apply a coupon (live discount preview via
// /coupons/validate), and on Confirm creates the Razorpay subscription with the
// coupon applied and redirects to the hosted checkout at the discounted amount.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Tag, Loader2 } from 'lucide-react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import {
  createSubscription,
  validateCoupon,
  type CatalogPlan,
  type Currency,
  type CouponPreview,
} from '@/lib/billingApi';

type Cycle = 'monthly' | 'annual';
type CheckoutSlug = 'starter' | 'pro' | 'team';

function money(minor: number, currency: string): string {
  const sym = currency === 'INR' ? '₹' : '$';
  return `${sym}${(minor / 100).toFixed(2)}`;
}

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

  const seats = plan.isPerSeat ? plan.minSeats : undefined;
  const baseStr = currency === 'INR' ? plan.price.inr[cycle] : plan.price.usd[cycle];
  const baseMinor = Math.round(parseFloat(baseStr) * 100) * (seats ?? 1);

  const [code, setCode] = useState('');
  const [preview, setPreview] = useState<CouponPreview | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const [validating, setValidating] = useState(false);
  const [confirming, setConfirming] = useState(false);

  // The preview's amounts are per-unit; multiply by seats for the displayed total.
  const unit = seats ?? 1;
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
        cycle,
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
    setConfirming(true);
    try {
      const token = await getAuthToken();
      if (!token) {
        navigate('/login?from=/pricing');
        return;
      }
      const { checkout } = await createSubscription(token, {
        planSlug: plan.slug as CheckoutSlug,
        cycle,
        currency,
        seats,
        couponCode: preview ? code.trim() : undefined,
      });
      if (checkout.shortUrl) {
        window.location.href = checkout.shortUrl;
      } else {
        toast.error(t('cta.error'));
      }
    } catch (e) {
      const reason = e instanceof ApiError && e.message ? e.message : t('cta.error');
      const usdUnsupported = currency === 'USD' && /not supported|currency/i.test(reason);
      toast.error(usdUnsupported ? t('cta.usd_unsupported') : reason);
    } finally {
      setConfirming(false);
    }
  }

  const cycleLabel = cycle === 'monthly' ? t('cycle.monthly') : t('cycle.annual');

  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="max-w-md">
        <h2 className="text-lg font-semibold">{t('checkout.title', { defaultValue: 'Confirm your plan' })}</h2>

        {/* Plan summary */}
        <div className="bg-muted/40 space-y-1 rounded-lg p-4">
          <div className="flex items-center justify-between">
            <span className="font-medium">{t(`plans.${plan.slug}.name`, { defaultValue: plan.name })}</span>
            <span className="text-muted-foreground text-sm">{cycleLabel}</span>
          </div>
          {seats ? (
            <p className="text-muted-foreground text-xs">{t('checkout.seats', { defaultValue: '{{n}} seats', n: seats })}</p>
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
              {t('checkout.coupon_applied', { defaultValue: 'Coupon {{code}} applied', code: preview.code })}
            </p>
          ) : null}
        </div>

        <Separator />

        {/* Price breakdown */}
        <div className="space-y-1.5 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">{t('checkout.subtotal', { defaultValue: 'Subtotal' })}</span>
            <span>{money(baseMinor, currency)}</span>
          </div>
          {discountMinor > 0 ? (
            <div className="flex justify-between text-green-600 dark:text-green-500">
              <span>{t('checkout.discount', { defaultValue: 'Discount' })}</span>
              <span>−{money(discountMinor, currency)}</span>
            </div>
          ) : null}
          <div className="flex justify-between text-base font-semibold">
            <span>{t('checkout.total', { defaultValue: 'Total' })}</span>
            <span>
              {money(totalMinor, currency)}
              <span className="text-muted-foreground ml-1 text-xs font-normal">
                {cycle === 'monthly' ? t('per_month') : t('per_year')}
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

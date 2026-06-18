// Credits card for the /billing page (credits overflow add-on).
//
// Renders even when the balance is 0 — credits are a discoverable upsell, so a
// fresh user should still see "what credits are" and a Buy button. Three parts:
//
//   1. Balance — the big number (the thing the user came to check).
//   2. Explainer — what a credit buys (1 = a standard AI run; image/audio = 15)
//      so the count is legible, plus a pack qty selector → price preview → Buy.
//   3. Ledger — a short recent-transactions list (delta + reason + date).
//
// Money: the authoritative charge is computed by the backend at checkout
// (createCreditCheckout). The price PREVIEW here is a display-only fallback
// derived from the locked pack price (₹149 / $2 per 1,000 credits) so the user
// sees an approximate total before opening Razorpay — the real amount in the
// modal always comes from the order.
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Coins, Sparkles, Tag, X, Loader2 } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useCurrency } from '@/hooks/useCurrency';
import { ApiError } from '@/lib/api';
import { toast } from 'sonner';
import {
  CREDITS_PER_PACK,
  CREDIT_SPEND_WEIGHTS,
  type CreditTransaction,
  type Currency,
} from '@/lib/billingApi';
import { useCredits, useBuyCredits } from '@/features/billing/useCredits';

/**
 * Display-only fallback price per pack, in the currency's MINOR unit. The locked
 * pack is 1,000 credits = ₹149 / $2. The REAL charge is whatever the backend
 * returns from createCreditCheckout — this only powers the pre-checkout preview.
 */
const PACK_PRICE_MINOR: Record<Currency, number> = { INR: 14_900, USD: 200 };

const PACK_OPTIONS = [1, 5, 10] as const;

function money(minor: number, currency: Currency): string {
  const sym = currency === 'INR' ? '₹' : '$';
  return `${sym}${(minor / 100).toFixed(currency === 'INR' ? 0 : 2)}`;
}

export function CreditsCard() {
  const { t } = useTranslation('billing');
  const { t: tErrors } = useTranslation('errors');
  const { currency, setCurrency } = useCurrency();
  const { data, isLoading, isError } = useCredits();
  const buy = useBuyCredits();

  const [packs, setPacks] = useState(1);

  // ── Coupon state ───────────────────────────────────────────────────────────
  const [couponInput, setCouponInput] = useState('');
  // appliedCode is the code that will actually be sent to checkout.
  // It is set when the user clicks "Apply"; cleared when they click X.
  const [appliedCode, setAppliedCode] = useState('');
  const [couponError, setCouponError] = useState('');
  // Coupon preview echoed back from the last successful purchase (for display).
  const [couponDiscount, setCouponDiscount] = useState<{
    code: string;
    discountMinor: number;
    originalAmountMinor: number;
  } | null>(null);
  const couponInputRef = useRef<HTMLInputElement>(null);

  const balance = data?.balance ?? 0;
  const transactions = data?.transactions ?? [];

  const previewMinor = PACK_PRICE_MINOR[currency] * packs;
  const creditsForPacks = CREDITS_PER_PACK * packs;

  // ── Coupon handlers ────────────────────────────────────────────────────────
  function handleApplyCoupon() {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    setCouponError('');
    setAppliedCode(code);
    // Clear any prior discount display — the real discount only comes from checkout.
    setCouponDiscount(null);
  }

  function handleClearCoupon() {
    setCouponInput('');
    setAppliedCode('');
    setCouponError('');
    setCouponDiscount(null);
    couponInputRef.current?.focus();
  }

  // ── Buy handler (inline, so we can pass couponCode) ────────────────────────
  async function handleBuy() {
    if (buy.isPending) return;
    setCouponError('');
    try {
      const { outcome, coupon } = await buy.mutateAsync({
        currency,
        packs,
        ...(appliedCode ? { couponCode: appliedCode } : {}),
      });
      if (outcome === 'purchased') {
        toast.success(t('credits.buy.success', { defaultValue: 'Credits added to your balance' }));
        if (coupon) {
          setCouponDiscount(coupon);
        }
      }
      // dismissed: no toast — the user chose to close, not an error.
    } catch (err) {
      if (err instanceof ApiError) {
        const code = err.code ?? 'UNKNOWN';
        // Coupon-specific codes surface inline under the coupon field.
        if (
          code === 'COUPON_SCOPE_MISMATCH' ||
          code === 'COUPON_PACK_MISMATCH' ||
          code === 'NOT_FOUND' ||
          (code === 'VALIDATION_ERROR' && appliedCode)
        ) {
          const msg = tErrors(code, { defaultValue: err.message ?? 'Invalid coupon code' });
          setCouponError(msg);
          return;
        }
        // NOT_IMPLEMENTED + USD = Razorpay international payments not enabled.
        if (code === 'NOT_IMPLEMENTED' && currency === 'USD') {
          toast.error(
            t('credits.buy.error_usd', {
              defaultValue:
                'USD payments are not yet enabled. Please switch to INR and try again.',
            }),
          );
          return;
        }
      }
      toast.error(t('credits.buy.error', { defaultValue: "Couldn't start checkout. Please try again." }));
    }
  }

  return (
    <Card data-testid="credits-card">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Coins className="h-5 w-5 text-primary" aria-hidden="true" />
          <CardTitle className="text-lg">{t('credits.title', { defaultValue: 'Credits' })}</CardTitle>
        </div>
        <CardDescription>
          {t('credits.subtitle', {
            defaultValue:
              'A top-up pool that never expires. When your plan’s AI runs are used up, runs are paid from credits instead of being blocked.',
          })}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Balance */}
        <div>
          {isLoading ? (
            <Skeleton className="h-9 w-28" />
          ) : isError ? (
            <p className="text-destructive text-sm" role="alert">
              {t('credits.error', { defaultValue: "Couldn't load your credits. Please try again." })}
            </p>
          ) : (
            <div className="flex items-baseline gap-2">
              <span
                className="text-4xl font-semibold tabular-nums tracking-tight"
                data-testid="credits-balance"
              >
                {balance.toLocaleString()}
              </span>
              <span className="text-muted-foreground text-sm">
                {t('credits.balance_unit', { defaultValue: 'credits available' })}
              </span>
            </div>
          )}
        </div>

        {/* What credits buy */}
        <div className="bg-muted/40 text-muted-foreground flex flex-col gap-1.5 rounded-lg p-3 text-sm">
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {t('credits.weight_standard', {
              count: CREDIT_SPEND_WEIGHTS.standard,
              defaultValue: '1 credit = a standard AI run',
            })}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {t('credits.weight_premium', {
              count: CREDIT_SPEND_WEIGHTS.premium,
              defaultValue: '{count} credits = a premium run (image or audio)',
            })}
          </span>
        </div>

        {/* Buy */}
        <div className="space-y-3">
          {/* Currency selector */}
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted-foreground">
              {t('credits.buy.currency_label', { defaultValue: 'Currency' })}
            </span>
            <div className="flex gap-1">
              {(['INR', 'USD'] as const).map((c) => (
                <Button
                  key={c}
                  type="button"
                  variant={currency === c ? 'default' : 'outline'}
                  size="sm"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => setCurrency(c)}
                  aria-pressed={currency === c}
                >
                  {c === 'INR' ? '₹ INR' : '$ USD'}
                </Button>
              ))}
            </div>
          </div>

          {/* Pack qty + price preview row */}
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="credits-packs" className="text-xs">
                {t('credits.buy.qty_label', { defaultValue: 'Packs' })}
              </Label>
              <Select value={String(packs)} onValueChange={(v) => setPacks(Number(v))}>
                <SelectTrigger id="credits-packs" className="w-40" data-testid="credits-pack-select">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {PACK_OPTIONS.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {t('credits.buy.pack_option', {
                        packs: n,
                        credits: (CREDITS_PER_PACK * n).toLocaleString(),
                        defaultValue: '{packs} × {credits} credits',
                      })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-0.5">
              {/* Price preview: show discounted price when a coupon discount is known */}
              {couponDiscount ? (
                <p className="text-xs">
                  <span className="text-muted-foreground line-through mr-1">
                    {money(couponDiscount.originalAmountMinor, currency)}
                  </span>
                  <span className="font-medium text-green-600 dark:text-green-500">
                    {money(couponDiscount.originalAmountMinor - couponDiscount.discountMinor, currency)}
                  </span>
                  <span className="text-muted-foreground ml-1">
                    {t('credits.buy.coupon_applied_badge', {
                      code: couponDiscount.code,
                      discount: money(couponDiscount.discountMinor, currency),
                      defaultValue: '· Coupon {code} applied −{discount}',
                    })}
                  </span>
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  {t('credits.buy.price_preview', {
                    defaultValue: '≈ {price} for {credits} credits',
                    price: money(previewMinor, currency),
                    credits: creditsForPacks.toLocaleString(),
                  })}
                </p>
              )}
              <Button
                type="button"
                onClick={() => void handleBuy()}
                disabled={buy.isPending}
                data-testid="credits-buy"
              >
                {buy.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Coins className="h-4 w-4" aria-hidden="true" />
                )}
                {t('credits.buy.cta', { defaultValue: 'Buy credits' })}
              </Button>
            </div>
          </div>

          {/* Coupon code input */}
          <div className="space-y-1.5">
            <Label htmlFor="credits-coupon" className="text-xs">
              {t('credits.buy.coupon_label', { defaultValue: 'Coupon code (optional)' })}
            </Label>
            {appliedCode ? (
              /* Applied state: show the code as a chip with a clear button */
              <div className="flex items-center gap-2">
                <div
                  className="inline-flex items-center gap-1.5 rounded-md border border-green-300 bg-green-50 px-2.5 py-1 text-xs font-medium text-green-700 dark:border-green-700 dark:bg-green-950 dark:text-green-400"
                  data-testid="coupon-applied-chip"
                >
                  <Tag className="h-3 w-3" aria-hidden="true" />
                  {appliedCode}
                </div>
                <button
                  type="button"
                  onClick={handleClearCoupon}
                  className="text-muted-foreground hover:text-foreground rounded p-0.5 transition-colors"
                  aria-label={t('credits.buy.coupon_clear_aria', { defaultValue: 'Remove coupon code' })}
                  data-testid="coupon-clear"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : (
              /* Input state: text field + Apply button */
              <div className="flex gap-2">
                <Input
                  id="credits-coupon"
                  ref={couponInputRef}
                  value={couponInput}
                  onChange={(e) => {
                    setCouponInput(e.target.value);
                    if (couponError) setCouponError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleApplyCoupon();
                  }}
                  placeholder={t('credits.buy.coupon_placeholder', {
                    defaultValue: 'e.g. WELCOME10',
                  })}
                  className="h-8 w-36 text-xs uppercase"
                  data-testid="coupon-input"
                  aria-describedby={couponError ? 'coupon-error' : undefined}
                  autoComplete="off"
                  spellCheck={false}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={handleApplyCoupon}
                  disabled={!couponInput.trim()}
                  data-testid="coupon-apply"
                >
                  {t('credits.buy.coupon_apply', { defaultValue: 'Apply' })}
                </Button>
              </div>
            )}
            {/* Inline coupon error — surfaces COUPON_SCOPE_MISMATCH, COUPON_PACK_MISMATCH,
                VALIDATION_ERROR, NOT_FOUND from the backend */}
            {couponError && (
              <p
                id="coupon-error"
                className="text-destructive text-xs"
                role="alert"
                data-testid="coupon-error"
              >
                {couponError}
              </p>
            )}
          </div>
        </div>

        {/* Recent ledger */}
        <div className="space-y-2">
          <h3 className="text-sm font-medium">
            {t('credits.ledger.title', { defaultValue: 'Recent activity' })}
          </h3>
          {isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-full" />
            </div>
          ) : transactions.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              {t('credits.ledger.none', { defaultValue: 'No credit activity yet.' })}
            </p>
          ) : (
            <ul className="divide-border divide-y" data-testid="credits-ledger">
              {transactions.slice(0, 6).map((tx) => (
                <LedgerRow key={tx.id} tx={tx} t={t} />
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function LedgerRow({
  tx,
  t,
}: {
  tx: CreditTransaction;
  t: ReturnType<typeof useTranslation>['0'];
}) {
  const positive = tx.delta >= 0;
  const reasonLabel = useMemo(
    () => t(`credits.reason.${tx.reason}`, { defaultValue: humanizeReason(tx.reason) }),
    [tx.reason, t],
  );
  return (
    <li className="flex items-center justify-between gap-3 py-2 text-sm">
      <div className="min-w-0">
        <p className="truncate">{reasonLabel}</p>
        <p className="text-muted-foreground text-xs">{formatDate(tx.createdAt)}</p>
      </div>
      <span
        className={
          positive
            ? 'tabular-nums font-medium text-green-600 dark:text-green-500'
            : 'tabular-nums font-medium text-foreground'
        }
      >
        {positive ? '+' : ''}
        {tx.delta.toLocaleString()}
      </span>
    </li>
  );
}

/** Fallback for an unknown reason code: "credit_purchase" → "Credit purchase". */
function humanizeReason(reason: string): string {
  const s = reason.replace(/[_-]+/g, ' ').trim();
  return s.charAt(0).toUpperCase() + s.slice(1);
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

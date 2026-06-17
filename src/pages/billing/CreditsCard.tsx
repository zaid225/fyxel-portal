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
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Coins, Sparkles } from 'lucide-react';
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
import { useCurrency } from '@/hooks/useCurrency';
import {
  CREDITS_PER_PACK,
  CREDIT_SPEND_WEIGHTS,
  type CreditTransaction,
  type Currency,
} from '@/lib/billingApi';
import { useCredits } from '@/features/billing/useCredits';
import { BuyCreditsButton } from '@/features/billing/BuyCreditsButton';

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
  const { currency, setCurrency } = useCurrency();
  const { data, isLoading, isError } = useCredits();
  const [packs, setPacks] = useState(1);

  const balance = data?.balance ?? 0;
  const transactions = data?.transactions ?? [];

  const previewMinor = PACK_PRICE_MINOR[currency] * packs;
  const creditsForPacks = CREDITS_PER_PACK * packs;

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
              defaultValue: '{{count}} credits = a premium run (image or audio)',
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
                        defaultValue: '{{packs}} × {{credits}} credits',
                      })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-0.5">
              <p className="text-xs text-muted-foreground">
                {t('credits.buy.price_preview', {
                  defaultValue: '≈ {{price}} for {{credits}} credits',
                  price: money(previewMinor, currency),
                  credits: creditsForPacks.toLocaleString(),
                })}
              </p>
              <BuyCreditsButton packs={packs} data-testid="credits-buy" />
            </div>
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

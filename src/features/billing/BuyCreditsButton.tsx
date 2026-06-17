// BuyCreditsButton — the single "buy credits" action, reused by the /billing
// Credits card AND the quota-exceeded upsell in the AI shells.
//
// It owns nothing but the click → `useBuyCredits` → Razorpay open → toast loop,
// so every surface that lets a user top up behaves identically (same currency
// source, same success/dismiss copy). The caller decides the pack count and the
// button's look (variant / size / label) — the billing card passes the
// quantity from its selector; the AI-shell upsell passes a quick single pack.
import { useTranslation } from 'react-i18next';
import { Loader2, Coins } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { useCurrency } from '@/hooks/useCurrency';
import { useBuyCredits } from './useCredits';

export interface BuyCreditsButtonProps {
  /** Packs to purchase (1 pack = 1,000 credits). Defaults to 1. */
  packs?: number;
  /** Visual treatment — mirrors the shadcn Button props. */
  variant?: React.ComponentProps<typeof Button>['variant'];
  size?: React.ComponentProps<typeof Button>['size'];
  className?: string;
  /** Override the button label (already-resolved string). */
  label?: string;
  /** Show the coins icon (default true). */
  showIcon?: boolean;
  'data-testid'?: string;
  /** Fired after a successful purchase (e.g. close a dialog, re-run a tool). */
  onPurchased?: () => void;
}

export function BuyCreditsButton({
  packs = 1,
  variant = 'default',
  size = 'default',
  className,
  label,
  showIcon = true,
  onPurchased,
  ...rest
}: BuyCreditsButtonProps) {
  const { t } = useTranslation('billing');
  const { currency } = useCurrency();
  const buy = useBuyCredits();

  async function handleClick() {
    if (buy.isPending) return; // re-entrancy guard on a money action
    try {
      const { outcome } = await buy.mutateAsync({ currency, packs });
      if (outcome === 'purchased') {
        toast.success(t('credits.buy.success', { defaultValue: 'Credits added to your balance' }));
        onPurchased?.();
      }
      // dismissed: no toast — the user chose to close, not an error.
    } catch (err) {
      // NOT_IMPLEMENTED + USD = Razorpay international payments not enabled on this account.
      if (err instanceof ApiError && err.code === 'NOT_IMPLEMENTED' && currency === 'USD') {
        toast.error(
          t('credits.buy.error_usd', {
            defaultValue: 'USD payments are not yet enabled. Please switch to INR and try again.',
          }),
        );
      } else {
        toast.error(t('credits.buy.error', { defaultValue: "Couldn't start checkout. Please try again." }));
      }
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      className={className}
      onClick={handleClick}
      disabled={buy.isPending}
      data-testid={rest['data-testid']}
    >
      {buy.isPending ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : showIcon ? (
        <Coins className="h-4 w-4" aria-hidden="true" />
      ) : null}
      {label ?? t('credits.buy.cta', { defaultValue: 'Buy credits' })}
    </Button>
  );
}

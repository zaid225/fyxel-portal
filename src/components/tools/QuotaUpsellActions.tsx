// QuotaUpsellActions — the action row inside the AI shells' plan-limit Alert.
//
// Every AI shell (prompt / image / image-gen / image-edit / audio) renders an
// identical "you hit a limit" Alert. The action used to be a lone "Upgrade plan"
// link. This shared component keeps that link PRIMARY and, when the user is
// signed in AND the limit is specifically a spent AI quota (QUOTA_EXCEEDED),
// adds a SECONDARY "Buy credits" action so a quota-exhausted user can top up and
// keep going instead of being forced to upgrade their plan.
//
// Why gate on QUOTA_EXCEEDED only: credits pay for AI runs over quota. They do
// NOT help with PAYLOAD_TOO_LARGE (the input is too big regardless of balance)
// or RATE_LIMIT_EXCEEDED (slow down, don't pay) — surfacing "Buy credits" there
// would be misleading. Anonymous users can't own a balance, so they only ever
// see Upgrade (which routes them through sign-in at /pricing).
//
// Buying does NOT auto-retry the run — the user re-runs after topping up. We
// pass `onPurchased` through so a shell could re-run if it wanted, but by
// default a successful purchase just refreshes the balance (the AI shells leave
// the input intact, so the re-run is one click).
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Rocket } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { BuyCreditsButton } from '@/features/billing/BuyCreditsButton';

export interface QuotaUpsellActionsProps {
  /** The backend limit code that triggered the Alert. */
  errorCode: string | null;
  /** Called after a successful credit purchase (e.g. to re-run the tool). */
  onPurchased?: () => void;
}

// Error codes that genuinely indicate a plan/quota/rate-limit wall — the only
// ones for which an "Upgrade plan" / "Buy credits" action makes sense.
const UPSELL_CODES = new Set(['QUOTA_EXCEEDED', 'RATE_LIMIT_EXCEEDED', 'PLAN_GATE_REQUIRED']);

export function QuotaUpsellActions({ errorCode, onPurchased }: QuotaUpsellActionsProps) {
  const { t } = useTranslation('tools');
  const { isAuthenticated } = useAuth();

  // Only surface an upsell for a real plan/quota/rate-limit failure. Every other
  // error (validation, a handler crash, an upstream/network failure, a
  // not-implemented backend, a blocked YouTube fetch, …) is NOT a plan problem —
  // rendering "Upgrade plan" there wrongly tells the user a broken tool needs a
  // paid plan. Return nothing so the shell shows only the error, no CTA.
  if (!errorCode || !UPSELL_CODES.has(errorCode)) return null;

  const isRateLimit = errorCode === 'RATE_LIMIT_EXCEEDED';
  // Credits only make sense for a spent AI quota, and only for a signed-in user.
  const showBuyCredits = isAuthenticated && errorCode === 'QUOTA_EXCEEDED';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button asChild size="sm" className="gap-1.5">
        <Link to="/pricing">
          <Rocket className="h-3.5 w-3.5" />
          {isRateLimit
            ? t('shell.limit_view_plans', { defaultValue: 'See plans & pricing' })
            : t('shell.limit_upgrade_cta', { defaultValue: 'Upgrade plan' })}
        </Link>
      </Button>
      {showBuyCredits ? (
        <BuyCreditsButton
          variant="outline"
          size="sm"
          className="gap-1.5"
          packs={1}
          label={t('shell.buy_credits', { defaultValue: 'Buy credits' })}
          data-testid="shell-buy-credits"
          onPurchased={onPurchased}
        />
      ) : null}
    </div>
  );
}

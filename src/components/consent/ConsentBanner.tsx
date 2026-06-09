// ConsentBanner (T-402 — PRD-19 §4.3 + §9 banner FSM `mounted-default`).
//
// Bottom-sticky, non-blocking labelled region shown until the user records a
// choice. Three actions per PRD-19 §4.3:
//   - "Accept all"            → grant all non-essential categories
//   - "Reject non-essential"  → deny all non-essential categories
//   - "Manage preferences"    → open the granular dialog
//
// Anti-dark-pattern (PRD-19 §9): Accept and Reject MUST be equal weight —
// same size, same color emphasis, same vertical position. Both render as the
// SAME shadcn Button variant (`default`) with identical sizing so neither is
// a "ghost" reject. "Manage preferences" is a tertiary action set apart.
//
// a11y (PRD-19 §9): the banner is a `role="region"` with `aria-label`,
// `aria-modal="false"` (non-blocking). Buttons meet the 44px touch target via
// the shared Button sizing. Copy is all i18n (`consent.*`).

import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';

interface ConsentBannerProps {
  onAcceptAll: () => void;
  onRejectAll: () => void;
  onCustomize: () => void;
}

export function ConsentBanner({ onAcceptAll, onRejectAll, onCustomize }: ConsentBannerProps) {
  const { t } = useTranslation('consent');

  return (
    <div
      role="region"
      aria-modal="false"
      aria-label={t('banner.region')}
      className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-background/95 shadow-lg backdrop-blur supports-[backdrop-filter]:bg-background/85"
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-4 md:flex-row md:items-center md:justify-between md:px-6">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">{t('banner.title')}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {t('banner.body')}{' '}
            <Link to="/privacy" className="font-medium text-primary underline underline-offset-2">
              {t('banner.policyLink')}
            </Link>
          </p>
        </div>

        {/* Action cluster. Accept + Reject are the SAME variant + min-width so
            they are visually equal weight (PRD-19 §9 anti-dark-pattern).
            "Manage preferences" is a distinct tertiary action. */}
        <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:flex-wrap">
          <Button onClick={onAcceptAll} className="min-w-[11rem]">
            {t('banner.acceptAll')}
          </Button>
          <Button onClick={onRejectAll} className="min-w-[11rem]">
            {t('banner.rejectAll')}
          </Button>
          <Button variant="ghost" onClick={onCustomize} className="min-w-[11rem]">
            {t('banner.customize')}
          </Button>
        </div>
      </div>
    </div>
  );
}

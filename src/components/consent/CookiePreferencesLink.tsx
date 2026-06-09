// CookiePreferencesLink (T-402 — PRD-19 §4.3 "revocation entry point").
//
// A reusable inline button that re-opens the cookie preferences dialog from
// anywhere — drop it into a site footer or a /settings/privacy page. Because
// the dialog open-state lives in the consentStore, this works even after the
// banner has been dismissed (the ConsentManager mounted at the app root
// renders the dialog when `preferencesOpen` flips true).
//
// Rendered as a text button (not an <a>) because it triggers an in-page
// dialog rather than navigating. Copy + a11y label via t('consent.*').

import { useTranslation } from 'react-i18next';
import { useConsentStore } from '@/stores/consentStore';
import { cn } from '@/lib/utils';

interface CookiePreferencesLinkProps {
  className?: string;
}

export function CookiePreferencesLink({ className }: CookiePreferencesLinkProps) {
  const { t } = useTranslation('consent');
  const openPreferences = useConsentStore((s) => s.openPreferences);

  return (
    <button
      type="button"
      onClick={openPreferences}
      className={cn(
        'text-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background rounded-sm',
        className,
      )}
    >
      {t('footer.link')}
    </button>
  );
}

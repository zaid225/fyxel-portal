// /settings/connections — third-party connections (Google Drive Phase 1).
//
// Routing classification (mirrors /settings/notifications, PRD-13 §6):
//   - **Protected** — signed-in only (wired under ProtectedRoute in App.tsx).
//   - **NOT VerifiedEmailGated** — connecting a Drive account does not
//     require a verified email; matches the /settings/account posture.
//
// The OAuth callback bounces the user back to
//   /settings/connections?drive=connected  (success) — handled here with a
// one-shot success toast, then the query param is stripped so a refresh
// doesn't re-fire it.

import { useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { DriveConnectionCard } from './DriveConnectionCard';

export default function ConnectionsSettingsPage() {
  const { t } = useTranslation('settings.connections');
  const [searchParams, setSearchParams] = useSearchParams();

  // One-shot toast for the OAuth round-trip result, then clean the URL.
  useEffect(() => {
    const drive = searchParams.get('drive');
    if (!drive) return;
    if (drive === 'connected') {
      toast.success(t('drive.connectSuccess'));
    } else if (drive === 'error') {
      toast.error(t('drive.errors.generic'));
    }
    const next = new URLSearchParams(searchParams);
    next.delete('drive');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams, t]);

  return (
    <div
      className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8"
      data-testid="connections-page"
    >
      <header className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">
          {t('page.title')}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {t('page.subtitle')}
        </p>
      </header>

      <DriveConnectionCard />
    </div>
  );
}

// ConsentManager (T-402 — PRD-19 §9 banner FSM orchestrator).
//
// Mounted ONCE near the app root (main.tsx) so the banner shows on every
// page until a choice is recorded. Owns the small slice of the §9 FSM that
// the FE needs:
//
//   unmounted → evaluating → (dismissed | mounted-default)
//                               ├─ mounted-customize (dialog open)
//                               └─ submitting → success → dismissed
//
// Decision source (PRD-19 §5.1 anonymous-first):
//   - The consentStore is the browser source of truth. The banner shows
//     while `hasDecidedConsent()` is false (no choice under the current
//     policy version).
//   - For signed-in users, `useConsentSync` reconciles the store with the
//     authoritative `GET /api/me/consent` and routes withdrawals through
//     `POST /api/me/consent/withdraw`.
//
// This component renders NOTHING but the banner + the preferences dialog;
// it adds no layout chrome and is safe to mount alongside the existing
// provider tree (additive).

import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import {
  useConsentStore,
  type ConsentChoice,
} from '@/stores/consentStore';
import { useConsentSync } from '@/hooks/useConsentSync';
import { ConsentBanner } from './ConsentBanner';
import { ConsentPreferencesDialog } from './ConsentPreferencesDialog';

export function ConsentManager() {
  const { t } = useTranslation('consent');

  const categories = useConsentStore((s) => s.categories);
  const decisionVersion = useConsentStore((s) => s.decisionVersion);
  const acceptAll = useConsentStore((s) => s.acceptAll);
  const rejectAll = useConsentStore((s) => s.rejectAll);
  const setChoice = useConsentStore((s) => s.setChoice);
  // Dialog open state lives in the store so the footer "Cookie preferences"
  // link (and any other surface) can re-open it after banner dismissal.
  const dialogOpen = useConsentStore((s) => s.preferencesOpen);
  const openPreferences = useConsentStore((s) => s.openPreferences);
  const closePreferences = useConsentStore((s) => s.closePreferences);

  // Signed-in reconciliation + server-side withdrawal wiring. Safe (no-op
  // network) when signed out.
  const { persistChoice } = useConsentSync();

  const setDialogOpen = (open: boolean) => (open ? openPreferences() : closePreferences());

  // FSM `dismissed` predicate: a choice exists under the current policy.
  const CONSENT_POLICY_DECIDED = decisionVersion != null;
  const showBanner = !CONSENT_POLICY_DECIDED;

  const commit = (next: ConsentChoice) => {
    const previous = categories;
    setChoice(next);
    // Push server-side withdrawals for signed-in users (best-effort — the
    // local store is already authoritative for the privacy gate). Grants
    // turned ON are local-only until the public grant route lands (see
    // consentApi.ts gap note).
    void persistChoice(next, previous).catch(() => {
      // Network failure on withdrawal does not widen consent — the local
      // store already reflects the user's intent (deny). Surface nothing
      // intrusive; the next signed-in poll reconciles.
    });
  };

  const handleAcceptAll = () => {
    const previous = categories;
    acceptAll();
    // No withdrawals on accept-all, so nothing to push beyond local state
    // (grants are local-only per the backend gap). Keep the call for parity
    // in case a grant route lands later.
    void persistChoice(
      { analytics: true, marketing: true, ai_training: true, sharing: true },
      previous,
    ).catch(() => {});
  };

  const handleRejectAll = () => {
    const previous = categories;
    rejectAll();
    void persistChoice(
      { analytics: false, marketing: false, ai_training: false, sharing: false },
      previous,
    ).catch(() => {});
  };

  const handleSavePreferences = (choice: ConsentChoice) => {
    commit(choice);
    toast.success(t('dialog.savedToast'));
  };

  return (
    <>
      {showBanner && (
        <ConsentBanner
          onAcceptAll={handleAcceptAll}
          onRejectAll={handleRejectAll}
          onCustomize={() => setDialogOpen(true)}
        />
      )}
      <ConsentPreferencesDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        value={categories}
        onSave={handleSavePreferences}
      />
    </>
  );
}

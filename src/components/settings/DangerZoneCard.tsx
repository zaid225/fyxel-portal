// DangerZoneCard (T-PROF-AUG-04 → updated T-403).
//
// "Delete this account" card per PRD-10 §14.4 / §15.1. Mounted on both
// `/settings/profile` and `/settings/account` (§14.4 explicitly lists
// BOTH surfaces as the home of the danger zone — they share the same
// component so the copy + CTA stay byte-identical).
//
// T-403 (PRD-20 §8.1) upgraded this from the MVP mailto placeholder to
// a self-serve flow via AccountDeleteDialog. The `buildAccountDeleteMailto`
// helper and exported constants are kept so existing tests don't break
// (they were testing the helper, not the rendered output).
//
// Telemetry hook (deferred): a future epic will instrument
// `account_delete_initiated` when the dialog opens. The button carries
// `data-event="account-delete-open-cta"` so the hook can be added by
// attribute query without touching this file.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { AccountDeleteDialog } from './AccountDeleteDialog';

/** @deprecated MVP artifact — kept for test backwards-compat. */
export const ACCOUNT_DELETE_SUPPORT_EMAIL = 'support@nexvert.dev' as const;
/** @deprecated MVP artifact — kept for test backwards-compat. */
export const ACCOUNT_DELETE_SUPPORT_SUBJECT = 'Delete my account' as const;

/** @deprecated MVP artifact — kept for test backwards-compat. */
export function buildAccountDeleteMailto(userId: string | null): string {
  const params = new URLSearchParams();
  params.set('subject', ACCOUNT_DELETE_SUPPORT_SUBJECT);
  const bodyLines = [
    'Hello Nexvert support,',
    '',
    'Please delete my Nexvert account and associated data.',
    '',
    userId
      ? `My account id: ${userId}`
      : 'My account id: (please paste your Nexvert account id here)',
    '',
    'Thank you.',
  ];
  params.set('body', bodyLines.join('\n'));
  const query = params.toString().replace(/\+/g, '%20');
  return `mailto:${ACCOUNT_DELETE_SUPPORT_EMAIL}?${query}`;
}

export function DangerZoneCard() {
  const { t } = useTranslation('profile');
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <>
      <Card
        // Destructive border per §14.4 "card with destructive border".
        className="border-destructive/50"
        data-testid="account-danger-zone-card"
      >
        <CardHeader>
          <CardTitle className="text-destructive">
            {t('danger_zone.delete.card_title')}
          </CardTitle>
          <CardDescription className="mt-2 text-sm leading-relaxed">
            {t('danger_zone.delete.card_description')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Button
            variant="destructive"
            onClick={() => setDialogOpen(true)}
            data-event="account-delete-open-cta"
            data-testid="account-delete-open-btn"
          >
            <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
            {t('danger_zone.delete.card_cta')}
          </Button>
        </CardContent>
      </Card>

      <AccountDeleteDialog open={dialogOpen} onOpenChange={setDialogOpen} />
    </>
  );
}

// Schedule-downgrade modal (PRD-07). Opened from a "Downgrade" CTA. Downgrades
// take effect at the end of the current paid period (no immediate charge); this
// confirms intent and calls /schedule-downgrade.
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Loader2, CalendarClock } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { scheduleDowngrade, type CatalogPlan } from '@/lib/billingApi';

export function DowngradeModal({
  plan,
  currentPeriodEnd,
  onClose,
  onScheduled,
}: {
  plan: CatalogPlan;
  currentPeriodEnd: string | null;
  onClose: () => void;
  onScheduled?: () => void;
}) {
  const { t } = useTranslation('pricing');
  const { getAuthToken } = useAuth();
  const [pending, setPending] = useState(false);

  const dateLabel = currentPeriodEnd
    ? new Date(currentPeriodEnd).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })
    : t('downgrade.period_end', { defaultValue: 'the end of your billing period' });

  async function confirm() {
    setPending(true);
    try {
      const token = await getAuthToken();
      if (!token) return;
      await scheduleDowngrade(token, { planSlug: plan.slug });
      toast.success(t('downgrade.scheduled', { defaultValue: 'Downgrade scheduled' }));
      onScheduled?.();
      onClose();
    } catch (e) {
      toast.error(e instanceof ApiError && e.message ? e.message : t('downgrade.error', { defaultValue: 'Could not schedule downgrade.' }));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CalendarClock className="text-muted-foreground h-5 w-5" aria-hidden="true" />
            {t('downgrade.title', { defaultValue: 'Schedule downgrade' })}
          </DialogTitle>
          <DialogDescription>
            {t('downgrade.body', {
              defaultValue:
                'Your plan will change to {plan} on {date}. You keep your current plan and pricing until then — no charge today.',
              plan: t(`plans.${plan.slug}.name`, { defaultValue: plan.name }),
              date: dateLabel,
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onClose} disabled={pending}>
            {t('downgrade.cancel', { defaultValue: 'Keep current plan' })}
          </Button>
          <Button onClick={confirm} disabled={pending}>
            {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
            {t('downgrade.confirm', { defaultValue: 'Schedule downgrade' })}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

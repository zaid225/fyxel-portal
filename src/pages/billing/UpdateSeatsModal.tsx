// Seat-change confirmation modal (Team plan seat manager).
//
// Opened from the SeatManager's "Update seats" action once the user has picked
// a new count. Confirms intent before the money action: it restates the seat
// delta, the new recurring total (seats × per-seat price, in the user's
// currency), and that the change is prorated / takes effect now. On confirm it
// fires `useUpdateSeats` and surfaces any backend error message verbatim
// (below-min / not-owner / Razorpay) — the backend owns that copy.
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Loader2, Users } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { ApiError } from '@/lib/api';
import { formatMoney } from '@/lib/format-money';
import { useUpdateSeats } from '@/features/billing/useSeats';
import type { Currency } from '@/lib/billingApi';

export function UpdateSeatsModal({
  subscriptionId,
  currentSeats,
  nextSeats,
  perSeatMinor,
  currency,
  cycle,
  onClose,
  onUpdated,
}: {
  subscriptionId: string;
  currentSeats: number;
  nextSeats: number;
  /** Per-seat price for the active cycle, in the currency's MINOR unit. */
  perSeatMinor: number;
  currency: Currency;
  cycle: 'monthly' | 'annual';
  onClose: () => void;
  /** Fired with the settled seat count after a successful update. */
  onUpdated: (seats: number) => void;
}) {
  const { t } = useTranslation('billing');
  const update = useUpdateSeats();
  const pending = update.isPending;

  const delta = nextSeats - currentSeats;
  const isIncrease = delta > 0;
  const newTotalMinor = perSeatMinor * nextSeats;
  const perPeriod =
    cycle === 'monthly'
      ? t('seats.per_month', { defaultValue: '/mo' })
      : t('seats.per_year', { defaultValue: '/yr' });

  async function confirm() {
    if (pending) return; // re-entrancy guard on a money action
    try {
      const res = await update.mutateAsync({ subscriptionId, seats: nextSeats });
      toast.success(
        t('seats.update_success', {
          defaultValue: 'Seats updated to {count}',
          count: res.seats,
        }),
      );
      onUpdated(res.seats);
      onClose();
    } catch (e) {
      // Backend owns the message (below-min / not-owner / Razorpay 402/409).
      const reason =
        e instanceof ApiError && e.message
          ? e.message
          : t('seats.update_error', { defaultValue: "Couldn't update your seats. Please try again." });
      toast.error(reason);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => (!o ? onClose() : undefined)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Users className="text-muted-foreground h-5 w-5" aria-hidden="true" />
            {t('seats.confirm.title', { defaultValue: 'Confirm seat change' })}
          </DialogTitle>
          <DialogDescription>
            {isIncrease
              ? t('seats.confirm.body_add', {
                  defaultValue:
                    'You’re adding {count} seat(s), for a total of {total}. The change applies right away and the difference is prorated against your current billing period.',
                  count: delta,
                  total: nextSeats,
                })
              : t('seats.confirm.body_remove', {
                  defaultValue:
                    'You’re removing {count} seat(s), for a total of {total}. Removed seats are credited as proration on your next invoice.',
                  count: -delta,
                  total: nextSeats,
                })}
          </DialogDescription>
        </DialogHeader>

        <Separator />

        {/* New recurring total */}
        <div className="space-y-1.5 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">
              {t('seats.confirm.from_to', {
                defaultValue: '{from} → {to} seats',
                from: currentSeats,
                to: nextSeats,
              })}
            </span>
          </div>
          <div className="flex justify-between text-base font-semibold">
            <span>{t('seats.confirm.new_total', { defaultValue: 'New total' })}</span>
            <span className="tabular-nums">
              {formatMoney(newTotalMinor, currency)}
              <span className="text-muted-foreground ml-1 text-xs font-normal">{perPeriod}</span>
            </span>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button variant="outline" onClick={onClose} disabled={pending}>
            {t('seats.confirm.cancel', { defaultValue: 'Cancel' })}
          </Button>
          <Button onClick={confirm} disabled={pending}>
            {pending ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
            {t('seats.confirm.confirm', { defaultValue: 'Update seats' })}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

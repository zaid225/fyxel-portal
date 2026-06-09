// Seat-management feature hook (per-seat / Team plans).
//
// A Team-plan OWNER changes the seat count on their active subscription. This
// hook owns the single money-adjacent action: POST the new count, then refetch
// the surfaces that echo seats/plan so the UI reflects the change immediately.
//
//   useUpdateSeats() — TanStack mutation. On success it invalidates
//     ['me','entitlements'] (the billing page reads seats/plan from here) AND
//     ['me'] (the authoritative /api/me cache that `useCurrentSubscription`
//     selects the subscription id from). Razorpay proration is applied
//     server-side; we don't touch money on the client.
//
// Errors propagate as the raw `ApiError` so the caller can render
// `e.message` verbatim — the backend owns the below-min / not-owner / Razorpay
// copy (contract: 400 below-min/not-team/not-owner, 402/409 Razorpay).
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '@/hooks/useAuth';
import { ME_QUERY_KEY } from '@/hooks/usePermissions';
import { updateSeats, type UpdateSeatsResult } from '@/lib/billingApi';

const ENTITLEMENTS_KEY = ['me', 'entitlements'] as const;

export interface UpdateSeatsArgs {
  subscriptionId: string;
  seats: number;
}

export function useUpdateSeats() {
  const { getAuthToken } = useAuth();
  const queryClient = useQueryClient();

  return useMutation<UpdateSeatsResult, Error, UpdateSeatsArgs>({
    mutationFn: async ({ subscriptionId, seats }) => {
      const token = await getAuthToken();
      if (!token) throw new Error('UNAUTHORIZED');
      return updateSeats(token, subscriptionId, seats);
    },
    onSuccess: async () => {
      // Seats live on entitlements (billing page) and the id selector reads the
      // /api/me cache — refresh both so the new count lands everywhere at once.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ENTITLEMENTS_KEY }),
        queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY }),
      ]);
    },
  });
}

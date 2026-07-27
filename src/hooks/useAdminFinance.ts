// Admin financial dashboard data hooks (FINANCE-01/02).
// Wraps GET /api/admin/analytics/finance/* (revenue, margin, vendor + recurring cost ledgers) with
// TanStack Query + the Clerk-token'd `api` helper. Mutations invalidate the margin/list queries so the
// dashboard reflects a newly-entered cost immediately. 401/403 never retries (mirrors useFavorites).
import { useQuery, useMutation, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { api, ApiError } from '@/lib/api';

export type RangeDays = 7 | 30 | 90 | 365;

export interface RevenueResponse {
  window_days: number;
  currency: 'USD';
  usd_per_inr: number;
  revenue_usd_in_window: number;
  by_currency: { currency: string; amount_minor: number; usd: number; payments: number }[];
  mrr_usd: number;
  mrr_unpriced_subs?: number;
  active_subscriptions_by_plan: Record<string, number>;
  note: string;
}

export interface CostByProvider { provider: string; type?: 'per_run' | 'recurring'; usd: number }
export interface PerPlanMargin {
  plan: string;
  revenue_usd: number;
  cost_usd: number;
  margin_usd: number;
  underwater: boolean;
}
export interface MarginResponse {
  window_days: number;
  currency: 'USD';
  usd_per_inr: number;
  revenue_usd: number;
  cost_per_run_usd: number;
  cost_recurring_window_usd: number;
  cost_all_in_usd: number;
  cost_by_provider: CostByProvider[];
  recurring_monthly_total_usd: number;
  recurring_by_provider: { provider: string; monthly_usd: number; window_usd: number }[];
  cost_reconciled_by_provider: { provider: string; actual_usd: number }[];
  cost_reconciled_total_usd: number;
  margin_per_run_usd: number;
  margin_all_in_usd: number;
  runs: number;
  per_plan: PerPlanMargin[];
  note: string;
}

export interface RecurringCost {
  id: string;
  provider: string;
  label: string | null;
  monthly_usd: string;
  active: boolean;
  note: string | null;
  created_at: string;
  updated_at: string;
}
export interface RecurringListResponse { rows: RecurringCost[]; active_monthly_total_usd: number }

export interface VendorCost {
  id: string;
  provider: string;
  amount_usd: string;
  period_start: string | null;
  period_end: string | null;
  kind: string;
  note: string | null;
  created_at: string;
}
export interface VendorListResponse { rows: VendorCost[] }

export const VENDOR_PROVIDERS = [
  'openrouter', 'modal', 'runpod', 'clerk', 'supabase', 'cloudflare', 'cloudflare_r2', 'cloudflare_workers', 'razorpay', 'postmark', 'langfuse', 'other',
] as const;

const BASE = '/api/admin/analytics/finance';

/** Clerk token getter shared by every hook here. */
function useToken() {
  const { isSignedIn, getToken } = useClerkAuth();
  return { isSignedIn: !!isSignedIn, getToken };
}

const noRetryOnAuth = (n: number, err: unknown) =>
  err instanceof ApiError && (err.status === 401 || err.status === 403) ? false : n < 1;

export function useRevenue(days: RangeDays): UseQueryResult<RevenueResponse, ApiError> {
  const { isSignedIn, getToken } = useToken();
  return useQuery<RevenueResponse, ApiError>({
    queryKey: ['admin-finance', 'revenue', days],
    enabled: isSignedIn,
    staleTime: 30_000,
    retry: noRetryOnAuth,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return api.get<RevenueResponse>(`${BASE}/revenue?days=${days}`, { token: token ?? undefined, signal });
    },
  });
}

export function useMargin(days: RangeDays): UseQueryResult<MarginResponse, ApiError> {
  const { isSignedIn, getToken } = useToken();
  return useQuery<MarginResponse, ApiError>({
    queryKey: ['admin-finance', 'margin', days],
    enabled: isSignedIn,
    staleTime: 30_000,
    retry: noRetryOnAuth,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return api.get<MarginResponse>(`${BASE}/margin?days=${days}`, { token: token ?? undefined, signal });
    },
  });
}

export type Granularity = 'day' | 'week' | 'month';
export interface TimeseriesPoint { bucket: string; revenue_usd: number; cost_usd: number; margin_usd: number }
export interface TimeseriesResponse {
  granularity: Granularity;
  window_days: number;
  currency: 'USD';
  usd_per_inr: number;
  series: TimeseriesPoint[];
}

export function useTimeseries(granularity: Granularity, days: number): UseQueryResult<TimeseriesResponse, ApiError> {
  const { isSignedIn, getToken } = useToken();
  return useQuery<TimeseriesResponse, ApiError>({
    queryKey: ['admin-finance', 'timeseries', granularity, days],
    enabled: isSignedIn,
    staleTime: 30_000,
    retry: noRetryOnAuth,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return api.get<TimeseriesResponse>(
        `${BASE}/timeseries?granularity=${granularity}&days=${days}`,
        { token: token ?? undefined, signal },
      );
    },
  });
}

export function useRecurringCosts(): UseQueryResult<RecurringListResponse, ApiError> {
  const { isSignedIn, getToken } = useToken();
  return useQuery<RecurringListResponse, ApiError>({
    queryKey: ['admin-finance', 'recurring'],
    enabled: isSignedIn,
    staleTime: 30_000,
    retry: noRetryOnAuth,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return api.get<RecurringListResponse>(`${BASE}/costs/recurring`, { token: token ?? undefined, signal });
    },
  });
}

export function useVendorCosts(): UseQueryResult<VendorListResponse, ApiError> {
  const { isSignedIn, getToken } = useToken();
  return useQuery<VendorListResponse, ApiError>({
    queryKey: ['admin-finance', 'vendor'],
    enabled: isSignedIn,
    staleTime: 30_000,
    retry: noRetryOnAuth,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return api.get<VendorListResponse>(`${BASE}/costs/vendor`, { token: token ?? undefined, signal });
    },
  });
}

/** After any cost mutation, refresh the margin + the relevant list so the dashboard is consistent. */
function useInvalidateFinance() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ['admin-finance'] });
}

export function useAddRecurringCost() {
  const { getToken } = useToken();
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: async (body: { provider: string; monthly_usd: number; label?: string; note?: string }) => {
      const token = await getToken();
      return api.post(`${BASE}/costs/recurring`, body, { token: token ?? undefined });
    },
    onSuccess: invalidate,
  });
}

export function useUpdateRecurringCost() {
  const { getToken } = useToken();
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: async ({ id, ...patch }: { id: string; monthly_usd?: number; active?: boolean; label?: string; note?: string }) => {
      const token = await getToken();
      return api.patch(`${BASE}/costs/recurring/${id}`, patch, { token: token ?? undefined });
    },
    onSuccess: invalidate,
  });
}

export function useDeleteRecurringCost() {
  const { getToken } = useToken();
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: async (id: string) => {
      const token = await getToken();
      return api.delete(`${BASE}/costs/recurring/${id}`, { token: token ?? undefined });
    },
    onSuccess: invalidate,
  });
}

export interface VendorConnection {
  provider: string;
  capability: 'auto' | 'manual';
  secret_hint: string | null;
  secret_present: boolean;
  enabled: boolean;
  status: string;
  last_synced_at: string | null;
  last_amount_usd: string | null;
  last_error: string | null;
}
export interface ConnectionsResponse { connections: VendorConnection[] }

export function useConnections(): UseQueryResult<ConnectionsResponse, ApiError> {
  const { isSignedIn, getToken } = useToken();
  return useQuery<ConnectionsResponse, ApiError>({
    queryKey: ['admin-finance', 'connections'],
    enabled: isSignedIn,
    staleTime: 30_000,
    retry: noRetryOnAuth,
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return api.get<ConnectionsResponse>(`${BASE}/connections`, { token: token ?? undefined, signal });
    },
  });
}

export function useToggleConnection() {
  const { getToken } = useToken();
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: async ({ provider, enabled }: { provider: string; enabled: boolean }) => {
      const token = await getToken();
      return api.post(`${BASE}/connections/${provider}`, { enabled }, { token: token ?? undefined });
    },
    onSuccess: invalidate,
  });
}

export interface SyncResult { success: boolean; amount_usd: number | null; additive: boolean; note: string | null; error: string | null }
export function useSyncConnection() {
  const { getToken } = useToken();
  const invalidate = useInvalidateFinance();
  return useMutation<SyncResult, ApiError, string>({
    mutationFn: async (provider: string) => {
      const token = await getToken();
      return api.post<SyncResult>(`${BASE}/connections/${provider}/sync`, {}, { token: token ?? undefined });
    },
    onSuccess: invalidate,
  });
}

export function useAddVendorCost() {
  const { getToken } = useToken();
  const invalidate = useInvalidateFinance();
  return useMutation({
    mutationFn: async (body: { provider: string; amount_usd: number; period_start?: string; period_end?: string; note?: string }) => {
      const token = await getToken();
      return api.post(`${BASE}/costs/vendor`, body, { token: token ?? undefined });
    },
    onSuccess: invalidate,
  });
}

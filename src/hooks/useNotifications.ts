// useNotifications — consumer surface for the app-level in-app notifications
// foundation (PRD-23 §3 / blog-pillars spec §3.1).
//
// The context OBJECT lives here (not in the provider file) so both the
// provider (src/providers/NotificationsProvider.tsx) and consumers import
// from this module without a cycle. All state semantics are documented on
// NotificationsContextValue; the provider owns polling + realtime lifecycle.

import { createContext, useContext } from 'react';
import { useInfiniteQuery, type InfiniteData, type UseInfiniteQueryResult } from '@tanstack/react-query';

import {
  listNotifications,
  NotificationsApiUnavailableError,
  type NotificationsPage,
  type UserNotification,
} from '@/lib/notifications-api';

// ── Query keys (single source — provider + page caches share them) ─────────

export const notificationsKeys = {
  all: ['me', 'notifications'] as const,
  unreadCount: ['me', 'notifications', 'unread-count'] as const,
  recent: ['me', 'notifications', 'recent'] as const,
  list: ['me', 'notifications', 'list'] as const,
};

/** Bell badge + provider poll cadence (spec §3.1: 60s + focus/nav refetch). */
export const NOTIFICATIONS_POLL_MS = 60_000;
/** How many rows the bell dropdown shows. */
export const RECENT_LIMIT = 10;
/** Full-page fetch size. */
export const PAGE_LIMIT = 20;

// ── Context ─────────────────────────────────────────────────────────────────

export interface NotificationsContextValue {
  /** False once the backend surface feature-detected as missing (sticky). */
  enabled: boolean;
  /** Actionable unread count for the bell badge (0 while loading/disabled). */
  unreadCount: number;
  /** Newest RECENT_LIMIT notifications for the bell dropdown. */
  recent: UserNotification[];
  /** True while the first recent-list fetch is settling. */
  recentLoading: boolean;
  /** True while the realtime socket is live (polling continues regardless). */
  realtimeActive: boolean;
  /** Mark one notification read (optimistic; resyncs on settle). */
  markRead: (id: string) => void;
  /** Mark everything read (optimistic; resyncs on settle). */
  markAllRead: () => void;
  /** Dismiss one notification (optimistic; resyncs on settle). */
  dismiss: (id: string) => void;
}

export const NotificationsContext = createContext<NotificationsContextValue | null>(null);

/** Access notifications state. Throws outside <NotificationsProvider>. */
export function useNotifications(): NotificationsContextValue {
  const ctx = useContext(NotificationsContext);
  if (!ctx) throw new Error('useNotifications must be used within a <NotificationsProvider>');
  return ctx;
}

// ── Full-page infinite list (offset pagination — the backend contract) ─────

export type NotificationsListResult = UseInfiniteQueryResult<InfiniteData<NotificationsPage>, Error>;

/**
 * Infinite offset-paged list for /notifications. `enabled` comes from the
 * provider's feature-detect so a missing backend renders the empty state
 * instead of an error. Unavailability mid-flight degrades to an empty page.
 */
export function useNotificationsList(enabled: boolean): NotificationsListResult {
  return useInfiniteQuery({
    queryKey: notificationsKeys.list,
    enabled,
    retry: false,
    staleTime: 15_000,
    initialPageParam: 0,
    queryFn: async ({ pageParam }): Promise<NotificationsPage> => {
      try {
        return await listNotifications({ limit: PAGE_LIMIT, offset: pageParam });
      } catch (e) {
        if (e instanceof NotificationsApiUnavailableError) {
          return { items: [], pagination: { limit: PAGE_LIMIT, offset: pageParam, total: 0, hasMore: false } };
        }
        throw e;
      }
    },
    getNextPageParam: (last) =>
      last.pagination.hasMore ? last.pagination.offset + last.pagination.limit : undefined,
  });
}

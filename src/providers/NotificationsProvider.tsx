// NotificationsProvider — app-level in-app notifications state (spec §5:
// "NotificationsContext (new, app-level provider next to existing providers):
// unread count + recent list + realtime-socket lifecycle; polling fallback
// internal to the provider").
//
// Mounted ONCE in main.tsx AFTER ClerkProvider + QueryClientProvider (it
// needs both) and inside BrowserRouter (nav-refetch reads useLocation).
// Renders children unconditionally; every query is gated on the signed-in
// state so anonymous visitors cost zero requests.
//
// Delivery layers:
//   1. Polling (always): unread-count + recent list on a 60s interval with
//      refetch-on-focus and refetch-on-navigation. This is the correctness
//      path — realtime only improves freshness.
//   2. Supabase realtime (lazy, feature-detected): src/lib/
//      realtime-notifications.ts opens a per-user INSERT channel; each event
//      bumps the unread cache + prepends the row + invalidates the page
//      list. A missing token endpoint (404/501) or env keeps it off for the
//      session; a dropped socket silently reverts to polling-only.
//
// Feature detect: the FIRST NotificationsApiUnavailableError (routes not
// deployed / SPA-fallback HTML) flips a sticky `disabled` flag — all queries
// stop, the bell renders its quiet empty state, no user-facing error.

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
  dismissNotification,
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  notificationFromDbRow,
  NotificationsApiUnavailableError,
  type UserNotification,
} from '@/lib/notifications-api';
import {
  connectRealtimeNotifications,
  isRealtimeDisabledThisSession,
  type RealtimeNotificationsHandle,
} from '@/lib/realtime-notifications';
import {
  NotificationsContext,
  notificationsKeys,
  NOTIFICATIONS_POLL_MS,
  RECENT_LIMIT,
  type NotificationsContextValue,
} from '@/hooks/useNotifications';

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const { isLoaded, isSignedIn } = useClerkAuth();
  const queryClient = useQueryClient();
  const location = useLocation();

  // Sticky feature-detect (mirrors useBlogDraftPersistence's `disabled`).
  const [disabled, setDisabled] = useState(false);
  const [realtimeActive, setRealtimeActive] = useState(false);
  const markDisabled = useCallback(() => setDisabled(true), []);

  const active = isLoaded && isSignedIn === true && !disabled;

  // ── Polling queries (the correctness path) ────────────────────────────────
  const unreadQuery = useQuery({
    queryKey: notificationsKeys.unreadCount,
    enabled: active,
    retry: false,
    staleTime: 30_000,
    refetchInterval: NOTIFICATIONS_POLL_MS,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      try {
        return await getUnreadCount();
      } catch (e) {
        if (e instanceof NotificationsApiUnavailableError) {
          markDisabled();
          return 0;
        }
        throw e;
      }
    },
  });

  const recentQuery = useQuery({
    queryKey: notificationsKeys.recent,
    enabled: active,
    retry: false,
    staleTime: 30_000,
    refetchInterval: NOTIFICATIONS_POLL_MS,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<UserNotification[]> => {
      try {
        const page = await listNotifications({ limit: RECENT_LIMIT, offset: 0 });
        return page.items;
      } catch (e) {
        if (e instanceof NotificationsApiUnavailableError) {
          markDisabled();
          return [];
        }
        throw e;
      }
    },
  });

  // ── Refetch on navigation (cheap freshness nudge; staleTime bounds it) ────
  const pathname = location.pathname;
  const lastPathRef = useRef(pathname);
  useEffect(() => {
    if (lastPathRef.current === pathname) return;
    lastPathRef.current = pathname;
    if (!active) return;
    void queryClient.invalidateQueries({ queryKey: notificationsKeys.all, refetchType: 'active' });
  }, [active, pathname, queryClient]);

  // ── Realtime channel (freshness-only; lazy supabase-js) ──────────────────
  useEffect(() => {
    if (!active || isRealtimeDisabledThisSession()) return;
    let cancelled = false;
    let handle: RealtimeNotificationsHandle | null = null;

    void connectRealtimeNotifications({
      onInsert: (row) => {
        const parsed = notificationFromDbRow(row);
        if (parsed) {
          queryClient.setQueryData<number>(notificationsKeys.unreadCount, (n) => (n ?? 0) + 1);
          queryClient.setQueryData<UserNotification[]>(notificationsKeys.recent, (prev) =>
            [parsed, ...(prev ?? []).filter((r) => r.id !== parsed.id)].slice(0, RECENT_LIMIT),
          );
        }
        // The paged list resyncs from the server either way.
        void queryClient.invalidateQueries({ queryKey: notificationsKeys.list });
        if (!parsed) void queryClient.invalidateQueries({ queryKey: notificationsKeys.all });
      },
      onDrop: () => {
        if (!cancelled) setRealtimeActive(false);
      },
    }).then((h) => {
      if (cancelled) {
        h?.dispose();
        return;
      }
      handle = h;
      if (h) setRealtimeActive(true);
    });

    return () => {
      cancelled = true;
      handle?.dispose();
      setRealtimeActive(false);
    };
  }, [active, queryClient]);

  // ── Mutations (optimistic; settle → resync) ───────────────────────────────
  const settle = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: notificationsKeys.all, refetchType: 'active' });
  }, [queryClient]);

  const onMutationError = useCallback(
    (e: unknown) => {
      if (e instanceof NotificationsApiUnavailableError) markDisabled();
    },
    [markDisabled],
  );

  const markReadMutation = useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onMutate: (id) => {
      const now = new Date().toISOString();
      let wasUnread = false;
      queryClient.setQueryData<UserNotification[]>(notificationsKeys.recent, (prev) =>
        (prev ?? []).map((r) => {
          if (r.id !== id) return r;
          if (!r.readAt) wasUnread = true;
          return { ...r, readAt: r.readAt ?? now };
        }),
      );
      if (wasUnread) {
        queryClient.setQueryData<number>(notificationsKeys.unreadCount, (n) => Math.max(0, (n ?? 1) - 1));
      }
    },
    onError: onMutationError,
    onSettled: settle,
  });

  const markAllReadMutation = useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onMutate: () => {
      const now = new Date().toISOString();
      queryClient.setQueryData<number>(notificationsKeys.unreadCount, 0);
      queryClient.setQueryData<UserNotification[]>(notificationsKeys.recent, (prev) =>
        (prev ?? []).map((r) => ({ ...r, readAt: r.readAt ?? now })),
      );
    },
    onError: onMutationError,
    onSettled: settle,
  });

  const dismissMutation = useMutation({
    mutationFn: (id: string) => dismissNotification(id),
    onMutate: (id) => {
      let wasUnread = false;
      queryClient.setQueryData<UserNotification[]>(notificationsKeys.recent, (prev) => {
        const target = (prev ?? []).find((r) => r.id === id);
        if (target && !target.readAt) wasUnread = true;
        return (prev ?? []).filter((r) => r.id !== id);
      });
      if (wasUnread) {
        queryClient.setQueryData<number>(notificationsKeys.unreadCount, (n) => Math.max(0, (n ?? 1) - 1));
      }
    },
    onError: onMutationError,
    onSettled: settle,
  });

  const markRead = useCallback((id: string) => markReadMutation.mutate(id), [markReadMutation]);
  const markAllRead = useCallback(() => markAllReadMutation.mutate(), [markAllReadMutation]);
  const dismiss = useCallback((id: string) => dismissMutation.mutate(id), [dismissMutation]);

  const value: NotificationsContextValue = {
    enabled: !disabled,
    unreadCount: disabled ? 0 : (unreadQuery.data ?? 0),
    recent: disabled ? [] : (recentQuery.data ?? []),
    recentLoading: active && recentQuery.isPending,
    realtimeActive,
    markRead,
    markAllRead,
    dismiss,
  };

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

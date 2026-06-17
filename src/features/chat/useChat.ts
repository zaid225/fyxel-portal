// useChat — TanStack Query hooks for the Team-plan chat surface.
//
// Mirrors the portal's query conventions (useComments / useMeProfile): the
// Clerk token is fetched per-call via `useClerkAuth().getToken()` and threaded
// to the shared `api` wrapper; protected reads never retry on 401/403/404 (the
// canonical lib/api.ts contract — a 404 here means "non-Team, hide chat").
//
// Pagination: messages are keyset/newest-first. The infinite query stores
// newest→oldest pages; `getNextPageParam` returns the page's `next_cursor` so
// "load older" pages backward. The UI reverses to render oldest→newest.

import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { ApiError } from '@/lib/api';
import * as chatApi from '@/lib/chatApi';
import type { ChatMessageDTO, MessageAttachmentInput, RoomListItem } from '@/lib/chatApi';

// ── Query keys ──────────────────────────────────────────────────────────────
export const CHAT_QUERY_KEY = ['chat'] as const;
export const chatRoomsQueryKey = () => [...CHAT_QUERY_KEY, 'rooms'] as const;
export const chatRoomQueryKey = (roomId: string) => [...CHAT_QUERY_KEY, 'room', roomId] as const;
export const chatMessagesQueryKey = (roomId: string) =>
  [...CHAT_QUERY_KEY, 'messages', roomId] as const;
export const chatParticipantsQueryKey = (roomId: string) =>
  [...CHAT_QUERY_KEY, 'participants', roomId] as const;

const noAuthRetry = (failureCount: number, error: unknown) =>
  error instanceof ApiError && (error.status === 401 || error.status === 403 || error.status === 404)
    ? false
    : failureCount < 1;

// ── Rooms ─────────────────────────────────────────────────────────────────

export function useChatRooms(opts: { enabled?: boolean } = {}) {
  const { getToken } = useClerkAuth();
  return useQuery<RoomListItem[], ApiError>({
    queryKey: chatRoomsQueryKey(),
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return chatApi.listRooms({ token, signal });
    },
    enabled: opts.enabled ?? true,
    staleTime: 15_000,
    retry: noAuthRetry,
  });
}

export function useCreateRoom() {
  const { getToken } = useClerkAuth();
  const qc = useQueryClient();
  return useMutation<chatApi.RoomDetail, ApiError, { name: string }>({
    mutationFn: async ({ name }) => {
      const token = await getToken();
      return chatApi.createRoom(name, { token });
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: chatRoomsQueryKey() }),
  });
}

export function useRenameRoom(roomId: string) {
  const { getToken } = useClerkAuth();
  const qc = useQueryClient();
  return useMutation<chatApi.RoomDetail, ApiError, { name: string }>({
    mutationFn: async ({ name }) => {
      const token = await getToken();
      return chatApi.renameRoom(roomId, name, { token });
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: chatRoomsQueryKey() });
      void qc.invalidateQueries({ queryKey: chatRoomQueryKey(roomId) });
    },
  });
}

export function useDeleteRoom() {
  const { getToken } = useClerkAuth();
  const qc = useQueryClient();
  return useMutation<void, ApiError, { roomId: string }>({
    mutationFn: async ({ roomId }) => {
      const token = await getToken();
      return chatApi.deleteRoom(roomId, { token });
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: chatRoomsQueryKey() }),
  });
}

export function useChatRoom(roomId: string | null) {
  const { getToken } = useClerkAuth();
  return useQuery<chatApi.RoomDetail, ApiError>({
    queryKey: chatRoomQueryKey(roomId ?? '__none__'),
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return chatApi.getRoom(roomId as string, { token, signal });
    },
    enabled: !!roomId,
    staleTime: 30_000,
    retry: noAuthRetry,
  });
}

export function useChatParticipants(roomId: string | null) {
  const { getToken } = useClerkAuth();
  return useQuery<chatApi.ParticipantListItem[], ApiError>({
    queryKey: chatParticipantsQueryKey(roomId ?? '__none__'),
    queryFn: async ({ signal }) => {
      const token = await getToken();
      return chatApi.listParticipants(roomId as string, { token, signal });
    },
    enabled: !!roomId,
    staleTime: 30_000,
    retry: noAuthRetry,
  });
}

// ── Messages (keyset infinite) ──────────────────────────────────────────────

export function useChatMessages(roomId: string | null) {
  const { getToken } = useClerkAuth();
  return useInfiniteQuery<chatApi.MessagesPage, ApiError>({
    queryKey: chatMessagesQueryKey(roomId ?? '__none__'),
    queryFn: async ({ pageParam, signal }) => {
      const token = await getToken();
      return chatApi.listMessages(
        roomId as string,
        { before: (pageParam as string | null) ?? null, limit: chatApi.CHAT_MESSAGES_PAGE_SIZE },
        { token, signal },
      );
    },
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.next_cursor,
    enabled: !!roomId,
    staleTime: 10_000,
    retry: noAuthRetry,
  });
}

/**
 * Flatten the infinite pages into a single oldest→newest array (for render).
 * Pages arrive newest-first; messages within a page are also newest-first, so
 * we reverse both axes. De-dupes by id (an optimistic message reconciled with
 * its server twin, or a socket-appended message already present in a page).
 */
export function flattenMessages(
  data: InfiniteData<chatApi.MessagesPage> | undefined,
): ChatMessageDTO[] {
  if (!data) return [];
  const seen = new Set<string>();
  const out: ChatMessageDTO[] = [];
  // Iterate pages oldest→newest (last page = oldest), messages oldest→newest.
  for (let p = data.pages.length - 1; p >= 0; p--) {
    const page = data.pages[p]!;
    for (let m = page.messages.length - 1; m >= 0; m--) {
      const msg = page.messages[m]!;
      if (seen.has(msg.id)) continue;
      seen.add(msg.id);
      out.push(msg);
    }
  }
  return out;
}

// ── Message mutations ────────────────────────────────────────────────────────

export function useSendMessage(roomId: string) {
  const { getToken } = useClerkAuth();
  return useMutation<
    ChatMessageDTO,
    ApiError,
    { body: string; attachments?: MessageAttachmentInput[]; idempotencyKey?: string }
  >({
    mutationFn: async ({ body, attachments, idempotencyKey }) => {
      const token = await getToken();
      return chatApi.sendMessage(roomId, { body, attachments }, { token, idempotencyKey });
    },
  });
}

export function useEditMessage() {
  const { getToken } = useClerkAuth();
  return useMutation<ChatMessageDTO, ApiError, { messageId: string; body: string }>({
    mutationFn: async ({ messageId, body }) => {
      const token = await getToken();
      return chatApi.editMessage(messageId, body, { token });
    },
  });
}

export function useDeleteMessage() {
  const { getToken } = useClerkAuth();
  return useMutation<void, ApiError, { messageId: string }>({
    mutationFn: async ({ messageId }) => {
      const token = await getToken();
      return chatApi.deleteMessage(messageId, { token });
    },
  });
}

export function useMarkRead(roomId: string) {
  const { getToken } = useClerkAuth();
  const qc = useQueryClient();
  return useMutation<string, ApiError, { messageId: string }>({
    mutationFn: async ({ messageId }) => {
      const token = await getToken();
      return chatApi.markRead(roomId, messageId, { token });
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: chatRoomsQueryKey() }),
  });
}

// ── Cache helpers — apply WS events to the message + room caches ─────────────

export function useChatCacheWriter(roomId: string) {
  const qc = useQueryClient();

  const upsertMessage = (message: ChatMessageDTO) => {
    qc.setQueryData<InfiniteData<chatApi.MessagesPage>>(chatMessagesQueryKey(roomId), (prev) => {
      if (!prev) return prev;
      // Replace in place if present (edit / reconcile), else prepend to the
      // newest page (index 0).
      let replaced = false;
      const pages = prev.pages.map((page) => {
        const idx = page.messages.findIndex((m) => m.id === message.id);
        if (idx === -1) return page;
        replaced = true;
        const next = page.messages.slice();
        next[idx] = message;
        return { ...page, messages: next };
      });
      if (replaced) return { ...prev, pages };
      const [first, ...rest] = pages;
      if (!first) return prev;
      return { ...prev, pages: [{ ...first, messages: [message, ...first.messages] }, ...rest] };
    });
  };

  const removeMessage = (messageId: string) => {
    qc.setQueryData<InfiniteData<chatApi.MessagesPage>>(chatMessagesQueryKey(roomId), (prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        pages: prev.pages.map((page) => ({
          ...page,
          messages: page.messages.map((m) =>
            m.id === messageId ? { ...m, body: null, deleted_at: new Date().toISOString() } : m,
          ),
        })),
      };
    });
  };

  /** Replace an optimistic temp message (tempId) with the server message. */
  const reconcileOptimistic = (tempId: string, message: ChatMessageDTO) => {
    qc.setQueryData<InfiniteData<chatApi.MessagesPage>>(chatMessagesQueryKey(roomId), (prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        pages: prev.pages.map((page) => ({
          ...page,
          messages: page.messages.map((m) => (m.id === tempId ? message : m)),
        })),
      };
    });
  };

  const removeTemp = (tempId: string) => {
    qc.setQueryData<InfiniteData<chatApi.MessagesPage>>(chatMessagesQueryKey(roomId), (prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        pages: prev.pages.map((page) => ({
          ...page,
          messages: page.messages.filter((m) => m.id !== tempId),
        })),
      };
    });
  };

  const prependOptimistic = (message: ChatMessageDTO) => {
    qc.setQueryData<InfiniteData<chatApi.MessagesPage>>(chatMessagesQueryKey(roomId), (prev) => {
      if (!prev) {
        return {
          pageParams: [null],
          pages: [{ messages: [message], next_cursor: null }],
        } as InfiniteData<chatApi.MessagesPage>;
      }
      const [first, ...rest] = prev.pages;
      if (!first) return prev;
      return { ...prev, pages: [{ ...first, messages: [message, ...first.messages] }, ...rest] };
    });
  };

  return { upsertMessage, removeMessage, reconcileOptimistic, removeTemp, prependOptimistic };
}

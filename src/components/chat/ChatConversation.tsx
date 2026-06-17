// ChatConversation — right pane: header, scrollable message history (load
// older on scroll-up), live updates over the WS, presence + typing, composer,
// optimistic send with server reconcile, and mark-as-read on view.
//
// ACCESSIBILITY:
//   - The message list is a `log` with `aria-live="polite"` so new messages are
//     announced to screen readers.
//   - Scroll-anchoring respects prefers-reduced-motion (instant vs. smooth).
//   - Header presence/typing has a visible + SR-readable status.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Loader2, MoreVertical, Pencil, Trash2, Users } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useMeProfile } from '@/hooks/useMeProfile';
import type { ChatMessageDTO, MessageAttachmentInput } from '@/lib/chatApi';
import {
  flattenMessages,
  useChatCacheWriter,
  useChatMessages,
  useChatParticipants,
  useChatRoom,
  useDeleteMessage,
  useDeleteRoom,
  useEditMessage,
  useMarkRead,
  useRenameRoom,
  useSendMessage,
} from '@/features/chat/useChat';
import { useChatSocket } from '@/features/chat/useChatSocket';
import type { ServerEvent } from '@/features/chat/chat-protocol';
import { displayUserMap } from '@/features/chat/chat-display';
import { ChatMessageItem } from './ChatMessageItem';
import { ChatComposer } from './ChatComposer';

interface ChatConversationProps {
  roomId: string;
  /** Called after the room is deleted so the parent can clear selection. */
  onDeleted: () => void;
}

interface FailedSend {
  tempId: string;
  body: string;
  attachments: MessageAttachmentInput[];
}

export function ChatConversation({ roomId, onDeleted }: ChatConversationProps) {
  const { t, i18n } = useTranslation(['chat']);
  const locale = i18n.language;

  const room = useChatRoom(roomId);
  const participantsQuery = useChatParticipants(roomId);
  const messagesQuery = useChatMessages(roomId);
  const me = useMeProfile();
  const myUserId = me.data?.id ?? null;

  const cache = useChatCacheWriter(roomId);
  const sendMessage = useSendMessage(roomId);
  const editMessage = useEditMessage();
  const deleteMessage = useDeleteMessage();
  const renameRoom = useRenameRoom(roomId);
  const deleteRoom = useDeleteRoom();
  const markRead = useMarkRead(roomId);

  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [typingUserIds, setTypingUserIds] = useState<Set<string>>(new Set());
  const [failedSends, setFailedSends] = useState<FailedSend[]>([]);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);

  const scrollRef = useRef<HTMLDivElement>(null);
  const bottomAnchorRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const lastReadIdRef = useRef<string | null>(null);

  const messages = useMemo(() => flattenMessages(messagesQuery.data), [messagesQuery.data]);
  const participantMap = useMemo(
    () => displayUserMap(participantsQuery.data, t('chat:rooms.no_messages')),
    [participantsQuery.data, t],
  );
  const isOwner = !!room.data && myUserId === room.data.created_by;

  // ── WS event handling ──────────────────────────────────────────────────
  const onEvent = useCallback(
    (event: ServerEvent) => {
      switch (event.type) {
        case 'message.created':
        case 'message.edited':
          cache.upsertMessage(event.message);
          break;
        case 'message.deleted':
          cache.removeMessage(event.messageId);
          break;
        case 'presence':
          setOnlineUserIds(new Set(event.userIds));
          break;
        case 'typing':
          setTypingUserIds((prev) => {
            const next = new Set(prev);
            if (event.isTyping) next.add(event.userId);
            else next.delete(event.userId);
            return next;
          });
          break;
        case 'read':
        case 'ready':
        case 'error':
          break;
      }
    },
    [cache],
  );

  const socket = useChatSocket({ roomId, onEvent });

  // ── Scroll management ────────────────────────────────────────────────────
  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  const scrollToBottom = useCallback(
    (smooth: boolean) => {
      bottomAnchorRef.current?.scrollIntoView({
        behavior: smooth && !reducedMotion ? 'smooth' : 'auto',
      });
    },
    [reducedMotion],
  );

  // Track whether the user is pinned to the bottom (so live appends auto-scroll
  // only when they haven't scrolled up to read history).
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 80;

    // Load older when near the top.
    if (el.scrollTop < 120 && messagesQuery.hasNextPage && !messagesQuery.isFetchingNextPage) {
      const prevHeight = el.scrollHeight;
      void messagesQuery.fetchNextPage().then(() => {
        // Preserve scroll position after older messages prepend.
        requestAnimationFrame(() => {
          const after = scrollRef.current;
          if (after) after.scrollTop = after.scrollHeight - prevHeight;
        });
      });
    }
  }, [messagesQuery]);

  // Initial + live scroll-to-bottom when pinned.
  const lastMessageId = messages[messages.length - 1]?.id;
  useEffect(() => {
    if (stickToBottomRef.current) scrollToBottom(messages.length > 0);
  }, [lastMessageId, scrollToBottom, messages.length]);

  // ── Mark-as-read ──────────────────────────────────────────────────────────
  // Whenever the newest message changes and the user is viewing the bottom,
  // advance the read marker (debounced via id dedupe).
  useEffect(() => {
    if (!lastMessageId || document.visibilityState !== 'visible') return;
    if (!stickToBottomRef.current) return;
    if (lastReadIdRef.current === lastMessageId) return;
    lastReadIdRef.current = lastMessageId;
    markRead.mutate({ messageId: lastMessageId });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastMessageId]);

  // ── Send (optimistic + reconcile) ─────────────────────────────────────────
  const doSend = useCallback(
    (body: string, attachments: MessageAttachmentInput[]) => {
      if (!myUserId) return;
      const tempId = `temp-${crypto.randomUUID()}`;
      const idempotencyKey = crypto.randomUUID();
      const optimistic: ChatMessageDTO = {
        id: tempId,
        room_id: roomId,
        sender_user_id: myUserId,
        body,
        created_at: new Date().toISOString(),
        edited_at: null,
        deleted_at: null,
        attachments: [],
      };
      cache.prependOptimistic(optimistic);
      stickToBottomRef.current = true;

      sendMessage.mutate(
        { body, attachments, idempotencyKey },
        {
          onSuccess: (serverMsg) => {
            // Reconcile temp → server. The WS `message.created` may also arrive;
            // upsert de-dupes by id, and removing the temp avoids a ghost.
            cache.reconcileOptimistic(tempId, serverMsg);
            setFailedSends((prev) => prev.filter((f) => f.tempId !== tempId));
          },
          onError: () => {
            cache.removeTemp(tempId);
            setFailedSends((prev) => [...prev, { tempId, body, attachments }]);
            toast.error(t('chat:message.send_error'));
          },
        },
      );
    },
    [myUserId, roomId, cache, sendMessage, t],
  );

  const handleEdit = useCallback(
    (messageId: string, body: string) => {
      editMessage.mutate(
        { messageId, body },
        {
          onSuccess: (msg) => cache.upsertMessage(msg),
          onError: () => toast.error(t('chat:message.edit_error')),
        },
      );
    },
    [editMessage, cache, t],
  );

  const handleDelete = useCallback(
    (messageId: string) => {
      cache.removeMessage(messageId); // optimistic tombstone
      deleteMessage.mutate(
        { messageId },
        { onError: () => toast.error(t('chat:message.delete_error')) },
      );
    },
    [deleteMessage, cache, t],
  );

  const onlineCount = onlineUserIds.size;
  const typingNames = useMemo(
    () =>
      [...typingUserIds]
        .filter((id) => id !== myUserId)
        .map((id) => participantMap.get(id)?.name)
        .filter((n): n is string => !!n),
    [typingUserIds, myUserId, participantMap],
  );

  const typingLabel =
    typingNames.length === 0
      ? null
      : typingNames.length === 1
        ? t('chat:typing.one', { name: typingNames[0] })
        : typingNames.length === 2
          ? t('chat:typing.two', { name: typingNames[0], other: typingNames[1] })
          : t('chat:typing.many');

  const connectionLabel =
    socket.status === 'open'
      ? onlineCount > 0
        ? t('chat:presence.online', { count: onlineCount })
        : t('chat:presence.live')
      : socket.status === 'connecting'
        ? t('chat:presence.connecting')
        : t('chat:presence.reconnecting');

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="flex h-full min-w-0 flex-col">
      {/* Header */}
      <header className="flex items-center justify-between gap-2 border-b bg-card px-4 py-3">
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold">{room.data?.name ?? <Skeleton className="h-4 w-32" />}</h2>
          <p className="flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
            <span
              className={cn(
                'h-1.5 w-1.5 rounded-full',
                socket.status === 'open' ? 'bg-green-500' : 'bg-muted-foreground/40',
              )}
              aria-hidden="true"
            />
            {connectionLabel}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            {participantsQuery.data?.length ?? 0}
          </span>
          {isOwner && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={t('chat:message.actions_aria')}>
                  <MoreVertical className="h-4 w-4" aria-hidden="true" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onSelect={() => {
                    setRenameValue(room.data?.name ?? '');
                    setRenameOpen(true);
                  }}
                >
                  <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
                  {t('chat:rename.title')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onSelect={() => setDeleteOpen(true)}
                >
                  <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                  {t('chat:delete.title')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </header>

      {/* Message history */}
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto py-2"
        role="log"
        aria-live="polite"
        aria-label={room.data?.name ?? t('chat:page.title')}
        aria-busy={messagesQuery.isLoading}
      >
        {messagesQuery.isLoading ? (
          <div className="space-y-3 px-4 py-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className={cn('h-10', i % 2 ? 'ml-auto w-1/2' : 'w-2/3')} />
            ))}
          </div>
        ) : messagesQuery.isError ? (
          <Alert variant="destructive" className="m-4">
            <AlertTitle>{t('chat:error.messages_title')}</AlertTitle>
            <AlertDescription className="space-y-2">
              <p>{t('chat:error.messages_body')}</p>
              <Button size="sm" variant="outline" onClick={() => void messagesQuery.refetch()}>
                {t('chat:error.retry')}
              </Button>
            </AlertDescription>
          </Alert>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-1 px-6 text-center">
            <p className="text-sm font-medium">{t('chat:empty.conversation_title')}</p>
            <p className="text-sm text-muted-foreground">{t('chat:empty.conversation_body')}</p>
          </div>
        ) : (
          <>
            {messagesQuery.isFetchingNextPage && (
              <div className="flex justify-center py-2">
                <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" aria-hidden="true" />
              </div>
            )}
            {!messagesQuery.hasNextPage && (
              <p className="px-4 py-2 text-center text-xs text-muted-foreground">{t('chat:history.start')}</p>
            )}
            {messages.map((msg) => {
              const failed = failedSends.find((f) => f.tempId === msg.id);
              return (
                <ChatMessageItem
                  key={msg.id}
                  message={msg}
                  isOwn={msg.sender_user_id === myUserId}
                  canDelete={isOwner}
                  sender={participantMap.get(msg.sender_user_id)}
                  locale={locale}
                  pending={msg.id.startsWith('temp-') && !failed}
                  failed={!!failed}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  onRetry={
                    failed
                      ? () => {
                          setFailedSends((prev) => prev.filter((f) => f.tempId !== msg.id));
                          doSend(failed.body, failed.attachments);
                        }
                      : undefined
                  }
                />
              );
            })}
            <div ref={bottomAnchorRef} />
          </>
        )}
      </div>

      {/* Typing indicator — polite live region */}
      <div className="h-5 px-4 text-xs text-muted-foreground" aria-live="polite">
        {typingLabel}
      </div>

      <ChatComposer
        roomId={roomId}
        disabled={!myUserId}
        onSend={doSend}
        onTyping={socket.sendTyping}
      />

      {/* Rename dialog */}
      <AlertDialog open={renameOpen} onOpenChange={setRenameOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('chat:rename.title')}</AlertDialogTitle>
          </AlertDialogHeader>
          <input
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            maxLength={200}
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            aria-label={t('chat:create.name_label')}
            className="w-full rounded-md border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <AlertDialogFooter>
            <AlertDialogCancel>{t('chat:delete.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const name = renameValue.trim();
                if (!name) return;
                renameRoom.mutate(
                  { name },
                  {
                    onSuccess: () => toast.success(t('chat:rename.success')),
                    onError: () => toast.error(t('chat:rename.error')),
                  },
                );
              }}
            >
              {t('chat:rename.submit')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete confirm */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('chat:delete.title')}</AlertDialogTitle>
            <AlertDialogDescription>{t('chat:delete.description')}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('chat:delete.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                deleteRoom.mutate(
                  { roomId },
                  {
                    onSuccess: () => {
                      toast.success(t('chat:delete.success'));
                      onDeleted();
                    },
                    onError: () => toast.error(t('chat:delete.error')),
                  },
                );
              }}
            >
              {t('chat:delete.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

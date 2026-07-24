// /chat — Team-plan real-time chat surface (T-154).
//
// Layout: a two-pane master/detail. The room list (left) drives selection;
// the conversation (right) renders the selected room. On mobile, the list and
// conversation swap (selecting a room shows the conversation; a back affordance
// returns to the list).
//
// GATING (T-156 contract): chat is Team-plan-only and the backend 404s every
// chat path for non-Team callers (existence-hiding, NOT 403). So:
//   - The nav link only renders for Team users (useChatGate over /api/me).
//   - This page belt-and-suspenders: while `/api/me` resolves we show a
//     spinner; once resolved, a non-Team user (or a 404 on GET /api/chat/rooms)
//     is sent to /not-found — the SAME surface as any unknown route, never an
//     upgrade wall.
//
// Routes: `/chat` (no selection) and `/chat/:roomId` (deep-linkable). The
// selected room is the URL param so a conversation is shareable/back-button-
// friendly.

import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Loader2, ArrowLeft } from 'lucide-react';
import { ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { useChatGate } from '@/features/chat/useChatGate';
import { useChatRooms } from '@/features/chat/useChat';
import { ChatRoomList } from '@/components/chat/ChatRoomList';
import { ChatConversation } from '@/components/chat/ChatConversation';
import { CreateRoomDialog } from '@/components/chat/CreateRoomDialog';

export default function ChatPage() {
  const { t } = useTranslation(['chat']);
  const { roomId } = useParams<{ roomId?: string }>();
  const navigate = useNavigate();
  const gate = useChatGate();
  const [createOpen, setCreateOpen] = useState(false);

  // Only fetch rooms once the gate allows it (avoids firing a request that
  // would 404 for non-Team users).
  const roomsQuery = useChatRooms({ enabled: gate.canUseChat });

  // "Not available" signals from the backend — treat identically to the gate
  // denying access (bounce to not-found rather than surface a raw error):
  //   - 404: plan-gated existence-hiding (non-Team).
  //   - ORG_REQUIRED: chat needs an active organization, which the single-user
  //     MVP has none of. Belt-and-suspenders in case a rooms request still fires.
  const gated404 =
    roomsQuery.error instanceof ApiError &&
    (roomsQuery.error.status === 404 || roomsQuery.error.code === 'ORG_REQUIRED');

  const rooms = roomsQuery.data ?? [];
  const selectedRoomId = roomId ?? null;

  // If the deep-linked room isn't in the list (deleted / not a participant),
  // clear the selection back to the list root.
  useEffect(() => {
    if (!roomsQuery.isSuccess || !selectedRoomId) return;
    if (!rooms.some((r) => r.id === selectedRoomId)) navigate('/chat', { replace: true });
  }, [roomsQuery.isSuccess, selectedRoomId, rooms, navigate]);

  // Still resolving plan → spinner (avoid a flash of the deny surface).
  if (!gate.isResolved) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
      </div>
    );
  }

  // Non-Team (or backend 404) → indistinguishable from an unknown route.
  if (!gate.canUseChat || gated404) {
    return <Navigate to="/not-found" replace />;
  }

  const handleSelect = (id: string) => navigate(`/chat/${id}`);

  return (
    <div className="mx-auto flex h-[calc(100vh-var(--header-height,3.5rem)-1px)] w-full max-w-6xl overflow-hidden rounded-none border-x bg-background sm:h-[calc(100vh-4rem)]">
      {/* Room list — full width on mobile when nothing selected; fixed rail on desktop. */}
      <div
        className={
          selectedRoomId
            ? 'hidden w-72 shrink-0 md:flex md:flex-col'
            : 'flex w-full flex-col md:w-72 md:shrink-0'
        }
      >
        <ChatRoomList
          rooms={rooms}
          selectedRoomId={selectedRoomId}
          isLoading={roomsQuery.isLoading}
          isError={roomsQuery.isError && !gated404}
          onSelect={handleSelect}
          onCreate={() => setCreateOpen(true)}
          onRetry={() => void roomsQuery.refetch()}
        />
      </div>

      {/* Conversation pane */}
      <div className={selectedRoomId ? 'flex min-w-0 flex-1 flex-col' : 'hidden flex-1 md:flex'}>
        {selectedRoomId ? (
          <>
            {/* Mobile back-to-list affordance */}
            <div className="flex items-center border-b bg-card px-2 py-1.5 md:hidden">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => navigate('/chat')}
                aria-label={t('chat:rooms.heading')}
              >
                <ArrowLeft className="mr-1 h-4 w-4" aria-hidden="true" />
                {t('chat:rooms.heading')}
              </Button>
            </div>
            <div className="min-h-0 flex-1">
              <ChatConversation
                key={selectedRoomId}
                roomId={selectedRoomId}
                onDeleted={() => navigate('/chat', { replace: true })}
              />
            </div>
          </>
        ) : (
          <div className="hidden flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground md:flex">
            {t('chat:rooms.select_prompt')}
          </div>
        )}
      </div>

      <CreateRoomDialog open={createOpen} onOpenChange={setCreateOpen} onCreated={handleSelect} />
    </div>
  );
}

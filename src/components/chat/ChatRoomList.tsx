// ChatRoomList — left pane of the chat surface: searchable room list with
// unread badges + a create-room CTA. Room names are rendered as plain text
// (React escapes them) — never raw HTML. Handles loading / empty / error.

import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageSquarePlus, Search } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import type { RoomListItem } from '@/lib/chatApi';

interface ChatRoomListProps {
  rooms: RoomListItem[];
  selectedRoomId: string | null;
  isLoading: boolean;
  isError: boolean;
  onSelect: (roomId: string) => void;
  onCreate: () => void;
  onRetry: () => void;
}

export function ChatRoomList({
  rooms,
  selectedRoomId,
  isLoading,
  isError,
  onSelect,
  onCreate,
  onRetry,
}: ChatRoomListProps) {
  const { t } = useTranslation(['chat']);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rooms;
    return rooms.filter((r) => r.name.toLowerCase().includes(q));
  }, [rooms, query]);

  return (
    <div className="flex h-full flex-col border-r bg-card">
      <div className="flex items-center justify-between gap-2 border-b p-3">
        <h2 className="text-sm font-semibold">{t('chat:rooms.heading')}</h2>
        <Button size="sm" variant="ghost" onClick={onCreate} aria-label={t('chat:rooms.new')}>
          <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>

      <div className="p-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('chat:rooms.search_placeholder')}
            className="pl-8"
            aria-label={t('chat:rooms.search_placeholder')}
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-2" aria-busy={isLoading}>
        {isLoading ? (
          <ul className="space-y-1" aria-hidden="true">
            {Array.from({ length: 6 }).map((_, i) => (
              <li key={i} className="px-2 py-2">
                <Skeleton className="h-4 w-3/4" />
              </li>
            ))}
          </ul>
        ) : isError ? (
          <Alert variant="destructive" className="m-2">
            <AlertTitle>{t('chat:error.rooms_title')}</AlertTitle>
            <AlertDescription className="space-y-2">
              <p>{t('chat:error.rooms_body')}</p>
              <Button size="sm" variant="outline" onClick={onRetry}>
                {t('chat:error.retry')}
              </Button>
            </AlertDescription>
          </Alert>
        ) : rooms.length === 0 ? (
          <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
            <p className="text-sm font-medium">{t('chat:rooms.empty_title')}</p>
            <p className="text-sm text-muted-foreground">{t('chat:rooms.empty_body')}</p>
            <Button size="sm" onClick={onCreate}>
              {t('chat:rooms.empty_cta')}
            </Button>
          </div>
        ) : (
          <ul className="space-y-0.5" aria-label={t('chat:rooms.list_aria')}>
            {filtered.map((room) => {
              const active = room.id === selectedRoomId;
              return (
                <li key={room.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(room.id)}
                    aria-current={active ? 'true' : undefined}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      active ? 'bg-accent text-accent-foreground' : 'hover:bg-accent/50',
                    )}
                  >
                    <span className="flex-1 truncate font-medium">{room.name}</span>
                    {room.unread_count > 0 && (
                      <Badge
                        variant="default"
                        className="h-5 min-w-5 justify-center rounded-full px-1.5 text-xs"
                        aria-label={t('chat:rooms.unread', { count: room.unread_count })}
                      >
                        {room.unread_count > 99 ? '99+' : room.unread_count}
                      </Badge>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

// ChatMessageItem — a single message bubble.
//
// SAFETY: `body` is rendered as PLAIN TEXT (React escapes it) — never as HTML.
// Tombstones (deleted_at set / body null) render a neutral placeholder.
// Own messages get edit/delete affordances; the room owner can delete any.
// Attachments render as download chips (the backend mints a short-lived
// `download_url`).

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MoreHorizontal, Paperclip, Pencil, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { ChatMessageDTO } from '@/lib/chatApi';
import { CHAT_MESSAGE_MAX_LEN } from '@/lib/chatApi';
import { formatBytes, formatTime, type DisplayUser } from '@/features/chat/chat-display';

interface ChatMessageItemProps {
  message: ChatMessageDTO;
  isOwn: boolean;
  canDelete: boolean;
  sender: DisplayUser | undefined;
  locale: string;
  /** Optimistic-send states surfaced on the bubble. */
  pending?: boolean;
  failed?: boolean;
  onEdit: (messageId: string, body: string) => void;
  onDelete: (messageId: string) => void;
  onRetry?: () => void;
}

export function ChatMessageItem({
  message,
  isOwn,
  canDelete,
  sender,
  locale,
  pending,
  failed,
  onEdit,
  onDelete,
  onRetry,
}: ChatMessageItemProps) {
  const { t } = useTranslation(['chat']);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.body ?? '');

  const isDeleted = message.deleted_at !== null || message.body === null;
  const name = isOwn ? t('chat:message.you') : (sender?.name ?? t('chat:rooms.no_messages'));
  const initials = sender?.initials ?? '?';

  const saveEdit = () => {
    const next = draft.trim();
    if (next && next !== message.body) onEdit(message.id, next);
    setEditing(false);
  };

  return (
    <div className={cn('group flex gap-2.5 px-4 py-1.5', isOwn && 'flex-row-reverse')}>
      <Avatar className="mt-0.5 h-8 w-8 shrink-0">
        <AvatarFallback className="text-xs">{initials}</AvatarFallback>
      </Avatar>

      <div className={cn('flex min-w-0 max-w-[78%] flex-col', isOwn && 'items-end')}>
        <div className={cn('flex items-baseline gap-2', isOwn && 'flex-row-reverse')}>
          <span className="text-xs font-medium">{name}</span>
          <time dateTime={message.created_at} className="text-[11px] text-muted-foreground">
            {formatTime(message.created_at, locale)}
          </time>
          {message.edited_at && !isDeleted && (
            <span className="text-[11px] text-muted-foreground">{t('chat:message.edited')}</span>
          )}
        </div>

        {editing ? (
          <div className="mt-1 w-full min-w-[16rem] space-y-1.5">
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={CHAT_MESSAGE_MAX_LEN}
              rows={2}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  saveEdit();
                } else if (e.key === 'Escape') {
                  setEditing(false);
                  setDraft(message.body ?? '');
                }
              }}
            />
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" onClick={() => { setEditing(false); setDraft(message.body ?? ''); }}>
                {t('chat:message.edit_cancel')}
              </Button>
              <Button size="sm" onClick={saveEdit}>
                {t('chat:message.edit_save')}
              </Button>
            </div>
          </div>
        ) : (
          <div
            className={cn(
              'mt-1 rounded-2xl px-3 py-2 text-sm',
              isOwn ? 'bg-primary text-primary-foreground' : 'bg-muted',
              pending && 'opacity-60',
              failed && 'border border-destructive',
            )}
          >
            {isDeleted ? (
              <span className="italic text-muted-foreground">{t('chat:message.deleted')}</span>
            ) : (
              // Plain text — React escapes; whitespace preserved. Never HTML.
              <span className="whitespace-pre-wrap break-words">{message.body}</span>
            )}

            {!isDeleted && message.attachments.length > 0 && (
              <ul className="mt-2 space-y-1">
                {message.attachments.map((att) => {
                  const size = formatBytes(att.size_bytes);
                  return (
                    <li key={att.id}>
                      <a
                        href={att.download_url ?? '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={cn(
                          'flex items-center gap-1.5 rounded-md px-2 py-1 text-xs underline-offset-2 hover:underline',
                          isOwn ? 'bg-primary-foreground/15' : 'bg-background',
                          !att.download_url && 'pointer-events-none opacity-60',
                        )}
                        aria-label={t('chat:attachment.download', { filename: att.filename })}
                      >
                        <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{att.filename}</span>
                        <span className="shrink-0 opacity-70">
                          {size.value} {size.unit}
                        </span>
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {failed && (
          <button
            type="button"
            onClick={onRetry}
            className="mt-1 text-[11px] text-destructive underline-offset-2 hover:underline"
          >
            {t('chat:message.send_error')}
          </button>
        )}
        {pending && !failed && (
          <span className="mt-1 text-[11px] text-muted-foreground">{t('chat:message.sending')}</span>
        )}
      </div>

      {/* Action menu — own messages can edit; sender or owner can delete. */}
      {!isDeleted && !editing && !pending && (isOwn || canDelete) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="icon"
              variant="ghost"
              className="h-7 w-7 self-start opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100"
              aria-label={t('chat:message.actions_aria')}
            >
              <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align={isOwn ? 'start' : 'end'}>
            {isOwn && (
              <DropdownMenuItem onSelect={() => { setDraft(message.body ?? ''); setEditing(true); }}>
                <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
                {t('chat:message.edit')}
              </DropdownMenuItem>
            )}
            {(isOwn || canDelete) && (
              <DropdownMenuItem
                className="text-destructive focus:text-destructive"
                onSelect={() => onDelete(message.id)}
              >
                <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                {t('chat:message.delete')}
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}

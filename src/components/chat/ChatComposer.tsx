// ChatComposer — message input with attachments + typing emission.
//
// - Enter sends; Shift+Enter inserts a newline.
// - Files go through useChatUpload (presign → PUT → descriptor); send is
//   blocked while any attachment is still uploading.
// - Typing: emits typing.start on first keystroke, typing.stop after a debounce
//   of inactivity and on send/blur (the room DO broadcasts it to peers).

import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Paperclip, SendHorizontal, X } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { useChatUpload } from '@/features/chat/useChatUpload';
import { CHAT_MESSAGE_MAX_LEN, type MessageAttachmentInput } from '@/lib/chatApi';
import { formatBytes } from '@/features/chat/chat-display';

const TYPING_STOP_DELAY_MS = 2500;

interface ChatComposerProps {
  roomId: string;
  disabled?: boolean;
  onSend: (body: string, attachments: MessageAttachmentInput[]) => void;
  onTyping: (isTyping: boolean) => void;
}

export function ChatComposer({ roomId, disabled, onSend, onTyping }: ChatComposerProps) {
  const { t } = useTranslation(['chat']);
  const [value, setValue] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const typingActiveRef = useRef(false);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const upload = useChatUpload(roomId);

  const stopTyping = useCallback(() => {
    if (typingTimerRef.current) {
      clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (typingActiveRef.current) {
      typingActiveRef.current = false;
      onTyping(false);
    }
  }, [onTyping]);

  const pokeTyping = useCallback(() => {
    if (!typingActiveRef.current) {
      typingActiveRef.current = true;
      onTyping(true);
    }
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(stopTyping, TYPING_STOP_DELAY_MS);
  }, [onTyping, stopTyping]);

  useEffect(() => () => stopTyping(), [stopTyping]);

  const trimmed = value.trim();
  const canSend =
    !disabled && (trimmed.length > 0 || upload.readyDescriptors.length > 0) && !upload.isUploading;

  const handleSend = () => {
    if (!canSend) return;
    if (trimmed.length > CHAT_MESSAGE_MAX_LEN) {
      toast.error(t('chat:composer.too_long', { max: CHAT_MESSAGE_MAX_LEN }));
      return;
    }
    onSend(trimmed, upload.readyDescriptors);
    setValue('');
    upload.reset();
    stopTyping();
  };

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    void upload.addFiles(Array.from(files)).then((errorCodes) => {
      // Surface the most actionable upload failure (e.g. NOT_IMPLEMENTED →
      // "coming soon"). Per-chip errors are still shown inline below.
      if (errorCodes.includes('NOT_IMPLEMENTED')) {
        toast.error(t('chat:composer.attachment_unavailable'));
      } else if (errorCodes.includes('CHAT_ATTACHMENT_TOO_LARGE')) {
        toast.error(t('chat:composer.attachment_too_large', { max: '25 MB' }));
      } else if (errorCodes.length > 0) {
        toast.error(t('chat:composer.attachment_error'));
      }
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="border-t bg-card p-3">
      {upload.attachments.length > 0 && (
        <ul className="mb-2 flex flex-wrap gap-2">
          {upload.attachments.map((att) => {
            const size = formatBytes(att.file.size);
            const isError = att.status === 'error';
            return (
              <li
                key={att.tempId}
                className={cn(
                  'flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs',
                  isError && 'border-destructive text-destructive',
                )}
              >
                <Paperclip className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="max-w-[12rem] truncate">{att.file.name}</span>
                <span className="opacity-70">
                  {size.value} {size.unit}
                </span>
                {att.status === 'uploading' && (
                  <span className="opacity-70">{t('chat:composer.uploading')}</span>
                )}
                {isError && (
                  <span>
                    {att.errorCode === 'CHAT_ATTACHMENT_TOO_LARGE'
                      ? t('chat:composer.attachment_too_large', { max: '25 MB' })
                      : att.errorCode === 'NOT_IMPLEMENTED'
                        ? t('chat:composer.attachment_unavailable')
                        : t('chat:composer.attachment_error')}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => upload.remove(att.tempId)}
                  aria-label={t('chat:composer.remove_attachment')}
                  className="ml-0.5 rounded-full p-0.5 hover:bg-accent"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex items-end gap-2">
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="sr-only"
          onChange={(e) => handleFiles(e.target.files)}
          aria-hidden="true"
          tabIndex={-1}
        />
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="shrink-0"
          disabled={disabled}
          onClick={() => fileInputRef.current?.click()}
          aria-label={t('chat:composer.attach_aria')}
        >
          <Paperclip className="h-5 w-5" aria-hidden="true" />
        </Button>

        <Textarea
          value={value}
          disabled={disabled}
          onChange={(e) => {
            setValue(e.target.value);
            if (e.target.value) pokeTyping();
            else stopTyping();
          }}
          onBlur={stopTyping}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          rows={1}
          maxLength={CHAT_MESSAGE_MAX_LEN}
          placeholder={t('chat:composer.placeholder')}
          aria-label={t('chat:composer.placeholder')}
          className="max-h-40 min-h-[2.5rem] resize-none"
        />

        <Button
          type="button"
          size="icon"
          className="shrink-0"
          disabled={!canSend}
          onClick={handleSend}
          aria-label={t('chat:composer.send_aria')}
        >
          <SendHorizontal className="h-5 w-5" aria-hidden="true" />
        </Button>
      </div>
      <p className="mt-1 px-1 text-[11px] text-muted-foreground">{t('chat:composer.shortcut_hint')}</p>
    </div>
  );
}

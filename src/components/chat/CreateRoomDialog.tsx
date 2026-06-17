// CreateRoomDialog — modal for creating a new chat room (Team-plan).
//
// Minimal-friction: one required field (name). Defers participant management
// to the room view (matching the backend, which lets the owner add members
// after creation). On success, the parent navigates to the new room.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCreateRoom } from '@/features/chat/useChat';

interface CreateRoomDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (roomId: string) => void;
}

export function CreateRoomDialog({ open, onOpenChange, onCreated }: CreateRoomDialogProps) {
  const { t } = useTranslation(['chat']);
  const [name, setName] = useState('');
  const createRoom = useCreateRoom();

  const trimmed = name.trim();
  const canSubmit = trimmed.length > 0 && !createRoom.isPending;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    createRoom.mutate(
      { name: trimmed },
      {
        onSuccess: (room) => {
          toast.success(t('chat:create.success'));
          setName('');
          onOpenChange(false);
          onCreated(room.id);
        },
        onError: () => toast.error(t('chat:create.error')),
      },
    );
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setName('');
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle>{t('chat:create.title')}</DialogTitle>
            <DialogDescription>{t('chat:create.description')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-4">
            <Label htmlFor="chat-room-name">{t('chat:create.name_label')}</Label>
            <Input
              id="chat-room-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('chat:create.name_placeholder')}
              maxLength={200}
              autoFocus
              autoComplete="off"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('chat:create.cancel')}
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {t('chat:create.submit')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

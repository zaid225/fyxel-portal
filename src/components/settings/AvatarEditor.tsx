// AvatarEditor (PRD-10 §6.2 — avatar section).
//
// Browser-direct avatar upload/remove via Clerk's `user.setProfileImage()`,
// the same pattern PasswordChangeForm uses for `user.updatePassword()`. We do
// NOT route this through nexvert-backend: there is no backend image endpoint,
// and Clerk explicitly recommends the frontend method to avoid the harsher
// backend-SDK rate limit. The tradeoff (no audit_logs row for an avatar
// change) matches how password change already behaves in this repo.
//
// Flow:
//   - Renders the current avatar (Clerk `user.imageUrl` / `hasImage`) read via
//     useUser() — the same source the topbar reads, so updates here reflect
//     in the header after `user.reload()`.
//   - "Change photo" → hidden file input → client validation (type + ≤5 MB)
//     → optimistic blob preview → `setProfileImage({ file })` → reload + toast.
//   - "Remove photo" (only when `hasImage`) → confirm dialog →
//     `setProfileImage({ file: null })` → reload + toast.
//
// On success it invalidates the ['me'] query subtree so /api/me-backed
// surfaces (which read imageUrl live from Clerk server-side) refetch.

import { useEffect, useRef, useState } from 'react';
import { useUser } from '@clerk/clerk-react';
import { useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Loader2, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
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
import { UserAvatar } from '@/components/avatar/UserAvatar';
import { useAnnounce } from '@/lib/accessibility';
import { parseClerkError } from '@/lib/clerk-errors';
import { ME_QUERY_KEY } from '@/hooks/usePermissions';
import {
  AVATAR_ACCEPT_ATTR,
  AVATAR_MAX_LABEL,
  validateAvatarFile,
} from '@/lib/avatar';

export function AvatarEditor() {
  const { isLoaded, user } = useUser();
  const { announce } = useAnnounce();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState<null | 'upload' | 'remove'>(null);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  // Object-URL preview shown optimistically while an upload is in flight.
  const [preview, setPreview] = useState<string | null>(null);

  const { t } = useTranslation('profile');

  // Revoke any object URL we created when it changes or on unmount — avoids
  // leaking blob: URLs across repeated uploads.
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  if (!isLoaded) {
    return (
      <div className="flex items-center gap-4" data-testid="avatar-editor-loading">
        <Skeleton className="h-16 w-16 rounded-full" />
        <div className="space-y-2">
          <Skeleton className="h-9 w-32" />
          <Skeleton className="h-3 w-40" />
        </div>
      </div>
    );
  }

  // Mid-logout — the page lives under ProtectedRoute, so a null user means
  // Clerk is tearing down. Render nothing rather than a broken control.
  if (!user) return null;

  const displayName =
    user.fullName ?? user.firstName ?? user.primaryEmailAddress?.emailAddress ?? null;
  const email = user.primaryEmailAddress?.emailAddress ?? null;
  const currentSrc = preview ?? user.imageUrl ?? null;

  const onPickFile = () => fileInputRef.current?.click();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset the input value so picking the same file again re-fires change.
    e.target.value = '';
    if (!file) return;

    const validationError = validateAvatarFile(file);
    if (validationError === 'invalid_type') {
      toast.error(t('toasts.avatar_invalid_type'));
      return;
    }
    if (validationError === 'too_large') {
      toast.error(t('toasts.avatar_too_large', { max: AVATAR_MAX_LABEL }));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    setPreview(objectUrl);
    setBusy('upload');
    try {
      await user.setProfileImage({ file });
      // Pull Clerk's canonical imageUrl into the reactive user object so the
      // topbar avatar updates without a page reload.
      await user.reload();
      void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
      toast.success(t('toasts.avatar_updated'));
      announce(t('toasts.avatar_updated'), 'polite');
    } catch (err) {
      const parsed = parseClerkError(err, t('toasts.avatar_failed'));
      toast.error(parsed.message);
    } finally {
      // Drop the optimistic preview — the real imageUrl now drives the avatar.
      setPreview(null);
      setBusy(null);
    }
  };

  const handleRemove = async () => {
    setConfirmRemoveOpen(false);
    setBusy('remove');
    try {
      await user.setProfileImage({ file: null });
      await user.reload();
      void queryClient.invalidateQueries({ queryKey: ME_QUERY_KEY });
      toast.success(t('toasts.avatar_removed'));
      announce(t('toasts.avatar_removed'), 'polite');
    } catch (err) {
      const parsed = parseClerkError(err, t('toasts.avatar_failed'));
      toast.error(parsed.message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex items-center gap-4" data-testid="avatar-editor">
      <UserAvatar size="xl" src={currentSrc} name={displayName} email={email} />

      <div className="space-y-2">
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept={AVATAR_ACCEPT_ATTR}
            className="sr-only"
            onChange={handleFileChange}
            data-testid="avatar-file-input"
            aria-hidden="true"
            tabIndex={-1}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onPickFile}
            disabled={busy !== null}
            data-testid="avatar-change-button"
          >
            {busy === 'upload' ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                {t('avatar.uploading')}
              </>
            ) : (
              <>
                <Upload className="mr-2 h-4 w-4" aria-hidden="true" />
                {t('avatar.change')}
              </>
            )}
          </Button>

          {user.hasImage && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setConfirmRemoveOpen(true)}
              disabled={busy !== null}
              data-testid="avatar-remove-button"
            >
              {busy === 'remove' ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  {t('avatar.removing')}
                </>
              ) : (
                <>
                  <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                  {t('avatar.remove')}
                </>
              )}
            </Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          {t('avatar.constraints', { max: AVATAR_MAX_LABEL })}
        </p>
      </div>

      <AlertDialog open={confirmRemoveOpen} onOpenChange={setConfirmRemoveOpen}>
        <AlertDialogContent data-testid="avatar-remove-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('avatar.confirm_remove_title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('avatar.confirm_remove_body')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('avatar.confirm_remove_cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleRemove}
              data-testid="avatar-remove-confirm-button"
            >
              {t('avatar.confirm_remove_confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

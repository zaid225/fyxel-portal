// GuestCommentDialog (Track C2) — signed-out comment composer.
//
// Collects display name + email + comment with RHF + Zod inline validation
// (repo form stack). Email is used only for reply notifications and is never
// shown publicly (copy says so). A hidden honeypot `website` field + an
// optional Cloudflare Turnstile widget (rendered only when the site key is
// configured) gate bots; both fail open when unconfigured. Posts via the guest
// branch of usePostBlogComment. Backend rejections render via t('errors.<CODE>').

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';

import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { usePostBlogComment } from './useBlogEngagement';
import { BlogEngagementError } from './blog-engagement-api';
import { Turnstile, TURNSTILE_ENABLED } from './Turnstile';

/** Mirror the tool-comment bounds so guests see inline feedback, not a 400. */
export const GUEST_BODY_MIN = 5;
export const GUEST_BODY_MAX = 2000;
export const GUEST_NAME_MAX = 60;

// Validation messages are stable i18n key suffixes, resolved by the field
// renderer via t(`comments.guest.validation.<suffix>`).
const guestSchema = z.object({
  guestName: z.string().trim().min(1, 'name_required').max(GUEST_NAME_MAX, 'name_too_long'),
  guestEmail: z.string().trim().email('email_invalid'),
  body: z.string().trim().min(GUEST_BODY_MIN, 'comment_min').max(GUEST_BODY_MAX, 'comment_max'),
});
type GuestFormData = z.infer<typeof guestSchema>;

interface GuestCommentDialogProps {
  open: boolean;
  onOpenChange: (next: boolean) => void;
  slug: string;
  onPosted?: () => void;
  /** When set, the guest post is threaded as a one-level reply to this comment. */
  parentId?: string | null;
}

export function GuestCommentDialog({ open, onOpenChange, slug, onPosted, parentId }: GuestCommentDialogProps) {
  const { t } = useTranslation(['blog-community', 'errors']);
  const post = usePostBlogComment(slug);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);

  const form = useForm<GuestFormData>({
    resolver: zodResolver(guestSchema),
    defaultValues: { guestName: '', guestEmail: '', body: '' },
  });
  const { errors } = form.formState;

  const validationMessage = (suffix: string | undefined, vars?: Record<string, unknown>): string | null => {
    if (!suffix) return null;
    return t(`blog-community:comments.guest.validation.${suffix}`, {
      ...vars,
      defaultValue: suffix,
    });
  };

  function resetAndClose(next: boolean) {
    if (!next) {
      form.reset();
      setTurnstileToken(null);
      post.reset();
    }
    onOpenChange(next);
  }

  const needsTurnstile = TURNSTILE_ENABLED && !turnstileToken;

  const onSubmit = (data: GuestFormData) => {
    post.mutate(
      {
        body: data.body.trim(),
        guestName: data.guestName.trim(),
        guestEmail: data.guestEmail.trim(),
        website: '',
        turnstileToken,
        ...(parentId ? { parentId } : {}),
      },
      {
        onSuccess: () => {
          toast.success(t('blog-community:comments.composer.success', { defaultValue: 'Comment posted.' }));
          onPosted?.();
          resetAndClose(false);
        },
        onError: (err) => {
          const code = err instanceof BlogEngagementError ? err.code : 'UNKNOWN';
          toast.error(
            t(`errors:${code}`, {
              defaultValue: t('blog-community:comments.composer.error', {
                defaultValue: "Couldn't post your comment — please try again.",
              }),
            }),
          );
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={resetAndClose}>
      <DialogContent className="sm:max-w-[480px]" data-testid="guest-comment-dialog">
        <DialogHeader>
          <DialogTitle>{t('blog-community:comments.guest.title', { defaultValue: 'Comment as a guest' })}</DialogTitle>
          <DialogDescription>
            {t('blog-community:comments.guest.description', {
              defaultValue: 'Your email is only used to notify you of replies — it is never shown publicly.',
            })}
          </DialogDescription>
        </DialogHeader>

        <form className="space-y-3" onSubmit={form.handleSubmit(onSubmit)} noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="guest-name">
              {t('blog-community:comments.guest.name_label', { defaultValue: 'Display name' })}
            </Label>
            <Input
              id="guest-name"
              data-testid="guest-comment-name"
              maxLength={GUEST_NAME_MAX}
              autoComplete="name"
              placeholder={t('blog-community:comments.guest.name_placeholder', { defaultValue: 'e.g. Alex' })}
              aria-invalid={Boolean(errors.guestName)}
              {...form.register('guestName')}
            />
            {errors.guestName ? (
              <p className="text-xs font-medium text-destructive" role="alert" data-testid="guest-comment-name-error">
                {validationMessage(errors.guestName.message, { max: GUEST_NAME_MAX })}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="guest-email">
              {t('blog-community:comments.guest.email_label', { defaultValue: 'Email' })}
            </Label>
            <Input
              id="guest-email"
              data-testid="guest-comment-email"
              type="email"
              autoComplete="email"
              placeholder={t('blog-community:comments.guest.email_placeholder', { defaultValue: 'you@example.com' })}
              aria-invalid={Boolean(errors.guestEmail)}
              {...form.register('guestEmail')}
            />
            {errors.guestEmail ? (
              <p className="text-xs font-medium text-destructive" role="alert" data-testid="guest-comment-email-error">
                {validationMessage(errors.guestEmail.message)}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="guest-body">
              {t('blog-community:comments.guest.comment_label', { defaultValue: 'Comment' })}
            </Label>
            <Textarea
              id="guest-body"
              data-testid="guest-comment-body"
              rows={4}
              maxLength={GUEST_BODY_MAX}
              placeholder={t('blog-community:comments.guest.comment_placeholder', { defaultValue: 'Share your thoughts…' })}
              aria-invalid={Boolean(errors.body)}
              {...form.register('body')}
            />
            {errors.body ? (
              <p className="text-xs font-medium text-destructive" role="alert" data-testid="guest-comment-body-error">
                {validationMessage(errors.body.message, { min: GUEST_BODY_MIN, max: GUEST_BODY_MAX })}
              </p>
            ) : null}
          </div>

          {/* The anti-spam honeypot (`website`) is sent empty by the API layer;
              a filled value can only come from a bot filling every field. */}
          {TURNSTILE_ENABLED ? (
            <Turnstile
              onToken={setTurnstileToken}
              ariaLabel={t('blog-community:turnstile.label', { defaultValue: "Verifying you're human" })}
            />
          ) : null}

          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => resetAndClose(false)} disabled={post.isPending}>
              {t('blog-community:comments.guest.cancel', { defaultValue: 'Cancel' })}
            </Button>
            <Button
              type="submit"
              disabled={post.isPending || needsTurnstile}
              className="gap-2"
              data-testid="guest-comment-submit"
            >
              {post.isPending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {post.isPending
                ? t('blog-community:comments.guest.submitting', { defaultValue: 'Posting…' })
                : t('blog-community:comments.guest.submit', { defaultValue: 'Post comment' })}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

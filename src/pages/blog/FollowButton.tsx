// <FollowButton username> — the reusable follow/unfollow control used on the
// author page header, the reader byline, and anywhere an author is surfaced.
//
// Behavior:
//   • Anonymous click → the app's OWN /login page (deep-link preserved via
//     useAuthLinks), matching the reader's members/teaser gate. Never the
//     built-in Clerk modal (product decision 2026-07-20).
//   • Signed-in → optimistic toggle via useFollow (shared cache, rollback on
//     error + a single error toast).
//   • Following state reads "Following" (Check) and reveals "Unfollow" on
//     hover/focus so the destructive action is discoverable without a menu.
//   • Missing backend (feature-detected) → the button renders nothing.

import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Check, Loader2, UserMinus, UserPlus } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { useAuthLinks } from '@/hooks/useAuthLinks';
import { cn } from '@/lib/utils';
import { useFollow } from './useFollow';
import { useMyUsername } from './engagement/useBlogEngagement';

export interface FollowButtonProps {
  username: string | null | undefined;
  /** Button height: 'sm' for inline bylines, 'default' for the author header. */
  size?: 'sm' | 'default';
  className?: string;
}

export function FollowButton({ username, size = 'sm', className }: FollowButtonProps) {
  const { t } = useTranslation('blog');
  const { signInHref, linkState } = useAuthLinks();
  const { following, isLoading, unavailable, isPending, isSignedIn, toggle } = useFollow(username, {
    onError: () => toast.error(t('follow.error', { defaultValue: "Couldn't update — please try again." })),
  });
  const myUsername = useMyUsername();
  const [hovering, setHovering] = useState(false);

  // No author identity, or the platform routes aren't live → render nothing.
  if (!username || unavailable) return null;

  // Never render on the viewer's OWN handle — the backend rejects a self-follow
  // with a 400 ("You cannot follow yourself"), so the button must not appear.
  // Guarded here (not just at call sites) so EVERY placement is self-safe.
  if (
    myUsername.username &&
    myUsername.username.toLowerCase() === username.toLowerCase()
  ) {
    return null;
  }

  // Anonymous: the button routes to OUR /login page (deep-link preserved); the
  // follow itself happens on the next signed-in click (state hydrates from the
  // status GET).
  if (!isSignedIn) {
    return (
      <Button
        asChild
        size={size}
        variant="default"
        className={cn('gap-1.5', className)}
        data-testid="blog-follow-button"
      >
        <Link to={signInHref} state={linkState}>
          <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
          {t('follow.follow', { defaultValue: 'Follow' })}
        </Link>
      </Button>
    );
  }

  // Signed-in but the initial status is still loading → a quiet placeholder so
  // an already-followed author never flashes "Follow" first.
  if (isLoading) {
    return (
      <Button
        type="button"
        size={size}
        variant="outline"
        disabled
        className={cn('gap-1.5', className)}
        data-testid="blog-follow-loading"
      >
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        {t('follow.follow', { defaultValue: 'Follow' })}
      </Button>
    );
  }

  const showUnfollow = following && hovering;
  const label = following
    ? showUnfollow
      ? t('follow.unfollow', { defaultValue: 'Unfollow' })
      : t('follow.following', { defaultValue: 'Following' })
    : t('follow.follow', { defaultValue: 'Follow' });
  const ariaLabel = following
    ? t('follow.unfollow_aria', { username, defaultValue: 'Unfollow {username}' })
    : t('follow.follow_aria', { username, defaultValue: 'Follow {username}' });

  return (
    <Button
      type="button"
      size={size}
      variant={following ? 'outline' : 'default'}
      onClick={toggle}
      onMouseEnter={() => setHovering(true)}
      onMouseLeave={() => setHovering(false)}
      onFocus={() => setHovering(true)}
      onBlur={() => setHovering(false)}
      disabled={isPending}
      aria-pressed={following}
      aria-label={ariaLabel}
      className={cn(
        'gap-1.5',
        // Warm "Following" state; the destructive unfollow affordance still wins
        // on hover/focus (mutually exclusive with blog-follow-active).
        following && !showUnfollow && 'blog-follow-active',
        following && showUnfollow && 'border-destructive/40 text-destructive hover:bg-destructive/10',
        className,
      )}
      data-testid="blog-follow-button"
    >
      {isPending ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
      ) : following ? (
        showUnfollow ? (
          <UserMinus className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Check className="h-3.5 w-3.5" aria-hidden="true" />
        )
      ) : (
        <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
      )}
      {label}
    </Button>
  );
}

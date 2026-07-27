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

import { useEffect, useMemo, useRef, useState } from 'react';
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

  // Touch-safe unfollow: on a coarse pointer (touch) there is no hover, so a
  // single tap on "Following" would unfollow instantly — a common misfire. On
  // coarse pointers the FIRST tap reveals "Unfollow" (no toggle); the SECOND
  // confirms. A 3s timeout (or blur) resets the reveal. Fine pointers keep the
  // hover/focus behavior untouched.
  const coarsePointer = useMemo(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches,
    [],
  );
  const revealTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (revealTimer.current) clearTimeout(revealTimer.current);
    },
    [],
  );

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

  // Coarse pointers: first tap on "Following" reveals Unfollow (arm reset), the
  // second tap actually unfollows. Following/follow-back stays one tap. Fine
  // pointers fall straight through to the shared toggle.
  const handleClick = () => {
    if (coarsePointer && following && !hovering) {
      setHovering(true);
      if (revealTimer.current) clearTimeout(revealTimer.current);
      revealTimer.current = setTimeout(() => setHovering(false), 3000);
      return;
    }
    if (revealTimer.current) {
      clearTimeout(revealTimer.current);
      revealTimer.current = null;
    }
    toggle();
  };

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
      onClick={handleClick}
      // Hover/focus auto-reveal is a fine-pointer affordance only — on coarse
      // pointers the tap logic in handleClick owns the reveal, so a focus-on-tap
      // must NOT pre-arm it (that would collapse the two-tap guard to one).
      onMouseEnter={() => !coarsePointer && setHovering(true)}
      onMouseLeave={() => !coarsePointer && setHovering(false)}
      onFocus={() => !coarsePointer && setHovering(true)}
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

// ReactionsBar (Track C2) — interactive like / dislike on the public post.
//
// Seeded from the post's counts (no GET). Optimistic; signed-in reactions ride
// the Clerk token via backendFetch, anonymous readers react too (the backend
// attributes anonymously). Clicking the active reaction clears it. A missing
// backend freezes the control into a display-only count (useReactions.disabled).

import { useTranslation } from 'react-i18next';
import { ThumbsDown, ThumbsUp } from 'lucide-react';
import { toast } from 'sonner';
import { useRef } from 'react';

import { cn } from '@/lib/utils';
import { useReactions } from './useBlogEngagement';
import type { ReactionKind } from './blog-engagement-api';

interface ReactionsBarProps {
  slug: string;
  initialLikes: number;
  initialDislikes: number;
}

export function ReactionsBar({ slug, initialLikes, initialDislikes }: ReactionsBarProps) {
  const { t } = useTranslation('blog-community');
  const { likes, dislikes, mine, disabled, react } = useReactions(slug, {
    likes: initialLikes,
    dislikes: initialDislikes,
  });

  // Surface a single error toast per session if the endpoint is missing, so a
  // frozen control is explained rather than silently inert.
  const notifiedRef = useRef(false);
  const handle = (kind: ReactionKind) => {
    if (disabled) {
      if (!notifiedRef.current) {
        notifiedRef.current = true;
        toast.error(t('reactions.error', { defaultValue: "Couldn't save your reaction — please try again." }));
      }
      return;
    }
    react(kind);
  };

  return (
    <div className="flex items-center gap-3" data-testid="blog-reactions">
      <button
        type="button"
        onClick={() => handle('like')}
        aria-pressed={mine === 'like'}
        aria-disabled={disabled || undefined}
        aria-label={t('reactions.like_aria', { count: likes, defaultValue: 'Like this post ({count} likes)' })}
        data-testid="blog-reaction-like"
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          mine === 'like'
            ? 'border-primary bg-primary/10 text-primary'
            : 'border-border text-muted-foreground',
          // Hover affordance only when the control is live; a frozen (backend
          // missing) control dims and drops the pointer cue so it doesn't read
          // as interactive.
          !disabled && mine !== 'like' && 'hover:border-foreground/30 hover:text-foreground',
          disabled && 'cursor-not-allowed opacity-60',
        )}
      >
        <ThumbsUp className={cn('h-4 w-4', mine === 'like' && 'fill-current')} aria-hidden="true" />
        <span className="tabular-nums">{likes}</span>
        <span className="sr-only">{t('reactions.like', { defaultValue: 'Like' })}</span>
      </button>

      <button
        type="button"
        onClick={() => handle('dislike')}
        aria-pressed={mine === 'dislike'}
        aria-disabled={disabled || undefined}
        aria-label={t('reactions.dislike_aria', {
          count: dislikes,
          defaultValue: 'Dislike this post ({count} dislikes)',
        })}
        data-testid="blog-reaction-dislike"
        className={cn(
          'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          mine === 'dislike'
            ? 'border-primary bg-primary/10 text-primary'
            : 'border-border text-muted-foreground',
          !disabled && mine !== 'dislike' && 'hover:border-foreground/30 hover:text-foreground',
          disabled && 'cursor-not-allowed opacity-60',
        )}
      >
        <ThumbsDown className={cn('h-4 w-4', mine === 'dislike' && 'fill-current')} aria-hidden="true" />
        <span className="tabular-nums">{dislikes}</span>
        <span className="sr-only">{t('reactions.dislike', { defaultValue: 'Dislike' })}</span>
      </button>
    </div>
  );
}

// FavoriteButton (T-245 / PRD-14 §5.1).
//
// Star toggle button mounted in the ToolPageShell header and (optionally)
// in the tool catalog cards. Anonymous users see the star but clicking
// surfaces a sign-in prompt via the toast — no POST is attempted. Signed-in
// users get optimistic toggle with toast confirmation.
//
// Accessibility:
//   - `aria-pressed` reflects current favorite state.
//   - `aria-label` includes the tool name for context-free screen readers.
//   - Live status announcements use the global ScreenReaderAnnouncerProvider
//     where mounted; the toast itself is also screen-reader-visible.

import { useTranslation } from 'react-i18next';
import { useAuth as useClerkAuth } from '@clerk/clerk-react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Star } from 'lucide-react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { useIsFavorited, useToggleFavorite } from '@/hooks/useFavorites';
import { cn } from '@/lib/utils';

export interface FavoriteButtonProps {
  toolSlug: string;
  toolName: string;
  /** Compact icon-only variant for catalog cards. Default: false. */
  iconOnly?: boolean;
  className?: string;
}

export function FavoriteButton({ toolSlug, toolName, iconOnly = false, className }: FavoriteButtonProps) {
  const { t } = useTranslation('common');
  const { isSignedIn } = useClerkAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { isFavorited, isLoading } = useIsFavorited(toolSlug);
  const toggle = useToggleFavorite();

  async function onClick() {
    if (!isSignedIn) {
      // Toast + soft nudge to sign-in. The catalog also exposes the same
      // affordance on Login → return to current page.
      toast.message(t('favorites.sign_in_prompt', { defaultValue: 'Sign in to save your favorites' }), {
        action: {
          label: t('favorites.sign_in_cta', { defaultValue: 'Sign in' }),
          onClick: () => navigate(`/sign-in?from=${encodeURIComponent(location.pathname)}`),
        },
      });
      return;
    }
    const next = !isFavorited;
    try {
      await toggle.mutateAsync({ toolSlug, nextState: next });
      toast.success(
        next
          ? t('favorites.added', { defaultValue: 'Added to favorites', toolName })
          : t('favorites.removed', { defaultValue: 'Removed from favorites', toolName }),
      );
    } catch {
      toast.error(t('favorites.toggle_failed', { defaultValue: 'Could not update favorites' }));
    }
  }

  const label = isFavorited
    ? t('favorites.unfavorite_label', { defaultValue: 'Unfavorite {{toolName}}', toolName })
    : t('favorites.favorite_label', { defaultValue: 'Favorite {{toolName}}', toolName });

  return (
    <Button
      type="button"
      variant={isFavorited ? 'default' : 'outline'}
      size={iconOnly ? 'icon' : 'sm'}
      onClick={onClick}
      disabled={toggle.isPending || isLoading}
      aria-pressed={isFavorited}
      aria-label={label}
      data-testid="favorite-button"
      className={cn(
        // `shrink-0` keeps the button (especially the icon-only square) from
        // being squeezed into an oval when it sits in a tight flex row — e.g.
        // a favorites card header next to a long tool title.
        'shrink-0 gap-1.5',
        // Reserve width for the longest label so toggling Favorite ⇄ Favorited
        // (or switching locales) doesn't reflow the button and shift whatever
        // sits beside it. Icon-only is already a fixed square.
        !iconOnly && 'min-w-[6.5rem] justify-center',
        className,
      )}
    >
      <Star
        className={cn('h-4 w-4 shrink-0', isFavorited ? 'fill-current' : '')}
        aria-hidden="true"
      />
      {iconOnly ? null : (
        <span data-testid="favorite-button-label" className="truncate">
          {isFavorited
            ? t('favorites.favorited', { defaultValue: 'Favorited' })
            : t('favorites.favorite', { defaultValue: 'Favorite' })}
        </span>
      )}
    </Button>
  );
}

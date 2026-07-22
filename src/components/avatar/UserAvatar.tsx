import { cn } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { identityColor } from '@/lib/avatar-color';
import { getInitials } from './getInitials';

export type UserAvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export interface UserAvatarProps {
  /** Display name used for the alt text and fallback initials. */
  name?: string | null;
  /** Email address — used as a stable hash source for fallback color when name is missing. */
  email?: string | null;
  /** Primary image URL (Clerk avatarUrl). */
  src?: string | null;
  /** Visual size preset. */
  size?: UserAvatarSize;
  /** Optional role badge — 'staff' | 'admin' | 'super_admin' renders a small ring color. */
  role?: 'user' | 'staff' | 'admin' | 'super_admin' | null;
  /** Optional className extension. */
  className?: string;
}

const SIZE_CLASSES: Record<UserAvatarSize, string> = {
  xs: 'h-6 w-6 text-[10px]',
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
  xl: 'h-16 w-16 text-lg',
};

const ROLE_RING_CLASSES: Record<NonNullable<UserAvatarProps['role']>, string> = {
  user: '',
  staff: 'ring-2 ring-primary/40',
  admin: 'ring-2 ring-amber-500/60',
  super_admin: 'ring-2 ring-destructive/60',
};

/**
 * Canonical user avatar. Byte-identical across `app/` and `admin/`.
 *
 * Renders the user's image if provided; otherwise a deterministic colored
 * fallback disc with white initials, tinted by the shared `identityColor`
 * util so the initials avatar matches every other identity surface (blog
 * author page, comments, writer preview). Optional role badge surfaces
 * staff/admin status via a subtle ring color.
 *
 * `getInitials.ts` lives alongside this file and is byte-identical across repos
 * (enforced by backend's lint:useravatar-sync). See PRD-10 §8.2, §8.3, §8.4.
 */
export function UserAvatar({
  name,
  email,
  src,
  size = 'md',
  role = 'user',
  className,
}: UserAvatarProps) {
  const initials = getInitials(name, email);
  const altText = name ?? email ?? 'User avatar';
  const ringClass = role ? ROLE_RING_CLASSES[role] : '';
  // Deterministic identity tint from the most stable seed we have. Only ever
  // painted for the initials fallback — a real photo (AvatarImage) covers it.
  const fallbackStyle = identityColor(name ?? email ?? '?');

  return (
    <Avatar className={cn(SIZE_CLASSES[size], ringClass, className)}>
      {src ? <AvatarImage src={src} alt={altText} /> : null}
      <AvatarFallback style={fallbackStyle} className="font-semibold text-white">
        {initials}
      </AvatarFallback>
    </Avatar>
  );
}

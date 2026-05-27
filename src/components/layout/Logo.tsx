// Logo (T-36).
//
// Minimal Nexvert wordmark. Source had a more elaborate Logo component
// (sketch-product specific). For Batch 01 this is a clean text mark
// that can grow into a real logo when design lands.

import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  to?: string;
}

const sizeCls: Record<NonNullable<LogoProps['size']>, string> = {
  sm: 'text-base',
  md: 'text-lg',
  lg: 'text-2xl',
};

export function Logo({ size = 'md', className, to = '/' }: LogoProps) {
  return (
    <Link to={to} className={cn('inline-flex items-center gap-2 font-semibold tracking-tight', sizeCls[size], className)}>
      <span className="inline-block w-2 h-2 rounded-full bg-primary" aria-hidden="true" />
      Nexvert
    </Link>
  );
}

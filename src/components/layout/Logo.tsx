// Logo — themed Fyxel mark + wordmark.
//
// Rounded tile carries the brand pinwheel (same geometry as
// public/logo-mark.svg). Colors come EXCLUSIVELY from theme tokens
// (bg-primary / text-primary-foreground) so the mark adapts to every
// [data-theme] scope, including dark and brutalist presets. Do NOT
// hard-code brand hex here — raw #DB4A99 is reserved for static assets
// (favicon/logo.svg, manifest theme_color, OG/email surfaces).

import { Link } from 'react-router-dom';
import { cn } from '@/lib/utils';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  to?: string;
}

const textCls: Record<NonNullable<LogoProps['size']>, string> = {
  sm: 'text-base',
  md: 'text-lg',
  lg: 'text-2xl',
};

const tileCls: Record<NonNullable<LogoProps['size']>, string> = {
  sm: 'h-5 w-5 rounded-[5px]',
  md: 'h-6 w-6 rounded-md',
  lg: 'h-8 w-8 rounded-lg',
};

function PinwheelMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
      className={className}
    >
      <path d="M24 24 C24 15.2 29.8 9.4 38.6 9.4 C38.6 18.2 32.8 24 24 24 Z" />
      <path d="M24 24 C24 15.2 29.8 9.4 38.6 9.4 C38.6 18.2 32.8 24 24 24 Z" transform="rotate(90 24 24)" />
      <path d="M24 24 C24 15.2 29.8 9.4 38.6 9.4 C38.6 18.2 32.8 24 24 24 Z" transform="rotate(180 24 24)" />
      <path d="M24 24 C24 15.2 29.8 9.4 38.6 9.4 C38.6 18.2 32.8 24 24 24 Z" transform="rotate(270 24 24)" />
    </svg>
  );
}

export function Logo({ size = 'md', className, to = '/' }: LogoProps) {
  return (
    <Link
      to={to}
      className={cn(
        'inline-flex items-center gap-2 font-extrabold tracking-[-0.02em]',
        textCls[size],
        className,
      )}
    >
      <span
        className={cn(
          'inline-flex shrink-0 items-center justify-center bg-primary text-primary-foreground',
          tileCls[size],
        )}
        aria-hidden="true"
      >
        <PinwheelMark className="h-[70%] w-[70%]" />
      </span>
      Fyxel
    </Link>
  );
}

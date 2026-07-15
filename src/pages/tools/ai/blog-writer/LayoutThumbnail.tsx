// LayoutThumbnail (P3-B) — tiny CSS-drawn skeleton mockups, one per layout id.
// No images, no external assets: each thumbnail is a handful of divs that
// evoke the layout's structure (hero treatment, measure, column rhythm) so the
// user can tell the 12 templates apart at a glance. Purely decorative
// (aria-hidden); the accessible name comes from the picker button label.

import { cn } from '@/lib/utils';

const bar = 'rounded-full bg-current';
const block = 'rounded-sm bg-current';

/** A stack of faux text lines. */
function Lines({ count = 3, className }: { count?: number; className?: string }) {
  return (
    <div className={cn('space-y-1', className)}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className={cn(bar, 'h-1')} style={{ width: `${95 - i * 12}%`, opacity: 0.55 }} />
      ))}
    </div>
  );
}

export function LayoutThumbnail({ id }: { id: string }) {
  const frame =
    'flex h-16 w-full flex-col gap-1.5 overflow-hidden rounded-md border border-border bg-muted/40 p-2 text-foreground';

  switch (id) {
    case 'minimal':
      return (
        <div className={frame} aria-hidden="true">
          <div className={cn(bar, 'mx-auto mt-1 h-1.5 w-1/2')} style={{ opacity: 0.8 }} />
          <Lines count={4} className="mx-auto w-2/3" />
        </div>
      );
    case 'editorial':
      return (
        <div className={frame} aria-hidden="true">
          <div className={cn(bar, 'h-2 w-3/4')} style={{ opacity: 0.85 }} />
          <div className={cn(block, 'h-4 w-full')} style={{ opacity: 0.18 }} />
          <Lines count={2} />
        </div>
      );
    case 'magazine':
      return (
        <div className="flex h-16 w-full flex-col overflow-hidden rounded-md border border-border text-foreground" aria-hidden="true">
          <div className={cn(block, 'h-7 w-full rounded-none')} style={{ opacity: 0.28 }} />
          <div className="flex-1 p-1.5">
            <div className={cn(bar, 'mb-1 h-1.5 w-2/3')} style={{ opacity: 0.85 }} />
            <div className="flex gap-1">
              <Lines count={3} className="flex-1" />
              <Lines count={3} className="flex-1" />
            </div>
          </div>
        </div>
      );
    case 'split':
      return (
        <div className={frame} aria-hidden="true">
          <div className="flex flex-1 gap-1.5">
            <div className="flex flex-1 flex-col justify-center">
              <div className={cn(bar, 'h-1.5 w-full')} style={{ opacity: 0.85 }} />
              <div className={cn(bar, 'mt-1 h-1 w-2/3')} style={{ opacity: 0.5 }} />
            </div>
            <div className={cn(block, 'flex-1')} style={{ opacity: 0.22 }} />
          </div>
          <Lines count={2} />
        </div>
      );
    case 'feature':
      return (
        <div className={frame} aria-hidden="true">
          <div className={cn(block, 'h-4 w-full')} style={{ opacity: 0.22 }} />
          <div className="flex items-center justify-between">
            <Lines count={2} className="w-2/3" />
            <div className={cn(block, 'h-2 w-6')} style={{ opacity: 0.6 }} />
          </div>
        </div>
      );
    case 'longform':
      return (
        <div className={frame} aria-hidden="true">
          <div className="flex flex-1 gap-1.5">
            <div className="flex w-1/4 flex-col gap-0.5">
              <div className={cn(bar, 'h-0.5 w-full')} style={{ opacity: 0.5 }} />
              <div className={cn(bar, 'h-0.5 w-3/4')} style={{ opacity: 0.5 }} />
              <div className={cn(bar, 'h-0.5 w-full')} style={{ opacity: 0.5 }} />
            </div>
            <div className="flex-1">
              <div className={cn(bar, 'mb-1 h-1.5 w-2/3')} style={{ opacity: 0.85 }} />
              <Lines count={3} />
            </div>
          </div>
        </div>
      );
    case 'gallery':
      return (
        <div className="grid h-16 w-full grid-cols-3 gap-1 overflow-hidden rounded-md border border-border p-1 text-foreground" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className={cn(block)} style={{ opacity: 0.2 + (i % 3) * 0.08 }} />
          ))}
        </div>
      );
    case 'brutalist':
      return (
        <div className="flex h-16 w-full flex-col gap-1.5 overflow-hidden rounded-md border-2 border-foreground bg-background p-2 text-foreground" aria-hidden="true">
          <div className={cn(block, 'h-3 w-4/5 rounded-none')} style={{ opacity: 0.9 }} />
          <Lines count={2} />
        </div>
      );
    case 'terminal':
      return (
        <div className="flex h-16 w-full flex-col gap-1 overflow-hidden rounded-md border border-border bg-foreground p-2 font-mono text-background" aria-hidden="true">
          <div className="flex items-center gap-1">
            <span className={cn(bar, 'h-1 w-1')} style={{ opacity: 0.8 }} />
            <div className={cn(bar, 'h-1 w-1/2')} style={{ opacity: 0.8 }} />
          </div>
          <Lines count={3} />
        </div>
      );
    case 'zine':
      return (
        <div className={frame} aria-hidden="true">
          <div className="flex items-start gap-1.5">
            <div className={cn(block, 'h-6 w-8 -rotate-3')} style={{ opacity: 0.25 }} />
            <div className={cn(bar, 'mt-1 h-2 w-1/2')} style={{ opacity: 0.85 }} />
          </div>
          <Lines count={2} className="ml-2 w-3/4" />
        </div>
      );
    case 'serif':
      return (
        <div className={cn(frame, 'font-serif')} aria-hidden="true">
          <div className={cn(bar, 'mx-auto h-1.5 w-1/3')} style={{ opacity: 0.5 }} />
          <div className={cn(bar, 'h-2 w-2/3')} style={{ opacity: 0.85 }} />
          <Lines count={3} />
        </div>
      );
    case 'classic':
    default:
      return (
        <div className={frame} aria-hidden="true">
          <div className={cn(bar, 'h-1.5 w-3/4')} style={{ opacity: 0.85 }} />
          <div className={cn(block, 'h-4 w-full')} style={{ opacity: 0.2 }} />
          <Lines count={2} />
        </div>
      );
  }
}

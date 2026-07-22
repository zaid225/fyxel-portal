// ScaledPreviewCanvas — a true-to-scale miniature of the published page.
//
// The finalize workspace's preview column is ~27rem wide, but the published
// reader lays out on a desktop viewport: squeezing the themed shell into the
// column produced a crushed mobile-ish rendering that matched NO real surface
// (the "pixel perfect not there" gap). This wrapper renders its children on a
// FIXED-WIDTH canvas (1024 = desktop reader, 390 = phone) and CSS-scales the
// whole canvas to the measured container width — a genuine miniature with the
// layout's real proportions, the way design tools preview frames.
//
// Works because the blog preview CSS is width-independent (no @media width
// rules — verified 2026-07-20); transform: scale() does not re-evaluate media
// queries, so this approach would be wrong if that ever changes (use an iframe
// then).

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

export interface ScaledPreviewCanvasProps {
  /** The canvas (virtual viewport) width the children lay out against. */
  width: number;
  children: ReactNode;
  className?: string;
}

export function ScaledPreviewCanvas({ width, children, className }: ScaledPreviewCanvasProps) {
  const outerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [innerHeight, setInnerHeight] = useState(0);

  useLayoutEffect(() => {
    const outer = outerRef.current;
    const inner = innerRef.current;
    if (!outer || !inner) return;
    const update = () => {
      const w = outer.clientWidth;
      setScale(w > 0 ? Math.min(1, w / width) : 1);
      setInnerHeight(inner.offsetHeight);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(outer);
    ro.observe(inner);
    return () => ro.disconnect();
  }, [width]);

  return (
    // The outer div owns the scroll (callers pass max-h + overflow-y-auto).
    // CRITICAL: transform: scale() shrinks the PAINT but not the LAYOUT box —
    // without the clipping sizer below, the inner's unscaled height leaked
    // into the scroll range and the preview scrolled past the visual end into
    // blank dead space. The sizer is exactly the scaled content height and
    // overflow-hidden, so the scrollable extent ends where the miniature does.
    <div ref={outerRef} className={cn('relative w-full overflow-hidden', className)}>
      <div
        className="overflow-hidden"
        style={{ height: innerHeight * scale || undefined }}
      >
        <div
          ref={innerRef}
          style={{ width, transform: `scale(${scale})`, transformOrigin: 'top left' }}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

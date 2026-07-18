// TruncateWithTooltip — the single truncation primitive for all blog surfaces
// (cards, chips, slugs/URLs, the writer's picker/publish rows, My Posts cards).
//
// Two modes:
//   • Single-line (default): CSS `truncate` (ellipsis). When the text is
//     actually clipped, it becomes a shadcn Tooltip trigger showing the full
//     string; when it fits, no tooltip is attached (nothing to reveal). We
//     detect clipping with scrollWidth > clientWidth on a resize-observed node.
//   • Multi-line (`lines` > 1): `line-clamp-N`, NO tooltip (excerpts don't need
//     one) — this keeps behavior consistent with the house style.
//
// The component brings its OWN TooltipProvider so it works on the chrome-free
// public blog routes (which render outside the app Layout's provider).

import { useEffect, useRef, useState, type ElementType, type ReactNode } from 'react';

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

interface TruncateWithTooltipProps {
  /** The full text — shown truncated, revealed in the tooltip when clipped. */
  text: string;
  /** Rendered element (defaults to <span>). Use 'p' inside flex columns. */
  as?: ElementType;
  className?: string;
  /** Number of visible lines. 1 = single-line + tooltip; >1 = clamp, no tooltip. */
  lines?: number;
  /** Force break-all (for URLs/slugs with no natural break points). */
  breakAll?: boolean;
  /** Optional override for the tooltip content (defaults to `text`). */
  tooltip?: ReactNode;
}

export function TruncateWithTooltip({
  text,
  as: As = 'span',
  className,
  lines = 1,
  breakAll = false,
  tooltip,
}: TruncateWithTooltipProps) {
  const ref = useRef<HTMLElement | null>(null);
  const [clipped, setClipped] = useState(false);

  const multiline = lines > 1;

  useEffect(() => {
    if (multiline) return; // multi-line clamps without a tooltip
    const el = ref.current;
    if (!el) return;
    const measure = () => setClipped(el.scrollWidth > el.clientWidth + 1);
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [text, multiline]);

  const clampStyle = multiline
    ? { display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical' as const, overflow: 'hidden' }
    : undefined;

  const content = (
    <As
      ref={ref}
      className={cn(multiline ? 'overflow-hidden' : 'block truncate', breakAll && 'break-all', className)}
      style={clampStyle}
    >
      {text}
    </As>
  );

  // No tooltip when multi-line, or when a single line isn't actually clipped.
  if (multiline || !clipped) return content;

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>{content}</TooltipTrigger>
        {/* `blog-tooltip` = the warm blog variant (deep brown + cream text).
            This primitive is blog-only, so the variant is inherently scoped. */}
        <TooltipContent className="blog-tooltip max-w-xs break-words">{tooltip ?? text}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

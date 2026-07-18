// LiveDraftPreview — section-progressive preview shown DURING the write phase
// (Track C §2). Wraps BlogMarkdownPreview in a scroll container with:
//   • a pure-CSS shimmer block appended while sections are still landing
//     (BlogMarkdownPreview's appendSkeleton), and
//   • auto-scroll-follow: when a section lands, the container scrolls to the
//     bottom via requestAnimationFrame (no lib) — UNLESS the user scrolled up
//     to read, which pauses following until they return to the bottom. A
//     toggle turns following off entirely.

import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDownToLine } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { BlogPreviewShell } from './BlogPreviewShell';

/** How close to the bottom (px) still counts as "at the bottom". */
const BOTTOM_EPSILON_PX = 48;

export interface LiveDraftPreviewProps {
  markdown: string;
  /** True while the write phase is running → skeleton + follow behavior. */
  writing: boolean;
}

export function LiveDraftPreview({ markdown, writing }: LiveDraftPreviewProps) {
  const { t } = useTranslation('tools');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [follow, setFollow] = useState(true);
  // Scrolling up pauses following without flipping the user's toggle;
  // returning to the bottom resumes it.
  const pausedByScrollRef = useRef(false);
  const rafRef = useRef(0);

  useEffect(() => {
    if (!writing || !follow || pausedByScrollRef.current) return;
    const el = scrollRef.current;
    if (!el) return;
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      el.scrollTop = el.scrollHeight;
    });
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [markdown, writing, follow]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    pausedByScrollRef.current = distanceFromBottom > BOTTOM_EPSILON_PX;
  };

  return (
    <Card data-testid="blog-live-preview">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-lg">
          {t('blog_writer.live_preview_heading', { defaultValue: 'Live preview' })}
        </CardTitle>
        <Button
          variant={follow ? 'secondary' : 'ghost'}
          size="sm"
          className="gap-1.5"
          aria-pressed={follow}
          onClick={() => {
            pausedByScrollRef.current = false;
            setFollow((f) => !f);
          }}
          data-testid="blog-follow-toggle"
        >
          <ArrowDownToLine className="h-3.5 w-3.5" />
          {t('blog_writer.follow_toggle', { defaultValue: 'Auto-scroll' })}
        </Button>
      </CardHeader>
      <CardContent>
        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="blog-scroll max-h-[28rem] overflow-y-auto"
          data-testid="blog-live-preview-scroll"
        >
          <BlogPreviewShell markdown={markdown} appendSkeleton={writing} />
        </div>
      </CardContent>
    </Card>
  );
}

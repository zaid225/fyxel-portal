// Rendered blog-body preview.
//
// Same sanctioned marked@18 → DOMPurify@3 pipeline the humanizer's
// MarkdownInputPreview uses (import-only precedent — this is the blog writer's
// own small component so the two tools stay independently editable). The
// markdown here is pipeline-generated (plus the user's own outline edits), and
// it is ALWAYS sanitized before render. After sanitizing, image+caption pairs
// are folded into <figure><figcaption> (blog-figure-fold) so the body reads like
// the published reader (BlogPublicPage) rather than a bare image over a stray
// italic line.
//
// This renders JUST the article body (no surface of its own); BlogPreviewShell
// provides the themed, scoped page container it sits inside. The prose classes
// mirror the reader's editorial treatment (tracked serif headings, accent
// links, pull-blockquotes, chip inline code, framed images, centered
// figcaptions) so a theme's tokens carry the whole look.

import { useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

import { cn } from '@/lib/utils';
import { foldBlogFigures } from './blog-figure-fold';

/**
 * Answer-Capsule marking — the PORTAL TWIN of the Worker renderer's
 * markAnswerCapsule (blog-renderer.ts): the FIRST opening `> **TL;DR:** …`
 * blockquote gains class="answer-capsule" so the preview shows the same
 * summary-card treatment the published page bakes in. Anchored to the
 * article's opening (~600 chars) so a mid-article TL;DR quote is untouched.
 * Runs on the ALREADY-SANITIZED html (adds one class, no new markup).
 */
function markAnswerCapsule(html: string): string {
  const re = /<blockquote>\s*<p>\s*<strong>\s*TL;?DR:?\s*<\/strong>/i;
  const m = re.exec(html);
  if (!m || m.index > 600) return html;
  return (
    html.slice(0, m.index) +
    html.slice(m.index).replace('<blockquote>', '<blockquote class="answer-capsule">')
  );
}

export interface BlogMarkdownPreviewProps {
  markdown: string;
  /**
   * Section-progressive polish (Track C §2): while the write phase streams
   * sections in, a pure-CSS shimmer block is appended after the rendered
   * content as the "next section is coming" affordance.
   */
  appendSkeleton?: boolean;
  /** Extra classes for the outer wrapper (e.g. spacing from the hero). */
  className?: string;
}

export function BlogMarkdownPreview({
  markdown,
  appendSkeleton = false,
  className,
}: BlogMarkdownPreviewProps) {
  const html = useMemo(() => {
    if (!markdown.trim()) return '';
    // Defensive: marked/DOMPurify/foldBlogFigures each touch the DOM and CAN
    // throw on pathological input. A throw here happens DURING render, which
    // would unmount the whole editor tree ("preview breaks / stops working").
    // Degrade gracefully instead: try the full pipeline, fall back to the
    // sanitized-but-unfolded HTML, then to escaped plaintext — the preview
    // never crashes the page.
    try {
      const rendered = marked.parse(markdown, { gfm: true, breaks: false, async: false });
      if (typeof rendered !== 'string') return '';
      // Sanitize BEFORE folding; the fold only restructures sanitized nodes.
      const sanitized = markAnswerCapsule(DOMPurify.sanitize(rendered));
      try {
        return foldBlogFigures(sanitized);
      } catch {
        return sanitized; // folding failed → still show the sanitized body
      }
    } catch {
      // Even marked/sanitize failed — show the raw text, HTML-escaped, so the
      // author still sees their content rather than a blank/broken panel.
      const escaped = markdown
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
      return `<pre style="white-space:pre-wrap">${escaped}</pre>`;
    }
  }, [markdown]);

  return (
    <div className={cn('overflow-x-auto', className)}>
      <div
        data-testid="blog-md-preview"
        className={cn(
          'prose prose-sm max-w-none dark:prose-invert',
          'prose-headings:font-serif prose-headings:tracking-tight prose-h2:mt-10 prose-h2:scroll-mt-24',
          'prose-a:font-medium prose-a:text-primary prose-a:underline-offset-4',
          'prose-blockquote:rounded-r-lg prose-blockquote:border-l-primary prose-blockquote:bg-muted/40 prose-blockquote:py-1 prose-blockquote:pr-4 prose-blockquote:font-medium prose-blockquote:not-italic prose-blockquote:text-foreground',
          'prose-code:rounded prose-code:bg-muted prose-code:px-1.5 prose-code:py-0.5 prose-code:font-normal prose-code:before:content-none prose-code:after:content-none',
          'prose-img:rounded-xl prose-img:border prose-img:shadow-sm',
          // Figures fold the image + its credit line; caption reads small, muted,
          // centered — links inherit the accent color.
          '[&_figure]:my-8 [&_figure>img]:mb-0 [&_figcaption]:mt-3 [&_figcaption]:text-center [&_figcaption]:text-xs [&_figcaption]:text-muted-foreground [&_figcaption_a]:text-primary [&_figcaption_a]:underline-offset-2',
        )}
        // Sanitized with DOMPurify above before render (marked@18 + dompurify@3),
        // then figure-folded over the sanitized tree (no new markup from data).
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {appendSkeleton ? (
        <div className="mt-5 space-y-2.5" data-testid="blog-preview-skeleton" aria-hidden="true">
          <div className="h-4 w-2/5 animate-pulse rounded bg-muted" />
          <div className="h-3 w-full animate-pulse rounded bg-muted" />
          <div className="h-3 w-11/12 animate-pulse rounded bg-muted" />
          <div className="h-3 w-4/5 animate-pulse rounded bg-muted" />
        </div>
      ) : null}
    </div>
  );
}

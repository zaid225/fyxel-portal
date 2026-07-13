// Rendered preview of the assembled blog draft.
//
// Same sanctioned marked@18 → DOMPurify@3 pipeline the humanizer's
// MarkdownInputPreview uses (import-only precedent — this is the blog writer's
// own small component so the two tools stay independently editable). The
// markdown here is pipeline-generated (plus the user's own outline edits), and
// it is ALWAYS sanitized before render.

import { useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

export interface BlogMarkdownPreviewProps {
  markdown: string;
  /**
   * Section-progressive polish (Track C §2): while the write phase streams
   * sections in, a pure-CSS shimmer block is appended after the rendered
   * content as the "next section is coming" affordance.
   */
  appendSkeleton?: boolean;
}

export function BlogMarkdownPreview({ markdown, appendSkeleton = false }: BlogMarkdownPreviewProps) {
  const html = useMemo(() => {
    if (!markdown.trim()) return '';
    const rendered = marked.parse(markdown, { gfm: true, breaks: false, async: false });
    return typeof rendered === 'string' ? DOMPurify.sanitize(rendered) : '';
  }, [markdown]);

  return (
    <div className="overflow-x-auto rounded-md border bg-muted/20 p-4">
      <div
        data-testid="blog-md-preview"
        className="prose prose-sm max-w-none dark:prose-invert prose-img:rounded-md"
        // Sanitized with DOMPurify above before render (marked@18 + dompurify@3).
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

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
}

export function BlogMarkdownPreview({ markdown }: BlogMarkdownPreviewProps) {
  const html = useMemo(() => {
    if (!markdown.trim()) return '';
    const rendered = marked.parse(markdown, { gfm: true, breaks: false, async: false });
    return typeof rendered === 'string' ? DOMPurify.sanitize(rendered) : '';
  }, [markdown]);

  return (
    <div
      data-testid="blog-md-preview"
      className="prose prose-sm max-w-none overflow-x-auto rounded-md border bg-muted/20 p-4 dark:prose-invert prose-img:rounded-md"
      // Sanitized with DOMPurify above before render (marked@18 + dompurify@3).
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

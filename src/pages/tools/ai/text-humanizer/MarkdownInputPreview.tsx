// Formatting-aware notice + preview for the Text Humanizer input.
//
// When the user pastes STRUCTURED markdown (headings, tables, fenced code, bullet
// lists, `#AD8B73` color codes) the backend humanizer now rewrites ONLY the prose
// and keeps every structural element byte-identical. This component surfaces that
// contract to the user: a small Alert when structure is detected, plus a collapsible
// rendered preview (marked → DOMPurify) so they can confirm their tables/colors are
// understood before running.
//
// The client-side detector mirrors the backend's `segmentMarkdown` "has a preserve
// block" test — it is only a HINT for the UI; the backend is the source of truth.

import { useMemo, useState, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { FileCode2, Eye, EyeOff } from 'lucide-react';

import { Alert, AlertTitle, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

// Block-level markdown signals. Mirrors the backend classifier's PRESERVE kinds
// (heading / fenced code / blockquote / list / GFM table delimiter row). A match on
// any means "this paste has structure worth preserving".
const STRUCTURE_TESTS: readonly RegExp[] = [
  /^\s{0,3}#{1,6}\s/m, // ATX heading
  /^\s{0,3}(```|~~~)/m, // fenced code
  /^\s{0,3}>/m, // blockquote
  /^\s{0,3}(?:[-*+]|\d{1,9}[.)])\s/m, // list item
  /^\s{0,3}\|?[ \t]*:?-{2,}:?[ \t]*(?:\|[ \t]*:?-{1,}:?[ \t]*)+\|?[ \t]*$/m, // GFM table delimiter row
];

export function hasMarkdownStructure(text: string): boolean {
  return STRUCTURE_TESTS.some((re) => re.test(text));
}

export interface MarkdownInputPreviewProps {
  text: string;
}

export function MarkdownInputPreview({ text }: MarkdownInputPreviewProps) {
  const { t } = useTranslation('tools');
  const [open, setOpen] = useState(false);

  const structured = useMemo(() => hasMarkdownStructure(text), [text]);

  // Render only while the preview is open, so we don't parse+sanitize on every keystroke.
  const html = useMemo(() => {
    if (!open || !text.trim()) return '';
    const rendered = marked.parse(text, { gfm: true, breaks: false, async: false });
    return typeof rendered === 'string' ? DOMPurify.sanitize(rendered) : '';
  }, [open, text]);

  const toggle = useCallback(() => setOpen((o) => !o), []);

  if (!structured) return null;

  return (
    <div className="flex flex-col gap-2" data-testid="hm-md-notice">
      <Alert>
        <FileCode2 className="h-4 w-4" aria-hidden="true" />
        <AlertTitle>
          {t('text_humanizer.md_detected_title', { defaultValue: 'Formatting detected' })}
        </AlertTitle>
        <AlertDescription>
          {t('text_humanizer.md_detected_desc', {
            defaultValue:
              'Tables, code, headings, lists, links and color codes are kept exactly as-is — only the prose is rewritten.',
          })}
        </AlertDescription>
      </Alert>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={toggle}
        className="h-7 gap-1.5 self-start px-2 text-xs"
        data-testid="hm-md-preview-toggle"
      >
        {open ? (
          <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {open
          ? t('text_humanizer.md_preview_hide', { defaultValue: 'Hide formatting preview' })
          : t('text_humanizer.md_preview_show', { defaultValue: 'Preview formatting' })}
      </Button>
      {open ? (
        <div
          data-testid="hm-md-preview"
          className="prose prose-sm max-w-none overflow-x-auto rounded-md border bg-muted/20 p-4 dark:prose-invert"
          // Preview of the user's OWN pasted markdown, sanitized with DOMPurify before render
          // (same marked@18 + dompurify@3 path the markdown-to-html tool uses).
          dangerouslySetInnerHTML={{ __html: html }}
        />
      ) : null}
    </div>
  );
}

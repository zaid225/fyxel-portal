// Shared blog-body markdown renderer — the single marked@18 → DOMPurify@3 →
// answer-capsule → figure-fold pipeline used by BOTH the in-app preview
// (BlogMarkdownPreview) and the print/PDF export (blog-pdf-print). Extracted so
// the two surfaces render byte-identical HTML from the same draft markdown and
// there is exactly one renderer to reason about.
//
// The markdown is pipeline-generated (plus the user's own outline edits) and is
// ALWAYS sanitized before it is returned. Every stage is defensive: marked,
// DOMPurify, and foldBlogFigures each touch the DOM and CAN throw on
// pathological input, so we degrade gracefully (sanitized-but-unfolded →
// escaped plaintext) instead of letting a throw bubble into a React render and
// unmount the editor tree.

import { marked } from 'marked';
import DOMPurify from 'dompurify';

import { foldBlogFigures } from './blog-figure-fold';

/**
 * Answer-Capsule marking — the PORTAL TWIN of the Worker renderer's
 * markAnswerCapsule (blog-renderer.ts): the FIRST opening `> **TL;DR:** …`
 * blockquote gains class="answer-capsule" so the preview shows the same
 * summary-card treatment the published page bakes in. Anchored to the article's
 * opening (~600 chars) so a mid-article TL;DR quote is untouched. Runs on the
 * ALREADY-SANITIZED html (adds one class, no new markup).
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

/**
 * Render blog draft `markdown` into sanitized, figure-folded HTML.
 *
 * Returns '' for empty input. Never throws: on a pathological failure it falls
 * back to the sanitized-but-unfolded HTML, then to HTML-escaped plaintext, so a
 * caller can always inject the result without crashing.
 */
export function renderBlogMarkdownToHtml(markdown: string): string {
  if (!markdown.trim()) return '';
  try {
    const rendered = marked.parse(markdown, { gfm: true, breaks: false, async: false });
    if (typeof rendered !== 'string') return '';
    // Sanitize BEFORE folding; the fold only restructures sanitized nodes.
    const sanitized = markAnswerCapsule(DOMPurify.sanitize(rendered));
    try {
      return foldBlogFigures(sanitized);
    } catch {
      return sanitized; // folding failed → still return the sanitized body
    }
  } catch {
    // Even marked/sanitize failed — return the raw text, HTML-escaped, so the
    // author still sees their content rather than a blank/broken panel.
    const escaped = markdown
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    return `<pre style="white-space:pre-wrap">${escaped}</pre>`;
  }
}

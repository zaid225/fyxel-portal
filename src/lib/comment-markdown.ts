// comment-markdown — client-side markdown → sanitized HTML for the comment
// composer's Write/Preview toggle (T-237 (a)).
//
// Why a client renderer here when CommentItem renders server HTML: a posted
// comment's `renderedHtml` comes from the backend markdown pipeline (PRD-13
// §10.2). But the *composer preview* shows text that has NOT been posted yet
// — there is no server HTML to display — so the preview must render the raw
// markdown locally. To avoid drift, this uses the SAME stack the repo's
// `text.markdown_to_html` runner uses (`marked@18` parse + `dompurify@3`
// sanitize) and the SAME strict allow-list CommentItem applies to backend
// HTML, so a previewed comment looks like the eventual posted comment.
//
// `marked.parse(..., { async: false })` is synchronous (the runner relies on
// this too); we assert the string return so a future marked release that
// flips the default can't silently hand back a Promise.

import { marked } from 'marked';
import DOMPurify, { type Config } from 'dompurify';

// Mirror CommentItem's PURIFY_CONFIG so preview and posted output share one
// allow-list. (Duplicated rather than imported to keep CommentItem free of a
// new export and to let the two evolve independently if the composer ever
// needs a tighter set.)
const PREVIEW_PURIFY_CONFIG: Config = {
  ALLOWED_TAGS: [
    'a', 'b', 'i', 'em', 'strong', 'code', 'pre', 'kbd',
    'p', 'br', 'hr',
    'ul', 'ol', 'li',
    'blockquote',
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'span',
  ],
  ALLOWED_ATTR: ['href', 'title', 'rel', 'target', 'class'],
  ALLOW_DATA_ATTR: false,
  ADD_ATTR: ['target'],
};

/**
 * Render comment markdown to a sanitized HTML string for preview.
 * Returns '' for empty/whitespace input so callers can branch to an
 * "nothing to preview" placeholder.
 */
export function renderCommentPreview(markdown: string): string {
  if (!markdown || markdown.trim().length === 0) return '';
  // gfm + breaks match the comment authoring expectation (single newline =
  // line break), consistent with the markdown_to_html runner defaults.
  const rendered = marked.parse(markdown, { gfm: true, breaks: true, async: false });
  const html = typeof rendered === 'string' ? rendered : '';
  return DOMPurify.sanitize(html, PREVIEW_PURIFY_CONFIG) as unknown as string;
}

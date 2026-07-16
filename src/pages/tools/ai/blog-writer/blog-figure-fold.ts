// Figure folding — post-process sanitized preview HTML so an image paragraph
// followed by its caption paragraph reads like the PUBLISHED page's
// `<figure><img><figcaption>…</figcaption></figure>` (BlogPublicPage), instead
// of a stray italic line under a bare image.
//
// The draft markdown embeds images as `![alt](url)` immediately followed by an
// em-paragraph caption (see `imageMarkdown` in lib/schemas/blog.ts). marked
// renders that as two sibling blocks:
//   <p><img …></p>
//   <p><em>{descriptive} — Photo by <a>…</a> on <a>Unsplash</a></em></p>
// This transform folds the pair into a single <figure>, moving the <em>'s
// (already-sanitized) children into a <figcaption>.
//
// SECURITY: this runs AFTER DOMPurify and only RESTRUCTURES existing sanitized
// nodes — it never parses untrusted strings into markup or introduces
// attribute-bearing elements from user data. The <figure>/<figcaption> wrappers
// are created via document.createElement (fixed tag names, no user input), and
// the img + caption children are moved verbatim from the sanitized tree, so the
// output is exactly as safe as the sanitized input.

/**
 * If `el` is a <p> whose only meaningful child is a single <img>, return that
 * image; otherwise null. Whitespace-only text nodes are ignored (marked emits
 * newlines between blocks).
 */
function imageOnlyParagraph(el: Element): HTMLImageElement | null {
  if (el.tagName !== 'P') return null;
  let img: HTMLImageElement | null = null;
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      if ((node.textContent ?? '').trim() !== '') return null;
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const child = node as Element;
    if (child.tagName !== 'IMG' || img) return null;
    img = child as HTMLImageElement;
  }
  return img;
}

/**
 * If `el` is a <p> whose only meaningful child is a single <em>, return that
 * emphasis element (the caption body); otherwise null.
 */
function captionOnlyParagraph(el: Element): HTMLElement | null {
  if (el.tagName !== 'P') return null;
  let em: HTMLElement | null = null;
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      if ((node.textContent ?? '').trim() !== '') return null;
      continue;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const child = node as Element;
    if (child.tagName !== 'EM' || em) return null;
    em = child as HTMLElement;
  }
  return em;
}

/**
 * Fold `<img>`-only paragraphs that are immediately followed by an `<em>`-only
 * paragraph into `<figure><img><figcaption>…</figcaption></figure>`.
 *
 * Bare images (no following caption paragraph) and adjacent images are left
 * untouched — only a genuine image+caption pair folds. Returns the input
 * unchanged when there is nothing to do or no DOM is available (SSR/no-jsdom).
 */
export function foldBlogFigures(html: string): string {
  if (!html || !html.includes('<img')) return html;
  if (typeof document === 'undefined') return html;

  const template = document.createElement('template');
  template.innerHTML = html;
  const root = template.content;

  // Snapshot candidates up front — we mutate the tree while iterating.
  const paragraphs = Array.from(root.querySelectorAll('p'));
  for (const paragraph of paragraphs) {
    // Skip nodes already detached by a previous fold.
    if (!paragraph.isConnected && !root.contains(paragraph)) continue;
    const img = imageOnlyParagraph(paragraph);
    if (!img) continue;

    const next = paragraph.nextElementSibling;
    if (!next) continue;
    const caption = captionOnlyParagraph(next);
    if (!caption) continue;

    const figure = document.createElement('figure');
    figure.appendChild(img);

    const figcaption = document.createElement('figcaption');
    // Move the caption's (sanitized) children verbatim — preserves the credit
    // links without re-serializing/re-parsing anything.
    while (caption.firstChild) figcaption.appendChild(caption.firstChild);
    figure.appendChild(figcaption);

    paragraph.replaceWith(figure);
    next.remove();
  }

  return template.innerHTML;
}

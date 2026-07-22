// Styled, image-bearing PDF export for the blog writer.
//
// The plain-text pdf-lib path (textToPdfBlob) dumped raw markdown with no
// headings and dropped every image, so a draft full of Unsplash art exported as
// a wall of asterisks. Instead we render the draft to the SAME sanitized HTML
// the preview uses (renderBlogMarkdownToHtml), drop it into a hidden print
// iframe with an editorial print stylesheet, and hand off to the browser's
// native print dialog — the user picks "Save as PDF" and gets images + real
// typography with zero new dependencies.
//
// The caller keeps the old textToPdfBlob path as a fallback for environments
// where the iframe/print setup throws synchronously (no DOM, no iframe doc).

import { renderBlogMarkdownToHtml } from './blog-markdown-render';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Print-only stylesheet. This is a STANDALONE document rendered inside an
// isolated iframe (not app chrome), so — like the existing textToHtml export —
// it uses fixed light print colors on purpose: a PDF is printed light
// regardless of the app theme, and the app's theme tokens don't exist here.
const PRINT_CSS = `
  @page { margin: 2cm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  body {
    font: 16px/1.65 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    color: #1a1a1a;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .doc { max-width: 42rem; margin: 0 auto; }
  h1, h2, h3, h4, h5, h6 {
    font-family: Georgia, "Times New Roman", serif;
    line-height: 1.25;
    color: #111111;
    break-after: avoid;
    page-break-after: avoid;
  }
  h1 { font-size: 2rem; margin: 0 0 1.25rem; }
  h2 { font-size: 1.5rem; margin: 2rem 0 0.75rem; }
  h3 { font-size: 1.2rem; margin: 1.5rem 0 0.5rem; }
  h4 { font-size: 1.05rem; margin: 1.25rem 0 0.5rem; }
  p { margin: 0 0 1rem; }
  a { color: #1155cc; text-decoration: underline; }
  strong { font-weight: 600; }
  ul, ol { margin: 0 0 1rem; padding-left: 1.5rem; }
  li { margin: 0.25rem 0; }
  blockquote {
    margin: 1.25rem 0;
    padding: 0.25rem 0 0.25rem 1rem;
    border-left: 3px solid #cccccc;
    color: #333333;
    font-style: italic;
  }
  img {
    max-width: 100%;
    height: auto;
    page-break-inside: avoid;
    break-inside: avoid;
    border-radius: 6px;
  }
  figure { margin: 1.5rem 0; page-break-inside: avoid; break-inside: avoid; }
  figure > img { margin: 0; }
  figcaption {
    margin-top: 0.5rem;
    font-size: 0.85rem;
    color: #666666;
    text-align: center;
  }
  figcaption a { color: #1155cc; }
  pre {
    background: #f5f5f5;
    padding: 0.75rem 1rem;
    border-radius: 6px;
    white-space: pre-wrap;
    word-wrap: break-word;
    page-break-inside: avoid;
  }
  code { font-family: SFMono-Regular, Consolas, "Liberation Mono", monospace; font-size: 0.9em; }
  pre code { font-size: 0.85em; }
  table { width: 100%; border-collapse: collapse; margin: 1rem 0; font-size: 0.9rem; }
  th, td { border: 1px solid #dddddd; padding: 0.5rem 0.6rem; text-align: left; }
  th { background: #f7f7f7; }
  hr { border: 0; border-top: 1px solid #dddddd; margin: 2rem 0; }
`;

/** Assemble the full standalone print document from the draft title + markdown. */
function buildPrintDocument(title: string, markdown: string): string {
  const bodyHtml = renderBlogMarkdownToHtml(markdown);
  const hasTitle = title.trim().length > 0;
  // The assembled draft markdown leads with `# Title` → an <h1>. When we inject
  // our own title heading, strip that leading one so the PDF shows a single
  // title (mirrors the reader's shell-chrome dedupe).
  const body = hasTitle ? bodyHtml.replace(/^\s*<h1\b[^>]*>[\s\S]*?<\/h1>\s*/i, '') : bodyHtml;
  const titleHtml = hasTitle ? `<h1>${escapeHtml(title.trim())}</h1>` : '';
  const lang = escapeHtml(
    (typeof document !== 'undefined' && document.documentElement.lang) || 'en',
  );
  const docTitle = escapeHtml(hasTitle ? title.trim() : 'Untitled');
  return (
    `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<title>${docTitle}</title><style>${PRINT_CSS}</style></head>` +
    `<body><article class="doc">${titleHtml}${body}</article></body></html>`
  );
}

/**
 * Render the draft into a hidden print iframe and trigger the browser's print
 * dialog ("Save as PDF"). Returns true once the iframe is set up; THROWS
 * synchronously when the environment can't host the iframe (no DOM / no iframe
 * document) so the caller can fall back to the plain-text PDF.
 *
 * Images are awaited (load OR error, with a bounded safety timeout) before
 * printing so remote Unsplash art actually renders into the PDF. The iframe is
 * removed after print (afterprint event, plus a setTimeout safety net).
 */
export function printDraftAsPdf(title: string, markdown: string): boolean {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    throw new Error('print unavailable: no DOM');
  }

  const html = buildPrintDocument(title, markdown);

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.setAttribute('tabindex', '-1');
  // Zero-size + off-screen keeps the iframe RENDERED (unlike display:none, which
  // can suppress printing) while occupying no visible space.
  Object.assign(iframe.style, {
    position: 'fixed',
    right: '0',
    bottom: '0',
    width: '0',
    height: '0',
    border: '0',
    opacity: '0',
  } satisfies Partial<CSSStyleDeclaration>);
  document.body.appendChild(iframe);

  const idoc = iframe.contentWindow?.document;
  if (!idoc) {
    iframe.remove();
    throw new Error('print unavailable: no iframe document');
  }

  // document.write parses synchronously, so the <img> elements exist right after
  // close() and we can wait on them explicitly.
  idoc.open();
  idoc.write(html);
  idoc.close();

  let done = false;
  const printNow = () => {
    if (done) return;
    done = true;
    const win = iframe.contentWindow;
    if (!win) {
      iframe.remove();
      return;
    }
    const cleanup = () => iframe.remove();
    try {
      win.focus();
      win.onafterprint = cleanup;
      win.print();
    } catch {
      cleanup();
      return;
    }
    // afterprint is not guaranteed on every browser / PDF backend — remove the
    // iframe on a generous timer as a safety net (a no-op if already removed).
    window.setTimeout(cleanup, 60_000);
  };

  const images = Array.from(idoc.images);
  if (images.length === 0) {
    printNow();
  } else {
    let pending = images.length;
    const settle = () => {
      pending -= 1;
      if (pending <= 0) printNow();
    };
    for (const img of images) {
      if (img.complete) settle();
      else {
        img.addEventListener('load', settle, { once: true });
        img.addEventListener('error', settle, { once: true });
      }
    }
    // Never hang on a slow/blocked image — print with whatever has loaded.
    window.setTimeout(printNow, 4000);
  }

  return true;
}
